// Boarding pass barcodes. Every airline's boarding pass barcode (QR, Aztec or PDF417, on paper,
// in an email or in a wallet) carries the same text: IATA's Bar Coded Boarding Pass (BCBP,
// Resolution 792). It holds the passenger's name, the booking reference, and for each flight on
// the pass: from, to, airline, flight number, the day of the year it flies, cabin, seat and the
// check-in sequence number. It doesn't hold the departure time, gate or terminal: those come
// from the flight itself (Track's live flight data).
//
// The fixed part, the only part this needs, is 23 characters, then 37 for each flight:
//   M | legs | name (20) | E
//   booking ref (7) | from (3) | to (3) | airline (3) | flight (5) | day of year (3)
//   | cabin (1) | seat (4) | sequence (5) | status (1) | size of what follows, hex (2)
// After each flight's fixed part comes a variable part of that size; the first flight's starts
// with ">" and a version, and may carry the year the pass was issued.

const TITLE_WORDS = "MR|MRS|MS|MSTR|MISS|DR|PROF|CHD|INF|MRSDR|MRDR";
const TITLES = new RegExp(`\\s+(${TITLE_WORDS})$`);
const ONLY_TITLE = new RegExp(`^(${TITLE_WORDS})$`);

/** "AGGARWAL/PARTH MR" → { first: "Parth", last: "Aggarwal", full: "Parth Aggarwal" } */
export function bcbpName(raw) {
  const s = String(raw || "").trim().replace(TITLES, "");
  const [last = "", first = ""] = s.split("/");
  const nice = (x) => x.trim().toLowerCase().replace(/(^|[\s'-])\p{L}/gu, (m) => m.toUpperCase());
  const f = ONLY_TITLE.test(first.trim()) ? "" : nice(first.replace(TITLES, ""));
  const l = nice(last);
  return { first: f, last: l, full: [f, l].filter(Boolean).join(" ") || nice(s) };
}

/** Day of year (1 to 366) in a year → "YYYY-MM-DD". */
export function dayOfYear(year, day) {
  const d = new Date(Date.UTC(year, 0, 1) + (day - 1) * 86400000);
  return d.getUTCFullYear() === year ? d.toISOString().slice(0, 10) : null;
}

/**
 * The day a pass was issued, from its issue date "6345": a year ending in 6, day 345. A pass
 * can't be issued in the future, so it's the latest such year up to now.
 */
function issueDay(issued, now) {
  const digit = Number(issued?.[0]);
  const day = Number(issued?.slice(1));
  const y = new Date(now).getUTCFullYear() + 1;
  for (let yr = y; yr > y - 11; yr--) {
    const date = yr % 10 === digit && day >= 1 ? dayOfYear(yr, day) : null;
    if (date && Date.parse(date) <= now + 2 * 86400000) return date;
  }
  return null;
}

const daysFrom = (date, now) => (Date.parse(`${date}T00:00:00Z`) - now) / 86400000;

/**
 * The year a pass's flight is in. The barcode only says the day of the year; the pass's issue
 * date, when it's there, gives the year's last digit. Otherwise: the year that puts the flight
 * nearest to now, leaning ahead (a pass is added before you fly, or soon after).
 */
export function flightDate(day, issued = null, now = Date.now()) {
  const y = new Date(now).getUTCFullYear();
  const nearest = (at) => (x, z) => Math.abs(daysFrom(x, at)) - Math.abs(daysFrom(z, at));
  const on = issueDay(issued, now);
  if (on) {
    // Flown soon after it was issued (or that night, a day "before" it, when the flight ran late)
    const at = Date.parse(on);
    const iy = Number(on.slice(0, 4));
    const dates = [iy - 1, iy, iy + 1].map((yr) => dayOfYear(yr, day)).filter((d) => d && daysFrom(d, at) >= -3);
    if (dates.length) return dates.sort(nearest(at))[0];
  }
  const score = (d) => (daysFrom(d, now) >= -60 ? 0 : 1000) + Math.abs(daysFrom(d, now)); // up to two months ago, or ahead
  return [y - 1, y, y + 1].map((yr) => dayOfYear(yr, day)).filter(Boolean).sort((a, b) => score(a) - score(b))[0] || null;
}

/** Every day an old pass could be for, latest first: barcoded passes began in 2005. */
export function pastDates(day, now = Date.now()) {
  const out = [];
  for (let yr = new Date(now).getUTCFullYear(); yr >= 2005; yr--) {
    const d = dayOfYear(yr, day);
    if (d && Date.parse(d) <= now) out.push(d);
  }
  return out;
}

/** Put a pass's flights on their days, from the first one's (a connection can cross New Year). */
export function dateLegs(parsed, first) {
  let year = Number(first.slice(0, 4));
  let last = null;
  for (const l of parsed.legs) {
    if (last != null && l.day < last - 3) year++;
    last = l.day;
    l.date = dayOfYear(year, l.day);
  }
  return parsed;
}

const CABINS = { F: "First", A: "First", P: "First", J: "Business", C: "Business", D: "Business", I: "Business", Z: "Business", R: "Business", W: "Premium economy", E: "Premium economy" };

/**
 * Read a boarding pass barcode's text. Returns
 * { name, nameRaw, eticket, legs: [{ pnr, from, to, carrier, number, flight, day, date, cabin,
 *   cabinCode, seat, seq, status }], raw } or null when it isn't a boarding pass.
 */
export function parseBcbp(text, now = Date.now()) {
  const s = String(text || "").replace(/\r?\n$/, "");
  // A real pass is a few hundred characters at most; junk that happens to start with "M1" isn't one
  if (!/^M[1-9]/.test(s) || s.length < 60 || s.length > 1200) return null;
  const legsCount = Number(s[1]);
  const nameRaw = s.slice(2, 22);
  const eticket = s[22] === "E";
  let at = 23;
  const legs = [];
  let issued = null;
  for (let i = 0; i < legsCount; i++) {
    const f = s.slice(at, at + 37);
    if (f.length < 37) break;
    const take = (from, len) => f.slice(from, from + len).trim();
    const leg = {
      pnr: take(0, 7),
      from: take(7, 3),
      to: take(10, 3),
      carrier: take(13, 3),
      numberRaw: take(16, 5),
      day: Number(take(21, 3)),
      cabinCode: take(24, 1),
      seatRaw: take(25, 4),
      seqRaw: take(29, 5),
      status: take(34, 1),
    };
    const varSize = parseInt(f.slice(35, 37), 16) || 0;
    const variable = s.slice(at + 37, at + 37 + varSize);
    at += 37 + varSize;
    // The first flight's variable part may carry the pass's issue date (version 2 and later)
    if (i === 0 && variable[0] === ">") {
      const uniqueSize = parseInt(variable.slice(2, 4), 16) || 0;
      const unique = variable.slice(4, 4 + uniqueSize);
      const d = unique.slice(3, 7);
      if (/^\d{4}$/.test(d)) issued = d;
    }
    // Every field in its own shape: letters for airports, digits for the flight and the day of the
    // year, a letter for the cabin, a sensible booking reference. Anything else isn't a pass.
    const raw = f;
    if (!/^[A-Z]{3}$/.test(leg.from) || !/^[A-Z]{3}$/.test(leg.to) || leg.from === leg.to || !/^[A-Z0-9]{2,3}$/.test(leg.carrier)) return null;
    if (!/^\d{1,4}[A-Z]?\s*$/.test(raw.slice(16, 21).replace(/^\s+/, "")) || !/^\d{3}$/.test(raw.slice(21, 24))) return null;
    if (!/^[A-Z0-9]{5,7}$/.test(leg.pnr) || (leg.cabinCode && !/^[A-Z]$/.test(leg.cabinCode))) return null;
    legs.push(leg);
  }
  if (!legs.length) return null;
  for (const leg of legs) {
    const n = leg.numberRaw.replace(/^0+(?=\d)/, "");
    leg.number = n;
    leg.flight = `${leg.carrier}${n}`; // "EK566", the way Track keys flights
    leg.date = Number.isFinite(leg.day) && leg.day >= 1 && leg.day <= 366 ? flightDate(leg.day, issued, now) : null;
    leg.seat = leg.seatRaw.replace(/^0+(?=\d)/, "") || null;
    leg.seq = leg.seqRaw.replace(/^0+(?=\d)/, "").trim() || null;
    leg.cabin = CABINS[leg.cabinCode] || (leg.cabinCode ? "Economy" : null);
    delete leg.numberRaw;
    delete leg.seatRaw;
    delete leg.seqRaw;
  }
  // How the year is known: from the pass's issue date, from being close to now, or not at all
  const first = legs[0].date;
  const year = !first ? null : issueDay(issued, now) ? "pass" : Math.abs(daysFrom(first, now)) <= 60 ? "near" : null;
  return { name: bcbpName(nameRaw), nameRaw: nameRaw.trim(), eticket, legs, year, raw: s };
}
