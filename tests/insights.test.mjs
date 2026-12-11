import { test } from "node:test";
import assert from "node:assert/strict";
import { flightInsights, trainInsights, travelInsights, lateText, quantile } from "../js/insights.js";

const day = (n) => new Date(Date.UTC(2026, 11, 10 - n)).toISOString().slice(0, 10); // newest first from 9 Dec

test("words for a delay", () => {
  assert.equal(lateText(3), "on time");
  assert.equal(lateText(-4), "on time");
  assert.equal(lateText(12), "12 min late");
  assert.equal(lateText(65), "1h 5m late");
  assert.equal(lateText(-9), "9 min early");
  assert.equal(quantile([1, 2, 3, 4], 0.5), 3);
});

test("flight: a range, a trend, last week, time made up, the plane", () => {
  // Newest first: the last three days ran late; the week before was on time
  const delays = [40, 35, 30, 2, 0, 5, -3, 4, 8, 1];
  const history = delays.map((d, i) => ({ date: day(i + 1), depDelay: d, arrDelay: d - 8, type: i === 4 ? "B738" : "A20N", cancelled: false }));
  const f = { date: "2026-12-10", history };
  const r = flightInsights(f);
  assert.equal(r.days, 10);
  assert.match(r.forecast, /^Most days it leaves between on time and \d+ min late\.$/);
  assert.ok(r.points.some((p) => /Running later lately: 35 min late over the last 3 days, against on time before/.test(p.text)), JSON.stringify(r.points));
  // 10 Dec 2026 is a Thursday; the Thursday before is 3 Dec
  assert.ok(r.points.some((p) => p.text === "Last Thursday it left on time."), JSON.stringify(r.points));
  assert.ok(r.points.some((p) => p.text.startsWith("Usually makes up about 8 min in the air")));
  assert.ok(r.points.some((p) => p.text === "Usually an A20N: 9 of 10 days."));
  assert.equal(r.basis, "From the last 10 days of this flight");
});

test("flight: cancellations count against it, and too few days say nothing", () => {
  const history = [0, 0, 0, 0, 0, 0].map((d, i) => ({ date: day(i + 1), depDelay: d, cancelled: i < 2 }));
  const r = flightInsights({ date: "2026-12-10", history });
  assert.ok(r.points.some((p) => p.text === "Cancelled 2 of the last 6 days."));
  assert.ok(r.score < 80);
  assert.equal(flightInsights({ history: history.slice(0, 3) }), null);
});

test("train: a growing delay, the worst so far, and a rough guess for your stop", () => {
  const stops = [0, 50, 100, 150, 200, 250, 400].map((km, i) => ({
    code: `S${i}`,
    name: `Station ${i}`,
    km,
    halts: true,
    passed: i < 5,
    delay: { arr: i < 5 ? i * 5 : null, dep: i < 5 ? i * 5 : null },
  }));
  const r = trainInsights(stops, "S6");
  assert.equal(r.trend, "growing");
  assert.equal(r.now, 20);
  assert.match(r.points[0].text, /The delay is growing: about 10 min more every 100 km over the last 5 stations/);
  assert.ok(r.points.some((p) => /would reach Station 6 about 40 min late/.test(p.text)), JSON.stringify(r.points));
  assert.equal(r.nowIndex, 4);
  // Too far ahead to guess
  const far = stops.map((s, i) => (i === 6 ? { ...s, km: 900 } : s));
  assert.ok(!trainInsights(far, "S6").points.some((p) => /would reach/.test(p.text)));
  // Making up time
  const back = stops.map((s, i) => ({ ...s, delay: { arr: i < 5 ? 40 - i * 6 : null, dep: i < 5 ? 40 - i * 6 : null } }));
  assert.equal(trainInsights(back, "S6").trend, "shrinking");
  // Not enough reports yet
  assert.equal(trainInsights(stops.map((s, i) => ({ ...s, passed: i < 2 }))), null);
});

test("travel: by month, on time, the route you take most", () => {
  const now = new Date("2026-12-07T10:00:00Z");
  const trip = (start, kind, from, to, arrDelay, km) => ({ kind, startDate: start, dep: `${start}T05:00:00Z`, arr: `${start}T10:00:00Z`, from: { name: from }, to: { name: to }, km, result: arrDelay == null ? undefined : { arrDelay, km } });
  const trips = [
    trip("2026-10-02", "train", "Kacheguda", "KSR Bengaluru", 5, 610),
    trip("2026-10-20", "train", "Kacheguda", "KSR Bengaluru", 40, 610),
    trip("2026-11-05", "flight", "Hyderabad", "Delhi", 10, 1250),
    trip("2026-12-20", "train", "Kacheguda", "Yesvantpur Jn", null, 610), // upcoming
  ];
  const r = travelInsights(trips, now);
  assert.equal(r.months.length, 12);
  assert.equal(r.months.at(-1).key, "2026-12");
  assert.deepEqual([r.months.at(-3).train, r.months.at(-2).flight, r.months.at(-1).train], [2, 1, 1]);
  assert.equal(r.onTimePct, 67);
  assert.equal(r.kmTrain, 1220);
  assert.equal(r.kmAir, 1250);
  assert.ok(r.points.some((p) => p.text === "Your most travelled route: Kacheguda to KSR Bengaluru, 2 times, usually 23 min late."), JSON.stringify(r.points));
  assert.ok(r.points.some((p) => p.text === "Latest arrival: Kacheguda to KSR Bengaluru, 40 min late."));
});

test("today's run: the live position's report is the newest point, so a recovered train isn't 'falling behind'", async () => {
  const { readFileSync } = await import("node:fs");
  // 20703 on 11 Dec: 19 min late at Kurnool City, then back to 2 min late by Ramaraju Palli (km 367)
  const run = JSON.parse(readFileSync(new URL("./fixtures/run-20703-recovered.json", import.meta.url)));
  const live = { km: run.position.kmDone, delay: run.status.delayMin, place: run.position.stationName };
  const r = trainInsights(run.stops, "YPR", live);
  assert.equal(r.now, 2);
  assert.notEqual(r.trend, "growing");
  assert.ok(!r.points.some((p) => /would reach .* 50 min late|delay is growing/.test(p.text)), JSON.stringify(r.points));
  assert.ok(r.points.some((p) => /Worst so far: 19 min late at Kurnool City\. Now on time/.test(p.text)), JSON.stringify(r.points));
  assert.match(r.basis, /its latest live report/);
  // Without the live report, the stations alone would have said it was growing: that was the bug
  assert.equal(trainInsights(run.stops, "YPR").trend, "growing");
});
