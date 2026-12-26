// Boarding pass barcodes (IATA BCBP): node --test tests/
// Only made-up passengers here: IATA's own published example (Luc Desmarais) and invented ones.

import { test } from "node:test";
import assert from "node:assert/strict";

globalThis.document = { createElement: () => ({}) };
const { parseBcbp, bcbpName, flightDate, dayOfYear, pastDates, dateLegs } = await import("../js/bcbp.js");

/** A pass's barcode text, built the way airlines build it (for tests). */
export function makeBcbp({ name = "DOE/JANE MS", legs, issued = null }) {
  const pad = (s, n, right = true) => (right ? String(s).padEnd(n, " ") : String(s).padStart(n, "0")).slice(0, n);
  let out = `M${legs.length}${pad(name, 20)}E`;
  legs.forEach((l, i) => {
    let variable = "";
    if (i === 0 && issued) {
      const unique = `${"0"}${"W"}${"W"}${issued}B${pad(l.carrier, 3)}`; // description, sources, issue date, doc type, issuer
      variable = `>6${unique.length.toString(16).toUpperCase().padStart(2, "0")}${unique}`;
    }
    out +=
      pad(l.pnr, 7) +
      l.from +
      l.to +
      pad(l.carrier, 3) +
      pad(l.number, 4, false) + " " +
      pad(l.day, 3, false) +
      (l.cabin || "Y") +
      pad(l.seat, 4, false) +
      pad(l.seq, 4, false) + " " +
      "1" +
      variable.length.toString(16).toUpperCase().padStart(2, "0") +
      variable;
  });
  return out;
}

test("IATA's own example pass reads correctly", () => {
  // From IATA Resolution 792's implementation guide: Luc Desmarais, Montreal to Frankfurt
  const p = parseBcbp("M1DESMARAIS/LUC       EABC123 YULFRAAC 0834 326J001A0025 100", Date.parse("2026-11-01T00:00:00Z"));
  assert.equal(p.name.full, "Luc Desmarais");
  assert.equal(p.eticket, true);
  assert.equal(p.legs.length, 1);
  const l = p.legs[0];
  assert.deepEqual([l.pnr, l.from, l.to, l.carrier, l.number, l.flight], ["ABC123", "YUL", "FRA", "AC", "834", "AC834"]);
  assert.equal(l.day, 326);
  assert.equal(l.date, "2026-11-22", "day 326 is 22 Nov, this year since it's ahead");
  assert.deepEqual([l.cabinCode, l.cabin, l.seat, l.seq], ["J", "Business", "1A", "25"]);
});

test("an Indian carrier's pass: names tidied, zeros dropped, the flight as Track keys it", () => {
  const raw = makeBcbp({ name: "SHARMA/ANANYA MS", legs: [{ pnr: "Q7XK2P", from: "JAI", to: "BLR", carrier: "6E", number: "839", day: 49, seat: "026E", seq: "9" }] });
  const p = parseBcbp(raw, Date.parse("2027-02-10T00:00:00Z"));
  assert.equal(p.name.full, "Ananya Sharma");
  const l = p.legs[0];
  assert.deepEqual([l.flight, l.from, l.to, l.seat, l.seq, l.cabin, l.pnr], ["6E839", "JAI", "BLR", "26E", "9", "Economy", "Q7XK2P"]);
  assert.equal(l.date, "2027-02-18");
});

test("a pass with two flights (a connection) gives both", () => {
  const raw = makeBcbp({
    name: "RAO/VIKRAM MR",
    legs: [
      { pnr: "ZX9Q2L", from: "BLR", to: "DXB", carrier: "EK", number: "565", day: 200, seat: "029G", seq: "3" },
      { pnr: "ZX9Q2L", from: "DXB", to: "LHR", carrier: "EK", number: "1", day: 201, seat: "041A", seq: "12" },
    ],
  });
  const p = parseBcbp(raw, Date.parse("2027-07-01T00:00:00Z"));
  assert.equal(p.legs.length, 2);
  assert.deepEqual(p.legs.map((l) => [l.flight, l.from, l.to, l.seat, l.date]), [
    ["EK565", "BLR", "DXB", "29G", "2027-07-19"],
    ["EK1", "DXB", "LHR", "41A", "2027-07-20"],
  ]);
});

test("the year: from the pass's issue date when it has one, else the nearest sensible year", () => {
  // Issued day 360 of a year ending in 6, flying day 5: that's early next year
  const raw = makeBcbp({ legs: [{ pnr: "AB12CD", from: "DEL", to: "BOM", carrier: "AI", number: "2621", day: 5, seat: "012A", seq: "44" }], issued: "6360" });
  assert.equal(parseBcbp(raw, Date.parse("2026-12-27T00:00:00Z")).legs[0].date, "2027-01-05");
  // No issue date: a day a month ago is this year, a day eleven months ago is next year
  assert.equal(flightDate(dayOfYearOf("2026-11-12"), null, Date.parse("2026-12-12T00:00:00Z")), "2026-11-12");
  assert.equal(flightDate(dayOfYearOf("2026-01-20"), null, Date.parse("2026-12-12T00:00:00Z")), "2027-01-20");
  assert.equal(dayOfYear(2027, 366), null, "2027 has no day 366");
});

test("names: titles go, case is tidied, odd ones survive", () => {
  assert.equal(bcbpName("AGGARWAL/SHIKHA MS").full, "Shikha Aggarwal");
  assert.equal(bcbpName("D'SOUZA/MARIA-ANN MRS").full, "Maria-Ann D'Souza");
  assert.equal(bcbpName("SINGH/MSTR").full, "Singh");
  assert.equal(bcbpName("PRINCE").full, "Prince");
});

test("not a boarding pass: a link, a short code, a garbled field", () => {
  assert.equal(parseBcbp("https://example.com/checkin"), null);
  assert.equal(parseBcbp("M1DOE/JANE"), null);
  assert.equal(parseBcbp("M1DOE/JANE MS          EAB12CD 123BOMAI 2621 345Y012A0044 100"), null, "airport codes must be letters");
});

function dayOfYearOf(iso) {
  const d = Date.parse(`${iso}T00:00:00Z`);
  return Math.round((d - Date.parse(`${iso.slice(0, 4)}-01-01T00:00:00Z`)) / 86400000) + 1;
}

test("junk that starts like a pass isn't one", () => {
  assert.equal(parseBcbp("M1" + "A".repeat(5000)), null, "too long, and nothing in its place");
  assert.equal(parseBcbp("M1" + "A".repeat(80)), null, "letters where the flight number and day go");
  const leg = { pnr: "AB12CD", from: "BOM", to: "DEL", carrier: "AI", number: "2621", day: 345, seat: "012A", seq: "44" };
  const good = makeBcbp({ legs: [leg] });
  assert.ok(parseBcbp(good), "a well-formed pass reads");
  assert.equal(parseBcbp(makeBcbp({ legs: [{ ...leg, to: "BOM" }] })), null, "from and to the same airport");
  assert.equal(parseBcbp(good.slice(0, 44) + "3X5" + good.slice(47)), null, "a day of the year with a letter in it");
});

test("an old pass: the year from its issue date, or left for you to say, never a future flight", () => {
  const now = Date.parse("2026-12-26T00:00:00Z");
  const old = (day, issued) => parseBcbp(makeBcbp({ legs: [{ pnr: "Q7XK2P", from: "BOM", to: "BLR", carrier: "AI", number: "2621", day, seat: "014C", seq: "9" }], issued }), now);
  assert.deepEqual([old(200, "3200").legs[0].date, old(200, "3200").year], ["2023-07-19", "pass"]);
  assert.equal(old(200, "7199").legs[0].date, "2017-07-19", "a year ending in 7 isn't next year");
  assert.equal(old(365, "2001").legs[0].date, "2021-12-31", "ran past midnight on New Year's Eve");
  assert.equal(old(120).year, null, "nothing to go on: ask");
  assert.equal(old(350).year, "near");
  const days = pastDates(365, now);
  assert.deepEqual([days[0], days.at(-1)], ["2025-12-31", "2005-12-31"]);
  assert.ok(pastDates(366, now).every((d) => d.endsWith("-12-31")), "leap years only");
  const two = parseBcbp(makeBcbp({ legs: [{ pnr: "ZX9Q2L", from: "BLR", to: "DXB", carrier: "EK", number: "565", day: 365, seat: "029G", seq: "3" }, { pnr: "ZX9Q2L", from: "DXB", to: "LHR", carrier: "EK", number: "1", day: 1, seat: "041A", seq: "12" }] }), now);
  assert.deepEqual(dateLegs(two, "2019-12-31").legs.map((l) => l.date), ["2019-12-31", "2020-01-01"]);
});
