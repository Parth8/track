// A trip on its live page: is it one of yours, what it would be saved as, and what its picture says.

import { clock } from "./util.js";
import { flightJourney, flightTrips, isFlight, SEATED, sortedJourneys, stopOf, tripOnRun } from "./journeys.js";
import { myPhoto, personPhoto } from "./people.js";

/** The same trip in your list: same run, day and stop (you on the train and Mum getting off elsewhere are two). */
export function savedAs({ mode, no, date, stop = null }) {
  const n = String(no).replace(/\s+/g, "");
  return (mode === "flight" ? flightTrips(n, date)[0] : sortedJourneys("all").find((j) => !isFlight(j) && j.no === n && j.startDate === date && (!stop || stopOf(j).code === stop))) || null;
}

/** The run on this page as a trip to save, for you (who: null) or someone you follow. */
export function tripFromRun({ mode, date, stop = null, board = null }, d, who = null) {
  if (mode === "flight") return flightJourney(d, { for: who });
  const halts = d.stops.filter((x) => x.halts);
  // Where they board, when the link says (it was shared from a trip boarding along the way)
  const a = halts.find((x) => x.code === board) || halts[0];
  const b = halts.find((x) => x.code === stop) || halts.at(-1);
  return {
    no: d.number,
    name: d.name || "",
    startDate: date,
    from: { code: a.code, name: a.name },
    to: { code: b.code, name: b.name },
    dep: a.sched.dep || a.sched.arr,
    arr: b.sched.arr || b.sched.dep,
    km: Number.isFinite(b.km) && Number.isFinite(a.km) ? Math.round(b.km - a.km) : null,
    for: who,
  };
}

/**
 * The share picture, with what your saved trip knows: whose it is and their photo, your coach
 * and seat, where you board. Someone else's coach and seat stay off it.
 */
export function withTrip(sh, { mode, no, date }, trip = null) {
  const n = String(no || "").replace(/\s+/g, "");
  // The trip the page is showing; else yours on it before anyone else's
  const j = trip || tripOnRun(mode, n, date);
  if (!sh || !j) return sh;
  const mine = !j.for;
  const extra = { who: j.for || null, mine, photo: mine ? myPhoto() : personPhoto(j.for) };
  const seat = mine && j.seat ? { label: mode === "flight" || SEATED.has(j.cls) ? "Seat" : "Berth", value: j.seat } : null;
  const own = (sh.fields || []).filter((x) => x?.value);
  if (mode === "flight") return { ...sh, ...extra, fields: [...own, seat].filter(Boolean) };
  const board = j.from?.code && j.from.code !== sh.fromCode ? { fromCode: j.from.code, fromName: j.from.name.replace(/\s*\(.*\)$/, ""), fromTime: clock(j.dep), leaves: j.dep } : {};
  return { ...sh, ...extra, ...board, fields: [mine && j.coach ? { label: "Coach", value: j.coach } : null, seat, ...own].filter(Boolean) };
}
