import { test } from "node:test";
import assert from "node:assert/strict";
import { answer, read } from "../js/ask.js";

const NOW = Date.parse("2026-12-07T08:00:00Z");
const journeys = [
  { id: "a", kind: "flight", no: "6E6254", name: "IndiGo", startDate: "2026-12-07", from: { code: "IXC", name: "Chandigarh" }, to: { code: "HYD", name: "Hyderabad" }, dep: "2026-12-07T17:00:00Z", arr: "2026-12-07T19:30:00Z", depTz: "Asia/Kolkata", seat: "14C" },
  { id: "b", no: "20703", name: "Vande Bharat Express", startDate: "2026-12-11", from: { code: "KCG", name: "Kacheguda" }, to: { code: "YPR", name: "Yesvantpur Jn" }, dep: "2026-12-11T00:15:00Z", arr: "2026-12-11T08:30:00Z", cls: "CC", coach: "C2", seat: "14", km: 610 },
  { id: "c", no: "12786", name: "Kacheguda Express", startDate: "2026-11-01", from: { code: "SBC", name: "KSR Bengaluru" }, to: { code: "KCG", name: "Kacheguda" }, dep: "2026-11-01T12:15:00Z", arr: "2026-11-02T00:10:00Z", km: 610, result: { arrDelay: 32, km: 610 } },
];
const flight = async (no, date) => ({
  number: no, date, airline: { name: "IndiGo" },
  status: { phase: "pre", delayDep: 0, delayArr: 0 },
  departure: { code: "IXC", city: "Chandigarh", sched: "2026-12-07T17:00:00Z", tz: "Asia/Kolkata", gate: null },
  arrival: { code: "HYD", city: "Hyderabad", sched: "2026-12-07T19:30:00Z", tz: "Asia/Kolkata" },
  history: [10, 2, 0, 45, 5, 3, 1, 0].map((d, i) => ({ date: `2026-12-0${6 - Math.min(i, 5)}`, depDelay: d, arrDelay: d - 5 })),
});
const train = async (no, date) => ({
  number: no, name: "Telangana Express", date,
  status: { phase: "running", delayMin: 33 },
  position: { stationName: "Manikgarh", state: "passed", kmDone: 375, kmTotal: 1683 },
  stops: [{ code: "HYB", name: "Hyderabad Deccan", halts: true, sched: { dep: "2026-12-07T00:30:00Z" }, platform: "4" }],
});
const deps = (memory = {}) => ({ journeys, now: NOW, today: "2026-12-07", memory, flight, train });

test("reading a question: numbers, PNRs, planes, kinds", () => {
  assert.equal(read("is 6e 6254 usually late?").flight, "6E6254");
  assert.equal(read("where is 12723").train, "12723");
  assert.equal(read("check 123-456-7890").pnr, "1234567890");
  assert.equal(read("what is VT-IIK").reg, "VT-IIK");
  assert.equal(read("my next flight").kind, "flight");
});

test("my next trip, my seat, and a follow-up about it", async () => {
  const a = await answer("When's my next trip?", deps());
  assert.match(a.text, /^Your next flight is 6E 6254 IndiGo, Chandigarh to Hyderabad, on Monday 7 December at 10:30 PM by the timetable: in 9 hours\. After that you have 1 more\.$/);
  assert.deepEqual(a.action.params, { m: "flight", no: "6E6254", d: "2026-12-07" });
  const t = await answer("my next train", deps());
  assert.match(t.text, /Your next train is 20703 Vande Bharat Express, Kacheguda to Yesvantpur Jn, on Friday 11 December at 5:45 AM/);
  const s = await answer("what's my seat on the train?", deps());
  assert.match(s.text, /^Train 20703 on Friday 11 December: CC, C2, seat 14\.$/);
  // "it" means the trip we were just talking about
  const f = await answer("is it usually late?", deps({ about: a.about }));
  assert.match(f.text, /^6E 6254: left within 15 min on 7 of 8 days flown\. Half the days it left/);
  assert.ok(f.points.length);
  // Talking about the flight, then asking about the train: the train it is
  const seat = await answer("what's my seat on the train?", deps({ about: f.about }));
  assert.match(seat.text, /^Train 20703/);
});

test("live: a flight and a train, by number", async () => {
  const f = await answer("where's 6E 6254 now?", deps());
  assert.match(f.text, /6E 6254 IndiGo leaves Chandigarh at 10:30 PM, on time, in 9 hours\. It arrives in Hyderabad at 1:00 AM\./);
  const g = await answer("what's the gate for it?", deps({ about: f.about }));
  assert.match(g.text, /The gate isn't out yet/);
  const t = await answer("where is train 12723", deps());
  assert.match(t.text, /12723 Telangana Express is running 33 min late, past Manikgarh, 375 of 1683 km done\./);
});

test("a train's track record: its last runs at your station, your own trips, and 'this train'", async () => {
  const run = (date, delay) => ({
    number: "20703", name: "Vande Bharat Express", date,
    status: { phase: "arrived", delayMin: delay },
    stops: [
      { code: "KCG", name: "Kacheguda", halts: true, passed: true, delay: { dep: 0 } },
      { code: "YPR", name: "Yesvantpur Jn", halts: true, passed: true, onTimeRating: 8, delay: { arr: delay } },
    ],
  });
  const byDate = { "2026-12-06": 0, "2026-12-05": 12, "2026-12-04": 4 };
  const d = { ...deps(), train: async (no, date) => run(date, byDate[date]) };
  const first = await answer("my next train", d);
  const r = await answer("Historical delay for this train", { ...d, memory: { about: first.about } });
  assert.match(r.text, /^20703 Vande Bharat Express: over the last 3 days it reached Yesvantpur Jn on time, usually\.$/);
  assert.ok(r.points.some((p) => p.text === "Saturday: reached Yesvantpur Jn 12 min late."), JSON.stringify(r.points));
  assert.ok(r.points.some((p) => /on-time rating at Yesvantpur Jn is 8 out of 10/.test(p.text)));
  // "this year" isn't "this train"
  const y = await answer("how much have I travelled this year?", { ...d, memory: { about: first.about } });
  assert.match(y.text, /^In the last 12 months/);
  // Named outright, without a trip saved
  const n = await answer("is 20703 usually late?", d);
  assert.match(n.text, /^20703 Vande Bharat Express: over the last 3 days/);
});

test("totals, the last trip, and help when it doesn't understand", async () => {
  const s = await answer("how much have I travelled this year?", deps());
  assert.match(s.text, /In the last 12 months: 1 trip, 610 km by train\. 0 of 1 arrived no more than 15 min late\./);
  const l = await answer("how was my last train journey", deps());
  assert.match(l.text, /Your last train was 12786, KSR Bengaluru to Kacheguda, on Sunday 1 November\. It arrived 32 min late\./);
  const x = await answer("sing me a song", deps());
  assert.match(x.text, /^I didn't catch that/);
  assert.ok(x.chips.length);
  assert.ok((await answer("hi", deps())).chips.length);
});

test("typos, the weather where you arrive, how long, and the platform", async () => {
  const { fixTypos } = await import("../js/ask.js");
  assert.equal(fixTypos("whens my nxt trian"), "whens my next train");
  assert.equal(fixTypos("histroy of delyas"), "history of delays");
  const weatherDeps = { ...deps(), weather: async () => ({ temp: 24, label: "a few clouds", dark: true }) };
  const w = await answer("what's the wether like when I land?", weatherDeps);
  assert.match(w.text, /^When you arrive in Hyderabad: about 24°C, a few clouds\. It'll be dark\.$/);
  const far = await answer("weather when my train arrives", weatherDeps);
  assert.match(far.text, /forecast for that time opens about 3 days before/);
  const l = await answer("how long is my flight", deps());
  assert.match(l.text, /^Chandigarh to Hyderabad: 2h 30m gate to gate\.$/);
  const t = await answer("how far is my train journey", deps());
  assert.match(t.text, /^Kacheguda to Yesvantpur Jn: 8h 15m on the train, 610 km\.$/);
  const p = await answer("which platfrom?", deps());
  assert.match(p.text, /I don't have a platform for train 20703 yet/);
});

test("following: a name picks that person's trips; 'my' picks yours", async () => {
  const mums = { id: "m", kind: "flight", no: "AI101", name: "Air India", for: "Mum", startDate: "2026-12-07", from: { code: "DEL", name: "Delhi" }, to: { code: "JFK", name: "New York" }, dep: "2026-12-07T10:00:00Z", arr: "2026-12-07T20:00:00Z", depTz: "Asia/Kolkata" };
  const d = { ...deps(), journeys: [mums, ...journeys] };
  const a = await answer("when is mum's flight?", d);
  assert.match(a.text, /^Mum's next flight is AI 101 Air India, Delhi to New York/);
  const b = await answer("my next flight", d);
  assert.match(b.text, /^Your next flight is 6E 6254/);
});

test("when does Mum's train arrive: the arrival at her station, not the departure", async () => {
  const mums = { id: "m2", no: "20703", name: "Vande Bharat Express", for: "Mum", startDate: "2026-12-11", from: { code: "KCG", name: "Kacheguda" }, to: { code: "YPR", name: "Yesvantpur Jn" }, dep: "2026-12-11T00:15:00Z", arr: "2026-12-11T08:30:00Z" };
  const notYet = async (no, date) => ({
    number: no, name: "Vande Bharat Express", date, status: { phase: "not_started", delayMin: null },
    stops: [
      { code: "KCG", name: "Kacheguda", halts: true, sched: { dep: "2026-12-11T00:15:00Z" } },
      { code: "YPR", name: "Yesvantpur Jn", halts: true, sched: { arr: "2026-12-11T08:30:00Z" }, expected: {} },
    ],
  });
  const d = { ...deps(), journeys: [mums, ...journeys], train: notYet };
  const a = await answer("when does Mum's train arrive", d);
  assert.match(a.text, /Mum boards at Kacheguda at 5:45 AM/);
  assert.match(a.text, /The timetable has it reaching Yesvantpur Jn at 2:00 PM\.$/);
  assert.equal(a.chips[1], "When's Mum's next trip?");
  // the same question, other words
  for (const q of ["when will mum's train get in", "what time is mum's train due", "when does mum reach"]) {
    const x = await answer(q, d);
    assert.match(x.text, /Yesvantpur Jn at 2:00 PM/, q);
  }
  // no live data at all: the saved trip still answers with the arrival
  const off = { ...d, train: async () => { throw new Error("offline"); } };
  const o = await answer("when does Mum's train arrive", off);
  assert.match(o.text, /^No connection on this phone, so no live status\. By the timetable, Mum's train 20703 leaves Kacheguda at 5:45 AM and is due in Yesvantpur Jn at 2:00 PM, Friday 11 December\.$/);
});

test("a flight that's down but still taxiing: landed, and due at the gate; never already there", async () => {
  const at = (sched, est, actual) => ({ sched, est, actual });
  const landed = (inActual) => async (no, date) => {
    const f = await flight(no, date);
    f.status = { phase: "landed", delayDep: 0, delayArr: 9 };
    f.arrival = { ...f.arrival, belt: "6", actual: "2026-12-07T07:55:00Z", runway: "2026-12-07T07:55:00Z", sched: "2026-12-07T07:56:00Z", revised: "2026-12-07T08:05:00Z" };
    f.times = { on: at("2026-12-07T07:48:00Z", null, "2026-12-07T07:55:00Z"), in: at("2026-12-07T07:56:00Z", "2026-12-07T08:05:00Z", inActual) };
    return f;
  };
  const taxi = await answer("where's 6E 6254 now?", { ...deps(), flight: landed(null) });
  assert.match(taxi.text, /^6E 6254 has landed in Hyderabad and is due at the gate about 1:35 PM\. Bags on belt 6\./);
  const there = await answer("where's 6E 6254 now?", { ...deps(), flight: landed("2026-12-07T07:59:00Z") });
  assert.match(there.text, /^6E 6254 reached the gate in Hyderabad at 1:29 PM\. Bags on belt 6\./);
});

test("on a train now: when do I get there is its live time, and the next trip is the one after", async () => {
  const now = Date.parse("2026-12-28T09:30:00Z");
  const on = { id: "a", kind: "train", no: "12627", name: "Karnataka SF Express", from: { code: "SBC", name: "KSR Bengaluru" }, to: { code: "BPL", name: "Bhopal Jn" }, dep: "2026-12-27T13:50:00Z", arr: "2026-12-28T17:30:00Z", startDate: "2026-12-27" };
  const after = { ...on, id: "b", no: "12951", name: "Rajdhani", from: { code: "MMCT", name: "Mumbai Central" }, to: { code: "NDLS", name: "New Delhi" }, dep: "2026-12-29T11:30:00Z", arr: "2026-12-30T03:02:00Z", startDate: "2026-12-29" };
  const live = async (no, date) => ({
    number: no, name: "Karnataka SF Express", date,
    status: { phase: "running", delayMin: 46 }, position: { stationName: "Yeola", state: "passed", kmDone: 1085, kmTotal: 2395 },
    stops: [{ code: "BPL", name: "Bhopal Jn", halts: true, passed: false, sched: { arr: "2026-12-28T17:30:00Z" }, expected: { arr: "2026-12-28T17:55:00Z" } }],
  });
  const d = { journeys: [on, after], now, today: "2026-12-28", memory: {}, train: live, flight };
  assert.match((await answer("when do I reach Bhopal", d)).text, /running 46 min late.*should reach Bhopal Jn about 11:25 PM/);
  const next = await answer("when is my next trip", d);
  assert.match(next.text, /^Your train now is 12627 .*due out at 7:20 PM on Sunday 27 December\. Next is 12951 Rajdhani, Mumbai Central to New Delhi, on Tuesday 29 December at 5:00 PM: in 26 hours/);
});

test("ask: a flight in the air is answered, and a flight's day is the phone's own", async () => {
  const f = structuredClone(await flight("6E6254"));
  Object.assign(f.status, { phase: "air", delayDep: 20, delayArr: 12 });
  let asked = "none";
  const a = await answer("where's 6E 6254 now?", { ...deps(), flight: async (_, date) => ((asked = date), f) });
  assert.match(a.text, /is in the air to/);
  assert.ok(!asked || asked !== "none");
});
