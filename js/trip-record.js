// What a flight really was, kept after the live sources have forgotten the day: the plane that
// flew it, its path and height, the gates and terminals, and how this flight usually runs. One
// record per run (flight number and day), shared by everyone on it, so a past trip can show what
// the live page showed. Only facts from a live reply are kept; nothing is worked out ahead.
//
// Size: about 1-2 KB a run (the path is cut to 60 points), kept under its own key so the trips
// list, read on every repaint, stays small. The newest 400 runs are kept, and beside them up to 1,500 of which
// only the plane is known (from an import): those never push out a run with its path and gates.

import { median } from "./util.js";

const KEY = "run-records";
const MAX = 400;
const THIN = 1500;
const thin = (r) => !r?.track && !r?.dep && !r?.arr && !r?.row && !r?.usual;
let memo = null;

const load = () => {
  if (memo) return memo;
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || "{}");
    memo = v && typeof v === "object" && !Array.isArray(v) ? v : {};
  } catch {
    memo = {};
  }
  return memo;
};
// Another tab saved some: read them again before adding to them, so neither loses the other's
globalThis.addEventListener?.("storage", (e) => (e.key === KEY || e.key === null) && (memo = null));
const save = () => {
  try {
    const all = Object.entries(memo).sort((a, b) => (b[1]?.at || 0) - (a[1]?.at || 0));
    memo = Object.fromEntries([...all.filter(([, r]) => !thin(r)).slice(0, MAX), ...all.filter(([, r]) => thin(r)).slice(0, THIN)]);
    localStorage.setItem(KEY, JSON.stringify(memo));
    return true;
  } catch {
    return false; // full or blocked: the record still lives for this visit
  }
};

export const runKey = (kind, no, date) => `${kind}|${String(no || "").toUpperCase().replace(/\s+/g, "")}|${date}`;

/** The record kept for a run, or null. */
export function runRecord(kind, no, date) {
  return load()[runKey(kind, no, date)] || null;
}

const num = (n, d = 0) => (Number.isFinite(n) ? Number(n.toFixed(d)) : null);
/** Only the fields that have a value, so an empty reply never erases a known one. */
const some = (o) => {
  const out = Object.fromEntries(Object.entries(o).filter(([, v]) => v != null && v !== ""));
  return Object.keys(out).length ? out : null;
};

/** The flight's path, cut to at most `max` points: [lon, lat, feet, km/h, minutes since the first]. */
export function cutTrack(track, max = 60) {
  const pts = (Array.isArray(track) ? track : []).filter((p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]));
  if (pts.length < 2) return null;
  const step = Math.max(1, Math.ceil(pts.length / max));
  const kept = pts.filter((_, i) => i % step === 0 || i === pts.length - 1);
  const t0 = Date.parse(kept[0][4] || "");
  return kept.map((p) => [num(p[0], 3), num(p[1], 3), Number.isFinite(p[2]) ? Math.round(p[2] / 100) * 100 : null, num(p[3]), Number.isFinite(t0) && p[4] ? Math.round((Date.parse(p[4]) - t0) / 60000) : null]);
}

/** How this flight ran over the days before, frozen as it was then: days counted, on-time days, typical delay. */
export function historyOf(list) {
  const days = (Array.isArray(list) ? list : []).filter((d) => !d.cancelled && Number.isFinite(d.arrDelay));
  if (days.length < 3) return null;
  return { n: days.length, within15: days.filter((d) => d.arrDelay <= 15).length, median: median(days.map((d) => d.arrDelay)), cancelled: list.filter((d) => d.cancelled).length };
}

/** The parts of a live flight reply worth keeping for later. */
export function distilFlight(f) {
  const a = f.aircraft || {};
  const dep = f.departure || {};
  const arr = f.arrival || {};
  const track = cutTrack(f.track);
  const alts = (f.track || []).map((p) => p?.[2]).filter(Number.isFinite);
  const speeds = (f.track || []).map((p) => p?.[3]).filter(Number.isFinite);
  return {
    plane: some({ model: a.model, code: a.code, reg: a.reg, maker: a.maker, regFrom: a.regFrom }),
    dep: some({ terminal: dep.terminal, gate: dep.gate }),
    arr: some({ terminal: arr.terminal, gate: arr.gate, belt: arr.belt }),
    plan: some({ eteMin: f.plan?.eteMin, altFt: f.plan?.altitudeFt, speedKmh: f.plan?.speedKmh, route: f.plan?.route }),
    flown: some({ peakFt: alts.length ? Math.max(...alts) : null, topKmh: speeds.length ? Math.max(...speeds) : null }),
    track,
    seats: some({ first: f.seats?.first, business: f.seats?.business, economy: f.seats?.economy }),
    codeshares: f.codeshares?.length ? f.codeshares.slice(0, 8) : null,
    usual: historyOf(f.history),
  };
}

/** The same, from a past day's row in the flight's own record (up to two weeks back). */
export function distilRow(rec, f = {}) {
  return {
    plane: some({ code: rec.type, reg: rec.reg }),
    dep: some({ terminal: rec.dep?.terminal, gate: rec.dep?.gate }),
    arr: some({ terminal: rec.arr?.terminal, gate: rec.arr?.gate, belt: rec.arr?.belt }),
    plan: some({ eteMin: rec.plan?.eteMin, altFt: rec.plan?.altitudeFt, speedKmh: rec.plan?.speedKmh }),
    codeshares: f.codeshares?.length ? f.codeshares.slice(0, 8) : null,
    usual: historyOf((f.history || []).filter((x) => x.date < rec.date)),
    // The day's full record has been read, so nothing more will come (a backend older than this
    // app sends only the gate times: then it's asked again later)
    row: rec.off || rec.on || rec.dep || rec.arr || rec.plan ? 1 : null,
  };
}

/**
 * Between two halts in a row, with real times at both: the average speed (distance over the time
 * between them) and the minutes it gained or lost. Facts from the run, not a forecast.
 */
export function stretches(stations) {
  const st = Array.isArray(stations) ? stations : [];
  const out = [];
  for (let i = 0; i + 1 < st.length; i++) {
    const a = st[i];
    const b = st[i + 1];
    const left = a.ad || a.aa;
    const got = b.aa || b.ad;
    if (!left || !got || !Number.isFinite(a.km) || !Number.isFinite(b.km) || b.km <= a.km) continue;
    const min = (Date.parse(got) - Date.parse(left)) / 60000;
    if (!(min > 0)) continue;
    out.push({ from: a.n, to: b.n, km: b.km - a.km, min, kmh: ((b.km - a.km) / min) * 60, lost: Number.isFinite(a.d) && Number.isFinite(b.d) ? b.d - a.d : null });
  }
  return out;
}

/** Every record, for a backup file. */
export const allRecords = () => load();
/** Forget them all ("Delete all trips"); returns what puts them back. */
export function clearRecords() {
  const was = load();
  memo = {};
  save();
  return () => ((memo = was), save());
}
/** Records from a backup: only the fields and types Track itself writes, and what this phone knows wins.
 * → false when this phone had no room for them */
const TEXT = (v) => (typeof v === "string" && v.length <= 400) || undefined;
const NUM = (v) => Number.isFinite(v) || undefined;
const EITHER = (v) => TEXT(v) || NUM(v);
const SHAPE = {
  plane: { model: TEXT, code: TEXT, reg: TEXT, maker: TEXT, regFrom: TEXT },
  dep: { terminal: EITHER, gate: EITHER },
  arr: { terminal: EITHER, gate: EITHER, belt: EITHER },
  plan: { eteMin: NUM, altFt: NUM, speedKmh: NUM, route: (v) => typeof v === "string" || undefined },
  flown: { peakFt: NUM, topKmh: NUM },
  seats: { first: NUM, business: NUM, economy: NUM },
  usual: { n: NUM, within15: NUM, median: NUM, cancelled: NUM },
  photo: { src: TEXT, link: TEXT, by: TEXT },
};
export function importRecords(from) {
  if (!from || typeof from !== "object" || Array.isArray(from)) return true;
  const all = load();
  let came = false;
  for (const [k, r] of Object.entries(from).slice(0, MAX)) {
    if (!/^(flight|train)\|[A-Z0-9]{2,8}\|\d{4}-\d{2}-\d{2}$/.test(k) || !r || typeof r !== "object" || JSON.stringify(r).length > 30000) continue;
    const good = {};
    for (const [f, fields] of Object.entries(SHAPE)) {
      const part = some(Object.fromEntries(Object.entries(fields).map(([n, ok]) => [n, ok(r[f]?.[n]) ? r[f][n] : null])));
      if (part) good[f] = part;
    }
    if (good.usual && Object.keys(good.usual).length < 4) delete good.usual;
    const path = (Array.isArray(r.track) ? r.track : []).filter((p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1])).map((p) => [0, 1, 2, 3, 4].map((i) => (Number.isFinite(p[i]) ? p[i] : null)));
    if (path.length > 1) good.track = path;
    const shares = (Array.isArray(r.codeshares) ? r.codeshares : []).filter((c) => TEXT(c)).slice(0, 8);
    if (shares.length) good.codeshares = shares;
    if (!Object.keys(good).length) continue;
    if (Number.isFinite(r.at)) good.at = r.at;
    if (r.row === 1) good.row = 1;
    all[k] = { ...good, ...(all[k] || {}) };
    came = true;
  }
  return !came || save();
}

/** The planes of many old flights at once: [{ no, date, plane }]. Written one time. */
export function keepPlanes(list) {
  const all = load();
  for (const { no, date, plane } of list) {
    const k = runKey("flight", no, date);
    const known = Object.fromEntries(Object.entries(plane).filter(([, v]) => v));
    all[k] = { at: Date.parse(date) || 0, ...all[k], plane: { ...known, ...all[k]?.plane } };
  }
  return save();
}

/** Merge new facts into a run's record. Writes only when something changed; returns whether it did. */
export function keepRunRecord(kind, no, date, patch) {
  if (!patch) return false;
  const all = load();
  const k = runKey(kind, no, date);
  const old = all[k] || {};
  const next = { ...old };
  for (const [key, v] of Object.entries(patch)) {
    if (v == null) continue; // never erase what's known
    if (key === "track") {
      if (!old.track || v.length >= old.track.length) next.track = v; // the fuller path wins
    } else if (key === "usual") {
      if (!old.usual) next.usual = v; // frozen at the first look: how it was running then
    } else if (typeof v === "object" && !Array.isArray(v)) next[key] = { ...(old[key] || {}), ...v };
    else next[key] = v;
  }
  const { at: _a, ...a } = old;
  const { at: _b, ...b } = next;
  if (JSON.stringify(a) === JSON.stringify(b)) return false;
  next.at = Date.now();
  all[k] = next;
  save();
  return true;
}

/** Forget everything (Delete everything clears storage too; this keeps the memory copy honest). */
export function resetRecords() {
  memo = {};
}
