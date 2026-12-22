import { test } from "node:test";
import assert from "node:assert/strict";

const store = new Map();
globalThis.document = { querySelector: () => ({ content: "https://api.example" }), createElement: () => ({}) };
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
const { knockOns, withExpected } = await import("../js/knock-on.js");
const { put } = await import("../js/live.js");
const { between, legStates } = await import("../js/plans.js");

const NRT = { name: "Tokyo Narita", code: "NRT" };
const T = (hm, d = 11) => `2026-12-${d}T${hm}:00Z`;
const flight = (over = {}) => ({ mode: "flight", no: "AI306", from: { name: "Delhi", code: "DEL" }, to: NRT, dep: T("01:00"), arr: T("08:00"), ...over });
const cab = { mode: "car", from: NRT, to: { name: "Tokyo Station" }, dep: T("08:30"), arr: T("09:45") };
const train = { mode: "train", line: "Nozomi", from: { name: "Tokyo Station" }, to: { name: "Kyoto" }, dep: T("10:00"), arr: T("12:15") };
const now = Date.parse(T("05:00"));

test("a late leg reaches the next leg and the next train or flight after it", () => {
  const [k] = knockOns([flight({ expArr: T("09:30") }), cab, train], now);
  assert.equal(k.late, 90);
  assert.deepEqual(k.hits.map((x) => [x.leg.mode, x.minutes, x.planned]), [["car", -60, 30], ["train", 30, 120]]);
});
test("nothing is said when it's on time, early, or the next leg is days away", () => {
  assert.deepEqual(knockOns([flight({ expArr: T("08:04") }), train], now), []);
  assert.deepEqual(knockOns([flight({ expArr: T("07:30") }), train], now), []);
  assert.deepEqual(knockOns([flight({ expArr: T("09:30") }), { ...train, dep: T("10:00", 15), arr: T("12:00", 15) }], now), []);
  assert.deepEqual(knockOns([flight({ expArr: T("09:30") })], now), []);
});
test("the next leg running late too is counted; a cancelled leg names what follows", () => {
  const [k] = knockOns([flight({ expArr: T("09:30") }), { ...train, expDep: T("10:40"), expArr: T("12:55") }], now);
  assert.equal(k.hits[0].minutes, 70);
  const [c] = knockOns([flight({ cancelled: true }), train], now);
  assert.equal(c.cancelled, true);
  assert.equal(c.hits[0].leg.line, "Nozomi");
});
test("once you're in and the next has left, it's over; until you're in, it's still said", () => {
  const legs = (arrived) => [flight({ expArr: T("10:30"), arrived }), train];
  assert.equal(knockOns(legs(false), Date.parse(T("10:10"))).length, 1);
  assert.equal(knockOns(legs(true), Date.parse(T("10:40"))).length, 0);
});
test("a late leg is still on at its timetable arrival, and the time between legs follows it", () => {
  const a = flight({ expArr: T("09:30") });
  assert.deepEqual(legStates([a, train], Date.parse(T("08:30"))), ["now", "next"]);
  const b = between({ ...a, to: train.from }, train);
  assert.deepEqual([b.minutes, b.planned, b.overlap], [30, 120, false]);
});
test("expected times come from the live copy, else what was seen for the stop you get off at", () => {
  const j = { id: "x", kind: "flight", no: "AI306", startDate: "2026-12-11", from: { code: "DEL" }, to: NRT, lastSeen: { arr: T("08:45") } };
  assert.equal(withExpected({ trip: j }).expArr, T("08:45"));
  put("flight", "AI306", "2026-12-11", { status: { phase: "air" }, departure: { sched: T("01:00") }, arrival: { sched: T("08:00"), liveEta: T("09:30") } });
  assert.equal(withExpected({ trip: j }).expArr, T("09:30"));
  const tr = { id: "y", no: "12786", startDate: "2026-12-11", from: { code: "A" }, to: { code: "B" }, stopOverride: { code: "C" }, lastSeen: { stop: "B", arr: T("08:45") } };
  assert.equal(withExpected({ trip: tr }).expArr, null);
  assert.equal(withExpected(cab), cab);
});
