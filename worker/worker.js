/**
 * Journey API: one Cloudflare Worker for the train and flight tracker.
 *
 * Routes (GET, plus POST /api/short and /api/ride):
 *   /api/health
 *   /api/train?no=12786&date=2026-09-29
 *   /api/flight?no=6E6252&date=2026-09-29
 *   /api/weather?lat=17.39&lon=78.50
 *   /api/aircraft?reg=VT-IIK  (a plane: what it is, a photo of it, where it is and what it flies
 *                              over a few days; or ?hex=80149a, its transponder code)
 *   /api/airwx?icao=VOHS      (an airport's own weather: its latest observation, METAR, and its
 *                              forecast, TAF, from the US National Weather Service's aviation
 *                              weather service; worldwide, free)
 *   /api/between?from=MYS&to=KCG&date=2026-10-02
 *   /api/seats?no=12306&from=NDLS&to=HWH&date=2026-10-09&cls=3A&quota=GN
 *   /api/flight/past?no=6E6252&date=2026-09-29&from=BLR&to=DEL
 *   /api/flights?from=DEL&to=BLR&date=2026-10-02&after=17:00
 *   /api/coaches?no=12786     (the train's published coach order, kept a day)
 *   /api/dayof?no=12786&date=2026-11-14&at=SBC   (today's run at your station: coach order and
 *                              platform from the railway's enquiry system, delays from two more)
 *   /api/ride?id=…            (the times someone on board passed each station, for whoever has
 *                              their link; POST { key, no, date, seen, arr } from their phone)
 *   /api/pnr?pnr=1234567890   (a booking's status; the PNR is never logged, and is cached
 *                              only under a hash of it, for 5 minutes)
 *
 * Settings (Worker > Settings > Variables and Secrets):
 *   ALLOWED_ORIGINS   text    e.g. https://yourname.github.io   (comma separated)
 *   ADB_KEY           SECRET  AeroDataBox key (RapidAPI). Flights stay off without it.
 *                             Add it with the "Secret" type, never "Text". It is only ever
 *                             sent to the AeroDataBox host, and every response is checked
 *                             so that no secret value can leave this Worker.
 *   ADSB_LOL_KEY      SECRET  optional, a free adsb.lol key. Without it live positions share one
 *                             daily allowance with every other Worker on the same address.
 *   FA_KEY            SECRET  optional, FlightAware AeroAPI key. With it, flights from 12 hours
 *                             before departure to 2 hours after landing come from FlightAware:
 *                             the airline's estimates for gate and runway times, the plane flying
 *                             in, gates, belts and the last two weeks of the flight. AeroDataBox
 *                             stays the fallback, and covers flights outside that window.
 *   FA_MONTHLY_CAP    text    optional, AeroAPI calls a month (default 300)
 *   FA_PER_FLIGHT_DAILY text  optional, AeroAPI calls one flight can use a day (default 16)
 *   FA_VISITOR_DAILY  text    optional, new flights one visitor can bring onto AeroAPI a day (default 4)
 *   ADB_HOST          text    optional, default aerodatabox.p.rapidapi.com
 *   REQUIRE_ORIGIN    text    optional, "false" lets you test in a browser tab
 *   QUOTA             KV namespace binding: the flight-data budget. Flight search stays off
 *                             without it. It holds this month's count of paid lookups, a tiny
 *                             per-visitor count for today (a hashed address, kept 2 days), and
 *                             airport details learned once and kept.
 *   FLIGHT_PAST_CAP   text    optional, how many of those may fill in past flights (default 60)
 *   FLIGHT_LOOKUP_CAP text    optional, paid AeroDataBox calls a month for tracking and search
 *                             together (default 180, which is 360 of the free plan's 400 units).
 *                             They're released day by day, and unused days roll over.
 *   FLIGHT_VISITOR_DAILY text optional, new flights (or searches) one visitor can bring in a day
 *                             (default 3). Refreshing ones they follow, or ones anyone already
 *                             looked up, doesn't count.
 *   FLIGHT_PER_FLIGHT_DAILY text optional, paid refreshes one flight can use a day (default 8).
 *   PNR_WAIT_MS       text    optional, how long to wait for a booking RailYatri hasn't fetched
 *                             before (default 24000).
 */

const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 " +
  "(KHTML, like Gecko) Chrome/151.0.0.0 Safari/537.36";
const TTL = { place: 604800, train: 15, flight: 90, weather: 900, timetable: 43200, between: 21600, seats: 600, pnr: 300, coaches: 86400, stale: 21600 };
const TRAIN_FRESH_FLOOR_MS = 5000; // a manual refresh re-fetches unless the copy is under 5 s old
const ADB_HOSTS = new Set(["aerodatabox.p.rapidapi.com"]);
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const IST_MS = 5.5 * 3600 * 1000;
const RATE = { windowMs: 60_000, max: 40 };

class ApiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

/* ------------------------------------------------------------------ */
/* Entry                                                               */
/* ------------------------------------------------------------------ */

export default {
  async fetch(request, env, ctx) {
    logEnv = env;
    const url = new URL(request.url);
    const origin = request.headers.get("Origin") || "";
    const allowed = (env.ALLOWED_ORIGINS || "")
      .split(",")
      .map((s) => s.trim().replace(/\/$/, ""))
      .filter(Boolean);
    const cors = allowed.includes(origin)
      ? { "Access-Control-Allow-Origin": origin, Vary: "Origin" }
      : {};

    if (request.method === "OPTIONS") {
      const short = url.pathname === "/api/short" || url.pathname === "/api/ride";
      return new Response(null, {
        status: 204,
        headers: {
          ...cors,
          "Access-Control-Allow-Methods": short ? "GET, POST, OPTIONS" : "GET",
          ...(short ? { "Access-Control-Allow-Headers": "Content-Type" } : {}),
          "Access-Control-Max-Age": "86400",
        },
      });
    }

    try {
      const health = url.pathname === "/api/health";
      if (request.method !== "GET" && !(health && request.method === "HEAD") && !(request.method === "POST" && (url.pathname === "/api/short" || url.pathname === "/api/ride"))) throw new ApiError(405, "method_not_allowed", "Only GET is supported.");
      if (health) {
        const last = env.FA_PAGE === "off" ? { how: "switched off" } : (await cacheGet("fapage-last").catch(() => null))?.data;
        // For an uptime monitor: 503 when the store that share links and budgets live in doesn't answer
        // (looked at once a minute at most, so asking over and over can't use up the store's reads)
        if (Date.now() - storeSeen.at > 60000) storeSeen = { at: Date.now(), how: env.QUOTA?.get ? await env.QUOTA.get("health").then(() => "ok", () => "not answering") : "not set up" };
        const store = storeSeen.how;
        const ok = store !== "not answering";
        return reply({ ok, time: new Date().toISOString(), store, flights: !!(env.ADB_KEY || env.FA_KEY), share: true, flightPage: last || { how: "not read yet" }, boards: await boardHealth(), seats: (await idGet(SEATS_STATE).catch(() => null)) || { how: "not asked yet" } }, ok ? 200 : 503, cors, 0, env);
      }

      // Share links: a page link previews read (WhatsApp, iMessage, Slack), with the trip's live
      // status in its title and description, that opens the trip in the app. Public: previews
      // send no Origin. Rate-limited like everything else.
      if (url.pathname.startsWith("/s/")) {
        await rateLimit(request, env);
        return await sharePage(url, env, ctx, request);
      }

      // Only our own site may call the data routes from a browser.
      const originOk = allowed.includes(origin) || (!origin && env.REQUIRE_ORIGIN === "false");
      if (!originOk) throw new ApiError(403, "forbidden", "This API only serves its own website.");

      await rateLimit(request, env);

      switch (url.pathname) {
        case "/api/train":
          return reply(await trainRoute(url, ctx), 200, cors, TTL.train, env);
        case "/api/flight":
          // free=1: the app is only reading a schedule for another day (a far date): free sources only
          return reply(await flightRoute(url, env, ctx, request, { freeOnly: url.searchParams.get("free") === "1" }), 200, cors, TTL.flight, env);
        case "/api/flight/past":
          return reply(await pastFlightRoute(url, env, ctx, request), 200, cors, 86400, env);
        case "/api/place":
          return reply(await placeRoute(url, ctx), 200, cors, 86400, env);
        case "/api/weather":
          return reply(await weatherRoute(url, ctx), 200, cors, TTL.weather, env);
        case "/api/aircraft":
          return reply(await aircraftRoute(url, ctx, env), 200, cors, 120, env);
        case "/api/airwx":
          return reply(await airWeatherRoute(url, ctx), 200, cors, 600, env);
        case "/api/between":
          return reply(await withSeatState(ctx, await betweenRoute(url, ctx)), 200, cors, TTL.between, env);
        case "/api/flights":
          return reply(await flightsBetweenRoute(url, env, ctx, request), 200, cors, 300, env);
        case "/api/seats":
          return reply(await seatsRoute(url, ctx), 200, cors, 300, env);
        case "/api/dayof":
          return reply(await dayOfRoute(url, ctx, env), 200, cors, 60, env);
        case "/api/coaches":
          return reply(await coachesRoute(url, ctx), 200, cors, 3600, env);
        case "/api/ride":
          return await rideRoute(request, url, env, cors);
        case "/api/short":
          return await shortRoute(request, url, env, cors);
        case "/api/pnr":
          return reply(await pnrRoute(url, ctx, env), 200, cors, 0, env); // personal: never kept by the browser or a proxy
        default:
          throw new ApiError(404, "not_found", "Unknown route.");
      }
    } catch (thrown) {
      // The store being down or full for the day is an outage to wait out, not a fault of ours
      const err = !(thrown instanceof ApiError) && /^KV (GET|PUT|DELETE)/i.test(String(thrown?.message)) ? new ApiError(503, "store_down", "Track's server can't save or read shared things right now. Try again later.") : thrown;
      if (err !== thrown) log("error", "store", String(thrown.message).slice(0, 80));
      const status = err instanceof ApiError ? err.status : 500;
      const code = err instanceof ApiError ? err.code : "internal_error";
      const message = err instanceof ApiError ? err.message : "Something went wrong on our side.";
      if (!(err instanceof ApiError)) log("error", "unhandled", String(err && err.stack));
      return reply({ error: code, message }, status, cors, 0, env);
    }
  },
};

/** Names of settings whose values must never appear in a response or a log. */
const isSecretName = (name) => /KEY|TOKEN|SECRET|PASS/i.test(name);

function secretValues(env) {
  return Object.entries(env || {})
    .filter(([k, v]) => isSecretName(k) && typeof v === "string" && v.length >= 6)
    .map(([, v]) => v);
}

function redact(text, env) {
  let out = String(text);
  for (const v of secretValues(env)) out = out.replace(new RegExp(v.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi"), "[redacted]");
  return out;
}

/** Every log line goes through here, so secrets never reach the logs either. */
let logEnv = {};
const log = (level, ...parts) =>
  console[level](...parts.map((p) => redact(typeof p === "string" ? p : JSON.stringify(p), logEnv)));

/**
 * The only way a response leaves this Worker. Last line of defence: if a secret
 * value ever ended up in the body by any route, the body is replaced with a
 * generic error. Nothing about the secret is revealed, not even its length.
 */
function reply(body, status, cors, maxAge, env) {
  let text = JSON.stringify(body);
  const lower = text.toLowerCase();
  if (secretValues(env).some((v) => lower.includes(v.toLowerCase()))) {
    log("error", "blocked a response that contained a secret value");
    text = JSON.stringify({ error: "internal_error", message: "Something went wrong on our side." });
    status = 500;
    maxAge = 0;
  }
  return new Response(text, {
    status,
    headers: {
      ...cors,
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": maxAge ? "private, max-age=15" : "no-store",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
      "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
    },
  });
}

/* ------------------------------------------------------------------ */
/* Rate limiting: platform binding if configured, else per-isolate     */
/* ------------------------------------------------------------------ */

const buckets = new Map();
/** Who's asking, for limits: an IPv4 address, or an IPv6 network (/64), since one home or phone holds a whole /64. */
export function visitorAddress(request) {
  const ip = request?.headers?.get("CF-Connecting-IP") || "";
  if (!ip.includes(":") || ip.includes(".")) return ip;
  const [head, tail = ""] = ip.toLowerCase().split("::");
  const a = head ? head.split(":") : [];
  const b = tail ? tail.split(":") : [];
  const full = ip.includes("::") ? [...a, ...Array(Math.max(0, 8 - a.length - b.length)).fill("0"), ...b] : a;
  return `${full.slice(0, 4).map((x) => x.replace(/^0+(?=.)/, "")).join(":")}::/64`;
}
let storeSeen = { at: 0, how: "" };

/** The one address Cloudflare gives every Worker's request to another site: trackapp.dev's link previews. */
const WORKERS_ADDRESS = "2a06:98c0:3600::103";
const PREVIEWS_A_MINUTE = 240;

async function rateLimit(request, env) {
  const ip = visitorAddress(request) || "unknown";
  // (only for what those previews read: any other Worker on Cloudflare has this address too)
  const path = new URL(request.url).pathname;
  const previews = request.headers.get("CF-Connecting-IP") === WORKERS_ADDRESS && request.method === "GET" && (path.startsWith("/s/") || path === "/api/short");
  if (!previews && env.LIMITER && typeof env.LIMITER.limit === "function") {
    const { success } = await env.LIMITER.limit({ key: ip });
    if (!success) throw new ApiError(429, "rate_limited", "Too many requests. Try again in a minute.");
    return;
  }
  const now = Date.now();
  const b = buckets.get(ip) || { start: now, count: 0 };
  if (now - b.start > RATE.windowMs) {
    b.start = now;
    b.count = 0;
  }
  b.count += 1;
  buckets.set(ip, b);
  if (buckets.size > 5000) buckets.clear();
  if (b.count > (previews ? PREVIEWS_A_MINUTE : RATE.max)) throw new ApiError(429, "rate_limited", "Too many requests. Try again in a minute.");
}

/* ------------------------------------------------------------------ */
/* Cache helpers: fresh copy + longer-lived stale copy                 */
/* ------------------------------------------------------------------ */

/**
 * Jobs one after another within this Worker, so two counting the same thing can't both read the
 * old number. A job that hangs holds the rest up for four seconds, not for ever.
 */
function inLine() {
  let tail = Promise.resolve();
  return (job, waitMs = 4000) => {
    let timer;
    const before = tail;
    const turn = Promise.race([before, new Promise((ok) => (timer = setTimeout(ok, waitMs)))]).then(() => (clearTimeout(timer), job()));
    tail = turn.catch(() => {});
    return turn;
  };
}

const cacheKey = (name) => new Request(`https://journey-cache.internal/${name}`);

async function cached(ctx, name, ttl, producer, { fresh = false, floorMs = 0, keepStale = true } = {}) {
  const cache = caches.default;
  const hit = await cache.match(cacheKey(name));
  if (hit) {
    const age = Date.now() - Number(hit.headers.get("X-Fetched-At") || 0);
    if (!fresh || age < floorMs) return hit.json();
  }
  try {
    const data = await producer();
    const fetchedAt = Date.now();
    if (data && typeof data === "object" && data.status && typeof data.status === "object") {
      data.status.checkedAt = new Date(fetchedAt).toISOString();
    }
    const put = (key, seconds) =>
      cache.put(
        cacheKey(key),
        new Response(JSON.stringify(data), { headers: { "Cache-Control": `max-age=${seconds}`, "X-Fetched-At": String(fetchedAt) } })
      );
    const seconds = typeof ttl === "function" ? ttl(data) : ttl;
    ctx.waitUntil(Promise.all([put(name, seconds), keepStale ? put(`${name}/stale`, TTL.stale) : null]));
    return data;
  } catch (err) {
    const stale = keepStale ? await cache.match(cacheKey(`${name}/stale`)) : null;
    if (stale && !(err instanceof ApiError && err.status < 500)) {
      const data = await stale.json();
      data.status = { ...(data.status || {}), servedStale: true };
      return data;
    }
    throw err;
  }
}

async function getWithRetry(url, init = {}, { timeout = 8000, retries = 1 } = {}) {
  let lastErr;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, { ...init, signal: AbortSignal.timeout(timeout) });
      if (res.status >= 500) throw new Error(`upstream ${res.status}`);
      return res;
    } catch (err) {
      lastErr = err;
      if (attempt < retries) await new Promise((r) => setTimeout(r, 300 * (attempt + 1)));
    }
  }
  throw lastErr;
}

/* ------------------------------------------------------------------ */
/* Dates                                                               */
/* ------------------------------------------------------------------ */

function istToday() {
  return new Date(Date.now() + IST_MS).toISOString().slice(0, 10);
}
function addDays(iso, n) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
function daysBetween(a, b) {
  return Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86400000);
}
function validDate(value, min, max) {
  // (a day that isn't on the calendar, like 31 February, is refused too)
  const at = /^\d{4}-\d{2}-\d{2}$/.test(value || "") ? new Date(`${value}T00:00:00Z`) : null;
  if (!at || Number.isNaN(+at) || at.toISOString().slice(0, 10) !== value) throw new ApiError(400, "invalid_date", "Date must look like 2026-09-29.");
  if (value < min || value > max) throw new ApiError(400, "date_out_of_range", `Pick a date between ${min} and ${max}.`);
  return value;
}
/** Minutes after the start date's midnight (IST) to an ISO string. */
function istIso(startIso, minutes) {
  if (minutes == null || Number.isNaN(minutes)) return null;
  const ms = Date.parse(`${startIso}T00:00:00+05:30`) + minutes * 60000;
  const d = new Date(ms + IST_MS);
  return `${d.toISOString().slice(0, 16)}:00+05:30`;
}
function hhmmToMin(hhmm) {
  const m = /^(\d{1,2}):(\d{2})/.exec(hhmm || "");
  return m ? +m[1] * 60 + +m[2] : null;
}

/* ------------------------------------------------------------------ */
/* Trains                                                              */
/* ------------------------------------------------------------------ */

const RUN_BACK = 4; // the longest runs take over three days, and can be late
async function trainRoute(url, ctx) {
  const no = (url.searchParams.get("no") || "").trim();
  if (!/^\d{5}$/.test(no)) throw new ApiError(400, "invalid_train", "Train numbers have 5 digits.");
  const today = istToday();
  const date = validDate(url.searchParams.get("date") || today, addDays(today, -RUN_BACK), today);
  const offset = daysBetween(today, date);

  const fresh = url.searchParams.get("fresh") === "1";
  return cached(ctx, `train/${no}/${date}`, TTL.train, async () => {
    // RailYatri first for every run, overnight ones included: it answers in a second or two and
    // has the newest reports. NTES never answers from Cloudflare's network (it times out after
    // ~16 s), so it's kept as a short last resort rather than a first stop that holds everything up.
    const ntes = (n, d, o, c) => within(6000, fromNtes(n, d, o, c));
    Object.defineProperty(ntes, "name", { value: "fromNtes" });
    const railYatri = (n, d, o, c) => within(9000, fromRailYatri(n, d, o, c)); // a hang mustn't outlast the app's own wait
    Object.defineProperty(railYatri, "name", { value: "fromRailYatri" });
    const order = [railYatri, ntes];
    const failures = [];
    for (const source of order) {
      try {
        const journey = await source(no, date, offset, ctx);
        if (journey) return journey;
        failures.push(`${source.name}: no data`);
      } catch (err) {
        // No such train: say so now, rather than wait on NTES (which doesn't answer from here)
        if (err instanceof ApiError && err.code === "unknown_train") throw new ApiError(404, "not_found", `There's no train ${no}. Check the 5-digit number on your ticket.`);
        if (err instanceof ApiError && err.status === 404) failures.push(`${source.name}: not found`);
        else failures.push(`${source.name}: ${err.message}`);
      }
    }
    log("warn", "train failed", no, date, failures);
    if (failures.every((f) => /not found|no data/.test(f)))
      throw new ApiError(404, "not_found", `No run found for train ${no} starting ${date}.`);
    throw new ApiError(502, "upstream_unavailable", "Live train data is slow right now. Try again shortly.");
  }, { fresh, floorMs: TRAIN_FRESH_FLOOR_MS });
}

/* ---------- Source A: crowd-sourced running data ---------- */

let buildIdMemo = null;
async function buildId(force = false) {
  if (buildIdMemo && !force) return buildIdMemo;
  const res = await getWithRetry("https://www.railyatri.in/live-train-status/12786", { headers: { "User-Agent": UA } });
  const html = await res.text();
  const m = html.match(/"buildId":"([^"]+)"/);
  if (!m) throw new Error("build id missing");
  buildIdMemo = m[1];
  return buildIdMemo;
}

async function railYatriJson(no, offset) {
  const q = offset ? `?start_day=${offset}` : "";
  for (let attempt = 0; attempt < 2; attempt++) {
    const id = await buildId(attempt > 0);
    const res = await getWithRetry(`https://www.railyatri.in/_next/data/${id}/live-train-status/${no}.json${q}`, {
      headers: { "User-Agent": UA, Accept: "application/json" },
    });
    if (res.status === 404) continue; // build id rotated, refresh once
    if (!res.ok) throw new Error(`status ${res.status}`);
    return res.json();
  }
  // Still 404 with a fresh build id: RailYatri has no such train
  throw new ApiError(404, "unknown_train", "Unknown train.");
}

async function fromRailYatri(no, date, offset) {
  const data = await railYatriJson(no, offset);
  const lts = data?.pageProps?.ltsData;
  const tt = data?.pageProps?.timeTableData?.[0];
  if (!tt?.route?.length) throw new ApiError(404, "unknown_train", "Unknown train.");
  if (lts?.train_start_date && lts.train_start_date !== date) return null; // asked for another run
  if (!lts?.train_start_date && date < istToday()) return null; // a past day it says nothing about: not "not started"
  return normaliseRailYatri(no, date, lts || {}, tt);
}

const KEEP_UPPER = new Set(["SF", "AC", "KSR", "MEMU", "DEMU", "EMU", "LTT", "CSMT", "SMVT", "MGR", "NSC", "II", "III"]);
function titleCase(s) {
  return (s || "")
    .replace(/~/g, "")
    .trim()
    .split(/(\s+|[()\-/])/)
    .map((w) => (KEEP_UPPER.has(w.toUpperCase()) ? w.toUpperCase() : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()))
    .join("");
}

function timetableStops(date, route) {
  const last = route.length - 1;
  return route.map((r, i) => ({
    code: r.station_code,
    name: titleCase(r.station_name),
    km: Math.round(parseFloat(r.distance_from_source) || 0),
    lat: parseFloat(r.lat) || null,
    lon: parseFloat(r.lng) || null,
    halts: !!r.stop || i === 0 || i === last,
    platform: r.platform_number > 0 ? String(r.platform_number) : null,
    haltMin: r.halt || 0,
    day: r.day || 1,
    onTimeRating: r.on_time_rating >= 0 ? r.on_time_rating : null,
    sched: { arr: i === 0 ? null : istIso(date, r.sta), dep: i === last ? null : istIso(date, i === 0 ? r.sta : r.std_min) },
    actual: { arr: null, dep: null },
    expected: { arr: null, dep: null },
    delay: { arr: null, dep: null },
    passed: false,
  }));
}

function normaliseRailYatri(no, date, lts, tt) {
  const stops = timetableStops(date, tt.route);
  const byCode = new Map(stops.map((s) => [s.code, s]));
  const prev = (lts.previous_stations || []).filter((s) => s.station_code);
  const next = (lts.upcoming_stations || []).filter((s) => s.station_code);

  const toIso = (hhmm, aDay) => {
    const m = hhmmToMin(hhmm);
    return m == null ? null : istIso(date, (aDay || 0) * 1440 + m);
  };
  const apply = (live, passed) => {
    const s = byCode.get(live.station_code);
    if (!s) return;
    const arr = toIso(live.eta, live.a_day);
    let dep = toIso(live.etd, live.a_day);
    // Out before in: past midnight at that halt, or (more than 12 hours later) only the timetable's time again
    if (arr && dep && dep < arr) {
      dep = toIso(live.etd, (live.a_day || 0) + 1);
      if (Date.parse(dep) - Date.parse(arr) > 12 * 3600000) dep = passed ? null : arr;
    }
    const target = passed ? s.actual : s.expected;
    if (s.sched.arr) target.arr = arr;
    if (s.sched.dep) target.dep = dep;
    s.delay.arr = Number.isFinite(live.arrival_delay) ? live.arrival_delay : null;
    s.delay.dep = Number.isFinite(live.departure_delay) ? live.departure_delay : dep && s.sched.dep ? Math.round((Date.parse(dep) - Date.parse(s.sched.dep)) / 60000) : s.delay.arr;
    if (live.platform_number > 0) s.platform = String(live.platform_number);
    s.passed = passed;
  };
  prev.forEach((s) => apply(s, true));
  next.forEach((s) => apply(s, false));
  // A passed halt given its timetable times while the train was still short of it: not a report
  let since = 0;
  for (const s of stops.filter((x) => x.passed)) {
    const early = (iso, sched) => iso && iso === sched && Date.parse(iso) < since;
    if (early(s.actual.arr, s.sched.arr)) s.actual.arr = s.delay.arr = null;
    if (early(s.actual.dep, s.sched.dep)) s.actual.dep = s.delay.dep = null;
    since = Math.max(since, Date.parse(s.actual.arr || "") || 0, Date.parse(s.actual.dep || "") || 0);
  }
  // A finished run leaves its last stop out of the list: when it got in is a field of its own
  const got = lts.at_dstn && /^(\d{2})-(\d{2})-(\d{4}) (\d{2}:\d{2})$/.exec(lts.actual_arrival_time || "");
  if (got) {
    const end = stops.at(-1);
    end.actual.arr = `${got[3]}-${got[2]}-${got[1]}T${got[4]}:00+05:30`;
    end.delay.arr = end.sched.arr ? Math.round((Date.parse(end.actual.arr) - Date.parse(end.sched.arr)) / 60000) : null;
  }

  const total = lts.total_distance || stops[stops.length - 1].km;
  let kmDone = Number.isFinite(lts.distance_from_source) ? lts.distance_from_source : 0;
  const started = prev.length > 0 || (lts.at_src === false && lts.at_src_dstn === false);
  const arrived = !!lts.at_dstn;
  if (arrived) kmDone = total;
  for (const s of stops) if (s.km <= kmDone && started) s.passed = s.passed || s.km < kmDone || arrived;

  const phase = arrived ? "arrived" : started ? "running" : "not_started";
  const cur = byCode.get(lts.current_station_code);
  const u = /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2}) ([+-]\d{2})(\d{2})$/.exec(lts.update_time || "");
  const lastUpdated = u ? new Date(`${u[1]}T${u[2]}${u[3]}:${u[4]}`).toISOString() : null;

  return {
    kind: "train",
    number: no,
    name: titleCase(lts.train_name || tt.train_name),
    date,
    source: "crowd",
    origin: { code: stops[0].code, name: stops[0].name },
    destination: { code: stops.at(-1).code, name: stops.at(-1).name },
    status: {
      phase,
      delayMin: Number.isFinite(lts.delay) ? lts.delay : null,
      lastUpdated,
      message: phase === "not_started" && !/^train hasn.t started yet\. but all looks good\.?$/i.test((lts.new_message || "").trim()) ? lts.new_message || null : null, // its stock line says nothing the phase doesn't
    },
    position: {
      kmDone: Math.round(kmDone),
      kmTotal: Math.round(total),
      stationCode: cur ? cur.code : lts.current_station_code || null,
      stationName: cur ? cur.name : titleCase(lts.current_station_name),
      state: lts.status === "T" || lts.ahead_distance > 0 ? "passed" : "at",
      kmPast: lts.ahead_distance || 0,
    },
    stops,
    coaches: null,
    extras: { pantry: !!lts.pantry_available, fogRisk: lts.fog_incidence_probability || 0 },
  };
}

/* ---------- Source B: official enquiry system ---------- */

async function fromNtes(no, date, offset, ctx, { coords = true } = {}) {
  const base = "https://enquiry.indianrail.gov.in/mntes/";
  const jar = {};
  const save = (res) => {
    for (const c of res.headers.getSetCookie?.() || []) {
      const pair = c.split(";")[0];
      const i = pair.indexOf("=");
      if (i > 0) jar[pair.slice(0, i).trim()] = pair.slice(i + 1);
    }
  };
  const cookie = () => Object.entries(jar).map(([k, v]) => `${k}=${v}`).join("; ");

  const r1 = await getWithRetry(base, { headers: { "User-Agent": UA } }, { timeout: 7000 });
  save(r1);
  await r1.text();

  const r2 = await getWithRetry(`${base}GetCSRFToken?t=${Date.now()}`, {
    headers: { "User-Agent": UA, "X-Requested-With": "XMLHttpRequest", Referer: base, Cookie: cookie() },
  });
  save(r2);
  const token = (await r2.text()).match(/name='([^']+)'\s+value='([^']+)'/);
  if (!token) throw new Error("token missing");

  const d = new Date(Date.now() + IST_MS);
  const jDate = `${String(d.getUTCDate()).padStart(2, "0")}-${MONTHS[d.getUTCMonth()]}-${d.getUTCFullYear()}`;
  const r3 = await getWithRetry(
    `${base}tr?opt=TrainRunning&subOpt=FindRunningInstance&refDate=${jDate}`,
    {
      method: "POST",
      headers: {
        "User-Agent": UA,
        Referer: base,
        Origin: "https://enquiry.indianrail.gov.in",
        "Content-Type": "application/x-www-form-urlencoded",
        Cookie: cookie(),
      },
      body: new URLSearchParams({ lan: "en", jDate, trainNo: no, [token[1]]: token[2] }),
    },
    { timeout: 12000, retries: 0 }
  );
  const html = await r3.text();
  const journey = parseNtes(html, no, date);
  if (!journey) return null;

  // The official feed has no coordinates. Borrow them from the timetable when we can.
  if (coords) try {
    const coords = await cached(ctx, `timetable/${no}`, TTL.timetable, async () => {
      const data = await railYatriJson(no, 0);
      const route = data?.pageProps?.timeTableData?.[0]?.route || [];
      return Object.fromEntries(route.map((r) => [r.station_code, [parseFloat(r.lat), parseFloat(r.lng)]]));
    });
    for (const s of journey.stops) if (coords[s.code]) [s.lat, s.lon] = coords[s.code];
  } catch {
    /* map simply hides without coordinates */
  }
  return journey;
}

function parseNtes(html, no, date) {
  const [y, m, dd] = date.split("-");
  const paneId = `train${dd}-${MONTHS[+m - 1].toLowerCase()}-${y}`;
  const start = html.indexOf(`id="${paneId}"`);
  if (start < 0) return null;
  const nextPane = html.indexOf('<div class="tab-pane', start + 10);
  const pane = html.slice(start, nextPane > 0 ? nextPane : undefined);

  const clean = (s) => (s || "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
  const title = clean((html.match(/<h3>\s*(\d{5}\s[^<]+)<\/h3>/) || [])[1]);
  const headline = clean((pane.match(/<h6 class ="text-(?:primary|success|danger)"><b>([\s\S]*?)<\/b>/) || [])[1]);
  const updated = clean((pane.match(/Last Updates On<\/h4><font size="2pt">([\s\S]*?)<\/font>/) || [])[1]);
  const arrived = /Reached Destination/.test(pane);

  // "07:04 29-Sep" (optionally with * for "expected") to ISO in IST
  const toIso = (txt) => {
    const t = /(\d{2}):(\d{2}) (\d{2})-([A-Z][a-z]{2})/.exec(txt || "");
    if (!t) return null;
    let year = +y;
    const mon = MONTHS.indexOf(t[4]);
    if (mon < +m - 6) year += 1;
    return `${year}-${String(mon + 1).padStart(2, "0")}-${t[3]}T${t[1]}:${t[2]}:00+05:30`;
  };
  const minsBetween = (a, b) => (a && b ? Math.round((Date.parse(b) - Date.parse(a)) / 60000) : null);

  const stops = [];
  const coaches = [];
  const blocks = pane.split('<div class=" w3-card-2 stopRow"').slice(1);
  for (const raw of blocks) {
    const cut = raw.indexOf("nonStopRow");
    const block = cut > 0 ? raw.slice(0, cut) : raw;
    const track = block.indexOf("w3-bar-block");
    const rightAt = block.indexOf("float:right;text-align:right;width:100px");
    const left = block.slice(0, track);
    const middle = block.slice(track, rightAt);
    const right = block.slice(rightAt, block.indexOf("<!-- Modal -->") > 0 ? block.indexOf("<!-- Modal -->") : undefined);
    const times = (part) => [...part.matchAll(/(\d{2}:\d{2} \d{2}-[A-Z][a-z]{2})(\*?)/g)].map((x) => ({ iso: toIso(x[1]), guess: !!x[2] }));
    const lt = times(left);
    const rt = times(right);
    const name = clean((middle.match(/<font size="1"><b>([^<]+)<\/b>/) || [])[1]);
    const codePf = middle.match(/<b>([A-Z0-9]+)\s+<span class="w3-round w3-orange"[^>]*>PF ([^<]+)<\/span>/);
    const code = codePf ? codePf[1] : clean((middle.match(/<b>([A-Z0-9]+)\s*<\/b>/) || [])[1]);
    const km = +((middle.match(/<b>(\d+)<\/b> KMs/) || [])[1] || 0);
    const stop = {
      code,
      name: titleCase(name),
      km,
      lat: null,
      lon: null,
      halts: true,
      platform: codePf ? codePf[2].replace("*", "").trim() : null,
      platformMark: codePf && codePf[2].includes("*") ? "*" : null, // NTES's own marker, passed on as is
      haltMin: 0,
      day: null,
      onTimeRating: null,
      sched: { arr: lt[0]?.iso || null, dep: rt[0]?.iso || null },
      actual: { arr: lt[1] && !lt[1].guess ? lt[1].iso : null, dep: rt[1] && !rt[1].guess ? rt[1].iso : null },
      expected: { arr: lt[1]?.guess ? lt[1].iso : null, dep: rt[1]?.guess ? rt[1].iso : null },
      delay: { arr: null, dep: null },
      passed: false,
    };
    stop.delay.arr = minsBetween(stop.sched.arr, stop.actual.arr || stop.expected.arr);
    stop.delay.dep = minsBetween(stop.sched.dep, stop.actual.dep || stop.expected.dep);
    stop.haltMin = Math.max(0, minsBetween(stop.sched.arr, stop.sched.dep) || 0);
    stop.passed = !!(stop.actual.arr || stop.actual.dep);
    stops.push(stop);

    const coachList = [...raw.matchAll(/<div style="text-align: center;">([A-Z0-9]+)<\/div>\s*<div[^>]*><b>([A-Z0-9]+)<\/b><\/div>/g)].map((c) => ({ cls: c[1], id: c[2] }));
    if (coachList.length) coaches.push({ code, list: coachList });
  }
  if (!stops.length) return null;

  // Non-stopping stations carry km only, which is enough to place the train on the line.
  const nonStops = [...pane.matchAll(/<font style="font-size:10px;">\s*<b>\s*([\s\S]*?)\s*- ([A-Z0-9]+)\s*<\/b>\s*<br\/>\s*<b>(\d+)<\/b> KMs/g)].map((x) => ({
    code: x[2],
    name: titleCase(clean(x[1])),
    km: +x[3],
  }));

  const pos = headline.match(/(Departed from|Arrived at|Crossed|Reached)\s+(.+?)\s*\((\w+)\)\s+at\s+(\d{2}:\d{2})/i);
  const posCode = pos ? pos[3] : null;
  const at = stops.find((s) => s.code === posCode) || nonStops.find((s) => s.code === posCode);
  const last = stops[stops.length - 1];
  const started = stops[0].actual.dep != null || stops.some((s) => s.passed);
  const phase = arrived ? "arrived" : started ? "running" : "not_started";
  const kmDone = arrived ? last.km : at ? at.km : 0;
  if (started) for (const s of stops) if (s.km <= kmDone) s.passed = true;

  const lastDelay = [...stops].reverse().find((s) => s.passed);
  const upd = updated.match(/(\d{2})-([A-Z][a-z]{2})-(\d{4}) (\d{2}:\d{2})/);

  return {
    kind: "train",
    number: no,
    name: titleCase(title.replace(/^\d{5}\s*/, "")),
    date,
    source: "official",
    origin: { code: stops[0].code, name: stops[0].name },
    destination: { code: last.code, name: last.name },
    status: {
      phase,
      delayMin: lastDelay ? lastDelay.delay.dep ?? lastDelay.delay.arr : null,
      lastUpdated: upd ? `${upd[3]}-${String(MONTHS.indexOf(upd[2]) + 1).padStart(2, "0")}-${upd[1]}T${upd[4]}:00+05:30` : null,
      message: phase === "not_started" ? headline || null : null,
    },
    position: {
      kmDone,
      kmTotal: last.km,
      stationCode: posCode,
      stationName: at ? at.name : pos ? titleCase(pos[2]) : null,
      state: pos && /arrived|reached/i.test(pos[1]) ? "at" : "passed",
      kmPast: 0,
    },
    stops,
    nonStops,
    coaches: coaches.length ? coaches : null,
    extras: {},
  };
}

/* ------------------------------------------------------------------ */
/* Flights                                                             */
/* ------------------------------------------------------------------ */

// Names travellers know, where the flight data has another (it calls Akasa Air "Starlight Airline").
const AIRLINE_NAME = {
  "6E": "IndiGo", AI: "Air India", IX: "Air India Express", QP: "Akasa Air", SG: "SpiceJet", "9I": "Alliance Air",
  S5: "Star Air", I7: "IndiaOne Air", G8: "Go First", UK: "Vistara",
};
const NONE_S = 4 * 3600; // how long "no such flight" holds before a paid lookup asks again
const airlineName = (iata, given) => AIRLINE_NAME[iata] || given || iata;

const AIRLINE_ICAO = {
  "6E": "IGO", AI: "AIC", IX: "AXB", QP: "AKJ", SG: "SEJ", UK: "VTI", I5: "IAD", S5: "SDG", "9I": "LLR",
  EK: "UAE", QR: "QTR", EY: "ETD", SQ: "SIA", BA: "BAW", LH: "DLH", AF: "AFR", KL: "KLM", TK: "THY",
  UL: "ALK", TG: "THA", MH: "MAS", CX: "CPA", G9: "ABY", FZ: "FDB", WY: "OMA", GF: "GFA", SV: "SVA",
  AA: "AAL", UA: "UAL", DL: "DAL", VS: "VIR", LX: "SWR", QF: "QFA", NH: "ANA", JL: "JAL",
};

const PAST_DAYS = 360; // AeroDataBox's free plan keeps 365
const PAST_CAP_DEFAULT = 60; // of the month's lookups, so filling in old trips can't stop live tracking

/** A paid source that just failed for this isn't asked (and counted) again for five minutes. */
async function unlessDown(ctx, name, ask) {
  const key = `down/${name}`;
  if (await cacheGet(key).catch(() => null)) throw new ApiError(502, "upstream_unavailable", "Flight data isn't answering right now. Try again in a few minutes.");
  try {
    return await ask();
  } catch (err) {
    if (err instanceof ApiError && err.code === "upstream_unavailable")
      ctx.waitUntil(caches.default.put(cacheKey(key), new Response("{}", { headers: { "Cache-Control": "max-age=300" } })).catch(() => {}));
    throw err;
  }
}

/**
 * One paid lookup at a time for the same flight: whoever asks while it's under way waits for its
 * answer instead of paying for another. The answer is passed on as plain text for a few seconds:
 * a Worker can't hand one visitor's open connection to another.
 */
const asking = new Map(); // key → { at, text } (text once it's answered)
async function askOnce(key, ask) {
  for (let i = 0; i < 30; i++) {
    const on = asking.get(key);
    if (!on || Date.now() - on.at > 12000) break;
    // (only for those who waited: a later visit looks at the kept copy first, and may ask again)
    if (on.text && i) return JSON.parse(on.text);
    if (on.text) break;
    await new Promise((r) => setTimeout(r, 300));
  }
  const mine = { at: Date.now(), text: null };
  asking.set(key, mine);
  try {
    const got = await ask();
    mine.text = JSON.stringify(got);
    if (asking.size > 200) asking.clear();
    return got;
  } catch (err) {
    if (asking.get(key) === mine) asking.delete(key);
    throw err;
  }
}

/**
 * How a past flight went: gates, terminals, belt, plane, and the gate and runway times. FlightAware's
 * page covers two weeks when it answers; AeroDataBox's free plan covers a year. A day that's over
 * doesn't change, so one lookup is made and its answer kept for over a year, for everyone.
 */
/** "AI 0306" and "AI306" are one flight: one lookup, one copy. The answer says it as it was asked. */
const FLIGHT_NO = /^(?=.?[A-Z])[A-Z0-9]{2}\d{1,4}[A-Z]?$/; // an airline's code has a letter in it
const plainNo = (no) => no.replace(/^([A-Z0-9]{2})0+(?=\d)/, "$1");
const asAsked = (flight, asked) => (plainNo(asked) === asked ? flight : { ...flight, number: `${asked.slice(0, 2)} ${asked.slice(2)}` });

async function pastFlightRoute(url, env, ctx, request) {
  if (!env.ADB_KEY || !env.QUOTA?.get) throw new ApiError(503, "flights_not_configured", "Past flights are not switched on yet.");
  const asked = (url.searchParams.get("no") || "").toUpperCase().replace(/\s+/g, "");
  if (!FLIGHT_NO.test(asked)) throw new ApiError(400, "invalid_flight", "Flight numbers look like 6E 6252 or AI 101.");
  const raw = plainNo(asked);
  const [from, to] = ["from", "to"].map((k) => (url.searchParams.get(k) || "").toUpperCase());
  // Which leg, when it's known: a trip knows, a search by number doesn't
  if (![from, to].every((c) => /^([A-Z]{3})?$/.test(c)) || !from !== !to) throw new ApiError(400, "invalid_airport", "Airports are three letters, like BLR.");
  const today = istToday();
  const date = validDate(url.searchParams.get("date"), addDays(today, -PAST_DAYS), addDays(today, -1));
  const key = `past/${raw}/${date}/${from}${to}`;
  const none = () => new ApiError(404, "no_record", `No record of ${raw} on ${date}.`);

  const kept = JSON.parse((await env.QUOTA.get(key).catch(() => null)) || "null");
  if (kept) {
    if (kept.none) throw none();
    return asAsked(kept, asked);
  }
  // Legs nobody flew: two wrong guesses at one flight's airports, and the third isn't paid for
  if (from && +(await env.QUOTA.get(`past/${raw}/${date}/misses`).catch(() => 0)) >= 2) throw none();
  return asAsked(await askOnce(key, () => unlessDown(ctx, key, () => askPast(env, ctx, request, { raw, date, from, to, key, none }))), asked);
}

async function askPast(env, ctx, request, { raw, date, from, to, key, none }) {
  await spend(env, request, "past", key);
  let flight;
  try {
    flight = await fetchFlight(env, ctx, raw, date, from ? (f) => f.departure?.airport?.iata === from && f.arrival?.airport?.iata === to : null);
  } catch (err) {
    if (err instanceof ApiError && err.code === "not_found") {
      await env.QUOTA.put(key, JSON.stringify({ none: true }), { expirationTtl: 30 * 86400 });
      const misses = `past/${raw}/${date}/misses`;
      if (from) await env.QUOTA.put(misses, String(+(await env.QUOTA.get(misses).catch(() => 0)) + 1), { expirationTtl: 30 * 86400 });
      throw none();
    }
    throw err;
  }
  const { departure: d, arrival: a } = flight;
  const landed = flight.status.phase === "landed";
  // The gate time is the airline's last word on it; the runway time is take-off or landing
  flight.times = {
    out: { sched: d.sched, actual: landed ? d.revised : null },
    off: { sched: null, actual: d.runway },
    on: { sched: null, actual: a.runway },
    in: { sched: a.sched, actual: landed ? a.revised : null },
  };
  flight.position = null;
  let done = landed || ["cancelled", "diverted"].includes(flight.status.phase);
  // A flight that ended yesterday may still be being written up: ask again tomorrow. Two days on, nobody
  // is going to report it: it's a timetable with no record, not a flight still to leave, and a model's
  // guess at its landing is no fact about it. Kept for good, so the same silence isn't paid for daily.
  if (!done && date <= addDays(istToday(), -2)) {
    done = true;
    flight.status = { ...flight.status, phase: "unreported", reported: false };
    a.predicted = d.predicted = null;
  }
  // Asked for by number alone: kept under its leg too, for the trip that asks by leg
  for (const k of new Set([key, `past/${raw}/${date}/${d.code}${a.code}`])) await env.QUOTA.put(k, JSON.stringify(flight), { expirationTtl: done ? 400 * 86400 : 86400 });
  return flight;
}

/**
 * A flight's status. Paid lookups are the last resort, in this order:
 *   1. a fresh copy someone already paid for (cached by phase, see flightTtl)
 *   2. a flight we know is in the air, kept current on free live positions
 *   3. a departure board someone's search already paid for (hundreds of flights each)
 *   4. a paid lookup, if today's share of the month and this visitor's share allow it
 *   5. otherwise the last known copy, labelled, or a clear "resting" message
 */
async function flightRoute(url, env, ctx, request, { freeOnly = false } = {}) {
  if (!env.ADB_KEY && !env.FA_KEY) throw new ApiError(503, "flights_not_configured", "Flight tracking is not switched on yet.");
  // Link previews (a chat app fetching a shared link) never spend: free sources and kept copies only
  if (freeOnly) env = { ...env, FA_KEY: "", ADB_KEY: "" };
  const asked = (url.searchParams.get("no") || "").toUpperCase().replace(/\s+/g, "");
  if (!FLIGHT_NO.test(asked)) throw new ApiError(400, "invalid_flight", "Flight numbers look like 6E 6252 or AI 101.");
  const raw = plainNo(asked);
  const today = istToday();
  const date = validDate(url.searchParams.get("date") || today, addDays(today, -2), addDays(today, 7));
  const key = `flight/${raw}/${date}`;
  const item = `${raw}/${date}`;

  const fresh = url.searchParams.get("fresh") === "1";
  let flight = null;
  let liveDone = false;
  let pageDown = false;
  // A copy from FlightAware's page that's still fresh for its stage (see flightTtl) is the answer:
  // no reading the page again, and never a paid lookup because the page was slow this time.
  if (!fresh) {
    const hit = await cacheGet(key).catch(() => null);
    if (hit?.data?.status?.source === "flightaware-page") flight = hit.data;
  }
  // First, free and fresh: FlightAware's public page, read on demand (a minute's cache shared by
  // everyone, Refresh can ask again after 15 s). Paid sources are only for when it can't answer.
  if (!flight && env.FA_PAGE !== "off" && Math.abs(daysBetween(today, date)) <= 2) {
    try {
      flight = await fromFaPage(ctx, raw, date, fresh, env);
    } catch (err) {
      if (err instanceof ApiError && err.code === "not_found") throw err; // known not to fly that day
      pageDown = true;
      log("warn", "flightaware page", String(err.message || err.code || err).slice(0, 80));
    }
    if (flight) putFlight(ctx, key, flight); // the fallback copy, should the page stop answering
    else {
      // AeroDataBox costs us; the page doesn't. A hiccup on the page shows its last copy (up to
      // half an hour old, and labelled) rather than spend a paid lookup.
      const last = await cacheGet(`${key}/stale`);
      if (last?.data?.status?.source === "flightaware-page" && last.age < 30 * 60000) {
        flight = last.data;
        flight.status.servedStale = true;
        flight.status.note = "FlightAware didn't answer just now.";
      }
    }
  }
  if (!flight) flight = (await cacheGet(key))?.data || (await flightFromElsewhere(key));
  if (!flight) {
    const old = (await cacheGet(`${key}/stale`))?.data || null;
    const now = Date.now();

    // No such flight, a paid lookup said so in the last few hours: the same answer, not paid for again
    const none = `none/${key}`;
    if (!old && (await cacheGet(none))) throw new ApiError(404, "not_found", `No flight ${raw} found on ${date}.`);

    // In the air, people want the position, and that's free. No paid calls until it has landed.
    if (old && mayBeFlying(old)) {
      const live = await livePosition(ctx, old).catch(() => null);
      const airborne = live && ((live.altFt ?? 0) > 1500 || (live.speedKmh ?? 0) > 220);
      const arrRef = Date.parse(old.arrival.revised || old.arrival.sched || 0);
      if (airborne && (old.status.phase === "air" || flyingThis(live, old))) {
        flight = old;
        flight.position = live;
        if (flight.status.phase === "pre") flight.status.inferred = true;
        flight.status.phase = "air";
        liveDone = true;
      } else if (old.status.phase === "air" && (!arrRef || now < arrRef + 15 * 60000)) {
        // Out of receiver range, or just touching down: keep what we know until 15 minutes after
        // landing time, then make the one paid check that brings the landing time and belt.
        flight = old;
        if (live) flight.position = live;
        liveDone = true;
      }
    }
    // The airports' own boards, free: often they can bring the last copy up to date by themselves
    if (!flight && old && ["pre", "air"].includes(old.status.phase)) {
      const own = await bothBoards(ctx, old).then((b) => settleFromBoards(old, b)).catch(() => null);
      if (own) {
        flight = own;
        putFlight(ctx, key, flight);
      }
    }
    // FlightAware's AeroAPI, when a key is set: the airline's own estimates for all four times,
    // the plane flying in, and the last two weeks of this flight. Used around the flight only.
    if (!flight && env.FA_KEY && faWindow(old, date, now)) {
      try {
        flight = await fromFlightAware(env, ctx, request, raw, date, old);
        if (flight) putFlight(ctx, key, flight);
      } catch (err) {
        log("warn", "flightaware", err.code || String(err.message || err).slice(0, 80));
        flight = null; // fall back to AeroDataBox below
      }
    }
    // A departure board someone's search already paid for
    if (!flight) {
      flight = await fromBoards(env, ctx, raw, date).catch(() => null);
      if (flight) putFlight(ctx, key, flight);
    }
    // Before take-off: refresh the whole departure board, which updates every flight from that
    // airport for everyone, for the same cost as looking up this one flight.
    if (!flight && old && old.status.phase === "pre" && !freeOnly) {
      try {
        flight = await refreshFromBoard(env, ctx, request, raw, date, old);
        if (flight) putFlight(ctx, key, flight);
      } catch (err) {
        if (!(err instanceof ApiError) || ["flights_resting", "flight_rest", "visitor_limit", "quota_exhausted"].includes(err.code)) {
          flight = restingCopy(old, err);
        }
      }
    }
    if (!flight && freeOnly) {
      if (!old) throw pageDown ? new ApiError(502, "upstream_unavailable", "The free flight source isn't answering right now. Try again in a few minutes.") : new ApiError(404, "not_cached", "No free copy of this flight right now.");
      flight = old;
      if (Date.now() - Date.parse(old.status.checkedAt || 0) > flightTtl(old) * 1000) flight.status.servedStale = true;
    }
    if (!flight) {
      try {
        flight = await askOnce(key, () =>
          unlessDown(ctx, key, async () => {
            await spend(env, request, "track", item, { noCopy: !old });
            const got = await fetchFlight(env, ctx, raw, date);
            putFlight(ctx, key, got);
            return got;
          })
        );
      } catch (err) {
        if (err instanceof ApiError && err.code === "not_found")
          ctx.waitUntil(caches.default.put(cacheKey(none), new Response("{}", { headers: { "Cache-Control": `max-age=${NONE_S}` } })).catch(() => {}));
        const saveable = err instanceof ApiError && ["flights_resting", "flight_rest", "visitor_limit", "quota_exhausted", "upstream_unavailable"].includes(err.code);
        if (!old || !(saveable || !(err instanceof ApiError))) throw err;
        flight = restingCopy(old, err);
      }
    }
  }

  // Live position is free and changes fast, so it is looked up on every request,
  // including shortly before departure in case the schedule feed lags behind reality.
  const depRef = Date.parse(flight.departure.revised || flight.departure.sched || 0);
  const wantLive = !liveDone && (flight.status.phase === "air" || (flight.status.phase === "pre" && Date.now() > depRef - 20 * 60000));
  if (wantLive) {
    // A plane identified earlier today by position (see findByPosition): look it up by its own address
    const known = await idGet(`acfor/${raw}/${date}`);
    if (known?.hex && !flight.aircraft?.hex) flight.aircraft = { ...(flight.aircraft || {}), hex: known.hex, reg: flight.aircraft?.reg || known.reg, regFrom: flight.aircraft?.reg ? flight.aircraft.regFrom : "position" };
    let live = await livePosition(ctx, flight).catch(() => null);
    if (!live && !known && flight.status.phase === "air") {
      live = await findByPosition(ctx, flight).catch(() => null);
      if (live?.hex) {
        ctx.waitUntil(idPut(`acfor/${raw}/${date}`, { hex: live.hex, reg: live.reg }, 18 * 3600));
        if (live.reg && !flight.aircraft?.reg) flight.aircraft = { ...(flight.aircraft || {}), reg: live.reg, regFrom: "position" };
      }
    }
    const up = live && ((live.altFt ?? 0) > 1500 || (live.speedKmh ?? 0) > 220);
    if (live && flight.status.phase === "pre" && up && !flyingThis(live, flight)) live = null; // its plane, on another flight
    if (live) {
      flight.position = live;
      // The transponder knows the actual plane: its registration, and its exact type
      if (live.reg && !flight.aircraft?.reg) flight.aircraft = { ...(flight.aircraft || {}), reg: live.reg };
      if (live.typeCode) flight.aircraft = { ...(flight.aircraft || {}), code: live.typeCode, model: aircraftName(live.typeCode) };
      if (flight.status.phase === "pre" && up) {
        flight.status.phase = "air";
        flight.status.inferred = true;
      }
    }
  }
  // Gate and belt from the airports themselves, when they publish a board. Free, and shared.
  {
    const ph = flight.status.phase;
    const dep = flight.departure;
    const arr = flight.arrival;
    const nearArr = Date.parse(arr.revised || arr.sched || 0) - Date.now() < 4 * 3600000;
    const both = await bothBoards(ctx, flight).catch(() => ({}));
    const g = ph === "pre" ? both.dep : null;
    const b = ph !== "cancelled" && ph !== "diverted" && nearArr ? both.arr : null;
    if (g?.gate) ((dep.gate = g.gate), (dep.gateFrom = g.from));
    if (g?.terminal && !dep.terminal) dep.terminal = g.terminal;
    if (b?.belt) ((arr.belt = b.belt), (arr.beltFrom = b.from));
    if (b?.terminal && !arr.terminal) arr.terminal = b.terminal;
    // Called off since the last check: said at once, not at the next one
    if (ph === "pre" && (both.dep?.state === "cancelled" || both.arr?.state === "cancelled")) flight.status.phase = "cancelled";
    // Down, by the arrival airport's own board, and no live position still has it up there: landed
    const flying = (flight.position?.altFt ?? 0) > 1500 && (flight.position?.speedKmh ?? 0) > 220 && (flight.position?.ageSec ?? 0) < 180;
    if (ph === "air" && both.arr?.state === "arrived" && !flying) {
      const down = settleFromBoards(flight, { arr: both.arr });
      if (down) {
        Object.assign(flight, down);
        putFlight(ctx, key, flight);
      }
    }
    // Whose boards these are, for the page's credits
    const used = [g?.gate || g?.terminal || flight.status.boards ? both.dep : null, b?.belt || b?.terminal || flight.status.boards ? both.arr : null].filter(Boolean);
    flight.boards = [...new Map(used.map((x) => [x.from, { name: x.credit || x.from, link: x.link }])).values()];
  }
  // Anywhere else: a paid look-up, but only when a gate or belt can exist and nothing free has it,
  // at most twice each per flight, and within the month's budget.
  if (env.ADB_KEY && flight.status.source !== "aerodatabox") await paidGateBelt(env, ctx, request, flight, raw, date, item).catch(() => {});
  // The plane flying in: its live position and landing time, free, on every request before departure.
  if (flight.inbound && flight.status.phase === "pre" && !flight.inbound.landed) {
    const ib = flight.inbound;
    const live = await livePosition(ctx, { callsign: ib.callsign, aircraft: { reg: ib.reg } }).catch(() => null);
    if (live && ((live.altFt ?? 0) > 1500 || (live.speedKmh ?? 0) > 220)) {
      ib.position = live;
      ib.phase = "air";
      ib.liveEta = liveEta({ position: live, arrival: { lat: flight.departure.lat, lon: flight.departure.lon } });
    }
  }
  // The path it has really flown (FlightAware), for the map and the height profile
  if (env.FA_KEY && flight.faId && (flight.status.phase === "air" || flight.status.phase === "landed")) {
    flight.track = await faTrack(env, ctx, request, flight, item).catch(() => flight.track || null);
  }
  // While it flies, a landing time worked out from its live speed and the distance left (free).
  flight.arrival.liveEta = flight.status.phase === "air" ? liveEta(flight) : null;
  // How often the details are checked at this stage, so the page can say so kindly.
  flight.status.windowMin = flight.status.phase === "air" ? null : Math.round(flightTtl(flight) / 60);
  return asAsked(flight, asked);
}

function restingCopy(old, err) {
  old.status.servedStale = true;
  old.status.note = err instanceof ApiError ? err.message : null;
  return old;
}

/** Minutes left at the current ground speed, plus a few for the approach. Null when we can't tell. */
function liveEta(f) {
  const p = f.position;
  const a = f.arrival;
  if (!p || !(p.speedKmh > 250) || !Number.isFinite(a.lat) || !Number.isFinite(a.lon) || p.source !== "live") return null;
  const r = Math.PI / 180;
  const km = 6371 * 2 * Math.asin(Math.sqrt(Math.sin(((a.lat - p.lat) * r) / 2) ** 2 + Math.cos(p.lat * r) * Math.cos(a.lat * r) * Math.sin(((a.lon - p.lon) * r) / 2) ** 2));
  const mins = (km / p.speedKmh) * 60 + (km > 60 ? 8 : 4);
  return new Date(Date.now() + mins * 60000).toISOString();
}

/** Re-fetch the board half-day this flight leaves in, and read the flight from it. */
async function refreshFromBoard(env, ctx, request, no, date, old) {
  const dep = old.departure;
  if (!dep.code || !dep.tz || !dep.sched) return null;
  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: dep.tz, hour: "2-digit", hourCycle: "h23" }).format(new Date(dep.sched)));
  const slot = hour < 12 ? "am" : "pm";
  const board = await departureSlot(env, ctx, request, dep.code, date, slot, { kind: "track", item: `${no}/${date}`, maxAgeMs: flightTtl(old) * 1000 });
  const it = board?.departures?.find((f) => boardNumber(f) === no);
  if (!it) return null;
  const origin = { iata: dep.code, name: dep.name, shortName: dep.name, municipalityName: dep.city, timeZone: dep.tz, location: { lat: dep.lat, lon: dep.lon } };
  const flight = normaliseFlight(no, date, [{ ...it, departure: { ...it.departure, airport: origin } }]);
  // The board doesn't carry the aircraft's transponder code; keep the one we already know for live positions.
  if (old.aircraft?.hex && !flight.aircraft?.hex) flight.aircraft = { ...(flight.aircraft || {}), ...old.aircraft, model: flight.aircraft?.model || old.aircraft.model };
  flight.status.via = "board";
  // As old as the board it was read from, and said so when that's the last one we could get
  if (board.status?.checkedAt) flight.status.checkedAt = board.status.checkedAt;
  if (board.status?.servedStale) flight.status.servedStale = true;
  return flight;
}

/**
 * Is the plane found in the air really flying this flight? Before departure its plane is often
 * still on the one before. The callsign says: this flight's own, or its airline and number. A coded
 * one (IGO56VH) proves nothing, so the airline's own word is waited for.
 */
function flyingThis(live, f) {
  const cs = live?.callsign;
  if (!cs || f.inbound?.phase === "air") return false;
  const num = String(f.number || "").replace(/\s+/g, "").slice(2);
  return cs === f.callsign || (cs.slice(0, 3) === String(f.callsign || "").slice(0, 3) && cs.slice(3).replace(/^0+/, "") === num.replace(/^0+/, ""));
}

/** Could this flight be in the air right now, going by what we last knew? */
function mayBeFlying(f) {
  const now = Date.now();
  const dep = Date.parse(f.departure.actual || f.departure.revised || f.departure.sched || 0);
  const arr = Date.parse(f.arrival.revised || f.arrival.sched || 0);
  return ["air", "pre"].includes(f.status.phase) && now > dep - 20 * 60000 && (!arr || now < arr + 30 * 60000);
}

/** The paid lookup itself. */
async function fetchFlight(env, ctx, raw, date, which = null) {
  const host = env.ADB_HOST || "aerodatabox.p.rapidapi.com";
  if (!ADB_HOSTS.has(host)) throw new ApiError(503, "flights_not_configured", "Flight tracking is not switched on yet.");
  let res;
  try {
    res = await getWithRetry(`https://${host}/flights/number/${raw}/${date}?withAircraftImage=false&withLocation=true&dateLocalRole=Departure`, {
      headers: { "X-RapidAPI-Key": env.ADB_KEY, "X-RapidAPI-Host": host, Accept: "application/json" },
    }, { timeout: 8000, retries: 0 }); // paid and counted once, so sent once
  } catch {
    throw new ApiError(502, "upstream_unavailable", "Flight data is slow right now. Try again shortly.");
  }
  if (res.status === 204 || res.status === 404) throw new ApiError(404, "not_found", `No flight ${raw} found on ${date}.`);
  if (res.status === 429 || res.status === 403) throw new ApiError(503, "quota_exhausted", "This month's free flight lookups are used up. Trains still work.");
  if (!res.ok) throw new ApiError(502, "upstream_unavailable", "Flight data is slow right now. Try again shortly.");
  const odd = () => new ApiError(502, "upstream_unavailable", "Flight data is slow right now. Try again shortly.");
  let list = await res.json().catch(() => {
    throw odd(); // paid for and unreadable: the source rests, as for any other failure
  });
  // One number can fly several legs in a day: the one that was asked about
  if (which && Array.isArray(list)) list = list.filter(which);
  if (!Array.isArray(list) || !list.length) throw new ApiError(404, "not_found", `No flight ${raw} found on ${date}.`);
  ctx.waitUntil(rememberAirports(env, [list[0]?.departure?.airport, list[0]?.arrival?.airport]).catch(() => {}));
  try {
    return normaliseFlight(raw, date, list);
  } catch (err) {
    if (err instanceof ApiError) throw err;
    log("error", "flight reply", String(err?.message || err).slice(0, 80));
    throw odd();
  }
}

/* ---------- FlightAware AeroAPI: the airline's estimates, the inbound plane, recent history ---------- */

const FA_BASE = "https://aeroapi.flightaware.com/aeroapi";
const FA_CAP_DEFAULT = 300; // AeroAPI calls a month (each flight check is one, two with an inbound plane)
const FA_PER_FLIGHT_DEFAULT = 16; // calls one flight can use in a day, for each of: the flight, its inbound plane, its track
const FA_VISITOR_DEFAULT = 4; // new flights one visitor can bring onto FlightAware in a day

// ICAO type codes as people know them.
const AIRCRAFT_TYPES = {
  A19N: "Airbus A319neo", A319: "Airbus A319", A20N: "Airbus A320neo", A320: "Airbus A320", A21N: "Airbus A321neo", A321: "Airbus A321",
  A332: "Airbus A330-200", A333: "Airbus A330-300", A339: "Airbus A330-900neo", A359: "Airbus A350-900", A35K: "Airbus A350-1000", A388: "Airbus A380",
  B737: "Boeing 737-700", B738: "Boeing 737-800", B739: "Boeing 737-900", B38M: "Boeing 737 MAX 8", B39M: "Boeing 737 MAX 9",
  B763: "Boeing 767-300", B772: "Boeing 777-200", B77L: "Boeing 777-200LR", B77W: "Boeing 777-300ER", B788: "Boeing 787-8", B789: "Boeing 787-9", B78X: "Boeing 787-10",
  B744: "Boeing 747-400", B748: "Boeing 747-8", AT72: "ATR 72", AT75: "ATR 72-500", AT76: "ATR 72-600", DH8D: "De Havilland Dash 8-400",
  E190: "Embraer E190", E195: "Embraer E195", E290: "Embraer E190-E2", E295: "Embraer E195-E2", CRJ9: "Bombardier CRJ900", A20X: "Airbus A320",
};
export const aircraftName = (code) => (code ? AIRCRAFT_TYPES[code.toUpperCase()] || code.toUpperCase() : null);

/**
 * Whether to ask FlightAware: from 12 hours before departure until 2 hours after landing, going by
 * what we last knew; with nothing known yet, for flights from yesterday to tomorrow.
 */
export function faWindow(old, date, now = Date.now()) {
  if (old?.departure?.sched) {
    const dep = Date.parse(old.departure.sched);
    const arr = Date.parse(old.arrival?.sched || old.departure.sched) + 2 * 3600000;
    return now > dep - 12 * 3600000 && now < arr;
  }
  const days = Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${istToday()}T00:00:00Z`)) / 86400000);
  return Math.abs(days) <= 1;
}

/** FlightAware's own budget, separate from AeroDataBox's: a month cap, a per-flight cap, a per-visitor cap. */
const faLine = inLine();
/** One at a time within this Worker, so two calls made together both get counted. */
function spendFa(env, request, item) {
  return faLine(() => spendFaOne(env, request, item));
}

async function spendFaOne(env, request, item) {
  const kv = env.QUOTA;
  if (!kv || typeof kv.get !== "function") return;
  const mk = `fa/${istToday().slice(0, 7)}`;
  const used = Number(await kv.get(mk)) || 0;
  if (used >= allowanceToday(intEnv(env.FA_MONTHLY_CAP, FA_CAP_DEFAULT))) throw new ApiError(503, "fa_resting", "FlightAware lookups are used up for now.");
  const fk = `fa-calls/${istToday()}/${item}`;
  const n = Number(await kv.get(fk)) || 0;
  if (n >= intEnv(env.FA_PER_FLIGHT_DAILY, FA_PER_FLIGHT_DEFAULT)) throw new ApiError(503, "fa_flight_rest", "This flight has had its FlightAware checks for today.");
  const vk = await visitorKey(request, env);
  if (vk && !/^(inbound|airport|track)\//.test(item)) {
    const key = `fa-${vk}`;
    let seen = [];
    try {
      seen = JSON.parse((await kv.get(key)) || "[]");
    } catch {
      seen = [];
    }
    if (!seen.includes(item)) {
      if (seen.length >= intEnv(env.FA_VISITOR_DAILY, FA_VISITOR_DEFAULT)) throw new ApiError(429, "fa_visitor_limit", "Enough new flights from you today.");
      await putSoon(kv, key, JSON.stringify([...seen, item]), { expirationTtl: 2 * 86400 });
    }
  }
  await putSoon(kv, fk, String(n + 1), { expirationTtl: 2 * 86400 });
  await putSoon(kv, mk, String(used + 1), { expirationTtl: 40 * 86400 }); // (KV takes one write a second to a key)
}

async function faGet(env, path) {
  let res;
  try {
    res = await getWithRetry(`${FA_BASE}${path}`, { headers: { "x-apikey": env.FA_KEY, Accept: "application/json" } }, { timeout: 8000, retries: 0 });
  } catch {
    throw new ApiError(502, "upstream_unavailable", "FlightAware is slow right now.");
  }
  if (res.status === 404 || res.status === 400) throw new ApiError(404, "not_found", "FlightAware doesn't know this flight.");
  if (res.status === 401 || res.status === 403 || res.status === 429) throw new ApiError(503, "fa_quota", "FlightAware turned the lookup down.");
  if (!res.ok) throw new ApiError(502, "upstream_unavailable", "FlightAware is slow right now.");
  return res.json();
}

/** The local calendar day an ISO time falls on in a time zone. */
const localDay = (iso, tz) => (iso ? new Intl.DateTimeFormat("en-CA", { timeZone: tz || "UTC" }).format(new Date(iso)) : null);
const faMin = (sec) => (Number.isFinite(sec) ? Math.round(sec / 60) : null);
const faTimes = (f, k) => ({ sched: f[`scheduled_${k}`] || null, est: f[`estimated_${k}`] || null, actual: f[`actual_${k}`] || null });

/** One flight looked up on FlightAware, with its inbound plane. Null when FlightAware has no such flight that day. */
async function fromFlightAware(env, ctx, request, raw, date, old = null) {
  await spendFa(env, request, `${raw}/${date}`);
  const data = await faGet(env, `/flights/${encodeURIComponent(raw)}?ident_type=designator&max_pages=1`);
  const list = Array.isArray(data?.flights) ? data.flights : [];
  const f = list.find((x) => localDay(x.scheduled_out || x.scheduled_off, x.origin?.timezone) === date);
  if (!f) return null;
  const [depInfo, arrInfo] = await Promise.all([f.origin?.code_iata, f.destination?.code_iata].map((c) => (c ? airportInfo(env, c).catch(() => null) : null)));
  const flight = normaliseFa(raw, date, f, list, { dep: depInfo, arr: arrInfo });
  flight.faId = f.fa_flight_id || null;
  // The plane flying in to operate this flight: worth a call only before it leaves, and only
  // until it's on the ground here (after that, nothing about it changes).
  if (f.inbound_fa_flight_id && flight.status.phase === "pre") {
    if (old?.inbound?.landed && old.inbound.id === f.inbound_fa_flight_id) flight.inbound = old.inbound;
    else {
      try {
        await spendFa(env, request, `inbound/${raw}/${date}`);
        const ib = (await faGet(env, `/flights/${encodeURIComponent(f.inbound_fa_flight_id)}`))?.flights?.[0];
        flight.inbound = ib ? inboundOf(ib, f.origin?.code_iata) : null;
        // Still to leave on its own earlier leg: where that leg's plane is matters too.
        if (flight.inbound && flight.inbound.phase === "pre" && ib.inbound_fa_flight_id) {
          const prev = await spendFa(env, request, `inbound/${raw}/${date}`)
            .then(() => faGet(env, `/flights/${encodeURIComponent(ib.inbound_fa_flight_id)}`))
            .then((d) => d?.flights?.[0])
            .catch(() => null);
          flight.inbound.prev = prev ? inboundOf(prev, ib.origin?.code_iata) : null;
        }
      } catch {
        flight.inbound = null;
      }
    }
  }
  // Delays at the airports, shared by every flight from them (cached half an hour)
  if (flight.status.phase === "pre" || flight.status.phase === "air") {
    const [d1, d2] = await Promise.all([f.origin?.code_icao || f.origin?.code, f.destination?.code_icao || f.destination?.code].map((c) => (c ? faAirportDelays(env, ctx, request, c).catch(() => null) : null)));
    flight.departure.delays = d1;
    flight.arrival.delays = d2;
  }
  return flight;
}

/**
 * An airport's delays as FlightAware reports them: { minutes, reasons: [text] }, or null when
 * there are none. Shared by every flight, so one call serves everyone for half an hour.
 */
async function faAirportDelays(env, ctx, request, code) {
  const key = `fa-delays/${code}`;
  const hit = await cacheGet(key);
  if (hit) return hit.data.delays;
  let delays = null;
  try {
    await spendFa(env, request, `airport/${code}`);
    delays = airportDelaysOf(await faGet(env, `/airports/${encodeURIComponent(code)}/delays`));
  } catch (err) {
    if (err?.code !== "not_found") return null; // don't remember a failure
  }
  ctx.waitUntil(caches.default.put(cacheKey(key), new Response(JSON.stringify({ delays }), { headers: { "Cache-Control": "max-age=1800", "X-Fetched-At": String(Date.now()) } })).catch(() => {}));
  return delays;
}

/** AeroAPI's airport delay answer, read defensively: one entry or a list of them. */
export function airportDelaysOf(data) {
  const list = Array.isArray(data?.delays) ? data.delays : data && (data.delay_secs != null || data.reasons) ? [data] : [];
  const reasons = [];
  let secs = 0;
  for (const d of list) {
    secs = Math.max(secs, Number(d.delay_secs) || 0);
    for (const r of d.reasons || []) if (r?.reason && !reasons.includes(r.reason)) reasons.push(String(r.reason).slice(0, 120));
  }
  const minutes = Math.round(secs / 60);
  return minutes >= 5 || reasons.length ? { minutes, reasons: reasons.slice(0, 3) } : null;
}

/** The path a flight has actually flown, from FlightAware: [[lon, lat, feet, km/h, iso], ...], at most 160 points. */
async function faTrack(env, ctx, request, f, item) {
  const key = `fa-track/${f.faId}`;
  const hit = await cacheGet(key);
  if (hit) return hit.data.track;
  await spendFa(env, request, `track/${item}`);
  const data = await faGet(env, `/flights/${encodeURIComponent(f.faId)}/track`);
  const track = trackOf(data);
  const ttl = f.status.phase === "landed" ? 86400 : 600;
  ctx.waitUntil(caches.default.put(cacheKey(key), new Response(JSON.stringify({ track }), { headers: { "Cache-Control": `max-age=${ttl}`, "X-Fetched-At": String(Date.now()) } })).catch(() => {}));
  return track;
}

export function trackOf(data) {
  const pts = (data?.positions || []).filter((p) => Number.isFinite(p.latitude) && Number.isFinite(p.longitude));
  const step = Math.max(1, Math.ceil(pts.length / 160));
  const out = pts.filter((_, i) => i % step === 0 || i === pts.length - 1);
  return out.map((p) => [
    Math.round(p.longitude * 1e4) / 1e4,
    Math.round(p.latitude * 1e4) / 1e4,
    Number.isFinite(p.altitude) ? p.altitude * 100 : null,
    Number.isFinite(p.groundspeed) ? Math.round(p.groundspeed * 1.852) : null,
    p.timestamp || null,
  ]);
}

/** The inbound flight, kept only if it really flies into this flight's departure airport. */
export function inboundOf(ib, into) {
  if (!ib || (into && ib.destination?.code_iata && ib.destination.code_iata !== into)) return null;
  const iata = ib.operator_iata || "";
  const num = ib.flight_number || "";
  return {
    id: ib.fa_flight_id || null,
    number: iata && num ? `${iata} ${num}` : ib.ident_iata || ib.ident || null,
    callsign: ib.atc_ident || ib.ident_icao || null,
    reg: ib.registration || null,
    from: { code: ib.origin?.code_iata || ib.origin?.code || "", city: ib.origin?.city || ib.origin?.name || "" },
    to: { code: ib.destination?.code_iata || "", city: ib.destination?.city || "" },
    phase: ib.cancelled ? "cancelled" : ib.diverted ? "diverted" : ib.actual_on || ib.actual_in ? "landed" : ib.actual_off ? "air" : "pre",
    landed: !!(ib.actual_on || ib.actual_in),
    times: { out: faTimes(ib, "out"), off: faTimes(ib, "off"), on: faTimes(ib, "on"), in: faTimes(ib, "in") },
    delayDep: faMin(ib.departure_delay),
    delayArr: faMin(ib.arrival_delay),
    progress: Number.isFinite(ib.progress_percent) ? ib.progress_percent : null,
    position: null,
    liveEta: null,
  };
}

/** The last two weeks of this flight number, newest first: what actually happened each day. */
export function faHistory(list, date) {
  return list
    .filter((x) => {
      const d = localDay(x.scheduled_out || x.scheduled_off, x.origin?.timezone);
      return d && d < date && (x.actual_out || x.actual_off || x.cancelled || x.actual_in);
    })
    .map((x) => {
      const out = x.actual_out || x.actual_off;
      const inn = x.actual_in || x.actual_on;
      return {
        date: localDay(x.scheduled_out || x.scheduled_off, x.origin?.timezone),
        from: x.origin?.code_iata || null,
        to: x.destination?.code_iata || null,
        cancelled: !!x.cancelled,
        diverted: !!x.diverted,
        out: x.scheduled_out && out ? { sched: x.scheduled_out, actual: out } : null,
        in: x.scheduled_in && inn ? { sched: x.scheduled_in, actual: inn } : null,
        depDelay: x.scheduled_out && out ? Math.round((Date.parse(out) - Date.parse(x.scheduled_out)) / 60000) : null,
        arrDelay: x.scheduled_in && inn ? Math.round((Date.parse(inn) - Date.parse(x.scheduled_in)) / 60000) : null,
        type: x.aircraft_type || null,
        reg: x.registration || null,
        ...pastExtras({
          off: { sched: x.scheduled_off, actual: x.actual_off },
          on: { sched: x.scheduled_on, actual: x.actual_on },
          depGate: x.gate_origin,
          depTerminal: x.terminal_origin,
          arrGate: x.gate_destination,
          arrTerminal: x.terminal_destination,
          belt: x.baggage_claim,
          eteMin: faMin(x.filed_ete),
          speedKmh: Number.isFinite(x.filed_airspeed) ? Math.round(x.filed_airspeed * 1.852) : null,
          altitudeFt: Number.isFinite(x.filed_altitude) ? x.filed_altitude * 100 : null,
        }),
      };
    })
    .sort((a, b) => (a.date < b.date ? 1 : -1))
    .slice(0, 14);
}

/** A FlightAware flight in the shape every screen already reads, plus what only FlightAware has. */
export function normaliseFa(raw, date, f, list = [], info = {}) {
  const air = (m, a) => ({
    code: m?.code_iata || m?.code || "",
    icao: m?.code_icao || null,
    name: a?.shortName || m?.name || "",
    city: a?.municipalityName || m?.city || m?.name || "",
    tz: m?.timezone || a?.timeZone || null,
    lat: a?.location?.lat ?? null,
    lon: a?.location?.lon ?? null,
  });
  const iata = (f.operator_iata || raw.slice(0, 2)).toUpperCase();
  const no = f.flight_number || raw.slice(2);
  const t = { out: faTimes(f, "out"), off: faTimes(f, "off"), on: faTimes(f, "on"), in: faTimes(f, "in") };
  const landed = !!(t.on.actual || t.in.actual);
  const phase = f.cancelled ? "cancelled" : f.diverted ? "diverted" : landed ? "landed" : t.off.actual ? "air" : "pre";
  const dep = air(f.origin, info.dep);
  const arr = air(f.destination, info.arr);
  const gc = [dep.lat, dep.lon, arr.lat, arr.lon].every(Number.isFinite) ? haversineKm(dep.lat, dep.lon, arr.lat, arr.lon) : null;
  const model = aircraftName(f.aircraft_type);
  return {
    kind: "flight",
    number: `${iata} ${no}`,
    date,
    airline: { name: airlineName(iata, f.operator), iata },
    callsign: (f.atc_ident || f.ident_icao || (AIRLINE_ICAO[iata] ? AIRLINE_ICAO[iata] + no : raw)).replace(/\s+/g, ""),
    status: {
      phase,
      raw: f.status || "",
      source: "flightaware",
      reported: true,
      delayDep: faMin(f.departure_delay),
      delayArr: faMin(f.arrival_delay),
      lastUpdated: new Date().toISOString(),
      leftGate: !!t.out.actual && !t.off.actual,
    },
    departure: {
      ...dep,
      sched: t.out.sched || t.off.sched,
      revised: t.out.actual || t.out.est || null,
      runway: t.off.actual,
      terminal: f.terminal_origin || null,
      gate: f.gate_origin || null,
      checkIn: null,
      belt: null,
      actual: t.off.actual || t.out.actual || null,
    },
    arrival: {
      ...arr,
      sched: t.in.sched || t.on.sched,
      revised: t.in.actual || t.in.est || null,
      runway: t.on.actual,
      terminal: f.terminal_destination || null,
      gate: f.gate_destination || null,
      checkIn: null,
      belt: f.baggage_claim || null,
      actual: t.on.actual || t.in.actual || null,
    },
    times: t,
    distanceKm: gc ? Math.round(gc) : Number.isFinite(f.route_distance) ? Math.round(f.route_distance * 1.609) : null,
    aircraft: { model, code: f.aircraft_type || null, reg: f.registration || null, hex: null },
    plan: {
      eteMin: faMin(f.filed_ete),
      speedKmh: Number.isFinite(f.filed_airspeed) ? Math.round(f.filed_airspeed * 1.852) : null,
      altitudeFt: Number.isFinite(f.filed_altitude) ? f.filed_altitude * 100 : null,
      distanceKm: Number.isFinite(f.route_distance) ? Math.round(f.route_distance * 1.609) : null,
      route: f.route || null,
    },
    seats: { first: f.seats_cabin_first || null, business: f.seats_cabin_business || null, economy: f.seats_cabin_coach || null },
    codeshares: (f.codeshares_iata || []).filter(Boolean).map((c) => c.replace(/^([A-Z0-9]{2})(\d)/, "$1 $2")),
    progress: Number.isFinite(f.progress_percent) ? f.progress_percent : null,
    history: faHistory(list, date),
    inbound: null,
    position: null,
    legs: 1,
  };
}

function haversineKm(lat1, lon1, lat2, lon2) {
  const r = Math.PI / 180;
  return 6371 * 2 * Math.asin(Math.sqrt(Math.sin(((lat2 - lat1) * r) / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(((lon2 - lon1) * r) / 2) ** 2));
}

/* ---------- Airports' own flight boards: gates and belts, from the airport itself ---------- */

// The airport assigns gates and belts, and some publish their boards openly. One read of a
// board (arrivals or departures) serves every flight on it for everyone for 3 minutes, so it
// costs nothing per flight. Add an airport here once its board is known to answer.
const digits = (v) => String(v || "").replace(/\D/g, "");
/** "2026-12-27", "05:30" at an airport `off` minutes ahead of UTC → an ISO time; null when it isn't a time. */
const boardIso = (day, time, off) => {
  const d = digits(day).slice(0, 8);
  const t = digits(time).padEnd(6, "0").slice(0, 6);
  if (d.length !== 8 || digits(time).length < 4) return null;
  const ms = Date.UTC(+d.slice(0, 4), +d.slice(4, 6) - 1, +d.slice(6, 8), +t.slice(0, 2), +t.slice(2, 4), +t.slice(4, 6)) - off * 60000;
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
};
/** What a board's own status words come to: cancelled, departed, arrived, or nothing we can use. */
const boardState = (words) => (/cancel/i.test(words) ? "cancelled" : /arrived|landed|at gate/i.test(words) ? "arrived" : /departed|^dep\b/i.test(words) ? "departed" : null);

const hydUrl = (type) => `https://www.hyderabad.aero/next-api/flights?type=${type}&flightType=all&limit=1000`;
const delUrl = (type, way) => `https://www.newdelhiairport.in/dial-api/flight-info/flight/${type === "arrivals" ? "arrival" : "departure"}?FltWay=${way}&Terminal=&search=&loadMore=true`;
const IST_MIN = 330;

// Each board: its web address(es) for "departures" or "arrivals", and `rows`, which turns an answer
// into { flightNumber, also, rawScheduledTime, at, done, state, gate, belt, terminal, other }.
// `at` is the latest time it gives (ISO) and `done` says that time has happened.
const AIRPORT_BOARDS = {
  HYD: {
    name: "Hyderabad airport",
    link: "https://www.hyderabad.aero",
    urls: (type) => [hydUrl(type)],
    rows: (text) =>
      (JSON.parse(text)?.data || []).map((r) => {
        const done = boardIso(digits(r.rawActualTime).slice(0, 8), digits(r.rawActualTime).slice(8), IST_MIN);
        const est = boardIso(digits(r.rawEstimatedTime).slice(0, 8), digits(r.rawEstimatedTime).slice(8), IST_MIN);
        return { ...r, at: done || est, done: !!done, state: boardState(r.statusDescription || ""), other: r.destination || r.origin || null };
      }),
  },
  DEL: {
    name: "Delhi airport",
    link: "https://www.newdelhiairport.in",
    urls: (type) => [delUrl(type, "D"), delUrl(type, "I")],
    // One time per flight: the schedule while "On Time", else the time now expected (or when it happened)
    rows: (text, type) =>
      (JSON.parse(text) || []).map((r) => {
        const state = boardState(r.FLIGHT_STATUS_DESCRIPTION || "");
        const place = r.GATE_BELT === "__" ? null : r.GATE_BELT;
        return {
          flightNumber: r.FLIGHTNUMBER,
          also: String(r.CodeShareInfo || "").split("#").filter(Boolean),
          rawScheduledTime: digits(r.FLIGHTDATE),
          at: state === "cancelled" ? null : boardIso(r.estimated_date_display, r.SCHEDULED_TIME, IST_MIN),
          done: state === "departed" || state === "arrived",
          state,
          gate: type === "departures" ? place : null,
          belt: type === "arrivals" ? place : null,
          terminal: r.terminal,
        };
      }),
  },
  HKG: {
    name: "Hong Kong airport",
    link: "https://www.hongkongairport.com",
    // The airport authority's open data (data.gov.hk): the day's flights, by its own date
    urls: (type) => [`https://www.hongkongairport.com/flightinfo-rest/rest/flights/past?date=${localDay(new Date().toISOString(), "Asia/Hong_Kong")}&arrival=${type === "arrivals"}&cargo=false&lang=en`],
    rows: (text) =>
      (JSON.parse(text) || []).flatMap((d) =>
        (d.list || []).map((r) => {
          const words = r.status || "";
          const m = /(\d\d:\d\d)(?: \((\d\d)\/(\d\d)\/(\d{4})\))?/.exec(words);
          const state = boardState(words);
          return {
            flightNumber: r.flight?.[0]?.no,
            also: (r.flight || []).slice(1).map((x) => x.no),
            rawScheduledTime: digits(d.date) + digits(r.time) + "00",
            at: m ? boardIso(m[2] ? m[4] + m[3] + m[2] : d.date, m[1], 480) : null,
            done: state === "departed" || state === "arrived",
            state,
            gate: r.gate,
            belt: r.baggage,
            terminal: r.terminal,
            other: (r.origin || r.destination || [])[0] || null,
          };
        })
      ),
  },
  TPE: {
    name: "Taoyuan airport",
    link: "https://www.taoyuan-airport.com",
    urls: () => ["https://www.taoyuan-airport.com/uploads/flightx/a_flight_v4.txt"],
    // One file for both ways, three days: terminal, A or D, airline, its name, number, gate,
    // scheduled day and time, latest day and time, the other airport…, status, …, belt
    rows: (text, type) =>
      text.split("\n").filter((l) => l[2] === (type === "arrivals" ? "A" : "D")).map((l) => l.split(/ *, */)).filter((c) => c.length >= 19).map((c) => {
        const state = boardState(/[A-Z][A-Z ]+$/.exec(c[13].trim())?.[0].replace(/^X(?=DEPARTED)/, "") || "");
        return {
          flightNumber: c[2] + c[4],
          rawScheduledTime: digits(c[6]) + digits(c[7]),
          at: state === "cancelled" ? null : boardIso(c[8], c[9], 480),
          done: state === "departed" || state === "arrived",
          state,
          gate: type === "departures" ? c[5] : null,
          belt: type === "arrivals" ? c[18] : null,
          terminal: /^\d$/.test(c[0]) ? c[0] : null,
          other: c[10] || null,
        };
      }),
  },
};
const osloDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Oslo" });
// Every airport in Norway that Avinor runs, from its one public feed (times in UTC). Avinor asks for
// no more than a read every three minutes, and for its name to be shown and linked beside the data.
for (const code of ["OSL", "BGO", "TRD", "SVG", "TOS", "BOO", "AES", "KRS", "HAU", "EVE", "MOL", "ALF", "KKN", "LYR", "BDU", "KSU"])
  AIRPORT_BOARDS[code] = {
    name: "Avinor",
    credit: "Flight data from Avinor",
    link: "https://www.avinor.no",
    urls: (type) => [`https://asrv.avinor.no/XmlFeed/v1.0?airport=${code}&TimeFrom=6&TimeTo=24&direction=${type === "arrivals" ? "A" : "D"}`],
    rows: (text, type) =>
      text.split("<flight ").slice(1).map((x) => {
        const get = (tag) => {
          const i = x.indexOf(`<${tag}>`);
          return i < 0 ? null : x.slice(i + tag.length + 2, x.indexOf("<", i + 1)) || null;
        };
        const st = /<status\b[^>]*>/.exec(x)?.[0] || "";
        const how = /\bcode="(\w)"/.exec(st)?.[1];
        const at = /\btime="([^"]+)"/.exec(st)?.[1];
        if (get("arr_dep") !== (type === "arrivals" ? "A" : "D")) return null;
        return {
          flightNumber: get("flight_id"),
          rawScheduledTime: digits(osloDay.format(Date.parse(get("schedule_time")) || 0)),
          at: how !== "C" && at && Number.isFinite(Date.parse(at)) ? new Date(at).toISOString() : null,
          done: how === "D" || how === "A",
          state: { C: "cancelled", D: "departed", A: "arrived" }[how] || null,
          gate: get("gate"),
          belt: get("belt"),
          other: get("airport"),
        };
      }).filter(Boolean),
  };
const BOARD_TTL_S = 180;

/** How each airport board answered when last read, for /api/health. */
async function boardHealth() {
  const all = await Promise.all(["HYD", "DEL", "HKG", "TPE", "OSL"].flatMap((c) => ["departures", "arrivals"].map(async (t) => [`${c} ${t}`, (await cacheGet(`board/${c}/${t}/last`).catch(() => null))?.data?.how || null])));
  return Object.fromEntries(all.filter(([, how]) => how));
}

/** "UO 0601" and "UO601" are one flight. */
const boardNo = (v) => String(v || "").replace(/\s+/g, "").toUpperCase().replace(/^([A-Z0-9]{2})0+(?=\d)/, "$1");

/** A flight's row on an airport's board: the same number, on the same local day as scheduled. */
export function boardRow(rows, number, schedIso, tz) {
  const no = boardNo(number);
  const day = schedIso ? digits(localDay(schedIso, tz)) : null;
  const mine = (r) => !day || String(r.rawScheduledTime || "").startsWith(day);
  return (rows || []).find((r) => boardNo(r.flightNumber) === no && mine(r)) || (rows || []).find((r) => (r.also || []).some((x) => boardNo(x) === no) && mine(r)) || null;
}

/** An airport board's answer as rows. Exported for the tests. */
export const boardRows = (code, type, text) => AIRPORT_BOARDS[code].rows(text, type);

/**
 * A flight's line on its airport's own board: gate or belt, and its latest time and state.
 * Null when the airport has no board we read, isn't answering, or doesn't list the flight.
 */
async function fromAirportBoard(ctx, code, type, number, schedIso, tz) {
  const board = AIRPORT_BOARDS[code];
  if (!board) return null;
  const name = `board/${code}/${type}`;
  // Said in the logs too: the note is kept by one Cloudflare data center, and can't be read from another
  const note = (how) => {
    log(how === "ok" ? "info" : "warn", "airport board", code, type, how);
    return caches.default.put(cacheKey(`${name}/last`), new Response(JSON.stringify({ how, at: new Date().toISOString() }), { headers: { "Cache-Control": "max-age=86400" } })).catch(() => {});
  };
  if (await cacheGet(`${name}/rest`).catch(() => null)) return null;
  const data = await cached(ctx, name, BOARD_TTL_S, async () => {
    const texts = await Promise.all(
      board.urls(type).map(async (url) => {
        const res = await getWithRetry(url, { headers: { "User-Agent": UA, Accept: "*/*" } }, { timeout: 6000, retries: 0 });
        if (!res.ok) throw new ApiError(502, "upstream_unavailable", `answered ${res.status}`);
        return res.text();
      })
    );
    const rows = texts.flatMap((t) => board.rows(t, type)).map((r) => ({ flightNumber: r.flightNumber, also: r.also?.length ? r.also : undefined, rawScheduledTime: r.rawScheduledTime, at: r.at || null, done: !!r.done, state: r.state || null, gate: r.gate || null, belt: r.belt || null, terminal: r.terminal || null, other: r.other || null }));
    await note(rows.length ? "ok" : "no flights listed");
    return { rows };
  }, { keepStale: false }).catch(async (err) => {
    // Not answering, or an answer we can't read: leave it alone for ten minutes
    await note(String(err?.message || err).slice(0, 60));
    await caches.default.put(cacheKey(`${name}/rest`), new Response("{}", { headers: { "Cache-Control": "max-age=600" } })).catch(() => {});
    return null;
  });
  const row = boardRow(data?.rows, number, schedIso, tz);
  if (!row) return null;
  const clean = (v) => (v != null && /^[A-Z0-9]{1,5}$/i.test(String(v).trim()) ? String(v).trim().toUpperCase() : null);
  // A time that can't be right (a day out, or "happened" in the future) isn't used
  const at = Date.parse(row.at || "");
  const sane = Number.isFinite(at) && Math.abs(at - Date.parse(schedIso || 0)) < 18 * 3600000 && !(row.done && at > Date.now() + 5 * 60000);
  return { gate: clean(row.gate), belt: clean(row.belt)?.replace(/^0+(?=\d)/, "") || null, terminal: clean(row.terminal)?.replace(/^T(?=\d)/, "") || null, at: sane ? row.at : null, done: sane && row.done, state: row.state, other: row.other, from: board.name, credit: board.credit || null, link: board.link };
}

/** Both ends of a flight on their airports' own boards, for the ends that have one. */
async function bothBoards(ctx, f) {
  const end = (a, type) => (AIRPORT_BOARDS[a.code] && a.sched ? fromAirportBoard(ctx, a.code, type, f.number, a.sched, a.tz) : null);
  const [dep, arr] = await Promise.all([end(f.departure, "departures"), end(f.arrival, "arrivals")]);
  // The number can fly more than one leg in a day: the row must name this leg's other end, if it names one
  return { dep: dep && (!dep.other || dep.other === f.arrival.code) ? dep : null, arr: arr && (!arr.other || arr.other === f.departure.code) ? arr : null };
}

/**
 * The last known copy brought up to date from the airports' own boards, or null when they can't
 * settle it and another source has to be asked. Nothing is worked out here: a time is only ever
 * the airport's own. It counts as settled when
 *   - either airport says it's cancelled;
 *   - the arrival airport says it has landed;
 *   - the departure airport says it has left (positions take it from there);
 *   - before departure, the departure time hasn't moved from what we had, or the arrival airport
 *     gives its own time too. A departure that moved, with no word on the arrival, isn't enough.
 */
export function settleFromBoards(old, { dep, arr }, now = Date.now()) {
  if (!dep && !arr) return null;
  const f = structuredClone(old);
  const mins = (a, b) => (a && b ? Math.round((Date.parse(b) - Date.parse(a)) / 60000) : null);
  const done = (phase) => {
    f.status.phase = phase;
    f.status.reported = true;
    f.status.servedStale = false;
    f.status.note = null;
    f.status.delayDep = mins(f.departure.sched, f.departure.revised) ?? f.status.delayDep ?? null;
    f.status.delayArr = mins(f.arrival.sched, f.arrival.revised) ?? f.status.delayArr ?? null;
    f.status.checkedAt = f.status.lastUpdated = new Date(now).toISOString();
    f.status.boards = true;
    f.status.fullAt = old.status.fullAt || old.status.checkedAt || null;
    return f;
  };
  // Times from an earlier, finer source would now disagree with the airport's
  const set = (end, keys, at, actual) => {
    f[end].revised = at;
    if (actual) f[end].actual = at;
    if (f.times) for (const k of keys) if (f.times[k] && !f.times[k].actual) f.times[k] = { ...f.times[k], est: null };
  };
  if (dep?.state === "cancelled" || arr?.state === "cancelled") return done("cancelled");
  if (arr?.state === "arrived" && arr.done) {
    if (old.arrival.actual) return null;
    if (dep?.done && !f.departure.actual) set("departure", ["out", "off"], dep.at, true);
    set("arrival", ["on", "in"], arr.at, true);
    return done("landed");
  }
  if (old.status.phase !== "pre") return null;
  const moved = dep?.at ? Math.abs(Date.parse(dep.at) - Date.parse(old.departure.revised || old.departure.sched || 0)) >= 5 * 60000 : true;
  if (dep?.state === "departed" && dep.done) {
    set("departure", ["out", "off"], dep.at, true);
    if (arr?.at && Date.parse(arr.at) > Math.max(now, Date.parse(dep.at))) set("arrival", ["on", "in"], arr.at);
    return done("air");
  }
  // A board can sit on a time that has passed: that's no news
  if (!dep?.at || Date.parse(dep.at) < now - 10 * 60000) return null;
  // (an arrival time that has gone by, or comes before the departure, isn't this flight's)
  const due = arr?.at && Date.parse(arr.at) > Math.max(now, Date.parse(dep.at)) ? arr.at : null;
  if (moved && !due) return null;
  // Unchanged for long, on the departure airport's word alone: have it checked properly now and then
  if (!due && now - Date.parse(old.status.fullAt || old.status.checkedAt || 0) > 6 * 3600000) return null;
  if (moved) set("departure", ["out", "off"], dep.at);
  if (due && Math.abs(Date.parse(due) - Date.parse(old.arrival.revised || old.arrival.sched || 0)) >= 5 * 60000) set("arrival", ["on", "in"], due);
  return done("pre");
}

/**
 * Gate in the last 90 minutes before departure, belt from 20 minutes before landing to an hour
 * after, when no free source had them. Each is asked for at most twice per flight (the second
 * after a wait, in case it wasn't assigned yet), and only while someone is looking.
 */
async function paidGateBelt(env, ctx, request, f, raw, date, item) {
  const now = Date.now();
  const ph = f.status.phase;
  const dep = f.departure;
  const arr = f.arrival;
  const depAt = Date.parse(dep.revised || dep.sched || 0);
  const arrAt = Date.parse(arr.actual || arr.revised || arr.sched || 0);
  const needGate = ph === "pre" && !dep.gate && depAt - now < 90 * 60000 && depAt - now > -15 * 60000;
  const needBelt = !arr.belt && ((ph === "air" && arrAt - now < 20 * 60000) || (ph === "landed" && now - arrAt < 60 * 60000));
  const kind = needBelt ? "belt" : needGate ? "gate" : null;
  if (!kind) return;
  const kv = env.QUOTA;
  const key = `paidx/${raw}/${date}/${kind}`;
  const hit = await cacheGet(key);
  const keepS = kind === "gate" ? 1800 : 900; // before a second try
  const other = hit ? null : await sharedGet(key).catch(() => null);
  let got = hit?.data || (other && other.age < keepS * 1000 ? other.data : null);
  if (!got) got = await askOnce(key, () => unlessDown(ctx, key, async () => {
    const tries = Number(kv?.get ? await kv.get(key) : 0) || 0;
    if (tries >= 2) return {};
    await spend(env, request, "track", item);
    if (kv?.put) await kv.put(key, String(tries + 1), { expirationTtl: 2 * 86400 });
    // This leg's gate, not another's: one number can fly Delhi to Mumbai to Bengaluru
    const at = (x) => String(x?.airport?.iata || "").toUpperCase();
    const a = await fetchFlight(env, ctx, raw, date, (x) => (!at(x.departure) || at(x.departure) === dep.code) && (!at(x.arrival) || at(x.arrival) === arr.code));
    const found = { gate: a.departure.gate || null, depTerminal: a.departure.terminal || null, belt: a.arrival.belt || null, arrTerminal: a.arrival.terminal || null };
    // Wait before a second try: 30 minutes for a gate, 15 for a belt
    ctx.waitUntil(sharedPut(key, found, now).catch(() => {}));
    ctx.waitUntil(caches.default.put(cacheKey(key), new Response(JSON.stringify(found), { headers: { "Cache-Control": `max-age=${keepS}`, "X-Fetched-At": String(now) } })).catch(() => {}));
    return found;
  }));
  if (got.gate && !dep.gate) ((dep.gate = got.gate), (dep.gateFrom = "AeroDataBox"));
  if (got.depTerminal && !dep.terminal) dep.terminal = got.depTerminal;
  if (got.belt && !arr.belt) ((arr.belt = got.belt), (arr.beltFrom = "AeroDataBox"));
  if (got.arrTerminal && !arr.terminal) arr.terminal = got.arrTerminal;
}

/* ---------- FlightAware's public flight page: free, fresh, read on demand ---------- */

// The page carries the same data its own screen draws from, as one JSON object. It's read only
// when someone asks for the flight, at most once a minute per flight for everyone together, and a
// tap on Refresh can ask again after 15 seconds. Nothing else is taken from the page.
const FA_PAGE_TTL_S = 60;
const FA_PAGE_FLOOR_MS = 15000;

/** The JSON a FlightAware flight page embeds, or null. */
export function faPageData(html) {
  const m = /trackpollBootstrap\s*=\s*(\{[\s\S]*?\});\s*<\/script>/.exec(html || "");
  if (!m) return null;
  try {
    return JSON.parse(m[1]);
  } catch {
    return null;
  }
}

// How the last read of the page went, for /api/health: "ok", or why not. No flight, no visitor.
const noteFaPage = (how) => caches.default.put(cacheKey("fapage-last"), new Response(JSON.stringify({ how, at: new Date().toISOString() }), { headers: { "Cache-Control": "max-age=86400" } })).catch(() => {});

// Told "too many" (429) or "no" (403), leave the page alone for a while rather than keep asking.
const FA_REST_S = 15 * 60;

async function fetchFaPage(ident) {
  if (await cacheGet("fapage-rest").catch(() => null)) throw new ApiError(502, "upstream_unavailable", "FlightAware is resting.");
  let res;
  try {
    res = await getWithRetry(`https://www.flightaware.com/live/flight/${encodeURIComponent(ident)}`, { headers: { "User-Agent": UA, Accept: "text/html" } }, { timeout: 7000, retries: 0 });
  } catch {
    await noteFaPage("no answer");
    throw new ApiError(502, "upstream_unavailable", "FlightAware is slow right now.");
  }
  if (!res.ok) {
    await noteFaPage(`answered ${res.status}`);
    if (res.status === 429 || res.status === 403) await caches.default.put(cacheKey("fapage-rest"), new Response("{}", { headers: { "Cache-Control": `max-age=${FA_REST_S}` } })).catch(() => {});
    throw new ApiError(502, "upstream_unavailable", `FlightAware answered ${res.status}.`);
  }
  const data = faPageData(await res.text());
  await noteFaPage(data?.flights ? "ok" : "page without flight data");
  if (!data?.flights) throw new ApiError(502, "upstream_changed", "FlightAware's page didn't carry its flight data.");
  return data;
}

/** One page's data, shared by everyone for a minute; Refresh asks again after 15 seconds. */
function faPage(ctx, ident, fresh) {
  return cached(ctx, `fapage/${ident}`, FA_PAGE_TTL_S, () => fetchFaPage(ident).then((d) => ({ ...d, status: {} })), { fresh, floorMs: FA_PAGE_FLOOR_MS });
}

const faIso = (sec) => (Number.isFinite(sec) && sec > 0 ? new Date(sec * 1000).toISOString() : null);
const faSet = (t) => ({ sched: faIso(t?.scheduled), est: faIso(t?.estimated), actual: faIso(t?.actual) });
const faTz = (a) => (a?.TZ ? String(a.TZ).replace(/^:/, "") : null);
const faAirport = (a) => ({
  code: a?.iata || a?.altIdent || a?.icao || "",
  icao: a?.icao || null,
  name: a?.friendlyName || "",
  city: String(a?.friendlyLocation || "").split(",")[0] || a?.friendlyName || "",
  tz: faTz(a),
  lat: Array.isArray(a?.coord) ? a.coord[1] : null,
  lon: Array.isArray(a?.coord) ? a.coord[0] : null,
});
/** The local day a FlightAware entry is scheduled to leave on. */
const faDay = (e) => localDay(faIso(e?.gateDepartureTimes?.scheduled || e?.takeoffTimes?.scheduled), faTz(e?.origin));

function faPhase(e) {
  if (e?.cancelled || /cancel/i.test(e?.flightStatus || "")) return "cancelled";
  if (e?.diverted || /divert/i.test(e?.flightStatus || "")) return "diverted";
  if (e?.landingTimes?.actual || e?.gateArrivalTimes?.actual || /arrived|landed/i.test(e?.flightStatus || "")) return "landed";
  if (e?.takeoffTimes?.actual || /airborne|en ?route/i.test(e?.flightStatus || "")) return "air";
  return "pre";
}

/** The rest of a past day's row, for a trip looked at afterwards: only what the source reported. */
function pastExtras({ off, on, depGate, depTerminal, arrGate, arrTerminal, belt, eteMin, speedKmh, altitudeFt }) {
  const kept = (o) => {
    const e = Object.entries(o).filter(([, v]) => v != null && v !== "");
    return e.length ? Object.fromEntries(e) : null;
  };
  return Object.fromEntries(
    Object.entries({
      off: off?.actual ? { sched: off.sched || null, actual: off.actual } : null,
      on: on?.actual ? { sched: on.sched || null, actual: on.actual } : null,
      dep: kept({ gate: depGate, terminal: depTerminal }),
      arr: kept({ gate: arrGate, terminal: arrTerminal, belt }),
      plan: kept({ eteMin, speedKmh, altitudeFt }),
    }).filter(([, v]) => v)
  );
}
/** What a FlightAware page filed for a flight: air time, cruise speed and height. */
const faPlan = (p) => ({
  eteMin: Number.isFinite(p?.ete) && p.ete > 0 ? Math.round(p.ete / 60) : null,
  speedKmh: Number.isFinite(p?.speed) && p.speed > 0 ? Math.round(p.speed * 1.852) : null,
  altitudeFt: Number.isFinite(p?.altitude) && p.altitude > 0 ? p.altitude * 100 : null,
});

/** What happened on each recent day, newest first (the same shape as AeroAPI's history). */
export function faPageHistory(rows, date) {
  return (rows || [])
    .map((r) => ({ r, d: faDay(r) }))
    .filter(({ r, d }) => d && d < date && (r.gateDepartureTimes?.actual || r.takeoffTimes?.actual || r.cancelled))
    .map(({ r, d }) => {
      const out = faIso(r.gateDepartureTimes?.actual || r.takeoffTimes?.actual);
      const inn = faIso(r.gateArrivalTimes?.actual || r.landingTimes?.actual);
      const so = faIso(r.gateDepartureTimes?.scheduled);
      const si = faIso(r.gateArrivalTimes?.scheduled);
      return {
        date: d,
        from: r.origin?.iata || null,
        to: r.destination?.iata || null,
        cancelled: !!r.cancelled,
        diverted: !!r.diverted,
        out: so && out ? { sched: so, actual: out } : null,
        in: si && inn ? { sched: si, actual: inn } : null,
        depDelay: so && out ? Math.round((Date.parse(out) - Date.parse(so)) / 60000) : null,
        arrDelay: si && inn ? Math.round((Date.parse(inn) - Date.parse(si)) / 60000) : null,
        // Which plane flew it that day: its type always, its registration when published
        type: r.aircraft?.type || r.aircraftType || null,
        reg: r.aircraft?.tail || null,
        ...pastExtras({
          off: faSet(r.takeoffTimes),
          on: faSet(r.landingTimes),
          depGate: r.origin?.gate,
          depTerminal: r.origin?.terminal,
          arrGate: r.destination?.gate,
          arrTerminal: r.destination?.terminal,
          ...faPlan(r.flightPlan),
        }),
      };
    })
    .sort((a, b) => (a.date < b.date ? 1 : -1))
    .slice(0, 14);
}

/** The flight for a day from a page's data: the full entry when it's the page's own flight, else its row in the recent list. */
export function faPageFlight(data, raw, date) {
  const main = Object.values(data?.flights || {})[0];
  if (!main || main.unknown) return null;
  const rows = main.activityLog?.flights || [];
  const e = faDay(main) === date ? main : rows.find((r) => faDay(r) === date);
  if (!e) return null;
  const full = e === main;
  const t = { out: faSet(e.gateDepartureTimes), off: faSet(e.takeoffTimes), on: faSet(e.landingTimes), in: faSet(e.gateArrivalTimes) };
  const phase = faPhase(e);
  const dep = faAirport(e.origin || main.origin);
  const arr = faAirport(e.destination || main.destination);
  const iata = (main.codeShare?.airline?.iata || main.airline?.iata || raw.slice(0, 2)).toUpperCase();
  const no = raw.slice(2);
  const mins = (a, b) => (a && b ? Math.round((Date.parse(b) - Date.parse(a)) / 60000) : null);
  const outBest = t.out.actual || t.out.est;
  const inBest = t.in.actual || t.in.est;
  // Where it is, from the page's own track: FlightAware's latest fix, about a minute old
  let position = null;
  const last = full && Array.isArray(main.track) ? main.track.at(-1) : null;
  if (phase === "air" && last?.coord) {
    position = {
      lat: last.coord[1],
      lon: last.coord[0],
      altFt: Number.isFinite(main.altitude) ? main.altitude * 100 : Number.isFinite(last.alt) ? last.alt * 100 : null,
      speedKmh: Number.isFinite(main.groundspeed) ? Math.round(main.groundspeed * 1.852) : Number.isFinite(last.gs) ? Math.round(last.gs * 1.852) : null,
      trackDeg: Number.isFinite(main.heading) ? main.heading : null,
      at: faIso(last.timestamp),
      ageSec: last.timestamp ? Math.max(0, Math.round(Date.now() / 1000 - last.timestamp)) : null,
      source: "reported",
    };
  }
  const gc = [dep.lat, dep.lon, arr.lat, arr.lon].every(Number.isFinite) ? Math.round(haversineKm(dep.lat, dep.lon, arr.lat, arr.lon)) : null;
  // (another day's plane isn't this day's: its row names its own type)
  const typeCode = (full ? main.aircraft?.type : e.aircraft?.type || e.aircraftType) || null;
  return {
    kind: "flight",
    number: `${iata} ${no}`,
    date,
    airline: { name: airlineName(iata, main.airline?.shortName), iata },
    callsign: (main.atcIdent || main.ident || (AIRLINE_ICAO[iata] ? AIRLINE_ICAO[iata] + no : raw)).replace(/\s+/g, ""),
    status: {
      phase,
      raw: e.flightStatus || "",
      source: "flightaware-page",
      // An estimate or an actual means someone has reported on it; just a schedule doesn't
      // (before it leaves, the page fills an estimate with the timetable's own time)
      reported: phase !== "pre" || !!e.flightStatus || Object.values(t).some((x) => x.actual || (x.est && x.est !== x.sched)),
      delayDep: mins(t.out.sched, outBest),
      delayArr: mins(t.in.sched, inBest),
      lastUpdated: new Date().toISOString(),
      leftGate: !!t.out.actual && !t.off.actual,
    },
    departure: { ...dep, sched: t.out.sched || t.off.sched, revised: outBest || null, runway: t.off.actual, terminal: e.origin?.terminal || null, gate: e.origin?.gate || null, checkIn: null, belt: null, actual: t.off.actual || t.out.actual || null },
    arrival: { ...arr, sched: t.in.sched || t.on.sched, revised: inBest || null, runway: t.on.actual, terminal: e.destination?.terminal || null, gate: e.destination?.gate || null, checkIn: null, belt: null, actual: t.on.actual || t.in.actual || null },
    times: t,
    distanceKm: gc ?? (Number.isFinite(main.flightPlan?.directDistance) ? Math.round(main.flightPlan.directDistance * 1.609) : null),
    aircraft: { model: aircraftName(typeCode), code: typeCode, reg: (full && main.aircraft?.tail) || e.aircraft?.tail || null, hex: null, maker: (full && main.aircraft?.typeDetails?.manufacturer) || null },
    plan: {
      ...faPlan(e.flightPlan),
      distanceKm: Number.isFinite(e.flightPlan?.directDistance) ? Math.round(e.flightPlan.directDistance * 1.609) : null,
      route: e.flightPlan?.route || null,
    },
    track: full && Array.isArray(main.track) && phase !== "pre" ? main.track.filter((p) => p?.coord).filter((_, i, a) => a.length <= 160 || i % Math.ceil(a.length / 160) === 0 || i === a.length - 1).map((p) => [p.coord[0], p.coord[1], Number.isFinite(p.alt) ? p.alt * 100 : null, Number.isFinite(p.gs) ? Math.round(p.gs * 1.852) : null, faIso(p.timestamp)]) : null,
    progress: full && main.distance?.elapsed != null && main.distance?.remaining != null ? Math.round((main.distance.elapsed / Math.max(1, main.distance.elapsed + main.distance.remaining)) * 100) : null,
    history: faPageHistory(rows, date),
    inboundRef: full && main.inboundFlight?.flightId ? main.inboundFlight.flightId : null,
    inbound: null,
    position,
    legs: 1,
  };
}

/** The plane flying in, from its own page: found by its id there, or as the leg landing here before we leave. */
export function faPageInbound(data, ref, into, beforeIso) {
  const all = Object.entries(data?.flights || {});
  let e = all.find(([id]) => id === ref)?.[1];
  if (!e) {
    const main = all[0]?.[1];
    const cands = [main, ...(main?.activityLog?.flights || [])].filter((x) => x && (x.destination?.iata || x.destination?.altIdent) === into);
    const before = Date.parse(beforeIso || 0);
    e = cands
      .filter((x) => Number.isFinite(x.gateArrivalTimes?.scheduled) && x.gateArrivalTimes.scheduled * 1000 <= before && before - x.gateArrivalTimes.scheduled * 1000 < 8 * 3600000)
      .sort((a, b) => b.gateArrivalTimes.scheduled - a.gateArrivalTimes.scheduled)[0];
  }
  if (!e) return null;
  const t = { out: faSet(e.gateDepartureTimes), off: faSet(e.takeoffTimes), on: faSet(e.landingTimes), in: faSet(e.gateArrivalTimes) };
  const phase = faPhase(e);
  const ident = String(ref || e.ident || "").split("-")[0];
  const iata = e.codeShare?.airline?.iata || e.airline?.iata || "";
  const num = (e.iataIdent || "").replace(/^[A-Z0-9]{2}/, "") || ident.replace(/^[A-Z]{3}/, "");
  const last = Array.isArray(e.track) ? e.track.at(-1) : null;
  return {
    id: ref || null,
    number: iata && num ? `${iata} ${num}` : e.iataIdent || ident || null,
    callsign: ident || null,
    reg: null,
    from: { code: e.origin?.iata || e.origin?.altIdent || "", city: String(e.origin?.friendlyLocation || "").split(",")[0] || e.origin?.friendlyName || "" },
    to: { code: e.destination?.iata || e.destination?.altIdent || "", city: String(e.destination?.friendlyLocation || "").split(",")[0] || "" },
    phase,
    landed: phase === "landed",
    times: t,
    delayDep: t.out.sched && (t.out.actual || t.out.est) ? Math.round((Date.parse(t.out.actual || t.out.est) - Date.parse(t.out.sched)) / 60000) : null,
    delayArr: t.in.sched && (t.in.actual || t.in.est) ? Math.round((Date.parse(t.in.actual || t.in.est) - Date.parse(t.in.sched)) / 60000) : null,
    progress: e.distance?.elapsed != null && e.distance?.remaining != null ? Math.round((e.distance.elapsed / Math.max(1, e.distance.elapsed + e.distance.remaining)) * 100) : null,
    position: phase === "air" && last?.coord ? { lat: last.coord[1], lon: last.coord[0], altFt: Number.isFinite(e.altitude) ? e.altitude * 100 : null, speedKmh: Number.isFinite(e.groundspeed) ? Math.round(e.groundspeed * 1.852) : null, trackDeg: e.heading ?? null, at: faIso(last.timestamp), source: "reported" } : null,
    liveEta: null,
  };
}

/**
 * FlightAware names flights by the airline's ICAO code (UAE500 for EK 500). Any airline works:
 * our own table first, then FlightAware's own search box. A code found there (learned) is kept for
 * the airline only once the page it leads to says it is that airline's (see fromFaPage).
 */
async function faIdent(env, raw) {
  const iata = raw.slice(0, 2);
  const num = raw.slice(2);
  const kv = env.QUOTA;
  const known = AIRLINE_ICAO[iata] || (kv?.get ? await kv.get(`airline-code/${iata}`).catch(() => null) : null);
  if (known) return { ident: known + num };
  const res = await getWithRetry(`https://www.flightaware.com/ajax/ignoreall/omnisearch/flight.rvt?v=50&locale=en_US&searchterm=${encodeURIComponent(raw)}`, { headers: { "User-Agent": UA, Accept: "application/json" } }, { timeout: 5000, retries: 0 }).catch(() => null);
  const list = res?.ok ? (await res.json().catch(() => null))?.data || [] : [];
  const hit = icaoFromSearch(list, raw);
  return hit ? { ident: hit + num, learned: hit } : null;
}

/** From FlightAware's search answers, the airline's ICAO code for this flight number, if one fits. */
export function icaoFromSearch(list, raw) {
  const num = raw.slice(2);
  const fit = (list || []).find((x) => {
    const id = String(x?.ident || "");
    return id !== raw && id.endsWith(num) && /^[A-Z]{3}$/.test(id.slice(0, -num.length)) && !/unknown/i.test(x?.operator || "");
  });
  return fit ? fit.ident.slice(0, -num.length) : null;
}

/** A flight from FlightAware's public pages: its own, and its inbound plane's before it leaves. */
async function fromFaPage(ctx, raw, date, fresh, env = {}) {
  const found = await faIdent(env, raw);
  if (!found) return null;
  const { ident, learned } = found;
  const data = await faPage(ctx, ident, fresh);
  // Its last copy stands in for half an hour, no longer: by then a cancellation could be missed
  if (data?.status?.servedStale && Date.now() - Date.parse(data.status.checkedAt || 0) > 30 * 60000) throw new ApiError(502, "upstream_unavailable", "The page's last copy is too old.");
  // The page must be this airline's flight, not another one using the same number
  const main = Object.values(data?.flights || {})[0];
  const pageIata = main?.codeShare?.airline?.iata || main?.airline?.iata;
  if (pageIata && pageIata.toUpperCase() !== raw.slice(0, 2)) return null;
  if (learned && pageIata && env.QUOTA?.put) ctx.waitUntil(env.QUOTA.put(`airline-code/${raw.slice(0, 2)}`, learned, { expirationTtl: 180 * 86400 }).catch(() => {}));
  const flight = faPageFlight(data, raw, date);
  if (!flight) {
    // The page lists this flight's days from about ten back to a day or two ahead. A date inside
    // that span with nothing on it means the flight doesn't operate then: say so, without paying
    // another source to confirm it.
    const days = [main, ...(main?.activityLog?.flights || [])].map(faDay).filter(Boolean).sort();
    const inSpan = days.length >= 3 && date > days[0] && date < days.at(-1);
    const stopped = days.length && days.at(-1) < addDays(istToday(), -2); // not flown for days: not operating now
    if (inSpan || (stopped && date >= days.at(-1))) throw new ApiError(404, "not_found", `No flight ${raw.slice(0, 2)} ${raw.slice(2)} on ${date}. It doesn't seem to operate that day.`);
    return null;
  }
  if (flight.inboundRef && flight.status.phase === "pre") {
    const ibIdent = flight.inboundRef.split("-")[0];
    const ibData = await faPage(ctx, ibIdent, false).catch(() => null);
    flight.inbound = ibData ? faPageInbound(ibData, flight.inboundRef, flight.departure.code, flight.departure.revised || flight.departure.sched) : null;
  }
  delete flight.inboundRef;
  flight.status.checkedAt = data.status?.checkedAt || new Date().toISOString();
  if (data.status?.servedStale) flight.status.servedStale = true;
  return flight;
}

/** Store a flight the way cached() does: a copy fresh for its phase, and a 36-hour fallback. */
/* Cloudflare's cache is kept by each data center on its own, and one phone can reach three of them in
   a day. So whatever a paid lookup brought in is also kept in KV, which they all read: without it each
   one paid again for a flight another already had. */
const SHARED_S = 36 * 3600;
async function sharedPut(name, data, at = Date.now()) {
  if (logEnv.QUOTA?.put) await logEnv.QUOTA.put(`copy/${name}`, JSON.stringify({ at, data }), { expirationTtl: SHARED_S });
}
/** The shared copy and its age, or null. */
async function sharedGet(name) {
  const text = logEnv.QUOTA?.get ? await logEnv.QUOTA.get(`copy/${name}`).catch(() => null) : null;
  if (!text) return null;
  const { at, data } = JSON.parse(text);
  return { data, age: Date.now() - at };
}
/** Keep a copy in this data center's cache, as old as it really is. */
const plant = (name, { data, age }, seconds) =>
  caches.default.put(cacheKey(name), new Response(JSON.stringify(data), { headers: { "Cache-Control": `max-age=${Math.round(seconds)}`, "X-Fetched-At": String(Date.now() - age) } }));

/** Another data center's copy of a flight, when it's newer than ours. Returns it only while it's fresh enough to show as is. */
async function flightFromElsewhere(key) {
  const other = await sharedGet(key).catch(() => null);
  if (!other) return null;
  const mine = await cacheGet(`${key}/stale`);
  if (mine && mine.age <= other.age + 1000) return null;
  await plant(`${key}/stale`, other, SHARED_S).catch(() => {});
  const left = flightTtl(other.data) - other.age / 1000;
  if (left < 1) return null;
  await plant(key, other, left).catch(() => {});
  return other.data;
}

function putFlight(ctx, key, data) {
  const fetchedAt = Date.parse(data.status?.checkedAt || "") || Date.now();
  data.status.checkedAt ||= new Date(fetchedAt).toISOString();
  // (FlightAware's page is free and read every minute: not worth a KV write each time)
  if (data.status.source !== "flightaware-page") ctx.waitUntil(sharedPut(key, data, fetchedAt).catch(() => {}));
  const put = (k, seconds) =>
    caches.default.put(cacheKey(k), new Response(JSON.stringify(data), { headers: { "Cache-Control": `max-age=${seconds}`, "X-Fetched-At": String(fetchedAt) } }));
  const left = Math.max(60, flightTtl(data) - Math.round((Date.now() - fetchedAt) / 1000));
  ctx.waitUntil(Promise.all([put(key, left), put(`${key}/stale`, 36 * 3600)]).catch(() => {}));
}

/** A cache entry with its age, or null when there's none (or it has expired). */
async function cacheGet(name) {
  const hit = await caches.default.match(cacheKey(name));
  if (!hit) return null;
  return { data: await hit.json(), age: Date.now() - Number(hit.headers.get("X-Fetched-At") || Date.now()) };
}

/* ---------- departure boards double as a free source for every flight on them ---------- */

const boardNumber = (f) => String(f.number || "").replace(/\s+/g, "").toUpperCase();

const indexLine = inLine();
/** Note which board holds each flight, so tracking any of them can use it. One update at a time. */
function indexBoard(from, date, slot, departures) {
  return indexLine(() => indexOne(from, date, slot, departures));
}

async function indexOne(from, date, slot, departures) {
  const key = `seeds/${date}`;
  const prev = (await cacheGet(key))?.data || {};
  for (const f of departures) if (f.codeshareStatus !== "IsCodeshared" && !f.isCargo) prev[boardNumber(f)] = `${from}/${slot}`;
  await caches.default.put(cacheKey(key), new Response(JSON.stringify(prev), { headers: { "Cache-Control": "max-age=172800", "X-Fetched-At": String(Date.now()) } }));
}

/** A flight built from a departure board someone's search already paid for, if it's fresh enough. */
async function fromBoards(env, ctx, no, date) {
  const where = (await cacheGet(`seeds/${date}`))?.data?.[no];
  if (!where) return null;
  const [from, slot] = where.split("/");
  const board = await cacheGet(`fids/${from}/${date}/${slot}`);
  const item = board?.data?.departures?.find((f) => boardNumber(f) === no);
  if (!item) return null;
  const origin = await airportInfo(env, from);
  if (!origin) return null;
  const flight = normaliseFlight(no, date, [{ ...item, departure: { ...item.departure, airport: origin } }]);
  if (board.age / 1000 > flightTtl(flight)) return null; // too old for this phase: look it up properly
  // A departure board only knows a flight left: it never says it landed. Past its landing time,
  // "Departed" would keep it in the air for ever (AI 2963 on 12 Dec: "in the air" 1h 18m after it
  // was due), so look it up properly instead.
  const due = Date.parse(flight.arrival?.revised || flight.arrival?.sched || "");
  if (flight.status.phase === "air" && Number.isFinite(due) && Date.now() > due - 10 * 60000) return null;
  flight.status.checkedAt = new Date(Date.now() - board.age).toISOString();
  flight.status.via = "board";
  return flight;
}

/* ---------- airports: learned once, kept in KV ---------- */

const airportMemo = new Map();

/** Name, city, time zone and location for an airport code, from memory, KV, or one 1-unit lookup. */
async function airportInfo(env, code) {
  if (airportMemo.has(code)) return airportMemo.get(code);
  const kv = env.QUOTA;
  const saved = kv?.get ? await kv.get(`airport/${code}`) : null;
  if (saved) {
    const a = JSON.parse(saved);
    airportMemo.set(code, a);
    return a;
  }
  const host = env.ADB_HOST || "aerodatabox.p.rapidapi.com";
  if (!env.ADB_KEY || !kv?.get || !ADB_HOSTS.has(host)) return null; // no key (free=1, previews): no paid call
  await spend(env, null, "airport");
  const res = await getWithRetry(`https://${host}/airports/iata/${code}`, {
    headers: { "X-RapidAPI-Key": env.ADB_KEY, "X-RapidAPI-Host": host, Accept: "application/json" },
  }, { retries: 0 }).catch(() => null); // (counted once, so sent once)
  if (!res || !res.ok) return null;
  const a = await res.json().catch(() => null);
  if (!a?.timeZone) return null;
  const info = { iata: a.iata || code, icao: a.icao, name: a.fullName || a.shortName, shortName: a.shortName, municipalityName: a.municipalityName, timeZone: a.timeZone, location: a.location };
  airportMemo.set(code, info);
  await kv.put(`airport/${code}`, JSON.stringify(info));
  return info;
}

/** Keep airport details that a paid lookup brought anyway, so boards from there never need one. */
async function rememberAirports(env, list) {
  const kv = env.QUOTA;
  if (!kv?.get) return;
  let fresh = 0;
  for (const a of list) {
    if (fresh >= 10) break; // a hub's board names 180: a few at a time, a day's writes are few
    if (!a?.iata || !a.timeZone || airportMemo.has(a.iata)) continue;
    const info = { iata: a.iata, icao: a.icao, name: a.name, shortName: a.shortName, municipalityName: a.municipalityName, timeZone: a.timeZone, location: a.location };
    airportMemo.set(a.iata, info);
    if (!(await kv.get(`airport/${a.iata}`))) fresh++, await kv.put(`airport/${a.iata}`, JSON.stringify(info));
  }
}

/**
 * How long a flight's details stay fresh before a paid refresh, by what people care about then.
 * Before take-off: more often as it nears (gates, boarding, delays). In the air: free live
 * positions only. After landing: one check for the landing time and belt, then nothing more.
 */
function flightTtl(f) {
  const now = Date.now();
  const dep = Date.parse(f.departure.revised || f.departure.sched || 0);
  // Read free from FlightAware's page: before take-off, the same agreed pattern as a paid copy
  // (below; free isn't a reason to read it every minute for a flight two days away, as it was).
  // In the air, the page's own minute; ten minutes after landing.
  if (f.status?.source === "flightaware-page" && f.status.phase !== "pre") return f.status.phase === "landed" ? 600 : FA_PAGE_TTL_S;
  switch (f.status.phase) {
    case "landed":
      return 24 * 3600;
    case "cancelled":
    case "diverted":
      return 6 * 3600;
    case "air":
      return 15 * 60; // the schedule copy; positions keep it current for free (see flightRoute)
    default: {
      // The agreed pattern: over 12 h away every 12 h, 6 to 12 h every 3 h, 2 to 6 h hourly, then
      // every 30 min, and every 10 min in the last half hour. A copy never outlives its stage.
      const until = dep - now;
      const step = (s, next) => Math.max(60, Math.min(s, Math.round((until - next) / 1000)));
      if (until > 12 * 3600000) return step(12 * 3600, 12 * 3600000);
      if (until > 6 * 3600000) return step(3 * 3600, 6 * 3600000);
      if (until > 2 * 3600000) return step(3600, 2 * 3600000);
      if (until > 30 * 60000) return step(30 * 60, 30 * 60000);
      return 10 * 60;
    }
  }
}

function airportOf(m) {
  const a = m?.airport || {};
  const t = (x) => x?.utc ? new Date(x.utc.replace(" ", "T").replace("Z", "") + "Z").toISOString() : null;
  return {
    code: a.iata || a.icao || "",
    icao: a.icao || null,
    name: a.shortName || a.name || "",
    city: a.municipalityName || a.name || "",
    tz: a.timeZone || null,
    lat: a.location?.lat ?? null,
    lon: a.location?.lon ?? null,
    sched: t(m?.scheduledTime),
    // A revised time comes from the airline or airport; a predicted one is AeroDataBox's own model.
    revised: t(m?.revisedTime),
    predicted: m?.revisedTime ? null : t(m?.predictedTime),
    runway: t(m?.runwayTime),
    terminal: m?.terminal || null,
    gate: m?.gate || null,
    checkIn: m?.checkInDesk || null,
    belt: m?.baggageBelt || null,
  };
}

function normaliseFlight(no, date, list) {
  const f = list[0];
  const dep = airportOf(f.departure);
  const arr = airportOf(f.arrival);
  const raw = f.status || "Unknown";
  const now = Date.now();
  const depActual = dep.runway || (/(Departed|EnRoute|Approaching|Arrived)/.test(raw) ? dep.revised : null);
  const arrActual = arr.runway || (raw === "Arrived" ? arr.revised : null);

  let phase = "pre";
  if (/^Cancel+ed$/i.test(raw)) phase = "cancelled"; // ("CanceledUncertain": it may be, so it isn't said)
  else if (raw === "Diverted") phase = "diverted";
  else if (arrActual || raw === "Arrived") phase = "landed";
  else if (depActual || /Departed|EnRoute|Approaching/.test(raw)) phase = "air";

  const mins = (a, b) => (a && b ? Math.round((Date.parse(b) - Date.parse(a)) / 60000) : null);
  const airline = f.airline || {};
  const iata = no.slice(0, 2);
  const icao = airline.icao || AIRLINE_ICAO[iata];
  const callsign = (f.callSign || (icao ? icao + no.slice(2) : no)).replace(/\s+/g, "");

  let position = null;
  if (f.location?.lat != null) {
    position = {
      lat: f.location.lat,
      lon: f.location.lon,
      altFt: f.location.pressureAltitude?.feet ?? null,
      speedKmh: f.location.groundSpeed?.kt != null ? Math.round(f.location.groundSpeed.kt * 1.852) : null,
      trackDeg: f.location.trueTrack?.deg ?? null,
      at: f.location.reportedAtUtc ? new Date(f.location.reportedAtUtc.replace(" ", "T").replace("Z", "") + "Z").toISOString() : null,
      source: "reported",
    };
  }

  return {
    kind: "flight",
    number: `${iata} ${no.slice(2)}`,
    date,
    airline: { name: airlineName(iata, airline.name), iata },
    callsign,
    status: {
      phase,
      raw,
      delayDep: mins(dep.sched, dep.revised || depActual),
      delayArr: mins(arr.sched, arr.revised || arrActual),
      source: "aerodatabox",
      // Whether anyone has reported on this flight at all. "Unknown" with no revised time, or an
      // update older than a day, means the times shown are the schedule, not a report.
      reported: !(raw === "Unknown" && !dep.revised && !arr.revised && !depActual) && !(f.lastUpdatedUtc && now - Date.parse(f.lastUpdatedUtc.replace(" ", "T").replace("Z", "") + "Z") > 86400000 && !dep.revised && !arr.revised),
      lastUpdated: f.lastUpdatedUtc ? new Date(f.lastUpdatedUtc.replace(" ", "T").replace("Z", "") + "Z").toISOString() : new Date(now).toISOString(),
    },
    departure: { ...dep, actual: depActual },
    arrival: { ...arr, actual: arrActual },
    distanceKm: f.greatCircleDistance?.km ? Math.round(f.greatCircleDistance.km) : null,
    aircraft: f.aircraft ? { model: f.aircraft.model || null, reg: f.aircraft.reg || null, hex: (f.aircraft.modeS || "").toLowerCase() || null } : null,
    position,
    legs: list.length,
  };
}

/* ------------------------------------------------------------------ */
/* Flights between two airports                                        */
/* ------------------------------------------------------------------ */

const SLOTS = { am: ["00:00", "11:59"], pm: ["12:00", "23:59"] };

/**
 * Every flight from one airport to another on a local date. Built from the origin's
 * departure board in two 12-hour slots, each cached and shared by every search from that
 * airport that day, whatever the destination. Codeshares are left out: one row per real flight.
 */
async function flightsBetweenRoute(url, env, ctx, request) {
  if (!env.ADB_KEY) throw new ApiError(503, "flights_not_configured", "Flight tracking is not switched on yet.");
  const code = (k) => (url.searchParams.get(k) || "").trim().toUpperCase();
  const from = code("from");
  const to = code("to");
  if (!/^[A-Z]{3}$/.test(from) || !/^[A-Z]{3}$/.test(to)) throw new ApiError(400, "invalid_airport", "Airport codes have 3 letters, like DEL or BLR.");
  if (from === to) throw new ApiError(400, "same_airport", "From and To are the same airport.");
  const today = istToday();
  const date = validDate(url.searchParams.get("date") || today, addDays(today, -1), addDays(today, 7));
  const afterRaw = url.searchParams.get("after") || "";
  const afterMin = /^\d{2}:\d{2}$/.test(afterRaw) ? hhmmToMin(afterRaw) : null;
  const after = afterMin != null && afterMin < 1440 ? afterRaw : null;
  // An afternoon or evening search only needs the second half of the day.
  const slots = after && afterMin >= 720 ? ["pm"] : ["am", "pm"];

  const got = await Promise.allSettled(slots.map((slot) => departureSlot(env, ctx, request, from, date, slot, { item: `search/${from}/${to}/${date}` }).then((board) => {
    if (board.unknown) throw new ApiError(404, "airport_not_found", `No departure board for ${from}.`);
    return board;
  })));
  const ok = got.filter((g) => g.status === "fulfilled").map((g) => g.value);
  if (!ok.length) throw got[0].reason;

  const flights = flightsTo(ok.flatMap((s) => s.departures), to);
  const checked = ok.map((s) => Date.parse(s.status?.checkedAt || "")).filter(Number.isFinite);
  return {
    kind: "flights",
    from: { code: from },
    to: flights[0]?.arr.code === to ? { code: to, name: flights[0].arr.name, tz: flights[0].arr.tz } : { code: to },
    date,
    after,
    flights,
    partial: ok.length < slots.length,
    // Why part of the day is missing, in words the page can show.
    partialNote: ok.length < slots.length ? partialNote(got.find((g) => g.status === "rejected").reason) : null,
    asOf: checked.length ? new Date(Math.min(...checked)).toISOString() : new Date().toISOString(),
    status: { servedStale: ok.some((s) => s.status?.servedStale) || undefined },
  };
}

function partialNote(err) {
  return err instanceof ApiError ? err.message : "Part of the day couldn't be loaded. Try again shortly.";
}

const boardQueue = new Map();

/** One half-day of an airport's departure board: a paid lookup, so cached and counted. */
function departureSlot(env, ctx, request, from, date, slot, { kind = "search", item = null, maxAgeMs = null } = {}) {
  const today = istToday();
  const ttl = date === today ? 900 : date < today ? 3600 : 21600;
  const name = `fids/${from}/${date}/${slot}`;
  const load = (cacheCtx) => cached(cacheCtx, name, ttl, () => unlessDown(ctx, name, async () => {
    const host = env.ADB_HOST || "aerodatabox.p.rapidapi.com";
    if (!ADB_HOSTS.has(host)) throw new ApiError(503, "flights_not_configured", "Flight tracking is not switched on yet.");
    await spend(env, request, kind, item);
    const [a, b] = SLOTS[slot];
    const q = "withLeg=true&direction=Departure&withCancelled=true&withCodeshared=false&withCargo=false&withPrivate=false&withLocation=false";
    let res;
    try {
      res = await getWithRetry(`https://${host}/flights/airports/iata/${from}/${date}T${a}/${date}T${b}?${q}`, {
        headers: { "X-RapidAPI-Key": env.ADB_KEY, "X-RapidAPI-Host": host, Accept: "application/json" },
      }, { timeout: 12000, retries: 0 }); // paid and counted once, so sent once
    } catch (err) {
      log("warn", "departures failed", from, date, slot, String(err && err.message));
      throw new ApiError(502, "upstream_unavailable", "Flight schedules are slow right now. Try again shortly.");
    }
    if (res.status === 204) return { departures: [], status: {} };
    if (res.status === 400 || res.status === 404) return { departures: [], status: {}, unknown: true }; // kept like any board: asking again won't change it
    if (res.status === 429 || res.status === 403)
      throw new ApiError(503, "quota_exhausted", "This month's free flight lookups are used up. Trains still work.");
    if (!res.ok) throw new ApiError(502, "upstream_unavailable", "Flight schedules are slow right now. Try again shortly.");
    const body = await res.json().catch(() => null);
    // An answer without a list of departures is a source that's down, never "no flights"
    if (!Array.isArray(body?.departures)) throw new ApiError(502, "upstream_unavailable", "Flight schedules are slow right now. Try again shortly.");
    const departures = body.departures;
    // Every flight on this board can now be tracked without another paid call.
    ctx.waitUntil(indexBoard(from, date, slot, departures).catch(() => {}));
    ctx.waitUntil(rememberAirports(env, departures.map((f) => f.arrival?.airport)).catch(() => {}));
    return { departures, status: {} };
  }), maxAgeMs != null ? { fresh: true, floorMs: maxAgeMs } : {});
  return cacheGet(name).then(async (held) => {
    if (held && (maxAgeMs == null || held.age < maxAgeMs)) return held.data;
    // Paid for by a search that went through another data center
    const other = await sharedGet(name).catch(() => null);
    if (other && other.age < Math.min(ttl * 1000, maxAgeMs ?? Infinity)) {
      await Promise.all([plant(name, other, Math.max(1, ttl - other.age / 1000)), plant(`${name}/stale`, other, TTL.stale), indexBoard(from, date, slot, other.data.departures || [])]).catch(() => {});
      return other.data;
    }
    // One lookup per board at a time: whoever waited finds the copy the first one paid for.
    const turn = (boardQueue.get(name) || Promise.resolve()).then(async () => {
      const writes = [];
      const data = await load({ waitUntil: (p) => (writes.push(p), ctx.waitUntil(p)) });
      await Promise.all(writes).catch(() => {}); // in the cache before the next one looks
      if (writes.length && !data.status?.servedStale) await sharedPut(name, data).catch(() => {});
      return data;
    });
    const tail = turn.catch(() => {}).then(() => boardQueue.get(name) === tail && boardQueue.delete(name));
    boardQueue.set(name, tail);
    ctx.waitUntil(tail); // the turn must finish even if the first visitor leaves
    return turn;
  });
}

/* ---------- the flight-data budget ---------- */

/** Save to KV. It takes one write a second for each key: a second one straight after waits its turn. */
async function putSoon(kv, key, value, opts) {
  try {
    await kv.put(key, value, opts);
  } catch (err) {
    if (!/429/.test(String(err?.message))) throw err;
    await new Promise((r) => setTimeout(r, 1100));
    await kv.put(key, value, opts);
  }
}

const LOOKUP_CAP_DEFAULT = 180; // paid calls a month: 360 of the free plan's 400 units, 40 kept spare
const VISITOR_DAILY_DEFAULT = 3;
const PER_FLIGHT_DAILY_DEFAULT = 8;
const VISITOR_CALLS_DAILY = 30; // every paid call one visitor sets off in a day (one flight followed to landing takes about 13)
const PAST_VISITOR_DAILY = 10; // old trips one visitor can fill in a day
const SEARCH_KEEP = 2; // the last calls of each day's share are kept for tracking

const intEnv = (v, d) => {
  const n = Number.parseInt(v ?? "", 10);
  return Number.isFinite(n) && n >= 0 ? n : d;
};

/** How many paid calls this month may have used by now: the month's cap, released day by day. */
function allowanceToday(cap) {
  const [y, m, d] = istToday().split("-").map(Number);
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return Math.min(cap, Math.ceil((cap * d) / days));
}

async function visitorKey(request, env) {
  const ip = visitorAddress(request);
  if (!ip) return null;
  // A one-way hash of the address and day, mixed with a secret only the server has: without that,
  // someone holding the list could try every address there is until one fits.
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${ip}|${istToday()}|${env.ADB_KEY || env.FA_KEY || "journey"}`));
  return `visitor/${istToday()}/${[...new Uint8Array(bytes)].slice(0, 8).map((b) => b.toString(16).padStart(2, "0")).join("")}`;
}

const spendLine = inLine();
/**
 * Count one paid call, or refuse with a clear reason. kind: "track", "search" or "airport".
 * One at a time within this Worker, so two calls made together both get counted.
 */
function spend(env, request, kind, item = null, opts = {}) {
  return spendLine(() => spendOne(env, request, kind, item, opts));
}

async function spendOne(env, request, kind, item, { noCopy = false } = {}) {
  const kv = env.QUOTA;
  if (!kv || typeof kv.get !== "function") {
    if (kind === "search") throw new ApiError(503, "search_not_configured", "Flight search isn't switched on yet. Track by flight number for now.");
    return; // tracking works without the budget store, just unguarded
  }
  const cap = intEnv(env.FLIGHT_LOOKUP_CAP, LOOKUP_CAP_DEFAULT);
  const key = `adb/${istToday().slice(0, 7)}`;
  const used = Number(await kv.get(key)) || 0;
  const left = allowanceToday(cap) - used;
  if (left <= 0)
    throw kind === "search"
      ? new ApiError(503, "search_paused", "Flight search is resting until tomorrow to save lookups for live tracking. Tracking by flight number still works.")
      : new ApiError(503, "flights_resting", "Today's new flight lookups are used up. Flights someone already checked still show, and new ones are back tomorrow. Trains work as usual.");
  if (kind === "search" && left <= SEARCH_KEEP)
    throw new ApiError(503, "search_paused", "Flight search is resting until tomorrow so live tracking keeps working. Tracking by flight number still works.");
  // Old trips are filled in from a share of their own, and never from the day's last lookups
  const pk = kind === "past" ? `past-calls/${istToday().slice(0, 7)}` : null;
  const past = pk ? Number(await kv.get(pk)) || 0 : 0;
  if (pk && (left <= SEARCH_KEEP || past >= intEnv(env.FLIGHT_PAST_CAP, PAST_CAP_DEFAULT)))
    throw new ApiError(503, "past_resting", "Past flights are resting so live tracking keeps working. This one is looked up again later.");
  // One flight can't eat the day: at most a few paid refreshes each.
  const fk = kind === "track" && item ? `calls/${istToday()}/${item}` : null;
  let n = 0;
  if (fk) {
    n = Number(await kv.get(fk)) || 0;
    // With no copy of it anywhere to fall back on, one more lookup beats an error.
    if (n >= intEnv(env.FLIGHT_PER_FLIGHT_DAILY, PER_FLIGHT_DAILY_DEFAULT) + (noCopy ? 2 : 0))
      throw new ApiError(503, "flight_rest", "This flight has had its updates for today, so we're showing the latest we have.");
  }
  // Each visitor can bring in a few *new* flights or searches a day; refreshing ones they follow is free of that.
  // Nobody uses more than half of what's left today: there's always something for the next person.
  const share = Math.max(1, Math.ceil(left / 2));
  const writes = [];
  if (kind !== "airport") {
    const who = await visitorKey(request, env);
    const vk = who && pk ? `${who}/past` : who;
    if (vk) {
      let seen = [];
      try {
        seen = JSON.parse((await kv.get(vk)) || "[]");
      } catch {
        seen = [];
      }
      const id = item || `${kind}/${Date.now()}`;
      const tooMany = new ApiError(429, "visitor_limit", "You've looked up a few new flights today. Flights others have checked still work, and you can look up more tomorrow.");
      if (!pk && seen.length >= intEnv(env.FLIGHT_VISITOR_CALLS, VISITOR_CALLS_DAILY)) throw tooMany;
      if (!seen.includes(id) && new Set(seen).size >= (pk ? PAST_VISITOR_DAILY : Math.min(share + 1, intEnv(env.FLIGHT_VISITOR_DAILY, VISITOR_DAILY_DEFAULT)))) throw tooMany;
      writes.push([vk, JSON.stringify([...seen, id]), 2]); // (a flight asked for twice is there twice)
    }
  }
  // Counted only now: a refused visitor mustn't use up the flight's refreshes.
  if (fk) writes.push([fk, String(n + 1), 2]);
  if (pk) writes.push([pk, String(past + 1), 45]);
  // KV isn't atomic across Workers, so a busy minute can overshoot by a call or two. Fine for a monthly budget.
  writes.push([key, String(used + 1), 45]);
  try {
    for (const [k, v, days] of writes) await putSoon(kv, k, v, { expirationTtl: days * 86400 });
  } catch (err) {
    // What can't be counted isn't spent
    log("error", "budget store", String(err?.message || err).slice(0, 80));
    throw new ApiError(503, kind === "search" ? "search_paused" : "flights_resting", "New flight lookups are resting for now. Flights someone already checked still show, and trains work as usual.");
  }
}

const hmOf = (x) => (/^\d{4}-\d{2}-\d{2}[ T](\d{2}:\d{2})/.exec(x?.local || "") || [])[1] || null;
const dateOf = (x) => (/^(\d{4}-\d{2}-\d{2})/.exec(x?.local || "") || [])[1] || null;
const date0 = (iso) => (iso ? iso.slice(0, 10) : null);

/** Departures that land at `to`, one row per flight, earliest first. */
function flightsTo(departures, to) {
  const t = (x) => (x?.utc ? new Date(x.utc.replace(" ", "T").replace("Z", "") + "Z").toISOString() : null);
  const seen = new Set();
  const out = [];
  for (const f of departures) {
    // withLeg=true gives departure + arrival; without it, `movement` describes the other airport.
    const dep = f.departure || f.movement || {};
    const arr = f.arrival || (f.departure ? {} : f.movement) || {};
    const ap = (f.arrival && f.arrival.airport) || (f.movement && f.movement.airport) || {};
    if ((ap.iata || "").toUpperCase() !== to) continue;
    if (f.codeshareStatus === "IsCodeshared" || f.isCargo) continue;
    const number = String(f.number || "").replace(/\s+/g, " ").trim().toUpperCase();
    const no = number.replace(/\s+/g, "");
    if (!FLIGHT_NO.test(no) || seen.has(no)) continue;
    const depSched = t(dep.scheduledTime);
    if (!depSched) continue;
    seen.add(no);
    const raw = f.status || "Unknown";
    const depRev = t(dep.revisedTime); // (predictedTime is the source's own guess, never a report)
    const depActual = t(dep.runwayTime);
    const arrSched = f.arrival ? t(arr.scheduledTime) : null;
    const arrRev = f.arrival ? t(arr.revisedTime) : null;
    let phase = "pre";
    if (/^Cancel+ed$/i.test(raw)) phase = "cancelled"; // ("CanceledUncertain": it may be, so it isn't said)
    else if (raw === "Diverted") phase = "diverted";
    else if (raw === "Arrived") phase = "landed";
    else if (depActual || /Departed|EnRoute|Approaching/.test(raw)) phase = "air";
    const mins = (a, b) => (a && b ? Math.round((Date.parse(b) - Date.parse(a)) / 60000) : null);
    const localDate = dateOf(dep.scheduledTime);
    out.push({
      number: /^[A-Z0-9]{2} /.test(number) ? number : `${no.slice(0, 2)} ${no.slice(2)}`,
      no,
      date: localDate,
      airline: { name: airlineName(no.slice(0, 2), f.airline?.name), iata: f.airline?.iata || no.slice(0, 2) },
      status: { raw, phase, delayMin: mins(depSched, depRev) },
      // Local clock times at each airport ("06:00") and local dates, so the page needs no time zones.
      dep: {
        sched: depSched,
        revised: depRev,
        actual: depActual,
        local: hmOf(dep.scheduledTime),
        revisedLocal: hmOf(dep.revisedTime),
        localDate: localDate || date0(depSched),
        terminal: dep.terminal || null,
        gate: dep.gate || null,
      },
      arr: {
        code: to,
        name: ap.shortName || ap.name || to,
        tz: ap.timeZone || null,
        sched: arrSched,
        revised: arrRev,
        local: hmOf(arr.scheduledTime),
        revisedLocal: hmOf(arr.revisedTime || arr.predictedTime),
        localDate: f.arrival ? dateOf(arr.scheduledTime) : null,
        terminal: arr.terminal || null,
      },
      durationMin: mins(depSched, arrSched),
      aircraft: f.aircraft?.model || null,
    });
  }
  out.sort((a, b) => (a.dep.sched < b.dep.sched ? -1 : a.dep.sched > b.dep.sched ? 1 : 0));
  return out;
}

const ADSB = [
  { name: "adsb.lol", base: "https://api.adsb.lol/v2", hex: "hex", reg: "reg", cs: "callsign" },
  { name: "adsb.fi", base: "https://opendata.adsb.fi/api/v2", hex: "hex", reg: "registration", cs: "callsign" },
];

/**
 * Ask several community receiver networks at once, by transponder code first
 * (most reliable), then registration, then callsign. First good answer wins.
 */
export async function livePosition(ctx, flight) {
  const hex = flight.aircraft?.hex;
  const reg = flight.aircraft?.reg?.replace(/[^A-Z0-9-]/gi, "");
  const cs = /^[A-Z0-9]{3,8}$/.test(flight.callsign || "") ? flight.callsign : null;
  const id = hex || reg || cs;
  if (!id) return null;

  const cache = caches.default;
  const key = cacheKey(`pos/${id}`);
  const hit = await cache.match(key);
  if (hit) return (await hit.json()).pos;

  const attempts = [];
  for (const p of ADSB) {
    if (await idGet(`refused/${p.name}`)) continue; // it doesn't serve this address: left alone for a day
    if (hex) attempts.push(lookup(p, p.hex, hex));
    else if (reg) attempts.push(lookup(p, p.reg, reg));
    if (cs) attempts.push(lookup(p, p.cs, cs));
  }
  const pos = await Promise.any(attempts).catch((e) => {
    // Why nobody had it, kept for the logs: "adsb.lol no fix; adsb.fi 403"
    log("info", "no live fix", id, (e?.errors || []).map((x) => String(x?.message || x)).join("; ").slice(0, 160));
    return null;
  });
  ctx.waitUntil(cache.put(key, new Response(JSON.stringify({ pos }), { headers: { "Cache-Control": "max-age=20" } })));
  return pos;
}

const idGet = async (name) => (await (await caches.default.match(cacheKey(name)))?.json().catch(() => null)) || null;
const idPut = (name, data, seconds) => caches.default.put(cacheKey(name), new Response(JSON.stringify(data), { headers: { "Cache-Control": `max-age=${seconds}` } }));

/**
 * Some airlines broadcast coded callsigns (Air India's AI 2621 flies as AIC7BN, not AIC2621), so
 * a callsign search never finds them. Find the plane at FlightAware's reported spot instead, and
 * accept it only when every check agrees: the same airline; the route database (adsbdb) says that
 * callsign flies this very route; it is where FlightAware's fix says (allowing for the fix's age)
 * and heading the same way; and it is the only plane that passes. Anything less: no plane, no guess.
 */
export async function findByPosition(ctx, flight) {
  const p = flight.position;
  const icao = String(flight.callsign || "").slice(0, 3);
  const from = flight.departure?.code;
  const to = flight.arrival?.code;
  if (!p || !Number.isFinite(p.lat) || !Number.isFinite(p.lon) || !/^[A-Z]{3}$/.test(icao) || !from || !to) return null;
  const tried = `byspot/${flight.callsign}/${flight.date}`;
  if (await idGet(tried)) return null; // looked a moment ago and found nothing certain
  const reachKm = Math.min(150, ((p.speedKmh || 900) * (p.ageSec ?? 60)) / 3600 + 25);
  const res = await fetch(`https://api.adsb.lol/v2/point/${p.lat.toFixed(4)}/${p.lon.toFixed(4)}/${Math.ceil(reachKm / 1.852)}`, {
    headers: adsbHeaders("adsb.lol"),
    signal: AbortSignal.timeout(3500),
  });
  const list = res.ok ? (await res.json())?.ac || [] : [];
  const angle = (a, b) => Math.abs(((a - b + 540) % 360) - 180);
  const near = list.filter((a) => {
    const cs = String(a.flight || "").trim().toUpperCase();
    if (!cs.startsWith(icao) || a.lat == null || a.lon == null || (a.seen_pos ?? a.seen ?? 0) > 120) return false;
    if (haversineKm(p.lat, p.lon, a.lat, a.lon) > reachKm) return false;
    if (Number.isFinite(p.trackDeg) && Number.isFinite(a.track) && angle(p.trackDeg, a.track) > 30) return false;
    if (Number.isFinite(p.altFt) && typeof a.alt_baro === "number" && Math.abs(p.altFt - a.alt_baro) > 8000) return false;
    return true;
  });
  const routeOf = async (cs) => {
    const hit = await idGet(`csroute/${cs}`);
    if (hit) return hit;
    const r = await fetch(`https://api.adsbdb.com/v0/callsign/${encodeURIComponent(cs)}`, { headers: { "User-Agent": "journey-tracker/1.0" }, signal: AbortSignal.timeout(3500) }).catch(() => null);
    const fr = r?.ok ? (await r.json().catch(() => null))?.response?.flightroute : null;
    const out = { from: fr?.origin?.iata_code || null, to: fr?.destination?.iata_code || null };
    if (r?.ok || r?.status === 404) ctx.waitUntil(idPut(`csroute/${cs}`, out, 6 * 3600)); // a failure isn't "no route"
    return out;
  };
  const sure = [];
  for (const a of near.slice(0, 5)) {
    const r = await routeOf(String(a.flight).trim().toUpperCase());
    if (r.from === from && r.to === to) sure.push(a);
  }
  if (sure.length !== 1) {
    ctx.waitUntil(idPut(tried, { none: true }, 120));
    return null;
  }
  const ac = sure[0];
  const age = Math.round(ac.seen_pos ?? ac.seen ?? 0);
  return {
    lat: ac.lat,
    lon: ac.lon,
    altFt: typeof ac.alt_baro === "number" ? ac.alt_baro : typeof ac.alt_geom === "number" ? ac.alt_geom : null,
    speedKmh: ac.gs != null ? Math.round(ac.gs * 1.852) : null,
    trackDeg: ac.track ?? ac.true_heading ?? null,
    at: new Date(Date.now() - age * 1000).toISOString(),
    ageSec: age,
    source: "live",
    via: "adsb.lol",
    hex: typeof ac.hex === "string" && /^[0-9a-f]{6}$/i.test(ac.hex) ? ac.hex.toLowerCase() : null, // "~" ids are not a plane's own address
    reg: typeof ac.r === "string" && ac.r.trim() ? ac.r.trim().toUpperCase() : null,
    callsign: typeof ac.flight === "string" && ac.flight.trim() ? ac.flight.trim().toUpperCase() : null,
    typeCode: typeof ac.t === "string" && ac.t.trim() ? ac.t.trim().toUpperCase() : null,
  };
}

/** adsb.lol's own key goes to adsb.lol only. (logEnv is the environment of this Worker.) */
const adsbHeaders = (to) => ({ "User-Agent": "journey-tracker/1.0", Accept: "application/json", ...(to === "adsb.lol" && logEnv.ADSB_LOL_KEY ? { "x-api-key": logEnv.ADSB_LOL_KEY } : {}) });

async function lookup(provider, path, value) {
  const res = await fetch(`${provider.base}/${path}/${encodeURIComponent(value)}`, {
    headers: adsbHeaders(provider.name),
    signal: AbortSignal.timeout(3500),
  });
  if (res.status === 403) await idPut(`refused/${provider.name}`, { at: new Date().toISOString() }, 86400).catch(() => {});
  if (!res.ok) throw new Error(`${provider.name} ${res.status}`);
  const data = await res.json();
  const list = data.ac || data.aircraft || [];
  const ac = list
    .filter((a) => a.lat != null && a.lon != null && (a.seen_pos ?? a.seen ?? 0) <= 600)
    .sort((x, y) => (x.seen_pos ?? 0) - (y.seen_pos ?? 0))[0];
  if (!ac) throw new Error(`${provider.name} no fix`);
  const age = Math.round(ac.seen_pos ?? ac.seen ?? 0);
  return {
    lat: ac.lat,
    lon: ac.lon,
    altFt: typeof ac.alt_baro === "number" ? ac.alt_baro : typeof ac.alt_geom === "number" ? ac.alt_geom : null,
    speedKmh: ac.gs != null ? Math.round(ac.gs * 1.852) : null,
    trackDeg: ac.track ?? ac.true_heading ?? null,
    at: new Date(Date.now() - age * 1000).toISOString(),
    ageSec: age,
    source: "live",
    via: provider.name,
    // The plane itself, as its transponder says: registration and type
    reg: typeof ac.r === "string" && ac.r.trim() ? ac.r.trim().toUpperCase() : null,
    callsign: typeof ac.flight === "string" && ac.flight.trim() ? ac.flight.trim().toUpperCase() : null,
    typeCode: typeof ac.t === "string" && ac.t.trim() ? ac.t.trim().toUpperCase() : null,
  };
}

/* ------------------------------------------------------------------ */
/* Trains between two stations                                         */
/* ------------------------------------------------------------------ */

const RUN_DAYS = new Set(["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]);

/**
 * Every train from one station to another on a date, for the route finder.
 * `date` is the day you board at `from`. Each train says which day its run started,
 * which is the date the live tracker needs.
 */
async function betweenRoute(url, ctx) {
  const code = (k) => (url.searchParams.get(k) || "").trim().toUpperCase();
  const from = code("from");
  const to = code("to");
  if (!/^[A-Z]{1,5}$/.test(from) || !/^[A-Z]{1,5}$/.test(to))
    throw new ApiError(400, "invalid_station", "Station codes are 1 to 5 letters, like MYS or KCG.");
  if (from === to) throw new ApiError(400, "same_station", "From and To are the same station.");
  const today = istToday();
  const date = validDate(url.searchParams.get("date") || today, addDays(today, -RUN_BACK), addDays(today, 120));

  // Timetables change rarely, so one lookup per route and date serves everyone for hours.
  return cached(ctx, `between/${from}/${to}/${date}`, TTL.between, async () => {
    const q = new URLSearchParams({ from, to, dateOfJourney: date });
    const slow = () => new ApiError(502, "upstream_unavailable", "Train timetables are slow right now. Try again shortly.");
    let res;
    try {
      res = await getWithRetry(`https://trainticketapi.railyatri.in/api/trains-between-station-with-sa.json?${q}`, {
        headers: { "User-Agent": UA, Accept: "application/json", Referer: "https://www.railyatri.in/" },
      });
    } catch (err) {
      log("warn", "between failed", from, to, date, String(err && err.message));
      throw slow();
    }
    if (!res.ok) throw slow();
    const body = await res.json().catch(() => null);
    if (body?.success !== true || !Array.isArray(body.train_between_stations)) throw slow(); // no list isn't "no trains"
    return normaliseBetween(from, to, date, body);
  });
}

function normaliseBetween(from, to, date, body) {
  const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : null);
  const rating = (v) => (num(v) != null && num(v) >= 0 ? num(v) : null);
  const days = (t) => (t.run_days || t.train_run_days || []).filter((d) => RUN_DAYS.has(d));
  const station = (c, n) => ({ code: String(c || "").toUpperCase(), name: titleCase(n || c || "") });
  // "5 Kms from SBC": how far a nearby station the timetable suggests is from the one asked for.
  const nearKm = (txt) => {
    const m = /([\d.]+)\s*km/i.exec(String(txt || ""));
    return m ? Math.round(Number(m[1])) : null;
  };
  const base = (t) => ({
    number: String(t.train_number || "").trim(),
    name: String(t.train_name || "").replace(/\s+/g, " ").trim(),
    from: station(t.from, t.from_station_name),
    to: station(t.to, t.to_station_name),
    runDays: days(t),
    distanceKm: num(t.distance) != null ? Math.round(num(t.distance)) : null,
  });

  const seen = new Set();
  const trains = [];
  for (const t of body.train_between_stations || []) {
    const depMin = hhmmToMin(t.from_std || t.from_sta);
    const arrMin = hhmmToMin(t.to_sta || t.to_std);
    const fromDay = num(t.from_day) || 0;
    const toDay = num(t.to_day) || 0;
    if (!/^\d{5}$/.test(String(t.train_number || "").trim()) || depMin == null || arrMin == null) continue;
    // The run started fromDay days before the day you board.
    const startDate = addDays(date, -fromDay);
    const dep = istIso(startDate, fromDay * 1440 + depMin);
    let arr = istIso(startDate, toDay * 1440 + arrMin);
    // An overnight run whose arrival day is missing would arrive before it leaves: use the
    // journey time if the timetable gives one, else the next day the clock time comes round.
    if (Date.parse(arr) <= Date.parse(dep)) {
      const dur = num(t.duration_min);
      let at = dur > 0 ? Date.parse(dep) + dur * 60000 : Date.parse(arr);
      while (at <= Date.parse(dep)) at += 1440 * 60000;
      arr = istIso(startDate, (at - Date.parse(`${startDate}T00:00:00+05:30`)) / 60000);
    }
    const b = base(t);
    if (b.from.code !== from) b.from.nearKm = nearKm(t.from_distance_text);
    if (b.to.code !== to) b.to.nearKm = nearKm(t.to_distance_text);
    const train = {
      ...b,
      startDate,
      dep,
      arr,
      durationMin: num(t.duration_min) || Math.round((Date.parse(arr) - Date.parse(dep)) / 60000),
      onTimeRating: rating(t.to_on_time_rating) ?? rating(t.on_time_rating),
      pantry: !!t.has_pantry,
      special: !!t.special_train,
      classes: classesOf(t),
    };
    if (seen.has(train.number)) continue;
    seen.add(train.number);
    trains.push(train);
  }
  trains.sort((a, b) => (a.dep < b.dep ? -1 : a.dep > b.dep ? 1 : 0));

  // Trains on this route that don't run that day, with the next day they do.
  const others = [];
  for (const t of body.alternate_trains || []) {
    const b = base(t);
    if (!/^\d{5}$/.test(b.number) || seen.has(b.number)) continue;
    seen.add(b.number);
    others.push({
      ...b,
      depTime: /^\d{1,2}:\d{2}/.test(t.from_std || "") ? t.from_std.slice(0, 5) : null,
      arrTime: /^\d{1,2}:\d{2}/.test(t.to_sta || "") ? t.to_sta.slice(0, 5) : null,
      nextDate: /^\d{4}-\d{2}-\d{2}$/.test(t.train_date || "") ? t.train_date : null,
      arrDay: Math.max(0, (num(t.to_day) || 0) - (num(t.from_day) || 0)),
      durationMin: num(t.duration_min),
    });
  }

  return {
    kind: "between",
    from: trains.find((t) => t.from.code === from)?.from || { code: from, name: null },
    to: trains.find((t) => t.to.code === to)?.to || { code: to, name: null },
    date,
    trains,
    others: others.slice(0, 8),
    status: {},
  };
}

/** Travel classes a train carries on this route, cheapest first, as the timetable lists them. */
function classesOf(t) {
  const seen = new Set();
  const out = [];
  let list = Array.isArray(t.class_type) && t.class_type.length ? t.class_type : (t.journey_class || []).map((c) => ({ coach_type: c }));
  // When coach counts are known, a class with no coaches isn't really on the train.
  if (list.some((c) => Number(c?.coach_count) > 0)) list = list.filter((c) => Number(c?.coach_count) > 0);
  for (const c of list) {
    const code = String(c?.coach_type || "").toUpperCase().trim();
    if (!SEAT_CLASSES[code] || seen.has(code)) continue;
    seen.add(code);
    out.push(code);
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Seat availability                                                   */
/* ------------------------------------------------------------------ */

const SEAT_CLASSES = {
  "1A": "AC First Class",
  "2A": "AC 2 Tier",
  "3A": "AC 3 Tier",
  "3E": "AC 3 Economy",
  EA: "AC Executive Anubhuti",
  EC: "Executive Chair Car",
  EV: "Vistadome AC",
  CC: "AC Chair Car",
  FC: "First Class",
  SL: "Sleeper",
  "2S": "Second Sitting",
};
const SEAT_QUOTAS = { GN: "General", TQ: "Tatkal" };

// RailYatri can close seat look-ups to anyone without an account ("Invalid User Id."). Then Track says so
// and stops offering them, and looks again once an hour in case they open.
const SEATS_STATE = "seats-state";
const seatsOff = () => new ApiError(503, "seats_off", "RailYatri has closed seat look-ups. IRCTC has them.");
const noteSeats = (how) => idPut(SEATS_STATE, { how, at: new Date().toISOString() }, 30 * 86400);

/** A route's trains, with whether their seats can be looked up at all: no button that only ever fails. */
async function withSeatState(ctx, data) {
  const was = await idGet(SEATS_STATE).catch(() => null);
  const train = was?.how === "closed" && Date.now() - Date.parse(was.at) > 3600e3 && data.trains.find((t) => t.classes?.length);
  if (train) {
    await noteSeats("closed").catch(() => {}); // one look an hour, however many are searching
    const q = { no: train.number, from: train.from.code, to: train.to.code, date: train.startDate || data.date, cls: train.classes[0], quota: "GN" };
    ctx.waitUntil(askSeats(q).catch(() => {}));
  }
  return { ...data, seats: was?.how !== "closed" };
}

/**
 * Live seat availability (IRCTC, via RailYatri) for one train, class and quota,
 * for the day you board and the next few runs. Cached for 10 minutes: it moves, but
 * not second by second, and one lookup can serve everyone checking the same train.
 */
async function seatsRoute(url, ctx) {
  const p = (k) => (url.searchParams.get(k) || "").trim().toUpperCase();
  const no = p("no");
  const from = p("from");
  const to = p("to");
  const cls = p("cls");
  const quota = p("quota") || "GN";
  if (!/^\d{5}$/.test(no)) throw new ApiError(400, "invalid_train", "Train numbers have 5 digits.");
  if (!/^[A-Z]{1,5}$/.test(from) || !/^[A-Z]{1,5}$/.test(to))
    throw new ApiError(400, "invalid_station", "Station codes are 1 to 5 letters, like MYS or KCG.");
  if (from === to) throw new ApiError(400, "same_station", "From and To are the same station.");
  if (!SEAT_CLASSES[cls]) throw new ApiError(400, "invalid_class", "Pick a class like SL, 3A or 2A.");
  if (!SEAT_QUOTAS[quota]) throw new ApiError(400, "invalid_quota", "Quota must be GN (General) or TQ (Tatkal).");
  const today = istToday();
  const date = validDate(url.searchParams.get("date") || today, today, addDays(today, 120));

  const state = await idGet(SEATS_STATE).catch(() => null);
  if (state?.how === "closed" && Date.now() - Date.parse(state.at) < 3600e3) throw seatsOff();
  return cached(ctx, `seats/${no}/${from}/${to}/${date}/${cls}/${quota}`, TTL.seats, () => askSeats({ no, from, to, date, cls, quota }));
}

async function askSeats({ no, from, to, date, cls, quota }) {
  const q = new URLSearchParams({
    device_type_id: "6",
    src: "ttb_landing",
    utm_source: "",
    is_update: "true",
    update_duration: "0",
    d_day: "0",
    train_source: from,
    train_destination: to,
    v_code: "",
  });
  const slow = () => new ApiError(502, "upstream_unavailable", "Seat availability is slow right now. Try again shortly.");
  let res;
  try {
    res = await getWithRetry(`https://sa.railyatri.in/api/seat/enquiry/${no}/${date}/${from}/${to}/${cls}/${quota}.json?${q}`, {
      headers: { "User-Agent": UA, Accept: "application/json", Referer: "https://www.railyatri.in/" },
    }, { timeout: 12000, retries: 1 });
  } catch (err) {
    log("warn", "seats failed", no, from, to, date, cls, quota, String(err && err.message));
    throw slow();
  }
  if (!res.ok) throw slow();
  const body = await res.json().catch(() => null);
  if (/invalid user|unauthori[sz]ed|log ?in/i.test(String(body?.message || body?.error || ""))) {
    log("warn", "seats closed", String(body.message || body.error).slice(0, 80));
    await noteSeats("closed").catch(() => {});
    throw seatsOff();
  }
  if (!body || body.success !== true) throw slow();
  await noteSeats("ok").catch(() => {});
  return normaliseSeats({ no, from, to, date, cls, quota }, body);
}

/** "AVAILABLE-0048", "RAC  87/RAC  78", "GNWL119/WL47", "REGRET" → what it means now. */
function seatState(row) {
  const raw = String(row.availablity_status || row.current_status || "").replace(/#/g, "").replace(/\s+/g, " ").trim();
  const text = String(row.seat_avl_text || "").toUpperCase();
  const lastNum = (s) => {
    const all = s.match(/\d+/g);
    return all ? Number(all[all.length - 1]) : null;
  };
  const up = raw.toUpperCase();
  if (/DEPARTED/.test(up)) return { kind: "closed", count: null, label: "Train departed", raw };
  if (/CHART|CLOSED|BOOKING NOT ALLOWED|SUSPENDED/.test(up)) return { kind: "closed", count: null, label: "Booking closed", raw };
  if (/NOT ?AVAILABLE/.test(up)) return { kind: "closed", count: null, label: "Not available", raw };
  if (text === "REGRET" || /REGRET/.test(up)) return { kind: "regret", count: null, label: "Regret", raw };
  if (text === "AVAILABLE" || /^(CURR_)?AVA?I?LA?BLE|^AVBL/.test(up)) {
    const n = lastNum(up);
    return { kind: "available", count: n, label: n ? `${n} available` : "Available", raw };
  }
  if (text === "RAC" || /^RAC/.test(up)) {
    const n = lastNum(up);
    return { kind: "rac", count: n, label: n ? `RAC ${n}` : "RAC", raw };
  }
  if (text === "WAITLIST" || /WL/.test(up)) {
    const n = Number.isFinite(Number(row.seat_avl)) && Number(row.seat_avl) > 0 ? Number(row.seat_avl) : lastNum(up);
    return { kind: "waitlist", count: n, label: n ? `Waitlist ${n}` : "Waitlist", raw };
  }
  return { kind: "unknown", count: null, label: raw ? titleCase(raw) : "Not known", raw };
}

/** "9-10-2026" → "2026-10-09" */
function dmyToIso(s) {
  const m = /^(\d{1,2})-(\d{1,2})-(\d{4})$/.exec(String(s || "").trim());
  return m ? `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}` : null;
}

function normaliseSeats(q, body) {
  const rows = Array.isArray(body.seat_availibility) ? body.seat_availibility : [];
  const err = String(body.error || "").trim();
  if (!rows.length) {
    if (/class does not exist/i.test(err)) throw new ApiError(404, "class_not_found", `${SEAT_CLASSES[q.cls]} isn't on this train between these stations.`);
    if (/invalid journey|not run|does not run/i.test(err)) throw new ApiError(404, "not_running", "This train doesn't run between these stations on that day.");
    if (q.quota === "TQ") throw new ApiError(404, "tatkal_closed", "Tatkal for this day isn't open yet. It opens the day before the train leaves.");
    throw new ApiError(502, "upstream_unavailable", "Seat availability is slow right now. Try again shortly.");
  }
  const num = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Math.round(Number(v)) : null);
  const days = [];
  for (const r of rows) {
    const date = dmyToIso(r.availablity_date || r["Date (DD-MM-YYYY)"]);
    if (!date || days.some((d) => d.date === date)) continue;
    const state = seatState(r);
    const chance = Number(r.cp_percentage);
    days.push({
      date,
      ...state,
      fare: num(r.total_fare),
      baseFare: num(r.ticket_fare),
      catering: num(r.catering_charge),
      // A confirmation guess only means something for a waitlist or RAC.
      chance: (state.kind === "waitlist" || state.kind === "rac") && Number.isFinite(chance) && chance >= 0 && chance <= 100 ? Math.round(chance) : null,
    });
  }
  days.sort((a, b) => (a.date < b.date ? -1 : 1));
  const updated = rows.map((r) => Date.parse(r.last_updated_at || "")).filter(Number.isFinite);
  return {
    kind: "seats",
    number: q.no,
    from: q.from,
    to: q.to,
    date: q.date,
    cls: q.cls,
    className: SEAT_CLASSES[q.cls],
    quota: q.quota,
    quotaName: SEAT_QUOTAS[q.quota],
    days: days.slice(0, 6),
    updatedAt: updated.length ? new Date(Math.max(...updated)).toISOString() : new Date().toISOString(),
    source: body.data_from === "IRCTC" ? "IRCTC" : "Railway booking data",
    status: {},
  };
}

/* ------------------------------------------------------------------ */
/* Weather                                                             */
/* ------------------------------------------------------------------ */

/**
 * Places by name, for a journey's legs: a street, a landmark, a metro station, a hotel. From
 * Photon (photon.komoot.io), which searches OpenStreetMap's data (© OpenStreetMap contributors,
 * ODbL). near=lat,lon puts places near there first; it's rounded to about 10 km and not kept.
 * → { places: [{ name, label, lat, lon, kind }] }
 * Photon drops many connections (about half, December 2026). When every try fails, towns and
 * areas come from Open-Meteo's place names, marked townsOnly: it has no landmarks or streets.
 */
/** A free source failing is its outage (502, and any stale copy), not our bug. */
async function orUnavailable(message, ask) {
  try {
    return await ask();
  } catch (err) {
    if (err instanceof ApiError) throw err;
    log("warn", "upstream failed", String(err && err.message));
    throw new ApiError(502, "upstream_unavailable", message);
  }
}

async function placeRoute(url, ctx) {
  const q = [...String(url.searchParams.get("q") || "").replace(/\s+/g, " ").trim()].slice(0, 80).join(""); // (never half an emoji)
  if (q.length < 3) throw new ApiError(400, "invalid_place", "Type at least 3 letters of the place.");
  const near = /^(-?\d{1,2}(?:\.\d+)?),(-?\d{1,3}(?:\.\d+)?)$/.exec(url.searchParams.get("near") || "");
  const bias = near ? `&lat=${Number(near[1]).toFixed(1)}&lon=${Number(near[2]).toFixed(1)}` : "";
  // A backup answer is kept a minute, so the full one comes back as soon as Photon does
  return cached(ctx, `place/${encodeURIComponent(q.toLowerCase())}${bias}`, (d) => (d.townsOnly ? 60 : TTL.place), async () => {
    const body = await orUnavailable("Place search is slow right now. Try again shortly.", async () => {
      const tries = getWithRetry(`https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=6&lang=en${bias}`, { headers: { "User-Agent": UA } }, { timeout: 2000, retries: 3 }).catch(() => null);
      const res = await Promise.race([tries, new Promise((r) => setTimeout(r, 5000, null))]); // someone's waiting
      const found = res?.ok ? await res.json().catch(() => null) : null;
      if (Array.isArray(found?.features)) return found; // anything else isn't "no such place"
      const towns = await townsNamed(q, near);
      if (!towns.length) throw new Error(`places ${res?.status || "unreachable"}`); // not "no such place"
      return { towns };
    });
    if (body?.towns) return { places: body.towns, townsOnly: true };
    const seen = new Set();
    const places = [];
    for (const f of body?.features || []) {
      const [lon, lat] = f?.geometry?.coordinates || [];
      const p = f?.properties || {};
      if (!Number.isFinite(lat) || !Number.isFinite(lon) || !p.name) continue;
      const where = [p.district || p.locality, p.city || p.county, p.state, p.country].filter((x, i, a) => x && x !== p.name && a.indexOf(x) === i);
      const label = [p.name, ...where.slice(0, 2)].join(", ");
      if (seen.has(label)) continue;
      seen.add(label);
      places.push({ name: String(p.name).slice(0, 80), label: label.slice(0, 120), lat: +lat.toFixed(5), lon: +lon.toFixed(5), kind: p.osm_value || p.type || null });
    }
    return { places: places.slice(0, 5) };
  }, { keepStale: false });
}

/** Towns and areas by name (Open-Meteo, from GeoNames): that exact name first, then any within about 300 km of near, then the biggest. */
async function townsNamed(q, near) {
  const res = await getWithRetry(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=10&language=en&format=json`, {}, { timeout: 2500, retries: 0 });
  if (!res.ok) throw new Error(`towns ${res.status}`);
  const away = (p) => (near && Math.hypot(p.lat - near[1], (p.lon - near[2]) * Math.cos((near[1] * Math.PI) / 180)) < 3 ? 0 : 1);
  const other = (p) => (p.name.toLowerCase() === q.toLowerCase() ? 0 : 1);
  const seen = new Set();
  return ((await res.json()).results || [])
    .filter((r) => r.name && Number.isFinite(r.latitude) && Number.isFinite(r.longitude))
    .map((r) => ({ name: String(r.name).slice(0, 80), label: [r.name, r.admin1, r.country].filter((x, i, a) => x && a.indexOf(x) === i).join(", ").slice(0, 120), lat: +r.latitude.toFixed(5), lon: +r.longitude.toFixed(5), kind: "town" }))
    .sort((a, b) => other(a) - other(b) || away(a) - away(b))
    .filter((p) => !seen.has(p.label) && seen.add(p.label))
    .slice(0, 5);
}

async function weatherRoute(url, ctx) {
  const lat = parseFloat(url.searchParams.get("lat"));
  const lon = parseFloat(url.searchParams.get("lon"));
  if (!(Math.abs(lat) <= 90 && Math.abs(lon) <= 180)) throw new ApiError(400, "invalid_location", "Latitude or longitude is out of range.");
  const la = lat.toFixed(2);
  const lo = lon.toFixed(2);
  return cached(ctx, `weather/${la}/${lo}`, TTL.weather, async () => {
    const q = new URLSearchParams({
      latitude: la,
      longitude: lo,
      current: "temperature_2m,weather_code,is_day",
      hourly: "temperature_2m,weather_code",
      daily: "sunrise,sunset",
      timezone: "auto",
      past_days: "1",
      forecast_days: "3",
    });
    const w = await orUnavailable("Weather is slow right now. Try again shortly.", async () => {
      const res = await getWithRetry(`https://api.open-meteo.com/v1/forecast?${q}`);
      const got = res.ok ? await res.json() : null;
      if (!got?.hourly?.time) throw new Error(`weather ${res.status}`);
      return got;
    });
    return {
      tz: w.timezone,
      offsetSec: w.utc_offset_seconds,
      current: { temp: w.current?.temperature_2m, code: w.current?.weather_code, isDay: !!w.current?.is_day },
      hourly: { time: w.hourly?.time || [], temp: w.hourly?.temperature_2m || [], code: w.hourly?.weather_code || [] },
      daily: { date: w.daily?.time || [], sunrise: w.daily?.sunrise || [], sunset: w.daily?.sunset || [] },
    };
  });
}

/* ------------------------------------------------------------------ */
/* /api/aircraft: one plane, by registration or transponder code        */
/* ------------------------------------------------------------------ */

// Who identifies us to Planespotters, as their API asks: the app and where to reach it.
const PS_UA = "Track/1.0 (+https://trackapp.dev/)";

/** "VT-IIK", "VTIIK", "N123AB", "G-EUUA", "A6-EDA" → the registration, upper case; else null. */
export function cleanReg(v) {
  const r = String(v || "").toUpperCase().replace(/\s+/g, "");
  if (r.length < 4 || r.length > 8) return null;
  if (/^[A-Z0-9]{1,3}-[A-Z0-9]{1,5}$/.test(r)) return r; // with its dash: VT-IIK, A6-EUA
  if (/^N\d{1,5}[A-Z]{0,2}$/.test(r)) return r; // US registrations have none: N784AV
  if (/^[A-Z][A-Z0-9]{3,6}$/.test(r) && !FLIGHT_NO.test(r)) return r; // typed without it: VTIIK
  return null;
}

/** Ways a registration typed without its dash may be written: VTIIK → VT-IIK, then V-TIIK. */
export const regGuesses = (r) => (r.includes("-") || /^N\d/.test(r) ? [r] : [r, `${r.slice(0, 2)}-${r.slice(2)}`, `${r.slice(0, 1)}-${r.slice(1)}`]);

/** The plane's day from its own FlightAware page: what it flies from yesterday to two days ahead. */
export function tailFlights(data, now = Date.now()) {
  const main = Object.values(data?.flights || {})[0];
  if (!main || main.unknown) return [];
  // The page's own flight gives the airline's IATA code for its ICAO one (IGO → 6E)
  const icao = String(main.displayIdent || main.ident || "").match(/^[A-Z]{3}/)?.[0];
  const iata = String(main.iataIdent || "").match(/^[A-Z0-9]{2}/)?.[0];
  const rows = [main, ...(main.activityLog?.flights || [])];
  const seen = new Set();
  return rows
    .filter((r) => r?.gateDepartureTimes?.scheduled)
    .map((r) => {
      const t = { out: faSet(r.gateDepartureTimes), off: faSet(r.takeoffTimes), on: faSet(r.landingTimes), in: faSet(r.gateArrivalTimes) };
      const ident = r.displayIdent || r.ident || "";
      const num = ident.replace(/^[A-Z]{3}/, "");
      const code = icao && iata && ident.startsWith(icao) ? iata : Object.entries(AIRLINE_ICAO).find(([, v]) => ident.startsWith(v))?.[0];
      return {
        number: code ? `${code} ${num}` : ident,
        ident,
        from: { code: r.origin?.iata || r.origin?.altIdent || "", city: String(r.origin?.friendlyLocation || "").split(",")[0], tz: faTz(r.origin) },
        to: { code: r.destination?.iata || r.destination?.altIdent || "", city: String(r.destination?.friendlyLocation || "").split(",")[0], tz: faTz(r.destination) },
        phase: faPhase(r),
        times: t,
        date: faDay(r),
      };
    })
    .filter((f) => {
      const k = `${f.ident}|${f.times.out.sched}`;
      if (seen.has(k)) return false;
      seen.add(k);
      const at = Date.parse(f.times.out.sched);
      return at > now - 30 * 3600000 && at < now + 54 * 3600000;
    })
    .sort((a, b) => Date.parse(a.times.out.sched) - Date.parse(b.times.out.sched));
}

async function aircraftRoute(url, ctx, env) {
  let reg = cleanReg(url.searchParams.get("reg"));
  let hex = (url.searchParams.get("hex") || "").toLowerCase();
  if (hex && !/^[0-9a-f]{6}$/.test(hex)) throw new ApiError(400, "invalid_hex", "A transponder code has 6 letters and numbers.");
  if (!reg && !hex) throw new ApiError(400, "invalid_reg", "Registrations look like VT-IIK, N12345 or G-EUUA.");
  const getJson = (u, ua = UA) =>
    getWithRetry(u, { headers: { "User-Agent": ua, Accept: "application/json" } }, { timeout: 6000, retries: 0 })
      .then((r) => {
        if (r.ok) return r.json();
        if (r.status === 404) return null;
        throw new Error(`upstream ${r.status}`); // a failure is never cached as "nothing known"
      });
  // Transponder code from the registration (kept a month)
  if (!hex && reg) {
    const hx = await cached(ctx, `reghex/${reg}`, 30 * 86400, async () => {
      for (const g of regGuesses(reg)) {
        const r = await getWithRetry(`https://hexdb.io/reg-hex?reg=${encodeURIComponent(g)}`, { headers: { "User-Agent": UA } }, { timeout: 6000, retries: 0 });
        if (!r.ok && r.status !== 404) throw new Error(`upstream ${r.status}`);
        const t = r.ok ? (await r.text()).trim() : "";
        if (/^[0-9A-F]{6}$/i.test(t)) return { hex: t.toLowerCase(), status: {} };
      }
      return { hex: null, status: {} };
    }).catch(() => null);
    hex = hx?.hex || "";
  }
  // What it is (kept a month): maker, exact variant, owner
  const id = hex ? await cached(ctx, `acid/${hex}`, 30 * 86400, async () => ({ ...((await getJson(`https://hexdb.io/api/v1/aircraft/${hex}`)) || {}), status: {} })).catch(() => null) : null;
  if (id?.Registration && (!reg || !reg.includes("-"))) reg = cleanReg(id.Registration) || reg;
  if (!reg) throw new ApiError(404, "not_found", "No plane found with that code.");
  // A photo of this very plane, with its photographer (kept a day)
  const ph = await cached(ctx, `acphoto/${reg}`, 86400, async () => {
    const d = await getJson(`https://api.planespotters.net/pub/photos/reg/${encodeURIComponent(reg)}`, PS_UA);
    const p = d?.photos?.[0];
    return { photo: p ? { src: p.thumbnail_large?.src || p.thumbnail?.src, link: p.link, by: p.photographer || null } : null, status: {} };
  }).catch(() => null);
  // What it flies, from its own FlightAware page (a minute's copy, shared)
  const tailIdent = reg.replace(/-/g, "");
  const page = env.FA_PAGE !== "off" ? await faPage(ctx, tailIdent, url.searchParams.get("fresh") === "1").catch(() => null) : null;
  const main = Object.values(page?.flights || {})[0];
  const flights = page ? tailFlights(page) : [];
  const type = id?.ICAOTypeCode || main?.aircraft?.type || null;
  const position = await livePosition(ctx, { callsign: null, aircraft: { hex: hex || null, reg } }).catch(() => null);
  return {
    reg,
    hex: hex || null,
    maker: id?.Manufacturer || main?.aircraft?.typeDetails?.manufacturer || null,
    model: aircraftName(type) || main?.aircraft?.friendlyType || null,
    variant: id?.Type || null,
    icaoType: type,
    owner: id?.RegisteredOwners || null,
    operator: id?.OperatorFlagCode || null,
    photo: ph?.photo || null,
    flights,
    position: position && ((position.altFt ?? 0) > 1500 || (position.speedKmh ?? 0) > 220) ? position : null,
    status: { checkedAt: new Date().toISOString() },
  };
}

/* ------------------------------------------------------------------ */
/* /api/airwx: an airport's own weather (METAR now, TAF ahead)          */
/* ------------------------------------------------------------------ */

const miles = (v) => (v == null ? null : typeof v === "number" ? v : /^(\d+(\.\d+)?)\+?$/.test(String(v)) ? parseFloat(v) : null);
const visKm = (v) => (miles(v) == null ? null : Math.round(miles(v) * 1.609 * 10) / 10);
const cloudsOf = (cs) => (cs || []).filter((c) => c?.cover).map((c) => ({ cover: c.cover, baseFt: c.base ?? null, type: c.type || null }));

/** METAR and TAF as the app reads them: plain fields, distances in km, times as ISO. */
export function airWeatherOf(metar, taf) {
  return {
    now: metar
      ? {
          at: metar.reportTime || (metar.obsTime ? new Date(metar.obsTime * 1000).toISOString() : null),
          tempC: metar.temp ?? null,
          dewC: metar.dewp ?? null,
          windDir: metar.wdir ?? null,
          windKt: metar.wspd ?? null,
          gustKt: metar.wgst ?? null,
          visKm: visKm(metar.visib),
          visPlus: /\+$/.test(String(metar.visib ?? "")),
          wx: metar.wxString || null,
          cover: metar.cover || null,
          clouds: cloudsOf(metar.clouds),
          category: metar.fltCat || null,
          raw: metar.rawOb || null,
        }
      : null,
    forecast: taf
      ? {
          issued: taf.issueTime || null,
          periods: (taf.fcsts || []).map((f) => ({
            from: f.timeFrom ? new Date(f.timeFrom * 1000).toISOString() : null,
            to: f.timeTo ? new Date(f.timeTo * 1000).toISOString() : null,
            change: f.fcstChange || null,
            probability: f.probability ?? null,
            windDir: f.wdir ?? null,
            windKt: f.wspd ?? null,
            gustKt: f.wgst ?? null,
            visKm: visKm(f.visib),
            wx: f.wxString || null,
            clouds: cloudsOf(f.clouds),
          })),
          raw: taf.rawTAF || null,
        }
      : null,
  };
}

async function airWeatherRoute(url, ctx) {
  const icao = (url.searchParams.get("icao") || "").toUpperCase();
  if (!/^[A-Z0-9]{4}$/.test(icao)) throw new ApiError(400, "invalid_airport", "Airport codes here are the 4-letter ICAO ones, like VOHS.");
  return cached(ctx, `airwx/${icao}`, 600, async () => {
    let failed = false; // "no report" only when the source actually said so
    const get = (kind) =>
      getWithRetry(`https://aviationweather.gov/api/data/${kind}?ids=${icao}&format=json`, { headers: { "User-Agent": "journey-tracker/1.0", Accept: "application/json" } }, { timeout: 6000, retries: 0 })
        .then((r) => {
          if (!r.ok && r.status !== 404) throw new Error(`status ${r.status}`);
          return r.ok && r.status !== 204 ? r.json() : [];
        })
        .then((x) => (Array.isArray(x) ? x[0] : null))
        .catch(() => ((failed = true), null));
    const [m, t] = await Promise.all([get("metar"), get("taf")]);
    if (!m && !t && failed) throw new ApiError(502, "upstream_unavailable", "Airport weather is slow right now. Try again shortly.");
    if (!m && !t) throw new ApiError(404, "not_found", "No weather report from this airport.");
    return { icao, ...airWeatherOf(m, t), status: {} };
  });
}

/* ------------------------------------------------------------------ */
/* /api/coaches: a train's coach order and stops, from several sources */
/* ------------------------------------------------------------------ */

// Nothing here is assumed that a source doesn't say. Each source is read on its own, strictly:
//  - coach order: erail.in, ConfirmTkt and etrain.info each publish one. The order most of them
//    agree on is used; any that disagree are named, and coach details (like "LHB") are taken only
//    from sources that agree on the order.
//  - stops: RailYatri's and ConfirmTkt's timetables, station by station. A time or platform is
//    kept where they agree (or only one has it); where they differ, both are passed on, so the
//    app can show the difference instead of picking one.
//  - which end the engine is at: each source says whether its order starts at the engine (at the
//    train's start). Whether the train reverses on the way is only reported if a source flags it.

const COACH_ID = /^[A-Z]{1,5}\d{0,2}$/;
const NUMBERED = /^[A-Z]{1,2}\d{1,2}$/; // passenger coaches carry a number: H1, A2, B3, S7, M1, C2
const CLASS_CODE = /^(1A|2A|3A|3E|SL|CC|EC|EA|EV|2S|FC)$/;
const GENERAL = /^(GN|GS|GEN|UR|D)$/;
const coachKind = (id) => (/^[A-Z]+/.exec(id) || [id])[0];
const minsToHm = (m) => (Number.isFinite(m) && m > 0 ? `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}` : null);
const hm = (t) => (/^\d{1,2}:\d{2}$/.test(String(t || "").trim()) ? String(t).trim().padStart(5, "0") : null);

async function coachesRoute(url, ctx) {
  const no = (url.searchParams.get("no") || "").trim();
  if (!/^\d{5}$/.test(no)) throw new ApiError(400, "invalid_train", "Train numbers have 5 digits.");
  return cached(ctx, `coaches/${no}`, (d) => (d.incomplete ? 300 : TTL.coaches), async () => {
    let failed = false; // "no coach order" only when every source actually answered
    const get = async (name, u, headers = {}) => {
      try {
        const res = await getWithRetry(u, { headers: { "User-Agent": UA, ...headers } }, { timeout: 10000, retries: 1 });
        if (res.status === 404) return null;
        if (!res.ok) throw new Error(`status ${res.status}`);
        return await res.text();
      } catch (err) {
        log("warn", "coaches source failed", name, no, String(err && err.message));
        failed = true;
        return null;
      }
    };
    const timetable = async () => {
      try {
        return await railYatriTimetable(no);
      } catch (err) {
        log("warn", "coaches source failed", "railyatri", no, String(err && err.message));
        failed = true;
        return null;
      }
    };
    const [erail, ctkt, etrain, ry] = await Promise.all([
      get("erail", `https://erail.in/rail/getTrains.aspx?TrainNo=${no}&DataSource=0&Language=0&Cache=true`, { Referer: "https://erail.in/" }),
      get("confirmtkt", `https://www.confirmtkt.com/train-schedule/${no}`),
      get("etrain", `https://etrain.info/train/${no}/schedule`),
      timetable(),
    ]);
    const ct = ctkt ? confirmTktData(ctkt, no) : null;
    const read = [
      erail && parseErailOrder(erail, no),
      ct && parseConfirmTktOrder(ct),
      etrain && parseEtrainOrder(etrain, no),
    ].filter(Boolean);
    const order = coachConsensus(read);
    const stops = mergeStops(ry ? railYatriStops(ry) : null, ct ? confirmTktStops(ct) : null);
    if (!order && !stops && failed) throw new ApiError(502, "upstream_unavailable", "Coach order sources aren't answering right now. Try again shortly.");
    if (!order && !stops) throw new ApiError(404, "no_coach_order", "There's no published coach order for this train.");
    return { kind: "coaches", no, ...(order || { coaches: null, engineFirst: null, agreement: null, sources: [] }), stops, ...(failed && !order ? { incomplete: true } : {}), status: {} };
  });
}

/* ---------- coach order, one source at a time ---------- */

/** erail: ",,En:LPR,LPR,LPR:GN,GN,GN:H,H1,1A:…" in this train's own record. */
function parseErailOrder(text, no) {
  const record = String(text)
    .split("^")
    .slice(1)
    .map((r) => r.split("~"))
    .find((f) => f[0] === no); // this train's record, never another's
  const field = record?.find((f) => /(^|:)[A-Z]{1,5},[A-Z]{1,5}\d{0,2},[A-Z0-9]{1,5}:/.test(f));
  if (!field) return null;
  const coaches = [];
  let engineFirst = null;
  for (const group of field.split(":").filter(Boolean)) {
    const [kind, id, cls] = group.split(",").map((x) => (x || "").trim().toUpperCase());
    if (!kind && !id && /^EN/.test(cls)) {
      engineFirst = coaches.length === 0;
      continue;
    }
    if (!COACH_ID.test(id) || !COACH_ID.test(kind)) return null;
    coaches.push({ id: GENERAL.test(id) ? "GN" : id, kind: GENERAL.test(kind) ? "GN" : kind, cls: CLASS_CODE.test(cls) ? cls : null });
  }
  return orderOk(coaches) ? { source: "erail", coaches, engineFirst } : null;
}

/**
 * ConfirmTkt's pages carry their train data as JSON, either quoted (`var data = '{…}';`, the
 * schedule page) or as a plain object (`var data = {…};`, the running-status page). Read for
 * this train number only.
 */
function confirmTktData(html, no) {
  let raw = null;
  const quoted = /var\s+data\s*=\s*'([\s\S]*?)';\s*\n/.exec(html) || /var\s+data\s*=\s*'([\s\S]*?)';/.exec(html);
  if (quoted) raw = quoted[1].replace(/\\'/g, "'");
  else {
    const at = html.search(/var\s+data\s*=\s*\{/);
    if (at < 0) return null;
    const start = html.indexOf("{", at);
    let depth = 0;
    let inStr = false;
    for (let i = start; i < html.length; i++) {
      const ch = html[i];
      if (inStr) {
        if (ch === "\\") i++;
        else if (ch === '"') inStr = false;
      } else if (ch === '"') inStr = true;
      else if (ch === "{") depth++;
      else if (ch === "}" && --depth === 0) {
        raw = html.slice(start, i + 1);
        break;
      }
    }
  }
  if (!raw) return null;
  try {
    const d = JSON.parse(raw);
    return String(d.TrainNumberString || d.TrainNo) === no ? d : null;
  } catch {
    return null;
  }
}

/** ConfirmTkt: ",En:,GS:,GS:H1,1A:A2,2A:…" as id,class pairs. */
function parseConfirmTktOrder(d) {
  const raw = String(d.CoachPosition || "");
  if (!raw.includes(":")) return null;
  const coaches = [];
  let engineFirst = null;
  for (const group of raw.split(":").filter(Boolean)) {
    const [id, cls] = group.split(",").map((x) => (x || "").trim().toUpperCase());
    if (!id && /^EN/.test(cls)) {
      engineFirst = coaches.length === 0;
      continue;
    }
    const cid = id || cls; // an unnumbered coach is named by its type, like GS
    if (!COACH_ID.test(cid)) return null;
    const gen = GENERAL.test(cid);
    coaches.push({ id: gen ? "GN" : cid, kind: gen ? "GN" : coachKind(cid), cls: CLASS_CODE.test(cls) ? cls : null });
  }
  return orderOk(coaches) ? { source: "confirmtkt", coaches, engineFirst } : null;
}

/** etrain.info: each coach a block with its position, a type ("3A_LHB") and its name. */
function parseEtrainOrder(html, no) {
  if (!new RegExp(`\\b${no}\\b`).test(html)) return null;
  const start = html.indexOf('class="inlineblock"');
  if (start < 0) return null;
  const row = html.slice(start, html.indexOf("</tr>", start) > 0 ? html.indexOf("</tr>", start) : undefined);
  const coaches = [];
  let engineFirst = null;
  for (const block of row.split('class="inlineblock"').slice(1)) {
    const spans = [...block.matchAll(/<span[^>]*>([^<]*)<\/span>/g)].map((m) => decodeHtml(m[1]).trim());
    const id = (spans.at(-1) || "").toUpperCase();
    const type = (/\brake="([A-Z0-9]+)_([A-Z]+)"/i.exec(block) || []).slice(1);
    if (/rake-eng/.test(block) || id === "ENG") {
      engineFirst = coaches.length === 0;
      continue;
    }
    if (!COACH_ID.test(id)) return null;
    const gen = GENERAL.test(id);
    coaches.push({ id: gen ? "GN" : id, kind: gen ? "GN" : coachKind(id), cls: CLASS_CODE.test((type[0] || "").toUpperCase()) ? type[0].toUpperCase() : null, build: type[1] ? type[1].toUpperCase() : null });
  }
  return orderOk(coaches) ? { source: "etrain", coaches, engineFirst } : null;
}

const orderOk = (coaches) => coaches.length >= 4 && coaches.length <= 30 && coaches.some((c) => NUMBERED.test(c.id));
const SOURCE_RANK = ["erail", "confirmtkt", "etrain"]; // only to break an exact tie, and the app says so

/**
 * The order most sources agree on, compared by their numbered coaches (sources differ on how they
 * name the unnumbered ones at the ends). A list that's another read from the other end is the same
 * rake. Returns the fullest agreeing list, what each source said, and details only agreeing
 * sources give. The engine's end is given only when every agreeing source that marks it puts it at
 * the same end of the returned list.
 */
function coachConsensus(read) {
  if (!read.length) return null;
  const seq = (r) => r.coaches.filter((c) => NUMBERED.test(c.id)).map((c) => c.id);
  const canon = (r) => {
    const f = seq(r).join(" ");
    const b = [...seq(r)].reverse().join(" ");
    return f < b ? f : b;
  };
  const groups = new Map();
  for (const r of read) groups.set(canon(r), [...(groups.get(canon(r)) || []), r]);
  const ranked = [...groups.values()].sort((a, b) => b.length - a.length || SOURCE_RANK.indexOf(a[0].source) - SOURCE_RANK.indexOf(b[0].source));
  const win = ranked[0];
  const tie = ranked.length > 1 && ranked[1].length === win.length;
  const base = [...win].sort((a, b) => b.coaches.length - a.coaches.length || SOURCE_RANK.indexOf(a.source) - SOURCE_RANK.indexOf(b.source))[0];
  const forward = (r) => seq(r).join(" ") === seq(base).join(" ");
  const coaches = base.coaches.map((c) => {
    const more = win.map((r) => r.coaches.find((x) => x.id === c.id && NUMBERED.test(x.id))).filter(Boolean);
    const build = more.map((x) => x.build).find(Boolean) || null;
    return { id: c.id, kind: c.kind, cls: c.cls || more.map((x) => x.cls).find(Boolean) || null, ...(build ? { build } : {}) };
  });
  // Where each agreeing source puts the engine, turned to the returned list's direction.
  const ends = win.filter((r) => r.engineFirst != null).map((r) => (forward(r) ? r.engineFirst : !r.engineFirst));
  return {
    coaches,
    engineFirst: ends.length && ends.every(Boolean) ? true : ends.length && ends.every((x) => !x) ? false : null,
    engineSources: ends.length,
    directions: win.every(forward) ? "same" : "mixed", // "mixed": sources read the rake from different ends
    agreement: read.length === 1 ? "single" : win.length === read.length ? "all" : tie ? "tie" : "majority",
    sources: read.map((r) => ({ name: r.source, agrees: win.includes(r), reversed: win.includes(r) && !forward(r), order: seq(r).join(" ") })),
  };
}

/* ---------- stops, from two timetables ---------- */

async function railYatriTimetable(no) {
  for (let attempt = 0; attempt < 2; attempt++) {
    const id = await buildId(attempt > 0);
    const res = await getWithRetry(`https://www.railyatri.in/_next/data/${id}/time-table/${no}.json`, { headers: { "User-Agent": UA, Accept: "application/json" } });
    if (res.status === 404) continue; // build id rotated
    if (!res.ok) throw new Error(`status ${res.status}`);
    const d = (await res.json())?.pageProps?.trainTimeTable?.trainScheduleDetail?.[0];
    return d && String(d.train_number) === no ? d : null;
  }
  return null;
}

function railYatriStops(d) {
  const out = (d.route || [])
    .filter((x) => x.stop && /^[A-Z]{1,5}$/.test(x.station_code || ""))
    .map((x) => ({
      code: x.station_code,
      arr: minsToHm(Number(x.sta_min)),
      dep: minsToHm(Number(x.std_min)),
      day: Number(x.day) || null,
      pf: Number(x.platform_number) > 0 ? String(x.platform_number) : null,
      reversal: x.interchange_flag === true ? true : null, // only a "yes" means something
    }));
  // Some routes list a station more than once; keep the first.
  return out.filter((s, i) => out.findIndex((x) => x.code === s.code) === i);
}

function confirmTktStops(d) {
  const out = (d.Schedule || [])
    .filter((x) => /^[A-Z]{1,5}$/.test(x.StationCode || ""))
    .map((x) => ({ code: x.StationCode, arr: hm(x.ArrivalTime), dep: hm(x.DepartureTime), day: Number(x.Day) || null, pf: /^\d{1,2}[A-Z]?$/.test(String(x.ExpectedPlatformNo || "").trim()) ? String(x.ExpectedPlatformNo).trim() : null }));
  return out.filter((s, i) => out.findIndex((x) => x.code === s.code) === i);
}

/**
 * Two timetables, station by station: a value both give and agree on is kept; one only one gives
 * is kept and marked as single-sourced; one they differ on is dropped, with both versions passed on.
 */
function mergeStops(a, b) {
  if (!a?.length && !b?.length) return null;
  const codes = [...new Set([...(a || []).map((s) => s.code), ...(b || []).map((s) => s.code)])];
  return codes.map((code) => {
    const x = a?.find((s) => s.code === code);
    const y = b?.find((s) => s.code === code);
    const stop = { code };
    const seen = {};
    for (const f of ["arr", "dep", "pf"]) {
      const u = x?.[f] ?? null;
      const v = y?.[f] ?? null;
      if (u != null && v != null && u !== v) {
        stop[f] = null;
        seen[f] = { railyatri: u, confirmtkt: v };
      } else {
        stop[f] = u ?? v;
        if (stop[f] != null) seen[f] = u != null && v != null ? "both" : u != null ? "railyatri" : "confirmtkt";
      }
    }
    stop.day = x?.day ?? y?.day ?? null;
    stop.reversal = x?.reversal || null;
    stop.from = seen;
    return stop;
  });
}

/* ------------------------------------------------------------------ */
/* /api/dayof: what today's run says at your station                   */
/* ------------------------------------------------------------------ */

// For the hours before you board, when it matters most. Every source is asked at once and
// answers on its own:
//  - NTES, the railway's enquiry system: today's coach order at your station and its platform.
//    The only source here that publishes the actual run rather than the plan.
//  - RailYatri's live status and ConfirmTkt's running status: their platform and delay at your
//    station, to set beside it.
// Nothing is merged: each value comes back with its source, and every source says whether it
// answered and, if not, why, so a missing answer is never mistaken for a "no".

const DAYOF_TTL = 180;
/** A source gets this long, then counts as timed out, so the others aren't kept waiting. */
const within = (ms, promise) => Promise.race([promise, new Promise((_, no) => setTimeout(() => no(new Error("timeout")), ms))]); // three minutes: fresh enough on the platform, gentle on the sources

async function dayOfRoute(url, ctx, env = {}) {
  const no = (url.searchParams.get("no") || "").trim();
  const at = (url.searchParams.get("at") || "").trim().toUpperCase();
  if (!/^\d{5}$/.test(no)) throw new ApiError(400, "invalid_train", "Train numbers have 5 digits.");
  if (!/^[A-Z]{1,5}$/.test(at)) throw new ApiError(400, "invalid_station", "Station codes are 1 to 5 letters, like SBC.");
  const today = istToday();
  const date = validDate(url.searchParams.get("date") || today, addDays(today, -RUN_BACK), today);
  const offset = daysBetween(today, date);
  const fresh = url.searchParams.get("fresh") === "1";
  return cached(ctx, `dayof/${no}/${date}/${at}`, DAYOF_TTL, async () => {
    const sources = [];
    const ask = async (name, fn) => {
      const t0 = Date.now();
      try {
        const v = await fn();
        sources.push({ name, ok: !!v, why: v ? null : "no data for this run", ms: Date.now() - t0 });
        return v || null;
      } catch (err) {
        const why = err instanceof ApiError && err.status === 404 ? "no data for this run" : /timeout|aborted/i.test(String(err?.message)) ? "timed out" : "unreachable";
        log("warn", "dayof source failed", name, no, date, String(err && err.message));
        sources.push({ name, ok: false, why, ms: Date.now() - t0 });
        return null;
      }
    };
    const [ntes, crowd, ct] = await Promise.all([
      ask("ntes", () => within(Number(env.DAYOF_NTES_MS) || 9000, fromNtes(no, date, offset, ctx, { coords: false }))),
      ask("railyatri", () => fromRailYatri(no, date, offset)),
      ask("confirmtkt", () => confirmTktRun(no, date)),
    ]);
    const n = ntes?.stops?.find((x) => x.code === at) || null;
    const r = crowd?.stops?.find((x) => x.code === at) || null;
    const c = ct?.find((x) => x.code === at) || null;
    const order = ntes?.coaches?.find((x) => x.code === at) || null;
    return {
      kind: "dayof",
      no,
      date,
      at,
      // Today's order at this station, as the railway lists it; never borrowed from another station.
      coaches: order ? { list: order.list.map((x) => ({ id: x.id, cls: CLASS_CODE.test(x.cls) ? x.cls : null })), source: "ntes" } : null,
      platform: {
        ntes: n?.platform ? { pf: n.platform, mark: n.platformMark || null } : null,
        railyatri: r?.platform || null,
        confirmtkt: c?.pf || null,
      },
      delay: {
        ntes: n ? n.delay?.arr ?? n.delay?.dep ?? null : null,
        railyatri: r ? r.delay?.arr ?? r.delay?.dep ?? null : null,
        confirmtkt: c ? c.delay : null,
      },
      sources,
      status: {},
    };
  }, { fresh, floorMs: 60000 });
}

/** ConfirmTkt's running status for one run: each station's delay, and its listed platform. */
async function confirmTktRun(no, date) {
  const [y, m, d] = date.split("-");
  const res = await getWithRetry(`https://www.confirmtkt.com/train-running-status/${no}?Date=${d}-${MONTHS[+m - 1]}-${y}`, { headers: { "User-Agent": UA } }, { timeout: 10000, retries: 0 });
  if (!res.ok) throw new Error(`status ${res.status}`);
  const data = confirmTktData(await res.text(), no);
  if (!data?.Schedule?.length) return null;
  const mins = (t) => {
    const m2 = /^(-)?\s*(\d+)\s*Min/i.exec(String(t || "").trim());
    return m2 ? (m2[1] ? -1 : 1) * Number(m2[2]) : /on\s*time/i.test(String(t || "")) ? 0 : null;
  };
  return data.Schedule.filter((x) => /^[A-Z]{1,5}$/.test(x.StationCode || "")).map((x) => ({
    code: x.StationCode,
    pf: /^\d{1,2}[A-Z]?$/.test(String(x.ExpectedPlatformNo || "").trim()) ? String(x.ExpectedPlatformNo).trim() : null,
    delay: mins(x.arrivalDelay) ?? mins(x.departureDelay),
  }));
}

/* ------------------------------------------------------------------ */
/* /api/pnr: a booking's status, read from RailYatri's PNR page        */
/* ------------------------------------------------------------------ */

// The page names the class in words; the app uses the short codes.
const CLASS_BY_NAME = {
  "AC FIRST CLASS": "1A",
  "FIRST AC": "1A",
  "AC 2 TIER": "2A",
  "AC 3 TIER": "3A",
  "AC 3 ECONOMY": "3E",
  "AC 3 TIER ECONOMY": "3E",
  "AC EXECUTIVE ANUBHUTI": "EA",
  "EXECUTIVE ANUBHUTI": "EA",
  "EXECUTIVE CHAIR CAR": "EC",
  "EXEC. CHAIR CAR": "EC",
  "VISTADOME AC": "EV",
  "AC CHAIR CAR": "CC",
  "CHAIR CAR": "CC",
  "FIRST CLASS": "FC",
  SLEEPER: "SL",
  "SLEEPER CLASS": "SL",
  "SECOND SITTING": "2S",
};
const BERTH_TYPES = { LB: "Lower", MB: "Middle", UB: "Upper", SL: "Side lower", SU: "Side upper", SM: "Side middle", WS: "Window", MS: "Middle", AS: "Aisle" };
const PNR_MISSING = "We couldn't find this booking yet. If it's a new booking or its first look-up, try again in a minute. Old PNRs are cleared after the trip.";
const PNR_WAIT_MS = 24000; // RailYatri's own page waits up to ~30 s for a booking it hasn't fetched before

async function pnrRoute(url, ctx, env = {}) {
  const pnr = (url.searchParams.get("pnr") || "").replace(/\D/g, "");
  if (!/^\d{10}$/.test(pnr)) throw new ApiError(400, "invalid_pnr", "A PNR has 10 digits.");
  // Keyed by a hash, so no PNR is stored in the clear, and only for the 5 minutes a copy is kept:
  // no 6-hour backup copy, as other answers have (personal: the app promises it isn't stored).
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`pnr|${pnr}`));
  const key = [...new Uint8Array(bytes)].slice(0, 16).map((b) => b.toString(16).padStart(2, "0")).join("");
  const fresh = url.searchParams.get("fresh") === "1";
  const ask = async () => ({ ...(await fetchPnr(pnr, Number(env.PNR_WAIT_MS) || PNR_WAIT_MS)), pnr: undefined }); // the copy doesn't name it
  const got = await cached(ctx, `pnr/${key}`, TTL.pnr, ask, { fresh, floorMs: 60000, keepStale: false });
  return { ...got, pnr };
}

async function fetchPnr(pnr, waitMs = PNR_WAIT_MS) {
  const headers = { "User-Agent": UA, Referer: "https://www.railyatri.in/pnr-status" };
  const slow = () => new ApiError(502, "upstream_unavailable", "PNR status is slow right now. Try again in a minute.");
  const deadline = Date.now() + waitMs;
  const left = () => deadline - Date.now();
  const page = async () => {
    const res = await getWithRetry(`https://www.railyatri.in/pnr-status/${pnr}`, { headers: { ...headers, Accept: "text/html" } }, { timeout: Math.max(3000, Math.min(12000, left())), retries: 0 });
    if (!res.ok) throw slow();
    return res.text();
  };
  // RailYatri only shows a booking it has already fetched from the railway. One it hasn't comes
  // back as a "please wait" page (which also carries their hidden "not found" text), and their
  // page then asks /get-status every few seconds until it's ready. So: read the page (instant
  // when it's ready), else ask the same way they do, with growing pauses, for up to ~24 s.
  let html = null;
  let read = null;
  let failed = 0;
  try {
    html = await page();
    read = extractPnr(html, pnr);
    if (read.data) return read.data;
  } catch (err) {
    failed++;
    log("warn", "pnr page failed", String(err && err.message)); // never the PNR itself
  }
  const pending = !read || read.reason === "no_booking"; // not fetched yet, as opposed to unreadable
  for (let wait = 1500; pending && left() > 2000; wait = Math.min(wait * 2, 6000)) {
    let ready = false;
    try {
      const res = await getWithRetry(
        `https://www.railyatri.in/get-status/${pnr}`,
        { headers: { ...headers, Accept: "application/json", "X-Requested-With": "XMLHttpRequest" } },
        { timeout: Math.max(2000, Math.min(10000, left())), retries: 0 }
      );
      ready = res.ok && (await res.json().catch(() => null))?.status === true;
    } catch {
      failed++;
    }
    if (ready) {
      try {
        html = await page();
        read = extractPnr(html, pnr);
        if (read.data) return read.data;
        if (read.reason !== "no_booking") break; // it's there but unreadable: say so below
      } catch (err) {
        failed++;
        log("warn", "pnr page failed", String(err && err.message));
      }
    }
    if (left() < wait + 1000) break;
    await new Promise((r) => setTimeout(r, wait));
  }
  if (!read && failed) throw slow(); // never reached RailYatri at all
  if (!read || read.reason === "no_booking" || /FLUSHED PNR|PNR NOT YET GENERATED/i.test(html || "")) throw new ApiError(404, "pnr_not_found", PNR_MISSING);
  // The page changed shape, or showed another booking. Log which fields broke (never the PNR), so
  // a change on their side shows up straight away, and show nothing rather than something wrong.
  log("warn", "pnr page unreadable", read.reason, `missing=${read.missing.join(",")}`, `conflicts=${read.conflicts.join(",")}`);
  throw new ApiError(502, "pnr_unreadable", "We couldn't read this booking just now. Your PNR is fine; try again later, or check it on IRCTC.");
}

/* ------------------------------------------------------------------ */
/* PNR extraction: deterministic, and independent of the page layout   */
/* ------------------------------------------------------------------ */
//
// RailYatri's PNR page is HTML made for people, and its markup can change any day. So nothing
// below depends on tags, classes or nesting:
//  1. The page becomes a flat list of its visible text, plus the links it carries.
//  2. Every field is found next to its label ("DAY OF BOARDING") and kept only if it passes a
//     strict check (a real calendar date, a 5-digit train number, a known class, a seat status).
//  3. Key fields also have a second, independent way in: a pattern near the booking, or the
//     page's own links. Where both find a value, they must agree.
//  4. A required field that's missing, or found two different ways, makes the page unreadable.
//     We'd rather say "couldn't read it" than show a wrong seat. Optional fields are dropped.
// The same page always reads the same way. tests/worker.test.mjs checks a real page plus
// reshaped copies of it (classes stripped, tags swapped, labels reworded, links gone).

const PNR_READER = 2; // bump when the rules change, so cached answers can be told apart

const decodeHtml = (s) =>
  String(s)
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, "&");

/** The page as people see it: visible text in reading order, and the links. */
function pageText(html) {
  const code = String(html).replace(/<(script|style|noscript|template|svg)\b[^>]*>[\s\S]*?<\/\1>/gi, " ");
  const body = code.replace(/<!--[\s\S]*?-->/g, " ");
  const hrefs = (s) => [...s.matchAll(/<a\b[^>]*?\bhref\s*=\s*["']([^"']+)["']/gi)].map((m) => decodeHtml(m[1]));
  const links = hrefs(body);
  // Links in commented-out parts of the page: never shown to anyone, so never trusted on their
  // own. Only seat data is read from them, and only where the visible page agrees.
  const hidden = hrefs([...code.matchAll(/<!--([\s\S]*?)-->/g)].map((m) => m[1]).join(" "));
  const tokens = body
    .split(/<[^>]*>/)
    .map((t) => decodeHtml(t).replace(/\s+/g, " ").trim())
    .filter(Boolean);
  return { tokens, links, hidden };
}

/** A label as written, reduced to its words: "PF# (TENTATIVE)" → "PF TENTATIVE", "Day of boarding:" → "DAY OF BOARDING". */
const labelOf = (t) =>
  t
    .toUpperCase()
    .replace(/[^A-Z0-9/ ]+/g, " ")
    .replace(/\s*\/\s*/g, "/")
    .replace(/\s+/g, " ")
    .trim();

const PNR_LABELS = {
  pnr: ["PNR NUMBER", "PNR NO", "PNR"],
  train: ["TRAIN NAME", "TRAIN NUMBER", "TRAIN NO", "TRAIN", "TRAIN NAME/NUMBER", "TRAIN NO/NAME"],
  from: ["FROM", "BOARDING FROM", "BOARDING STATION", "BOARDING POINT", "SOURCE", "FROM STATION"],
  to: ["TO", "DESTINATION", "RESERVATION UPTO", "UPTO", "TO STATION"],
  date: ["DAY OF BOARDING", "DATE OF BOARDING", "BOARDING DATE", "DATE OF JOURNEY", "JOURNEY DATE", "DOJ"],
  cls: ["CLASS", "TRAVEL CLASS", "JOURNEY CLASS"],
  platform: ["PF TENTATIVE", "PF", "PLATFORM", "PLATFORM NO", "PLATFORM TENTATIVE", "EXPECTED PLATFORM"],
  chart: ["CHART STATUS", "CHART"],
  duration: ["JOURNEY TIME", "DURATION", "TRAVEL TIME"],
  booking: ["BOOKING STATUS"],
  current: ["CURRENT STATUS"],
  seat: ["COACH/BERTH", "COACH BERTH", "COACH/SEAT", "SEAT/BERTH", "BERTH"],
};
const ANY_LABEL = new Set(Object.values(PNR_LABELS).flat());
const isLabel = (t) => ANY_LABEL.has(labelOf(t));

/* ---------- strict checks: each returns the value, or null ---------- */

const check = {
  pnr: (t) => (/^\d{3}\s?-?\d{3}\s?-?\d{4}$/.test(t) ? t.replace(/\D/g, "") : null),
  trainNo: (t) => (/^(?:train\s*(?:no\.?)?\s*)?(\d{5})(?!\d)/i.exec(t) || [])[1] || null,
  /** "KSR BENGALURU | SBC", "KSR Bengaluru (SBC)", "YESVANTPUR JN (BENGALURU) | YPR" */
  station(t) {
    // A name can carry its city in brackets: "YESVANTPUR JN (BENGALURU) | YPR"
    const m =
      /^([A-Za-z][A-Za-z0-9 .'&()-]*?)\s*\|\s*([A-Z]{1,5})$/.exec(t) || /^([A-Za-z][A-Za-z0-9 .'&-]*?)\s*\(\s*([A-Z]{1,5})\s*\)$/.exec(t);
    return m && !/[()]/.test(m[1].replace(/\([^()]*\)/g, "")) ? { code: m[2], name: m[1].trim() } : null;
  },
  /** "05:45 PM", "17:45" → "17:45" */
  time(t) {
    const m = /^(\d{1,2})[:.](\d{2})\s*([AP])?\.?\s*M?\.?$/i.exec(t);
    if (!m) return null;
    let hh = Number(m[1]);
    const mm = Number(m[2]);
    if (m[3]) {
      if (hh < 1 || hh > 12) return null;
      hh = (hh % 12) + (/p/i.test(m[3]) ? 12 : 0);
    }
    return hh < 24 && mm < 60 ? `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}` : null;
  },
  /** "14-11-2026", "14/11/2026", "14 Nov 2026", "2026-11-14" → "2026-11-14", only if that day exists */
  date(t) {
    const mon = { JAN: 1, FEB: 2, MAR: 3, APR: 4, MAY: 5, JUN: 6, JUL: 7, AUG: 8, SEP: 9, OCT: 10, NOV: 11, DEC: 12 };
    let y, m, d;
    let x;
    if ((x = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(t))) [d, m, y] = [x[1], x[2], x[3]].map(Number);
    else if ((x = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t))) [y, m, d] = [x[1], x[2], x[3]].map(Number);
    else if ((x = /^(?:[A-Za-z]{3,9},?\s+)?(\d{1,2})[-\s]([A-Za-z]{3})[A-Za-z]*[-\s,]+(\d{4})$/.exec(t))) [d, m, y] = [Number(x[1]), mon[x[2].toUpperCase()], Number(x[3])];
    else return null;
    if (!m || y < 2000 || y > 2100) return null;
    const dt = new Date(Date.UTC(y, m - 1, d));
    if (dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null; // 31-11 isn't a day
    return dt.toISOString().slice(0, 10);
  },
  /** "AC 3 Tier", "3A", "AC 3 Tier (3A)", "Sleeper Class" → "3A" */
  cls(t) {
    const code = /^(?:.*\()?\s*(1A|2A|3A|3E|EA|EC|EV|CC|FC|SL|2S)\s*\)?$/.exec(t.toUpperCase());
    if (code) return code[1];
    return CLASS_BY_NAME[t.toUpperCase().replace(/\s+/g, " ").trim()] || null;
  },
  platform: (t) => (/^(?:PF\s*)?(\d{1,2}[A-Z]?)$/i.exec(t.trim()) || [])[1]?.toUpperCase() || null,
  chart(t) {
    const u = t.toUpperCase();
    if (/NOT\s*(YET\s*)?PREPARED/.test(u)) return "not_prepared";
    if (/^(CHART\s*)?PREPARED$/.test(u)) return "prepared";
    return null;
  },
  /** One of a passenger's statuses: "Confirmed", "CNF/B3/59/LB", "RAC 12", "GNWL 45/WL 12", "B3/59". */
  status: (t) =>
    /^(CNF|CONFIRMED|CONFIRM|RAC|RLWL|GNWL|PQWL|TQWL|RSWL|RQWL|CKWL|NOSB|WL|W\/L|WAIT ?LIST(ED)?|CAN|CANCELLED|CANCELED|REGRET|RELEASED)\b/i.test(t) ||
    /^[A-Z]{1,2}\d{1,2}\s*[/,\s]\s*\d{1,3}\b/i.test(t)
      ? t
      : null,
};

/** "11H 55M", or "11H" then "55M" as two pieces of text → 715 */
function durationAt(tokens, k) {
  const one = /^(\d{1,2})\s*H(?:RS?|OURS?)?\s*(?:(\d{1,2})\s*M(?:INS?)?)?$/i.exec(tokens[k]);
  if (!one) return null;
  const next = !one[2] && /^(\d{1,2})\s*M(?:INS?)?$/i.exec(tokens[k + 1] || "");
  return Number(one[1]) * 60 + Number(one[2] || (next && next[1]) || 0);
}

/**
 * The first value after a field's label that passes its check, looking a few pieces of text
 * ahead and stopping at the next label. Searches from `start` (where the booking begins).
 */
function byLabel(tokens, start, field, test, span = 4) {
  const names = PNR_LABELS[field];
  for (let i = start; i < tokens.length; i++) {
    if (!names.includes(labelOf(tokens[i]))) continue;
    for (let k = i + 1; k <= i + span && k < tokens.length; k++) {
      if (isLabel(tokens[k])) break;
      const v = test(tokens[k], k);
      if (v != null) return { v, at: k };
    }
  }
  return null;
}

/** The first piece of text in the booking's stretch of the page that passes a check. */
function byPattern(tokens, start, test, from = start, window = 160) {
  for (let k = from; k < Math.min(tokens.length, start + window); k++) {
    if (isLabel(tokens[k])) continue;
    const v = test(tokens[k], k);
    if (v != null) return { v, at: k };
  }
  return null;
}

/** Two ways to one value: keep it if they agree (or only one found it); flag it if they don't. */
function settle(name, a, b, same, out) {
  const x = a?.v ?? null;
  const y = b?.v ?? null;
  if (x != null && y != null && !same(x, y)) out.conflicts.push(name);
  else if (x == null && y == null) out.missing.push(name);
  return x ?? y;
}
const eq = (a, b) => a === b;

const rowNo = (t) => {
  const m = /^(?:passenger\s*)?(\d{1,2})\s*[.):]?$/i.exec(t);
  return m ? Number(m[1]) : null;
};
const ROW_NOISE = 2; // unrelated bits of text (an ad, a note) a row may hold between its statuses
const ROW_GAP = 8; // how far past one passenger the next may start before the table counts as over

/**
 * Passengers, without relying on any list markup: rows numbered 1, 2, 3… each followed by up to
 * three statuses (booking, current, coach/berth). Starts after the table's headings when the page
 * has them, else where the booking starts. The numbering must run 1, 2, 3 without gaps, so a stray
 * number elsewhere ("2 minutes late") can't pass for a passenger.
 */
function passengersFrom(tokens, start) {
  let i = start;
  for (let k = start; k < Math.min(tokens.length, start + 200); k++) {
    if (PNR_LABELS.booking.includes(labelOf(tokens[k]))) {
      i = k + 1;
      break;
    }
  }
  const rows = [];
  let lastAt = i;
  for (let k = i; k < Math.min(tokens.length, i + 300); k++) {
    if (rows.length && k - lastAt > ROW_GAP) break; // the table has ended
    if (rowNo(tokens[k]) !== rows.length + 1) continue;
    const statuses = [];
    let noise = 0;
    let j = k + 1;
    for (; j < tokens.length && statuses.length < 3; j++) {
      const t = tokens[j];
      if (rowNo(t) != null || isLabel(t)) break; // the next row, or the next section
      if (check.status(t)) {
        statuses.push(t);
        lastAt = j;
        noise = 0;
      } else if (++noise > ROW_NOISE) break;
    }
    if (!statuses.length) continue; // a number, but not a passenger row
    const [booking, current, seat] = statuses.length === 1 ? [null, statuses[0], null] : statuses;
    rows.push(pnrPassenger(rows.length + 1, booking, current, seat));
    k = lastAt;
  }
  return rows;
}

/**
 * Read a booking out of a PNR page, for the PNR that was asked for.
 * Returns { data } when every required field reads cleanly, else { reason, missing, conflicts }.
 */
function extractPnr(html, askedPnr) {
  const { tokens, links, hidden } = pageText(html);
  const out = { missing: [], conflicts: [] };

  // Where the booking starts: the PNR itself on the page. A different PNR there means a different
  // booking, and no PNR at all means this isn't a booking page.
  const shown = byLabel(tokens, 0, "pnr", check.pnr, 3);
  const at = tokens.findIndex((t) => check.pnr(t) === askedPnr);
  if (shown && shown.v !== askedPnr) return { reason: "other_pnr", missing: [], conflicts: ["pnr"] };
  if (at < 0) {
    const none = tokens.some((t) => /FLUSHED PNR|PNR NOT YET GENERATED|INVALID PNR|PNR NO\.? IS NOT VALID/i.test(t));
    return { reason: none ? "no_booking" : "unreadable", missing: ["pnr"], conflicts: [] };
  }
  const start = Math.max(0, (shown?.at ?? at) - 2);

  // Train: by its label, and from the page's own timetable or live-status link.
  const trainL = byLabel(tokens, start, "train", check.trainNo, 3);
  const slug = links.map((l) => /\/(?:time-table|live-train-status|train-schedule)\/(\d{5})-([a-z0-9-]+?)(?:--([a-z]{1,5})-to-([a-z]{1,5}))?(?:[?#/]|$)/i.exec(l)).find(Boolean);
  const no = settle("train", trainL, slug ? { v: slug[1] } : null, eq, out);
  let name = null;
  if (trainL) {
    const own = tokens[trainL.at].replace(/^\D*\d{5}/, "");
    const next = tokens[trainL.at + 1];
    const raw = own.replace(/[\s‐-―-]/g, "") ? own : next && !isLabel(next) && !check.station(next) && /[A-Za-z]{3}/.test(next) ? next : "";
    name = raw.replace(/^[\s‐-―:-]+/, "").replace(/\s+/g, " ").trim() || null;
  }

  // Stations: by label, and as the first two "NAME | CODE" pieces of the booking. Both must agree.
  const fromL = byLabel(tokens, start, "from", check.station, 3);
  const toL = byLabel(tokens, start, "to", check.station, 3);
  const first = byPattern(tokens, start, check.station);
  const second = first && byPattern(tokens, start, (t) => {
    const s = check.station(t);
    return s && s.code !== first.v.code ? s : null;
  }, first.at + 1);
  const sameCode = (a, b) => a.code === b.code;
  const from = settle("from", fromL, first, sameCode, out);
  const to = settle("to", toL, second, sameCode, out);
  if (from && to && from.code === to.code) out.conflicts.push("to");

  // Times sit just after each station.
  const timeAfter = (st) => st && byPattern(tokens, start, check.time, st.at + 1, st.at - start + 4)?.v;
  const depTime = timeAfter(fromL || first);
  const arrTime = timeAfter(toL || second);

  // Day you board: by label, and as the only date in the booking.
  const dateL = byLabel(tokens, start, "date", check.date, 3);
  const dates = [...new Set(tokens.slice(start, start + 160).map((t) => check.date(t)).filter(Boolean))];
  const boardDate = settle("date", dateL, dates.length === 1 ? { v: dates[0] } : null, eq, out);

  // Optional: kept only when they read cleanly; dropped (never guessed) when two ways disagree.
  const dropped = [];
  const absent = [];
  const opt = (field, a, b, same = eq) => {
    const x = a?.v ?? null;
    const y = b?.v ?? null;
    if (x != null && y != null && !same(x, y)) return void dropped.push(field), null;
    if (x == null && y == null) absent.push(field);
    return x ?? y;
  };
  const clsL = byLabel(tokens, start, "cls", check.cls, 2);
  const cls = opt("cls", clsL, byPattern(tokens, start, (t) => (CLASS_BY_NAME[t.toUpperCase().replace(/\s+/g, " ")] ? check.cls(t) : null)));
  const className = clsL ? tokens[clsL.at] : null;
  const chart = opt("chart", byLabel(tokens, start, "chart", check.chart, 2), byPattern(tokens, start, (t) => (/CHART/i.test(t) ? check.chart(t.replace(/CHART\s*/i, "")) : null)));
  const platform = opt("platform", byLabel(tokens, start, "platform", check.platform, 2), null);
  const journeyMin = opt("duration", byLabel(tokens, start, "duration", (_, k) => durationAt(tokens, k), 2), null);

  const passengers = passengersFrom(tokens, start);
  if (!passengers.length) out.missing.push("passengers");
  // Berth type (lower, upper…) two ways: the seat data some versions of the page carry in a link
  // (used only for a passenger whose coach and berth there match what the page shows), and the
  // standard berth numbering of the coach. Kept when they agree or only one knows; left out when
  // they disagree.
  const linked = linkedSeats([...links, ...hidden]);
  passengers.forEach((p, i) => {
    if (!p.coach || !p.berth) return;
    const l = linked.length === passengers.length ? linked[i] : null;
    const fromData = l && l.coach === p.coach && l.berth === p.berth && BERTH_TYPES[l.type] ? BERTH_TYPES[l.type] : null;
    const fromLayout = berthByLayout(cls, Number(p.berth));
    const shown = p.berthType; // written on the page itself, e.g. "CNF/B3/59/UB"
    const all = [shown, fromData, fromLayout].filter(Boolean);
    p.berthType = all.length && all.every((x) => x === all[0]) ? all[0] : null;
    p.berthFrom = p.berthType ? (shown || fromData ? "railway" : "layout") : null;
  });

  const required = ["train", "from", "to", "date", "passengers"];
  const bad = [...out.missing, ...out.conflicts].filter((f) => required.includes(f));
  if (bad.length) return { reason: "unreadable", missing: out.missing, conflicts: out.conflicts };

  const count = (k) => passengers.filter((p) => p.kind === k).length;
  const overall =
    count("confirmed") === passengers.length ? "confirmed"
    : count("cancelled") === passengers.length ? "cancelled"
    : count("waitlist") ? "waitlist"
    : count("rac") ? "rac"
    : count("confirmed") ? "partly"
    : "unknown";
  const tidy = (s) => ({ code: s.code, name: pnrStationName(s.name) });

  return {
    data: {
      kind: "pnr",
      pnr: askedPnr,
      no,
      name,
      boardDate,
      from: { ...tidy(from), time: depTime || null },
      to: { ...tidy(to), time: arrTime || null },
      journeyMin: journeyMin ?? null,
      cls: cls || null,
      className,
      platform: platform || null,
      chart: chart || null,
      overall,
      passengers,
      source: "RailYatri",
      read: { by: PNR_READER, dropped, missing: absent },
      status: {},
    },
  };
}

/** "KSR BENGALURU" → "KSR Bengaluru" */
function pnrStationName(name) {
  return name
    .toLowerCase()
    .replace(/\b[a-z]/g, (c) => c.toUpperCase())
    .replace(/\b(Ksr|Mgr|Csmt|Ltt|Hs|Ii|Iii)\b/g, (w) => w.toUpperCase());
}

/** One passenger, from how the page reads: "Confirmed" + "B3/59", "CNF/B3/59/LB", "RAC 12", "GNWL 45/WL 12". */
// Standard berth numbering, repeating every bay: 3A and Sleeper have 8 berths a bay (6 in the
// main bay, 2 on the side), 2A has 6 (4 + 2), First AC numbers lower then upper.
const BERTH_LAYOUTS = {
  "3A": ["LB", "MB", "UB", "LB", "MB", "UB", "SL", "SU"],
  SL: ["LB", "MB", "UB", "LB", "MB", "UB", "SL", "SU"],
  "2A": ["LB", "UB", "LB", "UB", "SL", "SU"],
  "1A": ["LB", "UB"],
};
const berthByLayout = (cls, n) => (BERTH_LAYOUTS[cls] && n > 0 && n <= 90 ? BERTH_TYPES[BERTH_LAYOUTS[cls][(n - 1) % BERTH_LAYOUTS[cls].length]] : null);

/**
 * Seats as data, from a link that carries passenger_details[][…] fields: one entry per passenger,
 * in order, each { coach, berth, type } read from current_status_details ("B3/59") and berth ("UB").
 */
function linkedSeats(links) {
  const link = links.find((l) => /passenger_details/.test(l) && l.includes("?"));
  if (!link) return [];
  let q;
  try {
    q = new URLSearchParams(link.slice(link.indexOf("?") + 1));
  } catch {
    return [];
  }
  const seats = q.getAll("passenger_details[][current_status_details]");
  const types = q.getAll("passenger_details[][berth]");
  return seats.map((s, i) => {
    const m = /^([A-Z]{1,2}\d{1,2})\s*\/\s*(\d{1,3})$/.exec(String(s).trim().toUpperCase());
    return { coach: m ? m[1] : null, berth: m ? m[2] : null, type: String(types[i] || "").trim().toUpperCase() };
  });
}

function pnrPassenger(n, booking, current, seatText) {
  const cur = String(current || "").toUpperCase();
  const seat = /\b([A-Z]{1,2}\d{1,2})\s*[/,\s]\s*(\d{1,3})(?:\s*[/,\s]\s*([A-Z]{2}))?\b/.exec(`${cur} ${String(seatText || "").toUpperCase()}`);
  let kind = "unknown";
  if (/CAN/.test(cur)) kind = "cancelled";
  else if (/RAC/.test(cur)) kind = "rac";
  else if (/WL|WAIT/.test(cur)) kind = "waitlist";
  else if (/CNF|CONFIRM/.test(cur) || seat) kind = "confirmed";
  const position = kind === "rac" || kind === "waitlist" ? Number((cur.match(/\d+/g) || []).pop()) || null : null;
  return {
    n,
    kind,
    booking: String(booking || "").trim() || null,
    current: String(current || "").trim() || null,
    coach: seat ? seat[1] : null,
    berth: seat ? seat[2] : null,
    berthType: (seat && BERTH_TYPES[seat[3]]) || null,
    berthFrom: null,
    position,
  };
}
export { extractPnr };
export { parseErailOrder, parseConfirmTktOrder, parseEtrainOrder, confirmTktData, coachConsensus, mergeStops };


/* ------------------------------------------------------------------ */
/* /s/t/12723/2026-12-07/NDLS  and  /s/f/6E6254/2026-12-07              */
/* A share link: live status for link previews, then the app            */
/* ------------------------------------------------------------------ */

const SITE_DEFAULT = "https://trackapp.dev/";
const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const shareTime = (iso, tz) => (iso ? new Intl.DateTimeFormat("en-GB", { timeZone: tz || "Asia/Kolkata", hour: "numeric", minute: "2-digit", hour12: true }).format(new Date(iso)).replace(/\s?am$/i, " AM").replace(/\s?pm$/i, " PM") : "");
const minWords = (m) => (m >= 60 ? `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ""}` : `${m} min`);
const lateWords = (m) => (m == null ? "" : Math.abs(m) < 5 ? "on time" : `${minWords(Math.abs(m))} ${m > 0 ? "late" : "early"}`); // nothing reported is never "on time"
const comma = (t) => (t ? `, ${t}` : "");

/* The app's own rule for a flight's times (js/util.js), so a preview never says what the app doesn't.
   A copy, since this file is deployed on its own: tests/arrival.test.mjs checks the two agree. */

/** Touchdown to gate, by the source's own estimates or timetable, in ms. Null when it gives none. */
function taxiIn(times) {
  for (const k of ["est", "sched"]) {
    const ms = Date.parse(times?.in?.[k] || "") - Date.parse(times?.on?.[k] || "");
    if (ms >= 0 && ms < 3600000) return ms;
  }
  return null;
}

/**
 * A flight's arrival as every screen shows it. Touching down and reaching the gate are two times,
 * and the timetable is for the gate, so:
 *   time   at the gate wherever that's known (at: "gate"), else touchdown (at: "runway")
 *   lands  touchdown on its own, when it's known
 *   delay  how late `time` is. A touchdown can only be called late: before the timetable's gate
 *          time it isn't "early", as nobody has said how long the taxi in is
 *   due    landed, and not yet reported at the gate, so `time` is an estimate (soft)
 * In the air the plane's live speed comes first, then the airline's estimate, then the timetable.
 */
export function flightArrival(f) {
  const ph = f?.status?.phase;
  const a = f?.arrival || {};
  const t = f?.times || {};
  const soft = ph !== "landed" && !!(a.liveEta || a.revised);
  const runway = (lands) => {
    const r = reportedTime(f, a.sched, lands, null);
    return { ...r, delay: r.delay > 0 ? r.delay : null, soft, at: "runway", lands };
  };
  if (ph === "air" && a.liveEta) {
    const taxi = taxiIn(t);
    if (taxi == null) return runway(a.liveEta);
    return { ...reportedTime(f, a.sched, new Date(Date.parse(a.liveEta) + taxi).toISOString(), null), soft, at: "gate", lands: a.liveEta };
  }
  if (ph === "landed") {
    const down = a.runway || t.on?.actual || null;
    const gate = t.in?.actual || t.in?.est || (a.revised && a.revised !== down ? a.revised : null) || (a.actual && a.actual !== down ? a.actual : null);
    if (!gate && down) return runway(down);
    // Down but still taxiing: its gate time is only what's expected
    const due = !!t.in?.est && !t.in.actual;
    return { ...reportedTime(f, a.sched, gate, f?.status?.delayArr), soft: due, due, at: "gate", lands: down };
  }
  return { ...reportedTime(f, a.sched, a.revised || null, f?.status?.delayArr), soft, at: "gate", lands: ph === "air" ? t.on?.est || null : null };
}

/** The same for the departure: its time, how late that is, and whether anyone has said so. */
function flightDeparture(f) {
  const d = f?.departure || {};
  return reportedTime(f, d.sched, d.revised || (f?.status?.phase !== "pre" && d.actual) || null, f?.status?.delayDep);
}

/** known: someone has reported on this time. Without that it's the timetable, and never "on time". */
function reportedTime(f, sched, moved, said) {
  const time = moved || sched || null;
  const known = f?.status?.reported !== false && !!time && (!!moved || Number.isFinite(said));
  const delay = !known ? null : moved && sched ? Math.round((Date.parse(moved) - Date.parse(sched)) / 60000) : Number.isFinite(said) ? said : null;
  return { time, delay, known };
}

/** The words a preview shows for a trip, from its live status (never a paid lookup). */
export function shareWords(kind, data, stop, now = Date.now()) {
  if (kind === "f") {
    const d = data.departure || {};
    const a = data.arrival || {};
    const from = d.city || d.name || d.code;
    const to = a.city || a.name || a.code;
    const title = `${data.number} ${from} → ${to}`;
    const ph = data.status?.phase;
    let line;
    if (ph === "cancelled") line = "Cancelled.";
    else if (ph === "diverted") line = `Diverted: not landing in ${to} as planned.`;
    else {
      const out = flightDeparture(data);
      const inn = flightArrival(data);
      const when = shareTime(inn.time, a.tz);
      const late = Math.abs(inn.delay ?? 0) >= 5 ? `, ${lateWords(inn.delay)}` : "";
      const gone = Date.parse(inn.time) < now; // a time that has gone by isn't a forecast
      if (ph === "air" && gone) line = `Due in ${to} now. Its landing hasn't been reported yet.`;
      else if (ph === "air") line = inn.at === "gate" ? `In the air. At the gate in ${to} about ${when}${late}.` : `In the air, landing in ${to} about ${when}${late}.`;
      else if (ph === "landed" && inn.due) line = `Landed in ${to}. At the gate about ${when}${late}${a.belt ? `. Bags on belt ${a.belt}` : ""}.`;
      else if (ph === "landed") line = `${inn.at === "gate" ? "Arrived" : "Landed"} in ${to} at ${when}${late}${a.belt ? `. Bags on belt ${a.belt}` : ""}.`;
      else line = `Departs ${from} ${shareTime(out.time, d.tz)}${comma(out.known ? lateWords(out.delay) : "")}${d.gate ? `, gate ${d.gate}` : ""}. Arrives ${when}.`;
    }
    return { title, line };
  }
  const halts = (data.stops || []).filter((x) => x.halts);
  const mine = halts.find((x) => x.code === stop) || halts.at(-1);
  const title = `${data.number} ${data.name || ""}`.trim();
  const ph = data.status?.phase;
  let line;
  const only = /runs only on ([A-Z, ]+)/i.exec(data.status?.message || "")?.[1];
  if (ph === "not_started" && only) line = `Doesn't run on this day, only on ${titleCase(only.replace(/\s*,\s*/g, ", ").trim())}.`;
  else if (ph === "not_started") line = `Leaves ${halts[0]?.name} at ${shareTime(halts[0]?.sched?.dep)}${halts[0]?.platform ? `, platform ${halts[0].platform}` : ""}.${/cancel/i.test(data.status.message || "") ? " The railway's notice speaks of a cancellation." : ""}`;
  else if (ph === "arrived") line = `Reached ${halts.at(-1)?.name}${comma(lateWords(halts.at(-1)?.delay?.arr ?? data.status?.delayMin))}.`;
  else {
    const at = data.position?.stationName;
    const eta = mine && !mine.passed ? mine.expected?.arr || mine.sched?.arr : null;
    line = `Running${lateWords(data.status?.delayMin) ? ` ${lateWords(data.status?.delayMin)}` : ""}${at ? `, near ${at}` : ""}.${!eta ? "" : Date.parse(eta) < now ? ` Due at ${mine.name} now, not reported yet.` : ` Reaches ${mine.name} about ${shareTime(eta)}${mine.platform ? `, platform ${mine.platform}` : ""}.`}`;
  }
  return { title, line };
}

/**
 * Link previews (WhatsApp, iMessage, Slack, Telegram...) fetch a link themselves, with their
 * own user agent. They get the page with the trip's live words. A person tapping the link
 * gets a plain redirect to the app's own address instead: on Android, a link into an installed
 * web app's address opens the app, and a server redirect from a tap counts; a page that
 * redirects with script doesn't. Anything that isn't a browser is treated as a preview.
 */
const PREVIEW_BOTS = /facebookexternalhit|facebot|twitterbot|whatsapp|telegrambot|slackbot|slack-imgproxy|discordbot|linkedinbot|skypeuripreview|pinterest|redditbot|applebot|iframely|embedly|google-pagerenderer|googlebot|bingbot|duckduckbot|yandex|vkshare|mastodon|bluesky|cardyb|snapchat|line\/|kakaotalk|viber|bot\b|crawler|spider|preview/i;
export const isPreviewBot = (ua) => !/Mozilla\//.test(ua || "") || PREVIEW_BOTS.test(ua || "");

async function sharePage(url, env, ctx, request) {
  const [, , kind, rawNo, date, rawStop] = url.pathname.split("/");
  const no = String(rawNo || "").toUpperCase();
  const stop = rawStop && /^[A-Z]{1,5}$/i.test(rawStop) ? rawStop.toUpperCase() : null;
  const okKind = kind === "t" ? /^\d{5}$/.test(no) : kind === "f" ? FLIGHT_NO.test(no) : false;
  if (!okKind || !/^\d{4}-\d{2}-\d{2}$/.test(date || "")) throw new ApiError(404, "not_found", "Unknown share link.");
  const site = (env.SITE_URL || SITE_DEFAULT).replace(/\/?$/, "/");
  const app = `${site}?${new URLSearchParams({ m: kind === "t" ? "train" : "flight", no, d: date, ...(stop ? { s: stop } : {}) })}`;
  if (!isPreviewBot(request.headers.get("User-Agent"))) {
    return new Response(null, { status: 302, headers: { Location: app, "Cache-Control": "private, no-store", Vary: "User-Agent", "Referrer-Policy": "no-referrer" } });
  }
  // Live words where the free sources cover the date; else just the trip
  let words = { title: kind === "t" ? `Train ${no}` : `Flight ${no.replace(/^([A-Z0-9]{2})/, "$1 ")}`, line: "Follow it live on Track." };
  const today = istToday();
  const inWindow = kind === "t" ? date >= addDays(today, -RUN_BACK) && date <= today : date >= addDays(today, -2) && date <= addDays(today, 2);
  if (inWindow) {
    try {
      const q = new URL(`https://share.local/api/${kind === "t" ? "train" : "flight"}?no=${no}&date=${date}`);
      const data = kind === "t" ? await trainRoute(q, ctx) : await flightRoute(q, env, ctx, request, { freeOnly: true });
      if (!data.status?.servedStale) words = shareWords(kind, data, stop); // an old copy says nothing about now
    } catch {
      /* the plain words stand */
    }
  }
  const image = `${site}share-${kind === "t" ? "train" : "flight"}.jpg`;
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(words.title)} · Track</title>
<meta name="description" content="${esc(words.line)}">
<meta property="og:type" content="website"><meta property="og:site_name" content="Track">
<meta property="og:title" content="${esc(words.title)}"><meta property="og:description" content="${esc(words.line)} Live on Track.">
<meta property="og:url" content="${esc(app)}"><meta property="og:image" content="${esc(image)}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${esc(words.title)}"><meta name="twitter:description" content="${esc(words.line)}"><meta name="twitter:image" content="${esc(image)}">
<meta http-equiv="refresh" content="0; url=${esc(app)}">
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f2f5f8;font:16px/1.5 system-ui,sans-serif;color:#0b1220}a{display:block;max-width:340px;margin:24px;padding:24px;border-radius:24px;background:#fff;color:inherit;text-decoration:none;box-shadow:0 8px 24px #0b122012}b{display:block;font-size:20px;letter-spacing:-.02em}@media(prefers-color-scheme:dark){body{background:#04060d;color:#f3f5f9}a{background:#0f1520;box-shadow:none}}</style>
</head><body><a href="${esc(app)}"><b>${esc(words.title)}</b>${esc(words.line)}<br><br>Open on Track →</a><script>location.replace(${JSON.stringify(app).replace(/</g, "\\u003c")})</script></body></html>`;
  return new Response(html, { status: 200, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, max-age=60", Vary: "User-Agent", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer" } });
}


/* ------------------------------------------------------------------ */
/* Short links for journeys and trips: POST/GET /api/short             */
/* ------------------------------------------------------------------ */

const SHORT = { maxBytes: 8 * 1024, maxItems: 20, maxString: 300, maxDepth: 6, perDay: 30, ttlDays: 400, idLen: 7, allPerDay: 150 }; // (allPerDay: three writes a link, so flights always have room to be counted)
const SHORT_KINDS = ["journey", "trip"];
// Personal details: the client must strip these; the server refuses rather than strips.
const SHORT_FORBIDDEN = new Set(["pnr", "bookingcode", "booking", "passengers", "notes"]);
const BASE62 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

/** 7 characters of base62 from crypto random (rejection sampling, so no modulo bias). */
export function shortId() {
  let out = "";
  while (out.length < SHORT.idLen) {
    for (const b of crypto.getRandomValues(new Uint8Array(16))) {
      if (b < 248 && out.length < SHORT.idLen) out += BASE62[b % 62];
    }
  }
  return out;
}

/** Throws a 400 naming the problem if `data` isn't acceptable. Nothing is stripped or fixed. */
export function checkShortData(value, depth = 0) {
  const bad = (m) => new ApiError(400, "bad_request", m);
  if (depth > SHORT.maxDepth) throw bad("The shared data is nested too deeply.");
  if (value === null || typeof value === "boolean") return;
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw bad("Numbers must be finite.");
    return;
  }
  if (typeof value === "string") {
    if (/(^|\D)\d{10}(\D|$)/.test(value)) throw bad("A 10-digit number (a PNR or a phone number) can't be put in a share link.");
    if (value.length > SHORT.maxString) throw bad(`Text is limited to ${SHORT.maxString} characters.`);
    return;
  }
  if (Array.isArray(value)) {
    if (value.length > SHORT.maxItems) throw bad(`At most ${SHORT.maxItems} legs or trips can be shared.`);
    for (const v of value) checkShortData(v, depth + 1);
    return;
  }
  if (typeof value === "object") {
    const keys = Object.keys(value);
    if (keys.length > 50) throw bad("Too many fields.");
    for (const k of keys) {
      if (SHORT_FORBIDDEN.has(k.toLowerCase()) || /^(pnr|booking|passenger|note|seat|coach|berth)/.test(k.toLowerCase().replace(/[^a-z]/g, ""))) throw bad(`Personal details ("${k}") can't be put in a share link. Remove them before sending.`);
      if (k.length > SHORT.maxString) throw bad("A field name is too long.");
      checkShortData(value[k], depth + 1);
    }
    return;
  }
  throw bad("The shared data must be plain JSON.");
}

/** A body up to `max` bytes, read no further than that: the length a sender declares can be a lie. */
async function bodyText(request, max, tooBig) {
  if (Number(request.headers.get("Content-Length")) > max) throw tooBig;
  if (!request.body) return "";
  const reader = request.body.getReader();
  const parts = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      reader.cancel().catch(() => {});
      throw tooBig;
    }
    parts.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const p of parts) (all.set(p, at), (at += p.byteLength));
  return new TextDecoder().decode(all);
}

/** A record from the store: null when there's none, a clear "try again" when the store can't be read. */
async function stored(kv, key) {
  let text;
  try {
    text = await kv.get(key);
  } catch {
    throw new ApiError(503, "store_unavailable", "Shared links can't be read right now. Try again shortly.");
  }
  try {
    return JSON.parse(text || "null");
  } catch {
    return null;
  }
}

const sha = async (text) => {
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
  return btoa(String.fromCharCode(...hash)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
const secretKey = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(24)))).replace(/\+/g, "-").replace(/\//g, "_");

// Links a visitor makes are counted one after another here, so a burst can't all read the same count
const shortLine = inLine();

async function shortRoute(request, url, env, cors) {
  const kv = env.QUOTA;
  if (!kv || typeof kv.get !== "function" || typeof kv.put !== "function")
    throw new ApiError(503, "short_links_off", "Short links aren't switched on here. The long link still works.");
  const site = (env.SITE_URL || SITE_DEFAULT).replace(/\/?$/, "/");

  if (request.method === "GET") {
    const id = url.searchParams.get("id") || "";
    const notFound = new ApiError(404, "not_found", "This link has expired or never existed.");
    if (!/^[0-9A-Za-z]{7}$/.test(id)) throw notFound;
    const rec = await stored(kv, `short/${id}`);
    if (!rec || !SHORT_KINDS.includes(rec.kind)) throw notFound;
    const res = reply({ kind: rec.kind, data: rec.data, created: rec.created }, 200, cors, 0, env);
    if (res.status === 200) res.headers.set("Cache-Control", "public, max-age=300");
    return res;
  }

  // POST: at most 8 KB
  const text = await bodyText(request, SHORT.maxBytes, new ApiError(413, "too_large", "That's too big to share as a short link (8 KB at most)."));
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    throw new ApiError(400, "bad_request", "The body must be JSON.");
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new ApiError(400, "bad_request", "The body must be an object.");
  // Taking a link back: only the phone that made it holds its key
  if (body.end === true) {
    if (!/^[0-9A-Za-z]{7}$/.test(body.id || "") || !/^[A-Za-z0-9_-]{32}$/.test(body.key || "")) throw new ApiError(400, "bad_request", "id and key are needed.");
    const rec = await stored(kv, `short/${body.id}`);
    if (!rec) return reply({ ok: true }, 200, cors, 0, env); // already gone
    if (!rec.key || rec.key !== (await sha(body.key))) throw new ApiError(403, "not_yours", "This link was made on another phone.");
    await kv.delete(`short/${body.id}`);
    return reply({ ok: true }, 200, cors, 0, env);
  }
  if (!SHORT_KINDS.includes(body.kind)) throw new ApiError(400, "bad_request", 'kind must be "journey" or "trip".');
  if (!body.data || typeof body.data !== "object" || Array.isArray(body.data)) throw new ApiError(400, "bad_request", "data must be an object.");
  checkShortData(body.data);

  // At most 30 new links a day per visitor
  const vk = await visitorKey(request, env);
  const rateKey = vk ? vk.replace(/^visitor\//, "shortrate/") : null;
  const count = async () => {
    const made = Number(await kv.get(rateKey)) || 0;
    if (made >= SHORT.perDay) throw new ApiError(429, "short_limit", `You've made ${SHORT.perDay} short links today, which is the daily limit. Try again tomorrow, or share the long link.`);
    await putSoon(kv, rateKey, String(made + 1), { expirationTtl: 2 * 86400 });
  };
  if (rateKey) await shortLine(count);
  await shortLine(async () => {
    const all = `shortall/${istToday()}`;
    const made = Number(await kv.get(all)) || 0;
    if (made >= SHORT.allPerDay) throw new ApiError(429, "short_limit", "No more short links can be made today. The long link still works.");
    await putSoon(kv, all, String(made + 1), { expirationTtl: 2 * 86400 });
  });

  let id = null;
  for (let i = 0; i < 6 && !id; i++) {
    const tryId = shortId();
    if ((await kv.get(`short/${tryId}`)) === null) id = tryId;
  }
  if (!id) throw new ApiError(503, "try_again", "Couldn't make a link just now. Try again.");
  const now = Date.now();
  const key = secretKey();
  await kv.put(`short/${id}`, JSON.stringify({ kind: body.kind, data: body.data, created: new Date(now).toISOString(), key: await sha(key) }), { expirationTtl: SHORT.ttlDays * 86400 });
  return reply({ id, key, url: `${site}j/${id}`, expires: new Date(now + SHORT.ttlDays * 86400e3).toISOString() }, 201, cors, 0, env);
}

/* ------------------------------------------------------------------ */
/* Family following: POST/GET /api/ride (js/ride.js)                   */
/* ------------------------------------------------------------------ */

// Free KV allows about 1,000 writes a day, so a phone's updates are spaced out here as well
const RIDE = { maxBytes: 12 * 1024, maxSeen: 130, gapMs: 4 * 60000, ttlSec: 3 * 86400, newPerDay: 6, writesPerDay: 150 };
const rideLine = inLine();
const rideWrites = new Map(); // visitor and day → updates sent, in this Worker's memory: counting them in the store would double them

/** Only what's asked for is kept: a train, a day, station codes and times. Never a position. */
function cleanRide(b, now) {
  const bad = (m) => new ApiError(400, "bad_request", m);
  if (!/^\d{5}$/.test(b.no || "")) throw bad("no must be a 5-digit train number.");
  const day = /^\d{4}-\d{2}-\d{2}$/.test(b.date || "") ? Date.parse(`${b.date}T00:00:00+05:30`) : NaN;
  if (!(day > now - 6 * 86400e3 && day < now + 86400e3)) throw bad("date must be a run that's on now.");
  const time = (v) => {
    const t = typeof v === "string" && v.length <= 35 ? Date.parse(v) : NaN;
    if (!(t >= day - 3600e3 && t <= now + 600e3)) throw bad("A time is missing or outside the run.");
    return new Date(t).toISOString();
  };
  const code = (v) => {
    if (typeof v !== "string" || !/^[A-Z]{1,6}$/.test(v)) throw bad("A station code isn't right.");
    return v;
  };
  if (!Array.isArray(b.seen) || b.seen.length > RIDE.maxSeen) throw bad("seen must be a list of stations.");
  const seen = b.seen.map((x) => {
    if (!x?.arr && !x?.dep) throw bad("A station has no time.");
    return { code: code(x.code), ...(x.arr ? { arr: time(x.arr) } : {}), ...(x.dep ? { dep: time(x.dep) } : {}) };
  });
  return { no: b.no, date: b.date, seen, arr: b.arr ? { code: code(b.arr.code), at: time(b.arr.at) } : null };
}

async function rideRoute(request, url, env, cors) {
  const kv = env.QUOTA;
  if (!kv?.get || !kv?.put) throw new ApiError(503, "ride_off", "Family following isn't switched on here.");
  const read = async (id) => {
    const rec = await stored(kv, `ride/${id}`);
    return rec?.ended ? null : rec;
  };
  if (request.method === "GET") {
    const id = url.searchParams.get("id") || "";
    const rec = /^[A-Za-z0-9_-]{22}$/.test(id) ? await read(id) : null;
    if (!rec) throw new ApiError(404, "not_found", "Nothing has been shared here yet, or it was turned off.");
    return reply(rec, 200, cors, 0, env);
  }
  const text = await bodyText(request, RIDE.maxBytes, new ApiError(413, "too_large", "That's too big."));
  let b = null;
  try {
    b = JSON.parse(text);
  } catch {
    /* refused below */
  }
  if (!b || typeof b !== "object" || !/^[A-Za-z0-9_-]{32}$/.test(b.key || "")) throw new ApiError(400, "bad_request", "The body must be JSON with a key.");
  // The link's code is worked out from the key, so having the link doesn't let anyone write
  const id = (await sha(b.key)).slice(0, 22);
  if (b.end === true) {
    // Only a ride that's there uses up a delete (a day has only so many). If deleting fails, its
    // times are written over instead: stopping always stops.
    if (await read(id)) await kv.delete(`ride/${id}`).catch(() => kv.put(`ride/${id}`, JSON.stringify({ ended: true }), { expirationTtl: RIDE.ttlSec }));
    return reply({ ok: true }, 200, cors, 0, env);
  }
  const now = Date.now();
  const ride = cleanRide(b, now);
  const was = await read(id);
  if (was && now - Date.parse(was.updated) < RIDE.gapMs && !(ride.arr && !was.arr)) throw new ApiError(429, "too_soon", "Updated a moment ago. Try again in a few minutes.");
  const rk = (await visitorKey(request, env))?.replace(/^visitor\//, "riderate/");
  if (rk) {
    if (rideWrites.size > 2000) rideWrites.clear();
    const sent = (rideWrites.get(rk) || 0) + 1;
    if (sent > RIDE.writesPerDay) throw new ApiError(429, "ride_limit", "That's a lot of updates for one day. Try again tomorrow.");
    rideWrites.set(rk, sent);
  }
  if (!was && rk)
    await rideLine(async () => {
      const made = Number(await kv.get(rk)) || 0;
      if (made >= RIDE.newPerDay) throw new ApiError(429, "ride_limit", `You can share ${RIDE.newPerDay} trips a day. Try again tomorrow.`);
      await putSoon(kv, rk, String(made + 1), { expirationTtl: 2 * 86400 });
    });
  await kv.put(`ride/${id}`, JSON.stringify({ ...ride, updated: new Date(now).toISOString() }), { expirationTtl: RIDE.ttlSec });
  return reply({ ok: true }, 200, cors, 0, env);
}
