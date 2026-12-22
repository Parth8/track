import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
globalThis.document = { documentElement: { dataset: {} }, querySelector: () => ({ content: "https://api.example" }), createElement: () => ({}) };
const geo = { watchPosition: (ok) => ((geo.fix = ok), 1), clearWatch: () => (geo.fix = null) };
Object.defineProperty(globalThis, "navigator", { value: { geolocation: geo, onLine: true }, configurable: true });
const O = await import("../js/onboard.js");
const { put, peek } = await import("../js/live.js");
const { withTravellerReports } = await import("../js/run-end.js");
const { nowDelay } = await import("../js/projection.js");

const run = JSON.parse(readFileSync(new URL("fixtures/run-12785-running.json", import.meta.url)));
const line = run.stops.filter((s) => Number.isFinite(s.lat) && Number.isFinite(s.lon)).sort((a, b) => a.km - b.km);
const T = (iso) => Date.parse(iso);
const LATE = 20 * 60000;
/** A ride on the timetable, 20 minutes late, a fix every 20 s: standing at stops, moving between. */
function* ride(from, to) {
  for (let i = from; i < to; i++) {
    const [a, b] = [line[i], line[i + 1]];
    const [leave, reach] = [T(a.sched.dep || a.sched.arr) + LATE, T(b.sched.arr || b.sched.dep) + LATE];
    for (let t = leave; t < reach; t += 20000) {
      const f = (t - leave) / (reach - leave);
      yield { t, lat: a.lat + f * (b.lat - a.lat), lon: a.lon + f * (b.lon - a.lon) };
    }
    for (let t = reach; t < T(b.sched.dep || b.sched.arr) + LATE; t += 20000) yield { t, lat: b.lat, lon: b.lon };
  }
}
const halts = line.filter((s) => s.halts);

test("a place near the line gives how far along it; a place away from it says so", () => {
  const [a, b] = [line[3], line[4]];
  const mid = O.onLine(run.stops, { lat: (a.lat + b.lat) / 2, lon: (a.lon + b.lon) / 2 });
  assert.ok(Math.abs(mid.km - (a.km + b.km) / 2) < 0.5);
  assert.equal(O.onLine(run.stops, { lat: 28.6, lon: 77.2 }).off, true);
});

test("a whole ride 20 minutes late measures about 20 minutes at every station", () => {
  let prev = null;
  let n = 0;
  for (const x of ride(0, line.length - 1)) {
    const at = O.onLine(run.stops, x, prev?.km);
    const now = { km: Math.max(prev?.km ?? 0, at.km), at: x.t };
    for (const p of prev ? O.passed(run.stops, prev, now) : []) {
      const s = run.stops.find((y) => y.code === p.code);
      for (const k of ["arr", "dep"]) if (p[k] && s.sched[k]) (n++, assert.ok(Math.abs(T(p[k]) - T(s.sched[k]) - LATE) < 3 * 60000, `${s.code} ${k}: ${(T(p[k]) - T(s.sched[k])) / 60000}`));
    }
    prev = now;
  }
  assert.ok(n > line.length, `${n} times measured`);
});

test("no times are made up: a long gap, a jump, standing still, or the wrong train", () => {
  const s = line[5];
  const t = T(s.sched.arr || s.sched.dep);
  const around = (ms, km = 2, off = 0) => O.passed(run.stops, { km: s.km - km, at: t + off }, { km: s.km + km, at: t + off + ms });
  assert.ok(around(150000).length > 0);
  assert.deepEqual(around(4 * 60000), []);
  assert.deepEqual(around(20000), []);
  assert.deepEqual(O.passed(run.stops, { km: s.km, at: t }, { km: s.km, at: t + 60000 }), []);
  assert.deepEqual(around(150000, 2, -3 * 3600000), [], "three hours early: another train");
});

test("on board while the railway is silent: every screen's copy gets the delay, and you get in at your stop", async () => {
  store.clear();
  const quiet = structuredClone(run);
  for (const s of quiet.stops) Object.assign(s, { actual: { arr: null, dep: null }, expected: { arr: null, dep: null }, delay: { arr: null, dep: null }, passed: false });
  quiet.status = { phase: "not_started", delayMin: null, lastUpdated: null };
  quiet.position = null;
  const [from, to] = [halts[1], halts[4]];
  const place = (s) => ({ code: s.code, name: s.name });
  store.set("journeys", JSON.stringify([{ id: "ob1", no: "12785", startDate: run.date, from: place(from), to: place(to), dep: from.sched.dep, arr: to.sched.arr }]));
  put("train", "12785", run.date, quiet);
  const realNow = Date.now;
  try {
    const trip = () => JSON.parse(store.get("journeys"))[0];
    Date.now = () => T(from.sched.dep);
    O.startOnboard(trip());
    let mid = null;
    for (const x of ride(line.indexOf(from), line.indexOf(to))) {
      Date.now = () => x.t;
      geo.fix?.({ timestamp: x.t, coords: { latitude: x.lat, longitude: x.lon, accuracy: 20, speed: null } });
      if (!mid && trip().told?.seen?.some((s) => s.code === halts[2].code && s.dep)) mid = peek("train", "12785", run.date);
    }
    assert.equal(mid.status.phase, "running");
    assert.ok(Math.abs(nowDelay(mid) - 20) <= 3, `delay ${nowDelay(mid)}`);
    const j = trip();
    assert.ok(Math.abs(j.result.arrDelay - 20) <= 3, `arrived ${j.result.arrDelay} late`);
    assert.equal(geo.fix, null, "it stops looking once you're in");
    assert.ok(j.told.seen.filter((s) => !s.halts).length <= 1, "only the newest pass-through is kept");
    assert.doesNotMatch(JSON.stringify(j), /"lat|"lon|latitude/, "the location itself isn't kept");
    // A railway report for a station still wins
    const heard = structuredClone(quiet);
    const s = heard.stops.find((y) => y.code === halts[2].code);
    s.actual.arr = s.sched.arr;
    assert.equal(withTravellerReports(heard, "12785", run.date).stops.find((y) => y.code === s.code).actual.arr, s.sched.arr);
  } finally {
    Date.now = realNow;
  }
});
