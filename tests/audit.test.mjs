// Faults the December 2026 bug bash found, each kept from coming back.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";

const mem = new Map();
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k), key: (i) => [...mem.keys()][i], get length() { return mem.size; } };
globalThis.document = { querySelector: () => null, addEventListener() {}, documentElement: { dataset: {} } };
const J = await import("../js/journeys.js");
const { flightMine, saveMine } = await import("../js/flight-mine.js");
const { withTrip } = await import("../js/shared-trip.js");
const T = await import("../js/trips.js");
const { travelInsights } = await import("../js/insights.js");
const { yearFacts } = await import("../js/year-facts.js");
const { applyParcel } = await import("../js/move.js");
const { minWords, landingUnreported } = await import("../js/util.js");
const { default: worker, shareWords } = await import("../worker/worker.js");

const HOUR = 3600000;
const iso = (t) => new Date(t).toISOString();
const day = (t) => iso(t + 5.5 * HOUR).slice(0, 10);
const at = (h, more) => ({ from: { code: "SBC", name: "Bengaluru" }, to: { code: "MYS", name: "Mysuru" }, dep: iso(Date.now() + h * HOUR), arr: iso(Date.now() + (h + 3) * HOUR), startDate: day(Date.now() + h * HOUR), ...more });
const train = (id, h, more = {}) => at(h, { id, no: "12786", name: "Express", ...more });
const plane = (id, h, more = {}) => at(h, { id, no: "6E6254", kind: "flight", depTz: "Asia/Kolkata", arrTz: "Asia/Kolkata", ...more });
const saved = (...list) => mem.set("journeys", JSON.stringify(list));
beforeEach(() => mem.clear());

test("two people on one flight: your seat is yours, and typing one never changes theirs", () => {
  const [a, b] = [plane("jananya1", 2, { for: "Ananya", seat: "14C", bookingCode: "Q7XK2P" }), plane("jmine001", 2)];
  saved(a, b);
  const f = { number: "6E 6254", date: a.startDate };
  assert.equal(flightMine(f).seat, null);
  saveMine(f, { seat: "2A" });
  assert.deepEqual(J.loadJourneys().map((j) => j.seat || null), ["14C", "2A"]);
});

test("two people on one train: the page, its pick and its picture are about the one getting off there", () => {
  const hers = train("jananya1", 2, { for: "Ananya", to: { code: "AP", name: "Ashokapuram" }, seat: "9", coach: "B9" });
  const mine = train("jmine001", 2, { coach: "B1", seat: "5" });
  saved(hers, mine);
  const on = (stop) => J.tripOnRun("train", "12786", mine.startDate, stop)?.id;
  assert.equal(on("AP"), hers.id);
  assert.equal(on("MYS"), mine.id);
  assert.equal(on(null), mine.id, "with no stop to go by, yours comes first");
  const run = { mode: "train", no: "12786", date: mine.startDate };
  assert.equal(withTrip({ fields: [] }, run, hers).who, "Ananya");
  assert.deepEqual(withTrip({ fields: [] }, run).fields.map((x) => x.value), ["B1", "5"]);
});

test("a cancelled trip is never one you took", () => {
  const off = plane("jgone001", -30, { km: 1260, schedMin: 135, lastSeen: { cancelled: true } });
  const went = plane("jwent001", -30, { km: 500, schedMin: 60, lastSeen: { cancelled: true }, result: { depActual: iso(Date.now() - 30 * HOUR), arrActual: iso(Date.now() - 27 * HOUR), arrDelay: 0 } });
  saved(off, went);
  assert.equal(J.pastStats().count, 1, "cancelled, then flown after all: that one counts");
  assert.equal(J.pastStats().kmAir, 500);
  assert.equal(travelInsights([off, went]).past, 1);
  assert.equal(yearFacts([off], off.startDate.slice(0, 4)).list.length, 0);
  assert.match(T.tripMessage(off), /was cancelled\.$/);
  const now = plane("jnow0001", -0.75, { lastSeen: { cancelled: true } });
  assert.equal(T.whenChip(now).text, "Cancelled");
  assert.equal(T.tripPass(now).status.text, "Cancelled");
});

test("getting off early: the title, the plan and the totals are all for your stop", () => {
  const j = train("jearly01", -30, { stopOverride: { code: "MYA", name: "Mandya" }, result: { stopCode: "MYA", arrSched: "2026-01-02T10:00:00Z", km: 90 } });
  assert.equal(T.tripTitle(j), "Bengaluru to Mandya");
  assert.equal(T.planArr(j), "2026-01-02T10:00:00Z");
  assert.equal(T.planArr({ ...j, result: null }), null, "the ticket's time is for another station");
  assert.match(travelInsights([j]).points.map((p) => p.text).join(), /Bengaluru to Mandya, 90 km/);
});

test("a trip over two nights isn't 'the next day'", () => {
  const j = train("jlong001", 30, {});
  j.arr = iso(Date.parse(j.dep) + 48 * HOUR);
  assert.match(T.tripMessage(j), /2 days later/);
});

test("one rule for a landing nobody has reported, whichever source gave the last fix", () => {
  const f = { status: { phase: "air" }, arrival: { sched: iso(Date.now() - HOUR) } };
  assert.equal(landingUnreported(f), true);
  assert.equal(landingUnreported({ ...f, position: { source: "reported", at: iso(Date.now() - 3 * 60000) } }), false);
});

test("previews: early is early, long delays in hours, and a time gone by isn't a forecast", () => {
  const run = (delayMin, eta) => ({ number: "12723", name: "X", status: { phase: "running", delayMin }, stops: [{ code: "A", name: "A", halts: true, passed: true }, { code: "B", name: "B", halts: true, expected: { arr: eta } }] });
  const later = iso(Date.now() + HOUR);
  assert.match(shareWords("t", run(-12, later), "B").line, /12 min early/);
  assert.match(shareWords("t", run(125, later), "B").line, /2h 5m late/);
  assert.match(shareWords("t", run(9, iso(Date.now() - 60000)), "B").line, /not reported yet/);
  assert.equal(minWords(125), "2h 5m");
});

test("moving in keeps both sites' records", () => {
  mem.set("run-records", JSON.stringify({ a: { at: 2 } }));
  mem.set("journeys", "[null]");
  applyParcel({ data: { "run-records": JSON.stringify({ a: { at: 1 }, b: { at: 1 } }), journeys: JSON.stringify([null, train("jcame001", 5)]) } });
  assert.deepEqual(JSON.parse(mem.get("run-records")), { a: { at: 2 }, b: { at: 1 } });
  assert.ok(mem.get("journeys").includes("jcame001"));
});

/* ---- the server ---- */
const store = new Map();
globalThis.caches = { default: { match: async () => undefined, put: async () => {} } };
const ctx = { waitUntil: (p) => p?.catch?.(() => {}) };
const ask = (path, env = {}, init = {}) => worker.fetch(new Request(`https://api.example${path}`, { headers: { "CF-Connecting-IP": "10.1.2.3", Origin: "https://trackapp.dev" }, ...init }), { ALLOWED_ORIGINS: "https://trackapp.dev", ...env }, ctx);

test("a source answering without its list is down, never 'nothing runs'", async () => {
  const was = globalThis.fetch;
  globalThis.fetch = async () => Response.json({ success: true });
  try {
    const res = await ask(`/api/between?from=MYS&to=KCG&date=${day(Date.now())}`);
    assert.equal(res.status, 502);
  } finally {
    globalThis.fetch = was;
  }
});

test("the store failing is said as an outage; two writes in a second are both kept", async () => {
  const body = JSON.stringify({ kind: "trip", data: { a: 1 } });
  const post = { method: "POST", body, headers: { "CF-Connecting-IP": "10.1.2.3", Origin: "https://trackapp.dev", "Content-Type": "application/json" } };
  const down = await ask("/api/short", { QUOTA: { get: async () => null, put: async () => { throw new Error("KV PUT failed: 500 Internal"); } } }, post);
  assert.equal(down.status, 503);
  let refused = false;
  const busy = { get: async (k) => store.get(k) ?? null, put: async (k, v) => { if (k.startsWith("shortrate/") && !refused) { refused = true; throw new Error("KV PUT failed: 429 Too Many Requests"); } store.set(k, v); } };
  assert.equal((await ask("/api/short", { QUOTA: busy }, post)).status, 201);
});
