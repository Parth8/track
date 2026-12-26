// Journeys: plans made of legs. A journey is the whole thing you're doing (Hyderabad to London
// for a wedding); a leg is one way of getting somewhere on it (cab to the station, the train,
// a flight, the metro). Trains and flights you save in Trips can be legs: they stay linked, so
// the leg shows what Trips knows (live times, the platform, how it went).
//
// Stored on this device only, in localStorage "plans":
//   { id, name, createdAt, updatedAt, from?: shortId, legs: [leg] }
//   leg: { id, mode, tripId?, no?, line?, from: place, to: place, dep?, arr?, tz }
//   place: { name, code?, lat?, lon?, approx? }
//   mode: train | flight | bus | car | metro | ferry | walk | other
// Times are ISO strings; tz is the zone they were typed in (a train is India's; a flight's are
// its airports', from Trips; anything else, the phone's when you added it).

const KEY = "plans";
const MAX = 60;
export const MODES = ["train", "flight", "bus", "car", "metro", "ferry", "walk", "other"];
export const MODE_NAME = { train: "Train", flight: "Flight", bus: "Bus", car: "Cab or car", metro: "Metro", ferry: "Ferry", walk: "Walk", other: "Other" };

/** "Train 20703", "Flight 6E 2131", "Metro · Purple line", "Cab or car": one name for a leg everywhere. */
export function legTitle(l) {
  if (l.mode === "flight" && l.no) return `Flight ${String(l.no).replace(/^([A-Z0-9]{2})(\d)/, "$1 $2")}`;
  if (l.mode === "train" && l.no) return `Train ${l.no}`;
  return l.line ? `${MODE_NAME[l.mode] || "Leg"} · ${l.line}` : MODE_NAME[l.mode] || "Leg";
}

const listeners = new Set();
export const onPlansChange = (fn) => (listeners.add(fn), () => listeners.delete(fn));
const changed = () => listeners.forEach((fn) => fn());

const newId = (p) => `${p}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export function loadPlans() {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) || "[]");
    return Array.isArray(list) ? list.filter((p) => p && p.id && Array.isArray(p.legs)) : [];
  } catch {
    return [];
  }
}

function saveAll(list) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list.slice(-MAX)));
    changed();
    return true;
  } catch {
    return false;
  }
}

export const planById = (id) => loadPlans().find((p) => p.id === id) || null;

/** How many journeys a phone keeps; a new one past this is refused, never by losing an old one. */
export const PLAN_MAX = MAX;
export function createPlan(name, legs = [], extra = {}) {
  if (loadPlans().length >= MAX) return null;
  const now = new Date().toISOString();
  const plan = { id: newId("p"), name: cleanName(name) || "My journey", createdAt: now, updatedAt: now, ...extra, legs: legs.map((l) => ({ ...l, id: l.id || newId("l") })) };
  return saveAll([...loadPlans(), plan]) ? plan : null;
}

export function updatePlan(id, patch) {
  const list = loadPlans();
  const at = list.findIndex((p) => p.id === id);
  if (at < 0) return null;
  list[at] = { ...list[at], ...patch, updatedAt: new Date().toISOString() };
  if (patch.name != null) list[at].name = cleanName(patch.name) || list[at].name;
  return saveAll(list) ? list[at] : null;
}

/** Remove a journey; returns a function that puts it back (Undo). Its trips stay in Trips. */
export function removePlan(id) {
  const list = loadPlans();
  const at = list.findIndex((p) => p.id === id);
  if (at < 0) return () => {};
  const [gone] = list.splice(at, 1);
  saveAll(list);
  return () => {
    const now = loadPlans();
    if (!now.some((p) => p.id === gone.id)) saveAll([...now.slice(0, at), gone, ...now.slice(at)]);
  };
}

export function addLeg(planId, leg) {
  const p = planById(planId);
  if (!p) return null;
  const l = { ...leg, id: newId("l") };
  return updatePlan(planId, { legs: sortLegs([...p.legs, l]) }) ? l : null;
}

export function updateLeg(planId, legId, patch) {
  const p = planById(planId);
  if (!p) return null;
  return updatePlan(planId, { legs: sortLegs(p.legs.map((l) => (l.id === legId ? { ...l, ...patch } : l))) });
}

/** Remove a leg; returns Undo. */
export function removeLeg(planId, legId) {
  const p = planById(planId);
  const gone = p?.legs.find((l) => l.id === legId);
  if (!gone) return () => {};
  updatePlan(planId, { legs: p.legs.filter((l) => l.id !== legId) });
  return () => {
    const now = planById(planId);
    if (now && !now.legs.some((l) => l.id === gone.id)) updatePlan(planId, { legs: sortLegs([...now.legs, gone]) });
  };
}

const cleanName = (s) => String(s || "").replace(/\s+/g, " ").trim().slice(0, 60);

/** In the order you travel them: by departure; legs without a time keep their place at the end. */
export function sortLegs(legs) {
  return legs
    .map((l, i) => ({ l, i, t: Date.parse(l.dep || "") }))
    .sort((a, b) => (Number.isFinite(a.t) && Number.isFinite(b.t) ? a.t - b.t : Number.isFinite(a.t) ? -1 : Number.isFinite(b.t) ? 1 : a.i - b.i))
    .map((x) => x.l);
}

/* ---------------- legs from Trips ---------------- */

const isFlightTrip = (j) => j?.kind === "flight";
const stopOfTrip = (j) => j.stopOverride || j.to;

/** A leg linked to a saved train or flight, with a copy of what it needs if the trip goes. */
export function legFromTrip(j, geo = () => null) {
  const fl = isFlightTrip(j);
  const to = stopOfTrip(j);
  const at = (p) => ({ name: p.name, code: p.code, ...(geo(p.code, fl) || {}) });
  return {
    mode: fl ? "flight" : "train",
    tripId: j.id,
    no: j.no,
    line: j.name || null,
    from: at(j.from),
    to: at(to),
    dep: j.dep,
    arr: j.arr || null,
    tz: (fl && j.depTz) || "Asia/Kolkata",
    arrTz: (fl && j.arrTz) || "Asia/Kolkata",
  };
}

/** What a leg shows: its linked trip's latest (times, how it went), else its own copy. */
export function resolveLeg(leg, tripById = () => null, geo = () => null) {
  const j = leg.tripId ? tripById(leg.tripId) : null;
  if (!j) return { ...leg, trip: null };
  const fresh = legFromTrip(j, geo);
  // Keep places' coordinates from the copy when the trip has none yet
  const keep = (a, b) => ({ ...b, ...a, lat: a.lat ?? b.lat, lon: a.lon ?? b.lon });
  return { ...leg, ...fresh, id: leg.id, from: keep(fresh.from, leg.from || {}), to: keep(fresh.to, leg.to || {}), trip: j };
}

/* ---------------- where you are in it ---------------- */

const tOf = (iso) => (iso ? Date.parse(iso) : NaN);

/** done | now | next | later, for each leg in order (one "now" at most, one "next" at most). */
export function legStates(legs, now = Date.now()) {
  let next = false;
  return legs.map((l) => {
    // By the latest times known (a late train isn't done at its timetable time), else the planned ones
    const dep = tOf(l.expDep || l.dep);
    const planned = tOf(l.expArr || l.arr);
    // A leg with no arrival is counted as an hour long, a walk or ride with no times as unknown
    const arr = Number.isFinite(planned) ? planned : Number.isFinite(dep) ? dep + 60 * 60000 : NaN;
    if (Number.isFinite(arr) && arr <= now) return "done";
    if (Number.isFinite(dep) && dep <= now) return "now";
    if (!next) {
      next = true;
      return "next";
    }
    return "later";
  });
}

/** Where the whole journey stands: "planned" | "on" | "done", and its first and last day. */
export function planSummary(plan, now = Date.now()) {
  const legs = plan.legs;
  const deps = legs.map((l) => tOf(l.dep)).filter(Number.isFinite);
  const arrs = legs.map((l) => tOf(l.expArr || l.arr || l.dep)).filter(Number.isFinite);
  const start = deps.length ? Math.min(...deps) : null;
  const end = arrs.length ? Math.max(...arrs) : null;
  const states = legStates(legs, now);
  const stage = !legs.length ? "empty" : states.every((s) => s === "done") ? "done" : states.some((s) => s === "done" || s === "now") ? "on" : "planned";
  return { start, end, stage, states };
}

/* ---------------- between legs ---------------- */

/** Kilometres between two places with coordinates. */
export function km(a, b) {
  if (![a?.lat, a?.lon, b?.lat, b?.lon].every(Number.isFinite)) return null;
  const R = 6371;
  const r = (d) => (d * Math.PI) / 180;
  const dLat = r(b.lat - a.lat);
  const dLon = r(b.lon - a.lon);
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}

const NOISE = new Set(["jn", "junction", "airport", "international", "intl", "cantt", "city", "station", "terminal", "central", "road", "the", "metro", "bus", "stand", "stop"]);
const words = (n) => new Set(String(n || "").toLowerCase().replace(/\([^)]*\)/g, " ").split(/[^a-z]+/).filter((w) => w.length >= 4 && !NOISE.has(w)));

/** Is it the same place? Same code, close together (2 km), or a shared place name word. */
export function samePlace(a, b) {
  if (!a || !b) return false;
  if (a.code && b.code && a.code === b.code) return true;
  const d = km(a, b);
  if (d != null) return d <= 2;
  const wa = words(a.name);
  return [...words(b.name)].some((w) => wa.has(w));
}

/**
 * What lies between leg a and the next leg b, by the times you have for them (never a judgement
 * of whether it's long enough: that depends on traffic and queues Track can't see):
 *  { kind: "change", minutes, planned, overlap, place }   overlap: the next leaves before this one
 *                                    gets in. minutes is by the latest times, planned by the saved ones
 *  { kind: "gap", from, to, km }      the next leg starts somewhere else: how do you get there?
 *  { kind: "stay", minutes, place }   more than 12 hours: a night or more there
 *  null                              nothing to say (times missing)
 */
export function between(a, b) {
  const mins = (end, start) => (Number.isFinite(tOf(end)) && Number.isFinite(tOf(start)) ? Math.round((tOf(start) - tOf(end)) / 60000) : null);
  const planned = mins(a.arr, b.dep);
  const minutes = mins(a.expArr || a.arr, b.expDep || b.dep);
  if (!samePlace(a.to, b.from)) return { kind: "gap", from: a.to, to: b.from, km: km(a.to, b.from), minutes, planned };
  if (minutes == null) return null;
  const place = a.to.name;
  if (minutes > 12 * 60) return { kind: "stay", minutes, place };
  return { kind: "change", minutes, planned, overlap: minutes < 0, place };
}

/**
 * Saved trips that chain into one journey (the next leaves where, and soon after, the last
 * arrived): the "make these one journey?" prompt. Only trips not already in a journey.
 * → [[trip, trip, ...], ...] chains of two or more, soonest first.
 */
export function chainsIn(trips, plans, now = Date.now()) {
  const used = new Set(plans.flatMap((p) => p.legs.map((l) => l.tripId)).filter(Boolean));
  const list = trips
    .filter((j) => !used.has(j.id) && !j.for && !j.noTimes && tOf(j.arr || j.dep) > now - 86400000)
    .sort((a, b) => tOf(a.dep) - tOf(b.dep));
  const chains = [];
  let cur = [];
  for (const j of list) {
    const last = cur.at(-1);
    const gap = last ? (tOf(j.dep) - tOf(last.arr || last.dep)) / 60000 : null;
    const links = last && gap >= 0 && gap <= 36 * 60 && samePlaceLoose(stopOfTrip(last), j.from);
    if (links) cur.push(j);
    else {
      if (cur.length > 1) chains.push(cur);
      cur = [j];
    }
  }
  if (cur.length > 1) chains.push(cur);
  return chains;
}
// Trips name places differently (Yesvantpur and Bengaluru BLR): a city word is enough here
const CITY_ALIAS = { yesvantpur: "bengaluru", bangalore: "bengaluru", ksr: "bengaluru", sbc: "bengaluru", blr: "bengaluru", kacheguda: "hyderabad", secunderabad: "hyderabad", nampally: "hyderabad", hyb: "hyderabad", hyd: "hyderabad", ndls: "delhi", nzm: "delhi", del: "delhi", csmt: "mumbai", ltt: "mumbai", bom: "mumbai", howrah: "kolkata", sealdah: "kolkata", ccu: "kolkata", mas: "chennai", maa: "chennai" };
function samePlaceLoose(a, b) {
  if (samePlace(a, b)) return true;
  const city = (p) => new Set([...words(p.name), String(p.code || "").toLowerCase()].map((w) => CITY_ALIAS[w] || w));
  const ca = city(a);
  return [...city(b)].some((w) => w && ca.has(w));
}

/* ---------------- sharing ---------------- */

/**
 * The journey as it travels in a link: places, times, train and flight numbers. Never a PNR,
 * booking code, seat, passengers, notes or whose trip it is.
 */
export function shareable(plan, resolved = plan.legs) {
  const place = (p) => ({ name: String(p?.name || "").slice(0, 80), ...(p?.code ? { code: p.code } : {}), ...(Number.isFinite(p?.lat) ? { lat: +p.lat.toFixed(4), lon: +p.lon.toFixed(4) } : {}) });
  return {
    name: plan.name,
    legs: resolved.slice(0, 20).map((l) => ({
      mode: MODES.includes(l.mode) ? l.mode : "other",
      ...(l.no ? { no: String(l.no).slice(0, 12) } : {}),
      ...(l.line ? { line: String(l.line).slice(0, 60) } : {}),
      from: place(l.from),
      to: place(l.to),
      ...(l.dep ? { dep: l.dep } : {}),
      ...(l.arr ? { arr: l.arr } : {}),
      ...(l.tz ? { tz: l.tz } : {}),
      ...(l.arrTz ? { arrTz: l.arrTz } : {}),
    })),
  };
}

/** A journey from a link, checked: only the fields shareable() writes, sane lengths. */
export function fromShared(data) {
  if (!data || typeof data !== "object" || !Array.isArray(data.legs)) return null;
  const str = (s, n) => (typeof s === "string" ? s.slice(0, n) : null);
  const iso = (s) => (typeof s === "string" && Number.isFinite(Date.parse(s)) ? s : null);
  const place = (p) => (p && typeof p === "object" && str(p.name, 80) ? { name: str(p.name, 80), ...(str(p.code, 8) ? { code: str(p.code, 8) } : {}), ...(Number.isFinite(p.lat) && Number.isFinite(p.lon) && Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180 ? { lat: p.lat, lon: p.lon } : {}) } : null);
  const legs = data.legs
    .slice(0, 20)
    .map((l) => ({ mode: MODES.includes(l?.mode) ? l.mode : "other", no: str(l?.no, 12), line: str(l?.line, 60), from: place(l?.from), to: place(l?.to), dep: iso(l?.dep), arr: iso(l?.arr), tz: str(l?.tz, 40), arrTz: str(l?.arrTz, 40) }))
    .filter((l) => l.from && l.to)
    .map((l) => Object.fromEntries(Object.entries(l).filter(([, v]) => v != null)));
  return legs.length ? { name: str(data.name, 60) || "A journey", legs } : null;
}

/* ---------------- where stations are ---------------- */

const GEO_KEY = "station-geo";
let geoCache = null;
/** Remember where stations are, from any train run Track reads (its stops carry coordinates). */
export function rememberStations(stops) {
  if (!Array.isArray(stops) || !stops.length) return;
  const g = stationGeo();
  let added = false;
  for (const s of stops) {
    if (s?.code && Number.isFinite(s.lat) && Number.isFinite(s.lon) && !g[s.code]) {
      g[s.code] = [+s.lat.toFixed(4), +s.lon.toFixed(4)];
      added = true;
    }
  }
  if (!added) return;
  try {
    const keys = Object.keys(g);
    for (const k of keys.slice(0, Math.max(0, keys.length - 4000))) delete g[k];
    localStorage.setItem(GEO_KEY, JSON.stringify(g));
  } catch {
    /* a full store just means fewer stations on the map */
  }
}
export function stationGeo() {
  if (geoCache) return geoCache;
  try {
    geoCache = JSON.parse(localStorage.getItem(GEO_KEY) || "{}") || {};
  } catch {
    geoCache = {};
  }
  return geoCache;
}

/* ---------------- backups ---------------- */

/** Journeys from a backup file: checked like a shared one, links to trips kept, ones you have skipped. */
export function importPlans(list) {
  if (!Array.isArray(list)) return 0;
  const have = loadPlans();
  const ids = new Set(have.map((p) => p.id));
  const added = [];
  for (const p of list.slice(0, MAX)) {
    if (!p || typeof p.id !== "string" || !/^[a-z0-9]{4,24}$/i.test(p.id) || ids.has(p.id)) continue;
    const clean = fromShared({ name: p.name, legs: p.legs });
    if (!clean) continue;
    // Each leg keeps its own trip link: legs that didn't pass the checks are gone from clean.legs,
    // so pair the survivors with the legs that pass on their own, in order, never by position alone
    const src = (Array.isArray(p.legs) ? p.legs : []).filter((l) => fromShared({ name: p.name, legs: [l] })?.legs?.length);
    const paired = src.length === clean.legs.length;
    const legs = clean.legs.map((l, i) => ({ ...l, id: `l${i}${p.id}`.slice(0, 24), ...(paired && typeof src[i]?.tripId === "string" ? { tripId: src[i].tripId } : {}) }));
    added.push({ id: p.id, name: clean.name, createdAt: typeof p.createdAt === "string" ? p.createdAt : new Date().toISOString(), updatedAt: new Date().toISOString(), legs });
    ids.add(p.id);
  }
  return !added.length ? 0 : saveAll([...have, ...added]) ? added.length : null; // null: no room on this phone
}
