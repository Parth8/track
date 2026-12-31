// My trips: train and flight trips you save, kept only on this device. A train trip has its
// train, date, your stations, seat, PNR and notes; a flight trip (kind: "flight") its flight
// number, date, airports, times, booking code, seat and notes. Past ones keep a small record of how the run actually went, taken from the live
// tracker while it can still see that run (the tracker covers the last 5 days).

import { rememberStations } from "./plans.js";
import { dtf, median, addDays, todayIn, IST, flightNo, isZone, flightArrival, flightDeparture, keepDamaged } from "./util.js";
import { calendar } from "./ics.js";
import { logRun } from "./run-log.js";
import { keepRunRecord, distilFlight } from "./trip-record.js";

const KEY = "journeys";
const MAX = 3000; // about 1.5 MB, inside the 5 MB a browser allows a site

/**
 * A journey:
 * { id, no, name, startDate, from: { code, name }, to: { code, name }, dep, arr (scheduled ISO),
 *   schedMin, km, cls, coach, seat, pnr, notes, createdAt,
 *   pnrLinked?: true (you chose to have its status fetched),
 *   booking?: { overall, chart, platform, passengers: [{ n, kind, booking, current, coach, berth,
 *               berthType, position }], checkedAt },
 *   result?: { depSched, depActual, arrSched, arrActual, depDelay, arrDelay, travelMin, km,
 *              fromPf, toPf, complete, recordedAt } }
 */
let read = { raw: null, good: [] }; // the saved text and what it says: read again only when it has changed
let batch = null; // the list while a backup is being read in: kept in memory, saved once at the end
export function loadJourneys() {
  if (batch) return [...batch];
  try {
    const raw = localStorage.getItem(KEY) || "[]";
    if (raw !== read.raw) {
      const list = JSON.parse(raw);
      const good = Array.isArray(list) ? list.filter((j) => j && j.id && j.no && Number.isFinite(Date.parse(j.dep)) && j.from && j.to) : [];
      if (good.length !== list?.length) keepDamaged(KEY);
      read = { raw, good };
    }
    return read.good.map((j) => ({ ...onlyReported(arrivesAfter(named(tidyTrip(j)))) }));
  } catch {
    keepDamaged(KEY);
    return [];
  }
}

// What each part of a trip is made of. One of another type (a damaged backup, a link someone made)
// is left out, so it can't stop a screen from opening.
const isText = (v) => typeof v === "string";
const isNum = (v) => Number.isFinite(v);
const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
const TYPES = [
  [isText, "kind name arr depTz arrTz fromArr cls coach seat pnr bookingCode notes for aircraft createdAt filledAt gate terminal caughtAt pastAt"],
  [isNum, "schedMin km"],
  [isObj, "stopOverride booking result lastSeen travellers timeCheck coachOrder told"],
  [Array.isArray, "changes classes"],
].flatMap(([ok, names]) => names.split(" ").map((k) => [k, ok]));
const LISTS = [["changes"], ["result", "stations"], ["result", "steps"], ["booking", "passengers"], ["coachOrder", "coaches"], ["coachOrder", "stops"]];
const zones = new Map(); // checked once each: every trip is read on every redraw
const zoneOk = (z) => (zones.has(z) || zones.set(z, isZone(z)), zones.get(z));
export function tidyTrip(j) {
  let out = j;
  const own = () => (out === j ? (out = { ...j }) : out);
  for (const [k, ok] of TYPES) if (j[k] != null && !ok(j[k])) delete own()[k];
  for (const k of ["depTz", "arrTz"]) if (out[k] && !zoneOk(out[k])) delete own()[k];
  for (const [a, b] of LISTS) {
    const v = b ? out[a]?.[b] : out[a];
    if (v == null || (Array.isArray(v) && !v.some((x) => x == null || (a !== "coachOrder" && !isObj(x))))) continue;
    const good = Array.isArray(v) ? v.filter((x) => x != null && (a === "coachOrder" || isObj(x))) : undefined;
    own()[a] = b ? { ...out[a], [b]: good } : good;
  }
  if (out.classes?.some((c) => !isText(c))) own().classes = out.classes.filter(isText);
  return out;
}

/** Every trip has words to show: a place without a name goes by its code, a missing name is blank. */
const said = (v) => (isText(v) && v !== "null" && v !== "undefined" ? v : "");
const place = (p) => (said(p.name) && isText(p.code) ? p : { ...p, name: said(p.name) || said(p.code), code: said(p.code) });
const named = (j) => ({ ...j, name: said(j.name), from: place(j.from), to: place(j.to) });

/**
 * A delay without the time it happened is a forecast, not a record (older versions kept the
 * railway's "0 min late" for a stop it never reported). Readers only ever see reported delays.
 */
function onlyReported(j) {
  const r = j.result;
  if (!r || (r.arrActual || r.arrDelay == null) && (r.depActual || r.depDelay == null)) return j;
  return { ...j, result: { ...r, arrDelay: r.arrActual ? r.arrDelay : null, depDelay: r.depActual ? r.depDelay : null } };
}

/**
 * An overnight trip saved with its arrival on the wrong day (a timetable that left the day out)
 * would arrive before it leaves and count as over before it starts: put it on the right day.
 */
export function arrivesAfter(j) {
  const dep = Date.parse(j.dep);
  let arr = Date.parse(j.arr);
  if (!Number.isFinite(dep) || !Number.isFinite(arr) || arr > dep) return j;
  arr = j.schedMin > 0 ? dep + j.schedMin * 60000 : arr;
  while (arr <= dep) arr += 86400000;
  return { ...j, arr: new Date(arr).toISOString() };
}

/** False when nothing was saved: storage is full or blocked, or it holds all the trips it can. Never drops one to fit another. */
function saveAll(list) {
  if (list.length > MAX && list.length > loadJourneys().length) return false;
  if (batch) return (batch = list), true;
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
    return true;
  } catch {
    try {
      // No room: the kept copies of live pages can be fetched again, your trips can't
      if (!localStorage.getItem("live-copies")) return false;
      localStorage.removeItem("live-copies");
      localStorage.setItem(KEY, JSON.stringify(list));
      return true;
    } catch {
      return false;
    }
  }
}

const listeners = new Set();
export const onJourneysChange = (fn) => listeners.add(fn);
const changed = () => batch || listeners.forEach((fn) => fn());
// Another tab saved something: show it here too, so this one never works from an old copy
globalThis.window?.addEventListener?.("storage", (e) => e.key === KEY && changed());

/** Many changes as one: kept in memory, saved and told about once at the end. */
export function together(fn) {
  if (batch) return fn();
  batch = loadJourneys();
  let list;
  try {
    fn();
  } finally {
    list = batch;
    batch = null;
  }
  const ok = saveAll(list);
  if (ok) changed();
  return ok;
}

/** The same train or flight, day, stations and person: the same trip, already on this phone. */
const samePerson = (a, b) => String(a.for || "").trim().toLowerCase() === String(b.for || "").trim().toLowerCase();
const sameAs = (list, j) => list.find((x) => x.no === j.no && x.startDate === j.startDate && x.from.code === j.from.code && x.to.code === j.to.code && samePerson(x, j));
export const savedAlready = (j) => sameAs(loadJourneys(), j) || null;
/** What makes a trip that one, as one word. */
export const tripKey = (j) => [j.no, j.startDate, j.from?.code, j.to?.code, String(j.for || "").trim().toLowerCase()].join("|");

export function addJourney(j, { keepMine = false } = {}) {
  const list = loadJourneys();
  // The same trip for the same person is updated, not kept twice. Someone else on that train (Mum
  // and Dad together, or you and them) is their own trip.
  const dupe = sameAs(list, j);
  // Adding a trip you already have fills in what's new; an empty field never wipes a saved one
  // (a seat, a booking code, notes). Edits go through updateJourney, which can clear a field.
  const fresh = Object.fromEntries(Object.entries(arrivesAfter(j)).filter(([, v]) => v != null && v !== ""));
  // A trip from a backup keeps its id when it's free, so journeys that point to it still find it
  const id = dupe?.id || (typeof j.id === "string" && /^j[a-z0-9]{4,20}$/.test(j.id) && !list.some((x) => x.id === j.id) ? j.id : `j${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`);
  // (from a backup, what this phone has wins: the file only fills the gaps)
  const mine = keepMine && dupe ? Object.fromEntries(Object.entries(dupe).filter(([, v]) => v != null && v !== "")) : {};
  const entry = { ...(dupe || {}), ...fresh, ...mine, id, createdAt: dupe?.createdAt || fresh.createdAt || new Date().toISOString() };
  if (dupe) {
    // Times go together, from the copy that has them: an old pass (noTimes) never hides real ones
    const src = !!dupe.noTimes !== !!fresh.noTimes ? (dupe.noTimes ? fresh : dupe) : keepMine ? dupe : null;
    if (src) for (const k of ["dep", "arr", "depTz", "arrTz", "schedMin", "noTimes"]) src[k] == null ? delete entry[k] : (entry[k] = src[k]);
    // How it went: the whole run beats a part of it
    if (keepMine && fresh.result?.complete && !dupe.result?.complete) entry.result = fresh.result;
  }
  const next = dupe ? list.map((x) => (x.id === dupe.id ? entry : x)) : [...list, entry];
  const ok = saveAll(next);
  if (ok) changed();
  return ok ? entry : null;
}

export function updateJourney(id, patch) {
  const list = loadJourneys();
  if (!list.some((x) => x.id === id)) return false; // deleted meanwhile
  const next = list.map((x) => (x.id === id ? { ...x, ...patch } : x));
  const ok = saveAll(next);
  if (ok) changed();
  return ok;
}

/** Remove one; returns a function that puts it back (for Undo). */
export function removeJourney(id) {
  const list = loadJourneys();
  const at = list.findIndex((x) => x.id === id);
  if (at < 0) return undefined; // gone already
  const [gone] = list.splice(at, 1);
  // Storage refused: nothing changed, so nothing disappears from the screen to come back later
  if (!saveAll(list)) return null;
  changed();
  return () => {
    const now = loadJourneys();
    if (now.some((x) => x.id === gone.id)) return;
    now.splice(Math.min(at, now.length), 0, gone);
    saveAll(now);
    changed();
  };
}

export const journeyById = (id) => loadJourneys().find((x) => x.id === id) || null;

/** Bytes this list takes on the device, for an honest "stored on this device" line. */
export function journeysSize() {
  try {
    return (localStorage.getItem(KEY) || "").length * 2; // UTF-16
  } catch {
    return 0;
  }
}

/* ---------------- time ---------------- */

/**
 * When you got (or get) in: the reported arrival, else the timetable plus the delay last known
 * for your stop, so a train running three hours late isn't filed as past while you're on it.
 */
const endOf = (j) => {
  const at = j.result?.arrActual || j.told?.arr?.at;
  if (at) return Date.parse(at);
  // Not in yet: the later of the timetable and the latest expected arrival seen at your stop
  // (a train 3 hours late, a delayed flight), so it isn't filed as past while you're on it
  const seen = Date.parse(j.lastSeen?.arr || "");
  // No arrival saved (a source that gave none): the planned length if known, else a day after it
  // leaves, so the trip neither ends on the spot nor stays "on its way" for ever
  let planned = Date.parse(j.arr);
  if (!Number.isFinite(planned)) planned = Date.parse(j.dep) + (j.schedMin > 0 ? j.schedMin : 24 * 60) * 60000;
  return Math.max(planned, Number.isFinite(seen) ? seen : 0);
};

/** A delay that was really reported (an actual time exists), else null: never a forecast. */
export const reportedArrDelay = (r) => (r?.arrActual && Number.isFinite(r.arrDelay) ? r.arrDelay : null);
/** "past" once you've arrived (an hour after, to be safe), otherwise "upcoming". */
export const isPast = (j, now = Date.now()) => endOf(j) + 60 * 60000 < now;
/** Classes with seats, not berths. */
export const SEATED = new Set(["CC", "EC", "2S", "EA", "EV"]);
export const isFlight = (j) => j?.kind === "flight";
/**
 * The live tracker can show runs that started in the last 5 days, up to today. Flights can be
 * followed from two days back to a week ahead (before the day, with their schedule).
 */
export const isTrackable = (j) =>
  isFlight(j)
    ? j.startDate >= addDays(todayIn(IST), -2) && j.startDate <= addDays(todayIn(IST), 7)
    : j.startDate >= addDays(todayIn(IST), -4) && j.startDate <= todayIn(IST);
/** On its way right now: boarding was under 3 hours ago or soon, and it hasn't arrived. */
export const isLiveNow = (j, now = Date.now()) => isTrackable(j) && !isPast(j, now) && Date.parse(j.dep) - now < 3 * 3600000;

/**
 * Where a trip is in its life, from what this phone knows: "ahead" (not left yet), "onway" (left,
 * not in), "arrived" (got in, within the hour) or "past". Labels everywhere come from this, so
 * nothing says "On its way" before the train leaves or after it gets in.
 */
export function tripStage(j, now = Date.now()) {
  const inAt = j.result?.arrActual || j.told?.arr?.at;
  if (inAt) return now < Date.parse(inAt) + 60 * 60000 ? "arrived" : "past";
  if (isPast(j, now)) return "past";
  if (calledOff(j)) return "cancelled";
  // It left, it should have got in half an hour ago, and nobody has said it did
  if (j.result?.depActual && now > endOf(j) + 30 * 60000) return "unreported";
  // Left: it's been reported leaving, or it's half an hour past its time (nothing says otherwise)
  if (j.result?.depActual) return now >= Date.parse(j.result.depActual) ? "onway" : "ahead";
  // Not reported leaving: going by the latest departure time seen (a flight 3 hours late hasn't
  // left an hour after its timetable time), half an hour past it
  const seenDep = Date.parse(j.lastSeen?.dep || "");
  const depAt = Math.max(Date.parse(j.dep), Number.isFinite(seenDep) ? seenDep : 0);
  return now >= depAt + 30 * 60000 ? "onway" : "ahead";
}

export function sortedJourneys(filter = "upcoming") {
  const now = Date.now();
  const list = loadJourneys();
  if (filter === "upcoming") return list.filter((j) => !isPast(j, now)).sort((a, b) => Date.parse(a.dep) - Date.parse(b.dep));
  if (filter === "past") return list.filter((j) => isPast(j, now)).sort((a, b) => Date.parse(b.dep) - Date.parse(a.dep));
  return list.sort((a, b) => Date.parse(b.dep) - Date.parse(a.dep));
}

/**
 * Where you get off: the station you picked while tracking, else the one on your ticket. Picking
 * the ticket's station again clears the choice.
 */
export const stopOf = (j) => (j.stopOverride?.code && j.stopOverride.code !== j.to.code ? j.stopOverride : j.to);

/** It was called off before you left (and nothing says it ran after all): not a trip you took, so no total counts it. */
export const calledOff = (j) => !!j?.lastSeen?.cancelled && !j.result?.depActual && !j.result?.arrActual;

/** The day you board, in India. */
export const boardDay = (j) => dtf("en-CA", { timeZone: (j.kind === "flight" && j.depTz) || IST }).format(new Date(j.dep));

/** Travel day: you board today, or within 6 hours (a trip just after midnight), or it's on its way. */
export const isTravelDay = (j, now = Date.now()) => isTrackable(j) && !isPast(j, now) && (boardDay(j) === todayIn((j.kind === "flight" && j.depTz) || IST) || Date.parse(j.dep) - now < 6 * 3600000);

/**
 * The day-of window: from 8 hours before you board until half an hour after the train leaves
 * your station. Then today's run is checked against the railway's own enquiry system.
 */
export const DAYOF_HOURS = 8;
export const inDayOf = (j, now = Date.now()) => !isFlight(j) && isTrackable(j) && !isPast(j, now) && Date.parse(j.dep) - now <= DAYOF_HOURS * 3600000 && Date.parse(j.dep) - now > -30 * 60000;

/** The next journey within a week, for the home screen. */
export function nextJourney(days = 7) {
  const now = Date.now();
  return sortedJourneys("upcoming").find((j) => Date.parse(j.dep) - now < days * 86400000) || null;
}

/* ---------------- how it actually ran ---------------- */

/**
 * Read your part of the run from the live tracker's answer: when it really left your station
 * and reached your stop, and how that compares with the timetable.
 */
export function resultFrom(j, data) {
  const stops = data?.stops || [];
  const a = stops.find((s) => s.code === j.from.code);
  // Where you get off: the stop you picked, or the ticket's
  const b = stops.find((s) => s.code === stopOf(j).code) || stops.find((s) => s.code === j.to.code);
  if (!a || !b) return null;
  const depSched = a.sched.dep || a.sched.arr;
  const arrSched = b.sched.arr || b.sched.dep;
  const depActual = a.actual.dep || null;
  const arrActual = b.actual.arr || null;
  const mins = (x, y) => (x && y ? Math.round((Date.parse(y) - Date.parse(x)) / 60000) : null);
  return {
    depSched,
    depActual,
    arrSched,
    arrActual,
    // Delays only from times that really happened (a forecast "0 min late" isn't "on time")
    depDelay: depActual ? (a.delay.dep ?? mins(depSched, depActual)) : null,
    arrDelay: arrActual ? (b.delay.arr ?? mins(arrSched, arrActual)) : null,
    stopCode: b.code,
    travelMin: mins(depActual, arrActual),
    schedMin: mins(depSched, arrSched),
    km: b.km != null && a.km != null ? Math.round(b.km - a.km) : j.km ?? null,
    fromPf: a.platform || null,
    toPf: b.platform || null,
    stations: stationsBetween(stops, j.from.code, b.code),
    complete: !!(depActual && arrActual),
    arrByYou: b.by === "you" || undefined,
    recordedAt: new Date().toISOString(),
  };
}

/**
 * Every halt from your station to the one you got off at, as it ran: kept with the trip so
 * a past journey can be opened station by station long after the tracker has forgotten it.
 * Short keys keep a trip to a few KB: c code, n name, sa/aa sched and actual arrival,
 * sd/ad departure, d delay in minutes, pf platform, km.
 */
export function stationsBetween(stops, fromCode, toCode) {
  const i = stops.findIndex((x) => x.code === fromCode);
  const k = stops.findIndex((x, n) => n > i && x.code === toCode);
  if (i < 0 || k < 0) return null;
  const run = stops.slice(i, k + 1).filter((x, n, all) => x.halts || n === 0 || n === all.length - 1);
  return run.map((x, n) => ({
    c: x.code,
    n: x.name,
    sa: n === 0 ? null : x.sched?.arr || null,
    aa: n === 0 ? null : x.actual?.arr || null,
    sd: n === run.length - 1 ? null : x.sched?.dep || null,
    ad: n === run.length - 1 ? null : x.actual?.dep || null,
    d: n === 0 ? (x.delay?.dep ?? null) : (x.delay?.arr ?? x.delay?.dep ?? null),
    pf: x.platform || null,
    km: Number.isFinite(x.km) ? Math.round(x.km) : null,
  }));
}

/** Saved journeys this answer from the tracker belongs to (same train and run). */
export const journeysForRun = (no, startDate) => loadJourneys().filter((j) => j.no === no && j.startDate === startDate);

/**
 * The saved trip a run's page is about: the one getting off at the stop it shows (you on the train and
 * Mum getting off elsewhere are two), then one still to come, then your own before anyone else's.
 */
export function tripOnRun(mode, no, date, stop = null) {
  const n = String(no || "").replace(/\s+/g, "");
  const score = (j) => (stop && !isFlight(j) && stopOf(j).code === stop ? 4 : 0) + (isPast(j) ? 0 : 2) + (j.for ? 0 : 1);
  return (mode === "flight" ? flightTrips(n, date) : journeysForRun(n, date).filter((j) => !isFlight(j))).sort((a, b) => score(b) - score(a))[0] || null;
}

/** Keep the record for any saved journey on this run, once there's something to keep. */
/** Only live data can change a trip: a planned day is another day's timetable, a past one is history. */
const liveData = (d) => !!d && !d.status?.planned && !d.status?.past;

export function recordRun(no, startDate, data) {
  logRun(no, startDate, data); // how it ran, for next time
  rememberStations(data?.stops); // the journey map places stations from runs Track has read
  if (liveData(data)) for (const j of journeysForRun(no, startDate)) noteChanges(j, runSnapshot(j, data));
  for (const j of journeysForRun(no, startDate)) {
    if (j.result?.complete && j.result.stations) continue;
    const r = resultFrom(j, data);
    const all = r && fuller(j.result, r);
    if (r && (r.depActual || r.arrActual) && !sameResult(j.result, all)) updateJourney(j.id, { result: all });
  }
}
/** What's known of how it went, with a new answer over it: a thinner answer never takes back what an earlier one said. */
function fuller(was, now) {
  const known = (o) => Object.fromEntries(Object.entries(o || {}).filter(([, v]) => v != null));
  const real = (steps) => (steps || []).filter((s) => s.a).length;
  return { ...now, ...known(was), ...known(now), ...(real(was?.steps) > real(now.steps) ? { steps: was.steps } : {}) };
}

/**
 * Whether a new result says anything the saved one doesn't. Writing an unchanged result would
 * fire a change, repaint every screen, and record again: only real news is written.
 */
export function sameResult(a, b) {
  if (!a || !b) return false;
  const { recordedAt: _x, ...ra } = a;
  const { recordedAt: _y, ...rb } = b;
  return JSON.stringify(ra) === JSON.stringify(rb);
}

/** Journeys that have (or should have) finished and can still be read from the tracker. */
export const needsRecord = (now = Date.now()) =>
  loadJourneys().filter((j) => !isFlight(j) && isTrackable(j) && !j.result?.complete && Date.parse(j.dep) < now);

/** A saved flight trip from a flight's status. */
export function flightJourney(f, extra = {}) {
  const no = f.number.replace(/\s+/g, "");
  const dep = f.departure;
  const arr = f.arrival;
  return {
    kind: "flight",
    no,
    name: f.airline?.name || "",
    startDate: f.date,
    from: { code: dep.code, name: dep.city || dep.name || dep.code },
    to: { code: arr.code, name: arr.city || arr.name || arr.code },
    dep: dep.sched,
    arr: arr.sched,
    depTz: dep.tz || null,
    arrTz: arr.tz || null,
    schedMin: dep.sched && arr.sched ? Math.round((Date.parse(arr.sched) - Date.parse(dep.sched)) / 60000) : null,
    km: f.distanceKm ?? null,
    aircraft: f.aircraft?.model || null,
    ...extra,
  };
}

/** Gate out, take-off, landing, gate in, from a past day's record: the same steps a live flight keeps. */
export const rowSteps = (rec) => ["out", "off", "on", "in"].map((k) => ({ k, s: rec[k]?.sched || null, a: rec[k]?.actual || null })).filter((x) => x.a);

/** The same trip with how that day really went, from the flight's record (about two weeks of them). */
export function flownOn(base, rec) {
  const mins = (a, b) => (a && b ? Math.round((Date.parse(b) - Date.parse(a)) / 60000) : null);
  const dep = rec.out?.sched || base.dep;
  const arr = rec.in?.sched || base.arr;
  return {
    ...base,
    dep,
    arr,
    schedMin: mins(dep, arr) ?? base.schedMin,
    result: { depSched: dep, depActual: rec.out?.actual || null, arrSched: arr, arrActual: rec.in?.actual || null, depDelay: rec.depDelay, arrDelay: rec.arrDelay, travelMin: mins(rec.out?.actual, rec.in?.actual), schedMin: mins(dep, arr), km: base.km ?? null, steps: rowSteps(rec), complete: !!(rec.out?.actual && rec.in?.actual), recordedAt: new Date().toISOString() },
  };
}

/**
 * A flight from an old boarding pass: the airports and the day, and no times, because the pass
 * has none and nothing keeps them that far back. noTimes says so everywhere; dep is only noon on
 * the day, so the trip sorts and groups by its date.
 */
export const passJourney = (leg, { name = "", from, to, km = null, ...extra }) => ({
  kind: "flight",
  no: leg.flight,
  name,
  startDate: leg.date,
  from: { code: leg.from, name: from || leg.from },
  to: { code: leg.to, name: to || leg.to },
  dep: `${leg.date}T12:00:00.000Z`,
  arr: null,
  depTz: "UTC",
  arrTz: "UTC",
  km,
  noTimes: true,
  ...extra,
});

/** Is this status about the leg you're on? One number can fly two legs in a day, and the page may be showing the other. */
export const rightLeg = (f, j) => !isFlight(j) || !f?.departure || sameLeg(j, f.departure.code, f.status?.phase === "diverted" ? null : f.arrival?.code);

/** Saved flight trips for this flight on this day. */
export const flightTrips = (number, date) => loadJourneys().filter((j) => isFlight(j) && j.no === number.replace(/\s+/g, "") && j.startDate === date);

/** Saved trips on this very flight: a number can fly two legs in a day, so the airports must match too. */
const sameLeg = (j, from, to) => (!from || !j.from?.code || from === j.from.code) && (!to || !j.to?.code || to === j.to.code);
const tripsOn = (f) => flightTrips(f.number, f.date).filter((j) => sameLeg(j, f.departure?.code, f.status?.phase === "diverted" ? null : f.arrival?.code));
/** That day's row in a flight's recent history, for a trip between these airports; null when it can't be told apart. */
export function historyRow(f, trip) {
  const rows = (f?.history || []).filter((x) => x.date === trip.startDate && !x.cancelled && !x.diverted);
  const named = rows.filter((x) => x.from && x.to);
  if (named.length) return named.find((x) => x.from === trip.from.code && x.to === trip.to.code) || null;
  return rows.length === 1 && f.departure?.code === trip.from.code && f.arrival?.code === trip.to.code ? rows[0] : null;
}

/** Keep how a saved flight went, once it has left: gate and landing times against the plan. */
export function recordFlight(f) {
  if (f?.number && liveData(f)) {
    for (const j of tripsOn(f)) noteChanges(j, flightSnapshot(f));
    // What the flight really was (plane, path, gates), kept for the trip once the day is history
    if (tripsOn(f).length) keepRunRecord("flight", f.number, f.date, distilFlight(f));
  }
  if (!f?.number || !["air", "landed"].includes(f.status?.phase) || !liveData(f)) return;
  for (const j of tripsOn(f)) {
    if (j.result?.complete) continue;
    // The same gate times as every screen shows (see flightDeparture and flightArrival): a take-off
    // isn't leaving the gate, and a touchdown isn't reaching it
    const left = flightDeparture(f);
    const back = flightArrival(f);
    const out = f.times?.out?.actual || (f.times ? null : f.departure.actual && left.time);
    const inn = f.status.phase === "landed" && back.known ? (back.due ? back.lands : back.time) : null;
    // Finished once the gate time itself is in; with a touchdown only, the rest is filled in later
    const settled = !!f.times?.in?.actual || (back.at === "gate" && !!f.arrival.actual && (!f.times || f.status.boards === true));
    const mins = (a, b) => (a && b ? Math.round((Date.parse(b) - Date.parse(a)) / 60000) : null);
    const patch = {
      result: {
        depSched: f.departure.sched,
        depActual: out || null,
        arrSched: f.arrival.sched,
        arrActual: inn,
        depDelay: out ? mins(f.departure.sched, out) : null,
        arrDelay: inn && !back.due ? back.delay : null,
        travelMin: mins(out, inn),
        schedMin: mins(f.departure.sched, f.arrival.sched),
        km: f.distanceKm ?? j.km ?? null,
        belt: f.arrival.belt || null,
        // Gate out, take-off, landing, gate in: planned and as it happened, where reported
        steps: ["out", "off", "on", "in"].map((k) => ({ k, s: f.times?.[k]?.sched || null, a: f.times?.[k]?.actual || null })).filter((x) => x.s || x.a),
        complete: !!(out && inn && settled),
        recordedAt: new Date().toISOString(),
      },
    };
    patch.result = fuller(j.result, patch.result);
    if (!sameResult(j.result, patch.result)) updateJourney(j.id, patch);
  }
}

/** How far a trip went: as it ran, else its booked length (not when you got off early: that far isn't known). */
export const tripKm = (j) => j.result?.km ?? (j.stopOverride ? 0 : j.km) ?? 0;

/** A few totals for the Past tab. */
export function pastStats(keep = () => true) {
  const past = sortedJourneys("past").filter((j) => !calledOff(j)).filter(keep);
  const kmOf = tripKm;
  const km = past.filter((j) => !isFlight(j)).reduce((n, j) => n + kmOf(j), 0);
  const kmAir = past.filter(isFlight).reduce((n, j) => n + kmOf(j), 0);
  const delays = past.map((j) => reportedArrDelay(j.result)).filter((d) => Number.isFinite(d));
  const onTime = delays.filter((d) => d <= 15).length; // "within 15 min", as the You screen says
  return {
    count: past.length,
    km: Math.round(km),
    // How many of them have a distance: an imported or cut-short train trip may not
    kmTrips: past.filter((j) => !isFlight(j) && kmOf(j) > 0).length,
    kmAirTrips: past.filter((j) => isFlight(j) && kmOf(j) > 0).length,
    kmAir: Math.round(kmAir),
    flights: past.filter(isFlight).length,
    recorded: delays.length,
    onTime,
    medianDelay: median(delays),
    // Time on board: as it ran when recorded, else the timetable's length
    minutes: past.reduce((n, j) => n + (Number.isFinite(j.result?.travelMin) && j.result.travelMin > 0 ? j.result.travelMin : j.schedMin > 0 ? j.schedMin : 0), 0),
    // Different stations and airports you set off from or arrived at
    places: new Set(past.flatMap((j) => [j.from?.code, stopOf(j)?.code]).filter(Boolean)).size,
  };
}

/* ---------------- booking status, from the PNR ---------------- */

/** What a PNR lookup adds to a journey. */
export function bookingFrom(data) {
  return {
    overall: data.overall,
    chart: data.chart,
    platform: data.platform || null,
    passengers: (data.passengers || []).map(({ n, kind, booking, current, coach, berth, berthType, position }) => ({ n, kind, booking, current, coach, berth, berthType, position })),
    checkedAt: data.status?.checkedAt || new Date().toISOString(),
  };
}

/**
 * Times at your stations from the railway timetable (the stops /api/coaches returns, already
 * cross-checked between two timetables), anchored to the day you board, and checked against the
 * times on the ticket. RailYatri's PNR page shows when the train *arrives* at your boarding
 * station (5:45 PM at SBC, where it leaves at 6:00 PM), so the ticket's time is matched to the
 * timetable's arrival or departure rather than taken as either.
 */
export function timetableTimes(stops, fromCode, toCode, boardDate, ticket = {}) {
  const a = stops?.find((s) => s.code === fromCode);
  const b = stops?.find((s) => s.code === toCode);
  if (!a?.dep || !b?.arr || !/^\d{4}-\d{2}-\d{2}$/.test(boardDate || "")) return null;
  const at = (day, t) => Date.parse(`${day}T${t}:00+05:30`);
  const DAY = 86400000;
  const fromMatch = ticket.from && ticket.from === a.arr ? "arrival" : ticket.from && ticket.from === a.dep ? "departure" : ticket.from ? "neither" : null;
  let dep;
  let here = null;
  if (fromMatch === "departure") {
    dep = at(boardDate, a.dep);
    if (a.arr) here = at(boardDate, a.arr) - (a.arr > a.dep ? DAY : 0);
  } else {
    // The day of boarding is the day the train reaches your station.
    here = a.arr ? at(boardDate, a.arr) : null;
    dep = at(boardDate, a.dep) + (a.arr && a.dep < a.arr ? DAY : 0);
  }
  let arr = at(addDays(boardDate, Math.max(0, (b.day ?? 0) - (a.day ?? 0))), b.arr);
  while (arr <= dep) arr += DAY;
  return {
    dep: new Date(dep).toISOString(),
    fromArr: here != null ? new Date(here).toISOString() : null,
    arr: new Date(arr).toISOString(),
    schedMin: Math.round((arr - dep) / 60000),
    check: {
      ticketFrom: ticket.from || null,
      ticketTo: ticket.to || null,
      fromMatch,
      toMatch: ticket.to ? ticket.to === b.arr : null,
      sources: { fromArr: a.from?.arr || null, fromDep: a.from?.dep || null, toArr: b.from?.arr || null },
    },
  };
}

/** What a journey keeps of /api/coaches: the agreed order, who agreed, and the stops. */
export const coachInfo = (d) => ({
  coaches: d.coaches,
  engineFirst: d.engineFirst,
  agreement: d.agreement,
  directions: d.directions,
  sources: d.sources,
  stops: d.stops,
  at: new Date().toISOString(),
});

/** The first passenger's coach and berth, once there is one, for the journey's own seat fields. */
export function seatFrom(booking) {
  const p = booking?.passengers?.find((x) => x.coach && x.berth);
  return p ? { coach: p.coach, seat: [p.berth, p.berthType ? BERTH_SHORT[p.berthType] : null].filter(Boolean).join(" ") } : null;
}
const BERTH_SHORT = { Lower: "LB", Middle: "MB", Upper: "UB", "Side lower": "SL", "Side upper": "SU", "Side middle": "SM", Window: "WS", Aisle: "AS" };

/**
 * How often a linked booking is worth checking again. Waitlists move most in the last day and
 * at the chart, so checks get closer as the trip nears; a prepared chart with every seat
 * confirmed won't change, so it stops.
 */
export function bookingDueMs(j, now = Date.now()) {
  if (!j.pnrLinked || !j.pnr || isPast(j, now)) return null;
  const b = j.booking;
  if (b?.chart === "prepared" && b.overall === "confirmed") return null;
  const until = Date.parse(j.dep) - now;
  if (until < -3600000) return null; // you're on board by now
  const every = until > 3 * 86400000 ? 12 * 3600000 : until > 86400000 ? 4 * 3600000 : until > 6 * 3600000 ? 3600000 : 15 * 60000;
  const age = b?.checkedAt ? now - Date.parse(b.checkedAt) : Infinity;
  return Math.max(0, every - age);
}
export const bookingDue = (j, now) => bookingDueMs(j, now) === 0;

/** A booking's state in a few words, for a chip: "Confirmed", "WL 12", "RAC 3", "2 of 3 confirmed". */
export function bookingChip(b) {
  if (!b?.passengers?.length) return null;
  const ps = b.passengers;
  const worst = ps.find((p) => p.kind === "waitlist") || ps.find((p) => p.kind === "rac");
  if (b.overall === "confirmed") return { cls: "ok", text: "Confirmed" };
  if (b.overall === "cancelled") return { cls: "bad", text: "Cancelled" };
  if (b.overall === "partly") return { cls: "warn", text: `${ps.filter((p) => p.kind === "confirmed").length} of ${ps.length} confirmed` };
  if (worst?.kind === "waitlist") return { cls: "warn", text: worst.position ? `WL ${worst.position}` : "Waitlisted" };
  if (worst?.kind === "rac") return { cls: "info", text: worst.position ? `RAC ${worst.position}` : "RAC" };
  return null;
}

/* ---------------- finding your coach, and your berth inside it ---------------- */

// Standard berth numbering, repeating every bay. In each bay of 3A and Sleeper, berths 1–6 face
// each other on the main side (lower, middle, upper twice) and 7–8 run along the side; 2A has
// no middle berths. Most coaches of a class have the same number of bays.
const LAYOUTS = {
  "3A": { per: ["LB", "MB", "UB", "LB", "MB", "UB", "SL", "SU"], bays: 9 },
  SL: { per: ["LB", "MB", "UB", "LB", "MB", "UB", "SL", "SU"], bays: 9 },
  "2A": { per: ["LB", "UB", "LB", "UB", "SL", "SU"], bays: 8 },
};
export const BERTH_NAMES = { LB: "Lower", MB: "Middle", UB: "Upper", SL: "Side lower", SU: "Side upper" };

/**
 * Where a berth is in its coach: its type, its bay (counting from berth 1's end), the berths in
 * that bay, and each berth's place, for a drawing. Null for classes without a standard layout.
 */
export function berthGuide(cls, berth) {
  const L = LAYOUTS[cls];
  const n = Number(berth);
  if (!L || !Number.isInteger(n) || n < 1 || n > 90) return null;
  const size = L.per.length;
  const bay = Math.ceil(n / size);
  const first = (bay - 1) * size + 1;
  return {
    cls,
    berth: n,
    type: L.per[(n - 1) % size],
    bay,
    bays: Math.max(L.bays, bay),
    first,
    last: first + size - 1,
    side: (n - 1) % size >= size - 2,
    places: L.per.map((type, i) => ({ type, n: first + i })),
  };
}

/** Seat "34 LB" or "59" → the berth number. */
export const berthNo = (seat) => Number((/(\d{1,3})/.exec(String(seat || "")) || [])[1]) || null;

const COACH_M = 24; // an LHB coach is about 24 m long

/**
 * From the coach you're standing at to yours, in coaches. Works whichever way the train faces,
 * because it only uses the order: "8 coaches, towards S3".
 */
export function coachWalk(order, fromIndex, coachId) {
  const to = order.findIndex((c) => c.id === coachId);
  if (to < 0 || fromIndex < 0 || fromIndex >= order.length) return null;
  const steps = to - fromIndex;
  if (steps === 0) return { steps: 0, toward: null, meters: 0 };
  return { steps: Math.abs(steps), toward: order[fromIndex + Math.sign(steps)].id, meters: Math.round((Math.abs(steps) * COACH_M) / 10) * 10 };
}

/* ---------------- calendar ---------------- */

/** A calendar event for the trip, with a reminder 3 hours before, to open in any calendar app. */
export function journeyIcs(j, link) {
  const fl = isFlight(j);
  const end = fl ? j.to : stopOf(j); // where you get off, not where the train ends
  const theirs = j.for ? `For ${j.for}: ` : "";
  // No arrival saved: an end from the timetable's length, else none (never 1970)
  const endAt = j.arr || (j.schedMin > 0 ? new Date(Date.parse(j.dep) + j.schedMin * 60000).toISOString() : null);
  const seat = [j.cls, j.coach, j.seat].filter(Boolean).join(" · ");
  const lines = [
    fl ? `Flight ${flightNo(j.no)} ${j.name || ""}`.trim() : `Train ${j.no} ${j.name || ""}`.trim(),
    `${j.from.name} (${j.from.code}) to ${end.name} (${end.code})`,
    seat ? `Seat: ${seat}` : null,
    j.pnr ? `PNR: ${j.pnr}` : null,
    j.bookingCode ? `Booking code: ${j.bookingCode}` : null,
    j.notes ? `Notes: ${j.notes}` : null,
    link ? `Live status: ${link}` : null,
  ].filter(Boolean);
  return calendar([
    {
      id: j.id,
      start: j.dep,
      end: endAt,
      title: `${theirs}${fl ? "✈️" : "🚆"} ${j.no} ${j.from.code} → ${end.code}`,
      place: fl ? `${j.from.name} airport (${j.from.code})` : `${j.from.name} railway station`,
      lines,
      remind: { hours: 3, text: `${fl ? "Flight" : "Train"} ${j.no} leaves ${j.from.name} in 3 hours` },
    },
  ]);
}

/* ---------------- what changed ---------------- */

// What Track watches on a saved trip. Times are logged when they move 10 minutes or more from the
// last logged value (estimates drift a minute here and there); everything else whenever it changes.
const TIME_KEYS = ["dep", "arr"];
const TIME_STEP_MIN = 10;

/** The watched facts from a flight's status. */
export function flightSnapshot(f) {
  return {
    dep: f.departure?.revised || f.departure?.sched || null,
    arr: f.arrival?.revised || f.arrival?.sched || null,
    gate: f.departure?.gate || null,
    terminal: f.departure?.terminal || null,
    belt: f.arrival?.belt || null,
    plane: f.aircraft?.model || null,
    cancelled: f.status?.phase === "cancelled" ? true : null,
  };
}

/** Gate and terminal you leave from: the live ones last seen on this phone, so a lost signal never takes them away. */
export const departsFrom = (j) => ({ gate: j?.gate || j?.lastSeen?.gate || null, terminal: j?.terminal || j?.lastSeen?.terminal || null });

/** The watched facts from a train run, at your stations. */
export function runSnapshot(j, data) {
  const halts = (data?.stops || []).filter((x) => x.halts);
  const a = halts.find((x) => x.code === j.from.code);
  const b = halts.find((x) => x.code === stopOf(j).code);
  const t = (x, k) => (x ? x.actual?.[k] || x.expected?.[k] || x.sched?.[k] || null : null);
  return {
    stop: b?.code || null, // which stop the arrival facts are for (see noteChanges)
    dep: t(a, "dep"),
    // After your own report the source's forecasts are dropped: the bare timetable isn't news
    arr: data?.status?.toldByYou && b && !b.actual?.arr && !b.expected?.arr ? null : t(b, "arr"),
    platform: a?.platform || null,
    toPlatform: b?.platform || null,
    cancelled: data?.status?.phase === "cancelled" ? true : null,
  };
}

/**
 * Compare with what was seen last, keep a log of real changes, and save only if something moved.
 * changes: newest last, at most 30: { at, key, from, to }
 */
/**
 * The same plane, however a source spells it: "Airbus A320neo" and "Airbus A320 NEO" are one
 * type (two sources, two spellings), not a swap.
 */
export const planeKey = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
export const samePlane = (a, b) => planeKey(a) === planeKey(b);

export function noteChanges(j, snap, now = Date.now()) {
  if (!j || !snap) return [];
  const seen = { ...(j.lastSeen || {}) };
  const found = [];
  let dirty = false;
  // You changed where you get off: the arrival facts are for another stop now. They start again
  // from what's seen there; that's not a change on the railway's side.
  if (snap.stop && seen.stop && snap.stop !== seen.stop) {
    delete seen.arr;
    delete seen.toPlatform;
    seen.stop = snap.stop;
    dirty = true;
  }
  for (const [key, value] of Object.entries(snap)) {
    if (value == null) continue;
    const was = seen[key];
    if (was == null) {
      seen[key] = value;
      dirty = true;
      continue;
    }
    if (TIME_KEYS.includes(key)) {
      if (Math.abs(Date.parse(value) - Date.parse(was)) >= TIME_STEP_MIN * 60000) {
        found.push({ at: new Date(now).toISOString(), key, from: was, to: value });
        seen[key] = value;
        dirty = true;
      }
    } else if (key === "plane" ? !samePlane(value, was) : String(value) !== String(was)) {
      found.push({ at: new Date(now).toISOString(), key, from: was, to: value });
      seen[key] = value;
      dirty = true;
    }
  }
  if (dirty) updateJourney(j.id, { lastSeen: seen, ...(found.length ? { changes: [...(j.changes || []), ...found].slice(-30) } : {}) });
  return found;
}

/* ---------------- connections ---------------- */

const PLACE_NOISE = new Set(["jn", "junction", "airport", "international", "intl", "cantt", "city", "station", "terminal", "central", "road", "the"]);
const placeWords = (name) => new Set(String(name || "").toLowerCase().replace(/\([^)]*\)/g, " ").split(/[^a-z]+/).filter((w) => w.length >= 4 && !PLACE_NOISE.has(w)));

/**
 * Is b a connection from a? Same place (code, or a shared place word: "Hyderabad" and
 * "Hyderabad Deccan"), leaving after a arrives, within 12 hours. Only the time between them, by
 * the timetables: how long getting across takes depends on things Track can't see (traffic,
 * queues), so it never says whether that's enough.
 * → { minutes, place, kinds } or null
 */
export function connection(a, b) {
  if (!a?.arr || !b?.dep || calledOff(a) || calledOff(b)) return null;
  const gap = Math.round((Date.parse(b.dep) - Date.parse(a.arr)) / 60000);
  if (gap < 0 || gap > 12 * 60) return null;
  const end = stopOf(a);
  const wa = placeWords(end.name);
  const same = end.code === b.from.code || [...placeWords(b.from.name)].some((w) => wa.has(w));
  if (!same) return null;
  const kinds = `${isFlight(a) ? "flight" : "train"}>${isFlight(b) ? "flight" : "train"}`;
  return { minutes: gap, place: String(end.name).replace(/\s*\(.*\)$/, ""), kinds };
}

/* ---------------- your data: export, import, delete ---------------- */

/** Every saved trip, as a file's contents. */
export function exportJourneys(extra = {}) {
  return JSON.stringify({ app: "Track", version: 1, exportedAt: new Date().toISOString(), journeys: loadJourneys().map(({ ride, ...j }) => j), ...extra }, null, 2);
}

/**
 * Trips from an exported file, merged: a trip you already have (same train or flight, day and
 * stations) only has its gaps filled, not doubled. Anything that isn't a trip is skipped.
 * → { added, had, skipped, full, ids }   had: already here   ids: a trip's id in the file → its id here, where they differ
 */
export function importJourneys(text) {
  // Saved once at the end: a write for every trip froze the phone. If they don't all fit, one at a
  // time instead, so what does fit is kept.
  batch = loadJourneys();
  let r;
  let list;
  try {
    r = readTrips(text);
  } finally {
    list = batch;
    batch = null;
  }
  if (r.added + r.had && !saveAll(list)) return readTrips(text);
  if (r.added + r.had) changed();
  return r;
}

function readTrips(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("That file isn't a Track export.");
  }
  const list = Array.isArray(data) ? data : data?.journeys;
  if (!Array.isArray(list)) throw new Error("That file isn't a Track export.");
  const code = (x) => x && typeof x.code === "string" && typeof x.name === "string";
  const iso = (x) => typeof x === "string" && Date.parse(x) > Date.parse("1950-01-01") && Date.parse(x) < Date.parse("2200-01-01");
  const ids = new Map();
  const before = new Set(loadJourneys().map((j) => j.id));
  let added = 0;
  let had = 0;
  let skipped = 0;
  let full = false; // good trips this phone had no room for
  for (const j of list.slice(0, MAX)) {
    const ok = j && typeof j.no === "string" && /^[A-Z0-9]{2,8}$/.test(j.no) && code(j.from) && code(j.to) && iso(j.dep) && (j.arr == null || iso(j.arr)) && /^\d{4}-\d{2}-\d{2}$/.test(j.startDate || "");
    if (!ok) {
      skipped++;
      continue;
    }
    // Only fields Track uses, as plain values: nothing from the file runs or renders as markup
    // Every field Track keeps on a trip, so a backup round trip (or Undo) loses nothing
    const keep = ["id", "kind", "no", "name", "startDate", "dep", "arr", "depTz", "arrTz", "fromArr", "schedMin", "km", "cls", "coach", "seat", "pnr", "pnrLinked", "bookingCode", "notes", "for", "aircraft", "stopOverride", "booking", "result", "changes", "lastSeen", "createdAt", "travellers", "timeCheck", "classes", "coachOrder", "gate", "terminal", "told", "tellSkip", "filledAt", "planned", "noTimes", "pastAt", "caughtAt"];
    const clean = Object.fromEntries(keep.filter((k) => j[k] !== undefined).map((k) => [k, j[k]]));
    clean.from = { code: j.from.code, name: j.from.name };
    clean.to = { code: j.to.code, name: j.to.name };
    const saved = addJourney(tidyTrip(clean), { keepMine: true });
    if (!saved) (skipped++, (full = true));
    else {
      before.has(saved.id) ? had++ : added++;
      if (typeof j.id === "string" && saved.id !== j.id) ids.set(j.id, saved.id);
    }
  }
  return { added, had, skipped, full, ids };
}

/** The saved trips exactly as stored, and putting them back as they were (Undo after Delete all). */
export function snapshotJourneys() {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}
export function restoreJourneys(raw) {
  if (raw == null) return false;
  try {
    localStorage.setItem(KEY, raw);
  } catch {
    return false;
  }
  changed();
  return true;
}

/** Delete every saved trip from this device. */
export function clearJourneys() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* nothing to clear */
  }
  changed();
}
