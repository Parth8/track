// The airports' own boards: each one's rows as really published (captured 27 December 2026), and
// when they're enough, by themselves, to bring a flight up to date without a paid lookup.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { boardRows, boardRow, settleFromBoards } from "../worker/worker.js";

const real = JSON.parse(readFileSync(new URL("./fixtures/airport-boards.json", import.meta.url), "utf8"));

test("Delhi: its one time per flight, gate or belt, and what's cancelled", () => {
  const arr = boardRows("DEL", "arrivals", JSON.stringify(real.del.arrivals));
  const r = boardRow(arr, "6E707", "2026-12-27T03:15:00Z", "Asia/Kolkata");
  assert.equal(r.at, "2026-12-27T03:00:00.000Z");
  assert.equal(r.belt, "06");
  assert.equal(r.done, false);
  const off = boardRows("DEL", "departures", JSON.stringify(real.del.departures)).find((x) => x.state === "cancelled");
  assert.equal(off.gate, null, "two underscores aren't a gate");
  assert.equal(off.at, null, "a cancelled flight has no time");
});

test("Hong Kong: a time after midnight carries its own date, and a codeshare finds its flight", () => {
  const rows = boardRows("HKG", "arrivals", JSON.stringify(real.hkg));
  const late = boardRow(rows, "BX 9835", "2026-12-26T15:40:00Z", "Asia/Hong_Kong");
  assert.equal(late.at, "2026-12-26T16:47:00.000Z");
  assert.equal(late.state, "arrived");
  const shared = boardRow(rows, "CX5601", "2026-12-27T07:50:00Z", "Asia/Hong_Kong");
  assert.equal(shared.flightNumber, "UO 601");
  assert.equal(shared.at, "2026-12-27T07:41:00.000Z");
  assert.equal(shared.done, false, "an estimate hasn't happened");
});

test("Taoyuan: arrivals and departures from its one file", () => {
  const arr = boardRows("TPE", "arrivals", real.tpe);
  assert.equal(arr.length, 2);
  const landed = boardRow(arr, "Z2 128", "2026-12-25T16:00:00Z", "Asia/Taipei");
  assert.deepEqual([landed.at, landed.state, landed.belt, landed.other], ["2026-12-25T16:32:08.000Z", "arrived", "04", "MNL"]);
  const dep = boardRows("TPE", "departures", real.tpe);
  assert.equal(boardRow(dep, "JX 12", "2026-12-25T16:05:00Z", "Asia/Taipei").state, "departed");
  assert.equal(boardRow(dep, "DL 68", "2026-12-26T02:55:00Z", "Asia/Taipei").state, "cancelled");
});

test("Norway: Avinor's feed, in UTC, by the local day", () => {
  const a = boardRow(boardRows("OSL", "arrivals", real.avinor), "SK 4698", "2026-12-26T20:35:00Z", "Europe/Oslo");
  assert.deepEqual([a.at, a.done, a.belt], ["2026-12-26T20:58:00.000Z", true, "2"]);
  const d = boardRow(boardRows("OSL", "departures", real.avinor), "SK4631", "2026-12-27T04:30:00Z", "Europe/Oslo");
  assert.deepEqual([d.at, d.done, d.gate, d.other], ["2026-12-27T04:50:00.000Z", false, "D6", "GVA"]);
});

const now = Date.parse("2026-12-27T03:00:00Z");
const at = (min) => new Date(now + min * 60000).toISOString();
const kept = (over = {}) => ({
  status: { phase: "pre", checkedAt: at(-60), delayDep: 0, delayArr: 0, ...over.status },
  departure: { code: "HYD", sched: at(60), revised: at(60), ...over.departure },
  arrival: { code: "DEL", sched: at(200), revised: at(195), ...over.arrival },
});
const row = (min, o = {}) => ({ at: min == null ? null : at(min), done: false, state: null, ...o });

test("settled for free: nothing moved, both ends moved, left, landed, cancelled", () => {
  const same = settleFromBoards(kept(), { dep: row(62) }, now);
  assert.equal(same.departure.revised, at(60), "two minutes isn't news, and the finer time stays");
  assert.equal(same.status.checkedAt, at(0));

  const late = settleFromBoards(kept(), { dep: row(100), arr: row(238) }, now);
  assert.deepEqual([late.departure.revised, late.status.delayDep, late.arrival.revised, late.status.delayArr], [at(100), 40, at(238), 38]);

  const left = settleFromBoards(kept({ departure: { sched: at(-10), revised: at(-10) } }), { dep: row(-6, { done: true, state: "departed" }) }, now);
  assert.deepEqual([left.status.phase, left.departure.actual, left.arrival.revised], ["air", at(-6), at(195)]);

  const down = settleFromBoards(kept({ status: { phase: "air" }, arrival: { sched: at(-5), revised: at(-9) } }), { arr: row(-7, { done: true, state: "arrived" }) }, now);
  assert.deepEqual([down.status.phase, down.arrival.actual, down.status.delayArr], ["landed", at(-7), -2]);

  assert.equal(settleFromBoards(kept(), { dep: row(null, { state: "cancelled" }) }, now).status.phase, "cancelled");
});

test("not settled: no board, a delay with no word on the arrival, a stale board, or too long without a full check", () => {
  assert.equal(settleFromBoards(kept(), {}, now), null);
  assert.equal(settleFromBoards(kept(), { dep: row(100) }, now), null);
  assert.equal(settleFromBoards(kept(), { dep: row(100), arr: row(-5) }, now), null, "an arrival that has gone by isn't this flight's");
  assert.equal(settleFromBoards(kept({ departure: { sched: at(-30), revised: at(-30) } }), { dep: row(-30) }, now), null);
  assert.equal(settleFromBoards(kept({ status: { checkedAt: at(-7 * 60) } }), { dep: row(60) }, now), null);
});

test("an airport's time clears an older, finer estimate, so no screen can show both", () => {
  const old = { ...kept(), times: { out: { sched: at(60), est: at(60), actual: null }, off: { sched: at(70), est: at(72), actual: null }, on: { sched: at(190), est: at(188), actual: null }, in: { sched: at(200), est: at(195), actual: null } } };
  const f = settleFromBoards(old, { dep: row(100), arr: row(238) }, now);
  assert.deepEqual([f.times.out.est, f.times.off.est, f.times.on.est, f.times.in.est], [null, null, null, null]);
  assert.equal(old.times.out.est, at(60), "the copy it came from is untouched");
});
