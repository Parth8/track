// Trips from any other app's file. Nothing about its columns is assumed: each is read by what's in it
// (codes, dates, times, seats, plane numbers), with its heading as a hint, so Flighty, myFlightradar24,
// OpenFlights, a bank's statement of flights or a list someone typed all come in the same way. All of it
// happens on the phone. What can't be read is left out and said, never guessed.

import { airlineName, loadAirlines } from "./airline.js";
import { airportByCode, loadAirports, resolveAirport } from "./airports.js";
import { addJourney, flownOn, loadJourneys, passJourney, together, tripKey } from "./journeys.js";
import { airportGeo } from "./places.js";
import { km as kmBetween, loadStationGeo, stationGeo } from "./plans.js";
import { loadStations, mainStation, severalStations, stationByCode } from "./stations.js";
import { keepPlanes } from "./trip-record.js";
import { dtf, IST } from "./util.js";
import { offsetMin } from "./zones.js";

let load = null;
/** Airports' time zones and the longer codes, once. */
const codes = () =>
  (load ||= fetch(new URL("../data/import.json", import.meta.url))
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`import ${r.status}`))))
    .then((d) => ({ ...d, tz: new Map(Object.entries(d.tz).flatMap(([z, all]) => all.match(/.{3}/g).map((c) => [c, z]))) }))
    .catch((e) => ((load = null), Promise.reject(e))));

/* ---------- the table ---------- */

/** Rows of cells from a file with commas, semicolons, tabs or bars between them, quoted or not. */
export function readTable(text) {
  const src = String(text || "").replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const cut = (sep, plain = false) => {
    const rows = [[]];
    let cell = "";
    let quoted = false;
    for (let i = 0; i < src.length; i++) {
      const ch = src[i];
      if (quoted) ch !== '"' ? (cell += ch) : src[i + 1] === '"' ? ((cell += '"'), i++) : (quoted = false);
      else if (ch === '"' && !cell.trim() && !plain) (quoted = true), (cell = "");
      else if (ch === sep) rows.at(-1).push(cell.trim()), (cell = "");
      else if (ch === "\n") rows.at(-1).push(cell.trim()), (cell = ""), rows.push([]);
      else cell += ch;
    }
    if (quoted) return cut(sep, true); // a quote nobody closed is only a quote: nothing after it is swallowed
    rows.at(-1).push(cell.trim());
    return rows.filter((r) => r.some(Boolean));
  };
  // The right separator gives the most rows of the same width
  const score = (rows) => {
    const n = new Map();
    for (const r of rows.slice(0, 60)) n.set(r.length, (n.get(r.length) || 0) + 1);
    return Math.max(...[...n].map(([w, c]) => (w > 1 ? Math.min(w, 8) * c : 0)), 0);
  };
  return [",", ";", "\t", "|"].map((s) => cut(s)).sort((a, b) => score(b) - score(a))[0];
}

/* ---------- days and times ---------- */

const MONTHS = "jan feb mar apr may jun jul aug sep oct nov dec".split(" ");
const pad = (n) => String(n).padStart(2, "0");
const real = (y, m, d) => y > 1945 && y < 2100 && m >= 1 && m <= 12 && d >= 1 && d <= new Date(Date.UTC(y, m, 0)).getUTCDate();
const year = (y) => (y < 100 ? (y > 60 ? 1900 : 2000) + y : y);

/** A clock time in a cell: [hours, minutes], or null. */
export function readTime(v) {
  const m = /(?:^|[\sT])(\d{1,2})[:.h](\d{2})(?:[:.]\d{2}(?:\.\d+)?)?\s*([ap])?\.?m?\.?/i.exec(` ${v}`) || /^()(\d{1,2})\s*([ap])\.?m/i.exec(String(v).trim()) || /^(\d{2})(\d{2})()$/.exec(String(v).trim());
  if (!m) return null;
  let [h, min] = m[1] === "" ? [+m[2], 0] : [+m[1], +m[2]];
  const half = m[3]?.toLowerCase();
  if (half) h = (h % 12) + (half === "p" ? 12 : 0);
  return h < 24 && min < 60 ? [h, min] : null;
}
/** A day in a cell: { date: "2026-12-30", time: [h, m] or null, zone: minutes east or null }, or null. order: "dmy" or "mdy", for 03/04. */
export function readDay(v, order = "dmy") {
  const s = String(v || "").trim();
  if (!s) return null;
  let y, mo, d, rest = "";
  let m;
  if ((m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(.*)$/.exec(s))) [y, mo, d, rest] = [+m[1], +m[2], +m[3], m[4]];
  else if ((m = /^(\d{4})(\d{2})(\d{2})$/.exec(s))) [y, mo, d] = [+m[1], +m[2], +m[3]];
  else if ((m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})(?!\d)(.*)$/.exec(s))) {
    [d, mo, y, rest] = order === "mdy" ? [+m[2], +m[1], year(+m[3]), m[4]] : [+m[1], +m[2], year(+m[3]), m[4]];
  } else if ((m = /^(?:[a-z]{3,9}\.?,?\s+)?(\d{1,2})(?:st|nd|rd|th)?[\s-]+([a-z]{3})[a-z]*\.?,?[\s-]+(\d{4}|\d{2})(?!\d)(.*)$/i.exec(s))) [d, mo, y, rest] = [+m[1], MONTHS.indexOf(m[2].toLowerCase()) + 1, year(+m[3]), m[4]];
  else if ((m = /^(?:[a-z]{3,9}\.?,?\s+)?([a-z]{3})[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})(.*)$/i.exec(s))) [mo, d, y, rest] = [MONTHS.indexOf(m[1].toLowerCase()) + 1, +m[2], +m[3], m[4]];
  else if (/^\d{10}$|^\d{13}$/.test(s)) {
    const t = new Date(s.length === 10 ? s * 1000 : +s);
    return { date: t.toISOString().slice(0, 10), time: [t.getUTCHours(), t.getUTCMinutes()], zone: 0 };
  } else if (/^[2-5]\d{4}(\.\d+)?$/.test(s)) {
    const t = new Date(Math.round((+s - 25569) * 1440) * 60000); // a spreadsheet's own count of days
    return { date: t.toISOString().slice(0, 10), time: s.includes(".") ? [t.getUTCHours(), t.getUTCMinutes()] : null, zone: null };
  } else return null;
  if (!real(y, mo, d)) return null;
  const z = /(?:\d|\s)(Z|UTC|GMT|[+-]\d{2}:?\d{2})\s*$/i.exec(rest);
  const zone = !z ? null : /^[+-]/.test(z[1]) ? (z[1][0] === "-" ? -1 : 1) * (+z[1].slice(1, 3) * 60 + +z[1].slice(-2)) : 0;
  return { date: `${y}-${pad(mo)}-${pad(d)}`, time: rest ? readTime(rest) : null, zone };
}
/** 03/04/2026: which comes first, told from the days past the 12th in the same column. Null when nothing says. */
export function dayOrder(values) {
  let [first, second] = [0, 0];
  for (const v of values) {
    const m = /^(\d{1,2})[-/.](\d{1,2})[-/.]\d{2,4}/.exec(String(v).trim());
    if (m) (first = Math.max(first, +m[1])), (second = Math.max(second, +m[2]));
  }
  return !first ? "dmy" : first > 12 && second <= 12 ? "dmy" : second > 12 && first <= 12 ? "mdy" : null;
}
const addDay = (date, n) => new Date(Date.parse(`${date}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
/** A wall clock in a zone, as the moment it was. */
export function moment(date, [h, m], tz) {
  const wall = Date.parse(`${date}T${pad(h)}:${pad(m)}:00Z`);
  let t = wall;
  for (let i = 0; i < 2; i++) t = wall - offsetMin(new Date(t).toISOString(), tz) * 60000;
  return t;
}

/* ---------- which column is what ---------- */

const CODE = /^[A-Z]{3}$/;
const inCode = (v) => /\(\s*([A-Z]{3})(?:\s*[/,]\s*[A-Z]{4})?\s*\)/.exec(v)?.[1] || null;
const FLIGHT = /^(?=.?[A-Z])([A-Z0-9]{2}|[A-Z]{3})[\s-]?(\d{1,4})[A-Z]?$/;
const ROUTE = /^\s*([A-Z]{3})\s*(?:-|–|→|>|\/|to)+\s*([A-Z]{3})\s*$/i;
const SEAT = /^\d{1,3}\s?[A-L]$/i;
const REG = /^([A-Z0-9]{1,3}-[A-Z0-9]{2,5}|N\d{1,5}[A-Z]{0,2})$/;

/** For each thing a trip has: what its heading tends to say, what never means it, and what its cells look like (0 to 1). */
const PARTS = {
  route: { head: /route|sector|segment/, not: /id\b/, is: (v) => ROUTE.test(v) },
  number: { head: /flight|train|number|\bno\b|\bnum\b/, not: /\bid\b|reason|class|date|time|status|duration|distance|seat|tail|name|type|phone|from|to\b/, is: (v, c) => FLIGHT.test(v.toUpperCase()) || (/^\d{1,5}$/.test(v) && +v > 0 && c.head) || (c.bare && /^\d{5}$/.test(v)) },
  airline: { headed: true, head: /airline|carrier|operator|operated/, not: /\bid\b/, is: (v, c) => (c.known.airline(v) ? 1 : 0) },
  from: { head: /\bfrom\b|origin|depart|\bdep\b|source|boarding|\borg\b/, not: /\bid\b|terminal|gate|time|date|sched|actual|delay|oid|country/, is: (v, c) => c.known.place(v) },
  to: { head: /\bto\b|dest|arriv|\barr\b|deboard/, not: /\bid\b|terminal|gate|time|date|sched|actual|delay|oid|divert|country/, is: (v, c) => c.known.place(v) },
  date: { best: /^(flight |travel |journey |departure |depart |trip )?(date|day)$|^date of (travel|journey|departure)/, head: /date|day|when|\bon\b/, not: /book|creat|birth|purchas|modif|updat|\bid\b|expir|issue|arriv|\barr\b/, is: (v, c) => !!readDay(v, c.order || "dmy") },
  depPlan: { headed: true, best: /sched|plan|\bstd\b/, head: /(depart|\bdep\b|\bout\b|leav|start|\bstd\b)/, not: /duration|total|elapsed|flight time|creat|book|board|check|actual|\breal|\bid\b|terminal|gate(?! dep)|airport|delay|take ?off|city|country|code/, is: (v) => !!readTime(v) },
  depReal: { head: /(depart|\bdep\b|\bout\b|leav|\batd\b).*(actual|real)|(actual|real).*(depart|\bdep\b|\bout\b)|\batd\b/, not: /\bid\b|take ?off|delay/, is: (v) => !!readTime(v), need: true },
  offReal: { head: /take ?off.*actual|actual.*take ?off|wheels ?off/, not: /\bid\b/, is: (v) => !!readTime(v), need: true },
  onReal: { head: /land.*actual|actual.*land|wheels ?on/, not: /\bid\b/, is: (v) => !!readTime(v), need: true },
  arrPlan: { headed: true, best: /sched|plan|\bsta\b/, head: /(arriv|\barr\b|\bin\b|reach|\bend\b|\bsta\b)/, not: /total|elapsed|flight time|creat|book|board|check|actual|\breal|\bid\b|terminal|gate(?! arr)|airport|delay|land|city|country|code|duration/, is: (v) => !!readTime(v) },
  arrReal: { head: /(arriv|\barr\b|\bin\b|\bata\b).*(actual|real)|(actual|real).*(arriv|\barr\b)|\bata\b/, not: /\bid\b|land|delay/, is: (v) => !!readTime(v), need: true },
  reg: { head: /tail|registr|\breg\b/, not: /\bid\b/, is: (v) => REG.test(v.toUpperCase()) },
  plane: { head: /aircraft|plane|equipment|model/, not: /\bid\b|tail|regist/, is: (v) => /[a-z].*\d|\d.*[a-z]/i.test(v), need: true },
  coach: { head: /coach|carriage|wagon/, not: /\bid\b/, is: (v) => /^[A-Z]{1,3}\d{0,2}$/i.test(v), need: true },
  seat: { head: /seat|berth/, not: /type|class|\bid\b/, is: (v) => SEAT.test(v) || /^\d{1,2}$/.test(v) },
  cls: { head: /class|cabin/, not: /\bid\b/, is: (v) => v.length < 24, need: true },
  pnr: { head: /pnr|confirm|locator|booking (?:ref|code|no|id)|reservation|record/, not: /flighty|airport|airline/, is: (v) => /^(?=.*[A-Z0-9])[A-Z0-9]{5,10}$/i.test(v), need: true },
  cancelled: { head: /cancel/, not: /\bid\b/, is: () => true, need: true },
  diverted: { head: /divert/, not: /\bid\b/, is: () => true, need: true },
  status: { head: /status/, not: /\bid\b/, is: () => true, need: true },
  notes: { head: /note|comment|remark/, not: /\bid\b/, is: () => true, need: true },
};
/** Settled in this order: the surest first. */
const ORDER = ["route", "from", "to", "number", "airline", "depReal", "offReal", "onReal", "arrReal", "depPlan", "arrPlan", "date", "reg", "plane", "coach", "seat", "cls", "pnr", "cancelled", "diverted", "status", "notes"];
const headWords = (h) => String(h || "").replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase().replace(/[^a-z0-9#]+/g, " ").trim();

/** Which row is the headings (or -1), and which column is what: { head, at: { from: 3, ... }, order }. */
export function understand(rows, known) {
  const hints = (r) => r.filter((c) => c && c.length < 60 && !/\d{3,}/.test(c) && Object.values(PARTS).some((p) => p.head.test(headWords(c)))).length;
  let head = -1;
  rows.slice(0, 12).forEach((r, i) => hints(r) >= 2 && (head < 0 || hints(r) > hints(rows[head])) && (head = i));
  const body = rows.slice(head + 1);
  const wide = Math.max(...rows.map((r) => r.length));
  const cols = Array.from({ length: wide }, (_, i) => {
    const vals = body.map((r) => r[i] || "").filter(Boolean).slice(0, 300);
    return { i, name: head < 0 ? "" : headWords(rows[head][i]), vals, order: dayOrder(vals) };
  });
  const at = {};
  const used = new Set();
  for (const part of ORDER) {
    const p = PARTS[part];
    let best = [0.55, -1];
    for (const c of cols) {
      if (used.has(c.i) || !c.vals.length) continue;
      const said = !!c.name && p.head.test(c.name) && !p.not.test(c.name);
      if ((p.need || (p.headed && head >= 0)) && !said) continue;
      if (c.name && p.not.test(c.name) && !said) continue;
      const fits = c.vals.reduce((n, v) => n + Number(p.is(v, { head: said, bare: head < 0, known, order: c.order }) || 0), 0) / c.vals.length;
      if (fits < 0.5) continue;
      // Nothing to go on but what's in it: the first column that fits is the start, the next the end
      const score = fits * 0.6 + (said ? 0.5 : 0) + (said && p.best?.test(c.name) ? 0.12 : 0) + Math.min(0.08, c.vals.length / 4000) - c.i * 0.0005;
      if (score > best[0]) best = [score, c.i];
    }
    if (best[1] >= 0) (at[part] = best[1]), used.add(best[1]);
    // One column can be the day and the time it left
    if (part === "depPlan" && at.depPlan != null && cols[at.depPlan].vals.filter((v) => readDay(v, "dmy") || readDay(v, "mdy")).length > cols[at.depPlan].vals.length / 2 && !cols.some((c) => !used.has(c.i) && /^(flight |travel |departure |journey )?date$/.test(c.name))) (at.date = at.depPlan), used.add(at.date);
    if (part === "date" && at.date != null && at.depPlan == null && cols[at.date].vals.some((v) => readDay(v)?.time)) at.depPlan = at.date;
  }
  const days = [at.date, at.depPlan, at.arrPlan].filter((i) => i != null).flatMap((i) => cols[i].vals);
  return { head, at, order: dayOrder(days), body };
}

/* ---------- trips ---------- */

const yes = (v) => /^(true|yes|y|1|cancel+ed|x)$/i.test(String(v || "").trim());
/** A status that says it didn't run: "Cancelled", not "Not cancelled" or "Free cancellation". */
const off_ = (v) => /^(flight |train |was )?cancel+ed\b/i.test(String(v || "").trim());
/** How long a flight that far takes, in minutes, near enough to tell a zone from a mistake. */
const about = (km) => 35 + km / 13.2;

/**
 * text: a file. order: "dmy" | "mdy" to settle a doubt.
 * → { trips: [{ j, plane, saved, row }], left: [{ row, why }], doubt: true when 03/04 could be either way, order, flights, trains }
 */
export async function readTrips(text, { order } = {}) {
  const [c, geo] = await Promise.all([codes(), airportGeo(), loadAirports(), loadAirlines(), loadStations().catch(() => null), loadStationGeo()]);
  const place = (v) => {
    const s = String(v || "").trim();
    const code = inCode(s) || (CODE.test(s.toUpperCase()) && s.length === 3 ? s.toUpperCase() : null);
    if (code && geo[code]) return { kind: "flight", code };
    if (/^[A-Z]{4}$/.test(s) && c.airports[s]) return { kind: "flight", code: c.airports[s] };
    const named = s.length > 3 ? resolveAirport(s) : null;
    return named ? { kind: "flight", code: named.code } : null;
  };
  const stop = (v) => {
    const s = String(v || "").trim();
    // A code is written as one: "GOA" is Gohad Road, "Goa" is not
    const code = /\(\s*([A-Z]{1,5})\s*\)/.exec(s)?.[1] || (/^[A-Z]{1,5}$/.test(s) ? s : "");
    const found = stationByCode(code) || (s.length > 3 ? mainStation(s) : null);
    return found ? { kind: "train", code: found.code, name: found.name } : null;
  };
  const carrier = (v) => {
    const s = String(v || "").trim();
    if (/^[A-Z0-9]{2}$/.test(s) && airlineName(s)) return s;
    if (/^[A-Z]{3}$/.test(s) && c.airlines[s]) return c.airlines[s];
    const inside = /\(\s*([A-Z0-9]{2})(?:\s*\/\s*[A-Z]{3})?\s*\)/.exec(s)?.[1];
    return inside || byName(s);
  };
  const names = new Map();
  const byName = (s) => {
    if (s.length < 4) return null;
    if (!names.size) for (const code of Object.values(c.airlines)) airlineName(code) && !names.has(airlineName(code).toLowerCase()) && names.set(airlineName(code).toLowerCase(), code);
    return names.get(s.toLowerCase()) || names.get(s.toLowerCase().replace(/\s+(airlines?|airways|air lines)$/, "")) || null;
  };
  const rows = readTable(text);
  const u = understand(rows, { place: (v) => (place(v) || stop(v) ? 1 : 0), airline: (v) => !!carrier(v) });
  const { at, body } = u;
  const use = order || u.order || "dmy";
  const cell = (r, k) => (at[k] == null ? "" : r[at[k]] || "");
  const left = [];
  const draft = [];
  body.forEach((r, i) => {
    const row = i + u.head + 2;
    const skip = (why) => void left.push({ row, why });
    const way = ROUTE.exec(cell(r, "route"));
    const [f, t] = [way?.[1] || cell(r, "from"), way?.[2] || cell(r, "to")];
    const raw = cell(r, "number").toUpperCase().replace(/[\s-]+/g, "");
    const rail = /^\d{5}$/.test(raw); // (no flight has five)
    const [from, to] = rail ? [stop(f), stop(t)] : [place(f), place(t)];
    if (!f && !t && !raw) return;
    const day = readDay(cell(r, "date"), use) || readDay(cell(r, "depPlan"), use) || readDay(cell(r, "depReal"), use);
    if (!day) return skip("no day it could read");
    if (rail && (!from || !to) && severalStations(!from ? f : t)) return skip(`${!from ? f : t} has several stations: write which one, by its name or code`);
    if (!from || !to) return skip(`no place called ${!from ? f || "(empty)" : t || "(empty)"}`);
    if (from.code === to.code) return skip("starts and ends in one place");
    let no = raw;
    if (!rail) {
      const m = /^(?=.?[A-Z])([A-Z0-9]{2}|[A-Z]{3})(\d{1,4})[A-Z]?$/.exec(raw);
      const by = carrier(cell(r, "airline"));
      const digits = (/^\d{1,4}$/.test(raw) ? raw : m?.[2] || "").replace(/^0+(?=\d)/, "");
      const code = m && !/^\d{1,4}$/.test(raw) ? (m[1].length === 3 ? c.airlines[m[1]] : m[1]) : by;
      if (!digits || !code) return skip("no flight number");
      no = `${code}${digits}`;
    }
    draft.push({ row, r, rail, no, from, to, day, cancelled: yes(cell(r, "cancelled")) || off_(cell(r, "status")), diverted: place(cell(r, "diverted"))?.code || null });
  });

  /* A clock with no zone: nearly always each airport's own. An app that writes one zone for both gives
     itself away, because then the flights are hours too long or too short for how far they go. */
  const zoneOf = (code) => c.tz.get(code) || "UTC";
  const far = (d) => (geo[d.from.code] && geo[d.to.code] ? kmBetween({ lat: geo[d.from.code][0], lon: geo[d.from.code][1] }, { lat: geo[d.to.code][0], lon: geo[d.to.code][1] }) : null);
  /** About how long a train takes that far, in minutes; NaN when a station's place isn't known. */
  const railTime = (d) => {
    const [a, b] = [stationGeo()[d.from.code], stationGeo()[d.to.code]];
    return a && b ? ((kmBetween({ lat: a[0], lon: a[1] }, { lat: b[0], lon: b[1] }) * 1.3) / 62) * 60 : NaN;
  };
  const at_ = (d, key, tz, after = null, near = null) => {
    const v = cell(d.r, key);
    const [on, time] = [readDay(v, use), readTime(v)];
    if (!time) return null;
    if (on?.zone != null) return moment(on.date, time, "UTC") - on.zone * 60000;
    if (on || after == null) return moment(on?.date || d.day.date, time, tz);
    // A time with no day of its own: the day that makes sense of it. What happened is near what was planned;
    // an arrival is about as long after leaving as that far takes. When two days would do, neither is said.
    const want = near != null ? near : after + (d.rail ? railTime(d) : about(far(d) || 0)) * 60000;
    if (!Number.isFinite(want)) return null;
    const days = [-1, 0, 1, 2, 3].map((n) => moment(addDay(d.day.date, n), time, tz)).filter((t) => near != null || t > after).sort((a, b) => Math.abs(a - want) - Math.abs(b - want));
    if (near == null && d.rail && days[1] != null && Math.abs(days[1] - want) - Math.abs(days[0] - want) < 5 * 3600000) return null;
    return days[0] ?? null;
  };
  const guess = (mode) => (d, end) => (d.rail ? IST : mode === "utc" ? "UTC" : mode === "start" ? zoneOf(d.from.code) : zoneOf(d[end].code));
  const off = (mode) => {
    const z = guess(mode);
    const misses = draft.filter((d) => !d.rail && zoneOf(d.from.code) !== zoneOf(d.to.code)).flatMap((d) => {
      const dep = at_(d, "depPlan", z(d, "from")) ?? at_(d, "depReal", z(d, "from"));
      const arr = at_(d, "arrPlan", z(d, "to"), dep) ?? at_(d, "arrReal", z(d, "to"), dep);
      const km = far(d);
      return dep != null && arr != null && km ? [Math.abs((arr - dep) / 60000 - about(km))] : [];
    });
    return misses.length ? misses.sort((a, b) => a - b)[misses.length >> 1] : 0;
  };
  const best = ["own", "utc", "start"].map((m) => [off(m), m]).sort((a, b) => a[0] - b[0]);
  const zone = guess(off("own") <= best[0][0] + 25 ? "own" : best[0][1]);

  const here = loadJourneys();
  const mine = new Set(here.map(tripKey));
  const rowOf = new Map();
  const trips = draft.flatMap((d) => {
    const iso = (t) => (t == null ? null : new Date(t).toISOString());
    const [za, zb] = [zone(d, "from"), zone(d, "to")];
    const [tzA, tzB] = d.rail ? [IST, IST] : [zoneOf(d.from.code), zoneOf(d.to.code)];
    const plan = at_(d, "depPlan", za);
    const went = at_(d, "depReal", za, plan, plan);
    const due = at_(d, "arrPlan", zb, plan ?? went);
    const got = d.diverted ? null : at_(d, "arrReal", zb, went ?? plan, due);
    const dep = plan ?? went;
    const arr = due ?? got;
    const seat = cell(d.r, "seat").toUpperCase().replace(/\s+/g, "") || null;
    const extra = { seat, cls: cell(d.r, "cls").slice(0, 24) || null, notes: [d.diverted ? `Diverted to ${d.diverted}` : null, cell(d.r, "notes").slice(0, 500)].filter(Boolean).join(". ") || null, ...(d.cancelled ? { lastSeen: { cancelled: true } } : {}) };
    const km = d.rail ? null : Math.round(far(d) || 0) || null;
    const plane = d.rail ? null : { reg: REG.test(cell(d.r, "reg").toUpperCase()) ? cell(d.r, "reg").toUpperCase() : null, model: cell(d.r, "plane").slice(0, 40) || null };
    let j;
    if (d.rail) {
      if (dep == null) return left.push({ row: d.row, why: "no time it left" }), [];
      j = { no: d.no, name: "", startDate: d.day.date, from: { code: d.from.code, name: d.from.name }, to: { code: d.to.code, name: d.to.name }, dep: iso(dep), arr: iso(arr), depTz: IST, arrTz: IST, schedMin: arr > dep ? Math.round((arr - dep) / 60000) : null, ...extra, coach: cell(d.r, "coach").toUpperCase() || null, pnr: /^\d{10}$/.test(cell(d.r, "pnr")) ? cell(d.r, "pnr") : null };
    } else {
      const name = (code) => airportByCode(code)?.name || code;
      const base = { name: airlineName(d.no.slice(0, 2), d.day.date), km, ...extra, aircraft: plane.model, bookingCode: cell(d.r, "pnr").toUpperCase() || null };
      const leg = { flight: d.no, date: d.day.date, from: d.from.code, to: d.to.code };
      j = passJourney(leg, { ...base, from: name(d.from.code), to: name(d.to.code) });
      if (dep != null && (arr == null || arr > dep)) {
        const { noTimes: _, ...timed } = j;
        // (its day is the day it left there, whatever zone the file was in)
        j = { ...timed, startDate: dtf("en-CA", { timeZone: tzA }).format(new Date(dep)), dep: iso(dep), arr: iso(arr), depTz: tzA, arrTz: tzB, schedMin: arr ? Math.round((arr - dep) / 60000) : null };
        const late = (a, b) => (a != null && b != null ? Math.round((a - b) / 60000) : null);
        if (!d.cancelled && (plan != null || due != null) && (went != null || got != null))
          j = flownOn(j, { out: { sched: iso(plan), actual: iso(went) }, off: { actual: iso(at_(d, "offReal", za, went ?? plan, went ?? plan)) }, on: { actual: iso(d.diverted ? null : at_(d, "onReal", zb, went ?? plan, got ?? due)) }, in: { sched: iso(due), actual: iso(got) }, depDelay: late(went, plan), arrDelay: late(got, due) });
      }
    }
    // Boarded after midnight, a train's day here is the day its run began: the saved trip knows it
    const was = d.rail ? here.find((x) => x.no === j.no && x.from.code === j.from.code && x.to.code === j.to.code && !x.for && Math.abs(Date.parse(x.dep) - dep) < 6 * 3600000) : null;
    if (was) j.startDate = was.startDate;
    const key = tripKey(j);
    if (rowOf.has(key)) return left.push({ row: d.row, why: `the same trip as row ${rowOf.get(key)}` }), [];
    rowOf.set(key, d.row);
    return [{ j, plane, saved: mine.has(key), row: d.row }];
  });
  return { trips, left: left.sort((a, b) => a.row - b.row), doubt: !order && u.order === null, order: use, at, flights: trips.filter((t) => t.j.kind === "flight").length, trains: trips.filter((t) => t.j.kind !== "flight").length };
}

/** Save them. What this phone already knows about a trip wins; the file fills the gaps. → { added, filled, full } */
export function keepTrips(list) {
  let kept = [];
  const one = (t) => (addJourney(t.j, { keepMine: true }) ? kept.push(t) : 0);
  // All at once; when they don't all fit, one at a time, so what does fit is kept and counted as it is
  const all = together(() => list.forEach(one));
  if (!all) {
    kept = [];
    list.every(one);
  }
  const planes = kept.filter((t) => t.plane?.reg || t.plane?.model).map((t) => ({ no: t.j.no, date: t.j.startDate, plane: t.plane }));
  if (planes.length) keepPlanes(planes);
  return { added: kept.filter((t) => !t.saved).length, filled: kept.filter((t) => t.saved).length, full: kept.length < list.length };
}
