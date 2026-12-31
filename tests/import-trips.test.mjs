// Trips from other apps' files. The headings are those apps' own; every trip in them is made up.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const store = new Map();
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => void store.set(k, String(v)), removeItem: (k) => void store.delete(k) };
globalThis.fetch = async (u) => new Response(readFileSync(new URL(u)));
const { dayOrder, keepTrips, readDay, readTable, readTime, readTrips } = await import("../js/import-trips.js");
const { loadJourneys } = await import("../js/journeys.js");
const { keepRunRecord, runRecord, resetRecords } = await import("../js/trip-record.js");
beforeEach(() => (store.clear(), resetRecords()));

const FLIGHTY = `Date,Airline,Flight,From,To,Dep Terminal,Dep Gate,Arr Terminal,Arr Gate,Canceled,Diverted To,Gate Departure (Scheduled),Gate Departure (Actual),Take off (Scheduled),Take off (Actual),Landing (Scheduled),Landing (Actual),Gate Arrival (Scheduled),Gate Arrival (Actual),Aircraft Type Name,Tail Number,PNR,Seat,Seat Type,Cabin Class,Flight Reason,Notes,Flight Flighty ID,Airline Flighty ID,Departure Airport Flighty ID,Arrival Airport Flighty ID,Diverted To Airport Flighty ID,Aircraft Type Flighty ID
2026-03-04,IGO,902,DEL,BLR,1,42B,1,,false,,2026-03-04T18:15,2026-03-04T18:27,,,,,2026-03-04T20:55,2026-03-04T20:50,Airbus A321neo,,Q7XK2P,14A,WINDOW,ECONOMY,PERSONAL,,1a,2b,3c,4d,,5e
2026-05-10,AIC,111,DEL,LHR,3,14,2,,false,,2026-05-10T13:30,,,,,,2026-05-10T18:25,,Boeing 787-8,,,22K,WINDOW,ECONOMY,,,1a,2b,3c,4d,,5e
2026-05-20,BAW,257,LHR,DEL,5,,3,,true,,2026-05-20T18:40,,,,,,2026-05-21T08:05,,Boeing 787-9,G-ZBKA,,,,,,,1a,2b,3c,4d,,5e`;

test("import: Flighty's file, in each airport's own time", async () => {
  const r = await readTrips(FLIGHTY);
  assert.deepEqual([r.flights, r.trains, r.left, r.doubt], [3, 0, [], false]);
  const [a, b, c] = r.trips.map((t) => t.j);
  assert.deepEqual([a.no, a.from.code, a.to.code, a.dep, a.seat, a.bookingCode, a.name], ["6E902", "DEL", "BLR", "2026-03-04T12:45:00.000Z", "14A", "Q7XK2P", "IndiGo"]);
  assert.deepEqual([a.result.depDelay, a.result.arrDelay], [12, -5]);
  assert.deepEqual([b.no, b.dep, b.arr, b.arrTz, b.schedMin, b.result], ["AI111", "2026-05-10T08:00:00.000Z", "2026-05-10T17:25:00.000Z", "Europe/London", 565, undefined]);
  assert.deepEqual([c.lastSeen.cancelled, r.trips[2].plane.reg], [true, "G-ZBKA"]);
  assert.deepEqual(keepTrips(r.trips), { added: 3, filled: 0, full: false });
  assert.equal(runRecord("flight", "BA257", "2026-05-20").plane.reg, "G-ZBKA");
  const again = await readTrips(FLIGHTY);
  assert.ok(again.trips.every((t) => t.saved));
  assert.deepEqual(keepTrips(again.trips), { added: 0, filled: 3, full: false });
  assert.equal(loadJourneys().length, 3, "twice is still once");
});

test("import: myFlightradar24's, with places in words and times on their own", async () => {
  const r = await readTrips(`Date,Flight number,From,To,Dep time,Arr time,Duration,Airline,Aircraft,Registration,Seat number,Seat type,Flight class,Flight reason,Note
2019-08-02,QF1,"Sydney / Kingsford Smith (SYD/YSSY)","Singapore / Changi (SIN/WSSS)",15:30:00,21:45:00,08:15:00,"Qantas (QF/QFA)","Airbus A380-842 (A388)",VH-OQA,54A,1,1,1,"window, at last"
2019-08-04,TR6,"Singapore / Changi (SIN/WSSS)","Perth / Perth (PER/YPPH)",23:55:00,05:10:00,05:15:00,"Scoot (TR/TGW)","Boeing 787-9 (B789)",9V-OJA,,0,1,1,`);
  assert.equal(r.flights, 2, JSON.stringify(r.left));
  const [a, b] = r.trips.map((t) => t.j);
  assert.deepEqual([a.no, a.schedMin, a.seat, a.notes], ["QF1", 495, "54A", "window, at last"]);
  assert.equal(b.schedMin, 315, "lands the next morning");
});

test("import: a spreadsheet's semicolons, days first, words for places; and what it can't read is said", async () => {
  const r = await readTrips(`My flights 2018;;;;
Travel day;Flight no.;Origin city;Destination;Remarks
13/02/2018;AI 803;Bengaluru;DEL;with Ma
04/03/2018;9W 339;BOM;DEL;
05/03/2018;AI 11;Atlantis;DEL;
;AI 12;DEL;BOM;`);
  assert.deepEqual([r.order, r.doubt, r.flights], ["dmy", false, 2]);
  assert.deepEqual(r.trips.map((t) => [t.j.no, t.j.startDate, t.j.from.code, t.j.noTimes]), [["AI803", "2018-02-13", "BLR", true], ["9W339", "2018-03-04", "BOM", true]]);
  assert.deepEqual(r.left.map((l) => l.why), ["no place called Atlantis", "no day it could read"]);
});

test("import: no headings at all, trains beside flights, and one column for the route", async () => {
  const r = await readTrips("12785\t2026-01-05 19:05\tKCG\tSBC\t2026-01-06 06:45\n12627\t2026-02-05 19:20\tSBC\tNDLS\t2026-02-07 09:00");
  assert.deepEqual(r.trips.map((t) => [t.j.no, t.j.from.code, t.j.to.code, t.j.dep, t.j.kind]), [["12785", "KCG", "SBC", "2026-01-05T13:35:00.000Z", undefined], ["12627", "SBC", "NDLS", "2026-02-05T13:50:00.000Z", undefined]]);
  const s = await readTrips("Flight,Sector,Flight Date\n6E 6114,DEL-BOM,30 Dec 2025\nUK 955,BOM - DEL,Jan 2, 2024".replace("Jan 2, 2024", '"Jan 2, 2024"'));
  assert.deepEqual(s.trips.map((t) => [t.j.no, t.j.from.code, t.j.to.code, t.j.startDate]), [["6E6114", "DEL", "BOM", "2025-12-30"], ["UK955", "BOM", "DEL", "2024-01-02"]]);
});

test("import: an app that writes every time in UTC is found out by how long its flights would take", async () => {
  const r = await readTrips(`date,flight,from,to,departure time,arrival time
2025-06-01,AI111,DEL,LHR,2025-06-01 08:00,2025-06-01 17:25
2025-06-09,AI112,LHR,DEL,2025-06-09 19:30,2025-06-10 04:10
2025-07-09,EK501,BOM,DXB,2025-07-09 04:30,2025-07-09 07:45`);
  assert.deepEqual([r.trips[0].j.dep, r.trips[0].j.schedMin], ["2025-06-01T08:00:00.000Z", 565]);
});

test("import: 03/04 either way asks, and takes the answer", async () => {
  const file = "Date,Flight,From,To\n03/04/2024,AI803,BLR,DEL\n05/06/2024,AI804,DEL,BLR";
  const r = await readTrips(file);
  assert.equal(r.doubt, true);
  assert.equal((await readTrips(file, { order: "mdy" })).trips[0].j.startDate, "2024-03-04");
  assert.equal(dayOrder(["03/14/2024", "01/02/2024"]), "mdy");
});

test("import: days, times and separators in their many shapes; rubbish is nothing, not a trip", async () => {
  assert.deepEqual(["2026-12-30", "20261230", "30.12.26", "Wed, 30 Dec 2026", "December 30, 2026", "46386", "2026-12-30T10:00:00+05:30"].map((v) => readDay(v)?.date), Array(7).fill("2026-12-30"));
  assert.deepEqual(["14:05", "2:05 PM", "1405", "2026-12-30T14:05", "9 am", "25:00", "later"].map(readTime), [[14, 5], [14, 5], [14, 5], [14, 5], [9, 0], null, null]);
  assert.equal(readDay("31/02/2024"), null);
  assert.deepEqual(readTable('a|"b ""x"" | c"\n1|2'), [["a", 'b "x" | c'], ["1", "2"]]);
  for (const junk of ["", "hello", "{}", "a,b,c\n1,2,3", "name,phone\nAnanya,5551234"]) assert.equal((await readTrips(junk)).trips.length, 0);
});

test("import: a clock under a heading that isn't a departure is never a departure", async () => {
  const r = await readTrips("Date,From,To,Flight_Number,Duration,Created At\n2025-05-01 08:15,DEL,BLR,6E902,02:45,2025-04-02 22:41\n2025-05-09 10:00,BLR,DEL,6E903,02:50,2025-04-02 22:42");
  assert.equal(r.trips[0].j.dep, "2025-05-01T02:45:00.000Z");
  const s = await readTrips("Date,From,To,Flight,Total time\n2025-05-01,DEL,BLR,6E902,02:45\n2025-05-03,BLR,DEL,6E903,02:45");
  assert.ok(s.trips.every((t) => t.j.noTimes));
});

test("import: the day is the airport's own; a time with no day gets the one that makes sense", async () => {
  const z = await readTrips("flight,from,to,departure,arrival\nAI174,SFO,DEL,2024-05-01T04:30Z,2024-05-01T20:15Z");
  assert.equal(z.trips[0].j.startDate, "2024-04-30");
  const r = await readTrips(`Date,Flight,From,To,Departure time,Arrival time,Actual departure time
2025-03-02,NH106,HND,LAX,00:05,18:00,00:20
2025-03-05,6E902,DEL,BLR,00:10,02:55,23:58`);
  assert.equal(r.trips[0].j.schedMin, 655, "over the date line, it lands the day before it left");
  assert.equal(r.trips[1].j.result.depDelay, -12);
  const t = await readTrips("Date,Train,From,To,Departure,Arrival\n2026-02-05,12627,SBC,NDLS,19:20,09:00\n2026-02-05,12951,MMCT,NDLS,17:00,08:32");
  assert.deepEqual(t.trips.map((x) => x.j.schedMin), [2260, 932]);
});

test("import: a rail ticket's coach and status aren't an airline; words about cancelling aren't a cancellation", async () => {
  const r = await readTrips("Train No,Start Date,Departure Date,From,To,Coach,Berth,Status,Departure\n12785,2026-01-04,2026-01-05,KCG,SBC,B2,33,CNF,19:05\n12786,2026-01-04,2026-01-09,SBC,KCG,B4,12,Not cancelled,18:20");
  assert.deepEqual(r.trips.map((t) => [t.j.no, t.j.startDate, t.j.coach, !!t.j.lastSeen]), [["12785", "2026-01-05", "B2", false], ["12786", "2026-01-09", "B4", false]]);
  const d = await readTrips("Date,Flight,From,To,Diverted To,Departure,Arrival,Arrival actual\n2025-07-01,6E902,DEL,BLR,MAA,2025-07-01 10:00,2025-07-01 12:45,2025-07-01 13:40");
  assert.match(d.trips[0].j.notes, /^Diverted to MAA/);
  assert.ok(!d.trips[0].j.result?.arrActual);
});

test("import: the same flight twice is one, an open quote swallows nothing, a train past midnight finds its run", async () => {
  const r = await readTrips('Date,Flight,From,To,Seat,Notes\n2025-05-01,6E902,DEL,BLR,14A,\n2025-05-01,6E902,DEL,BLR,14B,\n2025-05-02,6E903,BLR,DEL,1A,"left early\n2025-05-03,6E904,DEL,BLR,2A,');
  assert.deepEqual([r.trips.length, r.left[0].why], [3, "the same trip as row 2"]);
  store.set("journeys", JSON.stringify([{ id: "jx1abc", no: "12723", startDate: "2026-02-05", from: { code: "BPQ" }, to: { code: "NDLS" }, dep: "2026-02-05T19:00:00.000Z", arr: "2026-02-06T14:00:00.000Z" }]));
  const t = await readTrips("Date,Train,From,To,Departure\n2026-02-06,12723,BPQ,NDLS,00:30");
  assert.deepEqual([t.trips[0].saved, t.trips[0].j.startDate], [true, "2026-02-05"]);
});

test("import: planes from old flights never push out a kept path; a full phone is told the truth", async () => {
  for (let i = 0; i < 120; i++) keepRunRecord("flight", `AI${i + 100}`, "2026-01-01", { track: [[1, 2], [3, 4]], dep: { gate: "4" } });
  const rows = Array.from({ length: 450 }, (_, i) => `${2001 + (i % 20)}-0${1 + (i % 9)}-1${i % 9},6E${100 + i},DEL,BLR,VT-I${String.fromCharCode(65 + (i % 26), 65 + (i % 20))}`);
  const r = await readTrips(`Date,Flight,From,To,Tail Number\n${rows.join("\n")}`);
  assert.equal(keepTrips(r.trips).added, 450);
  assert.ok(runRecord("flight", "AI219", "2026-01-01").track);
  assert.ok(runRecord("flight", "6E100", rows[0].slice(0, 10)).plane.reg);
  store.clear(), resetRecords();
  const set = localStorage.setItem;
  localStorage.setItem = (k, v) => { if (k === "journeys" && v.length > 9000) throw new Error("full"); set(k, v); };
  const kept = keepTrips(r.trips);
  localStorage.setItem = set;
  assert.equal(kept.full, true);
  assert.equal(kept.added, loadJourneys().length);
});

test("import: a town's name is its main station when there's one; Goa isn't Gohad Road; two big ones are asked about", async () => {
  const r = await readTrips("Date,Train,From,To,Departure\n2026-02-05,12002,New Delhi,Bhopal,06:00\n2026-02-06,12627,Goa,New Delhi,06:00\n2026-02-07,12621,Chennai,New Delhi,22:00");
  assert.equal(r.trips.length, 1);
  assert.equal(r.trips[0].j.to.code, "BPL");
  assert.match(r.left[0].why, /Goa/);
  assert.match(r.left[1].why, /^Chennai has several stations/);
});
