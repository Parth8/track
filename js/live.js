// One copy of each live run (a train's or a flight's day), shared by every screen: Today, the
// island, the trip page, the full status page, the boarding pass and Know before you go.
//
//  - get() answers from the copy we hold while it's fresh enough, else asks the API once, however
//    many screens ask at the same moment.
//  - A reply older than the copy we already have (a server's fallback copy) never replaces it, so
//    no screen ever steps back in time or disagrees with another.
//  - Every accepted copy is announced to watch()ers, so all screens showing that run move together.
//  - The last copy of the few most recent runs is kept on the phone, so a reopened app starts from
//    it and the same rule holds across restarts.

import { api } from "./api.js";
import { flightCadence } from "./cadence.js";

const MIN_MS = 60000; // never ask the same run twice within a minute unless told to
const FAIL_MS = 60000; // after a failed ask, wait this long before asking again on our own
const KEEP = 6; // runs kept on the phone
const STORE = "live-copies";

const runs = new Map(); // key → { data, at, pending, err, errAt }
const watchers = new Map(); // key → Set(fn)
const anyWatchers = new Set();

export const liveKey = (kind, no, date) => `${kind}|${String(no || "").toUpperCase().replace(/\s+/g, "")}|${date}`;
/** When the source last answered for this copy (the worker's own time), 0 when unknown. */
export const stampOf = (d) => Date.parse(d?.status?.checkedAt || d?.status?.lastUpdated || "") || 0;

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE) || "{}");
    // at: 0, so a saved copy is shown at once but never counts as fresh
    for (const [k, v] of Object.entries(saved)) if (v?.data) runs.set(k, { data: v.data, at: 0, savedAt: v.savedAt || 0 });
  } catch {
    /* nothing kept, or storage is off: start empty */
  }
}
function save() {
  try {
    const list = [...runs.entries()].filter(([, e]) => e.data && e.savedAt).sort((a, b) => (b[1].savedAt || 0) - (a[1].savedAt || 0)).slice(0, KEEP);
    localStorage.setItem(STORE, JSON.stringify(Object.fromEntries(list.map(([k, e]) => [k, { data: e.data, savedAt: e.savedAt }]))));
  } catch {
    /* full or blocked: the copy still lives in memory */
  }
}
load();

const entry = (k) => {
  let e = runs.get(k);
  if (!e) runs.set(k, (e = { data: null, at: 0 }));
  return e;
};
const freshFor = (kind, d) => (kind === "flight" ? Math.max(MIN_MS, flightCadence(d).ms || MIN_MS) : MIN_MS);

/** The copy we hold for a run, if any (no request). */
export function peek(kind, no, date) {
  return runs.get(liveKey(kind, no, date))?.data || null;
}

/**
 * The run's latest copy. `fresh` asks the source itself (the Refresh button); `maxAgeMs` says how
 * old a held copy may be (timers pass a short one, so a copy another screen just fetched is reused).
 */
export function get(kind, no, date, { fresh = false, maxAgeMs, free = false } = {}) {
  const k = liveKey(kind, no, date);
  const e = entry(k);
  if (e.pending && !fresh) return e.pending;
  const now = Date.now();
  if (!fresh && e.data && now - e.at < (maxAgeMs ?? freshFor(kind, e.data))) return Promise.resolve(e.data);
  if (!fresh && e.errAt && now - e.errAt < FAIL_MS) return e.data && e.at ? Promise.resolve(e.data) : Promise.reject(e.err);
  // free: only reading a schedule for another day, so never a paid lookup (the worker keeps to free sources)
  const p = api(`/api/${kind}`, { no, date, fresh: fresh ? "1" : null, free: free && kind === "flight" ? "1" : null }, { timeout: 25000, retries: fresh ? 0 : 1 })
    .then((d) => accept(kind, k, d, { keep: !free }))
    .catch((err) => {
      e.err = err;
      e.errAt = Date.now();
      throw err;
    })
    .finally(() => {
      if (e.pending === p) e.pending = null;
    });
  e.pending = p;
  return p;
}

/** Take a reply, unless it's older than what we hold. Returns the copy every screen should show. */
function accept(kind, k, d, { keep = true } = {}) {
  const e = entry(k);
  e.at = Date.now();
  e.err = null;
  e.errAt = 0;
  if (!d || typeof d !== "object") return e.data;
  const had = e.data;
  if (had && stampOf(d) && stampOf(had) && stampOf(d) < stampOf(had)) return had; // an older fallback copy: keep ours
  e.data = d;
  // (a look back at another day isn't kept on the phone: it would push out today's flight)
  if (keep || e.savedAt) {
    e.savedAt = Date.now();
    save();
  }
  for (const fn of watchers.get(k) || []) safe(fn, d);
  for (const fn of anyWatchers) safe(fn, d, { kind, key: k });
  return d;
}
const safe = (fn, ...args) => {
  try {
    fn(...args);
  } catch (err) {
    console.error(err);
  }
};

/** Hear every new copy of one run. Returns a function that stops listening. */
export function watch(kind, no, date, fn) {
  const k = liveKey(kind, no, date);
  if (!watchers.has(k)) watchers.set(k, new Set());
  watchers.get(k).add(fn);
  return () => watchers.get(k)?.delete(fn);
}
/** Hear every new copy of any run: fn(data, { kind, key }). */
export function watchAll(fn) {
  anyWatchers.add(fn);
  return () => anyWatchers.delete(fn);
}

/** Put a copy in that came another way (a traveller's report merged in), and tell every screen. */
export function put(kind, no, date, d) {
  return accept(kind, liveKey(kind, no, date), d);
}

/** The traveller asked again: the last failures no longer hold a new look back. */
export function forgetErrors() {
  for (const e of runs.values()) e.errAt = 0;
}

/** Start from nothing: "Delete all trips", and tests. */
export function resetLive() {
  runs.clear();
  try {
    localStorage.removeItem(STORE);
  } catch {
    /* nothing to clear */
  }
}
