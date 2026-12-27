// What a trip keeps, and that keeping it is safe: recording writes only real news, nothing is lost
// in a backup round trip or an Undo, and the stats count what they say they count.
import { test } from "node:test";
import assert from "node:assert/strict";

const store = new Map();
let writes = 0;
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => (k === "journeys" && writes++, store.set(k, String(v))),
  removeItem: (k) => store.delete(k),
};
globalThis.document = { createElement: () => ({}), querySelector: () => null };
const J = await import("../js/journeys.js");
const R = await import("../js/trip-record.js");
const { travelInsights } = await import("../js/insights.js");
const { delayChip, delayTone } = await import("../js/util.js");

const reset = () => (store.clear(), R.resetRecords(), (writes = 0));
const trip = { kind: "flight", no: "AI2621", name: "Air India", startDate: "2026-12-14", from: { code: "BOM", name: "Mumbai" }, to: { code: "BLR", name: "Bengaluru" }, dep: "2026-12-14T08:20:00Z", arr: "2026-12-14T10:15:00Z" };
const flying = (o = {}) => ({
  number: "AI 2621", date: "2026-12-14",
  status: { phase: o.phase || "air", source: "flightaware-page", delayDep: 37, delayArr: 39 },
  departure: { code: "BOM", sched: "2026-12-14T08:20:00Z", revised: "2026-12-14T08:57:00Z", actual: "2026-12-14T09:24:00Z", gate: "42A", terminal: "2", tz: "Asia/Kolkata" },
  arrival: { code: "BLR", sched: "2026-12-14T10:15:00Z", revised: "2026-12-14T10:54:00Z", actual: o.inn || null, gate: "D10", terminal: "2", belt: o.belt || null },
  times: { out: { sched: "2026-12-14T08:20:00Z", actual: o.out === undefined ? "2026-12-14T08:57:00Z" : o.out }, off: { sched: "2026-12-14T08:30:00Z", actual: "2026-12-14T09:24:00Z" }, on: {}, in: { sched: "2026-12-14T10:15:00Z", actual: o.inn || null } },
  aircraft: { model: "Airbus A320neo", code: "A20N", reg: o.reg ?? null, maker: "Airbus" },
  plan: { eteMin: 80, altitudeFt: 37000, speedKmh: 830 },
  track: Array.from({ length: 150 }, (_, i) => [72.8 + i * 0.03, 19 - i * 0.04, Math.min(37000, i * 600), 300 + i * 3, new Date(Date.parse("2026-12-14T09:24:00Z") + i * 30000).toISOString()]),
  history: [3, 10, 40, 16, 29].map((d, i) => ({ date: `2026-12-0${i + 1}`, cancelled: false, arrDelay: d })),
  distanceKm: 834,
});

test("recording the same flight again writes nothing (an unchanged write would repaint for ever)", () => {
  reset();
  J.addJourney({ ...trip });
  J.recordFlight(flying());
  const after = writes;
  for (let i = 0; i < 5; i++) J.recordFlight(flying());
  assert.equal(writes, after, "identical copies write nothing");
  J.recordFlight(flying({ inn: "2026-12-14T10:52:00Z", belt: "7" }));
  assert.ok(writes > after, "a real change is written");
});

test("FlightAware's take-off is never saved as leaving the gate", () => {
  reset();
  const j = J.addJourney({ ...trip });
  J.recordFlight(flying({ out: null }));
  assert.equal(J.journeyById(j.id).result.depActual, null);
  assert.equal(J.journeyById(j.id).result.depDelay, null, "no delay without the time it happened");
});

test("a flight's plane, path, gates and usual record are kept for the trip, compact and merged", () => {
  reset();
  J.addJourney({ ...trip });
  J.recordFlight(flying());
  let r = R.runRecord("flight", "AI 2621", "2026-12-14");
  assert.equal(r.plane.model, "Airbus A320neo");
  assert.equal(r.dep.gate, "42A");
  assert.equal(r.arr.gate, "D10");
  assert.ok(r.track.length <= 61 && r.track.length >= 40, `track cut to ${r.track.length}`);
  assert.equal(r.flown.peakFt, 37000);
  assert.deepEqual(r.usual, { n: 5, within15: 2, median: 16, cancelled: 0 });
  assert.ok(JSON.stringify(r).length < 4000, `${JSON.stringify(r).length} bytes`);
  // The registration arrives later (from the transponder): merged in, nothing else lost
  J.recordFlight(flying({ reg: "VT-TQA" }));
  r = R.runRecord("flight", "AI2621", "2026-12-14");
  assert.equal(r.plane.reg, "VT-TQA");
  assert.equal(r.plane.model, "Airbus A320neo");
  // A reply without a registration never erases it
  J.recordFlight(flying());
  assert.equal(R.runRecord("flight", "AI2621", "2026-12-14").plane.reg, "VT-TQA");
  // A planned copy (another day's data) is never kept
  R.resetRecords();
  store.delete("run-records");
  J.recordFlight({ ...flying({ reg: "VT-XXX" }), status: { phase: "pre", planned: true } });
  assert.equal(R.runRecord("flight", "AI2621", "2026-12-14"), null);
});

test("adding a trip you already have never wipes its seat, booking code or notes", () => {
  reset();
  const j = J.addJourney({ ...trip, seat: "12A", bookingCode: "Q7XK2P", notes: "window" });
  J.addJourney({ ...trip, seat: null, bookingCode: null, notes: "" });
  const x = J.journeyById(j.id);
  assert.deepEqual([x.seat, x.bookingCode, x.notes], ["12A", "Q7XK2P", "window"]);
});

test("a backup round trip and Undo keep every field and the same ids", () => {
  reset();
  const j = J.addJourney({ ...trip, travellers: { 1: { name: "Ananya" } }, timeCheck: true, told: { arr: { at: "2026-12-14T10:50:00Z" } }, tellSkip: true });
  const file = J.exportJourneys();
  const raw = J.snapshotJourneys();
  J.clearJourneys();
  assert.equal(J.loadJourneys().length, 0);
  J.importJourneys(file);
  const back = J.journeyById(j.id);
  assert.ok(back, "same id after import");
  assert.deepEqual(back.travellers, { 1: { name: "Ananya" } });
  assert.equal(back.told.arr.at, "2026-12-14T10:50:00Z");
  J.clearJourneys();
  J.restoreJourneys(raw);
  assert.deepEqual(J.journeyById(j.id).travellers, { 1: { name: "Ananya" } });
});

test("a trip with no arrival time still ends; a late departure isn't 'on its way' on the timetable's say", () => {
  reset();
  const noArr = { ...trip, id: "x1", arr: null, schedMin: null };
  assert.equal(J.isPast(noArr, Date.parse("2026-12-16T12:00:00Z")), true);
  assert.equal(J.isPast(noArr, Date.parse("2026-12-14T12:00:00Z")), false);
  const late = { ...trip, lastSeen: { dep: "2026-12-14T11:20:00Z" } };
  assert.equal(J.tripStage(late, Date.parse("2026-12-14T09:30:00Z")), "ahead", "3 hours late: not left yet");
  assert.equal(J.tripStage({ ...trip }, Date.parse("2026-12-14T09:30:00Z")), "onway");
});

test("'your last 12 months' counts only the last 12 months", () => {
  const now = new Date("2026-12-16T00:00:00Z");
  const old = { ...trip, id: "o", startDate: "2023-05-01", dep: "2023-05-01T08:00:00Z", arr: "2023-05-01T10:00:00Z", km: 900 };
  const recent = { ...trip, id: "r", km: 834 };
  const r = travelInsights([old, recent], now);
  assert.equal(r.kmAir, 834);
});

test("one delay rule everywhere: nothing known says nothing; 30 min and over is the strong colour", () => {
  assert.equal(delayChip(null), null);
  assert.equal(delayChip(undefined), null);
  assert.deepEqual(delayChip(4), { cls: "ok", text: "On time" });
  assert.deepEqual(delayChip(12), { cls: "late", text: "12m late" });
  assert.deepEqual(delayChip(45), { cls: "bad", text: "45m late" });
  assert.deepEqual(delayChip(-8), { cls: "early", text: "8m early" });
  assert.equal(delayTone(30), "bad");
});

test("a train's stretches: average speed and minutes lost or made up, only from real times", async () => {
  const { stretches } = R;
  const st = [
    { c: "A", n: "A", km: 0, ad: "2026-12-10T12:00:00Z", d: 0 },
    { c: "B", n: "B", km: 120, aa: "2026-12-10T13:30:00Z", ad: "2026-12-10T13:32:00Z", d: 20 },
    { c: "C", n: "C", km: 200, aa: null, ad: null, d: null }, // never reported: no stretch is made up
    { c: "D", n: "D", km: 260, aa: "2026-12-10T15:00:00Z", d: 5 },
  ];
  const s = stretches(st);
  assert.equal(s.length, 1);
  assert.deepEqual([s[0].from, s[0].to, Math.round(s[0].kmh), s[0].lost], ["A", "B", 80, 20]);
});

test("travel facts come only from saved records: planes, heights, airlines, longest time on board", async () => {
  reset();
  const { travelFacts } = await import("../js/stats-ui.js");
  R.keepRunRecord("flight", "AI2621", "2026-12-14", { plane: { model: "Airbus A320neo", reg: "VT-TQA" }, flown: { peakFt: 37000, topKmh: 867 } });
  const a = { ...trip, result: { travelMin: 115 } };
  const b = { ...trip, no: "6E6254", name: "IndiGo", startDate: "2026-11-02", aircraft: "Airbus A321neo" };
  const text = travelFacts([a, b]).map((p) => p.text).join(" | ");
  assert.match(text, /Planes you've flown: Airbus A320neo once, Airbus A321neo once/);
  assert.match(text, /Highest you've flown: 37,000 ft, AI 2621 Mumbai to Bengaluru/);
  assert.match(text, /Airlines: Air India once, IndiGo once/);
  assert.match(text, /Longest time on board: 1h 55m/);
  assert.equal(travelFacts([]).length, 0, "nothing saved, nothing said");
});

test("a phone keeps thousands of trips, and never drops one to fit another", () => {
  reset();
  const at = (i, h) => new Date(Date.parse(`2015-01-01T${h}:00:00Z`) + i * 86400000).toISOString();
  const many = (n) => Array.from({ length: n }, (_, i) => ({ ...trip, id: `jp${i}`, no: `AI${1000 + i}`, startDate: at(i, "08").slice(0, 10), dep: at(i, "08"), arr: at(i, "10") }));
  const next = { ...trip, no: "AI9999", startDate: "2099-01-01", dep: "2099-01-01T08:00:00Z", arr: "2099-01-01T10:00:00Z" };
  store.set("journeys", JSON.stringify(many(300)));
  assert.ok(J.addJourney(next));
  assert.equal(J.loadJourneys().length, 301);
  store.set("journeys", JSON.stringify(many(3000)));
  assert.equal(J.addJourney(next), null, "full: it says so");
  assert.equal(J.loadJourneys().length, 3000);
  assert.ok(J.updateJourney("jp5", { notes: "x" }), "what's there can still be changed");
});

test("a delete the phone's storage refuses changes nothing and says so", () => {
  reset();
  const j = J.addJourney({ ...trip });
  const real = globalThis.localStorage.setItem;
  globalThis.localStorage.setItem = () => {
    throw new Error("QuotaExceededError");
  };
  try {
    assert.equal(J.removeJourney(j.id), null);
  } finally {
    globalThis.localStorage.setItem = real;
  }
  assert.ok(J.journeyById(j.id), "still there");
});

test("a flight is finished only by its gate time: a touchdown is kept as where it stands, and called no delay", () => {
  reset();
  const j = J.addJourney({ ...trip });
  const f = flying({ phase: "landed", inn: "2026-12-14T10:05:00Z" });
  f.arrival.runway = "2026-12-14T10:05:00Z";
  f.arrival.revised = null;
  f.times.on = { sched: null, est: null, actual: "2026-12-14T10:05:00Z" };
  f.times.in = { sched: "2026-12-14T10:15:00Z", est: null, actual: null };
  J.recordFlight(f);
  let r = J.journeyById(j.id).result;
  assert.deepEqual([r.arrActual, r.arrDelay, r.complete], ["2026-12-14T10:05:00Z", null, false]);
  f.times.in.actual = f.arrival.revised = "2026-12-14T10:12:00Z";
  J.recordFlight(f);
  r = J.journeyById(j.id).result;
  assert.deepEqual([r.arrActual, r.arrDelay, r.complete, r.travelMin], ["2026-12-14T10:12:00Z", -3, true, 75]);
});
