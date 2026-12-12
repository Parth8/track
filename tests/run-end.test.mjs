// When a trip is over, and what the traveller tells Track: node --test tests/
// The run is real: 20703 on 11 Dec 2026, last reported 3 km before Yesvantpur at 1:43 PM, and
// never again. Before this, its arrival slid to "due now" for a day and the island stayed pinned.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// util.js makes a template element when it loads; the saved trips live in localStorage: stand-ins
globalThis.document = { createElement: () => ({}) };
const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };

const { runEnd, withTravellerReports, tellArrival, tellSeen, untellArrival, ASK_AFTER_MIN } = await import("../js/run-end.js");
const { projectRun, estText } = await import("../js/projection.js");
const { isPast, loadJourneys } = await import("../js/journeys.js");

const run = JSON.parse(readFileSync(new URL("./fixtures/run-20703-unreported-arrival.json", import.meta.url), "utf8"));
const IST = (s) => Date.parse(`${s}+05:30`);
const ist = (iso) => new Date(Date.parse(iso) + 5.5 * 3600e3).toISOString().slice(11, 16);
const trip = () => ({ id: "t1", no: "20703", name: "Vande Bharat", startDate: "2026-12-11", from: { code: "KCG", name: "Kacheguda" }, to: { code: "YPR", name: "Yesvantpur Jn" }, dep: "2026-12-11T00:15:00Z", arr: "2026-12-11T08:30:00Z", result: { depActual: "2026-12-11T00:15:00Z", depSched: "2026-12-11T00:15:00Z", complete: false } });
const reset = (...list) => store.set("journeys", JSON.stringify(list));

test("on time and still reporting: open, nothing to ask", () => {
  const e = runEnd({ ...run, status: { ...run.status, lastUpdated: "2026-12-11T08:10:00Z" } }, "YPR", IST("2026-12-11T13:50"));
  assert.equal(e.state, "open");
  assert.equal(ist(e.expected), "14:00");
  assert.equal(e.ask, false);
});

test("not reported half an hour after it was expected: ask, and keep its expected time", () => {
  assert.equal(runEnd(run, "YPR", IST("2026-12-11T14:20")).state, "open", "20 minutes: give the railway time");
  const e = runEnd(run, "YPR", IST(`2026-12-11T14:${30 + 1}`));
  assert.equal(ASK_AFTER_MIN, 30);
  assert.equal(e.state, "unreported");
  assert.equal(e.ask, true);
  assert.equal(e.over, false);
  assert.equal(e.lastSeen.kmLeft, 3);
  assert.equal(e.lastSeen.place, "Lottegollahalli");
});

test("four hours after it was expected, or the next day: over (the island lets go)", () => {
  assert.equal(runEnd(run, "YPR", IST("2026-12-11T17:59")).over, false);
  assert.equal(runEnd(run, "YPR", IST("2026-12-11T18:01")).over, true);
  const next = runEnd(run, "YPR", IST("2026-12-12T12:04"));
  assert.equal(next.over, true);
  assert.equal(ist(next.until), "18:00");
});

test("a silent run's times stand still: no 'due now' sliding on for a day", () => {
  const p = projectRun(run, IST("2026-12-12T12:04"));
  const ypr = p.stops.find((s) => s.code === "YPR");
  assert.equal(ist(ypr.expected.arr), "14:00", "not 12:04 the next day");
  assert.equal(ypr.est.arr.due, false);
  assert.equal(estText(ypr.est.arr), "not reported");
  assert.ok(ypr.est.arr.hi < 60, `an old report widens the range by at most half an hour (was ${ypr.est.arr.hi})`);
});

test("you say you got in at 2:05 PM on platform 3: every reader of the run sees it", () => {
  reset(trip());
  assert.ok(tellArrival(loadJourneys()[0], { code: "YPR", name: "Yesvantpur Jn", at: "2026-12-11T08:35:00Z", pf: 3 }));
  const j = withTravellerReports(run, "20703", "2026-12-11");
  const ypr = j.stops.find((s) => s.code === "YPR");
  assert.equal(ypr.actual.arr, "2026-12-11T08:35:00Z");
  assert.equal(ypr.delay.arr, 5);
  assert.equal(ypr.platform, "3");
  assert.equal(ypr.by, "you");
  assert.equal(j.status.phase, "arrived");
  const e = runEnd(j, "YPR", IST("2026-12-11T14:20"));
  assert.equal(e.state, "you");
  assert.equal(e.over, false);
  assert.equal(runEnd(j, "YPR", IST("2026-12-11T14:36")).over, true, "half an hour after you got in");
  // The trip's own record: past, 5 min late, marked as yours
  const saved = loadJourneys()[0];
  assert.equal(saved.result.arrDelay, 5);
  assert.equal(saved.result.arrByYou, true);
  assert.equal(isPast(saved, IST("2026-12-11T15:36")), true);
  // The railway's answer is untouched underneath
  assert.equal(run.stops.find((s) => s.code === "YPR").actual.arr, null);
});

test("taking it back leaves no trace", () => {
  reset(trip());
  tellArrival(loadJourneys()[0], { code: "YPR", at: "2026-12-11T08:35:00Z" });
  const told = withTravellerReports(run, "20703", "2026-12-11");
  untellArrival(loadJourneys()[0]);
  const back = withTravellerReports(told, "20703", "2026-12-11");
  assert.equal(back.stops.find((s) => s.code === "YPR").actual.arr, null);
  assert.equal(back.status.phase, "running");
  assert.equal(loadJourneys()[0].result.arrActual, null);
});

test("a railway report always wins over what you told", () => {
  reset(trip());
  tellArrival(loadJourneys()[0], { code: "YPR", at: "2026-12-11T08:35:00Z" });
  const railway = structuredClone(run);
  const ypr = railway.stops.find((s) => s.code === "YPR");
  ypr.actual.arr = "2026-12-11T08:41:00+05:30".replace("+05:30", "Z");
  const j = withTravellerReports(railway, "20703", "2026-12-11");
  assert.equal(j.stops.find((s) => s.code === "YPR").actual.arr, ypr.actual.arr);
  assert.equal(j.stops.find((s) => s.code === "YPR").by, undefined);
});

test("still on board: the station you passed becomes the newest report", () => {
  reset(trip());
  const quiet = structuredClone(run);
  quiet.stops.find((s) => s.code === "HUP").passed = false;
  quiet.stops.find((s) => s.code === "HUP").actual = { arr: null, dep: null };
  quiet.position = { ...quiet.position, kmDone: 450 };
  quiet.status = { ...quiet.status, lastUpdated: "2026-12-11T06:30:00Z", delayMin: 7 }; // last heard of past Dharmavaram
  tellSeen(loadJourneys()[0], { code: "HUP", name: "Hindupur", at: "2026-12-11T07:10:00Z" });
  const j = withTravellerReports(quiet, "20703", "2026-12-11");
  const hup = j.stops.find((s) => s.code === "HUP");
  assert.equal(hup.passed, true);
  assert.equal(hup.delay.dep, 21, "12:19 PM scheduled, passed at 12:40 PM");
  assert.equal(j.status.lastUpdated, "2026-12-11T07:10:00.000Z");
  assert.equal(j.position.kmDone, 517);
  // and times ahead are worked out from it
  const p = projectRun(j, Date.parse("2026-12-11T07:15:00Z"));
  assert.ok(p.stops.find((s) => s.code === "YPR").est.arr.likely >= 15);
});
