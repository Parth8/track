// A train run or flight from one day, shown for another: the timetable moved to the asked-for day
// (planAhead), or a past day rebuilt from the flight's own record of it (flightFromRecord). Pure:
// no screens, no storage, so every rule here is tested (tests/plan-day.test.mjs).

import { tzOffset } from "./util.js";

/** A past flight from its record: the day's real schedule and when it really left and arrived. */
export function flightFromRecord(p, rec) {
  if (rec.cancelled) return { status: { ...p.status, phase: "cancelled", planned: false, past: true, reported: true } };
  const dep = { ...p.departure, ...(rec.dep || {}), sched: rec.out?.sched || p.departure.sched, revised: rec.out?.actual || null, actual: rec.out?.actual || null };
  const arr = { ...p.arrival, ...(rec.arr || {}), sched: rec.in?.sched || p.arrival.sched, revised: rec.in?.actual || null, actual: rec.in?.actual || null };
  // The plane that flew that day, only when the day's own record names it (often it doesn't)
  const plane = rec.reg || rec.type ? { ...(p.aircraft || {}), reg: rec.reg || null, code: rec.type || p.aircraft?.code || null } : p.aircraft;
  return {
    departure: dep,
    arrival: arr,
    aircraft: plane,
    // Take-off and landing too, and the plan filed for that day, when the record has them
    times: Object.fromEntries(["out", "off", "on", "in"].map((k) => [k, { sched: rec[k]?.sched || p.times?.[k]?.sched || null, est: null, actual: rec[k]?.actual || null }])),
    plan: rec.plan ? { ...rec.plan } : null,
    status: { ...p.status, phase: rec.diverted ? "diverted" : arr.actual ? "landed" : "air", planned: false, past: true, record: true, reported: true, leftGate: !!dep.actual, delayDep: rec.depDelay, delayArr: rec.arrDelay },
  };
}

/** A run or flight from one day, moved to another, with no live parts: what the timetable says. */
export function planAhead(data, fromDate, toDate, mode) {
  let shift = Date.parse(`${toDate}T00:00:00Z`) - Date.parse(`${fromDate}T00:00:00Z`);
  // Same local clock time on the new day: across a clock change (London in March, New York in
  // November) whole UTC days would put every time an hour out
  const tz = mode === "flight" ? data.departure?.tz : null;
  const ref = Date.parse(data.departure?.sched || "");
  if (tz && Number.isFinite(ref)) shift += (tzOffset(tz, new Date(ref)) - tzOffset(tz, new Date(ref + shift))) * 60000;
  // The railway's own answer for that day, without anything a traveller told about it
  const json = JSON.stringify(data.raw || data).replace(/"(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2}))"/g, (_, t) => JSON.stringify(new Date(Date.parse(t) + shift).toISOString()));
  const x = JSON.parse(json);
  x.date = toDate;
  if (mode === "train") {
    x.status = { phase: "not_started", delayMin: null, planned: true, lastUpdated: null };
    x.position = { kmDone: 0, kmTotal: x.position?.kmTotal ?? x.stops.at(-1)?.km ?? 0, stationCode: null, state: "planned" };
    // Platforms come from another day's run: likely, not known, and shown that way
    x.stops = x.stops.map(({ by, ...st }) => ({ ...st, passed: false, actual: { arr: null, dep: null }, expected: { ...st.sched }, delay: { arr: null, dep: null }, platformUsual: !!st.platform }));
  } else {
    x.status = { ...x.status, phase: "pre", delayDep: null, delayArr: null, planned: true, leftGate: false, reported: false, raw: "" };
    x.departure = { ...x.departure, revised: x.departure.sched, actual: null, runway: null, gate: null };
    x.arrival = { ...x.arrival, revised: x.arrival.sched, actual: null, runway: null, gate: null, belt: null, liveEta: null };
    // Another day's actual and estimated times, and its plane, aren't this day's
    if (x.times) x.times = Object.fromEntries(Object.entries(x.times).map(([k, t]) => [k, { sched: t?.sched || null, est: null, actual: null }]));
    if (x.aircraft) x.aircraft = { model: x.aircraft.model || null, code: x.aircraft.code || null, maker: x.aircraft.maker || null, reg: null, hex: null };
    x.inbound = null;
    x.position = null;
    x.track = null;
    x.progress = null;
  }
  return x;
}
