// How a train has been running, remembered: the live source forgets a run after three days, so
// each run Track reads leaves its delay at every stop it reported here. On this phone only.
//
// localStorage "train-runs": { "12723|2026-12-20": { NDLS: 12, ... } }  about 200 bytes a run;
// the newest 400 runs are kept, and 60 of any one train.

const KEY = "train-runs";
const MAX = 400;
const PER_TRAIN = 60;
const isRun = (k, v) => /^\d{4,5}\|\d{4}-\d{2}-\d{2}$/.test(k) && !!v && typeof v === "object" && !Array.isArray(v) && Object.entries(v).every(([c, d]) => /^[A-Z0-9]{1,6}$/.test(c) && Number.isFinite(d));

export function allRuns() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || "{}");
    return Object.fromEntries(Object.entries(v && typeof v === "object" ? v : {}).filter(([k, x]) => isRun(k, x)));
  } catch {
    return {};
  }
}

function save(all) {
  const newest = Object.keys(all).sort((a, b) => b.slice(-10).localeCompare(a.slice(-10)));
  const seen = {};
  const keep = newest.filter((k) => (seen[k.split("|")[0]] = (seen[k.split("|")[0]] || 0) + 1) <= PER_TRAIN).slice(0, MAX);
  try {
    localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(keep.map((k) => [k, all[k]]))));
    return true;
  } catch {
    return false; // no room: the last three days still come from the live source
  }
}

/** Keep what a live run has reported so far: the delay at each stop it has really been to. */
export function logRun(no, date, run) {
  if (!run || run.status?.planned || run.status?.past) return;
  const got = {};
  for (const s of run.stops || []) {
    const d = s.halts && s.passed ? s.delay?.arr ?? s.delay?.dep : null;
    if (s.code && Number.isFinite(d)) got[s.code] = Math.round(d);
  }
  const key = `${no}|${date}`;
  if (!Object.keys(got).length || !isRun(key, got)) return;
  const all = allRuns();
  const next = { ...all[key], ...got };
  if (JSON.stringify(next) === JSON.stringify(all[key])) return;
  save({ ...all, [key]: next });
}

/** The runs before `date` that reported this stop, oldest first: [{ date, delay }]. */
export function runsAt(no, code, date) {
  return Object.entries(allRuns())
    .filter(([k, v]) => k.startsWith(`${no}|`) && k.slice(-10) < date && Number.isFinite(v[code]))
    .map(([k, v]) => ({ date: k.slice(-10), delay: v[code] }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

/** Runs from a backup, added to the ones here (this phone's own reading wins). False: no room. */
export function importRuns(from) {
  if (!from || typeof from !== "object" || Array.isArray(from)) return true;
  const good = Object.fromEntries(Object.entries(from).slice(0, MAX).filter(([k, v]) => isRun(k, v)));
  if (!Object.keys(good).length) return true;
  const all = allRuns();
  for (const [k, v] of Object.entries(good)) all[k] = { ...v, ...all[k] };
  return save(all);
}
