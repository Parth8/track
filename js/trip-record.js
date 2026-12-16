// What a flight really was, kept after the live sources have forgotten the day: the plane that
// flew it, its path and height, the gates and terminals, and how this flight usually runs. One
// record per run (flight number and day), shared by everyone on it, so a past trip can show what
// the live page showed. Only facts from a live reply are kept; nothing is worked out ahead.
//
// Size: about 1-2 KB a run (the path is cut to 60 points), kept under its own key so the trips
// list, read on every repaint, stays small. The newest 400 runs are kept.

const KEY = "run-records";
const MAX = 400;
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
const save = () => {
  try {
    const keep = Object.entries(memo).sort((a, b) => (b[1]?.at || 0) - (a[1]?.at || 0)).slice(0, MAX);
    memo = Object.fromEntries(keep);
    localStorage.setItem(KEY, JSON.stringify(memo));
  } catch {
    /* full or blocked: the record still lives for this visit */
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
function historyOf(list) {
  const days = (Array.isArray(list) ? list : []).filter((d) => !d.cancelled && Number.isFinite(d.arrDelay));
  if (days.length < 3) return null;
  const sorted = days.map((d) => d.arrDelay).sort((a, b) => a - b);
  return { n: days.length, within15: days.filter((d) => d.arrDelay <= 15).length, median: sorted[Math.floor(sorted.length / 2)], cancelled: list.filter((d) => d.cancelled).length };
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
    usual: historyOf(f.history),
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

/** Records for a set of runs, for the backup file. */
export function recordsFor(keys) {
  const all = load();
  return Object.fromEntries(keys.filter((k) => all[k]).map((k) => [k, all[k]]));
}

/** Records from a backup file: plain values only, shapes checked, sizes capped. */
export function importRecords(obj) {
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return 0;
  let n = 0;
  for (const [k, v] of Object.entries(obj).slice(0, MAX)) {
    const m = /^(flight|train)\|([A-Z0-9]{2,8})\|(\d{4}-\d{2}-\d{2})$/.exec(k);
    if (!m || !v || typeof v !== "object" || JSON.stringify(v).length > 8000) continue;
    const clean = {};
    for (const key of ["plane", "dep", "arr", "plan", "flown", "usual", "photo"]) if (v[key] && typeof v[key] === "object" && !Array.isArray(v[key])) clean[key] = Object.fromEntries(Object.entries(v[key]).filter(([, x]) => ["string", "number", "boolean"].includes(typeof x)));
    if (Array.isArray(v.track)) clean.track = v.track.filter((p) => Array.isArray(p) && p.every((x) => x == null || Number.isFinite(x))).slice(0, 120);
    if (clean.photo?.src && !/^https:\/\/t\.plnspttrs\.net\//.test(clean.photo.src)) delete clean.photo; // only the source the page may load
    if (keepRunRecord(m[1], m[2], m[3], clean)) n++;
  }
  return n;
}

/** Forget everything (Delete everything clears storage too; this keeps the memory copy honest). */
export function resetRecords() {
  memo = {};
}
