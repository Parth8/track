// Touching down and reaching the gate are two times. The timetable is for the gate, so only a gate
// time is ever compared with it, and every screen reads both from flightArrival.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { flightArrival, taxiIn, leftText } from "../js/util.js";
import { flightArrival as inWorker, shareWords } from "../worker/worker.js";

const T = (hm) => `2026-12-27T${hm}:00.000Z`;
const air = (o = {}) => ({
  status: { phase: "air", reported: true },
  arrival: { sched: T("05:00"), revised: T("04:50"), liveEta: T("04:36"), ...o.arrival },
  times: o.times === undefined ? { on: { sched: T("04:50"), est: T("04:40") }, in: { sched: T("05:00"), est: T("04:50") } } : o.times,
});

test("in the air: the gate time is the live touchdown plus the airline's own taxi in, and lateness is the gate's", () => {
  const a = flightArrival(air());
  assert.deepEqual([a.at, a.time, a.lands, a.delay], ["gate", T("04:46"), T("04:36"), -14]);
});

test("in the air with no taxi time given: it's a touchdown, never called early against the gate's timetable", () => {
  const a = flightArrival(air({ times: null }));
  assert.deepEqual([a.at, a.time, a.delay], ["runway", T("04:36"), null]);
  const late = flightArrival(air({ times: null, arrival: { liveEta: T("05:20") } }));
  assert.deepEqual([late.at, late.delay], ["runway", 20]);
});

test("in the air with no live position: the airline's gate estimate, and its touchdown", () => {
  const a = flightArrival(air({ arrival: { liveEta: null } }));
  assert.deepEqual([a.at, a.time, a.lands, a.delay], ["gate", T("04:50"), T("04:40"), -10]);
});

test("landed: the gate time once it's known, else the touchdown", () => {
  const f = air({ arrival: { liveEta: null, revised: T("04:52"), actual: T("04:41"), runway: T("04:41") }, times: { on: { actual: T("04:41") }, in: { actual: T("04:52") } } });
  f.status.phase = "landed";
  const a = flightArrival(f);
  assert.deepEqual([a.at, a.time, a.lands, a.delay], ["gate", T("04:52"), T("04:41"), -8]);
  f.times = null;
  f.arrival.revised = null;
  const b = flightArrival(f);
  assert.deepEqual([b.at, b.time, b.delay], ["runway", T("04:41"), null]);
});

test("a taxi in that can't be right isn't used", () => {
  assert.equal(taxiIn({ on: { est: T("04:40") }, in: { est: T("04:30") } }), null);
  assert.equal(taxiIn(null), null);
  assert.equal(taxiIn({ on: { sched: T("04:40") }, in: { sched: T("04:50") } }), 600000);
});

test("a countdown is worked out from the clock, not saved as words", () => {
  assert.equal(leftText({ left: new Date(Date.now() + 109 * 60000).toISOString() }), "1h 49m");
  assert.equal(leftText({ left: new Date(Date.now() - 5000).toISOString() }), "under a minute");
  assert.match(leftText({ left: new Date(Date.now() + 76.5 * 3600000).toISOString(), long: true }), /^3d 4h$/);
});

test("map: only colours the library can read go in, and a late error never takes a drawn map away", () => {
  const js = readFileSync(new URL("../js/map.js", import.meta.url), "utf8");
  assert.doesNotMatch(js, /["`]color-mix/);
  assert.doesNotMatch(js, /c = \{|: v\("--[a-z]+"\)/, "every colour from the stylesheet has a plain one to fall back on");
  assert.match(js, /if \(styled \|\| gone\) return;/);
});

test("the worker's copy of the rule (for share previews) gives exactly the app's answer", () => {
  const cases = [];
  for (const phase of ["pre", "air", "landed"])
    for (const liveEta of [null, T("04:36"), T("05:20")])
      for (const revised of [null, T("04:50"), T("05:30")])
        for (const actual of [null, T("04:41")])
          for (const times of [null, { on: { sched: T("04:50"), est: T("04:40") }, in: { sched: T("05:00"), est: T("04:50") } }, { on: { actual: T("04:41") }, in: { actual: T("04:52") } }]) cases.push({ status: { phase, delayArr: 7 }, arrival: { sched: T("05:00"), revised, actual, liveEta }, times });
  for (const c of cases) assert.deepEqual(inWorker(c), flightArrival(c));
  assert.equal(cases.length, 162);
});

test("a preview names the gate for a gate time and the landing for a touchdown", () => {
  const f = { ...air(), number: "6E 1", departure: { city: "A" } };
  Object.assign(f.arrival, { city: "Amritsar", tz: "UTC" });
  assert.equal(shareWords("f", f).line, "In the air. At the gate in Amritsar about 4:46 AM, 14 min early.");
  assert.equal(shareWords("f", { ...f, times: null }).line, "In the air, landing in Amritsar about 4:36 AM.");
});

test("landed and still taxiing: the gate time is an estimate, marked as one; at the gate it isn't", () => {
  const f = air({ arrival: { liveEta: null, revised: T("05:04"), runway: T("04:56"), actual: T("04:56") }, times: { on: { actual: T("04:56") }, in: { sched: T("05:00"), est: T("05:04"), actual: null } } });
  f.status.phase = "landed";
  const a = flightArrival(f);
  assert.deepEqual([a.time, a.lands, a.due, a.soft], [T("05:04"), T("04:56"), true, true]);
  f.times.in.actual = T("05:03");
  const b = flightArrival(f);
  assert.deepEqual([b.time, b.due, b.soft], [T("05:03"), false, false]);
});
