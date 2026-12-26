import { test } from "node:test";
import assert from "node:assert/strict";
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
const { historyRow } = await import("../js/journeys.js");

const trip = { startDate: "2026-12-20", from: { code: "BLR" }, to: { code: "DEL" } };
const f = (history, from = "BLR", to = "DEL") => ({ departure: { code: from }, arrival: { code: to }, history });

test("a flight's record: only the leg between the trip's own airports", () => {
  const day = "2026-12-20";
  const legs = [{ date: day, from: "DEL", to: "SXR", n: 2 }, { date: day, from: "BLR", to: "DEL", n: 1 }];
  assert.equal(historyRow(f(legs, "DEL", "SXR"), trip).n, 1);
  assert.equal(historyRow(f([legs[0]]), trip), null, "another leg's times are never used");
  assert.equal(historyRow(f([{ date: day, n: 3 }]), trip).n, 3, "no airports on the row: fine when it's the only one");
  assert.equal(historyRow(f([{ date: day }, { date: day }]), trip), null, "two that can't be told apart");
  assert.equal(historyRow(f([{ date: day, cancelled: true, from: "BLR", to: "DEL" }]), trip), null);
});

test("a backup's flight records: right shapes only, and what's already known stays", async () => {
  const { importRecords, runRecord, keepRunRecord, clearRecords } = await import("../js/trip-record.js");
  keepRunRecord("flight", "AI101", "2026-12-20", { plane: { reg: "VT-AAA" } });
  importRecords({ "flight|AI101|2026-12-20": { plane: { reg: "OLD" }, dep: { gate: "22" }, track: "bad" }, "<b>|x": { a: 1 }, "flight|EK1|2026-12-01": { arr: { belt: "7" } } });
  const r = runRecord("flight", "AI101", "2026-12-20");
  assert.deepEqual([r.plane.reg, r.dep.gate, r.track], ["VT-AAA", "22", undefined]);
  assert.equal(runRecord("flight", "EK1", "2026-12-01").arr.belt, "7");
  importRecords({ "flight|EK2|2026-12-01": { track: [null, [1, 2, "x"], [3, 4]], plane: { model: 5, reg: "A6-X" }, evil: { a: 1 } } });
  assert.deepEqual(runRecord("flight", "EK2", "2026-12-01"), { plane: { reg: "A6-X" }, track: [[1, 2, null, null, null], [3, 4, null, null, null]] });
  const undo = clearRecords();
  assert.equal(runRecord("flight", "AI101", "2026-12-20"), null);
  undo();
  assert.equal(runRecord("flight", "AI101", "2026-12-20").plane.reg, "VT-AAA");
  importRecords(null);
});
