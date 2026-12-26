// Another day's flight or run, moved to the day asked for: same local clock time, nothing live
import { test } from "node:test";
import assert from "node:assert/strict";
globalThis.document = { createElement: () => ({}) };
const { planAhead, flightFromRecord } = await import("../js/plan-day.js");

const london = {
  number: "AI 162", date: "2026-12-16",
  status: { phase: "landed", delayDep: 20, reported: true, raw: "Arrived" },
  departure: { code: "LHR", tz: "Europe/London", sched: "2026-12-16T10:00:00.000Z", revised: "2026-12-16T10:20:00.000Z", actual: "2026-12-16T10:20:00.000Z", gate: "B42" },
  arrival: { code: "DEL", tz: "Asia/Kolkata", sched: "2026-12-16T19:30:00.000Z", actual: "2026-12-16T19:40:00.000Z", belt: "6" },
  times: { out: { sched: "2026-12-16T10:00:00.000Z", actual: "2026-12-16T10:20:00.000Z", est: null } },
  aircraft: { model: "Boeing 787-8", code: "B788", reg: "VT-ANA", hex: "800abc" },
};

test("moved across the UK clock change, it still leaves at 10:00 London time", () => {
  const x = planAhead(london, "2026-12-16", "2027-04-10", "flight");
  assert.equal(x.departure.sched, "2027-04-10T09:00:00.000Z", "10:00 BST is 09:00 UTC");
  assert.equal(x.date, "2027-04-10");
});

test("another day's plane, gate, belt and actual times never carry over", () => {
  const x = planAhead(london, "2026-12-16", "2026-12-20", "flight");
  assert.equal(x.aircraft.reg, null);
  assert.equal(x.aircraft.model, "Boeing 787-8", "the planned type stays");
  assert.equal(x.departure.gate, null);
  assert.equal(x.arrival.belt, null);
  assert.equal(x.departure.actual, null);
  assert.equal(x.times.out.actual, null);
  assert.equal(x.status.planned, true);
  assert.equal(x.status.reported, false);
});

test("a past day from the flight's record: its own times, and its plane only when the record names it", () => {
  const p = planAhead(london, "2026-12-16", "2026-12-10", "flight");
  const rec = { date: "2026-12-10", out: { sched: "2026-12-10T10:00:00.000Z", actual: "2026-12-10T10:45:00.000Z" }, in: { sched: "2026-12-10T19:30:00.000Z", actual: "2026-12-10T20:10:00.000Z" }, depDelay: 45, arrDelay: 40, type: "B788", reg: "VT-ANO" };
  const r = flightFromRecord(p, rec);
  assert.equal(r.departure.actual, "2026-12-10T10:45:00.000Z");
  assert.equal(r.status.phase, "landed");
  assert.equal(r.aircraft.reg, "VT-ANO");
  const full = flightFromRecord(p, { ...rec, off: { sched: null, actual: "2026-12-01T05:00:00Z" }, dep: { gate: "B24", terminal: "1" }, arr: { gate: "12" }, plan: { eteMin: 141 } });
  assert.deepEqual([full.departure.gate, full.departure.terminal, full.arrival.gate, full.times.off.actual, full.plan.eteMin], ["B24", "1", "12", "2026-12-01T05:00:00Z", 141]);
  const none = flightFromRecord(p, { ...rec, reg: null, type: null });
  assert.equal(none.aircraft.reg, null, "no registration recorded: none shown");
  assert.equal(flightFromRecord(p, { ...rec, cancelled: true }).status.phase, "cancelled");
});
