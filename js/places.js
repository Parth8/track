// Where a saved trip's two ends are on the map: airports and stations from the bundled lists, and any
// other station from the runs Track has read. A place it doesn't know is null, never a guess.

import { legTitle, loadStationGeo, stationGeo } from "./plans.js";
import { dtf, flightNo, IST } from "./util.js";
import { boardDay, stopOf } from "./journeys.js";
import { runRecord } from "./trip-record.js";

let load = null;
/** Every airport's [lat, lon] by code. Empty when the list couldn't be fetched: asked for again next time. */
export const airportGeo = () =>
  (load ||= fetch(new URL("../data/airport-geo.json", import.meta.url))
    .then((r) => (r.ok ? r.json() : Promise.reject()))
    .catch(() => ((load = null), {})));
/** Whether the airports' places are missing because their list is, not because Track doesn't know them. */
export const noList = async (trips) => trips.some((j) => j.kind === "flight") && !Object.keys(await airportGeo()).length;

/** [lon, lat] of each end of a trip, or null for one that isn't known. */
export async function tripEnds(j) {
  const g = j.kind === "flight" ? await airportGeo() : (await loadStationGeo(), stationGeo());
  const at = (p) => (g[p?.code] ? [g[p.code][1], g[p.code][0]] : null);
  return { from: at(j.from), to: at(j.kind === "flight" ? j.to : stopOf(j)) };
}

/** The trips that can be drawn, one arc for each pair of places (either way): { routes: [{ from, to, kind, ends, trips }], missing: how many can't, unknown: the places Track has no spot for } */
export async function tripRoutes(trips) {
  const seen = new Map();
  let missing = 0;
  const unknown = new Set();
  for (const j of trips) {
    const { from, to } = await tripEnds(j);
    if (!from || !to) {
      missing++;
      for (const [at, p] of [[from, j.from], [to, stopOf(j)]]) if (!at) unknown.add(p?.name || p?.code || "a place with no name");
    } else {
      const [a, b] = [j.from, stopOf(j)];
      const key = [a.code, b.code].sort().join("-") + (j.kind === "flight");
      const r = seen.get(key) || { from, to, kind: j.kind === "flight" ? "flight" : "train", ends: [a, b].map((p) => ({ code: p.code, name: p.city || p.name || p.code })), trips: 0 };
      r.trips++;
      seen.set(key, r);
    }
  }
  return { routes: [...seen.values()], missing, unknown: [...unknown] };
}

/**
 * Every trip as it was made, in date order, for the film's replay: { kind, from, to, date, title, sub }.
 * With them, the cabs, buses, metros and ferries of that year's journeys whose two ends are known.
 */
export async function tripLegs(trips, plans = [], year = null) {
  const bare = (p) => (p.city || p.name || p.code || "").replace(/\s*\([^)]*\)\s*$/, "").replace(/ (Jn|Junction)$/i, "");
  const day = (iso, timeZone) => dtf("en-GB", { ...(year && year !== LIFETIME ? { weekday: "short" } : { year: "numeric" }), day: "numeric", month: "long", timeZone }).format(new Date(iso));
  const legs = [];
  for (const j of trips) {
    const { from, to } = await tripEnds(j);
    if (!from || !to) continue;
    const fl = j.kind === "flight";
    legs.push({ kind: fl ? "flight" : "train", from, to, from_: bare(j.from), to_: bare(stopOf(j)), at: Date.parse(j.dep), date: day(j.dep, j.depTz || IST), title: `${bare(j.from)} to ${bare(stopOf(j))}`, sub: [fl ? flightNo(j.no) : j.no, j.name || j.airline].filter(Boolean).join(" ") });
  }
  for (const l of plans.flatMap((p) => p.legs)) {
    if (l.tripId || !year || !["bus", "car", "metro", "ferry"].includes(l.mode) || !l.dep || (year !== LIFETIME && dtf("en-CA", { timeZone: l.tz || IST }).format(new Date(l.dep)).slice(0, 4) !== year) || !(Date.parse(l.arr || l.dep) < Date.now())) continue;
    if (![l.from?.lat, l.from?.lon, l.to?.lat, l.to?.lon].every(Number.isFinite)) continue;
    legs.push({ kind: l.mode, from_: bare(l.from), to_: bare(l.to), from: [l.from.lon, l.from.lat], to: [l.to.lon, l.to.lat], at: Date.parse(l.dep), date: day(l.dep, l.tz), title: `${bare(l.from)} to ${bare(l.to)}`, sub: legTitle(l) });
  }
  return legs.sort((a, b) => a.at - b.at);
}

/* ---------------- a trip as it ran (played back by screens/trips/replay.tsx) ---------------- */

/** → { kind, pts: [{ lon, lat, t, name?, d?, ft?, kmh? }], stops: [names and places] } or null */
export function replayOf(j) {
  if (j.kind === "flight") {
    const step = (k) => Date.parse((j.result?.steps || []).find((s) => s.k === k)?.a || "");
    const [off, on] = [step("off"), step("on")];
    const track = (runRecord("flight", j.no, j.startDate)?.track || []).filter((p) => Number.isFinite(p[4]));
    // The path counts minutes from its first point. That's the take-off only when it's the whole
    // flight: as long as the time between leaving the ground and landing
    if (track.length < 5 || !(Math.abs(track.at(-1)[4] - (on - off) / 60000) <= 10)) return null;
    const pts = track.map((p) => ({ lon: p[0], lat: p[1], t: off + p[4] * 60000, ft: p[2], kmh: p[3] }));
    return pts.at(-1).t > pts[0].t ? { kind: "flight", pts, stops: [] } : null;
  }
  const g = stationGeo();
  const pts = [];
  const stops = [];
  for (const s of j.result?.stations || []) {
    const at = g[s.c];
    if (!at) continue;
    const times = [s.aa, s.ad].map((x) => Date.parse(x || "")).filter((t) => Number.isFinite(t) && t >= (pts.at(-1)?.t ?? 0));
    if (!times.length) continue;
    stops.push({ lon: at[1], lat: at[0], name: s.n });
    for (const t of times) pts.push({ lon: at[1], lat: at[0], t, name: s.n, d: s.d });
  }
  return stops.length > 2 && pts.at(-1).t > pts[0].t ? { kind: "train", pts, stops } : null;
}

/** Where it was at time t, and what was last reported there. */
export function replayAt(pts, t) {
  let i = 0;
  while (i < pts.length - 2 && t >= pts[i + 1].t) i++;
  const [a, b] = [pts[i], pts[i + 1]];
  const k = b.t > a.t ? Math.max(0, Math.min(1, (t - a.t) / (b.t - a.t))) : 1;
  const last = k === 1 ? b : a;
  const across = ((b.lon - a.lon + 540) % 360) - 180;
  return { i, k, lon: a.lon + across * k, lat: a.lat + (b.lat - a.lat) * k, last, next: b, halted: a.name != null && a.name === b.name };
}

/** The year a trip counts in, and the newest you've travelled in. trips: your own past ones. */
export const yearOf = (j) => boardDay(j).slice(0, 4); // the day you board, as Trips lists it: a train can have set out the year before
/** Every year with a finished trip, the newest first. */
export const yearsOf = (trips) => [...new Set(trips.map(yearOf))].sort().reverse();
/** All of them, where a year is asked for. */
export const LIFETIME = "all";
export const inYear = (trips, year) => (year === LIFETIME ? trips : trips.filter((j) => yearOf(j) === year));
/** The year to show unasked: the newest, but not a new one until it has 3 trips, when the one before had. */
export function mainYear(trips) {
  const years = yearsOf(trips);
  const n = (y) => inYear(trips, y).length;
  return !years.length ? null : years[1] && n(years[0]) < 3 && n(years[1]) >= 3 ? years[1] : years[0];
}
