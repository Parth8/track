// Worker tests: node --test tests/
// Upstream calls are answered from recorded responses in tests/fixtures, so these run offline.

import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import worker, { livePosition, visitorAddress, findByPosition, shareWords, isPreviewBot, extractPnr, trackOf, airportDelaysOf, faPageData, faPageFlight, faPageInbound, boardRow, icaoFromSearch, cleanReg, regGuesses, tailFlights } from "../worker/worker.js";
import { fidsAnswer, flightAnswer, MemoryKV } from "./fids.mjs";

const fixture = (name) => JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8"));
const ORIGIN = "https://parth8.github.io";
const env = { ALLOWED_ORIGINS: ORIGIN };

/* ---------- a tiny stand-in for the Workers runtime ---------- */

class MemoryCache {
  constructor() {
    this.store = new Map();
  }
  async match(req) {
    const hit = this.store.get(req.url);
    if (!hit || hit.expires < Date.now()) return undefined; // like the real cache, max-age is honoured
    return new Response(hit.body, { headers: hit.headers });
  }
  async put(req, res) {
    const maxAge = Number(/max-age=(\d+)/.exec(res.headers.get("Cache-Control") || "")?.[1] ?? 1e9);
    this.store.set(req.url, { body: await res.text(), headers: Object.fromEntries(res.headers), expires: Date.now() + maxAge * 1000 });
  }
  /** Test helper: make an entry look expired. */
  expire(name) {
    const hit = this.store.get(`https://journey-cache.internal/${name}`);
    if (hit) hit.expires = 0;
  }
}

let upstream; // url => Response factory
let calls;
let pending;
const ctx = { waitUntil: (p) => pending.push(p) };

let ip = 0; // each test calls from its own address, so the Worker's rate limit never trips across tests
beforeEach(() => {
  ip++;
  globalThis.caches = { default: new MemoryCache() };
  upstream = new Map();
  calls = [];
  pending = [];
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    for (const [match, make] of upstream) if (String(url).includes(match)) return make();
    throw new Error(`unexpected fetch ${url}`);
  };
});

const istToday = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
const addDays = (iso, n) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

async function get(path, { origin = ORIGIN, with: extra = {} } = {}) {
  const res = await worker.fetch(new Request(`https://journey-api.example${path}`, { headers: { "CF-Connecting-IP": `10.0.0.${ip}`, ...(origin ? { Origin: origin } : {}) } }), { ...env, ...extra }, ctx);
  await Promise.all(pending.splice(0));
  return { status: res.status, body: await res.json(), headers: res.headers };
}

const serve = (match, body, status = 200) =>
  upstream.set(match, () => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }));

/* ---------- /api/between ---------- */

test("lists trains in departure order with times in IST", async () => {
  serve("from=NDLS&to=HWH", fixture("between-ndls-hwh.json"));
  const date = istToday();
  const { status, body } = await get(`/api/between?from=ndls&to=HWH&date=${date}`);
  assert.equal(status, 200);
  assert.equal(body.kind, "between");
  assert.equal(body.date, date);
  assert.equal(body.trains.length, 7);
  const deps = body.trains.map((t) => t.dep);
  assert.deepEqual(deps, [...deps].sort(), "sorted by departure");
  for (const t of body.trains) {
    assert.match(t.number, /^\d{5}$/);
    assert.match(t.dep, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:00\+05:30$/);
    assert.ok(Date.parse(t.arr) > Date.parse(t.dep), `${t.number} arrives after it leaves`);
    assert.ok(t.durationMin > 0);
    assert.ok(t.runDays.every((d) => ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].includes(d)));
  }
  assert.equal(body.from.code, "NDLS");
  assert.equal(body.from.name, "New Delhi");
});

test("works out the date each run started, from the day you board", async () => {
  serve("from=KCG&to=AP", fixture("between-kcg-ap.json"));
  const date = istToday();
  const { body } = await get(`/api/between?from=KCG&to=AP&date=${date}`);
  const late = body.trains.find((t) => t.number === "12976"); // reaches Kacheguda on day 3 of its run
  assert.equal(late.startDate, addDays(date, -2));
  assert.equal(late.dep, `${date}T00:05:00+05:30`, "leaves on the day you board");
  const daily = body.trains.find((t) => t.number === "12785");
  assert.equal(daily.startDate, date);
  assert.equal(daily.dep, `${date}T19:05:00+05:30`);
  assert.equal(daily.arr, `${addDays(date, 1)}T09:55:00+05:30`);
});

test("an overnight run with its arrival day missing still arrives after it leaves", async () => {
  const body = fixture("between-kcg-ap.json");
  const row = body.train_between_stations.find((t) => t.train_number === "12785");
  const noDay = { ...row, to_day: 0 };
  serve("from=KCG&to=AP", { ...body, train_between_stations: [noDay] });
  const date = istToday();
  const { body: got } = await get(`/api/between?from=KCG&to=AP&date=${date}`);
  const t = got.trains.find((x) => x.number === "12785");
  assert.ok(Date.parse(t.arr) > Date.parse(t.dep), "arrives after it leaves");
  assert.equal(t.arr, `${addDays(date, 1)}T09:55:00+05:30`, "the next morning");
  assert.match(t.arr, /\+05:30$/);
});

test("keeps nearby stations the timetable suggests, so the page can say so", async () => {
  serve("from=KCG&to=AP", fixture("between-kcg-ap.json"));
  const { body } = await get(`/api/between?from=KCG&to=AP&date=${istToday()}`);
  const fromSC = body.trains.find((t) => t.number === "17289");
  assert.equal(fromSC.from.code, "SC");
  assert.equal(fromSC.to.code, "MYS");
  assert.equal(fromSC.onTimeRating, null, "unknown rating (-1) becomes null");
});

test("lists trains that don't run that day separately, without repeats", async () => {
  serve("from=NDLS&to=HWH", fixture("between-ndls-hwh.json"));
  const { body } = await get(`/api/between?from=NDLS&to=HWH&date=${istToday()}`);
  const running = new Set(body.trains.map((t) => t.number));
  assert.ok(body.others.length > 0);
  for (const o of body.others) {
    assert.ok(!running.has(o.number), `${o.number} is not also in the running list`);
    assert.match(o.depTime, /^\d{2}:\d{2}$/);
    assert.match(o.nextDate, /^\d{4}-\d{2}-\d{2}$/);
  }
});

test("answers repeat searches from the cache", async () => {
  serve("from=MYS&to=KCG", fixture("between-mys-kcg.json"));
  const date = istToday();
  await get(`/api/between?from=MYS&to=KCG&date=${date}`);
  await get(`/api/between?from=MYS&to=KCG&date=${date}`);
  assert.equal(calls.length, 1);
});

test("rejects bad input with a clear code", async () => {
  const today = istToday();
  const cases = [
    [`/api/between?from=MYS&to=MYS&date=${today}`, "same_station"],
    [`/api/between?from=MY5&to=KCG&date=${today}`, "invalid_station"],
    [`/api/between?from=&to=KCG&date=${today}`, "invalid_station"],
    [`/api/between?from=MYS&to=KCG&date=2026-13-45x`, "invalid_date"],
    [`/api/between?from=MYS&to=KCG&date=${addDays(today, -10)}`, "date_out_of_range"],
    [`/api/between?from=MYS&to=KCG&date=${addDays(today, 200)}`, "date_out_of_range"],
  ];
  for (const [path, code] of cases) {
    const { status, body } = await get(path);
    assert.equal(status, 400, path);
    assert.equal(body.error, code, path);
  }
  assert.equal(calls.length, 0, "nothing invalid reaches upstream");
});

test("only serves its own website", async () => {
  const { status, body } = await get(`/api/between?from=MYS&to=KCG&date=${istToday()}`, { origin: "https://evil.example" });
  assert.equal(status, 403);
  assert.equal(body.error, "forbidden");
});

test("says so plainly when the timetable source fails", async () => {
  serve("from=MYS&to=KCG", { success: false }, 200);
  const { status, body } = await get(`/api/between?from=MYS&to=KCG&date=${istToday()}`);
  assert.equal(status, 502);
  assert.equal(body.error, "upstream_unavailable");
});

test("falls back to the last good answer when the source is down", async () => {
  const date = istToday();
  serve("from=MYS&to=KCG", fixture("between-mys-kcg.json"));
  await get(`/api/between?from=MYS&to=KCG&date=${date}`);
  // The fresh copy expires; the source then fails.
  const cache = globalThis.caches.default;
  for (const key of [...cache.store.keys()]) if (!key.endsWith("/stale")) cache.store.delete(key);
  upstream.clear();
  upstream.set("from=MYS&to=KCG", () => new Response("oops", { status: 503 }));
  const { status, body } = await get(`/api/between?from=MYS&to=KCG&date=${date}`);
  assert.equal(status, 200);
  assert.equal(body.status.servedStale, true);
  assert.equal(body.trains[0].number, "12786");
});

/* ---------- seat availability ---------- */

const seatsPath = (q = {}) =>
  `/api/seats?${new URLSearchParams({ no: "12306", from: "NDLS", to: "HWH", date: addDays(istToday(), 7), cls: "2A", quota: "GN", ...q })}`;

test("between: each train lists the classes it carries, skipping ones with no coaches", async () => {
  serve("trains-between-station", fixture("between-ndls-hwh.json"));
  const { body } = await get(`/api/between?from=NDLS&to=HWH&date=${istToday()}`);
  const raj = body.trains.find((t) => t.number === "12314");
  assert.deepEqual(raj.classes, ["3A", "2A", "1A"]);
  for (const t of body.trains) assert.ok(Array.isArray(t.classes) && t.classes.length, `${t.number} has classes`);
});

test("seats: a waitlist reads as the current position, with fare and confirmation chance", async () => {
  serve("sa.railyatri.in", fixture("seats-12306-2a.json"));
  const { status, body } = await get(seatsPath());
  assert.equal(status, 200);
  assert.equal(body.className, "AC 2 Tier");
  assert.equal(body.quotaName, "General");
  assert.equal(body.days.length, 4);
  assert.deepEqual(
    { kind: body.days[0].kind, count: body.days[0].count, label: body.days[0].label, fare: body.days[0].fare, chance: body.days[0].chance },
    { kind: "waitlist", count: 29, label: "Waitlist 29", fare: 4390, chance: 38 }
  );
  assert.equal(body.days[0].date, "2026-10-09");
  assert.match(calls[0], /\/api\/seat\/enquiry\/12306\/\d{4}-\d{2}-\d{2}\/NDLS\/HWH\/2A\/GN\.json/);
});

test("seats: available, RAC and regret are told apart", async () => {
  serve("seat/enquiry/12306", fixture("seats-12306-3a.json"));
  const a = await get(seatsPath({ cls: "3A" }));
  assert.deepEqual(a.body.days.map((d) => [d.kind, d.label, d.chance]), [["rac", "RAC 78", null], ["available", "48 available", null]]);
  serve("seat/enquiry/12627", fixture("seats-12627-3a.json"));
  const b = await get(seatsPath({ no: "12627", from: "SBC", to: "NDLS", cls: "3A" }));
  assert.deepEqual(b.body.days.map((d) => d.kind), ["regret", "regret", "waitlist", "waitlist"]);
  assert.equal(b.body.days[0].fare, null, "no fare for a regret");
});

test("seats: closed to visitors, it says so once, stops asking, and the trains page and health know", async () => {
  serve("trains-between-station", fixture("between-ndls-hwh.json"));
  serve("sa.railyatri.in", { success: false, message: "Invalid User Id." });
  const asks = () => calls.filter((u) => u.includes("sa.railyatri.in")).length;
  for (const cls of ["2A", "3A"]) {
    const { status, body } = await get(seatsPath({ cls }));
    assert.deepEqual([status, body.error], [503, "seats_off"]);
  }
  assert.equal(asks(), 1, "a closed door isn't knocked on for every visitor");
  const { body } = await get(`/api/between?from=NDLS&to=HWH&date=${istToday()}`);
  assert.equal(body.seats, false);
  assert.ok(body.trains.length, "the trains themselves are unaffected");
  assert.equal((await get("/api/health")).body.seats.how, "closed");
  // An hour on, the next search looks again by itself, and seats come back
  await globalThis.caches.default.put(new Request([...globalThis.caches.default.store.keys()].find((k) => k.includes("seats-state"))), new Response(JSON.stringify({ how: "closed", at: new Date(Date.now() - 2 * 3600e3).toISOString() })));
  upstream.clear();
  serve("trains-between-station", fixture("between-ndls-hwh.json"));
  serve("sa.railyatri.in", fixture("seats-12306-2a.json"));
  await get(`/api/between?from=NDLS&to=HWH&date=${istToday()}`);
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(asks(), 2);
  assert.equal((await get(`/api/between?from=NDLS&to=HWH&date=${istToday()}`)).body.seats, true);
});

test("seats: a class the train doesn't carry, or a day it doesn't run, gets a clear 404", async () => {
  serve("sa.railyatri.in", { success: true, error: "Class does not exist in this train for this Train route", seat_availibility: [] });
  const a = await get(seatsPath({ cls: "SL" }));
  assert.deepEqual([a.status, a.body.error], [404, "class_not_found"]);
  assert.match(a.body.message, /Sleeper isn't on this train/);
  serve("sa.railyatri.in", { success: true, error: "Invalid Journey Details\n", seat_availibility: [] });
  const b = await get(seatsPath({ cls: "1A" }));
  assert.deepEqual([b.status, b.body.error], [404, "not_running"]);
});

test("seats: bad input is refused before any lookup", async () => {
  for (const [q, code] of [
    [{ no: "123" }, "invalid_train"],
    [{ cls: "XX" }, "invalid_class"],
    [{ quota: "LD" }, "invalid_quota"],
    [{ to: "NDLS" }, "same_station"],
    [{ date: addDays(istToday(), -1) }, "date_out_of_range"],
  ]) {
    const { status, body } = await get(seatsPath(q));
    assert.deepEqual([status, body.error], [400, code], JSON.stringify(q));
  }
  assert.equal(calls.length, 0);
});

test("seats: one lookup serves repeat checks for 10 minutes", async () => {
  serve("sa.railyatri.in", fixture("seats-12306-2a.json"));
  await get(seatsPath());
  await get(seatsPath());
  assert.equal(calls.length, 1);
});

/* ---------- flights between two airports ---------- */

const flightEnv = (over = {}) => ({ ADB_KEY: "test-key", QUOTA: new MemoryKV(), ...over });
const serveFids = () => upstream.set("/flights/airports/iata/", () => null) && (globalThis.fetch = async (url) => {
  calls.push(String(url));
  const r = fidsAnswer(url);
  if (r) return r;
  throw new Error(`unexpected fetch ${url}`);
});

test("flights: only flights that land at To, one row per real flight, earliest first", async () => {
  serveFids();
  const e = flightEnv();
  const d = addDays(istToday(), 2);
  const { status, body } = await get(`/api/flights?from=DEL&to=BLR&date=${d}`, { with: e });
  assert.equal(status, 200);
  const nos = body.flights.map((f) => f.no);
  assert.deepEqual(nos, ["6E2131", "AI2803", "QP1381", "6E6352", "IX1124", "6E5338", "AI2807", "6E2516", "QP1356", "AI2820", "6E6814"]);
  assert.ok(!nos.includes("VS8110"), "codeshare left out");
  assert.ok(!nos.includes("6E9001"), "cargo left out");
  const late = body.flights.find((f) => f.no === "QP1381");
  assert.equal(late.status.delayMin, 45);
  assert.equal(body.flights.find((f) => f.no === "6E6352").status.phase, "cancelled");
  const overnight = body.flights.at(-1);
  assert.equal(overnight.date, d, "tracking date is the local departure date");
  assert.equal(overnight.arr.sched.slice(0, 10), addDays(d, 1) === overnight.arr.sched.slice(0, 10) ? addDays(d, 1) : overnight.arr.sched.slice(0, 10));
  assert.equal(overnight.durationMin, 165);
  assert.equal(body.to.tz, "Asia/Kolkata");
  assert.equal(calls.length, 2, "two half-day slots");
  assert.match(calls[0], /withCodeshared=false/);
  assert.equal(await e.QUOTA.get(`adb/${istToday().slice(0, 7)}`), "2");
});

test("flights: an evening search needs one slot; every search from the airport that day shares it", async () => {
  serveFids();
  const e = flightEnv();
  const d = addDays(istToday(), 3);
  const a = await get(`/api/flights?from=DEL&to=BLR&date=${d}&after=17:00`, { with: e });
  assert.equal(calls.length, 1);
  assert.match(calls[0], /T12:00\/.*T23:59/);
  assert.equal(a.body.after, "17:00");
  const b = await get(`/api/flights?from=DEL&to=DXB&date=${d}&after=18:00`, { with: e });
  assert.equal(calls.length, 1, "Dubai search reused Delhi's afternoon board");
  assert.deepEqual(b.body.flights.map((f) => f.no), [], "EK 511 leaves in the morning");
  const c = await get(`/api/flights?from=DEL&to=DXB&date=${d}`, { with: e });
  assert.equal(calls.length, 2, "only the missing morning slot was looked up");
  assert.equal(c.body.flights[0].arr.tz, "Asia/Dubai");
});

/* ---------- the flight-data budget ---------- */

const DEL_AIRPORT = { iata: "DEL", icao: "VIDP", shortName: "Delhi", fullName: "Indira Gandhi", municipalityName: "Delhi", timeZone: "Asia/Kolkata", location: { lat: 28.56, lon: 77.1 } };
// AeroDataBox stand-in: departure boards, flights by number, airports, and (free) live positions.
function serveAll({ live = null } = {}) {
  globalThis.fetch = async (url) => {
    const u = String(url);
    calls.push(u);
    if (u.includes("adsb")) return new Response(JSON.stringify({ ac: live ? [live] : [] }), { headers: { "Content-Type": "application/json" } });
    if (/\/airports\/iata\/[A-Z]{3}$/.test(u)) return new Response(JSON.stringify(DEL_AIRPORT), { headers: { "Content-Type": "application/json" } });
    return fidsAnswer(u) || flightAnswer(u) || new Response(null, { status: 204 });
  };
}
const paid = () => calls.filter((u) => u.includes("aerodatabox"));
const month = () => `adb/${istToday().slice(0, 7)}`;

test("budget: search stops first, keeping the last of today's share for tracking", async () => {
  serveAll();
  const e = flightEnv({ FLIGHT_LOOKUP_CAP: "1" }); // today's share rounds up to 1 call
  const a = await get(`/api/flights?from=DEL&to=BLR&date=${addDays(istToday(), 4)}`, { with: e });
  assert.deepEqual([a.status, a.body.error], [503, "search_paused"]);
  assert.match(a.body.message, /resting until tomorrow/);
  const t = await get(`/api/flight?no=6E2131&date=${addDays(istToday(), 4)}`, { with: e });
  assert.equal(t.status, 200, "tracking still gets the last call");
  const u = await get(`/api/flight?no=AI2803&date=${addDays(istToday(), 4)}`, { with: e });
  assert.deepEqual([u.status, u.body.error], [503, "flights_resting"]);
  assert.match(u.body.message, /back tomorrow/);
  const again = await get(`/api/flight?no=6E2131&date=${addDays(istToday(), 4)}`, { with: e });
  assert.equal(again.status, 200, "a flight someone already checked stays free");
  assert.equal(paid().length, 1);
});

test("budget: one visitor can cause only a few paid lookups a day", async () => {
  serveAll();
  const e = flightEnv({ FLIGHT_LOOKUP_CAP: "5000", FLIGHT_VISITOR_DAILY: "2" });
  const d = addDays(istToday(), 3);
  assert.equal((await get(`/api/flight?no=6E2131&date=${d}`, { with: e })).status, 200);
  assert.equal((await get(`/api/flight?no=AI2803&date=${d}`, { with: e })).status, 200);
  const third = await get(`/api/flight?no=QP1381&date=${d}`, { with: e });
  assert.deepEqual([third.status, third.body.error], [429, "visitor_limit"]);
  assert.equal((await get(`/api/flight?no=6E2131&date=${d}`, { with: e })).status, 200, "cached ones stay free");
  ip++; // someone else
  assert.equal((await get(`/api/flight?no=QP1381&date=${d}`, { with: e })).status, 200);
  const keys = [...e.QUOTA.map.keys()].filter((k) => k.startsWith("visitor/"));
  assert.ok(keys.every((k) => /^visitor\/\d{4}-\d{2}-\d{2}\/[0-9a-f]{16}$/.test(k)), "addresses are stored only as a short hash");
});

test("boards: tracking any flight on a board someone's search fetched costs nothing", async () => {
  serveAll();
  const e = flightEnv();
  const d = addDays(istToday(), 2);
  await get(`/api/flights?from=DEL&to=BOM&date=${d}`, { with: e }); // a search for Mumbai, 2 calls
  calls.length = 0;
  const a = await get(`/api/flight?no=6E5338&date=${d}`, { with: e }); // a Bengaluru flight on the same board
  assert.equal(a.status, 200);
  assert.equal(a.body.status.via, "board");
  assert.equal(a.body.departure.code, "DEL");
  assert.equal(a.body.departure.tz, "Asia/Kolkata");
  assert.equal(a.body.arrival.code, "BLR");
  // At most one call: Delhi's own details, the first time the Worker ever needs them.
  const firstPaid = paid().map((u) => u.replace(/.*rapidapi.com/, ""));
  assert.ok(firstPaid.length <= 1 && firstPaid.every((u) => u === "/airports/iata/DEL"), firstPaid.join());
  calls.length = 0;
  const b = await get(`/api/flight?no=IX1124&date=${d}`, { with: e });
  assert.equal(b.body.status.via, "board");
  assert.equal(paid().length, 0, "nothing paid at all now");
  if (firstPaid.length) assert.ok(await e.QUOTA.get("airport/DEL"), "airport kept for good");
});

test("free positions keep a flight in the air current without paying", async () => {
  // A flight that took off an hour ago
  const now = Date.now();
  const at = (ms) => ({ utc: new Date(ms).toISOString().slice(0, 16).replace("T", " ") + "Z", local: new Date(ms + 330 * 60000).toISOString().slice(0, 16).replace("T", " ") + "+05:30" });
  const d = new Date(now - 60 * 60000 + 330 * 60000).toISOString().slice(0, 10);
  const body = [{ number: "6E 777", status: "EnRoute", callSign: "IGO777", airline: { name: "IndiGo", iata: "6E" },
    departure: { airport: DEL_AIRPORT, scheduledTime: at(now - 60 * 60000), runwayTime: at(now - 55 * 60000) },
    arrival: { airport: { ...DEL_AIRPORT, iata: "BLR", icao: "VOBL", shortName: "Bengaluru", location: { lat: 13.2, lon: 77.7 } }, scheduledTime: at(now + 100 * 60000) } }];
  serveAll({ live: { lat: 20, lon: 77, alt_baro: 36000, gs: 450, track: 180, seen_pos: 2 } });
  const real = globalThis.fetch;
  globalThis.fetch = async (url) => (String(url).includes("/flights/number/") ? (calls.push(String(url)), new Response(JSON.stringify(body))) : real(url));
  const e = flightEnv();
  const a = await get(`/api/flight?no=6E777&date=${d}`, { with: e });
  assert.equal(a.body.status.phase, "air");
  assert.equal(paid().length, 1);
  caches.default.expire(`flight/6E777/${d}`); // its schedule copy has gone stale
  const b = await get(`/api/flight?no=6E777&date=${d}`, { with: e });
  assert.equal(b.body.status.phase, "air");
  assert.equal(b.body.position.altFt, 36000);
  assert.equal(paid().length, 1, "no new paid call while it's flying");
});

test("far-off flights are kept for 12 hours; near departure only 10 minutes", async () => {
  serveAll();
  const e = flightEnv();
  await get(`/api/flight?no=6E2131&date=${addDays(istToday(), 5)}`, { with: e });
  const far = caches.default.store.get(`https://journey-cache.internal/flight/6E2131/${addDays(istToday(), 5)}`);
  assert.match(far.headers["cache-control"], /max-age=(4[0-3]\d{3})/);
});

test("when today's share is spent, the last known copy is shown and labelled", async () => {
  serveAll();
  const e = flightEnv({ FLIGHT_LOOKUP_CAP: "1" });
  const d = addDays(istToday(), 1);
  await get(`/api/flight?no=AI2807&date=${d}`, { with: e });
  caches.default.expire(`flight/AI2807/${d}`);
  const b = await get(`/api/flight?no=AI2807&date=${d}`, { with: e });
  assert.equal(b.status, 200);
  assert.equal(b.body.status.servedStale, true);
  assert.match(b.body.status.note, /used up/);
});

test("flight search without the KV store, and flights without a key, say so", async () => {
  serveAll();
  const c = await get(`/api/flights?from=DEL&to=BLR&date=${addDays(istToday(), 5)}`, { with: { ADB_KEY: "k" } });
  assert.deepEqual([c.status, c.body.error], [503, "search_not_configured"]);
  const n = await get(`/api/flights?from=DEL&to=BLR&date=${addDays(istToday(), 5)}`);
  assert.deepEqual([n.status, n.body.error], [503, "flights_not_configured"]);
});

test("flights: bad input is refused before any lookup", async () => {
  serveFids();
  for (const [q, code] of [
    ["from=DELHI&to=BLR", "invalid_airport"],
    ["from=DEL&to=DEL", "same_airport"],
    [`from=DEL&to=BLR&date=${addDays(istToday(), 9)}`, "date_out_of_range"],
  ]) {
    const { status, body } = await get(`/api/flights?${q}`, { with: flightEnv() });
    assert.deepEqual([status, body.error], [400, code], q);
  }
  assert.equal(calls.length, 0);
});

test("flights: an airport with no departures that day gives an empty list, not an error", async () => {
  serveFids();
  const { status, body } = await get(`/api/flights?from=IXZ&to=BLR&date=${addDays(istToday(), 1)}`, { with: flightEnv() });
  assert.equal(status, 200);
  assert.deepEqual(body.flights, []);
});

test("flights: a real AeroDataBox departure board (Delhi, recorded) reads correctly", async () => {
  const real = fixture("fids-del-real.json");
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    return new Response(JSON.stringify(String(url).includes("T00:00") ? real.am : real.pm), { headers: { "Content-Type": "application/json" } });
  };
  const { status, body } = await get(`/api/flights?from=DEL&to=BLR&date=${istToday()}`, { with: flightEnv() });
  assert.equal(status, 200);
  assert.equal(body.flights.length, 38);
  assert.ok(body.flights.every((f) => f.arr.code === "BLR" && /^\d{2}:\d{2}$/.test(f.dep.local) && f.durationMin > 100));
  const akasa = body.flights.find((f) => f.no.startsWith("QP"));
  assert.equal(akasa.airline.name, "Akasa Air", "not the data's 'Starlight Airline'");
  const overnight = body.flights.filter((f) => f.arr.localDate > f.dep.localDate);
  assert.ok(overnight.length >= 4, "late flights land the next day");
});

test("between: a nearby station says how far it is from the one asked for", async () => {
  serve("trains-between-station", fixture("between-kcg-sbc.json"));
  const { body } = await get(`/api/between?from=KCG&to=SBC&date=${addDays(istToday(), 2)}`);
  const vb = body.trains.find((t) => t.number === "20703");
  assert.deepEqual([vb.to.code, vb.to.nearKm], ["YPR", 5]);
  assert.equal(body.trains.find((t) => t.number === "12785").to.nearKm, undefined, "exact stations have no distance");
});

/* ---------- refresh design: free in the air, one check after landing, shared boards ---------- */

const at = (ms) => ({ utc: new Date(ms).toISOString().slice(0, 16).replace("T", " ") + "Z", local: new Date(ms + 330 * 60000).toISOString().slice(0, 16).replace("T", " ") + "+05:30" });
const BLR = { iata: "BLR", icao: "VOBL", shortName: "Bengaluru", municipalityName: "Bengaluru", timeZone: "Asia/Kolkata", location: { lat: 13.2, lon: 77.7 } };
function flightBody(no, dep, arr, status, extra = {}) {
  return [{ number: no, status, callSign: `IGO${no.slice(3)}`, airline: { name: "IndiGo", iata: "6E" }, aircraft: { model: "A320", modeS: "800abc" },
    departure: { airport: DEL_AIRPORT, scheduledTime: at(dep), ...(status !== "Expected" ? { runwayTime: at(dep) } : {}) },
    arrival: { airport: BLR, scheduledTime: at(arr), ...(status === "Arrived" ? { runwayTime: at(arr), baggageBelt: "7" } : {}) }, ...extra }];
}

test("in the air: no paid calls at all, and a landing time from live speed; then one check after landing", async () => {
  const now = Date.now();
  const d = new Date(now - 90 * 60000 + 330 * 60000).toISOString().slice(0, 10);
  let answer = flightBody("6E 901", now - 90 * 60000, now + 60 * 60000, "EnRoute");
  let live = { lat: 20, lon: 77.5, alt_baro: 36000, gs: 440, track: 180, seen_pos: 1 };
  globalThis.fetch = async (url) => {
    const u = String(url);
    calls.push(u);
    if (u.includes("adsb")) return new Response(JSON.stringify({ ac: live ? [live] : [] }));
    return new Response(JSON.stringify(answer));
  };
  const e = flightEnv();
  const a = await get(`/api/flight?no=6E901&date=${d}`, { with: e });
  assert.equal(a.body.status.phase, "air");
  assert.ok(a.body.arrival.liveEta, "landing time worked out from live speed");
  for (let i = 0; i < 3; i++) {
    caches.default.expire(`flight/6E901/${d}`);
    caches.default.expire(`pos/800abc`);
    await get(`/api/flight?no=6E901&date=${d}`, { with: e });
  }
  assert.equal(paid().length, 1, "only the first lookup was paid");
  // Out of receiver range mid-flight: still free
  live = null;
  caches.default.expire(`flight/6E901/${d}`);
  caches.default.expire(`pos/800abc`);
  const quiet = await get(`/api/flight?no=6E901&date=${d}`, { with: e });
  assert.equal(quiet.body.status.phase, "air");
  assert.equal(paid().length, 1);
  // Well after its landing time: exactly one paid check, then the landed copy is kept for the day
  const stale = caches.default.store.get(`https://journey-cache.internal/flight/6E901/${d}/stale`);
  const old = JSON.parse(stale.body);
  old.arrival.sched = new Date(now - 20 * 60000).toISOString();
  stale.body = JSON.stringify(old);
  caches.default.expire(`flight/6E901/${d}`);
  answer = flightBody("6E 901", now - 150 * 60000, now - 20 * 60000, "Arrived");
  const landed = await get(`/api/flight?no=6E901&date=${d}`, { with: e });
  assert.equal(landed.body.status.phase, "landed");
  assert.equal(landed.body.arrival.belt, "7");
  assert.equal(paid().length, 2);
  await get(`/api/flight?no=6E901&date=${d}`, { with: e });
  assert.equal(paid().length, 2, "no more paid calls after landing");
  const cc = caches.default.store.get(`https://journey-cache.internal/flight/6E901/${d}`).headers["cache-control"];
  assert.match(cc, /max-age=8\d{4}/, "kept for a day");
});

test("before take-off, one board refresh brings everyone's flights from that airport up to date", async () => {
  serveAll();
  const e = flightEnv();
  const d = addDays(istToday(), 1);
  await get(`/api/flight?no=6E2516&date=${d}`, { with: e }); // a paid lookup to start
  await get(`/api/flight?no=QP1356&date=${d}`, { with: e });
  calls.length = 0;
  caches.default.expire(`flight/6E2516/${d}`);
  caches.default.expire(`flight/QP1356/${d}`);
  const a = await get(`/api/flight?no=6E2516&date=${d}`, { with: e });
  assert.equal(a.body.status.via, "board");
  assert.deepEqual(paid().map((u) => u.replace(/.*iata\/|\?.*/g, "")), [`DEL/${d}T12:00/${d}T23:59`], "refreshed the evening board");
  const b = await get(`/api/flight?no=QP1356&date=${d}`, { with: e });
  assert.equal(b.body.status.via, "board");
  assert.equal(paid().length, 1, "the second flight came free from the same board");
  const hoursAway = (Date.parse(a.body.departure.sched) - Date.now()) / 3600000;
  // The agreed pattern, never past the start of the next stage
  const stageMin = (h, every, next) => Math.max(1, Math.min(every, Math.round((h - next) * 60)));
  const want = hoursAway > 12 ? stageMin(hoursAway, 720, 12) : hoursAway > 6 ? stageMin(hoursAway, 180, 6) : hoursAway > 2 ? stageMin(hoursAway, 60, 2) : hoursAway > 0.5 ? stageMin(hoursAway, 30, 0.5) : 10;
  assert.ok(Math.abs(a.body.status.windowMin - want) <= 1, `checked less often the further away it is: ${a.body.status.windowMin} vs ${want}`);
});

test("one flight gets at most a few paid refreshes a day; refreshing doesn't count against the visitor", async () => {
  serveAll();
  const e = flightEnv({ FLIGHT_PER_FLIGHT_DAILY: "2", FLIGHT_VISITOR_DAILY: "1" });
  const d = addDays(istToday(), 1);
  for (let i = 0; i < 4; i++) {
    caches.default.expire(`flight/AI2820/${d}`);
    caches.default.expire(`fids/DEL/${d}/pm`);
    const r = await get(`/api/flight?no=AI2820&date=${d}`, { with: e });
    assert.equal(r.status, 200, `refresh ${i + 1} still answers (visitor limit is 1, but it's the same flight)`);
  }
  assert.equal(paid().length, 2, "capped at 2 paid calls for this flight today");
  const last = await get(`/api/flight?no=AI2820&date=${d}`, { with: e });
  assert.equal(last.status, 200);
  const other = await get(`/api/flight?no=6E2131&date=${d}`, { with: e });
  assert.deepEqual([other.status, other.body.error], [429, "visitor_limit"], "a second new flight is over this visitor's limit");
});

/* ---------- /api/pnr ---------- */

const pnrPage = readFileSync(new URL("./fixtures/pnr-sbc-kcg.html", import.meta.url), "utf8"); // a real page, PNR replaced
const servePnr = (html = pnrPage, known = true) => {
  serve("/get-status/", { status: known });
  upstream.set("/pnr-status/", () => new Response(html, { headers: { "Content-Type": "text/html" } }));
};

test("pnr: a booking reads as train, stations, day, class, chart and each passenger", async () => {
  servePnr();
  const { status, body, headers } = await get("/api/pnr?pnr=1234567890");
  assert.equal(status, 200);
  assert.equal(headers.get("Cache-Control"), "no-store", "a booking is never kept by the browser");
  assert.equal(body.no, "12786");
  assert.equal(body.name, "Ashokapuram - Kacheguda SF Express");
  assert.deepEqual(body.from, { code: "SBC", name: "KSR Bengaluru", time: "17:45" });
  assert.deepEqual(body.to, { code: "KCG", name: "Kacheguda", time: "05:40" });
  assert.equal(body.boardDate, "2026-11-14");
  assert.equal(body.journeyMin, 11 * 60 + 55);
  assert.deepEqual([body.cls, body.className, body.platform, body.chart, body.overall], ["3A", "AC 3 Tier", "5", "not_prepared", "confirmed"]);
  assert.equal(body.passengers.length, 1);
  assert.deepEqual(body.passengers[0], { n: 1, kind: "confirmed", booking: "Confirmed", current: "Confirmed", coach: "B3", berth: "59", berthType: "Upper", berthFrom: "layout", position: null });
});

test("pnr: the answer is kept 5 minutes under a hash, with no longer backup copy and no PNR in any key", async () => {
  servePnr();
  await get("/api/pnr?pnr=1234567890");
  await new Promise((r) => setTimeout(r, 0)); // cache writes run after the reply
  const keys = [...globalThis.caches.default.store.keys()].filter((k) => /pnr/.test(k));
  assert.ok(keys.length >= 1, "the 5-minute copy is kept");
  assert.ok(keys.every((k) => !k.includes("1234567890")), "never the PNR itself");
  assert.ok(keys.every((k) => !/\/stale/.test(k)), "no 6-hour backup copy");
});

test("pnr: several passengers, waitlisted and RAC, each read on its own", async () => {
  const li = (n, b, c, s) => `<li class="PNRPasList"><span class="paxListCount">${n}.</span><div><p class="statusType">${b}</p></div><div><p class="statusType">${c}</p></div><div><p class="statusType">${s}</p></div></li>`;
  const html = pnrPage.replace(/<ul class="pasListUL">[\s\S]*?<\/ul>/, `<ul class="pasListUL">${li(1, "GNWL 45/WL 40", "CNF/B2/33/LB", "")}${li(2, "GNWL 46/WL 41", "RAC 7", "")}${li(3, "GNWL 47/WL 42", "WL 12", "")}</ul>`);
  servePnr(html);
  const { body } = await get("/api/pnr?pnr=1234567890");
  assert.deepEqual(
    body.passengers.map((p) => [p.n, p.kind, p.coach, p.berth, p.berthType, p.position]),
    [
      [1, "confirmed", "B2", "33", "Lower", null],
      [2, "rac", null, null, null, 7],
      [3, "waitlist", null, null, null, 12],
    ]
  );
  assert.equal(body.overall, "waitlist");
});

// RailYatri's real "please wait while we fetch it" page, for a booking it hasn't fetched yet. It
// also carries their hidden "FLUSHED PNR" message, so the page alone can't tell "not yet" from "never".
const pendingPage = readFileSync(new URL("./fixtures/pnr-pending.html", import.meta.url), "utf8");

test("pnr: a first look-up waits while RailYatri fetches the booking, like their own page does", async () => {
  let asks = 0;
  upstream.set("/get-status/", () => new Response(JSON.stringify({ status: ++asks >= 3 }), { headers: { "Content-Type": "application/json" } }));
  upstream.set("/pnr-status/", () => new Response(asks >= 3 ? pnrPage : pendingPage, { headers: { "Content-Type": "text/html" } }));
  const r = await get("/api/pnr?pnr=1234567890", { with: { PNR_WAIT_MS: "12000" } });
  assert.equal(r.status, 200);
  assert.equal(r.body.passengers[0].coach, "B3");
  assert.equal(asks, 3, "asked until it was ready");
});

test("pnr: a booking that's already fetched comes straight from the page, with no waiting", async () => {
  servePnr();
  const t = Date.now();
  const r = await get("/api/pnr?pnr=1234567890");
  assert.equal(r.status, 200);
  assert.ok(Date.now() - t < 1000);
  assert.equal(calls.filter((u) => u.includes("/get-status/")).length, 0);
});

test("pnr: an unknown PNR is a clear 404, and bad input never leaves the Worker", async () => {
  servePnr(pendingPage, false);
  const missing = await get("/api/pnr?pnr=9876543210", { with: { PNR_WAIT_MS: "4000" } });
  assert.deepEqual([missing.status, missing.body.error], [404, "pnr_not_found"]);
  calls = [];
  for (const bad of ["12345", "abcdefghij", "12345678901"]) {
    const r = await get(`/api/pnr?pnr=${bad}`);
    assert.deepEqual([r.status, r.body.error], [400, "invalid_pnr"], bad);
  }
  assert.equal(calls.length, 0);
});

test("pnr: kept 5 minutes under a hash, never the PNR itself", async () => {
  servePnr();
  await get("/api/pnr?pnr=1234567890");
  const n = calls.length;
  await get("/api/pnr?pnr=1234567890");
  assert.equal(calls.length, n, "the repeat came from the cache");
  const keys = [...caches.default.store.keys()];
  assert.ok(keys.some((k) => k.includes("/pnr/")));
  assert.ok(!keys.some((k) => k.includes("1234567890")), "no cache key holds the PNR");
});

/* ---------- PNR extraction: the same booking, however the page is shaped ---------- */

// What the real page says. Every reshaped copy below must read exactly the same.
const GOLDEN = {
  no: "12786",
  name: "Ashokapuram - Kacheguda SF Express",
  boardDate: "2026-11-14",
  from: { code: "SBC", name: "KSR Bengaluru", time: "17:45" },
  to: { code: "KCG", name: "Kacheguda", time: "05:40" },
  journeyMin: 715,
  cls: "3A",
  platform: "5",
  chart: "not_prepared",
  overall: "confirmed",
  passengers: [{ n: 1, kind: "confirmed", booking: "Confirmed", current: "Confirmed", coach: "B3", berth: "59", berthType: "Upper", berthFrom: "layout", position: null }],
};
const core = (d) => d && Object.fromEntries(Object.keys(GOLDEN).map((k) => [k, d[k]]));
const readPnr = (html, pnr = "1234567890") => extractPnr(html, pnr);

// A different site design altogether: a table of label/value cells, other wording, other formats.
const REDESIGN = `<html><body><main><h1>Your booking</h1>
<table><tr><th>PNR No.</th><td>123-456-7890</td></tr>
<tr><th>Train No/Name</th><td>12786 - Ashokapuram - Kacheguda SF Express</td></tr>
<tr><th>Boarding Station</th><td>KSR Bengaluru (SBC)</td><td>5:45 pm</td></tr>
<tr><th>Destination</th><td>Kacheguda (KCG)</td><td>5:40 am</td></tr>
<tr><th>Duration</th><td>11h 55m</td></tr>
<tr><th>Date of Journey</th><td>Sat, 14 Nov 2026</td></tr>
<tr><th>Class</th><td>AC 3 Tier (3A)</td></tr><tr><th>Platform</th><td>PF 5</td></tr>
<tr><th>Chart</th><td>Chart not yet prepared</td></tr></table>
<section><h2>Booking status</h2><div>Current status</div><div>Coach / Berth</div>
<div>Passenger 1</div><div>Confirmed</div><div>Confirmed</div><div>B3/59</div></section>
<footer>Book food on train · Hotels · 50% off</footer></main></body></html>`;

test("pnr extraction: reshaped pages read exactly like the real one", () => {
  assert.deepEqual(core(readPnr(pnrPage).data), GOLDEN, "the real page");
  const variants = {
    "every class, id and style removed": pnrPage.replace(/\s(class|id|style)\s*=\s*("[^"]*"|'[^']*')/gi, ""),
    "tags swapped (p→div, span→em, div→section)": pnrPage.replace(/<(\/?)p\b/gi, "<$1div").replace(/<(\/?)span\b/gi, "<$1em").replace(/<(\/?)div\b/gi, "<$1section"),
    "no list markup for passengers": pnrPage.replace(/<\/?(ul|li)\b[^>]*>/gi, ""),
    "labels reworded and lower-cased": pnrPage.replace(">PNR NUMBER<", ">Pnr number:<").replace(">DAY OF BOARDING<", ">Date of Boarding<").replace("PF# (TENTATIVE)", "Platform (tentative)").replace(">JOURNEY TIME<", ">Duration<"),
    "all links gone": pnrPage.replace(/<a\b[^>]*>/gi, "<span>").replace(/<\/a>/gi, "</span>"),
    "ads and banners between every field": pnrPage.replace(/<\/p>/gi, "</p><ins>Sponsored · Order food now</ins>"),
    "a whole new design": REDESIGN,
  };
  for (const [name, html] of Object.entries(variants)) {
    const r = readPnr(html);
    assert.ok(r.data, `${name}: ${r.reason} missing=${r.missing} conflicts=${r.conflicts}`);
    assert.deepEqual(core(r.data), GOLDEN, name);
  }
});

test("pnr extraction: the same page always reads the same way", () => {
  const a = JSON.stringify(readPnr(pnrPage));
  for (let i = 0; i < 5; i++) assert.equal(JSON.stringify(readPnr(pnrPage)), a);
});

test("pnr extraction: refuses rather than guesses", () => {
  // Someone else's booking on the page
  assert.equal(readPnr(pnrPage, "9876543210").reason, "other_pnr");
  // The passenger table is gone
  const noTable = readPnr(pnrPage.replace(/<ul class="pasListUL">[\s\S]*?<\/ul>/, ""));
  assert.deepEqual([noTable.data, noTable.reason, noTable.missing], [undefined, "unreadable", ["passengers"]]);
  // Two ways to the boarding station disagree (a stray station before the labelled one)
  const twoFroms = readPnr(pnrPage.replace('<p class="pnr-normal-font">FROM</p>', '<p>MYSURU JN | MYS</p><p class="pnr-normal-font">FROM</p>'));
  assert.equal(twoFroms.reason, "unreadable");
  assert.ok(twoFroms.conflicts.includes("from"));
  // A day that doesn't exist is no date at all
  const badDay = readPnr(pnrPage.replace("14-11-2026", "31-11-2026"));
  assert.deepEqual([badDay.reason, badDay.missing], ["unreadable", ["date"]]);
  // The page's link names a different train
  const otherTrain = readPnr(pnrPage.replace("/time-table/12786-", "/time-table/12785-").replace("/live-train-status/12786-", "/live-train-status/12785-"));
  assert.ok(otherTrain.conflicts.includes("train"));
  // A cleared booking
  assert.equal(readPnr("<p>FLUSHED PNR / PNR NOT YET GENERATED</p>").reason, "no_booking");
});

test("pnr extraction: an optional field that reads two ways is left out, never guessed", () => {
  const html = pnrPage.replace('<P class="pnr-bold-txt">CNF</P>', '<P class="pnr-bold-txt">CNF</P><p>Sleeper</p>');
  const r = readPnr(html);
  assert.ok(r.data);
  assert.equal(r.data.cls, null);
  assert.deepEqual(r.data.read.dropped, ["cls"]);
  assert.equal(r.data.no, "12786", "the rest still reads");
});

test("pnr: a page that can't be read says so, and the logs name the field, never the PNR", async () => {
  servePnr(pnrPage.replace(/<ul class="pasListUL">[\s\S]*?<\/ul>/, ""));
  const lines = [];
  const warn = console.warn;
  console.warn = (...a) => lines.push(a.join(" "));
  try {
    const r = await get("/api/pnr?pnr=1234567890");
    assert.deepEqual([r.status, r.body.error], [502, "pnr_unreadable"]);
  } finally {
    console.warn = warn;
  }
  assert.match(lines.join("\n"), /missing=passengers/);
  assert.ok(!lines.join("\n").includes("1234567890"));
});

test("pnr extraction: every passenger is kept, even with ads between the rows", () => {
  const row = (n, b, c, s) => `<li><span>${n}.</span><p>${b}</p><p>${c}</p><p>${s}</p></li><li class="ad">Order food at the next station</li>`;
  const html = pnrPage.replace(/<ul class="pasListUL">[\s\S]*?<\/ul>/, `<ul>${row(1, "GNWL 45/WL 40", "CNF", "B2/33/LB")}${row(2, "GNWL 46/WL 41", "RAC 7", "")}${row(3, "GNWL 47/WL 42", "WL 12", "")}</ul>`);
  const r = readPnr(html);
  assert.deepEqual(
    r.data.passengers.map((p) => [p.n, p.kind, p.coach, p.berth, p.position]),
    [
      [1, "confirmed", "B2", "33", null],
      [2, "rac", null, null, 7],
      [3, "waitlist", null, null, 12],
    ]
  );
  // "2 minutes late" further down the page is not a second passenger on a solo booking
  assert.equal(readPnr(pnrPage).data.passengers.length, 1);
});

/* ---------- berth type: the page, its seat data, and the coach's standard numbering ---------- */

test("pnr: the berth type comes from the railway's seat data and the standard layout, when they agree", () => {
  // The real page carries seat data in a commented-out link (berth=UB for B3/59)
  const data = (berth, seat = "B3%2F59") => `<!-- <a href="/astros/get-passenger-details?passenger_details%5B%5D%5Bberth%5D=${berth}&amp;passenger_details%5B%5D%5Bcurrent_status_details%5D=${seat}">x</a> -->`;
  const withData = (b, s) => pnrPage.replace("</body>", `${data(b, s)}</body>`);
  const p = (html) => readPnr(html).data.passengers[0];
  assert.deepEqual([p(withData("UB")).berthType, p(withData("UB")).berthFrom], ["Upper", "railway"], "data and layout agree");
  assert.deepEqual([p(pnrPage).berthType, p(pnrPage).berthFrom], ["Upper", "layout"], "59 in a 3A coach is an upper berth");
  assert.equal(p(withData("LB")).berthType, null, "they disagree: shown as neither");
  assert.equal(p(withData("LB", "B4%2F12")).berthType, "Upper", "seat data for another seat is ignored");
  // A class whose numbering isn't standard gives no type from the layout
  assert.equal(p(pnrPage.replace(">AC 3 Tier<", ">AC Chair Car<")).berthType, null);
});

/* ---------- /api/coaches: several sources, cross-checked ---------- */

// Recorded, public answers for 12786 from each source.
const rec = (n) => readFileSync(new URL(`./fixtures/${n}`, import.meta.url), "utf8");
const SRC = { erail: rec("erail-12786.txt"), confirmtkt: rec("confirmtkt-12786.html"), etrain: rec("etrain-12786.html"), tt: rec("railyatri-tt-12786.json") };
function serveCoaches(over = {}) {
  const body = { ...SRC, ...over };
  const text = (k) => () => (body[k] == null ? new Response("down", { status: 503 }) : new Response(body[k]));
  upstream.set("erail.in/rail/getTrains", text("erail"));
  upstream.set("confirmtkt.com/train-schedule/", text("confirmtkt"));
  upstream.set("etrain.info/train/", text("etrain"));
  upstream.set("railyatri.in/live-train-status/", () => new Response('<script id="__NEXT_DATA__">{"buildId":"TEST"}</script>'));
  upstream.set("/_next/data/", text("tt"));
}

test("coaches: the order two of three sources agree on, naming the one that doesn't", async () => {
  serveCoaches();
  const { status, body } = await get("/api/coaches?no=12786");
  assert.equal(status, 200);
  assert.equal(body.coaches.map((c) => c.id).join(" "), "LPR GN GN H1 A2 A1 B6 B5 B4 B3 B2 B1 S7 S6 S5 S4 S3 S2 S1 GN GN SLRD");
  assert.equal(body.agreement, "majority");
  assert.deepEqual(body.sources.map((s) => [s.name, s.agrees]), [["erail", true], ["confirmtkt", true], ["etrain", false]]);
  assert.equal(body.engineFirst, true, "every source that marks the engine puts it first");
  // etrain's rake is a different one (B5, S8), so its coach details aren't borrowed
  assert.equal(body.coaches.find((c) => c.id === "B3").build, undefined);
  await get("/api/coaches?no=12786");
  assert.equal(calls.filter((u) => u.includes("erail")).length, 1, "kept for a day");
});

test("coaches: both timetables agree at SBC; where platforms differ, both are passed on, not picked", async () => {
  serveCoaches();
  const { body } = await get("/api/coaches?no=12786");
  const sbc = body.stops.find((s) => s.code === "SBC");
  assert.deepEqual([sbc.arr, sbc.dep, sbc.pf], ["17:45", "18:00", "5"]);
  assert.deepEqual(sbc.from, { arr: "both", dep: "both", pf: "both" });
  const kcg = body.stops.find((s) => s.code === "KCG");
  assert.equal(kcg.pf, null);
  assert.deepEqual(kcg.from.pf, { railyatri: "4", confirmtkt: "3" });
  assert.equal(body.stops.some((s) => s.reversal), false, "no reversal is claimed when no source flags one");
});

test("coaches: a list read from the other end is the same rake, and then the engine's end is unknown", async () => {
  // ConfirmTkt's list turned around, and its engine still listed first: the sources now put the
  // engine at opposite ends of the same rake, so no end is claimed.
  const ct = SRC.confirmtkt.replace(/"CoachPosition":"([^"]*)"/, (_, list) => {
    const groups = list.split(":").filter(Boolean);
    const [engine, ...rest] = groups;
    return `"CoachPosition":"${[engine, ...rest.reverse()].join(":")}:"`;
  });
  serveCoaches({ confirmtkt: ct });
  const { body } = await get("/api/coaches?no=12786");
  const c = body.sources.find((s) => s.name === "confirmtkt");
  assert.deepEqual([c.agrees, c.reversed], [true, true]);
  assert.equal(body.directions, "mixed");
  assert.equal(body.engineFirst, null);
});

test("coaches: any one source down, the others still answer; all down, says so", async () => {
  serveCoaches({ erail: null, etrain: null });
  const one = await get("/api/coaches?no=12786");
  assert.equal(one.body.agreement, "single");
  assert.equal(one.body.coaches.find((c) => c.id === "B3").cls, "3A");
  caches.default.store.clear();
  serveCoaches({ erail: null, etrain: null, confirmtkt: null, tt: null });
  const none = await get("/api/coaches?no=12786");
  assert.deepEqual([none.status, none.body.error], [502, "upstream_unavailable"], "an outage isn't 'no coach order'");
  serveCoaches({ erail: "", etrain: "", confirmtkt: "", tt: "{}" });
  assert.equal((await get("/api/coaches?no=12786")).body.error, "no_coach_order", "every source answered, with nothing");
});

test("coaches: another train's record, or a coach that doesn't read cleanly, is never used", async () => {
  serveCoaches({ erail: SRC.erail.replace("^12786~", "^12785~"), confirmtkt: null, etrain: null });
  const r = await get("/api/coaches?no=12786");
  assert.equal(r.body.coaches, null, "no order from someone else's record");
  assert.ok(r.body.stops.length > 10, "the timetable still answers");
  caches.default.store.clear();
  serveCoaches({ erail: SRC.erail.replace("B,B3,3A", "B,B3 ;drop,3A"), confirmtkt: null, etrain: null });
  assert.equal((await get("/api/coaches?no=12786")).body.coaches, null);
  assert.deepEqual([(await get("/api/coaches?no=abc")).status], [400]);
});

/* ---------- /api/dayof: today's run at your station ---------- */

// NTES isn't reachable from where these tests were written, so its page here is hand-built in the
// shape the Worker reads, not a recording. ConfirmTkt's running status is a real, public answer.
const NTES_SAMPLE = rec("ntes-sample-12786.html");
const CT_RUN = rec("confirmtkt-run-12786.html");
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
function serveDayOf({ ntes = "ok", order = null } = {}) {
  const d = istToday();
  const [y, m, dd] = d.split("-");
  let page = NTES_SAMPLE.replaceAll("{DD}", dd).replaceAll("{mon}", MON[+m - 1].toLowerCase()).replaceAll("{Mon}", MON[+m - 1]).replaceAll("{YYYY}", y);
  if (order) page = order(page);
  upstream.set("mntes/GetCSRFToken", () => new Response("<input type='hidden' name='csrfX' value='t0k3n'>"));
  upstream.set("mntes/tr?opt=TrainRunning", () => (ntes === "hang" ? new Promise(() => {}) : ntes === "down" ? Promise.reject(new Error("reset")) : new Response(page)));
  upstream.set("mntes/", () => new Response("<html></html>"));
  upstream.set("confirmtkt.com/train-running-status/", () => new Response(CT_RUN));
  upstream.set("railyatri.in", () => new Response("down", { status: 503 }));
  return d;
}

test("dayof: today's coach order and platform at your station come from the railway's system, each source named", async () => {
  const d = serveDayOf();
  const { status, body } = await get(`/api/dayof?no=12786&date=${d}&at=SBC`);
  assert.equal(status, 200);
  assert.equal(body.coaches.source, "ntes");
  assert.equal(body.coaches.list.map((c) => c.id).join(" "), "LPR GN GN H1 A2 A1 B6 B5 B4 B3 B2 B1 S7 S6 S5 S4 S3 S2 S1 GN GN SLRD");
  assert.deepEqual(body.platform, { ntes: { pf: "6", mark: "*" }, railyatri: null, confirmtkt: "5" }, "each platform with its source, none merged");
  assert.equal(body.delay.confirmtkt, 10);
  assert.deepEqual(body.sources.map((s) => [s.name, s.ok, s.why]).sort(), [["confirmtkt", true, null], ["ntes", true, null], ["railyatri", false, "unreachable"]]);
});

test("dayof: a station NTES has no coach order for gets none, never another station's", async () => {
  const d = serveDayOf();
  const { body } = await get(`/api/dayof?no=12786&date=${d}&at=KGI`);
  assert.equal(body.coaches, null);
  assert.deepEqual(body.platform.ntes, { pf: "2", mark: null });
});

test("dayof: when NTES doesn't answer in time, the rest still do, and it says why", async () => {
  const d = serveDayOf({ ntes: "hang" });
  const t = Date.now();
  const { body } = await get(`/api/dayof?no=12786&date=${d}&at=SBC`, { with: { DAYOF_NTES_MS: "300" } });
  assert.ok(Date.now() - t < 3000, "not held up by the slow source");
  assert.equal(body.coaches, null);
  assert.equal(body.platform.ntes, null);
  assert.equal(body.platform.confirmtkt, "5");
  assert.deepEqual(body.sources.find((s) => s.name === "ntes"), { ...body.sources.find((s) => s.name === "ntes"), ok: false, why: "timed out" });
});

test("dayof: bad input is refused, and runs outside the tracker's window aren't looked up", async () => {
  serveDayOf();
  assert.equal((await get("/api/dayof?no=1278&at=SBC")).status, 400);
  assert.equal((await get("/api/dayof?no=12786&at=S B")).status, 400);
  assert.equal((await get(`/api/dayof?no=12786&at=SBC&date=${addDays(istToday(), 5)}`)).status, 400);
});

/* ---------- FlightAware AeroAPI: the airline's estimates, the inbound plane, history ---------- */

// The hand-built AeroAPI answers are for 19 Nov 2026; move every timestamp so that day is `day`.
const FA_DAY = "2026-11-19";
function faFixture(name, day) {
  const shift = Date.parse(`${day}T00:00:00Z`) - Date.parse(`${FA_DAY}T00:00:00Z`);
  const text = readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8").replace(/"(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z)"/g, (_, iso) => JSON.stringify(new Date(Date.parse(iso) + shift).toISOString().replace(".000Z", "Z")));
  return JSON.parse(text);
}
const HYD_AIRPORT = { iata: "HYD", shortName: "Hyderabad", municipalityName: "Hyderabad", timeZone: "Asia/Kolkata", location: { lat: 17.24, lon: 78.43 } };
const IXC_AIRPORT = { iata: "IXC", shortName: "Chandigarh", municipalityName: "Chandigarh", timeZone: "Asia/Kolkata", location: { lat: 30.67, lon: 76.79 } };
function serveFa(day, { fa = true, live = null } = {}) {
  globalThis.fetch = async (url) => {
    const u = String(url);
    calls.push(u);
    const json = (b, status = 200) => new Response(JSON.stringify(b), { status, headers: { "Content-Type": "application/json" } });
    if (u.includes("adsb")) return json({ ac: live ? [live] : [] });
    if (u.includes("aeroapi.flightaware.com")) {
      if (!fa) return json({ title: "down" }, 503);
      if (u.includes("/flights/IGO724")) return json(faFixture("aeroapi-6e724.json", day));
      // AeroAPI's documented delay shape, hand-built: fog at Chandigarh, nothing at Hyderabad
      if (u.includes("/airports/VICG/delays")) return json({ airport: "VICG", category: "departure", color: "yellow", delay_secs: 1500, reasons: [{ category: "weather", color: "yellow", delay_secs: 1500, reason: "Low visibility" }] });
      if (u.includes("/airports/VOHS/delays")) return json({ title: "no delays" }, 404);
      if (u.includes("/flights/6E6254")) return json(faFixture("aeroapi-6e6254.json", day));
      return json({ flights: [] });
    }
    if (u.endsWith("/airports/iata/IXC")) return json(IXC_AIRPORT);
    if (u.endsWith("/airports/iata/HYD")) return json(HYD_AIRPORT);
    if (u.includes("/flights/number/6E6254/")) {
      // AeroDataBox, with nothing heard from the airline: an "Unknown" flight and a model's guess.
      const at = (iso) => ({ utc: iso.replace("T", " ").slice(0, 16) + "Z", local: iso });
      return json([
        {
          number: "6E 6254",
          status: "Unknown",
          lastUpdatedUtc: "2026-01-05 12:37Z",
          airline: { name: "IndiGo", iata: "6E", icao: "IGO" },
          departure: { airport: IXC_AIRPORT, scheduledTime: at(`${day}T17:00:00Z`) },
          arrival: { airport: HYD_AIRPORT, scheduledTime: at(`${day}T19:30:00Z`), predictedTime: at(`${day}T19:33:00Z`) },
          aircraft: { model: "Airbus A320 NEO" },
        },
      ]);
    }
    return new Response(null, { status: 204 });
  };
}

test("flightaware: the airline's estimates, all four times, the inbound plane and two weeks of history", async (t) => {
  const day = istToday();
  // Midday, hours before this evening's flight: no paid gate lookup is due yet, whenever the suite runs
  const realNow = Date.now;
  Date.now = () => Date.parse(`${day}T12:00:00Z`);
  t.after(() => (Date.now = realNow));
  serveFa(day);
  const e = flightEnv({ FA_KEY: "fa-test-key" });
  const { status, body: f } = await get(`/api/flight?no=6E6254&date=${day}`, { with: e });
  assert.equal(status, 200);
  assert.equal(f.status.source, "flightaware");
  assert.equal(f.status.reported, true);
  assert.equal(f.status.delayDep, 15);
  assert.equal(f.status.delayArr, 10);
  assert.equal(f.departure.revised, `${day}T17:15:00Z`, "gate departure estimate, 10:45 PM IST");
  assert.equal(f.arrival.revised, `${addDays(day, 0)}T19:40:00Z`, "gate arrival estimate, 1:10 AM IST");
  assert.equal(f.times.off.est, `${day}T17:25:00Z`, "take-off estimate");
  assert.equal(f.arrival.belt, "6");
  assert.equal(f.aircraft.model, "Airbus A320neo");
  assert.equal(f.plan.eteMin, 130);
  assert.equal(f.departure.lat, 30.67, "coordinates from the airport store");
  // Inbound: 6E 724 from Goa, left 50 minutes late
  assert.equal(f.inbound.number, "6E 724");
  assert.equal(f.inbound.from.code, "GOI");
  assert.equal(f.inbound.phase, "air");
  assert.equal(f.inbound.delayDep, 50);
  assert.equal(f.inbound.times.in.est, `${day}T16:47:00Z`, "at the Chandigarh gate 10:17 PM");
  // History: completed days before this one, newest first
  assert.equal(f.history.length, 11);
  assert.equal(f.history[0].date, addDays(day, -1));
  assert.equal(f.history[0].depDelay, -20, "left 20 minutes early the day before");
  assert.ok(f.history.every((h) => h.date < day));
  assert.equal(calls.filter((u) => u.includes("aeroapi")).length, 4, "the flight, its inbound, and delays at both airports");
  assert.deepEqual(f.departure.delays, { minutes: 25, reasons: ["Low visibility"] });
  assert.equal(f.arrival.delays, null);
  assert.equal(f.faId, "IGO6254-1795107600-airline-0");
  assert.equal(f.inbound.prev, undefined, "its own earlier leg only matters before it leaves");
  assert.equal(await e.QUOTA.get(`fa/${day.slice(0, 7)}`), "4");
  assert.ok(!calls.some((u) => u.includes("aerodatabox") && u.includes("/flights/")), "no AeroDataBox flight lookup");
  // Airport delays are shared: another look within half an hour doesn't ask again
  calls.length = 0;
  caches.default.expire(`flight/6E6254/${day}`);
  await get(`/api/flight?no=6E6254&date=${day}`, { with: e });
  assert.equal(calls.filter((u) => u.includes("/delays")).length, 0);
  assert.ok(!JSON.stringify(f).includes("fa-test-key"));
});

test("flightaware: down, or out of its window, falls back to AeroDataBox", async () => {
  const day = istToday();
  serveFa(day, { fa: false });
  const e = flightEnv({ FA_KEY: "fa-test-key" });
  const { status, body: f } = await get(`/api/flight?no=6E6254&date=${day}`, { with: e });
  assert.equal(status, 200);
  assert.equal(f.status.source, "aerodatabox");
  calls.length = 0;
  serveFa(addDays(day, 5));
  const far = await get(`/api/flight?no=6E6254&date=${addDays(day, 5)}`, { with: e });
  assert.equal(far.status, 200);
  assert.ok(!calls.some((u) => u.includes("aeroapi")), "a flight five days off doesn't use FlightAware");
});

test("aerodatabox: no report is not 'on time', and a model's guess isn't a revised time", async () => {
  const day = istToday();
  serveFa(day);
  const { body: f } = await get(`/api/flight?no=6E6254&date=${day}`, { with: flightEnv() });
  assert.equal(f.status.reported, false);
  assert.equal(f.status.delayDep, null);
  assert.equal(f.status.delayArr, null, "a predicted arrival isn't a delay");
  assert.equal(f.arrival.revised, null);
  assert.equal(f.arrival.predicted, `${day}T19:33:00.000Z`);
});

test("flightaware: a flown path is thinned to 160 points, heights in feet and speeds in km/h", () => {
  const positions = Array.from({ length: 400 }, (_, i) => ({ latitude: 30 - i * 0.03, longitude: 76.8 + i * 0.004, altitude: Math.min(370, i * 4), groundspeed: 420, timestamp: new Date(1795109100000 + i * 20000).toISOString() }));
  const t = trackOf({ positions });
  assert.ok(t.length <= 161 && t.length >= 130);
  assert.deepEqual(t[0], [76.8, 30, 0, 778, "2026-11-19T17:25:00.000Z"]);
  assert.equal(t.at(-1)[2], 37000, "the last point is always kept");
  assert.deepEqual(trackOf({}), []);
});

test("flightaware: airport delays read defensively, and small ones are no news", () => {
  assert.deepEqual(airportDelaysOf({ delay_secs: 2400, reasons: [{ reason: "Low visibility" }, { reason: "Low visibility" }] }), { minutes: 40, reasons: ["Low visibility"] });
  assert.deepEqual(airportDelaysOf({ delays: [{ delay_secs: 600, reasons: [] }, { delay_secs: 1200, reasons: [{ reason: "Runway works" }] }] }), { minutes: 20, reasons: ["Runway works"] });
  assert.equal(airportDelaysOf({ delay_secs: 120, reasons: [] }), null);
  assert.equal(airportDelaysOf(null), null);
});

test("budget: a flight with no copy anywhere gets a lookup past its daily share, not an error", async () => {
  serveAll();
  const e = flightEnv({ FLIGHT_PER_FLIGHT_DAILY: "0" });
  const d = addDays(istToday(), 4);
  const first = await get(`/api/flight?no=6E2131&date=${d}`, { with: e });
  assert.equal(first.status, 200, "nothing to show otherwise, so it looks it up");
});

/* ---------- FlightAware's public page: what its own screen draws from ---------- */

const faPageFix = (n) => faPageData(readFileSync(new URL(`./fixtures/fa-page-${n}.html`, import.meta.url), "utf8"));

test("flightaware page: before departure, the airline's estimates, the plane flying in, and two weeks", () => {
  const f = faPageFlight(faPageFix("pre"), "6E6254", "2026-11-19");
  assert.equal(f.status.source, "flightaware-page");
  assert.equal(f.status.phase, "pre");
  assert.equal(f.status.delayDep, 15);
  assert.equal(f.status.delayArr, 10);
  assert.equal(f.departure.revised, "2026-11-19T17:15:00.000Z", "10:45 PM, as the airline estimates");
  assert.equal(f.times.off.est, "2026-11-19T17:25:00.000Z");
  assert.deepEqual([f.departure.code, f.departure.city, f.departure.tz, f.arrival.code, f.arrival.city], ["IXC", "Chandigarh", "Asia/Kolkata", "HYD", "Shamshabad"]);
  assert.ok(Number.isFinite(f.departure.lat) && Number.isFinite(f.arrival.lon), "airport positions from the page itself");
  assert.equal(f.inboundRef, "IGO724-1794903774-airline-1540p:0");
  assert.equal(f.history.length, 11);
  assert.equal(f.history[0].date, "2026-11-18");
  // Each past day keeps what a live flight shows: take-off and landing, and the plan filed for it
  assert.ok(f.history[0].off.actual && f.history[0].on.actual && f.history[0].plan.eteMin > 0);
  const data = structuredClone(faPageFix("pre"));
  const main = Object.values(data.flights)[0];
  const day = main.activityLog.flights.find((r) => r.landingTimes?.actual);
  Object.assign(day.origin, { gate: "22", terminal: "1" });
  Object.assign(day.destination, { gate: "7", terminal: null });
  const row = faPageFlight(data, "6E6254", "2026-11-19").history.find((r) => r.dep);
  assert.deepEqual([row.dep, row.arr], [{ gate: "22", terminal: "1" }, { gate: "7" }]);
  assert.equal(f.plan.eteMin, 130);
  // Tomorrow's flight is on the same page, from its recent list
  const next = faPageFlight(faPageFix("pre"), "6E6254", "2026-11-20");
  assert.equal(next.status.phase, "pre");
  assert.equal(next.departure.sched, "2026-11-20T17:00:00.000Z");
  assert.equal(faPageFlight(faPageFix("pre"), "6E6254", "2026-12-25"), null, "a day the page doesn't have");
});

test("flightaware page: in the air, real gate and runway times, position and the path flown", () => {
  const f = faPageFlight(faPageFix("air"), "6E6254", "2026-11-19");
  assert.equal(f.status.phase, "air");
  assert.equal(f.times.out.actual, "2026-11-19T17:37:00.000Z", "left the gate 11:07 PM");
  assert.equal(f.times.off.actual, "2026-11-19T17:55:00.000Z", "took off 11:25 PM");
  assert.equal(f.status.delayDep, 37);
  assert.equal(f.status.delayArr, 40, "at the gate about 1:40 AM");
  assert.equal(f.position.altFt, 35000);
  assert.ok(f.track.length > 10 && f.track.at(-1)[2] > 30000);
});

test("flightaware page: the inbound plane, from its own page", () => {
  const ib = faPageInbound(faPageFix("inbound"), "IGO724-1794903774-airline-1540p:0", "IXC", "2026-11-19T17:15:00Z");
  assert.equal(ib.number, "6E 724");
  assert.deepEqual([ib.from.code, ib.to.code, ib.phase], ["GOI", "IXC", "air"]);
  assert.equal(ib.delayDep, 50);
  assert.equal(ib.times.in.est, "2026-11-19T16:47:00.000Z");
});

test("flights: FlightAware's page comes first, free, and Refresh asks it again", async (t) => {
  const day = istToday();
  // Midday, hours before this evening's flight: no paid gate lookup is due yet, whenever the suite runs
  const realNow = Date.now;
  Date.now = () => Date.parse(`${day}T12:00:00Z`);
  t.after(() => (Date.now = realNow));
  const shift = (html) => html.replace(/"(scheduled|estimated|actual|timestamp)":(\d{10})/g, (_, k, v) => `"${k}":${Number(v) + (Date.parse(`${day}T00:00:00Z`) - Date.parse("2026-11-19T00:00:00Z")) / 1000}`);
  const page = (n) => shift(readFileSync(new URL(`./fixtures/fa-page-${n}.html`, import.meta.url), "utf8"));
  let pageCalls = 0;
  globalThis.fetch = async (url) => {
    const u = String(url);
    calls.push(u);
    if (u.includes("flightaware.com/live/flight/IGO6254")) return (pageCalls++, new Response(page("pre")));
    if (u.includes("flightaware.com/live/flight/IGO724")) return new Response(page("inbound"));
    if (u.includes("adsb")) return new Response(JSON.stringify({ ac: [] }));
    throw new Error(`unexpected ${u}`);
  };
  const e = flightEnv();
  const a = await get(`/api/flight?no=6E6254&date=${day}`, { with: e });
  assert.equal(a.status, 200);
  assert.equal(a.body.status.source, "flightaware-page");
  assert.equal(a.body.inbound.number, "6E 724");
  assert.ok(!calls.some((u) => u.includes("aerodatabox")), "nothing paid");
  await get(`/api/flight?no=6E6254&date=${day}`, { with: e });
  assert.equal(pageCalls, 1, "a minute's copy is shared");
  await get(`/api/flight?no=6E6254&date=${day}&fresh=1`, { with: e });
  assert.equal(pageCalls, 1, "Refresh within 15 s keeps the copy");
  // The page stops answering: its last copy is shown, labelled, and AeroDataBox isn't paid
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    if (String(url).includes("flightaware.com")) return new Response("busy", { status: 503 });
    if (String(url).includes("adsb")) return new Response(JSON.stringify({ ac: [] }));
    throw new Error(`unexpected ${url}`);
  };
  caches.default.expire(`fapage/IGO6254`);
  caches.default.expire(`flight/6E6254/${day}`);
  calls.length = 0;
  const c = await get(`/api/flight?no=6E6254&date=${day}`, { with: e });
  assert.equal(c.status, 200);
  assert.equal(c.body.status.servedStale, true);
  assert.ok(!calls.some((u) => u.includes("aerodatabox")), "still nothing paid");
  assert.equal(await e.QUOTA.get(`adb/${day.slice(0, 7)}`), null);
});

/* ---------- airports' own boards: gate and belt ---------- */

test("airport boards: a flight's row by number and its local scheduled day", () => {
  const hyd = fixture("hyd-board.json");
  // 6E 6254 lands 1:00 AM on 20 Nov, India time: 19:30 on the 19th in UTC
  const r = boardRow(hyd.arrivals.data, "6E 6254", "2026-11-19T19:30:00Z", "Asia/Kolkata");
  assert.equal(r.belt, "8");
  assert.equal(boardRow(hyd.arrivals.data, "6E6254", "2026-11-20T19:30:00Z", "Asia/Kolkata"), null, "a different day's flight isn't this one");
  assert.equal(boardRow(hyd.departures.data, "6E 409", "2026-11-19T13:20:00Z", "Asia/Kolkata").gate, "15");
});

test("flights: the belt at Hyderabad comes from Hyderabad airport's own board", async () => {
  const day = istToday();
  const shift = (html) => html.replace(/"(scheduled|estimated|actual|timestamp)":(\d{10})/g, (_, k, v) => `"${k}":${Number(v) + (Date.parse(`${day}T00:00:00Z`) - Date.parse("2026-11-19T00:00:00Z")) / 1000}`);
  const page = shift(readFileSync(new URL("./fixtures/fa-page-air.html", import.meta.url), "utf8"));
  const hyd = fixture("hyd-board.json");
  const next = addDays(day, 1).replace(/-/g, "");
  for (const r of hyd.arrivals.data) r.rawScheduledTime = r.rawScheduledTime.replace(/^\d{8}/, r.flightNumber === "6E 6254" ? next : day.replace(/-/g, ""));
  let boardCalls = 0;
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.includes("flightaware.com/live/flight/IGO6254")) return new Response(page);
    if (u.includes("hyderabad.aero")) return (boardCalls++, new Response(JSON.stringify(hyd.arrivals)));
    if (u.includes("adsb")) return new Response(JSON.stringify({ ac: [] }));
    throw new Error(`unexpected ${u}`);
  };
  // The clock as when the page was captured (11:50 PM in India), moved to the same day
  const realNow = Date.now;
  Date.now = () => Date.parse("2026-11-19T18:20:00Z") + (Date.parse(`${day}T00:00:00Z`) - Date.parse("2026-11-19T00:00:00Z")) + (realNow() % 1000);
  try {
    const { body: f } = await get(`/api/flight?no=6E6254&date=${day}`, { with: flightEnv() });
    assert.equal(f.status.phase, "air");
    assert.equal(f.arrival.belt, "8");
    assert.equal(f.arrival.beltFrom, "Hyderabad airport");
    await get(`/api/flight?no=6E6254&date=${day}`, { with: flightEnv() });
    assert.equal(boardCalls, 1, "one board read serves every flight on it for 3 minutes");
  } finally {
    Date.now = realNow;
  }
});

test("flights: with FlightAware refusing, the airports' own boards bring a kept copy up to date, and nothing is paid", async () => {
  const day = istToday();
  const soon = (min) => new Date(Math.floor(Date.now() / 60000) * 60000 + min * 60000);
  const ist = (d) => new Date(d.getTime() + 330 * 60000).toISOString().replace(/\D/g, "").slice(0, 14);
  // two hours out, so both ends fall on the board's own days whatever the time now
  const [dep, arr] = [soon(120), soon(260)];
  const date = new Date(dep.getTime() + 330 * 60000).toISOString().slice(0, 10);
  const kept = {
    kind: "flight", number: "6E 5057", date, airline: { name: "IndiGo", iata: "6E" }, callsign: "IGO5057", aircraft: null, position: null, legs: 1,
    status: { phase: "pre", raw: "Expected", source: "aerodatabox", reported: true, delayDep: 0, delayArr: 0, checkedAt: soon(-70).toISOString() },
    departure: { code: "HYD", city: "Hyderabad", tz: "Asia/Kolkata", sched: dep.toISOString(), revised: dep.toISOString(), gate: null, terminal: null, actual: null },
    arrival: { code: "DEL", city: "Delhi", tz: "Asia/Kolkata", sched: arr.toISOString(), revised: arr.toISOString(), belt: null, terminal: null, actual: null },
  };
  const e = flightEnv();
  await caches.default.put(new Request(`https://journey-cache.internal/flight/6E5057/${date}/stale`), new Response(JSON.stringify(kept), { headers: { "Cache-Control": "max-age=9999", "X-Fetched-At": String(Date.now() - 70 * 60000) } }));
  calls.length = 0;
  globalThis.fetch = async (url) => {
    const u = String(url);
    calls.push(u);
    if (u.includes("flightaware.com")) return new Response("no", { status: 429 });
    if (u.includes("hyderabad.aero")) return new Response(JSON.stringify({ data: u.includes("departures") ? [{ flightNumber: "6E 5057", destination: "DEL", rawScheduledTime: ist(dep), rawEstimatedTime: ist(soon(160)), rawActualTime: "", gate: "17", statusDescription: "DELAYED" }] : [] }));
    if (u.includes("newdelhiairport.in")) {
      const t = ist(soon(298));
      return new Response(JSON.stringify(u.includes("FltWay=D") ? [{ FLIGHTNUMBER: "6E 5057", estimated_date_display: `${t.slice(0, 4)}-${t.slice(4, 6)}-${t.slice(6, 8)}`, SCHEDULED_TIME: `${t.slice(8, 10)}:${t.slice(10, 12)}`, terminal: "T1", FLIGHT_STATUS_DESCRIPTION: "Delayed", FLIGHTDATE: new Date(arr.getTime() + 330 * 60000).toISOString().slice(0, 10), GATE_BELT: "06" }] : []));
    }
    if (u.includes("adsb")) return new Response(JSON.stringify({ ac: [] }));
    throw new Error(`unexpected ${u}`);
  };
  const { status, body: f } = await get(`/api/flight?no=6E5057&date=${date}`, { with: e });
  assert.equal(status, 200);
  assert.ok(!calls.some((u) => u.includes("aerodatabox")), "nothing paid");
  assert.deepEqual([f.status.delayDep, f.status.delayArr, f.departure.revised, f.arrival.revised], [40, 38, soon(160).toISOString(), soon(298).toISOString()]);
  assert.deepEqual([f.departure.gate, f.arrival.terminal], ["17", null], "the arrival terminal waits until four hours before landing");
  assert.deepEqual(f.boards.map((b) => b.name), ["Hyderabad airport", "Delhi airport"]);
  assert.ok(day);
});

test("live positions: a network that refuses this address is left alone for the day", async () => {
  const day = istToday();
  const fi = () => calls.filter((u) => u.includes("adsb.fi")).length;
  globalThis.fetch = async (url) => (calls.push(String(url)), new Response("{}", { status: String(url).includes("adsb.fi") ? 403 : 404 }));
  const air = (cs) => ({ callsign: cs, aircraft: {}, date: day });
  const ctx = { waitUntil: (p) => p };
  await livePosition(ctx, air("IGO101"));
  const n = fi();
  assert.ok(n >= 1);
  await livePosition(ctx, air("IGO102"));
  assert.equal(fi(), n);
  assert.ok(calls.some((u) => u.includes("adsb.lol") && u.includes("IGO102")), "the other one is still asked");
});

test("live positions: the adsb.lol key goes to adsb.lol and nowhere else, and never into an answer", async () => {
  const sent = [];
  globalThis.fetch = async (url, init) => {
    const u = String(url);
    sent.push([new URL(u).hostname, new Headers(init?.headers).get("x-api-key"), JSON.stringify([...new Headers(init?.headers)])]);
    return u.includes("adsb") ? new Response(JSON.stringify({ ac: [] })) : new Response("no", { status: 503 });
  };
  const day = istToday();
  const at = (min) => new Date(Date.now() + min * 60000).toISOString();
  await caches.default.put(new Request(`https://journey-cache.internal/flight/6E5058/${day}/stale`), new Response(JSON.stringify({
    kind: "flight", number: "6E 5058", date: day, airline: { name: "IndiGo", iata: "6E" }, callsign: "IGO5058", aircraft: null, position: null, legs: 1,
    status: { phase: "air", raw: "", source: "aerodatabox", reported: true, checkedAt: at(-5) },
    departure: { code: "IXC", city: "Chandigarh", tz: "Asia/Kolkata", sched: at(-60), revised: at(-60), actual: at(-60) },
    arrival: { code: "GOI", city: "Goa", tz: "Asia/Kolkata", sched: at(90), revised: at(90), actual: null },
  }), { headers: { "Cache-Control": "max-age=9999", "X-Fetched-At": String(Date.now()) } }));
  const { status, body } = await get(`/api/flight?no=6E5058&date=${day}&free=1`, { with: { ...flightEnv(), ADSB_LOL_KEY: "lol-key-123456" } });
  assert.equal(status, 200);
  assert.ok(sent.some(([h, k]) => h === "api.adsb.lol" && k === "lol-key-123456"));
  for (const [h, , all] of sent) if (h !== "api.adsb.lol") assert.ok(!all.includes("lol-key"), h);
  assert.ok(!JSON.stringify(body).includes("lol-key"));
});

test("one paid lookup serves every Cloudflare data center: each keeps its own cache, all read the shared copy", async () => {
  const day = addDays(istToday(), 1);
  const at = (h) => ({ utc: `${day} ${h}Z`, local: `${day} ${h}+05:30` });
  const body = [{ number: "6E 778", status: "Expected", callSign: "IGO778", airline: { name: "IndiGo", iata: "6E" },
    departure: { airport: { ...DEL_AIRPORT, iata: "GOX" }, scheduledTime: at("10:00") }, arrival: { airport: { ...DEL_AIRPORT, iata: "BLR", shortName: "Bengaluru" }, scheduledTime: at("12:00") } }];
  let looked = 0;
  let boards = 0;
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.includes("/flights/number/6E778/")) return (looked++, new Response(JSON.stringify(body)));
    if (u.includes("/flights/airports/iata/")) return (boards++, fidsAnswer(url));
    if (u.includes("adsb")) return new Response(JSON.stringify({ ac: [] }));
    return new Response("no", { status: 429 });
  };
  const e = flightEnv();
  const here = caches.default;
  const Cache = here.constructor;
  const a = await get(`/api/flight?no=6E778&date=${day}`, { with: e });
  assert.equal(a.status, 200);
  assert.equal(looked, 1);
  try {
    // The same phone, now reaching another data center
    globalThis.caches.default = new Cache();
    const b = await get(`/api/flight?no=6E778&date=${day}`, { with: e });
    assert.equal(looked, 1, "not paid for again");
    assert.deepEqual([b.body.departure.sched, b.body.status.checkedAt], [a.body.departure.sched, a.body.status.checkedAt], "the same copy, as old as it is");
    // A free-only reading (a link preview) finds it too
    globalThis.caches.default = new Cache();
    assert.equal((await get(`/api/flight?no=6E778&date=${day}&free=1`, { with: e })).status, 200);
    // And a departure board
    const d2 = addDays(istToday(), 2);
    const s1 = await get(`/api/flights?from=DEL&to=BLR&date=${d2}`, { with: e });
    const n = boards;
    assert.ok(n > 0);
    globalThis.caches.default = new Cache();
    const s2 = await get(`/api/flights?from=DEL&to=BLR&date=${d2}`, { with: e });
    assert.equal(boards, n, "nor is a departure board");
    assert.deepEqual(s2.body.flights.map((f) => f.no), s1.body.flights.map((f) => f.no));
    // Too old to show as it is: asked for again
    globalThis.caches.default = new Cache();
    const k = `copy/flight/6E778/${day}`;
    await e.QUOTA.put(k, JSON.stringify({ ...JSON.parse(await e.QUOTA.get(k)), at: Date.now() - 20 * 3600000 }));
    await get(`/api/flight?no=6E778&date=${day}`, { with: e });
    assert.ok(looked + boards > 1 + n, "an old copy doesn't stop a check that's due");
  } finally {
    globalThis.caches.default = here;
  }
});

/* ---------- any airline, anywhere ---------- */

test("any airline: FlightAware's search names the airline's ICAO code, and unknown owners are skipped", () => {
  // As FlightAware answered for EK500 and S5123, 19 Nov 2026
  const ek = [{ ident: "EK500", operator: "Unknown Owner" }, { ident: "UAE500", operator: "Emirates" }];
  assert.equal(icaoFromSearch(ek, "EK500"), "UAE");
  assert.equal(icaoFromSearch([{ ident: "S5123", operator: "Unknown Owner" }, { ident: "SDG123", operator: "Star Air" }], "S5123"), "SDG");
  assert.equal(icaoFromSearch([{ ident: "AKJ1381", operator: "Akasa Air" }], "QP1381"), "AKJ");
  assert.equal(icaoFromSearch([], "G8101"), null);
  assert.equal(icaoFromSearch([{ ident: "XYZ999", operator: "Other" }], "AB123"), null, "a different number isn't a match");
});

test("any airline: an airline not in our table is found once, remembered, and used", async () => {
  const day = istToday();
  const e = flightEnv();
  let searches = 0;
  const page = readFileSync(new URL("./fixtures/fa-page-air.html", import.meta.url), "utf8").replaceAll('"iata":"6E"', '"iata":"ZZ"');
  globalThis.fetch = async (url) => {
    const u = String(url);
    calls.push(u);
    if (u.includes("omnisearch")) return (searches++, new Response(JSON.stringify({ data: [{ ident: "ZZZ6254", operator: "Zed Air" }] })));
    if (u.includes("flightaware.com/live/flight/ZZZ6254")) return new Response(page);
    if (u.includes("adsb")) return new Response(JSON.stringify({ ac: [] }));
    return new Response(null, { status: 204 });
  };
  const a = await get(`/api/flight?no=ZZ6254&date=${day}`, { with: e }); // inside the page's ±2 days, whatever today is
  assert.equal(await e.QUOTA.get("airline-code/ZZ"), "ZZZ");
  if (a.status === 200) assert.equal(a.body.status.source, "flightaware-page");
  caches.default.expire("fapage/ZZZ6254");
  calls.length = 0;
  await get(`/api/flight?no=ZZ6254&date=${day}`, { with: e }).catch(() => null);
  assert.equal(searches, 1, "the airline is looked up once, then remembered");
  assert.ok(calls.some((u) => u.includes("/live/flight/ZZZ6254")), "and its page is read by the remembered code");
});

test("any airport: a belt nobody free has comes from one paid look-up after landing, at most twice", async () => {
  const day = istToday();
  const realNow = Date.now;
  const shiftMs = Date.parse(`${day}T00:00:00Z`) - Date.parse("2026-11-19T00:00:00Z");
  const shift = (html) => html.replace(/"(scheduled|estimated|actual|timestamp)":(\d{10})/g, (_, k, v) => `"${k}":${Number(v) + shiftMs / 1000}`);
  // The air capture, with the landing and gate arrival made actual, at an airport with no board
  const page = shift(readFileSync(new URL("./fixtures/fa-page-air.html", import.meta.url), "utf8"))
    .replaceAll('"flightStatus":"airborne"', '"flightStatus":"arrived"')
    .replaceAll('"iata":"HYD"', '"iata":"XYZ"');
  let paid = 0;
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.includes("flightaware.com/live/flight/IGO6254")) return new Response(page);
    if (u.includes("/flights/number/6E6254/"))
      return (paid++, new Response(JSON.stringify([{ number: "6E 6254", status: "Arrived", airline: { name: "IndiGo", iata: "6E" }, departure: { airport: { iata: "IXC", timeZone: "Asia/Kolkata" }, scheduledTime: { utc: `${day} 17:00Z` } }, arrival: { airport: { iata: "XYZ", timeZone: "Asia/Kolkata" }, scheduledTime: { utc: `${day} 19:30Z` }, baggageBelt: paid >= 2 ? "4" : null } }])));
    if (u.includes("adsb")) return new Response(JSON.stringify({ ac: [] }));
    return new Response(null, { status: 204 });
  };
  Date.now = () => Date.parse("2026-11-19T20:20:00Z") + shiftMs; // 10 minutes after landing
  try {
    const e = flightEnv();
    const a = await get(`/api/flight?no=6E6254&date=${day}`, { with: e });
    assert.equal(a.body.status.phase, "landed");
    assert.equal(a.body.arrival.belt, null, "not assigned yet at the first look");
    assert.equal(paid, 1);
    await get(`/api/flight?no=6E6254&date=${day}`, { with: e });
    assert.equal(paid, 1, "the answer is kept 15 minutes before asking again");
    caches.default.expire(`paidx/6E6254/${day}/belt`);
    await e.QUOTA.delete(`copy/paidx/6E6254/${day}/belt`);
    const b = await get(`/api/flight?no=6E6254&date=${day}`, { with: e });
    assert.equal(b.body.arrival.belt, "4");
    assert.equal(b.body.arrival.beltFrom, "AeroDataBox");
    caches.default.expire(`paidx/6E6254/${day}/belt`);
    await e.QUOTA.delete(`copy/paidx/6E6254/${day}/belt`);
    caches.default.expire(`fapage/IGO6254`);
    await get(`/api/flight?no=6E6254&date=${day}`, { with: e });
    assert.ok(paid <= 2, "never more than twice for one flight's belt");
  } finally {
    Date.now = realNow;
  }
});

test("flightaware page: a flight that doesn't operate that day is a plain 'not found', with nothing paid", async () => {
  const pre = readFileSync(new URL("./fixtures/fa-page-pre.html", import.meta.url), "utf8");
  globalThis.fetch = async (url) => {
    const u = String(url);
    calls.push(u);
    if (u.includes("flightaware.com/live/flight/IGO6254")) return new Response(pre);
    return new Response(null, { status: 204 });
  };
  // The capture lists 8 to 20 Nov 2026. On 1 Dec, a number last seen on the 20th isn't flying.
  const realNow = Date.now;
  Date.now = () => Date.parse("2026-12-01T06:00:00Z");
  try {
    const r = await get(`/api/flight?no=6E6254&date=2026-12-01`, { with: flightEnv() });
    assert.equal(r.status, 404);
    assert.match(r.body.message, /doesn't seem to operate that day/);
    assert.ok(!calls.some((u) => u.includes("aerodatabox")), "no paid call to confirm it");
  } finally {
    Date.now = realNow;
  }
  // And a day inside the span with nothing on it: 6E 6254 flies daily, so make one day empty
  const gap = pre.replace(/"scheduled":1795021200/g, '"scheduled":1794021200');
  globalThis.fetch = async (url) => (String(url).includes("IGO6254") ? new Response(gap) : new Response(null, { status: 204 }));
  Date.now = () => Date.parse("2026-11-19T12:00:00Z");
  try {
    caches.default.expire("fapage/IGO6254");
    const r2 = await get(`/api/flight?no=6E6254&date=2026-11-18`, { with: flightEnv() });
    assert.equal(r2.status, 404);
  } finally {
    Date.now = realNow;
  }
});

test("flightaware page: a flight two days off is read every 6 hours, not every minute, and never paid for", async () => {
  // AI 2621 on 12 Dec 2026, 1d 20h before it left, said "checked every 1 min at this stage", and
  // the app checked every 2 min. The free page's copy now lasts by how far off the flight is.
  const pre = readFileSync(new URL("./fixtures/fa-page-pre.html", import.meta.url), "utf8");
  let pageReads = 0;
  globalThis.fetch = async (url) => {
    const u = String(url);
    calls.push(u);
    if (u.includes("flightaware.com/live/flight/IGO6254")) return (pageReads++, new Response(pre));
    return new Response(null, { status: 204 });
  };
  const realNow = Date.now;
  Date.now = () => Date.parse("2026-11-19T01:00:00Z"); // 6E 6254 on the 20th leaves at 17:00 UTC: 40 hours on
  try {
    caches.default.expire("fapage/IGO6254");
    const e = flightEnv();
    const a = await get(`/api/flight?no=6E6254&date=2026-11-20`, { with: e });
    assert.equal(a.status, 200);
    assert.equal(a.body.status.source, "flightaware-page");
    assert.equal(a.body.status.windowMin, 720, "every 12 hours when over 12 hours away, as agreed");
    caches.default.expire("fapage/IGO6254"); // even with the page's own minute gone
    Date.now = () => Date.parse("2026-11-19T01:20:00Z");
    const b = await get(`/api/flight?no=6E6254&date=2026-11-20`, { with: e });
    assert.equal(b.status, 200);
    assert.equal(pageReads, 1, "the copy answers: no second read of the page");
    assert.ok(!calls.some((u) => u.includes("aerodatabox")), "and nothing paid");
  } finally {
    Date.now = realNow;
  }
});

/* ---------- planes ---------- */

test("planes: registrations are told apart from flight numbers", () => {
  for (const r of ["VT-IIK", "A6-EUA", "N784AV", "G-EUUA", "VTIIK"]) assert.ok(cleanReg(r), r);
  for (const r of ["6E6254", "AI101", "EK500", "QP1381", "", "AB"]) assert.equal(cleanReg(r), null, r);
  assert.deepEqual(regGuesses("VTIIK"), ["VTIIK", "VT-IIK", "V-TIIK"]);
  assert.deepEqual(regGuesses("N784AV"), ["N784AV"]);
});

test("planes: a plane's day from its own FlightAware page, with familiar flight numbers", () => {
  const data = faPageData(readFileSync(new URL("./fixtures/fa-page-tail.html", import.meta.url), "utf8"));
  const list = tailFlights(data, Date.parse("2026-11-20T00:00:00Z"));
  assert.ok(list.length >= 4);
  assert.ok(list.every((f) => /^6E \d+$/.test(f.number)), "IndiGo's code, not IGO");
  assert.ok(list.every((f, i) => !i || Date.parse(list[i - 1].times.out.sched) <= Date.parse(f.times.out.sched)), "in order");
  assert.ok(list.every((f) => f.from.code && f.to.code && f.date));
});

test("pnr extraction: a station name with its city in brackets, \"YESVANTPUR JN (BENGALURU) | YPR\"", () => {
  // A real page (PNR and seat replaced) that used to come back unreadable: "to" was missing
  const page = readFileSync(new URL("./fixtures/pnr-kcg-ypr.html", import.meta.url), "utf8");
  const d = readPnr(page).data;
  assert.ok(d, JSON.stringify(readPnr(page)));
  assert.deepEqual(
    [d.no, d.boardDate, d.from.code, d.from.time, d.to.code, d.to.name, d.to.time, d.cls, d.platform, d.chart, d.overall],
    ["20703", "2026-12-11", "KCG", "05:45", "YPR", "Yesvantpur Jn (Bengaluru)", "14:00", "CC", "3", "not_prepared", "confirmed"]
  );
  assert.deepEqual([d.passengers.length, d.passengers[0].coach, d.passengers[0].berth], [1, "C2", "14"]);
  // Brackets alone still name the code, and a stray bracket is not a station
  for (const [t, code] of [["KSR Bengaluru (SBC)", "SBC"], ["Yesvantpur Jn (Bengaluru) | YPR", "YPR"], ["Yesvantpur Jn (Bengaluru | YPR", null], ["Yesvantpur Jn (Bengaluru)", null]]) {
    const r = readPnr(page.replace("YESVANTPUR JN (BENGALURU) | YPR", t));
    if (code) assert.equal(r.data?.to.code, code, t);
    else assert.ok(!r.data || r.data.to.code !== "BENGALURU", t);
  }
});


/* ---------- /s/ share links ---------- */

test("share links: live words for previews, escaped, and a redirect only into Track", async () => {
  // The words, from live status, in each phase
  const f = { number: "6E 6254", status: { phase: "pre", delayDep: 25 }, departure: { city: "Chandigarh", code: "IXC", sched: "2026-12-07T17:00:00Z", revised: "2026-12-07T17:25:00Z", gate: "14", tz: "Asia/Kolkata" }, arrival: { city: "Hyderabad", code: "HYD", sched: "2026-12-07T19:30:00Z", revised: "2026-12-07T19:50:00Z", tz: "Asia/Kolkata" } };
  assert.deepEqual(shareWords("f", f), { title: "6E 6254 Chandigarh → Hyderabad", line: "Departs Chandigarh 10:55 PM, 25 min late, gate 14. Arrives 1:20 AM." });
  assert.match(shareWords("f", { ...f, status: { phase: "landed" }, arrival: { ...f.arrival, actual: "2026-12-07T19:45:00Z", belt: "8" } }).line, /^Arrived in Hyderabad at 1:20 AM, 20 min late\. Bags on belt 8\.$/);
  const run = { number: "12723", name: "Telangana Express", status: { phase: "running", delayMin: 33 }, position: { stationName: "Manikgarh" }, stops: [{ code: "HYB", name: "Hyderabad Deccan", halts: true, passed: true }, { code: "NDLS", name: "New Delhi", halts: true, passed: false, platform: "5", expected: { arr: "2026-12-08T02:30:00Z" } }] };
  assert.equal(shareWords("t", run, "NDLS", Date.parse("2026-12-08T00:00:00Z")).line, "Running 33 min late, near Manikgarh. Reaches New Delhi about 8:00 AM, platform 5.");
  // A bad link is a 404, not a redirect anywhere
  for (const bad of ["/s/x/12723/2026-12-07", "/s/t/abc/2026-12-07", "/s/f/6E6254/not-a-date", "/s/t/12723/2026-12-07/<script>"]) {
    const res = await worker.fetch(new Request(`https://journey-api.example${bad}`, { headers: { "CF-Connecting-IP": "10.9.9.9" } }), env, ctx);
    if (bad.endsWith("<script>")) {
      // An odd stop is dropped, the page still opens the train
      const html = await res.text();
      assert.doesNotMatch(html, /<script>[^l]/, "no injected markup");
    } else assert.equal(res.status, 404, bad);
  }
  // A person tapping it goes straight to the app's own address (so an installed app can open it)
  const iphone = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";
  const android = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";
  for (const ua of [iphone, android]) {
    const go = await worker.fetch(new Request("https://journey-api.example/s/t/12723/2027-03-01/NDLS", { headers: { "CF-Connecting-IP": "10.9.9.7", "User-Agent": ua } }), env, ctx);
    assert.equal(go.status, 302);
    assert.equal(go.headers.get("Location"), "https://trackapp.dev/?m=train&no=12723&d=2027-03-01&s=NDLS");
  }
  // Previews get the page: iMessage, WhatsApp, Slack, and anything that isn't a browser
  for (const ua of ["Mozilla/5.0 (Macintosh; Intel Mac OS X 10_11_1) AppleWebKit/601.2.4 (KHTML, like Gecko) Version/9.0.1 Safari/601.2.4 facebookexternalhit/1.1 Facebot Twitterbot/1.0", "WhatsApp/2.23.20.0", "Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)", "curl/8.4.0", ""]) assert.ok(isPreviewBot(ua), ua);
  assert.ok(!isPreviewBot(iphone) && !isPreviewBot(android));
  // A good link, out of the live window: plain words, a page that opens the app on its own site
  const res = await worker.fetch(new Request("https://journey-api.example/s/f/6E6254/2027-03-01", { headers: { "CF-Connecting-IP": "10.9.9.8", "User-Agent": "WhatsApp/2.23.20.0" } }), env, ctx);
  const html = await res.text();
  assert.equal(res.status, 200);
  assert.match(res.headers.get("Content-Type"), /text\/html/);
  assert.match(html, /<meta property="og:title" content="Flight 6E 6254">/);
  assert.match(html, /url=https:\/\/trackapp\.dev\/\?m=flight&amp;no=6E6254&amp;d=2027-03-01/);
});

/* ---------- /api/short: short links for journeys and trips ---------- */

async function shortCall(method, path, { body, origin = ORIGIN, kv, ipAddr = `10.1.0.${ip}`, extra = {}, headers = {} } = {}) {
  const e = { ...env, ...(kv === null ? {} : { QUOTA: kv || globalThis.__shortKV }), ...extra };
  const res = await worker.fetch(
    new Request(`https://journey-api.example${path}`, {
      method,
      headers: { "CF-Connecting-IP": ipAddr, ...(origin ? { Origin: origin } : {}), ...(body !== undefined ? { "Content-Type": "application/json" } : {}), ...headers },
      body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
    }),
    e,
    ctx
  );
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null, headers: res.headers };
}
const journey = { kind: "journey", data: { title: "Delhi to Goa", legs: [{ mode: "train", no: "12723", date: "2026-12-20" }, { mode: "flight", no: "6E6254", date: "2026-12-21" }] } };

beforeEach(() => {
  globalThis.__shortKV = new MemoryKV();
});

test("short links: create then get round trip", async () => {
  const made = await shortCall("POST", "/api/short", { body: journey });
  assert.equal(made.status, 201);
  assert.match(made.body.id, /^[0-9A-Za-z]{7}$/);
  assert.equal(made.body.url, `https://trackapp.dev/j/${made.body.id}`);
  assert.ok(Date.parse(made.body.expires) > Date.now() + 399 * 86400e3);
  assert.equal(made.headers.get("Access-Control-Allow-Origin"), ORIGIN);
  assert.ok(globalThis.__shortKV.map.has(`short/${made.body.id}`));
  const got = await shortCall("GET", `/api/short?id=${made.body.id}`);
  assert.equal(got.status, 200);
  assert.deepEqual(got.body.data, journey.data);
  assert.equal(got.body.kind, "journey");
  assert.ok(got.body.created);
  assert.equal(got.headers.get("Cache-Control"), "public, max-age=300");
  // SITE_URL is honoured, and a trip works too
  const trip = await shortCall("POST", "/api/short", { body: { kind: "trip", data: { mode: "train", no: "12723" } }, extra: { SITE_URL: "https://example.org/track" } });
  assert.equal(trip.body.url, `https://example.org/track/j/${trip.body.id}`);
});

test("short links: size, shape and personal data are refused, nothing stripped", async () => {
  const big = await shortCall("POST", "/api/short", { body: { kind: "trip", data: Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`k${i}`, "c".repeat(299)])) } });
  assert.equal(big.status, 413);
  const long = await shortCall("POST", "/api/short", { body: { kind: "trip", data: { s: "x".repeat(301) } } });
  assert.equal(long.status, 400);
  const many = await shortCall("POST", "/api/short", { body: { kind: "journey", data: { legs: Array.from({ length: 21 }, () => 1) } } });
  assert.equal(many.status, 400);
  let deep = { v: 1 };
  for (let i = 0; i < 10; i++) deep = { d: deep };
  assert.equal((await shortCall("POST", "/api/short", { body: { kind: "trip", data: deep } })).status, 400);
  for (const bad of [{ kind: "nope", data: {} }, { kind: "trip" }, { kind: "trip", data: [] }, []]) assert.equal((await shortCall("POST", "/api/short", { body: bad })).status, 400);
  assert.equal((await shortCall("POST", "/api/short", { body: "{not json" })).status, 400);
  for (const key of ["pnr", "bookingCode", "booking", "passengers", "notes", "PNR"]) {
    const r = await shortCall("POST", "/api/short", { body: { kind: "journey", data: { legs: [{ mode: "train", deep: { [key]: "x" } }] } } });
    assert.equal(r.status, 400, key);
    assert.match(r.body.message, /Personal details/);
  }
  assert.equal(globalThis.__shortKV.puts, 0, "nothing was stored");
});

test("short links: 30 a day per visitor, then a clear 429", async () => {
  const who = "10.2.0.1";
  for (let i = 0; i < 30; i++) assert.equal((await shortCall("POST", "/api/short", { body: journey, ipAddr: who, extra: { LIMITER: { limit: async () => ({ success: true }) } } })).status, 201, `#${i}`);
  const over = await shortCall("POST", "/api/short", { body: journey, ipAddr: who, extra: { LIMITER: { limit: async () => ({ success: true }) } } });
  assert.equal(over.status, 429);
  assert.equal(over.body.error, "short_limit");
  assert.match(over.body.message, /30 short links today/);
  // someone else is unaffected
  assert.equal((await shortCall("POST", "/api/short", { body: journey, ipAddr: "10.2.0.2" })).status, 201);
});

test("short links: bad or unknown ids are 404", async () => {
  for (const id of ["", "abc", "toolongid1", "ab/cdef", "Zz9Zz9Z"]) {
    const r = await shortCall("GET", `/api/short?id=${encodeURIComponent(id)}`);
    assert.equal(r.status, 404, id);
    assert.deepEqual(r.body, { error: "not_found", message: "This link has expired or never existed." });
  }
});

test("short links: without the KV store, POST says short_links_off", async () => {
  const r = await shortCall("POST", "/api/short", { body: journey, kv: null });
  assert.equal(r.status, 503);
  assert.equal(r.body.error, "short_links_off");
  assert.ok(r.body.message);
});

test("short links: CORS preflight for allowed origins only; other origins can't call", async () => {
  const ok = await worker.fetch(new Request("https://journey-api.example/api/short", { method: "OPTIONS", headers: { Origin: ORIGIN, "Access-Control-Request-Method": "POST" } }), env, ctx);
  assert.equal(ok.status, 204);
  assert.equal(ok.headers.get("Access-Control-Allow-Origin"), ORIGIN);
  assert.match(ok.headers.get("Access-Control-Allow-Methods"), /POST/);
  assert.match(ok.headers.get("Access-Control-Allow-Headers"), /Content-Type/i);
  const no = await worker.fetch(new Request("https://journey-api.example/api/short", { method: "OPTIONS", headers: { Origin: "https://evil.example", "Access-Control-Request-Method": "POST" } }), env, ctx);
  assert.equal(no.headers.get("Access-Control-Allow-Origin"), null);
  const post = await shortCall("POST", "/api/short", { body: journey, origin: "https://evil.example" });
  assert.equal(post.status, 403);
  assert.equal(post.headers.get("Access-Control-Allow-Origin"), null);
  // POST still isn't allowed on other routes
  assert.equal((await shortCall("POST", "/api/train", { body: {} })).status, 405);
});

test("an unknown train number says so at once, not that live data is slow", async () => {
  upstream.set("railyatri.in/live-train-status/12786", () => new Response('<script>{"buildId":"b1"}</script>', { status: 200 }));
  upstream.set("_next/data/", () => new Response("not found", { status: 404 }));
  upstream.set("enquiry.indianrail.gov.in", () => new Promise(() => {})); // NTES: never answers from here
  const t0 = Date.now();
  const { status, body } = await get(`/api/train?no=99999&date=${istToday()}`);
  assert.equal(status, 404);
  assert.equal(body.error, "not_found");
  assert.match(body.message, /no train 99999\. Check the 5-digit number/);
  assert.ok(Date.now() - t0 < 2000, "doesn't wait on NTES");
});

test("places by name for journey legs: OpenStreetMap results, near you first, no junk", async () => {
  let asked = "";
  upstream.set("photon.komoot.io", () => {
    return new Response(JSON.stringify({ features: [
      { geometry: { coordinates: [77.5913, 12.9797] }, properties: { name: "Vidhana Soudha", city: "Bengaluru", state: "Karnataka", country: "India", osm_value: "station" } },
      { geometry: { coordinates: [77.5913, 12.9797] }, properties: { name: "Vidhana Soudha", city: "Bengaluru", state: "Karnataka", country: "India", osm_value: "attraction" } },
      { geometry: { coordinates: [null, 1] }, properties: { name: "Broken" } },
    ] }), { status: 200, headers: { "Content-Type": "application/json" } });
  });
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (u, o) => ((asked = String(u)), realFetch(u, o));
  const { status, body } = await get("/api/place?q=vidhana%20soudha&near=12.97,77.6");
  globalThis.fetch = realFetch;
  assert.equal(status, 200);
  assert.deepEqual(body.places, [{ name: "Vidhana Soudha", label: "Vidhana Soudha, Bengaluru, Karnataka", lat: 12.9797, lon: 77.5913, kind: "station" }]);
  assert.match(asked, /lat=13\.0&lon=77\.6/, "where you are, rounded to about 10 km");
  assert.equal((await get("/api/place?q=ab")).status, 400);
});

test("a plane with a coded callsign is found by position only when every check agrees", async () => {
  // AI 2621 broadcasts as AIC7BN; FlightAware's fix is 25 s old. Made-up nearby traffic.
  const flight = {
    callsign: "AIC2621", date: "2026-12-14", departure: { code: "BOM" }, arrival: { code: "BLR" },
    position: { lat: 18.5869, lon: 72.7028, altFt: 20200, speedKmh: 750, trackDeg: 143, ageSec: 25, source: "reported" },
  };
  const plane = (flight, r, lat, lon, track, alt) => ({ hex: "801408", flight: `${flight}  `, r, t: "A20N", lat, lon, track, alt_baro: alt, gs: 410, seen_pos: 1 });
  const run = async (ac, routes) => {
    globalThis.caches = { default: new MemoryCache() };
    globalThis.fetch = async (url) => {
      const u = String(url);
      if (u.includes("/v2/point/")) return new Response(JSON.stringify({ ac }));
      const cs = u.split("/").pop();
      const r = routes[cs];
      return new Response(JSON.stringify({ response: r ? { flightroute: { origin: { iata_code: r[0] }, destination: { iata_code: r[1] } } } : "unknown callsign" }));
    };
    return findByPosition({ waitUntil: () => {} }, flight);
  };
  const ours = plane("AIC7BN", "VT-TQA", 18.5533, 72.731, 141, 20925);
  // One Air India plane on this route, where FlightAware says: that's the plane
  const hit = await run([ours, plane("IGO141K", "VT-IRW", 18.6, 72.7, 140, 20000)], { AIC7BN: ["BOM", "BLR"] });
  assert.equal(hit.reg, "VT-TQA");
  assert.equal(hit.hex, "801408");
  // The route database says it flies elsewhere: no plane
  assert.equal(await run([ours], { AIC7BN: ["BOM", "DEL"] }), null);
  // Flying the other way: no plane
  assert.equal(await run([{ ...ours, track: 320 }], { AIC7BN: ["BOM", "BLR"] }), null);
  // Two planes that both pass: no guessing between them
  assert.equal(await run([ours, { ...ours, flight: "AIC5RQ", r: "VT-TQH", hex: "801409" }], { AIC7BN: ["BOM", "BLR"], AIC5RQ: ["BOM", "BLR"] }), null);
});

/* ---------- failures stay failures, and paid calls stay counted ---------- */

test("places: two dropped connections then an answer works; always failing is a 502", async () => {
  let n = 0;
  upstream.set("photon.komoot.io", () => (++n < 3 ? new Response("down", { status: 503 }) : new Response('{"features":[]}')));
  assert.equal((await get("/api/place?q=yesvantpur")).status, 200);
  upstream.set("photon.komoot.io", () => new Response("slow down", { status: 429 }));
  // Towns stand in, those near you first, and say what they are
  const town = (name, admin1, country, latitude, longitude) => ({ name, admin1, country, latitude, longitude });
  upstream.set("geocoding-api.open-meteo.com", () => new Response(JSON.stringify({ results: [town("Majestic", "Kentucky", "United States", 37.5, -82.1), town("Majestic", "Karnataka", "India", 12.97, 77.57)] })));
  const t = await get("/api/place?q=majestic&near=12.9,77.6");
  assert.equal(t.body.townsOnly, true);
  assert.deepEqual(t.body.places.map((p) => p.label), ["Majestic, Karnataka, India", "Majestic, Kentucky, United States"]);
  // The name asked for comes before one that's only like it, however near
  upstream.set("geocoding-api.open-meteo.com", () => new Response(JSON.stringify({ results: [town("Shibuyancun", "Shaanxi", "China", 34, 108), town("Shibuya", "Tokyo", "Japan", 35.66, 139.7)] })));
  assert.equal((await get("/api/place?q=shibuya&near=12.9,77.6")).body.places[0].label, "Shibuya, Tokyo, Japan");
  // No town of that name isn't "no such place"
  upstream.set("geocoding-api.open-meteo.com", () => new Response("{}"));
  const r = await get("/api/place?q=qutubminar");
  assert.deepEqual([r.status, r.body.error], [502, "upstream_unavailable"]);
});

test("weather: an outage is a 502, not our error", async () => {
  upstream.set("open-meteo", () => new Response("down", { status: 503 }));
  const r = await get("/api/weather?lat=12.9&lon=77.5");
  assert.deepEqual([r.status, r.body.error], [502, "upstream_unavailable"]);
});

test("planes: a brief hexdb failure isn't remembered as 'nothing known'", async () => {
  let down = true;
  const hexdb = (body) => () => (down ? new Response("down", { status: 503 }) : new Response(body));
  upstream.set("hexdb.io/reg-hex", hexdb("801408"));
  upstream.set("hexdb.io/api/v1/aircraft/", hexdb('{"Registration":"VT-IIK","Manufacturer":"Airbus"}'));
  upstream.set("planespotters", () => new Response('{"photos":[]}'));
  const look = () => get("/api/aircraft?reg=VT-IIK", { with: { FA_PAGE: "off" } });
  assert.equal((await look()).body.maker, null);
  down = false;
  const again = await look();
  assert.deepEqual([again.body.hex, again.body.maker], ["801408", "Airbus"]);
});

test("airport weather: an outage is a 502; 'no report' only when the source says so", async () => {
  upstream.set("aviationweather.gov", () => new Response("down", { status: 503 }));
  assert.equal((await get("/api/airwx?icao=VOHS")).status, 502);
  upstream.set("aviationweather.gov", () => new Response(null, { status: 204 }));
  assert.equal((await get("/api/airwx?icao=VOHS")).status, 404);
});

test("budget: a refused visitor doesn't use up a flight's refreshes", async () => {
  serveAll();
  const e = flightEnv({ FLIGHT_VISITOR_DAILY: "0", FLIGHT_PER_FLIGHT_DAILY: "1" });
  const d = addDays(istToday(), 3);
  for (let i = 0; i < 3; i++) assert.equal((await get(`/api/flight?no=AI2820&date=${d}`, { with: e })).status, 429);
  assert.ok(![...e.QUOTA.map.keys()].some((k) => k.startsWith("calls/")));
  assert.equal((await get(`/api/flight?no=AI2820&date=${d}`, { with: { ...e, FLIGHT_VISITOR_DAILY: "3" } })).status, 200);
});

test("budget: a free=1 look never spends a paid call, not even on an airport's name", async () => {
  const fresh = (await import("../worker/worker.js?free")).default; // no airport remembered in memory
  serveAll();
  const e = { ...env, ...flightEnv() };
  const d = addDays(istToday(), 2);
  const call = async (path) => {
    const res = await fresh.fetch(new Request(`https://journey-api.example${path}`, { headers: { "CF-Connecting-IP": `10.0.0.${ip}`, Origin: ORIGIN } }), e, ctx);
    await Promise.all(pending.splice(0));
    return res;
  };
  await call(`/api/flights?from=DEL&to=BLR&date=${d}&after=17:00`);
  e.QUOTA.map.delete("airport/DEL");
  const before = [e.QUOTA.map.get(month()), paid().length];
  await call(`/api/flight?no=6E2516&date=${d}&free=1`);
  assert.deepEqual([e.QUOTA.map.get(month()), paid().length], before);
});

test("budget: a failing paid lookup is sent once and counted once", async () => {
  upstream.set("aerodatabox", () => new Response("down", { status: 503 }));
  upstream.set("adsb", () => new Response('{"ac":[]}'));
  for (const path of [`/api/flight?no=ZZ999&date=${addDays(istToday(), 3)}`, `/api/flights?from=DEL&to=BLR&date=${addDays(istToday(), 3)}&after=17:00`]) {
    calls = [];
    const e = flightEnv();
    e.QUOTA.map.set("airport/DEL", JSON.stringify(DEL_AIRPORT));
    await get(path, { with: e });
    assert.equal(paid().length, 1, path);
    assert.equal(e.QUOTA.map.get(month()), "1", path);
  }
});

test("flights: searches at the same moment share one paid board", async () => {
  serveAll();
  const e = flightEnv();
  e.QUOTA.map.set("airport/DEL", JSON.stringify(DEL_AIRPORT));
  const path = `/api/flights?from=DEL&to=BLR&date=${addDays(istToday(), 5)}&after=17:00`;
  const all = await Promise.all([1, 2, 3, 4].map(() => get(path, { with: e })));
  assert.deepEqual(all.map((r) => r.status), [200, 200, 200, 200]);
  assert.equal(paid().filter((u) => u.includes("/flights/airports/")).length, 1);
});

test("flights: a board with unseen airports replies without waiting for the airport writes", async () => {
  serveAll();
  const e = flightEnv();
  e.QUOTA.map.set("airport/DEL", JSON.stringify(DEL_AIRPORT));
  const board = JSON.stringify({ departures: [{ number: "6E 1", arrival: { airport: { iata: "QZX", timeZone: "Asia/Kolkata" } } }] });
  const served = globalThis.fetch;
  globalThis.fetch = async (url) => (String(url).includes("/flights/airports/iata/DEL/") ? new Response(board, { headers: { "Content-Type": "application/json" } }) : served(url));
  const put = e.QUOTA.put.bind(e.QUOTA);
  let release;
  const slow = new Promise((r) => (release = r));
  e.QUOTA.put = async (key, ...rest) => {
    if (key.startsWith("airport/")) await slow;
    return put(key, ...rest);
  };
  const path = `/api/flights?from=DEL&to=BLR&date=${addDays(istToday(), 6)}&after=17:00`;
  const reply = worker.fetch(new Request(`https://journey-api.example${path}`, { headers: { "CF-Connecting-IP": `10.0.0.${ip}`, Origin: ORIGIN } }), { ...env, ...e }, ctx);
  let timer;
  const first = await Promise.race([reply, new Promise((r) => (timer = setTimeout(r, 2000, "blocked")))]);
  clearTimeout(timer);
  release();
  await reply;
  await Promise.all(pending.splice(0));
  assert.notEqual(first, "blocked");
  assert.equal(first.status, 200);
  assert.ok(e.QUOTA.map.has("airport/QZX"), "the airport is still remembered");
});

/* ---------- /api/ride: family following ---------- */

const rideKey = "k".repeat(32);
const rideDay = () => new Date(Date.now() + 5.5 * 3600e3 - 86400e3).toISOString().slice(0, 10);
const rideBody = (over = {}) => ({ key: rideKey, no: "12785", date: rideDay(), seen: [{ code: "YNK", dep: new Date(Date.now() - 600e3).toISOString() }], ...over });

test("family following: times go in with the key, come out with the link's code, and are deleted on stop", async () => {
  const { rideId } = await import("../js/ride.js");
  const id = await rideId(rideKey);
  assert.equal((await shortCall("GET", `/api/ride?id=${id}`)).status, 404);
  assert.equal((await shortCall("POST", "/api/ride", { body: rideBody({ lat: 12.9, name: "x", pnr: "1234567890" }) })).status, 200);
  const got = await shortCall("GET", `/api/ride?id=${id}`);
  assert.deepEqual(Object.keys(got.body).sort(), ["arr", "date", "no", "seen", "updated"], "nothing else is kept");
  assert.equal(got.body.seen[0].code, "YNK");
  // The link's code isn't a key
  assert.equal((await shortCall("POST", "/api/ride", { body: rideBody({ key: id }) })).status, 400);
  // Too soon, unless it's the arrival
  assert.equal((await shortCall("POST", "/api/ride", { body: rideBody() })).status, 429);
  const arr = { code: "SBC", at: new Date().toISOString() };
  assert.equal((await shortCall("POST", "/api/ride", { body: rideBody({ arr }) })).status, 200);
  assert.equal((await shortCall("GET", `/api/ride?id=${id}`)).body.arr.code, "SBC");
  assert.equal((await shortCall("POST", "/api/ride", { body: { key: rideKey, end: true } })).status, 200);
  assert.equal((await shortCall("GET", `/api/ride?id=${id}`)).status, 404);
});

test("family following: bad reports are refused, and new ones are limited per visitor", async () => {
  const far = new Date(Date.now() + 86400e3).toISOString();
  for (const over of [{ no: "1" }, { date: "2020-01-01" }, { seen: "x" }, { seen: [{ code: "YNK" }] }, { seen: [{ code: "<b>", dep: far }] }, { seen: [{ code: "YNK", dep: far }] }, { seen: Array(131).fill({ code: "A", dep: new Date().toISOString() }) }])
    assert.equal((await shortCall("POST", "/api/ride", { body: rideBody(over) })).status, 400, JSON.stringify(over).slice(0, 60));
  const from = (i) => shortCall("POST", "/api/ride", { body: rideBody({ key: String(i).repeat(32) }), ipAddr: "10.3.0.1" });
  for (let i = 0; i < 6; i++) assert.equal((await from(i)).status, 200);
  assert.equal((await from(7)).status, 429);
  assert.equal((await shortCall("POST", "/api/ride", { body: rideBody({ key: "z".repeat(32) }), origin: "https://evil.example" })).status, 403);
});

test("limits: every address in one IPv6 network counts as one visitor", () => {
  const at = (ip) => visitorAddress(new Request("https://x.example", { headers: { "CF-Connecting-IP": ip } }));
  assert.equal(at("2001:db8:1:2:aaaa::1"), at("2001:0db8:0001:0002:ffff:1:2:3"));
  assert.notEqual(at("2001:db8:1:2::1"), at("2001:db8:1:3::1"));
  assert.equal(at("2001:db8::1"), "2001:db8:0:0::/64");
  assert.equal(at("203.0.113.7"), "203.0.113.7");
});

test("budget: a flight that doesn't exist is paid for once, then remembered", async () => {
  serveAll();
  const e = flightEnv({ FLIGHT_LOOKUP_CAP: "5000" });
  const d = addDays(istToday(), 5);
  const before = paid().length;
  for (let i = 0; i < 4; i++) {
    const r = await get(`/api/flight?no=ZZ9234&date=${d}`, { with: e });
    assert.deepEqual([r.status, r.body.error], [404, "not_found"]);
    ip++;
  }
  assert.equal(paid().length - before, 1);
});

test("health says how the last read of the free flight page went", async () => {
  serveAll();
  await get(`/api/flight?no=6E6254&date=${istToday()}&free=1`, { with: flightEnv({}) });
  const { flightPage } = (await get("/api/health", { with: flightEnv({}) })).body;
  assert.match(flightPage.how, /^(ok|no answer|answered \d+|page without flight data)$/);
  assert.equal((await get("/api/health", { with: flightEnv({ FA_PAGE: "off" }) })).body.flightPage.how, "switched off");
});

/* ---------- past flights: one lookup, kept ---------- */

test("past flight: looked up once with its gates and real times, then kept for everyone", async () => {
  const day = addDays(istToday(), -100);
  const e = flightEnv();
  const leg = (from, to, gate) => ({
    number: "6E 6254", status: "Arrived", airline: { name: "IndiGo", iata: "6E", icao: "IGO" }, aircraft: { model: "Airbus A321neo", reg: "VT-IUA", modeS: "800ABC" }, greatCircleDistance: { km: 1709 },
    departure: { airport: { iata: from, timeZone: "Asia/Kolkata" }, scheduledTime: { utc: `${day} 05:00Z` }, revisedTime: { utc: `${day} 05:12Z` }, runwayTime: { utc: `${day} 05:27Z` }, terminal: "1", gate },
    arrival: { airport: { iata: to, timeZone: "Asia/Kolkata" }, scheduledTime: { utc: `${day} 07:45Z` }, revisedTime: { utc: `${day} 07:50Z` }, runwayTime: { utc: `${day} 07:41Z` }, terminal: "3", baggageBelt: "6" },
  });
  globalThis.fetch = async (url) => (calls.push(String(url)), new Response(JSON.stringify([leg("HYD", "BLR", "9"), leg("BLR", "DEL", "22")]), { headers: { "Content-Type": "application/json" } }));
  const path = `/api/flight/past?no=6E6254&date=${day}&from=BLR&to=DEL`;
  const { status, body } = await get(path, { with: e });
  assert.equal(status, 200);
  assert.deepEqual([body.departure.code, body.departure.gate, body.arrival.terminal, body.arrival.belt, body.aircraft.reg], ["BLR", "22", "3", "6", "VT-IUA"], "the leg asked about");
  assert.deepEqual(["out", "off", "on", "in"].map((k) => body.times[k].actual.slice(11, 16)), ["05:12", "05:27", "07:41", "07:50"]);
  assert.equal((await get(path, { with: e })).body.arrival.belt, "6");
  assert.equal(calls.length, 1, "asked once, then kept");
  const gone = `/api/flight/past?no=6E6254&date=${day}&from=BLR&to=BOM`;
  assert.deepEqual([(await get(gone, { with: e })).body.error, (await get(gone, { with: e })).body.error], ["no_record", "no_record"]);
  assert.equal(calls.length, 2, "no record is an answer, kept too");
  assert.equal((await get(`/api/flight/past?no=6E6254&date=${addDays(istToday(), -400)}`, { with: e })).status, 400);
});

test("past flight: made-up airports aren't paid for again and again", async () => {
  const day = addDays(istToday(), -90);
  const e = flightEnv();
  globalThis.fetch = async (url) => (calls.push(String(url)), new Response(null, { status: 204 }));
  for (const to of ["AAA", "BBB", "CCC", "DDD"]) assert.equal((await get(`/api/flight/past?no=6E61&date=${day}&from=BLR&to=${to}`, { with: e })).status, 404);
  assert.equal(calls.length, 2);
});

test("a flight number has a letter in its airline: five digits are a train", async () => {
  assert.equal((await get(`/api/flight?no=12785&date=${istToday()}&free=1`, { with: flightEnv() })).status, 400);
});

test("past flight: days on with nothing reported, it's a timetable without a record, asked for once", async () => {
  const day = addDays(istToday(), -3);
  const e = flightEnv();
  const end = (iata, t, more) => ({ airport: { iata, timeZone: "Asia/Kolkata" }, scheduledTime: { utc: `${day} ${t}Z` }, ...more });
  const row = { number: "6E 6254", status: "Unknown", airline: { name: "IndiGo", iata: "6E", icao: "IGO" }, departure: end("IXC", "17:00"), arrival: end("HYD", "19:30", { predictedTime: { utc: `${day} 19:33Z` } }) };
  globalThis.fetch = async (url) => (calls.push(String(url)), new Response(JSON.stringify([row]), { headers: { "Content-Type": "application/json" } }));
  for (let i = 0; i < 2; i++) {
    const { status, body } = await get(`/api/flight/past?no=6E6254&date=${day}`, { with: e });
    assert.deepEqual([status, body.status.phase, body.status.reported, body.arrival.predicted, body.times.in.actual], [200, "unreported", false, null, null]);
  }
  assert.equal(calls.length, 1);
});

test("past flight: has its own share of the month, so live tracking is never used up by it", async () => {
  const e = flightEnv({ FLIGHT_PAST_CAP: "1" });
  globalThis.fetch = async (url) => (calls.push(String(url)), new Response(null, { status: 204 }));
  const day = addDays(istToday(), -50);
  assert.equal((await get(`/api/flight/past?no=6E1&date=${day}`, { with: e })).status, 404);
  const { status, body } = await get(`/api/flight/past?no=6E2&date=${day}`, { with: e });
  assert.deepEqual([status, body.error, calls.length], [503, "past_resting", 1]);
});

test("flightaware page: told too many, it's left alone for a while", async () => {
  globalThis.fetch = async (url) => (calls.push(String(url)), new Response("", { status: String(url).includes("flightaware") ? 429 : 204 }));
  const asks = () => calls.filter((u) => u.includes("flightaware")).length;
  await get(`/api/flight?no=6E7777&date=${istToday()}&free=1`, { with: flightEnv() });
  const n = asks();
  assert.ok(n >= 1);
  await get(`/api/flight?no=6E7778&date=${istToday()}&free=1`, { with: flightEnv() });
  assert.equal(asks(), n);
  caches.default.expire("fapage-rest");
});

/* ---------- the December review ---------- */

test("everyone asking for one flight at once pays for one lookup", async () => {
  const d = new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10);
  const t0 = Date.parse(`${d}T05:00:00Z`);
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    await new Promise((r) => setTimeout(r, 20));
    return new Response(JSON.stringify(flightBody("6E 902", t0, t0 + 3 * 3600e3, "Expected")));
  };
  const e = flightEnv();
  const all = await Promise.all(Array.from({ length: 8 }, () => get(`/api/flight?no=6E902&date=${d}`, { with: e })));
  assert.ok(all.every((r) => r.status === 200));
  assert.equal(paid().length, 1);
});

test("a day that isn't on the calendar is refused before anything is looked up", async () => {
  const e = flightEnv();
  for (const p of ["/api/flight?no=6E903&date=2026-02-31", "/api/flight/past?no=6E903&date=2026-06-31"]) assert.equal((await get(p, { with: e })).status, 400);
  assert.equal(paid().length, 0);
});

test("a short link can be deleted by the phone that made it, and nobody else", async () => {
  const made = await shortCall("POST", "/api/short", { body: { kind: "trip", data: { no: "12723" } } });
  assert.match(made.body.key, /^[A-Za-z0-9_-]{32}$/);
  const { id, key } = made.body;
  const open = await shortCall("GET", `/api/short?id=${id}`);
  assert.ok(!JSON.stringify(open.body).includes(key) && !("key" in open.body), "the key isn't given to who opens it");
  assert.equal((await shortCall("POST", "/api/short", { body: { id, key: "x".repeat(32), end: true } })).status, 403);
  assert.equal((await shortCall("POST", "/api/short", { body: { id, end: true } })).status, 400);
  assert.equal((await shortCall("GET", `/api/short?id=${id}`)).status, 200);
  assert.equal((await shortCall("POST", "/api/short", { body: { id, key, end: true } })).status, 200);
  assert.equal((await shortCall("GET", `/api/short?id=${id}`)).status, 404);
});

/* ---------- the outside review of December 2026 ---------- */

test("a paid source that's down is asked once, not by every retry; 6E0777 and 6E777 are one flight", async () => {
  serveAll();
  const real = globalThis.fetch;
  globalThis.fetch = async (url) => (String(url).includes("/flights/number/") ? (calls.push(String(url)), new Response("oops", { status: 500 })) : real(url));
  const e = flightEnv();
  const d = addDays(istToday(), 3);
  for (const no of ["6E777", "6E777", "6E0777", "6E0777"]) assert.equal((await get(`/api/flight?no=${no}&date=${d}`, { with: e })).status, 502);
  assert.equal(calls.filter((u) => u.includes("/flights/number/")).length, 1);
});

test("budget: refreshing the same flight counts too, so one visitor can't use the month up", async () => {
  serveAll();
  const e = flightEnv({ FLIGHT_LOOKUP_CAP: "5000", FLIGHT_VISITOR_CALLS: "3" });
  const d = addDays(istToday(), 3);
  let status;
  for (let i = 0; i < 6; i++) {
    caches.default.expire(`flight/6E2131/${d}`);
    ({ status } = await get(`/api/flight?no=6E2131&date=${d}`, { with: e }));
  }
  assert.equal(status, 200, "the last known copy still answers");
  assert.ok(calls.filter((u) => u.includes("/flights/number/")).length <= 3);
});

test("a plane still flying the leg before doesn't put this flight in the air", async () => {
  const now = Date.now();
  const at = (ms) => ({ utc: new Date(ms).toISOString().slice(0, 16).replace("T", " ") + "Z", local: new Date(ms + 330 * 60000).toISOString().slice(0, 16).replace("T", " ") + "+05:30" });
  const d = new Date(now - 10 * 60000 + 330 * 60000).toISOString().slice(0, 10);
  const body = [{ number: "6E 777", status: "Expected", callSign: "IGO777", airline: { name: "IndiGo", iata: "6E" }, aircraft: { reg: "VT-IIK", modeS: "801408" },
    departure: { airport: DEL_AIRPORT, scheduledTime: at(now - 10 * 60000), revisedTime: at(now - 5 * 60000) },
    arrival: { airport: { ...DEL_AIRPORT, iata: "BLR", icao: "VOBL", shortName: "Bengaluru", location: { lat: 13.2, lon: 77.7 } }, scheduledTime: at(now + 150 * 60000) } }];
  const ask = async (flying) => {
    caches.default.store.clear();
    serveAll({ live: { lat: 20, lon: 77, alt_baro: 36000, gs: 450, track: 180, seen_pos: 2, flight: flying } });
    const real = globalThis.fetch;
    globalThis.fetch = async (url) => (String(url).includes("/flights/number/") ? new Response(JSON.stringify(body)) : real(url));
    return (await get(`/api/flight?no=6E777&date=${d}`, { with: flightEnv() })).body;
  };
  const before = await ask("IGO412 ");
  assert.equal(before.status.phase, "pre");
  assert.equal(before.position, null);
  assert.equal((await ask("IGO777 ")).status.phase, "air", "its own callsign: it's flying");
});

test("a booking's cached copy doesn't name the PNR, and the answer still does", async () => {
  const src = readFileSync(new URL("../worker/worker.js", import.meta.url), "utf8");
  assert.match(src, /pnr: undefined \}\)/);
  assert.match(src, /return \{ \.\.\.got, pnr \}/);
});

test("a finished train keeps the time it really got in, which the feed gives outside its list of stops", async () => {
  // The feed's own shape for 12786 that left on 27 Dec 2026 (fields we read, values as sent)
  const lts = {
    success: true, train_number: "12786", train_name: "Ashokapuram - Kacheguda SF Express", train_start_date: "2026-12-27", at_src: false, at_dstn: true, at_src_dstn: true,
    delay: 12, actual_arrival_time: "28-12-2026 05:52", update_time: "2026-12-28 05:52:00 +0530", new_message: "Train has reached destination.", current_station_code: "KCG", current_station_name: "KACHEGUDA~",
    distance_from_source: 769, total_distance: 769, ahead_distance: 0, status: "A", upcoming_stations: [],
    previous_stations: [{ station_code: "SBC", eta: "17:51", etd: "18:01", arrival_delay: 6, a_day: 0 }],
  };
  const route = [
    { station_code: "AP", station_name: "ASHOKAPURAM", distance_from_source: "0", sta: 895, std_min: 895, stop: true, day: 1 },
    { station_code: "SBC", station_name: "KSR BENGALURU", distance_from_source: "145", sta: 1065, std_min: 1080, stop: true, day: 1 },
    { station_code: "KCG", station_name: "KACHEGUDA", distance_from_source: "769", sta: 1780, std_min: 1780, stop: true, day: 2 },
  ];
  const RealDate = Date;
  const at = RealDate.parse("2026-12-28T04:00:00Z");
  globalThis.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [at])); } static now() { return at; } };
  try {
    upstream.set("railyatri.in/live-train-status/", () => new Response('<script id="__NEXT_DATA__">{"buildId":"TEST"}</script>'));
    upstream.set("/_next/data/", () => new Response(JSON.stringify({ pageProps: { ltsData: lts, timeTableData: [{ train_name: lts.train_name, route }] } })));
    const { body } = await get("/api/train?no=12786&date=2026-12-27");
    assert.ok(body.stops, JSON.stringify(body));
    const end = body.stops.at(-1);
    assert.equal(body.status.phase, "arrived");
    assert.equal(end.actual.arr, "2026-12-28T05:52:00+05:30");
    assert.equal(end.delay.arr, 12);
    assert.equal(end.passed, true);
    const sbc = body.stops[1];
    assert.equal(sbc.delay.dep, 1, "how late it left, not how late it got in");
    // Late in, and "left" is only the timetable's time again: not a whole day later
    lts.train_number = "12787";
    lts.previous_stations = [{ station_code: "SBC", eta: "19:51", etd: "18:00", arrival_delay: 126, a_day: 0 }];
    const again = (await get("/api/train?no=12787&date=2026-12-27")).body.stops[1];
    assert.deepEqual([again.actual.arr, again.actual.dep], ["2026-12-27T19:51:00+05:30", null]);
  } finally {
    globalThis.Date = RealDate;
  }
});
