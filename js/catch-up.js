// Past flights that Track wasn't open for: how they went, fetched afterwards. Up to two days back the
// flight itself is still there (times, gates, plane); up to two weeks back its record has the real
// times and the plane; and up to a year back one lookup, made once per trip and kept, has the rest.
// Each trip is asked for at most every six hours.

import { sortedJourneys, journeyById, updateJourney, recordFlight, flownOn, historyRow, rowSteps, isFlight } from "./journeys.js";
import { runRecord, keepRunRecord, distilRow, distilFlight } from "./trip-record.js";
import { get as getLive } from "./live.js";
import { api } from "./api.js";
import { addDays, todayIn, IST } from "./util.js";

const EVERY = 6 * 3600e3;
const YEAR = 360; // days a past flight can be looked up for
const asked = new Map(); // trip id → when, for this visit; caughtAt keeps it between visits
const back = (n) => addDays(todayIn(IST), -n);

/** Still missing something its record could have: when it left or got in, the plane, gates or terminals. */
const lacking = (j) => {
  if (!isFlight(j) || j.startDate < back(YEAR) || (j.pastAt && j.startDate < back(14))) return false;
  const r = runRecord("flight", j.no, j.startDate);
  return !j.result?.complete || !(r?.row || (r?.plane?.reg && r.dep?.gate && r.arr?.gate && r.dep?.terminal && r.arr?.terminal));
};

const askedAt = (j) => Math.max(asked.get(j.id) || 0, Date.parse(j.caughtAt || "") || 0);

/** One past day of a flight, looked up once by the server and kept there. → the flight, { none } or null. */
export const pastFlight = (no, date, from, to) =>
  api("/api/flight/past", { no: no.replace(/\s+/g, ""), date, ...(from ? { from, to } : {}) }, { retries: 0 }).catch((err) => (err?.code === "no_record" ? { none: true } : null));

// The time an end is known by when no gate time was kept. A take-off or a touchdown isn't one
const endTime = (end, runway) => [end.revised, end.actual].find((x) => x && x !== end.runway && x !== runway?.actual) || end.actual || null;

/** Its times and delays, in the shape a trip's record has. */
export const pastRow = (f) => ({
  ...f.times,
  out: { ...f.times.out, actual: f.times.out.actual || endTime(f.departure, f.times.off) },
  in: { ...f.times.in, actual: f.times.in.actual || endTime(f.arrival, f.times.on) },
  depDelay: f.status.delayDep,
  arrDelay: f.status.delayArr,
});

/** Put how it went on the trip. rec: out/off/on/in times and delays; ends: the airports as looked up. */
function fill(cur, rec, ends) {
  // Each end's own time zone: today's reply can be another leg of the same number
  const zone = (end) => ends.find((x) => x?.code === end.code)?.tz;
  const tzs = cur.noTimes ? [zone(cur.from), zone(cur.to)] : [];
  if (!cur.result?.complete && rec.out && rec.in && tzs.every(Boolean)) {
    const was = Object.fromEntries(Object.entries(cur.result || {}).filter(([, v]) => v != null));
    const { result, dep, arr, schedMin } = flownOn(cur, rec);
    // An old pass added before its times were found: it has them now
    const times = cur.noTimes ? { noTimes: false, dep, arr, schedMin, depTz: tzs[0], arrTz: tzs[1] } : {};
    updateJourney(cur.id, { ...times, result: { ...was, ...Object.fromEntries(Object.entries(result).filter(([, v]) => v != null)) } });
  } else if (cur.result?.complete && !cur.result.steps?.length && rowSteps(rec).length) updateJourney(cur.id, { result: { ...cur.result, steps: rowSteps(rec) } });
}

/** Fill in one past flight. → true when it learned something. */
export async function catchUpFlight(j, now = Date.now()) {
  if (!lacking(j) || navigator.onLine === false) return false;
  if (now - askedAt(j) < EVERY) return false;
  asked.set(j.id, now);
  const key = ["flight", j.no, j.startDate];
  const before = JSON.stringify([j.result?.arrActual, j.result?.depActual, runRecord(...key), j.result?.steps, !!j.pastAt]);
  let answered = false;
  // "No record" is an answer too; only no signal, or a source that is down, is asked again sooner
  const ask = (d) => getLive("flight", j.no, d, { free: true }).catch((err) => ((answered ||= err?.status === 404), null));
  if (j.startDate >= back(2)) {
    const f = await ask(j.startDate);
    if (f) (answered = true), recordFlight(f);
  }
  const cur = journeyById(j.id);
  if (cur && cur.startDate >= back(14) && lacking(cur))
    for (const d of [todayIn(IST), back(1)]) {
      const f = await ask(d);
      if (!f) continue;
      answered = true;
      const rec = historyRow(f, cur);
      if (!rec) break;
      fill(cur, rec, [f.departure, f.arrival]);
      keepRunRecord(...key, distilRow(rec, f));
      break;
    }
  // Still not all of it: the one lookup that has a past day's gates, belt, plane and times
  const left = journeyById(j.id);
  if (left && !left.pastAt && left.startDate <= back(1) && lacking(left)) {
    const f = await pastFlight(j.no, j.startDate, j.from.code, j.to.code);
    if (f) {
      answered = true;
      if (f.status?.phase === "landed") {
        fill(left, pastRow(f), [f.departure, f.arrival]);
        keepRunRecord(...key, distilFlight(f));
      }
      // Asked and answered: a day that's over doesn't change (yesterday's may still be being written up)
      if (f.none || f.status?.phase !== "pre") updateJourney(j.id, { pastAt: new Date(now).toISOString(), ...(f.distanceKm && !left.km ? { km: f.distanceKm } : {}) });
    }
  }
  const after = journeyById(j.id);
  if (!after) return false;
  const learned = before !== JSON.stringify([after.result?.arrActual, after.result?.depActual, runRecord(...key), after.result?.steps, !!after.pastAt]);
  if (answered) updateJourney(j.id, { caughtAt: new Date(now).toISOString() });
  else asked.delete(j.id); // no signal, or the source is down: next time
  return learned;
}

/** The last few past flights, quietly, when the app opens. */
export async function catchUpFlights() {
  for (const j of sortedJourneys("past").filter((x) => lacking(x) && Date.now() - askedAt(x) >= EVERY).slice(0, 3)) await catchUpFlight(j).catch(() => false);
}
