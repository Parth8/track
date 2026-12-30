// What the browser suites share: the app with recorded answers behind the real Worker code, a page
// on any device, and the design rules, held in every state a test reaches.

import { createRequire } from "node:module";
import { readFileSync, writeFileSync } from "node:fs";
import worker from "../worker/worker.js";
import { fidsAnswer, flightAnswer, MemoryKV } from "./fids.mjs";

export const require = createRequire(import.meta.url);
export const { chromium } = require("playwright");
export const SITE = process.env.SITE || "http://localhost:8765/";
export const API = "https://journey-api.8parthaggarwal1999.workers.dev";
export const fixture = (n) => JSON.parse(readFileSync(new URL(`./fixtures/${n}`, import.meta.url), "utf8"));
export const FIXTURES = { "NDLS-HWH": "between-ndls-hwh.json", "KCG-AP": "between-kcg-ap.json", "MYS-KCG": "between-mys-kcg.json", "KCG-SBC": "between-kcg-sbc.json" };

export const istToday = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
export const addDays = (iso, n) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

// The FlightAware answers are for 19 Nov 2026: every timestamp moved so that day is today.
export function faDay(name) {
  const shift = Date.parse(`${istToday()}T00:00:00Z`) - Date.parse("2026-11-19T00:00:00Z");
  return JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8").replace(/"(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z)"/g, (_, iso) => JSON.stringify(new Date(Date.parse(iso) + shift).toISOString().replace(".000Z", "Z"))));
}

// Workers runtime stand-ins
export const store = new Map();
globalThis.caches = {
  default: {
    match: async (r) => (store.has(r.url) ? new Response(store.get(r.url).b, { headers: store.get(r.url).h }) : undefined),
    put: async (r, res) => store.set(r.url, { b: await res.text(), h: Object.fromEntries(res.headers) }),
  },
};
export const SEAT_FIXTURES = { "2A": "seats-12306-2a.json", "3A": "seats-12306-3a.json", "1A": "seats-12627-3a.json" };
export const seat = { calls: 0 }; // how many times seats were asked for
// Seat answers are recorded ones, moved to the asked-for date (then weekly) so they always line up.
export function seatAnswer(u) {
  seat.calls++;
  const [, , , , , date, , , cls] = u.pathname.split("/");
  if (!SEAT_FIXTURES[cls]) return { success: true, error: "Class does not exist in this train for this Train route", seat_availibility: [] };
  const body = fixture(SEAT_FIXTURES[cls]);
  body.seat_availibility.forEach((row, k) => {
    const [y, m, d] = addDays(date, k * 7).split("-");
    row.availablity_date = `${+d}-${+m}-${y}`;
  });
  return body;
}
export const upstream = async (url) => {
  const u = new URL(url);
  // A plane: VT-IIK's identity (hexdb), its photo (Planespotters) and its own FlightAware page, moved to today
  if (u.hostname === "hexdb.io") return new Response(u.pathname.startsWith("/reg-hex") ? "80149A" : JSON.stringify({ ModeS: "80149A", Registration: "VT-IIK", Manufacturer: "Airbus", ICAOTypeCode: "A20N", Type: "A320 251NSL", RegisteredOwners: "IndiGo", OperatorFlagCode: "IGO" }));
  if (u.hostname === "api.planespotters.net") return new Response(JSON.stringify({ photos: [{ thumbnail_large: { src: "https://t.plnspttrs.net/15888/1917602_50ec0958dd_280.jpg" }, link: "https://www.planespotters.net/photo/1917602", photographer: "Mohit Purswani" }] }));
  if (u.hostname === "www.flightaware.com" && u.pathname === "/live/flight/VTIIK") {
    const shift = (Date.parse(`${istToday()}T00:00:00Z`) - Date.parse("2026-11-19T00:00:00Z")) / 1000;
    return new Response(rec("fa-page-tail.html").replace(/"(scheduled|estimated|actual|timestamp)":(\d{10})/g, (_, k, v) => `"${k}":${Number(v) + shift}`));
  }
  // FlightAware: 6E 6254 and the plane flying in, hand-built from FlightAware's numbers, moved to today
  if (u.hostname === "aeroapi.flightaware.com") return new Response(JSON.stringify(faDay(u.pathname.includes("IGO724") ? "aeroapi-6e724.json" : "aeroapi-6e6254.json")), { headers: { "Content-Type": "application/json" } });
  if (u.hostname.includes("aerodatabox") && /\/airports\/iata\/(IXC|HYD)$/.test(u.pathname)) {
    const ixc = u.pathname.endsWith("IXC");
    return new Response(JSON.stringify({ iata: ixc ? "IXC" : "HYD", shortName: ixc ? "Chandigarh" : "Rajiv Gandhi Intl", municipalityName: ixc ? "Chandigarh" : "Hyderabad", timeZone: "Asia/Kolkata", location: ixc ? { lat: 30.67, lon: 76.79 } : { lat: 17.24, lon: 78.43 } }));
  }
  // No live fixes in these tests: a live landing time is worked out on the real clock, which would
  // make the results depend on the time of day. The airline's estimates stand in.
  if (u.hostname.includes("adsb")) return new Response(JSON.stringify({ ac: [] }));
  // AeroDataBox with nothing heard from the airline about 6E 6254: "Unknown", and its own model's guess
  const unknown = /\/flights\/number\/6E6254\/(\d{4}-\d{2}-\d{2})/.exec(u.pathname);
  if (unknown) {
    const at = (iso) => ({ utc: iso.replace("T", " ").slice(0, 16) + "Z", local: iso });
    const ap = (ixc) => ({ iata: ixc ? "IXC" : "HYD", shortName: ixc ? "Chandigarh" : "Rajiv Gandhi Intl", municipalityName: ixc ? "Chandigarh" : "Hyderabad", timeZone: "Asia/Kolkata", location: ixc ? { lat: 30.67, lon: 76.79 } : { lat: 17.24, lon: 78.43 } });
    const d = unknown[1];
    return new Response(JSON.stringify([{ number: "6E 6254", status: "Unknown", lastUpdatedUtc: "2026-01-05 12:37Z", airline: { name: "IndiGo", iata: "6E" }, departure: { airport: ap(true), scheduledTime: at(`${d}T17:00:00Z`) }, arrival: { airport: ap(false), scheduledTime: at(`${d}T19:30:00Z`), predictedTime: at(`${d}T19:33:00Z`) }, aircraft: { model: "Airbus A320 NEO" } }]));
  }
  if (u.hostname.includes("aerodatabox")) return fidsAnswer(url) || flightAnswer(url) || new Response(null, { status: 204 });
  if (u.hostname === "sa.railyatri.in") return new Response(JSON.stringify(seatAnswer(u)), { headers: { "Content-Type": "application/json" } });
  // Recorded answers for 12786 from every source the coach guide reads
  if (u.hostname === "www.railyatri.in" && u.pathname.startsWith("/live-train-status/")) return new Response('<script id="__NEXT_DATA__">{"buildId":"TEST"}</script>');
  if (u.hostname === "www.railyatri.in" && u.pathname.startsWith("/_next/data/")) return new Response(rec("railyatri-tt-12786.json"));
  if (u.hostname === "www.railyatri.in") return pnrAnswer(u);
  if (u.hostname === "erail.in") return new Response(rec("erail-12786.txt"));
  if (u.hostname === "www.confirmtkt.com") return new Response(rec("confirmtkt-12786.html"));
  if (u.hostname === "etrain.info") return new Response(rec("etrain-12786.html"));
  const key = `${u.searchParams.get("from")}-${u.searchParams.get("to")}`;
  if (key.startsWith("PURI")) return new Response("down", { status: 503 });
  const body = FIXTURES[key] ? fixture(FIXTURES[key]) : { success: true, train_between_stations: [], alternate_trains: [] };
  return new Response(JSON.stringify(body), { headers: { "Content-Type": "application/json" } });
};

// PNR 1234567890 is a recorded booking (12786 SBC → KCG, 3A, one passenger in B3/59), moved to
// 3 days from now; PNR 1234567891 is the same booking with two passengers, one still waitlisted.
export const PNR_PAGE = readFileSync(new URL("./fixtures/pnr-sbc-kcg.html", import.meta.url), "utf8");
export const rec = (n) => readFileSync(new URL(`./fixtures/${n}`, import.meta.url), "utf8");
export const PNR_PENDING = readFileSync(new URL("./fixtures/pnr-pending.html", import.meta.url), "utf8");
export function pnrAnswer(u) {
  const pnr = u.pathname.split("/").pop();
  const known = pnr.startsWith("123456789");
  if (u.pathname.startsWith("/get-status/")) return new Response(JSON.stringify({ status: known }), { headers: { "Content-Type": "application/json" } });
  if (!known) return new Response(PNR_PENDING, { headers: { "Content-Type": "text/html" } }); // RailYatri's "please wait" page
  const [y, m, d] = addDays(istToday(), 3).split("-");
  let html = PNR_PAGE.replace("14-11-2026", `${d}-${m}-${y}`).replaceAll("1234567890", pnr); // the page shows the PNR asked for
  if (pnr === "1234567891") {
    const li = (n, b, c, s) => `<li class="PNRPasList"><span class="paxListCount">${n}.</span><div><p class="statusType">${b}</p></div><div><p class="statusType">${c}</p></div><div><p class="statusType">${s}</p></div></li>`;
    html = html.replace(/<ul class="pasListUL">[\s\S]*?<\/ul>/, `<ul class="pasListUL">${li(1, "Confirmed", "Confirmed", "B3/59")}${li(2, "GNWL 12/WL 8", "WL 4", "")}</ul>`);
  }
  return new Response(html, { headers: { "Content-Type": "text/html" } });
}

// Flight search is switched on (key + KV store) unless a test says otherwise.
export const QUOTA = new MemoryKV();
export async function callWorker(url, origin, env = {}, ip = "10.0.0.1", post = null) {
  const real = globalThis.fetch;
  globalThis.fetch = upstream;
  try {
    // each test page calls from its own address, so the Worker's rate limit never trips across tests
    return await worker.fetch(new Request(url, { headers: { Origin: origin, "CF-Connecting-IP": ip }, ...(post ? { method: "POST", body: post } : {}) }), { ALLOWED_ORIGINS: origin, ADB_KEY: "test", QUOTA, ...env }, { waitUntil() {} });
  } finally {
    globalThis.fetch = real;
  }
}

export const results = [];
// ONLY="some words" runs just the tests whose names contain them
export const ONLY = process.env.ONLY || "";
let current = "";
let nth = 0;
export async function test(name, fn) {
  if (ONLY && !name.includes(ONLY)) return;
  // SHARD=1/4 runs every fourth test, to split the suite across processes (the last always runs)
  if (process.env.SHARD && !name.startsWith("design rules hold in every state")) {
    const [i, n] = process.env.SHARD.split("/").map(Number);
    if (nth++ % n !== i - 1) return;
  }
  current = name;
  try {
    await fn();
    results.push(["ok", name]);
    console.log(`ok - ${name}`);
  } catch (err) {
    results.push(["not ok", name]);
    console.log(`not ok - ${name}\n  ${String(err.stack || err).split("\n").slice(0, 9).join("\n  ")}`);
  }
}

export const browser = await chromium.launch();
let pages = 0;
/** A finger pulling a sheet down by its handle: touch events, as a phone sends them. */
export async function swipeDown(p, sel, dy = 220) {
  await p.evaluate(
    async ([sel, dy]) => {
      const el = document.querySelector(sel);
      const r = el.getBoundingClientRect();
      const x = r.left + r.width / 2;
      const y = r.top + r.height / 2;
      const t = (yy) => new Touch({ identifier: 1, target: el, clientX: x, clientY: yy });
      el.dispatchEvent(new TouchEvent("touchstart", { touches: [t(y)], bubbles: true, cancelable: true }));
      for (let i = 1; i <= 8; i++) {
        el.dispatchEvent(new TouchEvent("touchmove", { touches: [t(y + (dy * i) / 8)], bubbles: true, cancelable: true }));
        await new Promise((ok) => setTimeout(ok, 16));
      }
      el.dispatchEvent(new TouchEvent("touchend", { touches: [], bubbles: true, cancelable: true }));
    },
    [sel, dy]
  );
}

// UA=... runs the whole suite as another device (an iPhone), in its look
export async function page({ width = 390, height = 844, dark = !!process.env.DARK, locale = "en-IN", env = {}, userAgent = process.env.UA, timezoneId } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, isMobile: true, hasTouch: true, colorScheme: dark ? "dark" : "light", locale, ...(timezoneId ? { timezoneId } : {}), ...(userAgent ? { userAgent } : {}) });
  const origin = new URL(SITE).origin;
  const ip = `10.1.${Math.floor(++pages / 250)}.${pages % 250}`;
  await ctx.route(`${API}/**`, async (route) => {
    const url = route.request().url();
    if (url.includes("/api/train") || url.includes("/api/weather") || (url.includes("/api/flight?") && !env.flightStatus))
      return route.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify({ error: "not_found", message: "Not in this test." }) });
    const { flightStatus, ...workerEnv } = env;
    const res = await callWorker(url, origin, workerEnv, ip, url.includes("/api/ride") && route.request().method() === "POST" ? route.request().postData() : null);
    route.fulfill({ status: res.status, headers: Object.fromEntries(res.headers), body: await res.text() });
  });
  const p = await ctx.newPage();
  p.errors = [];
  p.on("pageerror", (e) => p.errors.push(e.message));
  return p;
}
// COVER=file records every class drawn on screen across the run, to find components no test shows
export const covered = new Set();
export const cover = async (p) => {
  if (!process.env.COVER) return;
  const seen = await p
    .evaluate(() => {
      const out = new Set();
      for (const e of document.querySelectorAll("body *")) {
        const r = e.getBoundingClientRect();
        // (a straight chart line has no height but is drawn; an empty link stretched over its card
        // by ::after is drawn as the card)
        if (!r.width && !r.height) {
          const a = getComputedStyle(e, "::after");
          if (!(a.content !== "none" && a.position === "absolute" && e.parentElement?.offsetWidth)) continue;
        }
        for (const c of e.classList) out.add(c);
      }
      return [...out];
    })
    .catch(() => []);
  for (const c of seen) covered.add(c);
};
// Every state any test settles on is held to the design rules, not just the screens one test
// lists: a component only seen mid-flow (a sheet's second step, a live run, an error) counts too.
// Breaks are gathered and reported by the last test. SHOTS=dir also saves a crop of each
// component the first time it's drawn, to look at by eye.
export const breaks = new Map();
export const shotOf = new Set();
let shotN = 0;
export const auditState = async (p) => {
  if (p.isClosed()) return;
  // Measure what a person sees once things stop moving: let running animations and transitions
  // end first (a looping one, like a breathing dot, never does, so it's left out; 1.5s at most)
  // (two frames in a row with nothing moving: a transition that starts a frame later is waited for too)
  await p
    .evaluate(async () => {
      const moving = () => document.getAnimations().filter((a) => a.playState === "running" && a.effect?.getComputedTiming().iterations !== Infinity);
      const frame = () => new Promise((r) => requestAnimationFrame(() => r()));
      const until = performance.now() + 1500;
      let still = 0;
      while (still < 2 && performance.now() < until) {
        const m = moving();
        if (m.length) {
          still = 0;
          await Promise.race([Promise.all(m.map((a) => a.finished.catch(() => {}))), new Promise((r) => setTimeout(r, until - performance.now()))]);
        } else still++;
        await frame();
      }
    })
    .catch(() => {});
  for (const b of await designAudit(p, current.slice(0, 48)).catch(() => [])) {
    const key = b.slice(b.indexOf(": ") + 2);
    if (!breaks.has(key)) {
      breaks.set(key, b);
      // BREAKS=1 prints each break as it's found, to debug one test alone
      if (process.env.BREAKS) console.log(`  break: ${b}`);
    }
  }
  if (!process.env.SHOTS) return;
  const fresh = await p
    .evaluate((seen) => {
      const out = [];
      for (const e of document.querySelectorAll("body *")) {
        if (e instanceof SVGElement) continue;
        const c = [...e.classList].find((k) => !seen.includes(k));
        if (!c) continue;
        const r = e.getBoundingClientRect();
        if (r.width < 20 || r.height < 16 || r.bottom < 0 || r.top > innerHeight || getComputedStyle(e).visibility === "hidden") continue;
        seen.push(...e.classList);
        out.push({ c, x: Math.max(0, r.left - 6), y: Math.max(0, r.top - 6), width: Math.min(r.width + 12, innerWidth), height: Math.min(r.height + 12, innerHeight - Math.max(0, r.top - 6)) });
      }
      return out;
    }, [...shotOf])
    .catch(() => []);
  for (const f of fresh) {
    shotOf.add(f.c);
    if (f.height < 8) continue;
    await p.screenshot({ path: `${process.env.SHOTS}/c${String(++shotN).padStart(4, "0")}-${f.c}.png`, clip: { x: f.x, y: f.y, width: f.width, height: f.height } }).catch(() => {});
  }
};
export const settle = async (p, ms = 350) => (await p.waitForTimeout(ms), await cover(p), await auditState(p));
// ...and whenever a test waits for something to appear or is about to tap it, so every component a
// test touches is checked in the state a person sees, even where the test never settles.
// (skipped only when nothing on the page changed since the last look, never on a timer)
export const lastLook = new WeakMap();
export const lookNow = async (p) => {
  if (!p || p.isClosed()) return;
  const sig = await p.evaluate(() => `${location.href}|${document.getElementsByTagName("*").length}|${document.body?.textContent.length}|${document.querySelectorAll("dialog[open], [hidden]").length}`).catch(() => "");
  if (!sig || lastLook.get(p) === sig) return;
  lastLook.set(p, sig);
  await cover(p);
  await auditState(p);
};
{
  const ctx = await browser.newContext();
  const proto = Object.getPrototypeOf((await ctx.newPage()).locator("body"));
  await ctx.close();
  const reads = ["textContent", "innerText", "isVisible", "isHidden", "getAttribute", "count", "boundingBox", "inputValue", "isDisabled", "isChecked", "evaluate"].map((n) => [n, "after"]);
  for (const [name, when] of [["waitFor", "after"], ["click", "before"], ["tap", "before"], ["fill", "before"], ["check", "before"], ...reads]) {
    const real = proto[name];
    proto[name] = async function (...args) {
      if (when === "before") await lookNow(this.page()).catch(() => {});
      const out = await real.apply(this, args);
      if (when === "after") await lookNow(this.page()).catch(() => {});
      return out;
    };
  }
  const pageProto = Object.getPrototypeOf(await (await browser.newContext()).newPage());
  for (const name of ["waitForSelector", "waitForFunction", "waitForURL"]) {
    const real = pageProto[name];
    pageProto[name] = async function (...args) {
      const out = await real.apply(this, args);
      await lookNow(this).catch(() => {});
      return out;
    };
  }
}
// The station list loads the first time a station field is used.
export async function focusStations(p, field = "#st-from") {
  await p.locator(field).waitFor({ state: "visible" });
  await p.locator(field).focus();
  await p.waitForSelector(`${field}-list .st-opt`);
}
export const params = (p) => Object.fromEntries(new URL(p.url()).searchParams);
export async function pick(p, field, text) {
  await p.locator(field).fill(text);
  await settle(p);
  await p.keyboard.press("Enter");
  await settle(p);
}


// The design guide (docs/DESIGN.md) as checks, on every screen and sheet: tappable capsules are the
// pill component; a status is a tag, not a capsule; main buttons show what they do; heights are
// the tokens; targets are 44px; nested corners run parallel; no text under 12px.
/** Neighbouring cards as drawn: one corner, one left edge, an even gap; a tile's own lines together. */
export const cardAudit = (p, where) =>
  p.evaluate((where) => {
    const bad = [];
    const root = [...document.querySelectorAll("dialog[open]")].at(-1) || [...document.querySelectorAll("[id^=view-]")].find((v) => v.offsetHeight > 60);
    if (!root) return [];
    const card = (e) => {
      const s = getComputedStyle(e);
      const r = parseFloat(s.borderTopLeftRadius);
      const edged = s.boxShadow !== "none" || (parseFloat(s.borderTopWidth) > 0 && !/, 0\)$/.test(s.borderTopColor));
        return edged && e.offsetWidth > 120 && e.offsetHeight > 40 && r > 0 && r < e.offsetHeight / 2 - 1; // rows inside one card have no edge of their own
    };
    for (const e of root.querySelectorAll("*")) {
      if (!(e instanceof HTMLElement) || !e.checkVisibility()) continue;
      const kids = [...e.children].filter((k) => k instanceof HTMLElement && k.offsetHeight);
      for (let i = 1; i < kids.length; i++) {
        const [a, b] = [kids[i - 1], kids[i]];
        if (!card(a) || !card(b) || a.matches(".tl-row")) continue; // (a timeline's stops are joined on purpose)
          if (a.getAnimations().length || b.getAnimations().length) continue; // still settling into place
        const [ra, rb] = [a.getBoundingClientRect(), b.getBoundingClientRect()];
        const [ca, cb] = [a, b].map((k) => getComputedStyle(k).borderTopLeftRadius);
        if (ca !== cb) bad.push(`${where}: .${a.className} corner ${ca} beside .${b.className} ${cb}`);
        if (rb.top < ra.bottom) continue;
        const gap = +(rb.top - ra.bottom).toFixed(1);
        if (![8, 12, 16, 24].some((v) => Math.abs(v - gap) < 1)) bad.push(`${where}: ${gap}px between .${a.className} and .${b.className}`);
        if (Math.abs(ra.left - rb.left) > 1 && !/ /.test(getComputedStyle(e).gridTemplateColumns)) bad.push(`${where}: .${a.className} and .${b.className} start at different edges`);
      }
    }
    for (const t of root.querySelectorAll(".kn-tile")) {
      const kids = [...t.children].filter((k) => k.offsetHeight).map((k) => k.getBoundingClientRect());
      for (let i = 1; i < kids.length; i++) if (kids[i].top - kids[i - 1].bottom > 10) bad.push(`${where}: a tile's lines are ${Math.round(kids[i].top - kids[i - 1].bottom)}px apart`);
    }
    return [...new Set(bad)];
  }, where);

export async function designAudit(p, where) {
  if (new URL(p.url()).origin !== new URL(SITE).origin) return [];
  return [...(await designRules(p, where)), ...(await cardAudit(p, where))];
}
async function designRules(p, where) {
  // (a short link lands on the live site: that release was checked when it shipped, this copy is what's being checked)
  if (new URL(p.url()).origin !== new URL(SITE).origin) return [];
  return p.evaluate((where) => {
    const out = [];
    const seen = new Set();
    const add = (rule, e, extra = "") => {
      const name = `${e.tagName.toLowerCase()}.${String(e.className?.baseVal ?? e.className).trim().split(/\s+/).slice(0, 2).join(".")}`;
      const key = `${rule}|${name}`;
      if (seen.has(key)) return;
      seen.add(key);
      out.push(`${where}: ${rule}: ${name} "${(e.getAttribute("aria-label") || e.textContent || "").trim().replace(/\s+/g, " ").slice(0, 28)}" ${extra}`);
    };
    const shown = (e) => {
      const r = e.getBoundingClientRect();
      if (!r.width || !r.height) return false;
      if (e.closest("[hidden], [aria-hidden='true'], .sr-only, template")) return false;
      const cs = getComputedStyle(e);
      return cs.visibility !== "hidden" && cs.display !== "none" && +cs.opacity > 0.05;
    };
    const tappable = (e) => e.matches("button, a[href], [role=button], [role=radio], [role=tab], summary");
    const inSentence = (e) => e.tagName === "A" && getComputedStyle(e).display === "inline";
    const grown = (e, side) => {
      // a pseudo-element that grows the target (absolutely placed, negative insets)
      let best = 0;
      for (const pe of ["::before", "::after"]) {
        const c = getComputedStyle(e, pe);
        if (c.content === "none" || c.position !== "absolute") continue;
        const a = side === "h" ? -(parseFloat(c.top) || 0) - (parseFloat(c.bottom) || 0) : -(parseFloat(c.left) || 0) - (parseFloat(c.right) || 0);
        best = Math.max(best, a);
      }
      return best;
    };
    const twoLines = (e) => { const g = document.createRange(); g.selectNodeContents(e); const y = new Set([...g.getClientRects()].filter((q) => q.width > 1 && q.height > 8).map((q) => Math.round(q.top))); return y.size > 1; };
    const painted = (e) => { const c = getComputedStyle(e); return c.backgroundColor !== "rgba(0, 0, 0, 0)" || c.borderTopWidth !== "0px" || c.boxShadow !== "none"; };
    // The radius as drawn: 999px on a 44px box is a 22px curve (a capsule in a capsule is
    // concentric by construction)
    const rad = (e) => { const r = e.getBoundingClientRect(); return Math.min(parseFloat(getComputedStyle(e).borderTopLeftRadius) || 0, r.height / 2, r.width / 2); };
    // docs/DESIGN.md, "Lines": what you touch has the control line, a card has the hairline
    const probe = document.body.appendChild(Object.assign(document.createElement("i"), { style: "position:fixed;color:var(--control);background:var(--card)" }));
    const { color: CONTROL, backgroundColor: CARD } = getComputedStyle(probe);
    probe.remove();
    // Words that were never meant to be read: a value that wasn't there, or the bits around it.
    // Checked everywhere on the page, in what's shown and in what a screen reader says.
    const DEAD = /\b(null|undefined|NaN)\b|\[object |Invalid Date|\$\{|Infinity/;
    const LOOSE = /^[·,;:]\s|\s[·,;:]$|·\s*·|,\s*,|\(\s*\)|\s\.$|\s's\b/;
    // docs/DESIGN.md, "Type": a heading (20 and up) is 800, 17 is 700, anything smaller is read (400) or acted on (700)
    const shapes = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = shapes.nextNode(); n; n = shapes.nextNode()) {
      const e = n.parentElement;
      if (!n.data.trim() || !document.querySelector("main") || !shown(e) || e.closest("svg, script, style, .face, .ampm, .display, .maplibregl-map")) continue;
      const { fontSize, fontWeight } = getComputedStyle(e);
      const size = (parseFloat(fontSize) * 16) / parseFloat(getComputedStyle(document.documentElement).fontSize); // as it is at the usual text size
      if (!(size >= 19.5 ? ["800"] : size >= 16.5 ? ["700"] : ["400", "700"]).includes(fontWeight)) add("off the type scale", e, `(${(e.parentElement?.className?.baseVal ?? e.parentElement?.className) || e.parentElement?.tagName}) `+`${size}px at ${fontWeight}`);
    }
    const words = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = words.nextNode(); n; n = words.nextNode()) if (DEAD.test(n.data) && !n.parentElement.closest("script, style, template")) add("dead text", n.parentElement, `"${n.data.trim().slice(0, 40)}"`);
    for (const e of document.querySelectorAll("body *")) {
      for (const a of ["aria-label", "title", "alt", "placeholder", "href", "src"]) if (DEAD.test(e.getAttribute(a) || "")) add("dead text", e, `${a}="${e.getAttribute(a).slice(0, 60)}"`);
      // (a line of its own: a block's words together, so a separator between two parts is fine)
      if (e.matches("p, h1, h2, h3, li, dd, dt, small, button, summary") && !e.querySelector("p, li, h1, h2, h3, div") && shown(e)) {
        const t = e.innerText.replace(/\s+/g, " ").trim();
        if (t && LOOSE.test(t)) add("loose separator", e, `"${t.slice(0, 60)}"`);
      }
    }
    // The page never scrolls sideways
    if (document.documentElement.scrollWidth > innerWidth + 1) add("page wider than the screen", document.body, `${document.documentElement.scrollWidth} in ${innerWidth}`);
    for (const e of document.querySelectorAll("body *")) {
      if (!shown(e)) continue;
      // Sizes as laid out, not as a press or an entrance happens to scale them this frame
      const b = e.getBoundingClientRect();
      const r = e instanceof HTMLElement && e.offsetWidth ? { left: b.left, top: b.top, right: b.left + e.offsetWidth, bottom: b.top + e.offsetHeight, width: e.offsetWidth, height: e.offsetHeight } : b;
      const cs = getComputedStyle(e);
      // No text under 12px (svg text included)
      const ownText = [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
      if (ownText && parseFloat(cs.fontSize) < 11.5) add("text under 12px", e, `${cs.fontSize} in .${String(e.parentElement?.className?.baseVal ?? e.parentElement?.className ?? "").split(" ")[0]}`);
      if (e instanceof SVGElement) continue;
      const line = cs.boxShadow !== "none" || cs.borderTopWidth !== "0px";
      // (a field inside a bigger one, on ink, or being typed in has that one's look)
      if (e.matches("input:not([type=file], [type=date], [type=checkbox], [type=range], .omni-input, .jf-input, .ask-input, .df-native), textarea, select") && !e.closest(".tell, .me-card") && document.activeElement !== e && e.getAttribute("aria-invalid") !== "true" && cs.borderTopColor !== CONTROL) add("a field without the control line", e, cs.borderTopColor);
      if (cs.backgroundColor === CARD && !line && getComputedStyle(e.parentElement).boxShadow === "none" && ((tappable(e) && r.height <= 56 && !e.matches(".segmented *, .mode-switch *")) || (rad(e) >= 23 && r.width > 200 && r.height > 56))) add("on the card colour with no line round it", e);
      const capsule = rad(e) >= r.height / 2 - 1 && r.width > r.height + 4 && r.height >= 16 && r.height <= 56;
      const pill = getComputedStyle(e).getPropertyValue("--pill-h").trim();
      // The close cross hidden on touch (a 1px box for screen readers) is deliberate
      if (r.width <= 2 && r.height <= 2) continue;
      if (tappable(e) && !inSentence(e)) {
        // A tappable capsule is the pill component
        // (a main button, a segment or a tab is its own component, whatever its look's shape)
        // ...and a small button is a capsule: a tag's corner says "read me", not "tap me"
        if (e.matches("button, a") && r.height > 0 && r.height <= 36 && e.textContent.trim() && painted(e) && parseFloat(cs.borderTopLeftRadius) < r.height / 2 - 1 && parseFloat(cs.borderTopLeftRadius) <= 6) add("a small button with a tag's corner", e, cs.borderTopLeftRadius);
        if (capsule && painted(e) && !pill && !e.matches(".island, .island *, .cta, .tell-save, .segmented > *, .ms-tab, .tab")) add("capsule not on the pill component", e, `${Math.round(r.height)}px`);
        // Heights from the tokens (or a row or card, 44 and up; or a label that needed a second line)
        const hgt = Math.round(r.height);
        if (painted(e) && hgt < 44 && ![24, 36].includes(hgt) && !e.matches(".df-day, .df-wk") && !twoLines(e)) add("height off the tokens", e, `${hgt}px`);
        // 44px targets, grown invisibly when the drawing is smaller
        const hh = r.height + grown(e, "h");
        const ww = r.width + grown(e, "w");
        // (a chart's columns tile the strip edge to edge at its full height: their width is the data's)
        if ((hh < 43.5 || ww < 43.5) && !e.matches(".df-day, .sr-only, .skip") && !(e.matches(".hist-col") && hh >= 43.5)) add("target under 44px", e, `${Math.round(ww)}x${Math.round(hh)}`);
        // Main buttons show what they do (a dismissal shows nothing)
        if (e.matches(".cta") && !e.querySelector("svg, .spinner") && !/^(cancel|not now|close|no thanks|dismiss|don't ask)/i.test(e.textContent.trim())) add("main button without an icon", e);
        if (e.matches(".cta") && Math.round(r.height) !== 52 && !e.matches(".small")) add("main button not 52px", e, `${Math.round(r.height)}px`);
        const floats = (x) => { for (let a = x; a && a !== document.body; a = a.parentElement) if (["fixed", "sticky"].includes(getComputedStyle(a).position)) return true; return false; };
        // Nothing you tap pokes out of its own card or sheet (a control placed in a card's corner that
        // lost its place ends up half outside it)
        const card = e.parentElement?.closest(".card, dialog, .bubble-panel, .x-list");
        if (card && !floats(e)) {
          const cr2 = card.getBoundingClientRect();
          // (a scrolling strip inside the card clips what's beyond its edge: that's scrolled, not out)
          let clipped = false;
          for (let a = e.parentElement; a && a !== card; a = a.parentElement) if (getComputedStyle(a).overflowX !== "visible") clipped = true;
          // (and only where it can be seen: content still being revealed by an opening fold is
          // clipped away, so something else is on top at its centre)
          const [qx, qy] = [(b.left + b.right) / 2, (b.top + b.bottom) / 2];
          const onTop = qx >= 0 && qy >= 0 && qx <= innerWidth && qy <= innerHeight && ((t) => !!t && (t === e || e.contains(t)))(document.elementFromPoint(qx, qy));
          if (!clipped && onTop && (b.left < cr2.left - 2 || b.right > cr2.right + 2 || b.top < cr2.top - 2 || b.bottom > cr2.bottom + 2))
            add("outside its card", e, `[${Math.round(b.left)}, ${Math.round(b.right)}] × [${Math.round(b.top)}, ${Math.round(b.bottom)}] in .${String(card.className).split(" ").join(".")} [${Math.round(cr2.left)}, ${Math.round(cr2.right)}] × [${Math.round(cr2.top)}, ${Math.round(cr2.bottom)}]`);
        }
        // Nothing you tap sits on top of the words around it (in its own card, sheet or row). Not
        // counted: a bar or toast that floats over the page by design (fixed or sticky), something
        // on top of the control (an open list over a form), and a layer hidden wholly behind a
        // control by design (a trip card over its swipe-to-delete)
        const box = e.parentElement?.closest("dialog, section, article, li, .card, .bubble-panel, .x-list, header");
        if (box && !floats(e)) {
          const walker = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
          for (let n = walker.nextNode(); n; n = walker.nextNode()) {
            if (!n.textContent.trim() || e.contains(n) || n.parentElement.closest("[hidden], .sr-only, svg") || n.parentElement.contains(e)) continue;
            // (text in a closed fold is laid out but clipped away: not there to cover)
            const fold = n.parentElement.closest("details:not([open])");
            if (fold && !n.parentElement.closest("summary")) continue;
            // Only where the text can be seen: inside every clipping box around it
            let cl = -Infinity, ct = -Infinity, cr = Infinity, cb = Infinity;
            for (let a = n.parentElement; a && a !== document.body; a = a.parentElement) {
              const cs = getComputedStyle(a);
              if (cs.overflowX !== "visible" || cs.overflowY !== "visible") {
                const ar = a.getBoundingClientRect();
                cl = Math.max(cl, ar.left), ct = Math.max(ct, ar.top), cr = Math.min(cr, ar.right), cb = Math.min(cb, ar.bottom);
              }
            }
            if (floats(n.parentElement)) continue;
            const pr = n.parentElement.getBoundingClientRect();
            if (pr.left >= b.left - 1 && pr.right <= b.right + 1 && pr.top >= b.top - 1 && pr.bottom <= b.bottom + 1) continue;
            const rg = document.createRange();
            rg.selectNodeContents(n);
            const hit = [...rg.getClientRects()].some((q) => {
              const [x0, x1, y0, y1] = [Math.max(q.left, b.left, cl), Math.min(q.right, b.right, cr), Math.max(q.top, b.top, ct), Math.min(q.bottom, b.bottom, cb)];
              if (!q.width || x1 - x0 <= 2 || y1 - y0 <= 2) return false;
              // ...and only where the control is what's on top there
              const [px, py] = [(x0 + x1) / 2, (y0 + y1) / 2];
              if (px < 0 || py < 0 || px > innerWidth || py > innerHeight) return false;
              const top = document.elementFromPoint(px, py);
              return !!top && (e === top || e.contains(top));
            });
            if (hit && shown(n.parentElement)) {
              add("covers text", e, `over "${n.textContent.trim().slice(0, 24)}"`);
              break;
            }
          }
        }
        // A label keeps its air: 12px or more at a text end, and an icon or face at an end sits
        // concentric with it, (height - icon) / 2. A label is never cut off.
        // (a box drawn around it: a fill or a border all round, not a row's divider)
        const boxed = (() => { const c = getComputedStyle(e); return c.backgroundColor !== "rgba(0, 0, 0, 0)" || (c.borderLeftWidth !== "0px" && c.borderTopWidth !== "0px") || c.boxShadow !== "none"; })();
        if (boxed && r.height >= 24 && e.textContent.trim()) {
          const bits = [];
          const walk = (n) => {
            for (const c of n.childNodes) {
              if (c.nodeType === 3 && c.textContent.trim()) {
                const rg = document.createRange();
                rg.selectNodeContents(c);
                // A label cut with "…" on purpose is measured where it's clipped
                let cl = -Infinity, cr = Infinity;
                for (let a = c.parentElement; a && a !== e.parentElement; a = a.parentElement) {
                  if (getComputedStyle(a).overflowX !== "visible") { const ar = a.getBoundingClientRect(); cl = Math.max(cl, ar.left); cr = Math.min(cr, ar.right); }
                }
                for (const q of rg.getClientRects()) if (q.width) bits.push({ l: Math.max(q.left, cl), r: Math.min(q.right, cr), w: q.width, h: q.height, icon: false });
              } else if (c.nodeType === 1 && shown(c) && getComputedStyle(c).position !== "absolute") {
                if (c.matches("svg, img, canvas, .face, .avatar, [class*='face']")) {
                  const q = c.getBoundingClientRect();
                  bits.push({ l: q.left, r: q.right, w: q.width, h: q.height, icon: true });
                } else walk(c);
              }
            }
          };
          walk(e);
          if (bits.length) {
            const first = bits.reduce((a, b) => (b.l < a.l ? b : a));
            const last = bits.reduce((a, b) => (b.r > a.r ? b : a));
            const need = (b) => (b.icon ? Math.max(4, (r.height - b.h) / 2 - 1.5) : 11.5);
            const lg = first.l - r.left, rg = r.right - last.r;
            // A grid cell (a calendar day, a coach in the train) takes its column's width: its label
            // is centred, with at least 4px each side. Everything else keeps the pill's air.
            const cell = e.matches(".df-day, .df-wk, .jn-coach");
            if (cell ? Math.abs(lg - rg) > 1.5 || Math.min(lg, rg) < 4 : lg < need(first) || rg < need(last)) add("label crowds the edge", e, `${Math.round(lg)}px | ${Math.round(rg)}px`);
          }
          if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX !== "visible") add("label cut off", e, `${e.scrollWidth} in ${e.clientWidth}`);
        }
      } else if (capsule && painted(e) && !ownText === false) {
        // A status drawn as a capsule (a number badge or a face stays round)
        if (!/^\d+\+?$/.test(e.textContent.trim()) && !e.matches(".island, .toast, .face, .isl-chip") && r.height <= 30) add("status drawn as a capsule", e, `${Math.round(r.height)}px`);
      }
      // Nested corners run parallel: inner = outer - gap (circles exempt)
      const ri = rad(e);
      if (ri >= 2 && r.height >= 30 && painted(e) && !(Math.abs(r.width - r.height) < 2 && ri >= r.width / 2 - 1) && !e.matches(".tab-ic")) {
        let a = e.parentElement;
        while (a && !(painted(a) && rad(a) >= 2)) a = a.parentElement;
        // (scrolled content passes under a corner; it doesn't sit in it)
        let scrolled = false;
        for (let x = e.parentElement; x && x !== a?.parentElement; x = x.parentElement) if (x.scrollTop > 0) scrolled = true;
        if (a && a !== document.body && !scrolled) {
          const ar = a.getBoundingClientRect();
          const dx = r.left - ar.left, dy = r.top - ar.top;
          // Only when the gap is smaller than the outer radius do the two curves meet
          if (dx >= 0 && dy >= 0 && Math.min(dx, dy) < rad(a) && dx <= 28 && dy <= 28 && Math.abs(dx - dy) <= 6) {
            const want = Math.max(0, rad(a) - Math.min(dx, dy));
            if (Math.abs(ri - want) > 2.5) add("corner not concentric", e, `r${Math.round(ri)} in r${Math.round(rad(a))} (.${String(a.className).split(" ")[0]}), gap ${Math.round(Math.min(dx, dy))}: want r${Math.round(want)}`);
          }
        }
      }
    }
    // Words can be read: 4.5 to 1 against what's behind them, 3 to 1 when they're large (WCAG 1.4.3).
    // Only where what's behind is a plain colour: over a photo, a map or a gradient it can't be told.
    const px = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
    const rgba = (c) => (px.clearRect(0, 0, 1, 1), (px.fillStyle = "#000"), (px.fillStyle = c), px.fillRect(0, 0, 1, 1), [...px.getImageData(0, 0, 1, 1).data].map((v, k) => (k === 3 ? v / 255 : v)));
    const over = (a, b) => [0, 1, 2].map((k) => a[k] * a[3] + b[k] * (1 - a[3]));
    const lum = (c) => c.slice(0, 3).map((v) => ((v /= 255), v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((s, v, k) => s + v * [0.2126, 0.7152, 0.0722][k], 0);
    const root = document.querySelector("dialog[open]") || document.body;
    const walkText = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const tried = new Set();
    for (let n; (n = walkText.nextNode()); ) {
      const e = n.parentElement;
      if (!n.data.trim() || tried.has(e) || !shown(e) || e.closest("svg, script, style, :disabled, [aria-disabled='true'], .map, .maplibregl-map, .island")) continue;
      tried.add(e);
      const cs = getComputedStyle(e);
      const layers = [];
      let faded = 1;
      let plain = false;
      for (let x = e; x; x = x.parentElement) {
        const c = getComputedStyle(x);
        faded *= +c.opacity;
        if (c.backgroundImage !== "none") break;
        const bg = rgba(c.backgroundColor);
        if (bg[3] > 0) layers.push(bg);
        if (bg[3] > 0.99) { plain = true; break; }
        if (c.position === "absolute" || c.position === "fixed") break;
      }
      if (!plain || faded < 0.99) continue;
      const back = layers.reverse().reduce((b, l) => over(l, b), [255, 255, 255]);
      const [a, b] = [lum(over(rgba(cs.color), back)), lum(back)];
      const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      const size = parseFloat(cs.fontSize);
      if (ratio < (size >= 24 || (size >= 18.66 && +cs.fontWeight >= 700) ? 3 : 4.5) - 0.05) add("too faint to read", e, `${ratio.toFixed(1)} to 1 in .${String(e.parentElement?.className)} of .${String(e.parentElement?.parentElement?.className)}, ${cs.color}`);
    }
    return out;
  }, where);
}

export const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1";

/** The last line of a suite: what passed, and an exit code. */
export async function finish() {
  if (process.env.COVER) writeFileSync(process.env.COVER, JSON.stringify([...covered].sort()));
  await browser.close();
  const failed = results.filter(([s]) => s !== "ok").length;
  console.log(`\n# pass ${results.length - failed}\n# fail ${failed}`);
  process.exit(failed ? 1 : 0);
}
