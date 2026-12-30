import { test } from "node:test";
import assert from "node:assert/strict";

// Just enough of a browser for journeys.js: storage, and the template util.js makes at load
const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
globalThis.document = { createElement: () => ({}) };
const { addJourney, journeyById, noteChanges, flightSnapshot, runSnapshot, recordFlight, recordRun, stationsBetween } = await import("../js/journeys.js");
const { readFileSync } = await import("node:fs");

const base = { kind: "flight", no: "6E6254", name: "IndiGo", startDate: "2026-12-14", from: { code: "IXC", name: "Chandigarh" }, to: { code: "HYD", name: "Hyderabad" }, dep: "2026-12-14T17:00:00Z", arr: "2026-12-14T19:30:00Z" };
const flight = (o = {}) => ({
  number: "6E 6254", date: "2026-12-14",
  status: { phase: o.phase || "pre" },
  departure: { sched: "2026-12-14T17:00:00Z", revised: o.dep || "2026-12-14T17:00:00Z", gate: o.gate ?? null, terminal: "1" },
  arrival: { sched: "2026-12-14T19:30:00Z", revised: o.arr || "2026-12-14T19:30:00Z", belt: o.belt ?? null },
  aircraft: { model: o.plane || "Airbus A320neo" },
});

test("what changed: the first look is the baseline; real changes are logged, drift isn't", () => {
  store.clear();
  const j = addJourney({ ...base });
  recordFlight(flight());
  assert.deepEqual(journeyById(j.id).changes, undefined, "nothing to compare with yet");
  // A 4-minute drift in the estimate is not a change
  recordFlight(flight({ dep: "2026-12-14T17:04:00Z" }));
  assert.equal(journeyById(j.id).changes, undefined);
  // The gate is announced (first sighting: baseline), then moves; the time slips 25 min; the plane swaps
  recordFlight(flight({ gate: "14" }));
  recordFlight(flight({ gate: "22", dep: "2026-12-14T17:25:00Z", plane: "Airbus A321neo" }));
  const ch = journeyById(j.id).changes.map((c) => [c.key, c.from, c.to]);
  assert.deepEqual(ch, [
    ["dep", "2026-12-14T17:00:00Z", "2026-12-14T17:25:00Z"],
    ["gate", "14", "22"],
    ["plane", "Airbus A320neo", "Airbus A321neo"],
  ]);
  // Same data again: nothing new, nothing written
  const before = store.get("journeys");
  recordFlight(flight({ gate: "22", dep: "2026-12-14T17:25:00Z", plane: "Airbus A321neo" }));
  assert.equal(store.get("journeys"), before);
});

test("what changed: a train's platform and times at your stations", () => {
  store.clear();
  const j = addJourney({ no: "20703", name: "Vande Bharat", startDate: "2026-12-11", from: { code: "KCG", name: "Kacheguda" }, to: { code: "YPR", name: "Yesvantpur" }, dep: "2026-12-11T00:15:00Z", arr: "2026-12-11T08:30:00Z" });
  const run = (pf, dep) => ({ status: { phase: "running" }, stops: [{ code: "KCG", halts: true, platform: pf, sched: { dep: "2026-12-11T00:15:00Z" }, expected: { dep } }, { code: "YPR", halts: true, platform: "5", sched: { arr: "2026-12-11T08:30:00Z" } }] });
  noteChanges(journeyById(j.id), runSnapshot(journeyById(j.id), run("3", "2026-12-11T00:15:00Z")));
  const found = noteChanges(journeyById(j.id), runSnapshot(journeyById(j.id), run("1", "2026-12-11T00:40:00Z")));
  assert.deepEqual(found.map((c) => [c.key, c.from, c.to]), [["dep", "2026-12-11T00:15:00Z", "2026-12-11T00:40:00Z"], ["platform", "3", "1"]]);
  assert.equal(flightSnapshot(flight({ phase: "cancelled" })).cancelled, true);
});

test("connections: same place, the time between them by the timetables, never a verdict", async () => {
  const { connection } = await import("../js/journeys.js");
  const train = { no: "12723", from: { code: "NDLS", name: "New Delhi" }, to: { code: "HYB", name: "Hyderabad Deccan" }, dep: "2026-12-14T00:00:00Z", arr: "2026-12-14T08:00:00Z" };
  const flight = (dep) => ({ kind: "flight", no: "6E6254", from: { code: "HYD", name: "Hyderabad" }, to: { code: "BLR", name: "Bengaluru" }, dep, arr: "2026-12-14T23:00:00Z" });
  assert.deepEqual(connection(train, flight("2026-12-14T12:00:00Z")), { minutes: 240, place: "Hyderabad Deccan", kinds: "train>flight" });
  assert.equal(connection(train, flight("2026-12-14T10:40:00Z")).minutes, 160);
  assert.equal("verdict" in connection(train, flight("2026-12-14T09:30:00Z")), false);
  // Somewhere else, or the next day: not a connection
  assert.equal(connection(train, { ...flight("2026-12-14T12:00:00Z"), from: { code: "BOM", name: "Mumbai" } }), null);
  assert.equal(connection(train, flight("2026-12-15T12:00:00Z")), null);
});

test("your data: export, import (merged, validated), and delete", async () => {
  const { addJourney, updateJourney, exportJourneys, importJourneys, clearJourneys, loadJourneys } = await import("../js/journeys.js");
  store.clear();
  addJourney({ ...base });
  const file = exportJourneys();
  clearJourneys();
  assert.equal(loadJourneys().length, 0);
  const r = importJourneys(file);
  assert.deepEqual(r, { added: 1, had: 0, skipped: 0, full: false, ids: r.ids });
  // Importing the same file again doesn't double, and never undoes a newer edit on this phone
  updateJourney(loadJourneys()[0].id, { notes: "newer", seat: null });
  importJourneys(JSON.stringify({ journeys: JSON.parse(file).journeys.map((j) => ({ ...j, notes: "older", seat: "14C" })) }));
  assert.deepEqual([loadJourneys()[0].notes, loadJourneys()[0].seat], ["newer", "14C"], "gaps filled, edits kept");
  assert.equal(loadJourneys().length, 1);
  // Junk is skipped; a non-export is refused
  const junk = JSON.stringify({ journeys: [{ no: "<img onerror=x>", from: {}, to: {} }, { ...base, no: "AI101", evil: "<script>" }] });
  const again = importJourneys(junk);
  assert.deepEqual([again.added, again.skipped, again.full], [1, 1, false]);
  assert.equal(loadJourneys().find((j) => j.no === "AI101").evil, undefined, "unknown fields are dropped");
  assert.throws(() => importJourneys("not json"), /isn't a Track export/);
});

test("a past train trip keeps every halt between your stations, as it ran", () => {
  store.clear();
  const run = JSON.parse(readFileSync(new URL("./fixtures/run-12786.json", import.meta.url)));
  const st = stationsBetween(run.stops, "SBC", "KCG");
  assert.equal(st[0].c, "SBC");
  assert.equal(st.at(-1).c, "KCG");
  // Only halts, from your station to the one you get off at
  assert.deepEqual(st.map((x) => x.c), ["SBC", "BNC", "YNK", "DBU", "GBD", "HUP", "PKD", "DMM", "ATP", "GY", "DHNE", "KRNT", "GWD", "MBNR", "JCL", "KCG"]);
  // You board at the first: no arrival there; you get off at the last: no departure
  assert.equal(st[0].sa, null);
  assert.equal(st.at(-1).sd, null);
  assert.ok(st.every((x) => typeof x.n === "string" && x.n.length));
  assert.equal(stationsBetween(run.stops, "KCG", "SBC"), null, "the wrong way round isn't a trip");
  // Recording the run keeps them with the trip, small enough for the phone
  const sbc = run.stops.find((x) => x.code === "SBC");
  const kcg = run.stops.find((x) => x.code === "KCG");
  const j = addJourney({ no: "12786", name: "Kacheguda Express", startDate: run.date, from: { code: "SBC", name: "KSR Bengaluru" }, to: { code: "KCG", name: "Kacheguda" }, dep: sbc.sched.dep, arr: kcg.sched.arr });
  recordRun("12786", run.date, run);
  const kept = journeyById(j.id).result;
  assert.equal(kept.stations.length, 16);
  assert.ok(JSON.stringify(kept.stations).length < 4000);
});

test("the same train for two people is two trips; the same one saved again is one", async () => {
  store.clear();
  const { loadJourneys } = await import("../js/journeys.js");
  const train = { no: "20703", name: "Vande Bharat", startDate: "2026-12-14", from: { code: "KCG", name: "Kacheguda" }, to: { code: "YPR", name: "Yesvantpur" }, dep: "2026-12-14T00:15:00Z", arr: "2026-12-14T08:30:00Z" };
  addJourney({ ...train });
  addJourney({ ...train, for: "Mum" });
  addJourney({ ...train, for: "Dad" });
  assert.deepEqual(loadJourneys().map((j) => j.for || null), [null, "Mum", "Dad"], "yours, Mum's and Dad's, side by side");
  addJourney({ ...train, for: "mum", seat: "41" });
  assert.equal(loadJourneys().length, 3, "Mum's again (any case) updates hers");
  assert.equal(loadJourneys().find((j) => j.for?.toLowerCase() === "mum").seat, "41");
  // samePlane: one type spelt two ways isn't a swap
  const { samePlane } = await import("../js/journeys.js");
  assert.equal(samePlane("Airbus A320neo", "Airbus A320 NEO"), true);
  assert.equal(samePlane("Airbus A320neo", "Airbus A321neo"), false);
});

test("an overnight trip saved with its arrival on the wrong day arrives the next morning", async () => {
  store.clear();
  const { loadJourneys, arrivesAfter } = await import("../js/journeys.js");
  // 23:40 IST to 05:10 IST, saved with both on the same day
  const night = { no: "12786", name: "Kacheguda Express", startDate: "2026-12-14", from: { code: "SBC", name: "Bengaluru" }, to: { code: "KCG", name: "Kacheguda" }, dep: "2026-12-14T18:10:00Z", arr: "2026-12-13T23:40:00Z" };
  const saved = addJourney({ ...night });
  assert.equal(saved.arr, "2026-12-14T23:40:00.000Z", "rolled to the next day");
  assert.equal(arrivesAfter({ ...night, schedMin: 330 }).arr, "2026-12-14T23:40:00.000Z", "the journey time wins when known");
  // already stored wrong by an older version: read back right
  store.set("journeys", JSON.stringify([{ ...night, id: "old1" }]));
  assert.ok(Date.parse(loadJourneys()[0].arr) > Date.parse(night.dep));
  // a normal trip is left alone, the same object
  const fine = { ...night, arr: "2026-12-14T23:40:00Z" };
  assert.equal(arrivesAfter(fine), fine);
});

test("a planned day (another day's timetable) never logs a change; the real day starts the log", async () => {
  store.clear();
  const { loadJourneys, recordFlight } = await import("../js/journeys.js");
  const trip = { id: "f1", kind: "flight", no: "6E1234", startDate: "2026-12-20", from: { code: "DEL", name: "Delhi" }, to: { code: "BOM", name: "Mumbai" }, dep: "2026-12-20T03:00:00Z", arr: "2026-12-20T05:10:00Z", depTz: "Asia/Kolkata", arrTz: "Asia/Kolkata" };
  store.set("journeys", JSON.stringify([trip]));
  const planned = { number: "6E 1234", date: "2026-12-20", departure: { code: "DEL", sched: trip.dep, revised: trip.dep, gate: null, terminal: "2" }, arrival: { code: "BOM", sched: trip.arr, revised: trip.arr, belt: null }, aircraft: { model: "Airbus A321neo" }, status: { phase: "pre", planned: true } };
  recordFlight(planned);
  recordFlight({ ...planned, departure: { ...planned.departure, terminal: "1", gate: "42" }, aircraft: { model: "Airbus A320neo" }, status: { phase: "pre" } });
  assert.deepEqual(loadJourneys()[0].changes || [], [], "no plane or terminal swap that never happened");
});

test("a backup and this phone's copy of one flight: real times and the whole run win, whichever has them", async () => {
  const { addJourney, importJourneys, clearJourneys, loadJourneys } = await import("../js/journeys.js");
  const timed = { kind: "flight", no: "SQ26", name: "Singapore Airlines", startDate: "2026-12-10", from: { code: "FRA", name: "Frankfurt" }, to: { code: "JFK", name: "New York" }, dep: "2026-12-10T07:20:00Z", arr: "2026-12-10T16:00:00Z", depTz: "Europe/Berlin", arrTz: "America/New_York" };
  const pass = { ...timed, dep: "2026-12-10T12:00:00Z", arr: "2026-12-10T12:00:00Z", depTz: "UTC", arrTz: "UTC", noTimes: true };
  for (const [here, file] of [[timed, pass], [pass, timed]]) {
    clearJourneys();
    addJourney({ ...here });
    importJourneys(JSON.stringify({ journeys: [file] }));
    const [j, ...more] = loadJourneys();
    assert.equal(more.length, 0);
    assert.deepEqual([j.dep, j.arr, j.depTz, j.arrTz, !!j.noTimes], [timed.dep, timed.arr, timed.depTz, timed.arrTz, false]);
  }
  clearJourneys();
  addJourney({ ...timed, result: { depActual: "2026-12-10T07:30:00Z", arrActual: null, complete: false } });
  importJourneys(JSON.stringify({ journeys: [{ ...timed, result: { depActual: "2026-12-10T07:30:00Z", arrActual: "2026-12-10T15:50:00Z", complete: true } }] }));
  assert.equal(loadJourneys()[0].result.arrActual, "2026-12-10T15:50:00Z");
  clearJourneys();
});

test("a damaged trip loses only its damaged parts", async () => {
  const { tidyTrip } = await import("../js/journeys.js");
  const good = { id: "j12345", no: "12786", seat: "14C", classes: ["3A"], changes: [{ at: "x" }], result: { stations: [{ c: "SBC" }], complete: true } };
  assert.equal(tidyTrip(good), good, "a sound trip is left as it is");
  assert.deepEqual(tidyTrip({ ...good, for: {}, pnr: 5, aircraft: 5, changes: 5, result: { stations: "x", steps: [null], complete: true }, classes: [1, "SL"] }), {
    id: "j12345", no: "12786", seat: "14C", classes: ["SL"], result: { stations: undefined, steps: [], complete: true },
  });
});
