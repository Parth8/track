import test from "node:test";
import assert from "node:assert/strict";

const store = new Map();
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
const P = await import("../js/plans.js");
const { calendar } = await import("../js/ics.js");
const R = await import("../js/run-log.js");

const IST = "Asia/Kolkata";
const at = (s) => new Date(`${s}:00+05:30`).toISOString();
const DEL = { name: "Delhi Airport", code: "DEL", lat: 28.55, lon: 77.1 };
const BLR = { name: "Bengaluru", code: "BLR", lat: 13.2, lon: 77.7 };
const HOTEL = { name: "Hotel Sunrise (Karol Bagh)", lat: 28.65, lon: 77.19 };
const inn = (o = {}) => ({ id: "s", mode: "stay", from: HOTEL, to: HOTEL, dep: at("2027-01-10T14:00"), arr: at("2027-01-12T11:00"), tz: IST, ...o });
const fly = { id: "f", mode: "flight", no: "AI1", from: BLR, to: DEL, dep: at("2027-01-10T18:00"), arr: at("2027-01-10T20:50"), tz: IST };
const cab = { id: "c", mode: "car", from: DEL, to: HOTEL, dep: at("2027-01-10T21:30"), arr: at("2027-01-10T22:15"), tz: IST };
const metro = { id: "m", mode: "metro", from: HOTEL, to: { name: "Red Fort", lat: 28.656, lon: 77.241 }, dep: at("2027-01-11T10:00"), arr: at("2027-01-11T10:30"), tz: IST };
const home = { id: "h", mode: "flight", no: "AI2", from: DEL, to: BLR, dep: at("2027-01-12T16:00"), arr: at("2027-01-12T18:50"), tz: IST };

test("a stay comes after whatever brings you there that day, not at its check-in time", () => {
  const ids = P.sortLegs([home, inn(), metro, cab, fly]).map((l) => l.id).join("");
  assert.equal(ids, "fcsmh");
  assert.equal(P.sortLegs([inn({ dep: at("2027-01-10T00:00"), depDay: true }), fly]).map((l) => l.id).join(""), "fs");
  assert.equal(P.sortLegs([metro, inn()]).map((l) => l.id).join(""), "sm");
});

test("a stay is a place: named by it, counted apart, and not part of the way", () => {
  assert.equal(P.legTitle(inn()), "Hotel Sunrise");
  assert.equal(P.countLegs([fly, cab, inn(), home]), "3 legs · 1 stay");
  assert.equal(P.countLegs([inn()]), "1 stay");
  assert.equal(P.countLegs([]), "0 legs");
  assert.deepEqual([P.endsOf([inn(), fly]).from.code, P.endsOf([fly, inn()]).to.code, P.endsOf([])], ["BLR", "DEL", null]);
});

test("while you're staying, the leg to catch is said before the hotel", () => {
  const legs = [fly, cab, inn(), metro, home];
  const now = (s) => P.legNow(legs, P.legStates(legs, Date.parse(at(s))));
  assert.equal(now("2027-01-10T19:00"), 0);
  assert.equal(now("2027-01-11T10:10"), 3, "on the metro");
  assert.equal(now("2027-01-11T09:00"), 3, "the metro next");
  assert.equal(P.legNow([fly, inn()], P.legStates([fly, inn()], Date.parse(at("2027-01-11T09:00")))), 1);
});

test("between a leg and a stay: only how to get there, never too early or too late", () => {
  assert.equal(P.between(fly, inn()).kind, "gap");
  assert.equal(P.between(fly, inn()).minutes, null);
  assert.equal(P.between(cab, inn()), null);
  assert.equal(P.between(inn(), metro), null);
});

test("a stay survives sharing and a backup, and a made-up time zone doesn't get in", () => {
  const s = P.fromShared(JSON.parse(JSON.stringify(P.shareable({ name: "Delhi" }, [fly, inn({ depDay: true, line: "Room 4" })]))));
  assert.equal(s.legs[1].mode, "stay");
  assert.equal(s.legs[1].depDay, true);
  assert.equal("arrDay" in s.legs[1], false);
  assert.deepEqual(s.legs[1].from, s.legs[1].to);
  assert.equal("depDay" in P.fromShared({ name: "x", legs: [{ ...fly, depDay: true }] }).legs[0], false);
  assert.equal("tz" in P.fromShared({ name: "x", legs: [{ ...fly, tz: "Mars/Base" }] }).legs[0], false);
});

test("a journey's calendar: one event each, all-day for a stay, awkward text escaped and folded", () => {
  const text = calendar([
    { id: "a", start: fly.dep, end: fly.arr, title: "Flight AI 1: Bengaluru, to; Delhi", lines: ["one", "x".repeat(200)] },
    { id: "b", start: inn().dep, end: inn().arr, title: "Hotel Sunrise", days: IST },
  ]);
  assert.equal(text.match(/BEGIN:VEVENT/g).length, 2);
  assert.match(text, /DTSTART:20270110T123000Z/);
  assert.match(text, /DTSTART;VALUE=DATE:20270110\r\nDTEND;VALUE=DATE:20270113/);
  assert.match(text, /Bengaluru\\, to\\; Delhi/);
  assert.ok(text.split("\r\n").every((l) => new TextEncoder().encode(l).length <= 75));
});

test("runs Track has read are remembered by station, and only what was reported", () => {
  const run = (d, extra = {}) => ({ status: { phase: "running" }, stops: [{ code: "SBC", halts: true, passed: true, delay: { arr: d } }, { code: "NDLS", halts: true, passed: false, delay: { arr: 99 } }], ...extra });
  R.logRun("12627", "2026-12-01", run(12));
  R.logRun("12627", "2026-12-02", run(4));
  R.logRun("12627", "2026-12-03", run(50, { status: { planned: true } }));
  R.logRun("12628", "2026-12-01", run(80));
  assert.deepEqual(R.runsAt("12627", "SBC", "2026-12-20"), [{ date: "2026-12-01", delay: 12 }, { date: "2026-12-02", delay: 4 }]);
  assert.deepEqual(R.runsAt("12627", "NDLS", "2026-12-20"), []);
  assert.deepEqual(R.runsAt("12627", "SBC", "2026-12-02").length, 1);
  for (let i = 0; i < 70; i++) R.logRun("16001", new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10), run(i));
  assert.equal(R.runsAt("16001", "SBC", "2027-01-01").length, 60);
  assert.equal(R.runsAt("16001", "SBC", "2027-01-01")[0].delay, 10, "the oldest go first");
  const back = R.allRuns();
  store.clear();
  assert.ok(R.importRuns({ ...back, "bad key": { A: 1 }, "12627|2026-12-09": { SBC: "<b>" } }));
  assert.deepEqual(Object.keys(R.allRuns()).sort(), Object.keys(back).sort());
});
