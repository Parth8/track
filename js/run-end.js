// When a train trip is over, and what's known about how it ended.
//
// The railway's reports come from RailYatri, and they sometimes stop short: 20703 on 11 Dec 2026
// was last reported 3 km before Yesvantpur at 1:43 PM and never again. Left alone, that run
// stays "running" for ever: its arrival slides to "due now" every minute, and the island stays
// pinned for days. So there are three ways a trip ends, and one rule for each:
//
//   1. The railway reports it at your stop: over half an hour after it got in.
//   2. You tell Track (the arrival check-in): the same, from the time you gave.
//   3. Silence: no report at your stop half an hour after it was expected, and no report of
//      any kind for half an hour. Track asks you how it ended, and stops waiting four hours
//      after it was expected.
//
// "Expected" is the timetable plus the latest real delay: the newest report, not a forecast.
//
// What you tell Track is kept with the saved trip ("told") and merged into the railway's answer
// wherever the app reads it (see withTravellerReports, called by api.js), so the trip page, the
// island, Today, My trips, your stats and the share card all agree. A railway report for the
// same station always wins over yours.

import { loadJourneys, updateJourney, isFlight } from "./journeys.js";
import { nowDelay } from "./projection.js";
import { followedFor } from "./ride.js";

const MIN = 60000;
export const ASK_AFTER_MIN = 30; // this long past its expected time with no report: ask
export const KEEP_MIN = 30; // the island stays this long after you got in
export const GIVE_UP_MIN = 240; // nobody answered: stop waiting this long after it was expected

const late = (sched, at) => (sched && at ? Math.round((Date.parse(at) - Date.parse(sched)) / MIN) : null);

/** Saved train trips on this run that have something you told Track. */
const toldFor = (no, date) => loadJourneys().filter((j) => !isFlight(j) && j.no === no && j.startDate === date && j.told);

/**
 * The railway's answer with what travellers on it told Track: stations you passed while it went
 * unreported, and where and when you got off. Returns a new object; railway reports win.
 */
export function withTravellerReports(run, no = run?.number, date = run?.date) {
  if (!run?.stops?.length || !no || !date) return run;
  // Always start again from the railway's own answer, so a changed or withdrawn report leaves no trace
  const base = run.raw || run;
  const told = toldFor(String(no), date).map((j) => j.told);
  // Someone on board lets you follow them: their phone's times count the same way (ride.js)
  const ride = followedFor(String(no), date);
  if (ride?.seen?.length || ride?.arr) told.push({ seen: ride.seen.map((x) => ({ ...x, gps: true, at: x.dep || x.arr })), arr: ride.arr, by: "rider" });
  if (!told.length) return base;
  const j = structuredClone(base);
  Object.defineProperty(j, "raw", { value: base, enumerable: false });
  const halts = j.stops.filter((s) => s.halts);
  let newest = j.status?.lastUpdated ? Date.parse(j.status.lastUpdated) : 0;
  let furthest = -1;
  const mark = (code, at, { pf = null, arrived = false, gps = null, by = "you" } = {}) => {
    const i = j.stops.findIndex((s) => s.code === code);
    if (i < 0 || !at) return;
    const s = j.stops[i];
    if ((s.actual?.arr || s.actual?.dep) && s.by !== "you" && s.by !== "rider") return; // the railway reported it: that stands
    s.actual = { ...(s.actual || {}), arr: s.sched?.arr ? at : null, dep: arrived || !s.sched?.dep ? null : at };
    // Measured on board (onboard.js): the times it was reached and left, each only if seen
    if (gps) s.actual = { arr: gps.arr || null, dep: gps.dep || null };
    s.delay = { arr: s.actual.arr ? late(s.sched?.arr, s.actual.arr) : null, dep: s.actual.dep ? late(s.sched?.dep, s.actual.dep) : null };
    s.expected = { arr: null, dep: null };
    if (pf && !s.platform) s.platform = String(pf);
    s.passed = true;
    s.by = by;
    // Everything before it is behind the train too
    for (let k = 0; k < i; k++) j.stops[k].passed = true;
    furthest = Math.max(furthest, i);
    const t = Date.parse(at);
    if (t > newest) {
      newest = t;
      j.status = { ...j.status, lastUpdated: new Date(t).toISOString(), delayMin: (gps ? s.delay.dep ?? s.delay.arr : s.delay.arr ?? s.delay.dep) ?? j.status?.delayMin ?? null, toldByYou: true, byPhone: !!gps && by === "you", byRider: by === "rider" };
    }
  };
  for (const t of told) {
    for (const seen of t.seen || []) mark(seen.code, seen.at, { gps: seen.gps ? seen : null, by: t.by });
    if (t.arr) mark(t.arr.code, t.arr.at, { pf: t.arr.pf, arrived: true, by: t.by });
  }
  if (furthest >= 0 && j.status?.toldByYou) {
    // Yours is the newest word on this train: the railway's older forecasts for the stops ahead
    // are dropped, and times are worked out again from your report.
    for (let k = furthest + 1; k < j.stops.length; k++) {
      const s = j.stops[k];
      if (!s.actual?.arr && !s.actual?.dep) Object.assign(s, { expected: { arr: null, dep: null }, delay: { arr: null, dep: null } });
    }
  }
  if (furthest >= 0) {
    // You've been on it past a station: it's running, whatever the railway hasn't said yet
    if (j.status?.phase === "not_started") j.status = { ...j.status, phase: "running" };
    const s = j.stops[furthest];
    const total = j.position?.kmTotal || halts.at(-1)?.km;
    if (Number.isFinite(s.km) && s.km >= (j.position?.kmDone ?? 0)) j.position = { ...(j.position || {}), kmDone: s.km, kmTotal: total, stationCode: s.code, stationName: s.name, state: "passed", kmPast: 0 };
    if (s === halts.at(-1) && s.actual?.arr) j.status = { ...j.status, phase: "arrived" };
  }
  j.told = true;
  return j;
}

/**
 * How this run stands for someone getting off at stopCode:
 * { state: "open" | "arrived" | "you" | "unreported", at?, expected?, over, ask, until, lastSeen? }
 * `at` is when it got in (reported), `expected` when it should have (timetable + latest delay),
 * `until` when anything showing this trip (the island) should let it go, even with no refresh.
 */
export function runEnd(run, stopCode, now = Date.now()) {
  const halts = (run?.stops || []).filter((s) => s.halts);
  if (!halts.length) return { state: "open", over: false, ask: false, until: null };
  const stop = halts.find((s) => s.code === stopCode) || halts.at(-1);
  const phase = run.status?.phase;
  const iso = (t) => new Date(t).toISOString();
  if (stop.actual?.arr) {
    const at = stop.actual.arr;
    const until = Date.parse(at) + KEEP_MIN * MIN;
    return { state: stop.by === "you" ? "you" : "arrived", at, over: now > until, ask: false, until: iso(until) };
  }
  if (stop.passed || phase === "arrived" || phase === "cancelled") return { state: "arrived", at: null, over: true, ask: false, until: iso(now) };
  const sched = stop.sched?.arr || stop.sched?.dep;
  if (!sched) return { state: "open", over: false, ask: false, until: null };
  const delay = phase === "running" ? Math.max(0, nowDelay(run) ?? 0) : 0;
  const expected = iso(Date.parse(sched) + delay * MIN);
  const until = iso(Date.parse(expected) + GIVE_UP_MIN * MIN);
  const reportAt = run.status?.lastUpdated ? Date.parse(run.status.lastUpdated) : 0;
  const silent = phase === "running" && now > Date.parse(expected) + ASK_AFTER_MIN * MIN && now - reportAt > ASK_AFTER_MIN * MIN;
  if (!silent) return { state: "open", expected, over: false, ask: false, until };
  const pos = run.position || {};
  const kmLeft = Number.isFinite(stop.km) && Number.isFinite(pos.kmDone) ? Math.max(0, Math.round(stop.km - pos.kmDone)) : null;
  return {
    state: "unreported",
    expected,
    over: now > Date.parse(until),
    ask: true,
    until,
    lastSeen: { at: run.status?.lastUpdated || null, place: pos.stationName || null, kmLeft },
  };
}

/** Save "I got off at code, at time" on a trip, and fold it into its record of how it ran. */
export function tellArrival(journey, { code, name, at, pf = null }) {
  const told = { ...(journey.told || {}), arr: { code, name: name || code, at, pf: pf || null, savedAt: new Date().toISOString() } };
  const r = journey.result || {};
  const arrSched = r.arrSched || journey.arr || null;
  const sameStop = code === (journey.stopOverride?.code || journey.to.code);
  const result = {
    ...r,
    arrSched: sameStop ? arrSched : r.arrSched || null,
    arrActual: at,
    arrDelay: sameStop && arrSched ? late(arrSched, at) : r.arrDelay ?? null,
    travelMin: r.depActual ? late(r.depActual, at) : r.travelMin ?? null,
    toPf: r.toPf || (pf ? String(pf) : null),
    complete: !!r.depActual,
    arrByYou: true,
    recordedAt: new Date().toISOString(),
  };
  return updateJourney(journey.id, { told, result });
}

/** Save "still on board: passed code at time" on a trip. */
export function tellSeen(journey, { code, name, at }) {
  const seen = [...(journey.told?.seen || []).filter((x) => x.code !== code), { code, name: name || code, at, savedAt: new Date().toISOString() }];
  return updateJourney(journey.id, { told: { ...(journey.told || {}), seen } });
}

/** Take back what you told Track about where you got off. */
export function untellArrival(journey) {
  const { arr, ...rest } = journey.told || {};
  const r = journey.result || {};
  const result = r.arrByYou ? { ...r, arrActual: null, arrDelay: null, travelMin: null, complete: false, arrByYou: false } : r;
  return updateJourney(journey.id, { told: Object.keys(rest).length ? rest : null, result });
}
