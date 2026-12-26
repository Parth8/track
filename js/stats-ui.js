// Travel added up, drawn one way wherever it shows (the You screen; one line on Trips): each
// number as a headline with what it counts under it, in a card of its own. It reads as a
// summary, never as something to tap, so it can't be mistaken for the filters above it.

import { h, duration, fmtMin, LATE_FROM, flightNo } from "./util.js";
import { runRecord } from "./trip-record.js";

const fmt = (n) => new Intl.NumberFormat("en-IN").format(n);
const tile = (value, label, kind = "") => h("div", { class: `p-stat ${kind}`.trim() }, h("strong", { class: "tn" }, value), h("span", { text: label }));

/**
 * st: pastStats(...). upcoming: how many are coming up (the You screen), or null.
 * brief: the year's card below covers every trip, with its kilometres and share on time: not twice.
 */
export function statsCard(st, { upcoming = null, brief = false } = {}) {
  const trains = st.count - st.flights;
  const tiles = [
    tile(fmt(st.count), st.count === 1 ? "trip taken" : "trips taken"),
    upcoming != null ? tile(fmt(upcoming), "coming up") : null,
    trains && !brief ? tile(`${fmt(st.km)} km`, `by train · ${trains} trip${trains === 1 ? "" : "s"}`, "train") : null,
    st.flights && !brief ? tile(`${fmt(st.kmAir)} km`, `flown · ${st.flights} flight${st.flights === 1 ? "" : "s"}`, "flight") : null,
    st.minutes > 0 ? tile(duration(st.minutes * 60000), "on board") : null,
    st.recorded && !brief ? tile(`${Math.round((st.onTime / st.recorded) * 100)}%`, `arrived within 15 min, of ${st.recorded} followed`) : null,
    st.places > 1 ? tile(fmt(st.places), "stations and airports") : null,
  ].filter(Boolean);
  // The middle arrival, from 3 or more followed trips: said as what it is, the typical arrival
  const typical =
    st.medianDelay != null && st.recorded >= 3
      ? `Typical arrival: ${Math.abs(st.medianDelay) < LATE_FROM ? "on time" : `${fmtMin(Math.abs(st.medianDelay))} ${st.medianDelay > 0 ? "late" : "early"}`}, from ${st.recorded} trips Track followed.`
      : null;
  return h(
    "section",
    { class: "stat-card", "aria-label": "Your travel, added up" },
    h("div", { class: "p-stats" }, tiles),
    typical ? h("p", { class: "stat-card-note", text: typical }) : null
  );
}

/** The same totals in one line, above a list of trips. */
export function statsLine(st, { title }) {
  const trains = st.count - st.flights;
  const parts = [
    `${fmt(st.count)} trip${st.count === 1 ? "" : "s"} taken`,
    trains && st.km ? `${fmt(st.km)} km by train` : null,
    st.flights && st.kmAir ? `${fmt(st.kmAir)} km flown` : null,
    st.minutes > 0 ? `${duration(st.minutes * 60000)} on board` : null,
    st.recorded ? `${st.onTime} of ${st.recorded} arrived within 15 min` : null,
  ].filter(Boolean);
  return h("section", { class: "stat-line", "aria-label": title }, h("h3", { class: "section-label", text: title }), h("p", {}, ...parts.flatMap((x, i) => [i ? " · " : null, h("span", { class: "nobr", text: x })]).filter(Boolean)));
}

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
  if (high) pts.push({ tone: "info", icon: "up", text: `Highest you've flown: ${high.ft.toLocaleString("en-IN")} ft, ${flightNo(high.j.no)} ${high.j.from.name} to ${high.j.to.name}.` });
  const fast = flights.map((j) => ({ j, v: rec(j).flown?.topKmh })).filter((x) => x.v > 0).sort((a, b) => b.v - a.v)[0];
  if (fast) pts.push({ tone: "info", icon: "timer", text: `Fastest over the ground: ${fast.v.toLocaleString("en-IN")} km/h, ${flightNo(fast.j.no)}.` });
  const airlines = count(flights, (j) => j.name);
  if (airlines.length > 1) pts.push({ tone: "info", icon: "globe", text: `Airlines: ${airlines.slice(0, 3).map(([a, n]) => `${a} ${times(n)}`).join(", ")}.` });
  const ride = count(trains, (j) => `${j.no} ${j.name || ""}`.trim())[0];
  if (ride && ride[1] > 1) pts.push({ tone: "info", icon: "trainFront", text: `The train you take most: ${ride[0]}, ${times(ride[1])}.` });
  const longest = trips.filter((j) => j.result?.travelMin > 0).sort((a, b) => b.result.travelMin - a.result.travelMin)[0];
  if (longest) pts.push({ tone: "info", icon: "clock", text: `Longest time on board: ${duration(longest.result.travelMin * 60000)}, ${longest.from.name} to ${longest.to.name}.` });
  return pts;
}
