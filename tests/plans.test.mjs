import { test } from "node:test";
import assert from "node:assert/strict";

const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
const P = await import("../js/plans.js");

const at = (name, lat, lon, code) => ({ name, lat, lon, ...(code ? { code } : {}) });
const KCG = at("Kacheguda", 17.3897, 78.4998, "KCG");
const YPR = at("Yesvantpur Jn", 13.0237, 77.5502, "YPR");
const BLR = at("Bengaluru", 13.1986, 77.7066, "BLR");
const DEL = at("Delhi", 28.5562, 77.1, "DEL");

test("a journey: made, legs added in time order, a leg removed and put back, the journey removed and put back", () => {
  store.clear();
  const p = P.createPlan("  Wedding   in Delhi ");
  assert.equal(p.name, "Wedding in Delhi");
  const fl = P.addLeg(p.id, { mode: "flight", no: "6E2131", from: BLR, to: DEL, dep: "2026-12-11T11:00:00Z", arr: "2026-12-11T13:50:00Z" });
  P.addLeg(p.id, { mode: "train", no: "20703", from: KCG, to: YPR, dep: "2026-12-11T00:15:00Z", arr: "2026-12-11T08:30:00Z" });
  P.addLeg(p.id, { mode: "car", from: DEL, to: at("Hotel, Karol Bagh", 28.6519, 77.1909) }); // no times: at the end
  assert.deepEqual(P.planById(p.id).legs.map((l) => l.mode), ["train", "flight", "car"]);
  const undo = P.removeLeg(p.id, fl.id);
  assert.equal(P.planById(p.id).legs.length, 2);
  undo();
  assert.deepEqual(P.planById(p.id).legs.map((l) => l.mode), ["train", "flight", "car"]);
  const back = P.removePlan(p.id);
  assert.equal(P.loadPlans().length, 0);
  back();
  assert.equal(P.loadPlans().length, 1);
});

test("where you are: done, now, next, later", () => {
  const legs = [
    { dep: "2026-12-11T00:15:00Z", arr: "2026-12-11T08:30:00Z" },
    { dep: "2026-12-11T11:00:00Z", arr: "2026-12-11T13:50:00Z" },
    { dep: "2026-12-11T15:00:00Z" },
    { dep: "2026-12-12T15:00:00Z" },
  ];
  assert.deepEqual(P.legStates(legs, Date.parse("2026-12-11T12:00:00Z")), ["done", "now", "next", "later"]);
  assert.deepEqual(P.legStates(legs, Date.parse("2026-12-10T12:00:00Z")), ["next", "later", "later", "later"]);
  assert.equal(P.planSummary({ legs }, Date.parse("2026-12-13T00:00:00Z")).stage, "done");
});

test("between legs: the time as planned, a missing link, a night there", () => {
  const train = { mode: "train", from: KCG, to: YPR, dep: "2026-12-11T00:15:00Z", arr: "2026-12-11T08:30:00Z" };
  const fly = { mode: "flight", from: BLR, to: DEL, dep: "2026-12-11T11:00:00Z", arr: "2026-12-11T13:50:00Z" };
  // Yesvantpur and the airport are 20 km apart: not one place, so the gap is how to get there
  const g = P.between(train, fly);
  assert.equal(g.kind, "gap");
  assert.ok(g.km > 15 && g.km < 30, String(g.km));
  // With a cab to the airport in between, each change is checked against its own minimum
  const cab = { mode: "car", from: YPR, to: BLR, dep: "2026-12-11T08:45:00Z", arr: "2026-12-11T09:45:00Z" };
  assert.deepEqual(P.between(train, cab), { kind: "change", minutes: 15, planned: 15, overlap: false, place: "Yesvantpur Jn" });
  // Only the time as planned: no "tight" or "too short" from a guessed minimum
  assert.equal("verdict" in P.between(cab, fly) || "need" in P.between(cab, fly), false);
  assert.equal(P.between(cab, { ...fly, dep: "2026-12-11T09:30:00Z" }).overlap, true);
  assert.equal(P.between(fly, { mode: "car", from: DEL, to: DEL, dep: "2026-12-12T09:00:00Z" }).kind, "stay");
  // Same code is the same place, even without coordinates
  assert.equal(P.samePlace({ name: "Bengaluru", code: "BLR" }, { name: "Kempegowda Intl", code: "BLR" }), true);
});

test("trips that chain into one journey are offered as one; someone else's trip isn't", () => {
  const now = Date.parse("2026-12-01T00:00:00Z");
  const t1 = { id: "a", no: "20703", from: { code: "KCG", name: "Kacheguda" }, to: { code: "YPR", name: "Yesvantpur Jn" }, dep: "2026-12-11T00:15:00Z", arr: "2026-12-11T08:30:00Z" };
  const t2 = { id: "b", kind: "flight", no: "6E2131", from: { code: "BLR", name: "Bengaluru" }, to: { code: "DEL", name: "Delhi" }, dep: "2026-12-11T11:00:00Z", arr: "2026-12-11T13:50:00Z" };
  const t3 = { id: "c", no: "12786", from: { code: "SBC", name: "Bengaluru" }, to: { code: "KCG", name: "Kacheguda" }, dep: "2026-12-20T12:00:00Z", arr: "2026-12-21T00:00:00Z" };
  const mum = { ...t2, id: "m", for: "Mum" };
  assert.deepEqual(P.chainsIn([t3, t2, t1, mum], [], now).map((c) => c.map((j) => j.id)), [["a", "b"]]);
  assert.deepEqual(P.chainsIn([t1, t2], [{ legs: [{ tripId: "a" }] }], now), [], "already in a journey");
});

test("a shared journey carries no PNR, booking code, seat, notes or names, and is checked on the way in", () => {
  const plan = { name: "Trip", legs: [{ mode: "train", no: "20703", from: KCG, to: YPR, dep: "2026-12-11T00:15:00Z", pnr: "1234567890", seat: "C2/14", notes: "aisle", for: "Mum", bookingCode: "Q7XK2P", tripId: "a" }] };
  const out = P.shareable(plan);
  const text = JSON.stringify(out);
  for (const bad of ["1234567890", "C2/14", "aisle", "Mum", "Q7XK2P", "tripId", "pnr", "seat"]) assert.ok(!text.includes(bad), bad);
  const back = P.fromShared(JSON.parse(text));
  assert.equal(back.legs[0].from.code, "KCG");
  assert.equal(P.fromShared({ legs: [{ mode: "rocket", from: { name: "X", lat: 999, lon: 0 }, to: { name: "Y" } }] }).legs[0].mode, "other");
  assert.equal(P.fromShared({ legs: [{ mode: "rocket", from: { name: "X", lat: 999, lon: 0 }, to: { name: "Y" } }] }).legs[0].from.lat, undefined);
  assert.equal(P.fromShared({ legs: "nope" }), null);
});

test("stations are remembered from runs Track reads", () => {
  store.clear();
  P.rememberStations([{ code: "KCG", lat: 17.389651, lon: 78.499846 }, { code: "XX" }]);
  assert.deepEqual(JSON.parse(store.get("station-geo")), { KCG: [17.3897, 78.4998] });
});

test("a backup brings journeys back, links to trips kept, junk and ones you have skipped", () => {
  store.clear();
  const p = P.createPlan("Goa", [{ mode: "flight", no: "6E6107", tripId: "jx1", from: { name: "Delhi", code: "DEL" }, to: { name: "Goa", code: "GOX" }, dep: "2026-12-26T04:00:00Z" }]);
  const file = JSON.parse(JSON.stringify(P.loadPlans()));
  store.clear();
  assert.equal(P.importPlans([...file, { id: "bad id!", legs: [] }, null, { id: "okid1", name: "x", legs: "no" }]), 1);
  assert.equal(P.loadPlans()[0].legs[0].tripId, "jx1");
  assert.equal(P.importPlans(file), 0, "already here");
  assert.equal(P.loadPlans()[0].id, p.id);
});

test("sharing: where the phone was is a name, never a point; and a 10-digit number stays behind", () => {
  const here = { name: "Where I was", lat: 12.9716, lon: 77.5946, here: true };
  const out = P.shareable({ name: "Goa 1234567890", legs: [{ mode: "car", from: here, to: { ...BLR }, dep: "2026-12-11T00:15:00Z" }, { mode: "car", from: { ...here, name: "Home", here: true }, to: BLR }] });
  assert.equal(out.name, "Goa");
  assert.deepEqual(out.legs.map((l) => [l.from.name, "lat" in l.from]), [["Where I was", false], ["Home", false]]);
  assert.ok("lat" in out.legs[0].to);
});
