// What a change to one leg does to the rest of the journey: the flight now lands 90 minutes late,
// so the train after it leaves 1h 10m later instead of 2h 40m. Only arithmetic on times that were
// reported or are on your ticket: whether that's long enough depends on queues Track can't see.

import { peek, stampOf } from "./live.js";
import { flightSnapshot, rightLeg, runSnapshot } from "./journeys.js";
import { flightArrival, LATE_FROM } from "./util.js";
import { legStates, isStay } from "./plans.js";
import { projectRun } from "./projection.js";
import { withTravellerReports } from "./run-end.js";

const t = (iso) => (iso ? Date.parse(iso) : NaN);
const DAY_MIN = 24 * 60;

/** The latest known times of a saved trip: the live copy on this phone, else what was seen last. */
export function expectedTimes(j) {
  const fl = j.kind === "flight";
  const data = peek(fl ? "flight" : "train", j.no, j.startDate);
  // A copy built from the timetable or another day says nothing about this one
  const live = data && rightLeg(data, j) && !data.status?.planned && !data.status?.past ? data : null;
  const snap = live ? (fl ? { ...flightSnapshot(live), arr: flightArrival(live).time } : runSnapshot(j, projectRun(withTravellerReports(live, j.no, j.startDate)))) : {};
  const seen = j.lastSeen || {};
  const stop = (j.stopOverride || j.to)?.code;
  const seenArr = !seen.stop || seen.stop === stop ? seen.arr : null; // the arrival seen was for another stop
  return {
    dep: j.result?.depActual || (fl && live?.departure?.actual) || snap.dep || seen.dep || null,
    arr: j.result?.arrActual || j.told?.arr?.at || snap.arr || seenArr || null,
    arrived: !!(j.result?.arrActual || j.told?.arr?.at || (fl && live?.status?.phase === "landed")),
    cancelled: !!(live ? snap.cancelled : seen.cancelled),
    heard: live ? stampOf(live) || null : null, // when the source last said so; null: an earlier check
  };
}

/** A leg with its trip's latest times beside the planned ones: expDep, expArr, arrived, cancelled. */
export function withExpected(leg) {
  if (!leg.trip) return leg;
  const e = expectedTimes(leg.trip);
  return { ...leg, expDep: e.dep, expArr: e.arr, arrived: e.arrived, cancelled: e.cancelled, heard: e.heard };
}

/**
 * Every leg running late (or cancelled) and what it does to the legs after it: the next one, and
 * the next train or flight if that's a later one (a cab waits; a flight doesn't).
 * → [{ leg, late, at, arrived, cancelled, heard, hits: [{ leg, minutes, planned }] }]
 *   minutes: from getting in to the next leaving, by the latest times (negative: it leaves first)
 */
export function knockOns(all, now = Date.now()) {
  const legs = all.filter((l) => !isStay(l)); // a hotel's check-in doesn't leave without you
  const states = legStates(legs, now);
  const out = [];
  legs.forEach((a, i) => {
    const late = Math.round((t(a.expArr) - t(a.arr)) / 60000);
    if (!a.cancelled && !(late >= LATE_FROM)) return;
    const after = legs.slice(i + 1).filter((l) => Number.isFinite(t(l.dep)) && !l.cancelled);
    const fixed = after.find((l) => l.mode === "train" || l.mode === "flight" || l.mode === "ferry" || l.mode === "bus");
    const hits = [...new Set([after[0], fixed])]
      .filter(Boolean)
      // It has left, and you're in: whatever happened, happened
      .filter((l) => states[legs.indexOf(l)] !== "done" && !(t(l.expDep || l.dep) <= now && (a.arrived || a.cancelled)))
      .map((l) => ({
        leg: l,
        minutes: Math.round((t(l.expDep || l.dep) - t(a.expArr || a.arr)) / 60000),
        planned: Math.round((t(l.dep) - t(a.arr)) / 60000),
      }))
      // A flight home next week isn't touched by a late train today
      .filter((x) => !(x.planned > DAY_MIN));
    if (hits.length) out.push({ leg: a, late, at: a.expArr, arrived: !!a.arrived, cancelled: !!a.cancelled, heard: a.heard ?? null, hits });
  });
  return out;
}
