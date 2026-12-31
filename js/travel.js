// What past trips add up to beyond the totals: every place stamped, and the planes, trains and records.
// From saved facts only. No drawing here.

import { duration, flightNo, IST } from "./util.js";
import { stopOf } from "./journeys.js";
import { runRecord } from "./trip-record.js";

/** Every station and airport you've set off from or arrived at, oldest first. trips: past ones, yours. */
export function placesBeen(trips) {
  const seen = new Map();
  for (const j of [...trips].sort((a, b) => Date.parse(a.dep) - Date.parse(b.dep)))
    for (const [p, at, tz] of [[j.from, j.dep, j.depTz], [stopOf(j), j.arr || j.dep, j.arrTz]]) {
      if (!p?.code || !Number.isFinite(Date.parse(at))) continue;
      const kind = j.kind === "flight" ? "flight" : "train";
      const key = `${kind}|${p.code}`; // (HYD the airport isn't HYB the station, nor any code they share)
      const was = seen.get(key);
      was ? was.n++ : seen.set(key, { code: p.code, name: p.name || p.code, kind, at, tz: tz || IST, n: 1 });
    }
  return [...seen.values()];
}

/** Never quite straight, but always the same for a place. */
export const stampTilt = (code) => `${([...code].reduce((n, c) => n + c.charCodeAt(0), 0) % 17) - 8}deg`;


const times = (n) => (n === 1 ? "once" : n === 2 ? "twice" : `${n} times`);

/**
 * What your past trips add up to beyond the totals, each from saved facts only: the planes you've
 * flown, your highest and fastest flight, airlines, the train you ride most, your longest time on
 * board. trips: past trips, already filtered to whose they are. → points for an insight card.
 */
export function travelFacts(trips) {
  const flights = trips.filter((j) => j.kind === "flight");
  const trains = trips.filter((j) => j.kind !== "flight");
  const rec = (j) => runRecord("flight", j.no, j.startDate) || {};
  const pts = [];
  const count = (list, key) => {
    const m = new Map();
    for (const j of list) {
      const k = key(j);
      if (k) m.set(k, (m.get(k) || 0) + 1);
    }
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  };
  const planes = count(flights, (j) => rec(j).plane?.model || j.aircraft);
  if (planes.length) pts.push({ tone: "info", icon: "jetNarrow", text: `Planes you've flown: ${planes.slice(0, 3).map(([m, n]) => `${m} ${times(n)}`).join(", ")}${planes.length > 3 ? `, and ${planes.length - 3} more` : ""}.` });
  const regs = new Set(flights.map((j) => rec(j).plane?.reg).filter(Boolean));
  if (regs.size > 1) pts.push({ tone: "info", icon: "plane", text: `${regs.size} different planes, by registration.` });
  const high = flights.map((j) => ({ j, ft: rec(j).flown?.peakFt })).filter((x) => x.ft > 0).sort((a, b) => b.ft - a.ft)[0];
  if (high) pts.push({ tone: "info", icon: "up", text: `Highest you've flown: ${high.ft.toLocaleString("en-US")} ft, ${flightNo(high.j.no)} ${high.j.from.name} to ${high.j.to.name}.` });
  const fast = flights.map((j) => ({ j, v: rec(j).flown?.topKmh })).filter((x) => x.v > 0).sort((a, b) => b.v - a.v)[0];
  if (fast) pts.push({ tone: "info", icon: "timer", text: `Fastest over the ground: ${fast.v.toLocaleString("en-US")} km/h, ${flightNo(fast.j.no)}.` });
  const airlines = count(flights, (j) => j.name);
  if (airlines.length > 1) pts.push({ tone: "info", icon: "globe", text: `Airlines: ${airlines.slice(0, 3).map(([a, n]) => `${a} ${times(n)}`).join(", ")}.` });
  const ride = count(trains, (j) => `${j.no} ${j.name || ""}`.trim())[0];
  if (ride && ride[1] > 1) pts.push({ tone: "info", icon: "trainFront", text: `The train you take most: ${ride[0]}, ${times(ride[1])}.` });
  const onBoard = (j) => (j.result?.travelMin > 0 ? j.result.travelMin : j.schedMin > 0 && !j.stopOverride ? j.schedMin : 0); // as the total counts it
  const longest = trips.filter(onBoard).sort((a, b) => onBoard(b) - onBoard(a))[0];
  if (longest) pts.push({ tone: "info", icon: "timer", text: `Longest time on board: ${duration(onBoard(longest) * 60000)}, ${longest.from.name} to ${stopOf(longest).name}.` });
  return pts;
}
