// Faults found by the outside review of December 2026, each kept from coming back.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";

const mem = new Map();
let room = Infinity;
let writes = 0;
globalThis.localStorage = {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => {
    if (String(v).length > room) throw new Error("full");
    writes++;
    mem.set(k, String(v));
  },
  removeItem: (k) => mem.delete(k),
};
const P = await import("../js/plans.js");
const J = await import("../js/journeys.js");
const { calendar } = await import("../js/ics.js");
const { read, answer } = await import("../js/ask.js");
const { applyParcel } = await import("../js/move.js");
beforeEach(() => (mem.clear(), (room = Infinity), (writes = 0)));

const BOM = { name: "Mumbai", code: "BOM", lat: 19.09, lon: 72.87 };
const LHR = { name: "London Heathrow", code: "LHR", lat: 51.47, lon: -0.45 };
const HOTEL = { name: "The Strand Rooms", lat: 51.51, lon: -0.12 };
const trip = (i, more = {}) => ({ id: `jold${String(i).padStart(4, "0")}`, no: "12786", startDate: `2026-0${1 + (i % 9)}-${String(1 + (i % 28)).padStart(2, "0")}`, from: { code: `A${i}`, name: "A" }, to: { code: "B", name: "B" }, dep: "2026-01-02T10:00:00Z", arr: "2026-01-02T20:00:00Z", ...more });

test("a shared journey carries no stay details, and the train's own start day", () => {
  const legs = [
    { mode: "stay", line: "Booking ref XK2PQ9, room 412", from: HOTEL, to: HOTEL, dep: "2027-01-10T14:00:00Z", arr: "2027-01-12T11:00:00Z", tz: "Europe/London" },
    { mode: "train", no: "12786", line: "Express", from: BOM, to: LHR, dep: "2026-12-27T19:30:00Z", trip: { startDate: "2026-12-27" } },
  ];
  const out = P.shareable({ name: "x", legs });
  assert.ok(!JSON.stringify(out).includes("XK2PQ9"));
  assert.equal(out.legs[1].run, "2026-12-27");
  assert.equal(P.fromShared(out).legs[1].run, "2026-12-27");
});

test("a backup never pushes out a journey, keeps every leg and points each at its trip here", () => {
  for (let i = 0; i < 58; i++) P.createPlan(`Mine ${i}`);
  const legs = Array.from({ length: 25 }, (_, i) => ({ mode: "car", from: BOM, to: LHR, dep: `2027-01-${String(i + 1).padStart(2, "0")}T10:00:00Z`, tripId: `jfile${i}` }));
  const file = Array.from({ length: 10 }, (_, i) => ({ id: `pfile${i}`, name: `File ${i}`, legs }));
  assert.equal(P.importPlans(file, new Map([["jfile3", "jhere3"]])), null, "no room for all of them");
  const all = P.loadPlans();
  assert.equal(all.length, 60);
  assert.ok(all.some((p) => p.name === "Mine 0"));
  const came = all.find((p) => p.id === "pfile0");
  assert.equal(came.legs.length, 25);
  assert.equal(came.legs[3].tripId, "jhere3");
  assert.equal(came.legs[4].tripId, "jfile4");
});

test("a damaged time zone or leg already saved doesn't stop journeys from loading", () => {
  mem.set("plans", JSON.stringify([{ id: "p1", name: "x", legs: [{ id: "l1", mode: "car", from: BOM, to: LHR, tz: "Foo/Bar" }, { id: "l2" }] }]));
  const [p] = P.loadPlans();
  assert.equal(p.legs.length, 1);
  assert.equal(p.legs[0].tz, null);
});

test("a full phone says so: nothing is reported removed that wasn't", () => {
  const p = P.createPlan("Alpha", [{ mode: "car", from: BOM, to: LHR }]);
  room = 0;
  assert.equal(P.removePlan(p.id), null);
  assert.equal(P.removeLeg(p.id, p.legs[0].id), null);
  assert.equal(P.addLeg(p.id, { mode: "car", from: BOM, to: LHR }), null);
  assert.equal(P.loadPlans()[0].legs.length, 1);
});

test("a stay comes after what brings you there, not after the evening's outing", () => {
  const legs = [
    { id: "s", mode: "stay", from: HOTEL, to: HOTEL, dep: "2027-01-10T14:00:00Z", arr: "2027-01-12T11:00:00Z", tz: "Europe/London" },
    { id: "f", mode: "flight", from: BOM, to: LHR, dep: "2027-01-10T04:00:00Z", arr: "2027-01-10T13:00:00Z" },
    { id: "b", mode: "ferry", from: { name: "Westminster Pier" }, to: { name: "Greenwich Pier" }, dep: "2027-01-10T19:00:00Z", arr: "2027-01-10T20:00:00Z" },
  ];
  assert.deepEqual(P.sortLegs(legs).map((l) => l.id), ["f", "s", "b"]);
});

test("a big backup is saved once; what doesn't fit is said, what does is kept", () => {
  const file = JSON.stringify({ journeys: Array.from({ length: 200 }, (_, i) => trip(i)) });
  const r = J.importJourneys(file);
  assert.equal(r.added, 200);
  assert.ok(writes <= 2, `${writes} writes`);
  mem.clear();
  room = 3000;
  const few = J.importJourneys(file);
  assert.ok(few.full && few.added > 0 && few.added < 200);
  assert.equal(J.loadJourneys().length, few.added);
});

test("a trip kept here under another id is named, and an impossible date is skipped", () => {
  J.addJourney(trip(1, { id: "jhere0001" }));
  const r = J.importJourneys(JSON.stringify([trip(1, { id: "jfile0001" }), trip(2, { dep: "+275760-09-13T00:00:00.000Z" })]));
  assert.equal(r.ids.get("jfile0001"), "jhere0001");
  assert.equal(r.skipped, 1);
  assert.equal(J.updateJourney("jgone", { notes: "x" }), false, "a deleted trip isn't reported as saved");
});

test("an all-day event ends on the right day across a clock change", () => {
  const ics = calendar([{ id: "a", title: "Stay", days: "America/New_York", start: "2027-03-12T05:00:00Z", end: "2027-03-14T04:59:00Z" }]);
  assert.match(ics, /DTSTART;VALUE=DATE:20270312/);
  assert.match(ics, /DTEND;VALUE=DATE:20270314/);
});

test("Ask: real words and names stay as they are; a late train is still the one you're on", async () => {
  assert.match(read("will it rain when I land").words, /rain/);
  assert.ok(!/train/.test(read("will it rain when I land").words));
  assert.match(read("is kate there", ["Kate"]).words, /kate there/);
  assert.match(read("nxt trian").words, /next train/);
  const now = Date.parse("2026-12-26T12:00:00Z");
  const j = (id, dep, arr, day) => ({ id, no: "12786", startDate: day, from: { code: "SBC", name: "Bengaluru" }, to: { code: "KCG", name: "Kacheguda" }, dep, arr });
  const asked = [];
  const deps = {
    now,
    today: "2026-12-26",
    journeys: [j("a", "2026-12-26T01:00:00Z", "2026-12-26T11:30:00Z", "2026-12-26"), j("b", "2027-01-02T01:00:00Z", "2027-01-02T11:30:00Z", "2027-01-02")],
    isPast: (x) => x.id !== "a" && Date.parse(x.arr) < now,
    train: async (no, d) => (asked.push(d), Promise.reject(new Error("x"))),
  };
  await answer("Where's my train?", deps);
  await answer("Is my train on time?", deps);
  assert.deepEqual(asked, ["2026-12-26", "2026-12-26"], "today's run, not next week's or last week's");
});

test("moving address: journeys and link keys are merged, not dropped", () => {
  const store = new Map([["plans", JSON.stringify([{ id: "p1", legs: [] }])]]);
  const s = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) };
  applyParcel({ data: { plans: JSON.stringify([{ id: "p2", legs: [] }, { id: "p1", legs: [1] }]), "links-made": JSON.stringify([{ id: "abc", key: "k" }]) } }, s);
  assert.deepEqual(JSON.parse(store.get("plans")).map((p) => p.id), ["p1", "p2"]);
  assert.equal(JSON.parse(store.get("links-made")).length, 1);
});
