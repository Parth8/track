// What the extra flight data means for the person waiting: plain rules, stated here, no model.
//
// History: a flight counts as on time when it left the gate within 15 minutes of schedule (the
// airline industry's own line). "Usually" is the middle day of the recent ones (the median), so
// one bad night doesn't set it.
//
// Turnaround: when the plane flying in is due at the gate, against our departure. Only that: how
// long the airline needs to turn it round isn't in the data, so Track doesn't guess it. Due at
// the gate at or after our departure time is a fact (it can't leave on time); within the hour
// before it, the minutes are said as they are.

import { taxiIn } from "./util.js";

export const ON_TIME_MIN = 15;

const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  if (!s.length) return null;
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2);
};

/** { days, onTime, cancelled, typical, text, bars } from the recent days of this flight, or null. */
export function historySummary(rows) {
  const days = (rows || []).filter((r) => r.cancelled || Number.isFinite(r.depDelay));
  if (days.length < 3) return null;
  const flown = days.filter((r) => !r.cancelled && Number.isFinite(r.depDelay));
  const onTime = flown.filter((r) => r.depDelay <= ON_TIME_MIN).length;
  const cancelled = days.filter((r) => r.cancelled).length;
  const typical = median(flown.map((r) => r.depDelay));
  let usually = null;
  if (typical != null) {
    if (typical <= -5) usually = `Usually leaves ${-typical} min early`;
    else if (typical < 5) usually = "Usually leaves on time";
    else usually = `Usually leaves ${typical} min late`;
  }
  const record = `Within 15 min ${onTime} of the last ${flown.length} days`;
  return {
    days: days.length,
    onTime,
    flown: flown.length,
    cancelled,
    typical,
    text: [usually, record, cancelled ? `${cancelled} cancelled` : null].filter(Boolean),
    // Oldest first, for a left-to-right strip
    bars: [...days].reverse().map((r) => ({ date: r.date, delay: r.cancelled ? null : r.depDelay, cancelled: r.cancelled })),
  };
}

/** When the plane flying in reaches our gate: actual, live estimate, airline estimate, schedule. */
export function inboundAtGate(ib) {
  if (!ib) return null;
  if (ib.times?.in?.actual) return { at: ib.times.in.actual, how: "actual" };
  // A live landing estimate plus its own taxi in, or 5 minutes when the source gives none
  if (ib.liveEta) return { at: new Date(Date.parse(ib.liveEta) + (taxiIn(ib.times) ?? 5 * 60000)).toISOString(), how: "live" };
  if (ib.times?.in?.est) return { at: ib.times.in.est, how: "estimate" };
  if (ib.times?.in?.sched) return { at: ib.times.in.sched, how: "schedule" };
  return null;
}

/**
 * When the inbound plane reaches the gate, against our departure.
 * { gapMin, verdict: "here" | "ok" | "close" | "after", gate }
 *   after: due at the gate at or after our departure time; close: within the hour before it
 */
export function turnaround(f, now = Date.now()) {
  const ib = f?.inbound;
  if (!ib || f.status?.phase !== "pre" || ib.phase === "cancelled" || ib.phase === "diverted") return null;
  const gate = inboundAtGate(ib);
  const out = f.departure?.revised || f.departure?.sched;
  if (!gate || !out) return null;
  const gapMin = Math.round((Date.parse(out) - Date.parse(gate.at)) / 60000);
  let verdict = "ok";
  if (gate.how === "actual" || (ib.landed && Date.parse(gate.at) <= now)) verdict = "here";
  else if (gapMin <= 0) verdict = "after";
  else if (gapMin < 60) verdict = "close";
  return { gapMin, verdict, gate };
}
