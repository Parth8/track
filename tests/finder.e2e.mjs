// Browser tests for the route finder.
//
//   python3 -m http.server 8765        (from the repo root, in another terminal)
//   node tests/finder.e2e.mjs
//
// Needs Playwright (npm i -g playwright, or set NODE_PATH to where it's installed).
// API calls run through the real Worker code with recorded upstream answers, so results are stable.

import { createRequire } from "node:module";
import { readFileSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";
import worker from "../worker/worker.js";
import { fidsAnswer, flightAnswer, MemoryKV } from "./fids.mjs";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const SITE = process.env.SITE || "http://localhost:8765/";
const API = "https://journey-api.8parthaggarwal1999.workers.dev";
const fixture = (n) => JSON.parse(readFileSync(new URL(`./fixtures/${n}`, import.meta.url), "utf8"));
const FIXTURES = { "NDLS-HWH": "between-ndls-hwh.json", "KCG-AP": "between-kcg-ap.json", "MYS-KCG": "between-mys-kcg.json", "KCG-SBC": "between-kcg-sbc.json" };

const istToday = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
const addDays = (iso, n) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

// The FlightAware answers are for 19 Nov 2026: every timestamp moved so that day is today.
function faDay(name) {
  const shift = Date.parse(`${istToday()}T00:00:00Z`) - Date.parse("2026-11-19T00:00:00Z");
  return JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8").replace(/"(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z)"/g, (_, iso) => JSON.stringify(new Date(Date.parse(iso) + shift).toISOString().replace(".000Z", "Z"))));
}

// Workers runtime stand-ins
const store = new Map();
globalThis.caches = {
  default: {
    match: async (r) => (store.has(r.url) ? new Response(store.get(r.url).b, { headers: store.get(r.url).h }) : undefined),
    put: async (r, res) => store.set(r.url, { b: await res.text(), h: Object.fromEntries(res.headers) }),
  },
};
const SEAT_FIXTURES = { "2A": "seats-12306-2a.json", "3A": "seats-12306-3a.json", "1A": "seats-12627-3a.json" };
let seatCalls = 0;
// Seat answers are recorded ones, moved to the asked-for date (then weekly) so they always line up.
function seatAnswer(u) {
  seatCalls++;
  const [, , , , , date, , , cls] = u.pathname.split("/");
  if (!SEAT_FIXTURES[cls]) return { success: true, error: "Class does not exist in this train for this Train route", seat_availibility: [] };
  const body = fixture(SEAT_FIXTURES[cls]);
  body.seat_availibility.forEach((row, k) => {
    const [y, m, d] = addDays(date, k * 7).split("-");
    row.availablity_date = `${+d}-${+m}-${y}`;
  });
  return body;
}
const upstream = async (url) => {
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
const PNR_PAGE = readFileSync(new URL("./fixtures/pnr-sbc-kcg.html", import.meta.url), "utf8");
const rec = (n) => readFileSync(new URL(`./fixtures/${n}`, import.meta.url), "utf8");
const PNR_PENDING = readFileSync(new URL("./fixtures/pnr-pending.html", import.meta.url), "utf8");
function pnrAnswer(u) {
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
const QUOTA = new MemoryKV();
async function callWorker(url, origin, env = {}, ip = "10.0.0.1", post = null) {
  const real = globalThis.fetch;
  globalThis.fetch = upstream;
  try {
    // each test page calls from its own address, so the Worker's rate limit never trips across tests
    return await worker.fetch(new Request(url, { headers: { Origin: origin, "CF-Connecting-IP": ip }, ...(post ? { method: "POST", body: post } : {}) }), { ALLOWED_ORIGINS: origin, ADB_KEY: "test", QUOTA, ...env }, { waitUntil() {} });
  } finally {
    globalThis.fetch = real;
  }
}

const results = [];
// ONLY="some words" runs just the tests whose names contain them
const ONLY = process.env.ONLY || "";
let current = "";
let nth = 0;
async function test(name, fn) {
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

const browser = await chromium.launch();
let pages = 0;
/** A finger pulling a sheet down by its handle: touch events, as a phone sends them. */
async function swipeDown(p, sel, dy = 220) {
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
async function page({ width = 390, height = 844, dark = !!process.env.DARK, locale = "en-IN", env = {}, userAgent = process.env.UA, timezoneId } = {}) {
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
const covered = new Set();
const cover = async (p) => {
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
const breaks = new Map();
const shotOf = new Set();
let shotN = 0;
const auditState = async (p) => {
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
const settle = async (p, ms = 350) => (await p.waitForTimeout(ms), await cover(p), await auditState(p));
// ...and whenever a test waits for something to appear or is about to tap it, so every component a
// test touches is checked in the state a person sees, even where the test never settles.
// (skipped only when nothing on the page changed since the last look, never on a timer)
const lastLook = new WeakMap();
const lookNow = async (p) => {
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
async function focusStations(p, field = "#st-from") {
  await p.locator(field).waitFor({ state: "visible" });
  await p.locator(field).focus();
  await p.waitForSelector(`${field}-list .st-opt`);
}
const params = (p) => Object.fromEntries(new URL(p.url()).searchParams);
async function pick(p, field, text) {
  await p.locator(field).fill(text);
  await settle(p);
  await p.keyboard.press("Enter");
  await settle(p);
}

/* ------------------------------------------------------------------ */

await test("the toggle switches to From and to, and back, keeping the URL in step", async () => {
  const p = await page();
  await p.goto(`${SITE}?m=train`);
  await settle(p);
  assert.equal(await p.locator("#panel-route").isHidden(), true);
  await p.locator('#by-toggle [data-by="route"]').click();
  await settle(p, 500);
  assert.equal(params(p).by, "route");
  assert.equal(await p.locator("#panel-route").isVisible(), true);
  assert.equal(await p.locator("#panel-number").isHidden(), true);
  assert.equal(await p.locator("#cta-text").textContent(), "Find trains");
  // arrow keys move between the two options, like any radio group
  await p.locator('#by-toggle [data-by="route"]').focus();
  await p.keyboard.press("ArrowLeft");
  await settle(p, 500);
  assert.equal(params(p).by, undefined);
  assert.equal(await p.locator("#panel-number").isVisible(), true);
  // flights get the same choice, named for flights
  await p.goto(`${SITE}?m=flight`);
  await settle(p);
  assert.equal(await p.locator("#by-toggle").isVisible(), true);
  assert.equal(await p.locator("#by-toggle").getAttribute("aria-label"), "Find your flight by");
  await p.locator('#by-toggle [data-by="route"]').click();
  await settle(p, 500);
  assert.deepEqual([params(p).m, params(p).by], ["flight", "route"]);
  assert.equal(await p.locator("#cta-text").textContent(), "Find flights");
  assert.deepEqual(p.errors, []);
});

await test("an empty station field offers popular stations", async () => {
  const p = await page();
  await p.goto(`${SITE}?m=train&by=route`);
  await focusStations(p);
  const names = await p.locator("#st-from-list .st-opt .st-code").allTextContents();
  assert.ok(names.includes("NDLS") && names.includes("HWH"), names.join(","));
  assert.equal(await p.locator("#st-from").getAttribute("aria-expanded"), "true");
});

await test("search finds stations by code, name, older name and nickname", async () => {
  const p = await page();
  await p.goto(`${SITE}?m=train&by=route`);
  await focusStations(p);
  const top = async (q) => {
    await p.locator("#st-from").fill(q);
    await settle(p, 200);
    return p.locator("#st-from-list .st-opt .st-code").first().textContent();
  };
  assert.equal(await top("ndls"), "NDLS");
  assert.equal(await top("new del"), "NDLS");
  assert.equal(await top("mys"), "MYS");
  assert.equal(await top("mysore"), "MYS", "older name");
  assert.match(await p.locator("#st-from-list .st-sub").first().textContent(), /Also known as Mysore/);
  assert.equal(await top("allahabad"), "PRYJ", "older name");
  assert.ok(["CSMT", "MMCT"].includes(await top("bombay")), "nickname");
  assert.equal(await top("puri"), "PURI", "name equal to its code");
  await p.locator("#st-from").fill("zzzzq");
  await settle(p, 200);
  assert.match(await p.locator("#st-from-list .st-empty").textContent(), /No station matches/);
});

await test("keyboard: arrows and Enter pick a station, then focus moves to To", async () => {
  const p = await page();
  await p.goto(`${SITE}?m=train&by=route`);
  await focusStations(p);
  await p.keyboard.type("kach");
  await settle(p, 200);
  await p.keyboard.press("ArrowDown"); // first is already active, so this moves to the second
  await p.keyboard.press("ArrowUp");
  const active = await p.locator("#st-from").getAttribute("aria-activedescendant");
  assert.ok(active, "an option is active");
  await p.keyboard.press("Enter");
  await settle(p);
  assert.equal(await p.locator("#st-from").inputValue(), "Kacheguda");
  assert.equal(await p.locator("#st-from-code").textContent(), "KCG");
  assert.equal(await p.evaluate(() => document.activeElement.id), "st-to");
  await p.keyboard.press("Escape");
  assert.equal(await p.locator("#st-to-list").isHidden(), true);
});

await test("tapping a suggestion picks it", async () => {
  const p = await page();
  await p.goto(`${SITE}?m=train&by=route`);
  await focusStations(p);
  await p.locator("#st-from").fill("howrah");
  await settle(p, 200);
  await p.locator("#st-from-list .st-opt", { hasText: "Howrah Jn" }).tap();
  await settle(p);
  assert.equal(await p.locator("#st-from-code").textContent(), "HWH");
  assert.equal(await p.locator("#st-from-list").isHidden(), true);
});

await test("typing an exact code and leaving the field picks it", async () => {
  const p = await page();
  await p.goto(`${SITE}?m=train&by=route`);
  await focusStations(p);
  await p.locator("#st-from").fill("sbc");
  await p.locator(".fieldset-legend").click(); // blur
  await settle(p);
  assert.equal(await p.locator("#st-from-code").textContent(), "SBC");
});

await test("swap trades From and To", async () => {
  const p = await page();
  await p.goto(`${SITE}?m=train&by=route&from=NDLS&to=HWH`);
  await settle(p, 700);
  await p.locator("#jf-swap").click();
  await settle(p);
  assert.equal(await p.locator("#st-from-code").textContent(), "HWH");
  assert.equal(await p.locator("#st-to-code").textContent(), "NDLS");
});

await test("the form explains what's missing", async () => {
  const p = await page();
  await p.goto(`${SITE}?m=train&by=route`);
  await settle(p, 600);
  await p.locator("#search-form .cta").click();
  assert.match(await p.locator("#route-error").textContent(), /leaving from/);
  assert.equal(await p.locator("#st-from").getAttribute("aria-invalid"), "true");
  await p.locator("#st-from").fill("qqq");
  await p.locator("#search-form .cta").click();
  assert.match(await p.locator("#route-error").textContent(), /Pick “qqq” from the list/);
  await pick(p, "#st-from", "ndls");
  await p.locator("#st-to").fill("ndls");
  await p.locator("#search-form .cta").click();
  await settle(p);
  assert.match(await p.locator("#route-error").textContent(), /same station/);
  assert.equal(params(p).from, undefined, "didn't navigate");
});

await test("a search lists trains, notes nearby stations, and folds trains before the chosen time", async () => {
  const p = await page();
  await p.goto(`${SITE}?m=train&by=route`);
  await focusStations(p);
  await pick(p, "#st-from", "ndls");
  await pick(p, "#st-to", "hwh");
  await p.locator("#t-after").fill("16:00");
  await p.locator("#search-form .cta").click();
  await settle(p, 900);
  const q = params(p);
  assert.deepEqual([q.m, q.from, q.to, q.t], ["train", "NDLS", "HWH", "16:00"]);
  assert.equal(q.d, istToday());
  assert.match(await p.locator("#results-title").textContent(), /NDLS to HWH/);
  const shown = await p.locator(".train-list .tcard").count();
  assert.equal(shown, 4, "4 leave at or after 16:00");
  assert.match(await p.locator(".train-list .fold-btn").textContent(), /3 earlier trains, before 4:00 PM/);
  await p.locator(".train-list .fold-btn").click();
  await settle(p);
  assert.equal(await p.locator(".train-list .tcard").count(), 7);
  assert.ok((await p.locator(".tc-near", { hasText: "Ends at" }).count()) > 0, "nearby destination noted");
  assert.ok((await p.locator(".tc-near", { hasText: "Leaves from Delhi Jn" }).count()) > 0, "nearby origin noted");
  assert.equal(await p.locator(".ocard").count(), 3, "trains not running that day: first 3");
  await p.locator(".fold-btn.quiet").click();
  await settle(p);
  assert.equal(await p.locator(".ocard").count(), 7, "then all of them");
  assert.deepEqual(p.errors, []);
});

await test("trains to a nearby station sit in their own section and say where they really end", async () => {
  const p = await page();
  await p.goto(`${SITE}?m=train&from=KCG&to=SBC&d=${addDays(istToday(), 3)}`);
  await settle(p, 900);
  const lists = p.locator(".train-list");
  const exact = await lists.nth(0).locator("li[data-no]").evaluateAll((els) => els.map((e) => e.dataset.no));
  assert.deepEqual(exact.sort(), ["12785", "12976"], "only trains from KCG to SBC itself come first");
  assert.match(await p.locator(".section-title", { hasText: "nearby" }).textContent(), /Using nearby stations/);
  const vb = p.locator('li[data-no="20703"]');
  assert.equal(await vb.count(), 1);
  assert.match(await vb.locator(".tc-near").textContent(), /Ends at Yesvantpur Jn, 5 km from KSR Bengaluru/);
  assert.equal(await vb.locator(".tc-codes .near").textContent(), "YPR");
  assert.deepEqual(p.errors, []);
});

await test("tapping a train opens its live status for the right run, and Back returns to the list", async () => {
  const p = await page();
  await p.goto(`${SITE}?m=train&from=KCG&to=AP&d=${istToday()}`);
  await settle(p, 900);
  await p.evaluate(() => window.scrollTo(0, 400));
  const card = p.locator(".tcard.linked", { hasText: "12976" });
  assert.match(await card.locator(".tc-link").getAttribute("href"), new RegExp(`no=12976&d=${addDays(istToday(), -2)}&s=MYS`));
  const box = await card.locator(".tc-foot").boundingBox();
  assert.ok(box.y > 0 && box.y < 800, "card's foot is on screen");
  await p.mouse.click(box.x + box.width - 40, box.y + box.height / 2); // anywhere on the card (but Save) opens it
  await settle(p, 600);
  const q = params(p);
  assert.deepEqual([q.no, q.d, q.s], ["12976", addDays(istToday(), -2), "MYS"]);
  await p.locator("#status-back").click();
  await settle(p, 600);
  assert.equal(params(p).from, "KCG");
  assert.equal(await p.locator("#view-results").isVisible(), true);
  assert.ok((await p.evaluate(() => window.scrollY)) > 100, "scroll position kept");
});

await test("trains whose run hasn't started can't be tracked yet, and say when they can", async () => {
  const p = await page();
  const d = addDays(istToday(), 5);
  await p.goto(`${SITE}?m=train&from=MYS&to=KCG&d=${d}`);
  await settle(p, 900);
  assert.equal(await p.locator(".tcard.linked").count(), 0);
  assert.equal(await p.locator(".tcard.muted").count(), 0, "future runs aren't greyed out: their seats can be checked");
  assert.match(await p.locator(".tcard .tc-later").first().textContent(), /Live from/);
});

await test("day arrows step the date; the return button flips the journey", async () => {
  const p = await page();
  await p.goto(`${SITE}?m=train&from=MYS&to=KCG&d=${istToday()}`);
  await settle(p, 900);
  await p.locator(".day-step.next").click();
  await settle(p, 700);
  assert.equal(params(p).d, addDays(istToday(), 1));
  await p.locator("#results-swap").click();
  await settle(p, 700);
  assert.deepEqual([params(p).from, params(p).to], ["KCG", "MYS"]);
});

await test("no direct trains and service problems both get a clear screen", async () => {
  const p = await page();
  await p.goto(`${SITE}?m=train&from=MYS&to=GHY&d=${istToday()}`);
  await settle(p, 900);
  assert.match(await p.locator(".empty h2").textContent(), /No direct trains/);
  await p.locator(".empty .cta").click();
  await settle(p, 500);
  assert.equal(params(p).by, "route");
  assert.equal(await p.locator("#st-from-code").textContent(), "MYS");
  await p.goto(`${SITE}?m=train&from=PURI&to=HWH&d=${istToday()}`);
  await settle(p, 2500);
  assert.match(await p.locator(".empty h2").textContent(), /taking a moment/);
  assert.equal(await p.locator(".actions .cta").first().textContent(), "Try again");
});

await test("train number search still works as before", async () => {
  const p = await page();
  await p.goto(`${SITE}?m=train`);
  await settle(p);
  await p.locator("#q").fill("12786");
  await p.locator("#search-form .cta").click();
  await settle(p, 500);
  assert.equal(params(p).no, "12786");
});

await test("fits a 320px phone in dark mode without sideways scrolling", async () => {
  const p = await page({ width: 320, height: 640, dark: true });
  for (const url of [`${SITE}?m=train&by=route&from=NDLS&to=HWH`, `${SITE}?m=train&from=NDLS&to=HWH&d=${istToday()}`]) {
    await p.goto(url);
    await settle(p, 900);
    const overflow = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    assert.ok(overflow <= 0, `${url} overflows by ${overflow}px`);
  }
  assert.deepEqual(p.errors, []);
});

await test("day arrows keep keyboard focus as the list redraws", async () => {
  const p = await page();
  await p.goto(`${SITE}?m=train&from=MYS&to=KCG&d=${istToday()}`);
  await settle(p, 900);
  await p.locator(".day-step.next").focus();
  await p.keyboard.press("Enter");
  await settle(p, 800);
  assert.equal(params(p).d, addDays(istToday(), 1));
  assert.equal(await p.evaluate(() => document.activeElement.classList.contains("next")), true);
  await p.keyboard.press("Enter");
  await settle(p, 800);
  assert.equal(params(p).d, addDays(istToday(), 2));
});

await test("before the Worker is updated, the page says the feature is almost ready", async () => {
  const p = await page();
  await p.context().route(`${API}/api/between**`, (route) =>
    route.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify({ error: "not_found", message: "Unknown route." }) })
  );
  await p.goto(`${SITE}?m=train&from=MYS&to=KCG&d=${istToday()}`);
  await settle(p, 900);
  assert.match(await p.locator(".empty h2").textContent(), /almost ready/);
  await p.locator(".actions .cta").click();
  await settle(p, 500);
  assert.deepEqual(params(p), { m: "train" });
});

await test("seat buttons show live availability, fare, confirmation chance and the next runs", async () => {
  const p = await page();
  await p.goto(`${SITE}?m=train&from=NDLS&to=HWH&d=${addDays(istToday(), 5)}`);
  await settle(p, 900);
  const card = p.locator('.train-list li[data-no="12314"]');
  assert.deepEqual(await card.locator(".seat-cls").allTextContents(), ["3A", "2A", "1A"]);
  await card.locator('.seat-cls[data-cls="2A"]').click();
  await p.locator('li[data-no="12314"] .seat-now').waitFor();
  const c = p.locator('li[data-no="12314"]');
  assert.equal(await c.locator('.seat-cls[data-cls="2A"]').getAttribute("aria-expanded"), "true");
  assert.match(await c.locator(".seat-now strong").first().textContent(), /Waitlist 29/);
  assert.match(await c.locator(".seat-fare").textContent(), /₹4,390/);
  assert.match(await c.locator(".seat-chance").textContent(), /38% chance to confirm/);
  assert.equal(await c.locator(".seat-next li").count(), 3);
  assert.match(await c.locator(".seat-src").textContent(), /IRCTC, checked/);
  // Another class on the same train
  await c.locator('.seat-cls[data-cls="3A"]').click();
  await p.locator('li[data-no="12314"] .seat-now.rac').waitFor();
  assert.match(await p.locator('li[data-no="12314"] .seat-next li').first().textContent(), /Avl 48/);
  // Tapping the open class closes it
  await p.locator('li[data-no="12314"] .seat-cls[data-cls="3A"]').click();
  assert.equal(await p.locator('li[data-no="12314"] .seat-panel').isHidden(), true);
  assert.deepEqual(p.errors, []);
});

await test("seats: one train open at a time, clear messages, cached repeats, focus kept", async () => {
  const p = await page();
  await p.goto(`${SITE}?m=train&from=NDLS&to=HWH&d=${addDays(istToday(), 4)}`);
  await settle(p, 900);
  const before = seatCalls;
  await p.locator('li[data-no="12314"] .seat-cls[data-cls="2A"]').click();
  await p.locator('li[data-no="12314"] .seat-now').waitFor();
  assert.equal(await p.evaluate(() => document.activeElement?.dataset.cls), "2A", "focus stays on the class button");
  // Opening a class on another train closes the first
  await p.locator('li[data-no="12324"] .seat-cls[data-cls="SL"]').click();
  await p.locator('li[data-no="12324"] .seat-error').waitFor();
  assert.match(await p.locator('li[data-no="12324"] .seat-error').textContent(), /Sleeper isn't on this train/);
  assert.equal(await p.locator('li[data-no="12314"] .seat-panel').isHidden(), true);
  // Back to the first: answered from memory, no new lookup
  await p.locator('li[data-no="12314"] .seat-cls[data-cls="2A"]').click();
  await p.locator('li[data-no="12314"] .seat-now').waitFor();
  assert.equal(seatCalls - before, 2);
  // Seats sit above the card's link: tapping them never opens live status
  const hit = await p.evaluate(() => {
    const b = document.querySelector('li[data-no="12314"] .seat-cls');
    const r = b.getBoundingClientRect();
    return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === b;
  });
  assert.ok(hit, "seat button is on top");
  assert.deepEqual(p.errors, []);
});

await test("Tatkal is offered for tomorrow only; past days have no seat buttons", async () => {
  const p = await page();
  await p.goto(`${SITE}?m=train&from=NDLS&to=HWH&d=${addDays(istToday(), 1)}`);
  await settle(p, 900);
  await p.locator('li[data-no="12314"] .seat-cls[data-cls="3A"]').click();
  await p.locator('li[data-no="12314"] .seat-quota').waitFor();
  await p.locator('li[data-no="12314"] .seat-quota [data-q="TQ"]').click();
  await p.locator('li[data-no="12314"] .seat-now').waitFor();
  assert.equal(await p.locator('li[data-no="12314"] .seat-quota [data-q="TQ"]').getAttribute("aria-checked"), "true");
  assert.match(await p.locator('li[data-no="12314"] .seat-what span').textContent(), /Tatkal/);
  await p.goto(`${SITE}?m=train&from=NDLS&to=HWH&d=${addDays(istToday(), 6)}`);
  await settle(p, 900);
  await p.locator('li[data-no="12314"] .seat-cls[data-cls="3A"]').click();
  await p.locator('li[data-no="12314"] .seat-now').waitFor();
  assert.equal(await p.locator(".seat-quota").count(), 0);
  await p.goto(`${SITE}?m=train&from=NDLS&to=HWH&d=${addDays(istToday(), -1)}`);
  await settle(p, 900);
  assert.equal(await p.locator(".seat-cls").count(), 0);
  assert.deepEqual(p.errors, []);
});

await test("flights: From and to finds airports by city, code and older name", async () => {
  const p = await page();
  await p.goto(`${SITE}?m=flight&by=route`);
  await p.locator("#panel-route").waitFor();
  assert.equal(await p.locator("#by-number-label").textContent(), "Flight number");
  assert.equal(await p.locator("#st-from").getAttribute("placeholder"), "City, airport or code");
  await p.locator("#st-from").focus();
  await p.locator("#st-from-list .st-opt").first().waitFor();
  assert.match(await p.locator("#st-from-list .st-head").textContent(), /Popular airports/);
  const first = async (q) => {
    await p.locator("#st-from").fill(q);
    await p.waitForTimeout(120);
    return p.locator("#st-from-list .st-opt .st-code").first().textContent();
  };
  assert.equal(await first("bombay"), "BOM");
  assert.equal(await first("hyd"), "HYD");
  assert.equal(await first("madras"), "MAA");
  assert.equal(await first("dubai"), "DXB");
  assert.equal(await first("london"), "LHR");
  await p.locator("#st-from").fill("goa");
  await p.waitForTimeout(120);
  const goa = await p.locator("#st-from-list .st-opt .st-code").allTextContents();
  assert.ok(goa.includes("GOI") && goa.includes("GOX"), "both Goa airports");
  assert.deepEqual(p.errors, []);
});

await test("flights: a search lists direct flights with local times, +1, delays and cancellations, and opens tracking", async () => {
  const p = await page();
  const d = addDays(istToday(), 2);
  await p.goto(`${SITE}?m=flight&by=route`);
  await p.locator("#panel-route").waitFor();
  await p.locator("#st-from").focus();
  await p.locator("#st-from-list .st-opt").first().waitFor();
  await pick(p, "#st-from", "delhi");
  await pick(p, "#st-to", "bangalore");
  await p.goto(`${SITE}?m=flight&from=DEL&to=BLR&d=${d}`);
  await settle(p, 900);
  assert.match(await p.locator("#results-title").textContent(), /DEL to BLR/);
  assert.equal(await p.locator(".train-list .fcard").count(), 11);
  const late = p.locator('li[data-no="QP1381"]');
  assert.match(await late.locator(".chip").first().textContent(), /Delayed 45m/);
  assert.match(await late.locator(".fc-now").textContent(), /Now leaves 9:05 AM/);
  assert.match(await p.locator('li[data-no="6E6352"] .chip').first().textContent(), /Cancelled/);
  const overnight = p.locator('li[data-no="6E6814"]');
  assert.equal(await overnight.locator(".tc-t .plus").textContent(), "+1");
  assert.match(await overnight.locator(".tc-link").getAttribute("aria-label"), /2:25 AM the next day/);
  assert.equal(await p.locator('li[data-no="VS8110"]').count(), 0, "no codeshare row");
  await overnight.locator(".tc-link").focus();
  await p.keyboard.press("Enter");
  await settle(p, 600);
  const q = params(p);
  assert.deepEqual([q.m, q.no, q.d], ["flight", "6E6814", d]);
  await p.locator("#status-back").click();
  await settle(p, 700);
  assert.equal(params(p).from, "DEL");
  assert.equal(await p.locator(".train-list .fcard").count(), 11);
  assert.deepEqual(p.errors, []);
});

await test("flights: leaving after 5 PM folds earlier flights; Dubai arrivals show Dubai time", async () => {
  const p = await page();
  const d = addDays(istToday(), 3);
  await p.goto(`${SITE}?m=flight&from=DEL&to=BLR&d=${d}&t=17:00`);
  await settle(p, 900);
  assert.equal(await p.locator(".train-list .fcard").count(), 4);
  assert.match(await p.locator(".train-list .fold-btn").textContent(), /2 earlier flights, before 5:00 PM/);
  await p.goto(`${SITE}?m=flight&from=DEL&to=DXB&d=${d}`);
  await settle(p, 900);
  const ek = p.locator('li[data-no="EK511"]');
  assert.deepEqual(await ek.locator(".tc-t").allTextContents(), ["4:25 AM", "6:35 AM"]);
  assert.match(await p.locator(".legend-note").textContent(), /Local times at each airport/);
  assert.deepEqual(p.errors, []);
});

await test("flights: before the KV store is set up, the page says search is almost ready", async () => {
  const p = await page({ env: { QUOTA: undefined } });
  await p.goto(`${SITE}?m=flight&from=DEL&to=BLR&d=${addDays(istToday(), 1)}`);
  await settle(p, 900);
  assert.match(await p.locator(".empty h2").textContent(), /almost ready/);
  await p.locator(".actions .cta").click();
  await settle(p, 500);
  assert.deepEqual(params(p), { m: "flight" });
});

await test("trains and flights share the results screen without mixing", async () => {
  const p = await page();
  await p.goto(`${SITE}?m=train&from=NDLS&to=HWH&d=${istToday()}`);
  await settle(p, 900);
  await p.goto(`${SITE}?m=flight&from=DEL&to=BLR&d=${addDays(istToday(), 2)}`);
  await settle(p, 900);
  assert.equal(await p.locator(".tcard:not(.fcard)").count(), 0);
  await p.goBack();
  await settle(p, 900);
  assert.equal(await p.locator(".fcard").count(), 0);
  assert.ok((await p.locator(".tcard").count()) > 0);
  assert.deepEqual(p.errors, []);
});

await test("the live island appears once the status card scrolls away, and taps back to the top", async () => {
  const p = await page({ env: { flightStatus: true } });
  await p.goto(`${SITE}?m=flight&no=6E2131&d=${addDays(istToday(), 2)}`);
  await p.locator(".phase-banner").waitFor();
  await settle(p, 600);
  const island = p.locator(".island");
  assert.equal(await island.getAttribute("aria-hidden"), "true", "hidden while the status card is in view");
  await p.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await settle(p, 800);
  assert.equal(await island.getAttribute("aria-hidden"), "false");
  assert.match(await island.locator(".isl-top").textContent(), /6E 2131 · DEL → BLR/);
  assert.match(await island.locator(".isl-main").textContent(), /Departs in \d+d \d+h/);
  assert.match(await island.locator(".isl-detail").textContent(), /Gate 42B.*Terminal 1/);
  assert.equal(await island.locator(".isl-glyph svg").count(), 1, "plane icon");
  assert.match(await island.locator(".isl-open").getAttribute("aria-label"), /Flight 6E 2131 from Delhi to Bengaluru/);
  // One rule everywhere: the island arrives as a pill; a tap opens it, a second tap goes back to the top
  assert.equal(await island.evaluate((el) => el.classList.contains("mini")), true, "arrives as the pill");
  await island.locator(".isl-open").click();
  assert.equal(await island.evaluate((el) => el.classList.contains("mini")), false, "a tap opens it");
  await island.locator(".isl-open").click();
  await p.waitForFunction(() => window.scrollY < 40);
  await settle(p, 500);
  assert.equal(await island.getAttribute("aria-hidden"), "true", "hides again at the top");
  await p.locator("#status-back").click();
  await settle(p, 500);
  assert.equal(await p.locator(".island.show").count(), 0, "gone when leaving the status screen");
  assert.deepEqual(p.errors, []);
});

await test("pinning keeps the island on every screen, after a reload, and it opens the journey", async () => {
  const p = await page({ env: { flightStatus: true } });
  const d = addDays(istToday(), 2);
  await p.goto(`${SITE}?m=flight&no=AI2803&d=${d}`);
  await p.locator(".phase-banner").waitFor();
  await settle(p, 500);
  await p.locator("#status-pin").click();
  assert.equal(await p.locator("#status-pin").getAttribute("aria-pressed"), "true");
  assert.match(await p.locator("#toast").textContent(), /Pinned/);
  // Elsewhere in the app, it stays on top and the page makes room for it
  await p.goto(`${SITE}?m=train`);
  await settle(p, 900);
  const island = p.locator(".island");
  assert.equal(await island.getAttribute("aria-hidden"), "false");
  assert.match(await island.locator(".isl-top").textContent(), /AI 2803/);
  assert.equal(await p.evaluate(() => document.body.classList.contains("island-pinned")), true);
  const gap = await p.evaluate(() => document.querySelector(".island").getBoundingClientRect().bottom <= document.querySelector("#search-form").getBoundingClientRect().top);
  assert.ok(gap, "the island doesn't cover the page");
  // Closing and reopening: still there, straight away
  await p.goto(`${SITE}`);
  await settle(p, 300);
  assert.equal(await island.getAttribute("aria-hidden"), "false", "shown from the saved copy on reopen");
  // One rule everywhere: the island arrives as a pill; a tap opens it, a second tap opens the journey
  assert.equal(await island.evaluate((el) => el.classList.contains("mini")), true, "arrives as the pill");
  await island.locator(".isl-open").click();
  assert.equal(await island.evaluate((el) => el.classList.contains("mini")), false, "a tap opens it");
  await island.locator(".isl-open").click();
  await settle(p, 900);
  assert.deepEqual([params(p).m, params(p).no, params(p).d], ["flight", "AI2803", d]);
  // Unpin from the island while elsewhere
  await p.goto(`${SITE}?m=train`);
  await settle(p, 600);
  await island.locator(".isl-open").click(); // open the pill: the unpin button is inside
  await island.locator(".isl-pin").click();
  await settle(p, 400);
  assert.equal(await island.getAttribute("aria-hidden"), "true");
  assert.equal(await p.evaluate(() => localStorage.getItem("pinned")), null);
  assert.deepEqual(p.errors, []);
});

/* ---------- My journeys ---------- */

await test("journeys: save a train from route results with its seat and PNR", async () => {
  const p = await page();
  const d = addDays(istToday(), 5);
  await p.goto(`${SITE}?m=train&from=NDLS&to=HWH&d=${d}`);
  await settle(p, 900);
  await p.locator('li[data-no="12314"] .tc-save').click();
  const sheet = p.locator("#journey-add");
  await sheet.waitFor();
  assert.match(await sheet.locator(".jn-summary").textContent(), /12314/);
  await sheet.locator('.jn-classes button', { hasText: "3A" }).click();
  await sheet.locator("#jn-coach").fill("b2");
  await sheet.locator("#jn-seat").fill("34 lb");
  await sheet.locator("#jn-pnr").fill("123");
  await sheet.locator(".cta", { hasText: "Save trip" }).click();
  assert.match(await sheet.locator(".field-error").textContent(), /10 digits/, "a short PNR is caught");
  await sheet.locator("#jn-pnr").fill("4521879345");
  await sheet.locator("#jn-notes").fill("Mum picks up at Howrah");
  await sheet.locator(".cta", { hasText: "Save trip" }).click();
  await settle(p, 300);
  assert.match(await p.locator("#toast").textContent(), /Saved to My trips/);
  assert.match(await p.locator('li[data-no="12314"] .tc-save').textContent(), /Saved/);
  const saved = await p.evaluate(() => JSON.parse(localStorage.getItem("journeys")));
  assert.equal(saved.length, 1);
  assert.deepEqual([saved[0].no, saved[0].cls, saved[0].coach, saved[0].seat, saved[0].pnr, saved[0].from.code, saved[0].to.code], ["12314", "3A", "B2", "34 LB", "4521879345", "NDLS", "SDAH"]);
  // It's in the list, upcoming, and opens its details (live status isn't open yet that far ahead)
  await p.goto(`${SITE}?m=train&v=journeys`);
  await settle(p, 600);
  const card = p.locator(".jcard");
  assert.equal(await card.count(), 1);
  assert.match(await card.textContent(), /3A · B2 · 34 LB/);
  assert.match(await card.locator(".chip").textContent(), /In \d+ days/);
  await card.click();
  const det = p.locator("#journey-detail");
  await det.waitFor();
  assert.match(await det.locator(".jn-copy").textContent(), /452 187 9345/);
  assert.match(await det.textContent(), /Mum picks up at Howrah/);
  const [dl] = await Promise.all([p.waitForEvent("download"), det.locator(".cta", { hasText: "Add to calendar" }).click()]);
  assert.match(dl.suggestedFilename(), /^train-12314-\d{4}-\d{2}-\d{2}\.ics$/);
  assert.deepEqual(p.errors, []);
});

await test("journeys: swipe left to delete, with Undo", async () => {
  const p = await page();
  const d = addDays(istToday(), 4);
  await p.goto(`${SITE}?m=train&from=NDLS&to=HWH&d=${d}`);
  await settle(p, 900);
  await p.locator('li[data-no="12302"] .tc-save').click();
  await p.locator("#journey-add .cta", { hasText: "Save trip" }).click();
  await p.goto(`${SITE}?m=train&v=journeys`);
  await settle(p, 600);
  const card = p.locator(".jcard");
  const box = await card.boundingBox();
  await p.mouse.move(box.x + box.width - 30, box.y + box.height / 2);
  await p.mouse.down();
  for (let i = 1; i <= 10; i++) await p.mouse.move(box.x + box.width - 30 - i * 30, box.y + box.height / 2 + 2);
  await p.mouse.up();
  await settle(p, 500);
  assert.equal(await p.locator(".jcard").count(), 0, "gone after a long swipe");
  assert.equal(await p.evaluate(() => JSON.parse(localStorage.getItem("journeys")).length), 0);
  assert.match(await p.locator("#toast").textContent(), /Deleted 12302/);
  await p.locator("#toast .toast-act").click();
  await settle(p, 400);
  assert.equal(await p.locator(".jcard").count(), 1, "Undo brings it back");
  // A short swipe opens the Delete button instead
  const b2 = await p.locator(".jcard").boundingBox();
  await p.mouse.move(b2.x + b2.width - 30, b2.y + b2.height / 2);
  await p.mouse.down();
  for (let i = 1; i <= 4; i++) await p.mouse.move(b2.x + b2.width - 30 - i * 22, b2.y + b2.height / 2);
  await p.mouse.up();
  await settle(p, 400);
  assert.equal(await p.locator(".jcard-wrap.open").count(), 1);
  await p.locator(".jcard-del").click();
  await settle(p, 500);
  assert.equal(await p.locator(".jcard").count(), 0);
  assert.deepEqual(p.errors, []);
});

await test("journeys: add one from scratch by stations and day", async () => {
  const p = await page();
  await p.goto(`${SITE}?m=train&v=journeys`);
  await settle(p, 500);
  assert.match(await p.locator(".jn-empty h2").textContent(), /No upcoming trips/);
  await p.locator("#journeys-add").click();
  const sheet = p.locator("#journey-add");
  await sheet.locator("#jn-from").focus();
  await sheet.locator("#jn-from-list .st-opt").first().waitFor();
  await sheet.locator("#jn-from").fill("mys");
  await settle(p);
  await p.keyboard.press("Enter");
  await sheet.locator("#jn-to").fill("kacheguda");
  await settle(p);
  await p.keyboard.press("Enter");
  await sheet.locator("#jn-date").fill(addDays(istToday(), 2));
  await sheet.locator(".cta", { hasText: "Find my train" }).click();
  await sheet.locator(".jn-pick button").first().waitFor();
  await sheet.locator(".jn-pick button").first().click();
  assert.match(await sheet.locator(".jn-summary").textContent(), /12786/);
  await sheet.locator(".cta", { hasText: "Save trip" }).click();
  await settle(p, 500);
  assert.equal(await p.locator(".jcard").count(), 1, "the list updates straight away");
  assert.deepEqual(p.errors, []);
});

await test("journeys: a past trip keeps how it actually ran; the home screen shows the next one", async () => {
  const p = await page();
  const start = addDays(istToday(), -2);
  const t = (h, m) => new Date(Date.parse(`${start}T00:00:00+05:30`) + (h * 60 + m) * 60000).toISOString();
  const past = { id: "jpast", no: "12627", name: "Karnataka SF Express", startDate: start, from: { code: "SBC", name: "KSR Bengaluru" }, to: { code: "BPL", name: "Bhopal Jn" }, dep: t(6, 0), arr: t(30, 0), schedMin: 1440, km: 1400, cls: "3A", coach: "B4", seat: "12 LB", pnr: "", notes: "" };
  const soonStart = addDays(istToday(), 2);
  const soon = { ...past, id: "jsoon", startDate: soonStart, dep: new Date(Date.parse(`${soonStart}T19:20:00+05:30`)).toISOString(), arr: new Date(Date.parse(`${soonStart}T19:20:00+05:30`) + 86400000).toISOString() };
  await p.addInitScript((list) => localStorage.setItem("journeys", JSON.stringify(list)), [past, soon]);
  // The tracker's answer for that run: left 6 minutes late, arrived 42 minutes late.
  await p.context().route(`${API}/api/train**`, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      headers: { "Access-Control-Allow-Origin": new URL(SITE).origin },
      body: JSON.stringify({
        kind: "train", number: "12627", name: "Karnataka SF Express", date: start, status: { phase: "arrived" }, position: {},
        stops: [
          { code: "SBC", name: "KSR Bengaluru", km: 0, halts: true, platform: "2", sched: { arr: null, dep: t(6, 0) }, actual: { arr: null, dep: t(6, 6) }, expected: { arr: null, dep: null }, delay: { arr: null, dep: 6 }, passed: true },
          { code: "BPL", name: "Bhopal Jn", km: 1390, halts: true, platform: "4", sched: { arr: t(30, 0), dep: t(30, 10) }, actual: { arr: t(30, 42), dep: null }, expected: { arr: null, dep: null }, delay: { arr: 42, dep: null }, passed: true },
        ],
      }),
    })
  );
  await p.goto(`${SITE}`);
  await settle(p, 800);
  assert.match(await p.locator(".home-jn").textContent(), /Your next train/);
  await p.goto(`${SITE}?m=train&v=journeys`);
  await settle(p, 1500);
  await p.locator(".jn-tabs button", { hasText: "Past" }).click();
  await settle(p, 300);
  const card = p.locator(".jcard.past");
  assert.equal(await card.count(), 1);
  assert.match(await card.locator(".chip").textContent(), /42m late/);
  // The numbers are a summary card (headline over label), not chips like the filter above
  assert.match(await p.locator(".stat-card").textContent(), /1trip taken/);
  assert.equal(await p.locator(".stat-card button, .stat-card [role=button]").count(), 0, "nothing in the summary looks tappable");
  await card.click();
  const det = p.locator("#journey-detail");
  await det.waitFor();
  assert.match(await det.locator(".jn-tiles").textContent(), /Arrived42m late/);
  assert.match(await det.locator(".jn-tiles").textContent(), /36m longer than the timetable/);
  assert.match(await det.textContent(), /PF 2/);
  assert.deepEqual(p.errors, []);
});

await test("journeys: a PNR fills in the whole trip, and every passenger on it", async () => {
  const p = await page();
  await p.goto(`${SITE}?m=train&v=journeys`);
  await settle(p, 500);
  await p.locator("#journeys-add").click();
  const sheet = p.locator("#journey-add");
  await sheet.locator("#jn-pnr-find").fill("12345");
  await sheet.locator(".cta", { hasText: "Fill in from PNR" }).click();
  assert.match(await sheet.locator(".field-error").first().textContent(), /10 digits/);
  await sheet.locator("#jn-pnr-find").fill("1234567891");
  await sheet.locator(".cta", { hasText: "Fill in from PNR" }).click();
  await sheet.locator(".jn-summary").waitFor();
  assert.match(await sheet.locator(".jn-summary").textContent(), /12786/);
  assert.match(await sheet.locator(".jn-summary").textContent(), /KSR Bengaluru to Kacheguda/);
  // Each end says its own date (you arrive the next morning), and the ticket's journey time shows
  const dayName = (iso) => new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${iso}T12:00:00Z`));
  const ends = await sheet.locator(".jn-summary .jn-end-day").allTextContents();
  assert.deepEqual(ends.map((t) => t.replace(",", "")), [dayName(addDays(istToday(), 3)), dayName(addDays(istToday(), 4))].map((t) => t.replace(",", "")));
  // It leaves SBC at 6:00 PM (both timetables); the ticket's 5:45 PM is when it gets there
  assert.equal(await sheet.locator(".jn-summary .jn-dur").textContent(), "11h 40m");
  assert.ok(!/\bnull\b/.test(await sheet.textContent()), "no empty slot printed as null");
  assert.equal(await sheet.locator('.jn-classes button[aria-pressed="true"]').textContent(), "3A");
  assert.equal(await sheet.locator("#jn-coach").inputValue(), "B3");
  assert.equal(await sheet.locator("#jn-seat").inputValue(), "59 UB", "the berth type comes with it");
  assert.equal(await sheet.locator("#jn-pnr").inputValue(), "1234567891");
  // One row per passenger
  assert.equal(await sheet.locator(".jn-pax-row").count(), 2);
  assert.match(await sheet.locator(".jn-pax-row").nth(1).textContent(), /Waitlist 4/);
  assert.match(await sheet.locator(".jn-bk-head").textContent(), /WL 4.*Chart not prepared yet/);
  await sheet.locator(".cta", { hasText: "Save trip" }).click();
  await settle(p, 500);
  const saved = await p.evaluate(() => JSON.parse(localStorage.getItem("journeys")));
  assert.deepEqual([saved[0].no, saved[0].from.code, saved[0].to.code, saved[0].pnrLinked, saved[0].booking.passengers.length], ["12786", "SBC", "KCG", true, 2]);
  assert.match(saved[0].dep, /T12:30:00\.000Z$/, "leaves at 6:00 PM in India");
  assert.match(saved[0].fromArr, /T12:15:00\.000Z$/, "gets in at 5:45 PM, as the ticket shows");
  assert.equal(saved[0].timeCheck.fromMatch, "arrival");
  // The card says it's still waitlisted, and how many are travelling
  const card = p.locator(".jcard");
  assert.match(await card.locator(".jc-meta").textContent(), /WL 4.*B3 · 59 UB · 2 travellers/);
  await card.click();
  const det = p.locator("#journey-detail");
  await det.waitFor();
  assert.equal(await det.locator(".jn-pax-row").count(), 2);
  assert.match(await det.textContent(), /PF 5 \(tentative\)/);
  assert.equal(await det.locator(".jn-leg-dur").textContent(), "11h 40m journey");
  await det.locator(".jn-coach").first().waitFor();
  assert.ok(!/\bnull\b/.test(await det.textContent()), "no empty slot printed as null");
  assert.match(await det.textContent(), /Arrives 5:45 PM, 15 min halt/);
  assert.match(await det.locator(".jn-times-note").textContent(), /Your ticket shows 5:45 PM, when the train gets to KSR Bengaluru\. It leaves at 6:00 PM, as both timetables say\./);
  assert.equal(await det.locator(".jn-leg-day").count(), 2, "a date by each station");
  assert.equal(await det.locator(".cta", { hasText: "Share trip" }).count(), 1);
  assert.deepEqual(p.errors, []);
});

await test("journeys: on the platform, find your coach and your berth, and name who's travelling", async () => {
  const p = await page();
  await p.goto(`${SITE}?m=train&v=journeys`);
  await settle(p, 400);
  await p.locator("#journeys-add").click();
  const sheet = p.locator("#journey-add");
  await sheet.locator("#jn-pnr-find").fill("1234567890");
  await sheet.locator(".cta", { hasText: "Fill in from PNR" }).click();
  await sheet.locator(".jn-summary").waitFor();
  await sheet.locator(".cta", { hasText: "Save trip" }).click();
  await settle(p, 400);
  await p.locator(".jcard").click();
  const det = p.locator("#journey-detail");
  await det.locator(".jn-coach.mine").waitFor();
  // The answers first: platform, coach, berth
  const tiles = await det.locator(".jn-pass-tile").allInnerTexts();
  assert.deepEqual(tiles.map((t) => t.replace(/\s+/g, " ").trim()), ["PLATFORM 5 Likely", "COACH B3 AC 3 Tier", "BERTH 59 Upper"]);
  // The coach order, with B3 marked; one instruction at a time
  assert.equal(await det.locator(".jn-coach").count(), 22);
  assert.equal(await det.locator(".jn-coach.mine b").textContent(), "B3");
  const coachSay = det.locator(".jn-coachbox .jn-coach-say");
  assert.equal(await coachSay.textContent(), "Tap the coach you're standing at");
  await det.locator(".jn-coach b", { hasText: /^S4$/ }).click();
  assert.equal(await coachSay.textContent(), "Walk 6 coaches towards S5about 140 m");
  await det.locator(".jn-coach b", { hasText: /^B2$/ }).click();
  assert.equal(await coachSay.textContent(), "Walk 1 coach towards B3about 20 m");
  assert.equal(await det.locator(".jn-coachbox .jn-card-head .chip").textContent(), "All 3 sources place B3", "even etrain's older rake has B3 between B4 and B2");
  assert.equal(await det.locator(".jn-loco").count(), 1, "the engine is drawn at its end");
  // The evidence is folded away until asked for
  const coachSure = det.locator(".jn-coachbox .jn-sure");
  assert.equal(await coachSure.getAttribute("open"), null);
  await coachSure.locator("summary").click();
  assert.match(await coachSure.textContent(), /erail\.in and ConfirmTkt list this order; etrain\.info lists another\./);
  assert.match(await coachSure.textContent(), /erail\.in, ConfirmTkt and etrain\.info put B3 between B4 and B2\./);
  assert.match(await coachSure.textContent(), /The LPR end probably comes in first, behind the engine, as no reversal is listed before here\./);
  // The berth: what to look for, whichever door you came in by
  const berthSay = det.locator(".jn-berthbox .jn-coach-say");
  assert.equal(await berthSay.textContent(), "Look for 57–64above the bay, near the door at the end with the highest numbers");
  assert.equal(await det.locator(".jn-b.mine").textContent(), "59UB");
  assert.equal(await det.locator(".jn-berth-is").textContent(), "59 · Upper · in the main bay");
  assert.match(await det.locator(".jn-bay").getAttribute("aria-label"), /Bay 57 to 64\. Berth 59 is the upper berth in the main bay\./);
  // Add who's travelling; it stays through a re-check
  await det.locator(".jn-pax-edit").click();
  await det.locator(".jn-pax-form input").first().fill("Asha Rao");
  await det.locator(".jn-pax-form input").nth(1).fill("31");
  await det.locator(".jn-pax-form select").selectOption("F");
  await det.locator(".pill-btn", { hasText: "Save" }).click();
  await settle(p, 300);
  assert.match(await det.locator(".jn-pax-who small").textContent(), /^Asha Rao · 31 · Female/);
  await det.locator(".jn-bk-refresh").click();
  await settle(p, 1500);
  assert.match(await det.locator(".jn-pax-who small").textContent(), /^Asha Rao · 31 · Female/, "kept after checking again");
  const saved = await p.evaluate(() => JSON.parse(localStorage.getItem("journeys"))[0]);
  assert.deepEqual(saved.travellers, { 1: { name: "Asha Rao", age: 31, gender: "F" } });
  assert.deepEqual(p.errors, []);
});

await test("journeys: ticket times are matched to the timetable, never assumed to be departures", async () => {
  const p = await page();
  await p.goto(`${SITE}?m=train`);
  const r = await p.evaluate(async () => {
    const { timetableTimes } = await import("./js/journeys.js");
    const t = (stops, from, to, day, ticket) => {
      const x = timetableTimes(stops, from, to, day, ticket);
      return x && { ...x, check: { fromMatch: x.check.fromMatch, toMatch: x.check.toMatch } };
    };
    const sbc = { code: "SBC", arr: "17:45", dep: "18:00", day: 1 };
    const kcg = { code: "KCG", arr: "05:40", dep: null, day: 2 };
    return {
      arrival: t([sbc, kcg], "SBC", "KCG", "2026-11-14", { from: "17:45", to: "05:40" }),
      departure: t([sbc, kcg], "SBC", "KCG", "2026-11-14", { from: "18:00", to: "05:40" }),
      neither: t([sbc, kcg], "SBC", "KCG", "2026-11-14", { from: "17:30", to: "05:50" }),
      // gets in before midnight, leaves after it
      midnight: t([{ code: "A", arr: "23:50", dep: "00:05", day: 1 }, { code: "B", arr: "06:00", day: 2 }], "A", "B", "2026-11-14", { from: "23:50" }),
      missing: t([sbc], "SBC", "KCG", "2026-11-14", {}),
    };
  });
  assert.deepEqual([r.arrival.dep, r.arrival.fromArr, r.arrival.arr, r.arrival.schedMin, r.arrival.check.fromMatch, r.arrival.check.toMatch], ["2026-11-14T12:30:00.000Z", "2026-11-14T12:15:00.000Z", "2026-11-15T00:10:00.000Z", 700, "arrival", true]);
  assert.deepEqual([r.departure.dep, r.departure.check.fromMatch], ["2026-11-14T12:30:00.000Z", "departure"]);
  assert.deepEqual([r.neither.check.fromMatch, r.neither.check.toMatch], ["neither", false]);
  assert.deepEqual([r.midnight.fromArr, r.midnight.dep, r.midnight.arr], ["2026-11-14T18:20:00.000Z", "2026-11-14T18:35:00.000Z", "2026-11-15T00:30:00.000Z"]);
  assert.equal(r.missing, null, "no destination in the timetable: no guess");
  assert.deepEqual(p.errors, []);
});

await test("journeys: hours before boarding, today's run is checked, and every source is named", async () => {
  const at = (mins) => new Date(Date.now() + mins * 60000).toISOString();
  const j = {
    id: "jday", no: "12786", name: "Ashokapuram - Kacheguda SF Express", startDate: istToday(),
    from: { code: "SBC", name: "KSR Bengaluru" }, to: { code: "KCG", name: "Kacheguda" }, dep: at(120), arr: at(820), schedMin: 700, cls: "3A", coach: "B3", seat: "59 UB", pnr: "1234567890", notes: "",
    pnrLinked: true, booking: { overall: "confirmed", chart: "prepared", platform: "5", checkedAt: at(0), passengers: [{ n: 1, kind: "confirmed", booking: "CNF", current: "CNF", coach: "B3", berth: "59", berthType: "Upper", berthFrom: "railway", position: null }] },
  };
  const order = "LPR GN GN H1 A2 A1 B6 B5 B4 B3 B2 B1 S7 S6 S5 S4 S3 S2 S1 GN GN SLRD".split(" ");
  const dayof = (ntes) => ({
    kind: "dayof", no: "12786", date: istToday(), at: "SBC",
    coaches: ntes ? { list: order.map((id) => ({ id, cls: /^B/.test(id) ? "3A" : null })), source: "ntes" } : null,
    platform: { ntes: ntes ? { pf: "6", mark: "*" } : null, railyatri: "5", confirmtkt: "5" },
    delay: { ntes: ntes ? 13 : null, railyatri: 0, confirmtkt: 10 },
    sources: [{ name: "ntes", ok: ntes, why: ntes ? null : "timed out" }, { name: "railyatri", ok: true, why: null }, { name: "confirmtkt", ok: true, why: null }],
    status: { checkedAt: new Date().toISOString() },
  });
  for (const ntes of [true, false]) {
    const p = await page();
    await p.addInitScript((list) => localStorage.setItem("journeys", JSON.stringify(list)), [j]);
    await p.context().route(`${API}/api/dayof**`, (route) => route.fulfill({ status: 200, contentType: "application/json", headers: { "Access-Control-Allow-Origin": new URL(SITE).origin }, body: JSON.stringify(dayof(ntes)) }));
    // Today's live run, for the tracker the trip opens into
    await p.context().route(`${API}/api/train**`, (route) =>
      route.fulfill({
        status: 200, contentType: "application/json", headers: { "Access-Control-Allow-Origin": new URL(SITE).origin },
        body: JSON.stringify({
          kind: "train", number: "12786", name: j.name, date: istToday(), status: { phase: "running" }, position: {},
          stops: [
            { code: "SBC", name: "KSR Bengaluru", km: 144, halts: true, platform: "5", sched: { arr: at(105), dep: at(120) }, actual: { arr: null, dep: null }, expected: { arr: at(118), dep: at(130) }, delay: { arr: 13, dep: 10 }, passed: false },
            { code: "KCG", name: "Kacheguda", km: 769, halts: true, platform: "4", sched: { arr: at(820), dep: null }, actual: { arr: null, dep: null }, expected: { arr: at(830), dep: null }, delay: { arr: 10, dep: null }, passed: false },
          ],
        }),
      })
    );
    await p.goto(`${SITE}?m=train&v=journeys`);
    await settle(p, 500);
    await p.locator(".jcard").click(); // a booking opens its details, even on the day
    const det = p.locator("#journey-detail");
    await det.locator(".jn-today .jn-live-dot").waitFor({ timeout: 15000 });
    await det.locator(".jn-today .jn-sure summary").click();
    const text = await det.locator(".jn-today").textContent();
    const tiles = (await det.locator(".jn-pass-tile").allInnerTexts()).map((t) => t.replace(/\s+/g, " ").trim());
    if (ntes) {
      assert.match(text, /Today's run · up to 13 min late at KSR Bengaluru/);
      assert.match(text, /Delay at KSR Bengaluru: NTES 13 min, RailYatri 0 min, ConfirmTkt 10 min\./);
      assert.equal(tiles[0], "PLATFORM 6 Provisional");
      await det.locator(".jn-coachbox .chip", { hasText: "Today's run" }).waitFor();
      await det.locator(".jn-coachbox .jn-sure summary").click();
      assert.match(await det.locator(".jn-coachbox .jn-sure").textContent(), /Today's order at KSR Bengaluru, from the railway's enquiry system \(NTES\)\.It matches the published order\./);
      assert.equal(await det.locator(".jn-loco").count(), 0, "no engine is drawn on today's order: NTES doesn't mark it");
    } else {
      assert.match(text, /No answer: NTES \(timed out\)\./);
      assert.match(text, /hasn't confirmed the platform or coach order yet/);
      assert.equal(tiles[0], "PLATFORM 5 Planned");
    }
    // Live status expands right here, no trip to another screen
    const live = det.locator(".jn-live-btn");
    assert.equal(await live.getAttribute("aria-expanded"), "false");
    await live.click();
    await det.locator(".jn-live-panel .status-body").waitFor();
    assert.equal(await live.getAttribute("aria-expanded"), "true");
    assert.equal(await det.locator(".jn-live-full").count(), 1);
    await live.click();
    assert.equal(await det.locator(".jn-live-panel").isHidden(), true, "folds away again");
    assert.ok(!/\bnull\b/.test(await det.textContent()));
    assert.deepEqual(p.errors, []);
  }
});

await test("journeys: the way in shows your next trip, and adds one from a PNR", async () => {
  const p = await page();
  await p.goto(`${SITE}?m=train`);
  await settle(p, 400);
  const entry = p.locator("#jn-entry-wrap");
  assert.equal(await entry.isVisible(), true);
  assert.match(await entry.textContent(), /Live status, seats and bookings for your trains and flights, in one place/);
  assert.equal(await p.locator("#jn-entry-count").isHidden(), true);
  await p.locator("#jn-entry-add").click();
  await p.locator("#jn-pnr-find").waitFor();
  await p.locator("#jn-pnr-find").fill("1234567890");
  await p.locator("#journey-add .cta", { hasText: "Fill in from PNR" }).click();
  await p.locator("#journey-add .jn-summary").waitFor();
  await p.locator("#journey-add .cta", { hasText: "Save trip" }).click();
  await settle(p, 400);
  assert.equal(await p.locator("#jn-entry-count").textContent(), "1");
  assert.match(await p.locator("#jn-entry-sub").textContent(), /^Next: \w{3},? \d+ \w{3} · SBC → KCG · B3 59 UB$/);
  await p.goto(`${SITE}?m=flight`);
  await settle(p, 300);
  assert.equal(await entry.isHidden(), false, "My trips holds flights too, so it's on the flight side as well");
  assert.match(await p.locator("#jn-entry-sub").textContent(), /SBC → KCG/, "the same next trip, whichever side you're on");
  assert.deepEqual(p.errors, []);
});

await test("tracker: on board, this phone says where the train is and how late", async () => {
  const run = JSON.parse(rec("run-12785-running.json"));
  const line = run.stops.filter((x) => x.lat && x.lon);
  const i = line.findIndex((x) => !x.passed && !x.halts && x.sched.arr);
  const [a, b, c] = [line[i - 1], line[i], line[i + 1]];
  const mid = (x, y, f = 0.5) => ({ latitude: x.lat + f * (y.lat - x.lat), longitude: x.lon + f * (y.lon - x.lon), accuracy: 15 });
  const halts = run.stops.filter((x) => x.halts);
  const from = halts[0];
  const to = halts.at(-1);
  const p = await page();
  await p.context().grantPermissions(["geolocation"], { origin: new URL(SITE).origin });
  await p.context().setGeolocation(mid(a, b, 0.9));
  await p.clock.install({ time: new Date("2026-11-06T00:12:00Z") });
  await p.context().route(`${API}/api/train**`, (route) => route.fulfill({ status: 200, contentType: "application/json", headers: { "Access-Control-Allow-Origin": new URL(SITE).origin }, body: JSON.stringify(run) }));
  await p.addInitScript((j) => localStorage.getItem("journeys") || localStorage.setItem("journeys", JSON.stringify([j])), { id: "ob1", no: "12785", name: "Ashokapuram Express", startDate: "2026-11-05", from: { code: from.code, name: from.name }, to: { code: to.code, name: to.name }, dep: from.sched.dep, arr: to.sched.arr });
  await p.goto(`${SITE}?m=train&no=12785&d=2026-11-05&s=${to.code}`);
  const card = p.locator(".onb");
  await card.waitFor();
  assert.match(await card.innerText(), /Your location stays on this phone/);
  if (process.env.SHOTS) await card.screenshot({ path: `${process.env.SHOTS}/onb-off.png` });
  await card.getByRole("button", { name: "I'm on board" }).click();
  await p.waitForFunction((n) => document.querySelector(".onb")?.innerText.includes(n), b.name);
  assert.match(await card.innerText(), /How late it is shows at the next station/);
  await p.clock.fastForward(60000);
  await p.context().setGeolocation(mid(b, c, 0.1));
  await p.waitForFunction((n) => document.querySelector(".onb")?.innerText.includes(`Passed ${n}`), b.name);
  assert.match(await p.locator(".now-fresh").innerText(), /From this phone's location/);
  if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/onb-on.png`, fullPage: true });
  await p.context().setGeolocation({ latitude: 28.6, longitude: 77.2, accuracy: 15 });
  await p.waitForFunction(() => /Not on this train's line/.test(document.querySelector(".onb")?.innerText));
  await card.getByRole("button", { name: "Stop" }).click();
  assert.equal(await card.getByRole("button", { name: "I'm on board" }).count(), 1);
  assert.deepEqual(p.errors, []);
  await p.context().close();
});

await test("a leg's place search: says when only towns answer, or nothing does", async () => {
  const p = await page();
  let answer = null;
  await p.context().route(`${API}/api/place**`, (route) =>
    route.fulfill({ status: answer ? 200 : 502, contentType: "application/json", headers: { "Access-Control-Allow-Origin": new URL(SITE).origin }, body: JSON.stringify(answer || { error: "upstream_unavailable", message: "down" }) })
  );
  await p.goto(`${SITE}?v=plans`);
  await p.locator(".cta", { hasText: "New journey" }).click();
  await p.locator(".cta", { hasText: /Add the first leg|Add a leg/ }).first().evaluate((b) => b.click());
  await p.locator(".pl-modebtn", { hasText: "Cab or car" }).evaluate((b) => b.click());
  const field = p.locator(".pl-field").first();
  await field.locator("input").fill("Gateway of India");
  await field.getByText("Place search isn't answering").waitFor();
  answer = { places: [{ name: "Indiranagar", label: "Indiranagar, Karnataka, India", lat: 12.97, lon: 77.64, kind: "town" }], townsOnly: true };
  await field.locator("input").fill("Indiranagar");
  await field.getByText("Showing towns and areas only").waitFor();
  if (process.env.SHOTS) await field.screenshot({ path: `${process.env.SHOTS}/place.png` });
  await field.getByRole("option").click();
  await field.getByText("On the map: Indiranagar, Karnataka, India").waitFor();
  assert.deepEqual(p.errors, []);
  await p.context().close();
});

await test("family following: the phone on board shares station times, and home sees them", async () => {
  const run = JSON.parse(rec("run-12785-running.json"));
  const line = run.stops.filter((x) => x.lat && x.lon);
  const i = line.findIndex((x) => !x.passed && !x.halts && x.sched.arr);
  const [a, b, c] = [line[i - 1], line[i], line[i + 1]];
  const mid = (x, y, f) => ({ latitude: x.lat + f * (y.lat - x.lat), longitude: x.lon + f * (y.lon - x.lon), accuracy: 15 });
  const halts = run.stops.filter((x) => x.halts);
  const [from, to] = [halts[0], halts.at(-1)];
  // The server checks times against its own clock: the run is moved to now
  const now = new Date();
  const shift = now - Date.parse("2026-11-06T00:12:00Z");
  const move = (t) => (t ? new Date(Date.parse(t) + shift).toISOString() : t);
  for (const x of run.stops) for (const k of ["sched", "actual", "expected"]) for (const e of ["arr", "dep"]) if (x[k]?.[e]) x[k][e] = move(x[k][e]);
  run.status.lastUpdated = move(run.status.lastUpdated);
  const date = new Date(Date.parse(from.sched.dep) + 5.5 * 3600e3).toISOString().slice(0, 10); // the day it left, in India
  run.date = date;
  const open = async () => {
    const p = await page();
    await p.clock.install({ time: now });
    await p.context().route(`${API}/api/train**`, (route) => route.fulfill({ status: 200, contentType: "application/json", headers: { "Access-Control-Allow-Origin": new URL(SITE).origin }, body: JSON.stringify(run) }));
    return p;
  };
  {
    const p = await open();
    await p.context().grantPermissions(["geolocation"], { origin: new URL(SITE).origin });
    await p.context().setGeolocation(mid(a, b, 0.9));
    await p.addInitScript((j) => {
      navigator.share = undefined;
      navigator.clipboard.writeText = async (t) => void (window.__copied = t);
      localStorage.getItem("journeys") || localStorage.setItem("journeys", JSON.stringify([j]));
    }, { id: "fam1", no: "12785", startDate: date, from: { code: from.code, name: from.name }, to: { code: to.code, name: to.name }, dep: from.sched.dep, arr: to.sched.arr, pnr: "1234567890" });
    await p.goto(`${SITE}?m=train&no=12785&d=${date}&s=${to.code}`);
    await p.locator(".onb").getByRole("button", { name: "I'm on board" }).click();
    await p.locator(".onb").getByRole("button", { name: "Let family follow" }).click();
    await p.getByText("Link copied").waitFor();
    if (process.env.SHOTS) await p.locator(".onb").screenshot({ path: `${process.env.SHOTS}/fam-on.png` });
    const url = (await p.evaluate(() => window.__copied)).split(" ").pop();
    assert.match(url, /\/t\/12785-[^#]+#f=[A-Za-z0-9_-]{22}$/);
    const key = await p.evaluate(() => JSON.parse(localStorage.getItem("journeys"))[0].ride.key);
    assert.ok(!url.includes(key), "the link can't be used to write");

    const q = await open();
    const { readTripPath, appUrl, rideIn } = await import("../js/links.js");
    const u = new URL(url);
    await q.goto(appUrl({ ...readTripPath(u.pathname, date), ride: rideIn(u.hash) }, SITE) + "&shared=1");
    await q.getByText("Someone on board is sharing with you").waitFor();
    assert.doesNotMatch(q.url(), /[?&]f=/, "the code doesn't stay in the address");

    // The train passes a station the railway never reports
    await p.clock.fastForward(60000);
    await p.context().setGeolocation(mid(b, c, 0.1));
    await p.waitForFunction((n) => document.querySelector(".onb")?.innerText.includes(`Passed ${n}`), b.name);
    // (the phones' clocks jump ahead; the server's doesn't, so its last write is made older)
    for (const [k, v] of QUOTA.map) if (k.startsWith("ride/")) QUOTA.map.set(k, JSON.stringify({ ...JSON.parse(v), updated: new Date(now - 600000).toISOString() }));
    await p.clock.fastForward(10 * 60000);
    await settle(p, 500);
    await q.clock.fastForward(10 * 60000);
    await q.locator(".now-fresh", { hasText: "From a phone on board" }).waitFor({ timeout: 8000 });
    assert.match(await q.locator(".now-card").innerText(), new RegExp(`Passed ${b.name}`));
    if (process.env.SHOTS) await q.locator(".now-card").screenshot({ path: `${process.env.SHOTS}/fam-home.png` });
    const kept = [...QUOTA.map.entries()].filter(([k]) => k.startsWith("ride/")).map(([, v]) => JSON.stringify(v)).join();
    assert.ok(kept.includes(b.code) && !/1234567890|lat|lon|fam1/.test(kept), kept.slice(0, 300));

    await p.getByRole("button", { name: "Stop sharing" }).click();
    await p.getByText("Sharing is off, and the times are deleted.").waitFor();
    assert.equal([...QUOTA.map.keys()].filter((k) => k.startsWith("ride/")).length, 0);
    assert.deepEqual([...p.errors, ...q.errors], []);
    await p.context().close();
    await q.context().close();
  }
});

await test("tracker: the stops after yours fold behind a chevron, and open again", async () => {
  const run = rec("run-12785-running.json"); // 12785 on 6 Nov, recorded while it ran
  const p = await page();
  await p.clock.install({ time: new Date("2026-11-06T00:12:00Z") }); // the moment it was recorded
  await p.context().route(`${API}/api/train**`, (route) => route.fulfill({ status: 200, contentType: "application/json", headers: { "Access-Control-Allow-Origin": new URL(SITE).origin }, body: run }));
  await p.goto(`${SITE}?m=train&no=12785&d=2026-11-05&s=BNC`);
  await p.locator(".hero-card").waitFor();
  const halts = JSON.parse(run).stops.filter((x) => x.halts);
  const after = halts.length - 1 - halts.findIndex((x) => x.code === "BNC");
  const fold = p.locator(".tl-fold.later button");
  assert.equal(await fold.getAttribute("aria-expanded"), "false");
  assert.match(await fold.textContent(), new RegExp(`^${after} later stopsEnds at Ashokapuram, ~\\d{1,2}:\\d{2} [AP]M$`));
  assert.equal(await p.locator(".tl-row .tl-code", { hasText: /^SBC$/ }).count(), 0, "KSR Bengaluru is folded away");
  assert.equal(await p.locator(".tl-row.mine .tl-code").textContent(), "BNC");
  await fold.click();
  await p.locator(".tl-row .tl-code", { hasText: /^SBC$/ }).waitFor();
  assert.equal(await p.locator(".tl-fold.later button").getAttribute("aria-expanded"), "true");
  assert.match(await p.locator(".tl-fold.later button").textContent(), new RegExp(`Hide the ${after} stops after yours`));
  await p.locator(".tl-fold.later button").click();
  await settle(p, 200);
  assert.equal(await p.locator(".tl-row .tl-code", { hasText: /^SBC$/ }).count(), 0, "and folds again");
  assert.equal(await p.getByText("10 min halt at KSR Bengaluru").count(), 0, "no tips for halts after you've got off");
  // Changing your stop opens them, so any station can be picked
  await p.locator(".hero-card .pill-btn", { hasText: "Change" }).click();
  await p.locator(".tl-row .tl-code", { hasText: /^SBC$/ }).waitFor();
  // Your stop at the end of the line: nothing to fold, and the halt on the way is worth knowing
  await p.goto(`${SITE}?m=train&no=12785&d=2026-11-05&s=AP`);
  await p.locator(".hero-card").waitFor();
  assert.equal(await p.locator(".tl-fold.later").count(), 0);
  assert.match(await p.getByText("10 min halt at KSR Bengaluru").locator("..").textContent(), /Due ~\d{1,2}:\d{2} [AP]M, by the timetable/);
  assert.deepEqual(p.errors, []);
});

await test("tracker in a booking: honest times, refresh, and a stop you pick stays picked", async () => {
  // 12785 on 6 Nov at 5:49 AM, as the source sent it: 27 min late at the train, but "0 min late"
  // from KSR Bengaluru on, which would mean making up 27 min in 37 of running.
  const run = JSON.parse(rec("run-12785-running.json"));
  run.status.delayMin = 27;
  for (const x of run.stops) if (!x.passed) {
    const d = ["BNCE", "BNC"].includes(x.code) ? 27 : 0;
    x.delay = { arr: d, dep: d };
    x.expected = { arr: x.sched.arr && new Date(Date.parse(x.sched.arr) + d * 60000).toISOString(), dep: x.sched.dep && new Date(Date.parse(x.sched.dep) + d * 60000).toISOString() };
  }
  const j = { id: "jreal", no: "12785", name: "Kacheguda - Ashokapuram SF Express", startDate: "2026-11-05", from: { code: "KCG", name: "Kacheguda" }, to: { code: "SBC", name: "KSR Bengaluru" }, dep: "2026-11-05T13:35:00.000Z", arr: "2026-11-06T00:40:00.000Z", schedMin: 665, cls: "3A", coach: "B1", seat: "39 SL", pnr: "", notes: "" };
  const p = await page();
  await p.clock.install({ time: new Date("2026-11-06T00:19:00Z") }); // 5:49 AM in India
  await p.addInitScript((l) => localStorage.getItem("journeys") || localStorage.setItem("journeys", JSON.stringify(l)), [j]);
  await p.context().route(`${API}/api/train**`, (route) => route.fulfill({ status: 200, contentType: "application/json", headers: { "Access-Control-Allow-Origin": new URL(SITE).origin }, body: JSON.stringify(run) }));
  const openLive = async () => {
    await p.goto(`${SITE}?m=train&v=journeys`);
    await settle(p, 400);
    await p.locator(".jcard").click();
    await p.locator("#journey-detail .jn-live-btn").click();
    await p.locator("#journey-detail .jn-live-panel .hero-card").waitFor();
  };
  await openLive();
  const det = p.locator("#journey-detail");
  // Not 6:10: the source's "0 min late" is more than the train could make up
  assert.equal((await det.locator(".hero-time").textContent()).replace(/\s+/g, ""), "~6:27AM");
  // The chip is how late it is now, from the latest report (27 min at Yelahanka), not a forecast
  assert.equal(await det.locator(".hero-card .chip").first().textContent(), "Running 27m late now");
  // The forecast stays with the stops ahead: up to 42, as delays grow near big junctions (it came in 39 late)
  assert.ok((await det.locator(".t-est-range").allTextContents()).includes("17–42m late"));
  // When it was checked, when it checks next, and a way to check now
  assert.match(await det.locator(".jn-live-fresh p").textContent(), /^Checked 5:49 AM · next check in \d+ min$/);
  await det.locator(".jn-live-refresh").click();
  assert.equal(await det.locator(".jn-live-refresh span").textContent(), "Just checked", "no repeat call within a minute");
  // Readable inside the sheet: the sheet's small grey text doesn't reach the tracker
  const styles = await p.evaluate(() => {
    const cs = (sel) => getComputedStyle(document.querySelector(`#journey-detail ${sel}`));
    return { name: cs(".tl-name").color, now: cs(".now-text").color, hero: cs(".hero-time").marginTop };
  });
  assert.notEqual(styles.now, styles.name, "the Now card keeps its light text");
  assert.equal(styles.hero, "0px");
  // Pick Bangalore Cant: it's your stop now, said in a toast you can see
  await det.locator(".tl-row", { hasText: "Bangalore Cant" }).click();
  await det.locator(".hero-place", { hasText: "Bangalore Cant" }).waitFor();
  assert.equal(await p.evaluate(() => document.querySelector(".toast").parentElement.id), "journey-detail", "the toast shows inside the open sheet");
  assert.match(await p.locator(".toast").textContent(), /Bangalore Cant \(Bengaluru\) is now your stop for this trip/);
  assert.equal(await det.locator(".hero-ticket").textContent(), "Ticket: SBC · Use it");
  // It stays picked after reopening the app
  await p.reload();
  await openLive();
  assert.match(await det.locator(".hero-place").textContent(), /Bangalore Cant/);
  assert.match(await det.locator(".jn-live-btn small").textContent(), /your stop: Bangalore Cant/);
  // And back to the ticket's, which clears the pick
  await det.locator(".hero-ticket").click();
  await det.locator(".hero-place", { hasText: "KSR Bengaluru" }).waitFor();
  assert.equal(await p.evaluate(() => JSON.parse(localStorage.getItem("journeys"))[0].stopOverride), null);
  assert.equal(await det.locator(".hero-ticket").count(), 0);
  assert.deepEqual(p.errors, []);
});

await test("tracker: a stop picked on a run you've saved is kept on that journey", async () => {
  const run = rec("run-12785-running.json");
  const j = { id: "jsave", no: "12785", name: "Kacheguda - Ashokapuram SF Express", startDate: "2026-11-05", from: { code: "KCG", name: "Kacheguda" }, to: { code: "SBC", name: "KSR Bengaluru" }, dep: "2026-11-05T13:35:00.000Z", arr: "2026-11-06T00:40:00.000Z", cls: "3A", coach: "B1", seat: "39", pnr: "", notes: "" };
  const p = await page();
  await p.clock.install({ time: new Date("2026-11-06T00:07:00Z") });
  await p.addInitScript((l) => localStorage.getItem("journeys") || localStorage.setItem("journeys", JSON.stringify(l)), [j]);
  await p.context().route(`${API}/api/train**`, (route) => route.fulfill({ status: 200, contentType: "application/json", headers: { "Access-Control-Allow-Origin": new URL(SITE).origin }, body: run }));
  await p.goto(`${SITE}?m=train&no=12785&d=2026-11-05&s=SBC`);
  await p.locator(".hero-card").waitFor();
  await p.locator(".tl-row", { hasText: "Bangalore Cant" }).click();
  await p.locator(".hero-place", { hasText: "Bangalore Cant" }).waitFor();
  assert.deepEqual(await p.evaluate(() => JSON.parse(localStorage.getItem("journeys"))[0].stopOverride), { code: "BNC", name: "Bangalore Cant (Bengaluru)" });
  assert.equal(await p.locator(".hero-ticket").textContent(), "Ticket: SBC · Use it");
  assert.deepEqual(p.errors, []);
});

await test("journeys: a PNR with no booking says so kindly", async () => {
  const p = await page({ env: { PNR_WAIT_MS: "2500" } }); // the Worker waits ~24 s for real
  await p.goto(`${SITE}?m=train&v=journeys`);
  await settle(p, 500);
  await p.locator("#journeys-add").click();
  const sheet = p.locator("#journey-add");
  await sheet.locator("#jn-pnr-find").fill("9999999999");
  await sheet.locator(".cta", { hasText: "Fill in from PNR" }).click();
  await sheet.locator(".field-error:not([hidden])").first().waitFor({ timeout: 40000 });
  assert.match(await sheet.locator(".field-error:not([hidden])").first().textContent(), /No booking found for this PNR\. Check the 10 digits/);
  assert.equal(await sheet.locator(".cta", { hasText: "Fill in from PNR" }).isEnabled(), true, "ready to try again");
  assert.deepEqual(p.errors, []);
});

await test("journeys: share a trip as a link to live status at your stop", async () => {
  const p = await page();
  const start = addDays(istToday(), 2);
  const j = { id: "jshare", no: "12786", name: "Ashokapuram - Kacheguda SF Express", startDate: start, from: { code: "SBC", name: "KSR Bengaluru" }, to: { code: "KCG", name: "Kacheguda" }, dep: `${start}T12:15:00.000Z`, arr: `${addDays(start, 1)}T00:10:00.000Z`, schedMin: 715, cls: "3A", coach: "B3", seat: "59", pnr: "", notes: "" };
  await p.addInitScript((list) => {
    localStorage.setItem("journeys", JSON.stringify(list));
    // No share sheet in this browser: the link is copied instead.
    Object.defineProperty(navigator, "share", { value: undefined });
    window.__copied = null;
    Object.defineProperty(navigator, "clipboard", { value: { writeText: async (t) => (window.__copied = t) } });
  }, [j]);
  await p.goto(`${SITE}?m=train&v=journeys`);
  await settle(p, 500);
  await p.locator(".jcard").click();
  await p.locator("#journey-detail .cta", { hasText: "Share trip" }).click();
  // The short link is made by a request first: wait for the copy rather than a fixed time
  await p.waitForFunction(() => window.__copied, null, { timeout: 10000 });
  const text = await p.evaluate(() => window.__copied);
  // Warm, first person, and the facts: the train, where from and when, when it gets in, the seat
  assert.match(text, /^🚆 Off to Kacheguda on \w{3} \d{1,2} \w{3}! On the Ashokapuram - Kacheguda SF Express \(12786\), leaving KSR Bengaluru at 5:45 PM and rolling into Kacheguda around 5:40 AM the next day\. Coach B3, berth 59\. Follow along live: /);
  // A short link on Track's own address: /t/<train>-<day><Mon>-<board>-<stop>
  const link = new URL(text.split(" ").pop());
  const [, mo, dd] = start.split("-").map(Number);
  assert.equal(link.origin, new URL(SITE).origin, "on Track's own address, not the Worker's");
  assert.equal(link.pathname, `/t/12786-${dd}${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][mo - 1]}-SBC-KCG`, "where they board, then the stop");
  assert.match(await p.locator("#toast").textContent(), /Trip link copied/);
  // Opening it lands on live status at that stop (the site's 404 page reads the short link)
  const notFound = readFileSync(new URL("../404.html", import.meta.url), "utf8");
  await p.route(`${SITE}t/**`, (route) => route.fulfill({ status: 404, contentType: "text/html", body: notFound }));
  await p.goto(link.href);
  await p.waitForURL(/[?&]m=train/);
  assert.deepEqual([params(p).m, params(p).no, params(p).d, params(p).s], ["train", "12786", start, "KCG"]);
  assert.deepEqual(p.errors, []);
});

await test("shared trips: a link someone sent opens with Add to my trips; on an iPhone it copies into the app", async () => {
  const run = rec("run-12785-running.json");
  const p = await page({ userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1" });
  await p.clock.install({ time: new Date("2026-11-06T00:12:00Z") });
  await p.addInitScript(() => {
    window.__copied = null;
    Object.defineProperty(navigator, "clipboard", { value: { writeText: async (t) => (window.__copied = t) } });
  });
  await p.context().route(`${API}/api/train**`, (route) => route.fulfill({ status: 200, contentType: "application/json", headers: { "Access-Control-Allow-Origin": new URL(SITE).origin }, body: run }));
  // In Safari on an iPhone: the first button copies the trip for the app on the Home Screen
  await p.goto(`${SITE}?m=train&no=12785&d=2026-11-05&s=BNC&shared=1`);
  await p.locator(".shared-card").waitFor();
  await p.locator(".shared-card .cta", { hasText: "Copy for my Track app" }).click();
  assert.equal(await p.evaluate(() => window.__copied), `${SITE}t/12785-5Nov-BNC`);
  assert.match(await p.locator(".shared-card").textContent(), /Open Track from your Home Screen/);
  // The app: the link pasted into Today's box opens the trip, ready to add
  await p.goto(SITE);
  await p.locator("#omni-q").fill(`${SITE}t/12785-5Nov-BNC`);
  await p.locator("#omni-q").press("Enter");
  await p.locator(".shared-card").waitFor();
  assert.deepEqual([params(p).no, params(p).d, params(p).s, params(p).shared], ["12785", "2026-11-05", "BNC", "1"]);
  // Whose is it: someone you follow, or yours
  await p.locator(".shared-card .cta", { hasText: /Add it here|Add to my trips/ }).first().click();
  await p.locator(".shared-card input").fill("Riya");
  await p.locator(".shared-card .cta", { hasText: "Add to my trips" }).click();
  assert.match(await p.locator("#toast").textContent(), /Added to your trips as Riya's trip/);
  assert.match(await p.locator(".shared-card").textContent(), /In your trips, as Riya's trip/);
  const saved = await p.evaluate(() => JSON.parse(localStorage.getItem("journeys")).map((j) => [j.no, j.startDate, j.to.code, j.for]));
  assert.deepEqual(saved, [["12785", "2026-11-05", "BNC", "Riya"]]);
  assert.deepEqual(p.errors, []);
});

await test("journeys: on travel day the trip pins itself, and stays unpinned once you unpin it", async () => {
  const p = await page();
  const start = istToday();
  const at = (mins) => new Date(Date.now() + mins * 60000).toISOString();
  const j = { id: "jtoday", no: "12627", name: "Karnataka SF Express", startDate: start, from: { code: "SBC", name: "KSR Bengaluru" }, to: { code: "BPL", name: "Bhopal Jn" }, dep: at(120), arr: at(1500), schedMin: 1380, km: 1390, cls: "3A", coach: "B4", seat: "12", pnr: "", notes: "" };
  await p.addInitScript((list) => localStorage.getItem("journeys") || localStorage.setItem("journeys", JSON.stringify(list)), [j]);
  await p.context().route(`${API}/api/train**`, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      headers: { "Access-Control-Allow-Origin": new URL(SITE).origin },
      body: JSON.stringify({
        kind: "train", number: "12627", name: "Karnataka SF Express", date: start, status: { phase: "upcoming" }, position: {},
        stops: [
          { code: "SBC", name: "KSR Bengaluru", km: 0, halts: true, platform: "2", sched: { arr: null, dep: at(120) }, actual: { arr: null, dep: null }, expected: { arr: null, dep: at(120) }, delay: { arr: null, dep: 0 }, passed: false },
          { code: "BPL", name: "Bhopal Jn", km: 1390, halts: true, platform: null, sched: { arr: at(1500), dep: at(1510) }, actual: { arr: null, dep: null }, expected: { arr: at(1500), dep: null }, delay: { arr: 0, dep: null }, passed: false },
        ],
      }),
    })
  );
  await p.goto(`${SITE}`);
  await settle(p, 2500);
  const pin = await p.evaluate(() => JSON.parse(localStorage.getItem("pinned")));
  assert.deepEqual([pin?.no, pin?.date, pin?.stop, pin?.auto], ["12627", start, "BPL", "jtoday"]);
  const island = p.locator(".island");
  assert.equal(await island.getAttribute("aria-hidden"), "false");
  assert.match(await p.locator("#toast").textContent(), /pinned to the top for today's trip/);
  // One rule everywhere: the island arrives as a pill; a tap opens it, a second tap unpins
  assert.equal(await island.evaluate((el) => el.classList.contains("mini")), true, "arrives as the pill");
  await island.locator(".isl-open").click();
  assert.equal(await island.evaluate((el) => el.classList.contains("mini")), false, "a tap opens it");
  await island.locator(".isl-pin").click();
  await settle(p, 300);
  await p.reload();
  await settle(p, 2500);
  assert.equal(await p.evaluate(() => localStorage.getItem("pinned")), null, "doesn't pin itself again");
  assert.deepEqual(p.errors, []);
});

await test("the clock setting switches every time between 12- and 24-hour, and is remembered", async () => {
  const p = await page();
  await p.goto(`${SITE}?m=train&from=NDLS&to=HWH&d=${istToday()}&t=16:00`);
  await settle(p, 900);
  const first = p.locator(".train-list .tcard").first();
  assert.match(await first.locator(".tc-t").first().textContent(), /^\d{1,2}:\d{2} (AM|PM)$/);
  assert.ok((await first.locator(".tc-t .plus").count()) === 1, "overnight arrival shows +1");
  assert.match(await p.locator(".rc-when span").textContent(), /Leaving after 4:00 PM/);
  // Settings live in You (there's no separate menu any more)
  assert.equal(await p.locator(".menu-btn").count(), 0, "no hamburger menu");
  await p.goto(`${SITE}?v=profile`);
  await settle(p, 400);
  assert.equal(await p.locator("#sources .clock-seg").count(), 0, "not in Sources and credits");
  await p.locator('#view-profile .clock-seg [data-clock="24"]').click();
  await p.goBack();
  await settle(p, 900);
  assert.equal(await p.locator('#view-profile .clock-seg [data-clock="24"]').getAttribute("aria-checked"), "true");
  assert.match(await first.locator(".tc-t").first().textContent(), /^\d{2}:\d{2}$/);
  assert.match(await p.locator(".rc-when span").textContent(), /Leaving after 16:00/);
  await p.reload();
  await settle(p, 900);
  assert.match(await p.locator(".train-list .tc-t").first().textContent(), /^\d{2}:\d{2}$/, "remembered after reload");
  assert.deepEqual(p.errors, []);
});

await test("with no choice yet, the clock follows the device", async () => {
  const p = await page({ locale: "en-GB" });
  await p.goto(`${SITE}?m=train&from=NDLS&to=HWH&d=${istToday()}`);
  await settle(p, 900);
  assert.equal(await p.evaluate(() => document.documentElement.dataset.clock), "24");
  const q = await page({ locale: "en-US" });
  await q.goto(`${SITE}?m=train`);
  assert.equal(await q.evaluate(() => document.documentElement.dataset.clock), "12");
});

await test("flights: the airline's estimate, the plane flying in, and how this flight usually runs", async () => {
  const p = await page({ env: { flightStatus: true, FA_KEY: "fa-test" } });
  const day = istToday();
  await p.clock.install({ time: new Date(`${day}T16:21:00Z`) }); // 9:51 PM in India
  await p.goto(`${SITE}?m=flight&no=6E6254&d=${day}`);
  await p.locator(".inbound-card").waitFor();
  const text = (sel) => p.locator(sel).first().textContent();
  assert.equal(await text(".phase-banner .lead"), "Departs in");
  assert.match(await text(".phase-banner .sub"), /Delayed 15m, now 10:45 PM/);
  assert.match(await text(".phase-banner"), /Your plane is in the air from Goa/);
  // 6E 724 from Goa reaches the gate 10:17 PM, as the airline estimates, for a 10:45 PM departure
  assert.match(await text(".inbound-card .ib-lead"), /6E 724 from Goa \(Dabolim\) brings the plane/);
  assert.match(await text(".inbound-card .ib-verdict"), /^At the gate 28 min before your departure/);
  assert.doesNotMatch(await text(".inbound-card"), /tight|quickest|at the earliest/i, "no guessed turnaround");
  assert.match(await text(".phase-banner"), /reaches the gate 10:17 PM, 28 min before 10:45 PM\./);
  // All four times, with the schedule struck through where it moved
  const rows = await p.locator(".g2g-row .g2g-label").allTextContents();
  assert.deepEqual(rows, ["Leaves the gate", "Takes off", "Lands", "At the gate"]);
  assert.equal(await text(".g2g-row .g2g-time s"), "10:30 PM");
  assert.match(await text(".hist-lead"), /Usually leaves 11 min early/);
  assert.equal(await p.locator(".hist-col").count(), 11);
  assert.match(await text(".data-credit"), /FlightAware/);
  // The original time above, struck through; the new one big, saying what it is
  assert.equal(await p.locator(".leg").first().locator(".leg-was s").textContent(), "10:30 PM");
  assert.match(await p.locator(".leg").first().locator(".leg-time").textContent(), /^10:45 PM/);
  assert.match(await p.locator(".leg").first().locator(".leg-note").textContent(), /^Leaves the gate, 15m late · in \d+ min$/);
  assert.match(await p.locator(".leg").nth(1).locator(".leg-note").textContent(), /^At the gate, 10m late · in /);
  // This phone keeps a different clock (UTC here) from the airports: its own time is given too
  assert.match(await p.locator(".leg").first().locator(".leg-yours").textContent(), /^5:15 PM your time \((UTC|GMT)\)$/);
  // Every time on the route card says its zone; tapping one shows it around the world
  assert.equal(await p.locator(".leg .tz-chip").first().textContent(), "IST›");
  assert.match(await p.locator(".tz-hint").textContent(), /Tap IST beside a time to see it in another city/, "a tip says the label can be tapped");
  await p.locator(".leg .tz-chip").first().dispatchEvent("click");
  assert.equal(await p.locator(".tz-hint").count(), 0, "and goes once it's been used");
  await p.locator(".tz-sheet[open]").waitFor();
  const places = await p.locator(".tz-row .tz-where strong").allTextContents();
  assert.equal(places[0], "Chandigarh");
  assert.match(await p.locator(".tz-row.base .tz-when strong").textContent(), /10:45 PM/);
  await p.locator(".tz-add-in").fill("london");
  await p.locator(".tz-pick button").first().click();
  assert.ok((await p.locator(".tz-row .tz-where strong").allTextContents()).includes("London"), "an added city appears");
  assert.match(await p.locator(".tz-row", { hasText: "London" }).locator(".tz-when strong").textContent(), /5:15 PM/, "London is 5½ hours behind in November");
  // On a phone a sheet closes with a pull down; a short pull springs back
  await swipeDown(p, ".tz-sheet .sheet-grab", 40);
  await p.waitForTimeout(450);
  assert.equal(await p.locator(".tz-sheet").evaluate((d) => d.open), true, "a short pull springs back");
  await swipeDown(p, ".tz-sheet .sheet-grab");
  await p.waitForTimeout(450);
  assert.equal(await p.locator(".tz-sheet").evaluate((d) => d.open), false, "a long pull closes it");
  // Booking code and seat: typed in, checked, kept on this phone
  await p.locator(".fm-slot").nth(1).dispatchEvent("click");
  await p.locator(".fm-input").nth(1).fill("14c");
  await p.locator(".fm-input").nth(1).press("Enter");
  assert.equal(await text(".fm-slot.set .fm-value"), "14C");
  assert.match(await p.evaluate(() => localStorage.getItem("flightMine")), /"seat":"14C"/);
  // The banner opens the section its last line is about
  await p.locator(".inbound-card summary").dispatchEvent("click");
  assert.equal(await p.locator(".inbound-card").getAttribute("open"), null);
  await p.locator(".phase-banner").dispatchEvent("click");
  assert.equal(await p.locator(".inbound-card").getAttribute("open"), "");
  // The board: late in colour, tiles that say what isn't announced yet
  assert.equal(await p.locator(".leg").first().locator(".leg-time .t-late").count(), 1);
  assert.match(await text(".leg-chips .gate-chip"), /^6Belt$/, "belt 6, before landing");
  await p.locator(".leg-later").first().dispatchEvent("click");
  assert.match(await text(".leg-tip"), /The departure gate isn't announced yet/);
  // The plane's day, and a way to follow the inbound flight
  assert.deepEqual(await p.locator(".ib-chain b").allTextContents(), ["GOI", "IXC", "HYD"]);
  assert.match(await p.locator(".ib-open").getAttribute("href"), /m=flight&no=6E724/);
  // Recent days fold; a day tapped says what happened
  // (dispatched: the floating island may sit over them on a small screen)
  await p.locator(".hist-card summary").dispatchEvent("click");
  await p.locator(".hist-col.late").first().dispatchEvent("click");
  assert.match(await text(".hist-said"), /19m late · left 10:49 PM · in 1:08 AM/);
  assert.deepEqual(p.errors, []);
});

await test("flights: with nothing reported, the schedule is the schedule, not 'on time'", async () => {
  const p = await page({ env: { flightStatus: true } });
  const day = istToday();
  await p.clock.install({ time: new Date(`${day}T16:21:00Z`) });
  await p.goto(`${SITE}?m=flight&no=6E6254&d=${addDays(day, 1)}`);
  await p.locator(".phase-banner .sub").waitFor();
  assert.equal(await p.locator(".phase-banner .sub").textContent(), "No live update yet. Scheduled 10:30 PM");
  assert.match(await p.locator(".leg-note").first().textContent(), /^Scheduled, no update yet · in \d+h \d+m$/);
  assert.match(await p.locator(".leg-note").nth(1).textContent(), /A model estimates 1:03 AM/);
  assert.equal(await p.locator(".leg-time .t-late, .leg-time .t-early").count(), 0, "no colour: nothing's known either way");
  // Every tile from before is still there
  assert.deepEqual(await p.locator(".facts .fact > span:not(.fact-icon)").allTextContents(), ["Narrow-body jet", "Flight time"], "no distance in this answer, so no distance tile");
  assert.deepEqual(p.errors, []);
});

await test("my trips: a flight saved from its status, with its booking code, opens live inside the trip", async () => {
  const p = await page({ env: { flightStatus: true, FA_KEY: "fa-test" } });
  const day = istToday();
  await p.clock.install({ time: new Date(`${day}T16:21:00Z`) });
  await p.goto(`${SITE}?m=flight&no=6E6254&d=${day}`);
  await p.locator(".fmine").waitFor();
  // Booking code typed before saving goes with the trip
  await p.locator(".fm-slot").first().dispatchEvent("click");
  await p.locator(".fm-input").first().fill("x7kq2p");
  await p.locator(".fm-input").first().press("Enter");
  await p.locator(".fm-trip").dispatchEvent("click");
  assert.equal(await p.locator(".fm-trip").textContent(), "In My trips");
  const saved = await p.evaluate(() => JSON.parse(localStorage.getItem("journeys")));
  assert.equal(saved.length, 1);
  assert.deepEqual([saved[0].kind, saved[0].no, saved[0].from.code, saved[0].to.code, saved[0].bookingCode], ["flight", "6E6254", "IXC", "HYD", "X7KQ2P"]);
  // The list, from the flight side: the same card as a train's, with the plane and the moon
  await p.goto(`${SITE}?m=flight&v=journeys`);
  await p.locator(".jcard").waitFor();
  assert.match(await p.locator(".jc-train").textContent(), /6E 6254 IndiGo/);
  assert.match(await p.locator(".jcard .trip-facts").textContent(), /2h 30m.*Overnight/);
  assert.match(await p.locator(".jcard .jc-meta").textContent(), /Booking X7KQ2P/);
  // Its details: the booking, and live status opening inside
  await p.locator(".jcard").click();
  await p.locator("#journey-detail[open]").waitFor();
  assert.match(await p.locator("#journey-detail .jn-rows").textContent(), /Booking codeX7KQ2P/);
  await p.locator("#journey-detail .jn-live-btn").click();
  await p.locator("#journey-detail .jn-live-panel .phase-banner").waitFor();
  assert.match(await p.locator("#journey-detail .jn-live-panel .phase-banner").textContent(), /Departs in/);
  assert.deepEqual(p.errors, []);
});

await test("my trips: add a flight by its number, and trains and flights sit in one list", async () => {
  const p = await page({ env: { flightStatus: true, FA_KEY: "fa-test" } });
  const day = istToday();
  await p.goto(`${SITE}?m=train&v=journeys`);
  await settle(p, 400);
  await p.locator("#journeys-add").click();
  await p.locator("#journey-add .jn-kind").waitFor();
  await p.locator('#journey-add .jn-kind [role="radio"]', { hasText: "Flight" }).click();
  await p.locator("#jn-fno").fill("6e 6254");
  await p.locator("#jn-fdate").fill(day);
  await p.locator("#journey-add .cta", { hasText: "Find my flight" }).click();
  await p.locator("#jn-fseat").waitFor();
  await p.locator("#jn-fseat").fill("14c");
  await p.locator("#journey-add .cta", { hasText: "Save flight" }).click();
  assert.match(await p.locator("#toast").textContent(), /Saved to My trips/);
  await settle(p, 400);
  assert.equal(await p.locator(".jcard").count(), 1);
  assert.match(await p.locator(".jcard .jc-meta").textContent(), /Seat 14C/);
  assert.deepEqual(p.errors, []);
});

await test("planes: a registration in the flight box opens that plane: what it is, its photo, its day", async () => {
  const p = await page({ env: { flightStatus: true } });
  await p.goto(`${SITE}?m=flight`);
  await settle(p, 400);
  await p.locator("#q").fill("vt-iik");
  await p.locator("#search-form").evaluate((f) => f.requestSubmit());
  await p.waitForURL(/reg=VT-IIK/);
  await p.locator(".plane-page").waitFor();
  assert.equal(await p.locator(".plane-make .maker").textContent(), "Airbus");
  assert.equal(await p.locator(".plane-make strong").textContent(), "Airbus A320neo");
  assert.match(await p.locator(".plane-facts").first().textContent(), /Narrow-body jet · 2 jet engines · usually 150–194 seats · type first flew 2014/);
  assert.match(await p.locator(".plane-dl").textContent(), /Exact modelA320 251NSL.*OwnerIndiGo/);
  assert.match(await p.locator(".plane-photo figcaption").textContent(), /Mohit Purswani \/ Planespotters\.net/);
  assert.ok((await p.locator(".pf-row").count()) >= 3, "its flights around today");
  assert.match(await p.locator(".pf-row").first().textContent(), /6E \d+/);
  assert.deepEqual(p.errors, []);
});

await test("planes: flight search shows each plane's maker, and can show only Airbus or only Boeing", async () => {
  const p = await page();
  await p.goto(`${SITE}?m=flight&from=DEL&to=BLR&d=${addDays(istToday(), 2)}`);
  await p.locator(".maker-filter").waitFor();
  const all = await p.locator(".fcard").count();
  assert.ok((await p.locator(".fcard .maker", { hasText: "Boeing" }).count()) >= 1);
  await p.locator('.maker-filter [role="radio"]', { hasText: "Airbus" }).click();
  await settle(p, 300);
  const airbus = await p.locator(".fcard").count();
  assert.ok(airbus < all && airbus > 0);
  assert.equal(await p.locator(".fcard .maker", { hasText: "Boeing" }).count(), 0);
  assert.match(await p.locator(".maker-note").textContent(), new RegExp(`^${airbus} of ${all} flights use Airbus planes`));
  // Remembered next time
  await p.reload();
  await p.locator(".maker-filter").waitFor();
  assert.equal(await p.locator('.maker-filter [aria-checked="true"]').textContent(), "Airbus");
  assert.deepEqual(p.errors, []);
});

await test("planes: a flight shows its plane, and says so when it changed since you saved the trip", async () => {
  const p = await page({ env: { flightStatus: true, FA_KEY: "fa-test" } });
  const day = istToday();
  // Saved when a Boeing was planned; it's an Airbus A320neo now
  const trip = { id: "jsw", kind: "flight", no: "6E6254", name: "IndiGo", startDate: day, from: { code: "IXC", name: "Chandigarh" }, to: { code: "HYD", name: "Hyderabad" }, dep: `${day}T17:00:00Z`, arr: `${day}T19:30:00Z`, aircraft: "Boeing 737-800", createdAt: new Date().toISOString() };
  await p.addInitScript((t) => localStorage.setItem("journeys", JSON.stringify([t])), trip);
  await p.clock.install({ time: new Date(`${day}T16:21:00Z`) });
  await p.goto(`${SITE}?m=flight&no=6E6254&d=${day}`);
  await p.locator(".plane-sec").waitFor();
  assert.equal(await p.locator(".plane-sec .maker").first().textContent(), "Airbus");
  assert.equal(await p.locator(".plane-sec .plane-make strong").textContent(), "A320neo");
  assert.match(await p.locator(".plane-sec .plane-facts").first().textContent(), /Narrow-body jet/);
  assert.match(await p.locator(".plane-swap").textContent(), /it was Boeing 737-800, it's now Airbus A320neo/);
  assert.match(await p.locator(".phase-banner").textContent(), /Plane changed: now Airbus A320neo, was Boeing 737-800/);
  assert.deepEqual(p.errors, []);
});

await test("today: one box opens a train, a flight, a plane or a PNR, and explains anything else", async () => {
  const p = await page();
  await p.goto(SITE);
  await settle(p);
  // Not a number of any kind: said plainly, and nothing opens
  await p.locator("#omni-q").fill("1234");
  await p.keyboard.press("Enter");
  assert.match(await p.locator("#omni-error").textContent(), /Train numbers have 5 digits and PNRs have 10. That one has 4/);
  assert.equal(params(p).m, undefined);
  // A train number opens today's run
  await p.locator("#omni-q").fill("12786");
  await p.keyboard.press("Enter");
  await settle(p, 600);
  assert.deepEqual([params(p).m, params(p).no, params(p).d], ["train", "12786", istToday()]);
  // A flight number, typed loosely
  await p.goto(SITE);
  await p.locator("#omni-q").fill("6e 6254");
  await p.keyboard.press("Enter");
  await settle(p, 600);
  assert.deepEqual([params(p).m, params(p).no], ["flight", "6E6254"]);
  // A plane's registration
  await p.goto(SITE);
  await p.locator("#omni-q").fill("vt-iik");
  await p.keyboard.press("Enter");
  await settle(p, 600);
  assert.deepEqual([params(p).m, params(p).reg], ["flight", "VT-IIK"]);
  // A PNR opens Add a trip and reads the booking (held here: the live PNR service would move the
  // sheet on, sooner or later, and this checks only that it opened with the number in it)
  await p.route("**/api/pnr**", () => {});
  await p.goto(SITE);
  await p.locator("#omni-q").fill("1234567890");
  await p.keyboard.press("Enter");
  await p.locator("#journey-add").waitFor();
  assert.equal(await p.locator("#jn-pnr-find").inputValue(), "1234567890");
  assert.deepEqual(p.errors, []);
});

await test("tabs: Today, Trips, Journeys, Search and You, each with its own screen and the right tab lit", async () => {
  const p = await page();
  await p.goto(SITE);
  await settle(p);
  const lit = () => p.locator('#tabbar [aria-current="page"]').getAttribute("data-tab");
  assert.equal(await lit(), "home");
  for (const [tab, view] of [["journeys", "#view-journeys"], ["plans", "#view-plans"], ["search", "#view-search"], ["profile", "#view-profile"], ["home", "#view-home"]]) {
    await p.locator(`#tabbar [data-tab="${tab}"]`).click();
    await settle(p, 500);
    assert.equal(await p.locator(view).isVisible(), true, tab);
    assert.equal(await lit(), tab);
  }
  // Search remembers trains or flights, and switches between them
  await p.locator('#tabbar [data-tab="search"]').click();
  await settle(p, 500);
  await p.locator('#mode-switch [data-mode="flight"]').click();
  await settle(p, 500);
  assert.equal(params(p).m, "flight");
  assert.equal(await p.locator("#search-title").textContent(), "Which flight?");
  await p.locator('#tabbar [data-tab="profile"]').click();
  await settle(p, 400);
  assert.equal(await p.locator('#tabbar [data-tab="search"]').getAttribute("href"), "?m=flight");
  // Explore is part of Search now: an old link lands there, with its tools under More
  await p.goto(`${SITE}?v=explore`);
  await settle(p, 500);
  assert.equal(await p.locator("#view-search").isVisible(), true);
  assert.equal(await p.locator("#x-plane").isVisible(), true);
  assert.equal(await p.locator("#tabbar [data-tab]").count(), 5);
  // A train opened from Today keeps Today lit; Back returns there
  await p.goto(SITE);
  await settle(p);
  await p.locator("#omni-q").fill("12786");
  await p.keyboard.press("Enter");
  await settle(p, 600);
  assert.equal(await lit(), "home");
  assert.deepEqual(p.errors, []);
});

await test("people: import from an iPhone contact card, then pick them when adding a trip", async () => {
  const p = await page({ userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1" });
  await p.goto(`${SITE}?v=profile`);
  await settle(p);
  // iPhones have no contact picker for web apps: the way in is a contact card file
  assert.equal(await p.locator(".people-cta", { hasText: "Pick from contacts" }).count(), 0);
  await p.locator("#people-vcf").setInputFiles(new URL("./fixtures/contacts-ios.vcf", import.meta.url).pathname);
  await p.locator("#profile-people .person-row", { hasText: "Mumma" }).waitFor();
  assert.match(await p.locator("#toast").textContent(), /Added 2 people from your contacts/);
  assert.deepEqual(await p.locator("#profile-people .person-row strong").allTextContents(), ["Mumma", "Riya Sharma"]);
  // Riya's photo came with her card, shrunk; Mum has initials
  const src = await p.locator("#profile-people .person-row", { hasText: "Riya" }).locator(".face img").getAttribute("src");
  assert.match(src, /^data:image\/jpeg;base64,/);
  assert.equal(await p.locator("#profile-people .person-row", { hasText: "Mumma" }).locator(".face").textContent(), "M");
  // Only names and photos are kept
  const book = await p.evaluate(() => localStorage.getItem("people"));
  assert.doesNotMatch(book, /98765|example\.com/);
  // Adding a trip: they're one tap away
  await p.goto(`${SITE}?m=train&v=journeys`);
  await settle(p);
  await p.locator("#journeys-add").click();
  await p.locator("#journey-add").waitFor();
  assert.ok((await p.locator("#journey-add").textContent()).length > 0);
  // Removing someone with no trips
  await p.goto(`${SITE}?v=profile`);
  await settle(p);
  await p.locator('.person-x[aria-label="Remove Mumma"]').click();
  assert.deepEqual(await p.locator("#profile-people .person-row strong").allTextContents(), ["Riya Sharma"]);
  assert.deepEqual(p.errors, []);
});

await test("explore and you: look up a plane, open the converter, see your travel added up and change settings", async () => {
  const p = await page();
  const day = istToday();
  const past = { id: "jp", no: "12786", name: "Kacheguda Express", startDate: "2026-10-01", from: { code: "SBC", name: "KSR Bengaluru" }, to: { code: "KCG", name: "Kacheguda" }, dep: "2026-10-01T12:15:00Z", arr: "2026-10-02T00:10:00Z", km: 610, result: { arrDelay: 4, km: 610, complete: true }, createdAt: "2026-09-20T10:00:00Z" };
  const next = { id: "jn", kind: "flight", no: "6E6254", name: "IndiGo", startDate: addDays(day, 3), from: { code: "IXC", name: "Chandigarh" }, to: { code: "HYD", name: "Hyderabad" }, dep: `${addDays(day, 3)}T17:00:00Z`, arr: `${addDays(day, 3)}T19:30:00Z`, createdAt: new Date().toISOString() };
  await p.addInitScript((list) => localStorage.setItem("journeys", JSON.stringify(list)), [past, next]);
  await p.goto(`${SITE}?v=explore`);
  await settle(p);
  await p.locator("#x-reg").fill("not a plane");
  await p.keyboard.press("Enter");
  assert.match(await p.locator("#x-reg-error").textContent(), /registration looks like VT-IIK/);
  await p.locator("#x-reg").fill("vt-iik");
  await p.keyboard.press("Enter");
  await settle(p, 600);
  assert.equal(params(p).reg, "VT-IIK");
  await p.goto(`${SITE}?v=explore`);
  await p.locator("#x-tz").click();
  await p.locator(".tz-sheet[open]").waitFor();
  await p.keyboard.press("Escape");
  await settle(p, 300); // the sheet's history entry comes off first
  // You: the trips add up, and the badge on Trips counts what's coming
  await p.goto(`${SITE}?v=profile`);
  await settle(p);
  const stats = await p.locator(".p-stats").textContent();
  assert.match(stats, /1trip taken/);
  assert.match(stats, /1coming up/);
  assert.match(stats, /610 kmby train · 1 trip/);
  assert.doesNotMatch(stats, /flown/, "no flights taken: no empty flight tile");
  assert.equal(await p.locator("#tab-trips-badge").textContent(), "1");
  // Settings work from here as from the menu
  await p.locator('#view-profile .theme-seg [data-theme="dark"]').click();
  assert.equal(await p.evaluate(() => document.documentElement.dataset.theme), "dark");
  assert.equal(await p.locator('#view-profile .theme-seg [data-theme="dark"]').getAttribute("aria-checked"), "true");
  await p.locator('#view-profile .clock-seg [data-clock="24"]').click();
  assert.equal(await p.evaluate(() => document.documentElement.dataset.clock), "24");
  // Today leads with the next trip
  await p.goto(SITE);
  await settle(p);
  assert.match(await p.locator(".home-jn.hero").textContent(), /Your next flight/);
  assert.match(await p.locator(".home-jn.hero .hj-count").textContent(), /^in \d+ days$/);
  // One trip ahead: nothing empty printed as words, and the pass shows its fields
  assert.doesNotMatch(await p.locator("#view-home").innerText(), /\bnull\b|\bundefined\b/);
  assert.doesNotMatch(await p.locator(".home-jn.hero .hj-label").textContent(), /in \d+ days/i, "the label names the day; the pill counts down");
  assert.deepEqual(p.errors, []);
});

await test("design: each device gets its own look and icons", async () => {
  const UA = {
    ios: "Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1",
    android: "Mozilla/5.0 (Linux; Android 16; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Mobile Safari/537.36",
    windows: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36 Edg/141.0.0.0",
  };
  const looks = {};
  for (const [want, userAgent] of Object.entries(UA)) {
    const p = await page({ userAgent });
    await p.goto(SITE);
    await settle(p);
    looks[want] = await p.evaluate(() => document.documentElement.dataset.platform);
    // The tab icons are the platform's own: Material's and Fluent's are filled paths, Track's are strokes
    looks[`${want}-icon`] = await p.locator('#tabbar [data-tab="home"] svg').first().getAttribute("fill");
    assert.deepEqual(p.errors, []);
  }
  assert.deepEqual([looks.ios, looks.android, looks.windows], ["ios", "android", "windows"]);
  assert.equal(looks["ios-icon"], "none");
  assert.equal(looks["android-icon"], "currentColor");
  assert.equal(looks["windows-icon"], "currentColor");
  // The selected tab shows its filled icon
  const p = await page({ userAgent: UA.ios });
  await p.goto(`${SITE}?v=profile`);
  await settle(p);
  assert.equal(await p.locator('#tabbar [data-tab="profile"] svg.on').isVisible(), true);
  assert.equal(await p.locator('#tabbar [data-tab="home"] svg.on').isVisible(), false);
  // The device decides; You has no picker for it
  assert.equal(await p.evaluate(() => document.documentElement.dataset.platform), "ios");
  assert.equal(await p.locator("#look-pick").count(), 0);
  assert.deepEqual(p.errors, []);
});

await test("ask track: a question typed on Today opens the chat, answers from your trips, and remembers the subject", async () => {
  const p = await page({ env: { flightStatus: true, FA_KEY: "fa-test" } });
  const day = istToday();
  const flight = { id: "jf", kind: "flight", no: "6E6254", name: "IndiGo", startDate: addDays(day, 2), from: { code: "IXC", name: "Chandigarh" }, to: { code: "HYD", name: "Hyderabad" }, dep: `${addDays(day, 2)}T17:00:00Z`, arr: `${addDays(day, 2)}T19:30:00Z`, depTz: "Asia/Kolkata", seat: "14C", createdAt: new Date().toISOString() };
  const train = { id: "jt", no: "20703", name: "Vande Bharat Express", startDate: addDays(day, 5), from: { code: "KCG", name: "Kacheguda" }, to: { code: "YPR", name: "Yesvantpur Jn" }, dep: `${addDays(day, 5)}T00:15:00Z`, arr: `${addDays(day, 5)}T08:30:00Z`, cls: "CC", coach: "C2", seat: "14", createdAt: new Date().toISOString() };
  await p.addInitScript((list) => localStorage.setItem("journeys", JSON.stringify(list)), [flight, train]);
  await p.goto(SITE);
  await settle(p);
  await p.locator("#omni-q").fill("when is my next trip?");
  await p.keyboard.press("Enter");
  await p.locator(".ask-msg.bot .ask-body >> text=Your next flight").waitFor();
  assert.equal(params(p).v, "ask");
  assert.equal(params(p).q, undefined, "the question isn't left in the address");
  assert.match(await p.locator(".ask-msg.bot").last().textContent(), /Your next flight is 6E 6254 IndiGo, Chandigarh to Hyderabad/);
  // A follow-up about the train, then a tap on a suggestion
  await p.locator("#ask-q").fill("what's my seat on the train?");
  await p.keyboard.press("Enter");
  await p.locator(".ask-msg.bot >> text=Train 20703").waitFor();
  assert.match(await p.locator(".ask-msg.bot").last().textContent(), /Train 20703 on .+: CC, C2, seat 14\./);
  // Kept on this phone across a reload, and cleared on request
  await p.reload();
  await settle(p);
  assert.equal(await p.locator(".ask-msg.you").count(), 2);
  await p.locator("#ask-clear").click();
  assert.equal(await p.locator(".ask-msg.you").count(), 0);
  // The action opens the right screen
  await p.locator("#ask-q").fill("my next flight");
  await p.keyboard.press("Enter");
  await p.locator(".ask-act").last().waitFor();
  await p.locator(".ask-act").last().click();
  await settle(p, 600);
  assert.deepEqual([params(p).m, params(p).no], ["flight", "6E6254"]);
  assert.deepEqual(p.errors, []);
});

await test("every look: pop-ups fit the screen, scroll inside, and leave the page behind still", async () => {
  for (const look of ["track", "ios", "android", "windows", "macos"]) {
    const p = await page({ height: 700 });
    await p.addInitScript((l) => localStorage.setItem("look", l), look);
    for (const [where, open] of [
      ["?v=profile", (q) => q.locator('#view-profile [data-open="sources"]').click()],
      ["?m=train&v=journeys", (q) => q.locator("#journeys-add").click()],
    ]) {
      await p.goto(`${SITE}${where}`);
      await settle(p);
      await open(p);
      // Measure once the sheet has finished sliding in (a fixed wait raced it on a busy machine)
      await p.waitForFunction(() => {
        const d = document.querySelector("dialog[open]");
        return d && d.getAnimations({ subtree: true }).every((a) => a.playState !== "running");
      });
      await p.waitForTimeout(100);
      const before = await p.evaluate(() => {
        const d = document.querySelector("dialog[open]");
        const r = d.getBoundingClientRect();
        return { top: r.top, bottom: r.bottom, tall: d.scrollHeight > d.clientHeight + 4, y: scrollY };
      });
      assert.ok(before.top >= 0 && before.bottom <= 700, `${look} ${where}: on screen ${JSON.stringify(before)}`);
      if (before.tall) {
        await p.mouse.move(195, 560);
        await p.mouse.wheel(0, 400);
        // Wheel scrolling settles on its own schedule: wait for it rather than for a fixed time
        await p.waitForFunction(() => document.querySelector("dialog[open]").scrollTop > 0, null, { timeout: 3000 }).catch(() => {});
        const after = await p.evaluate(() => ({ inner: document.querySelector("dialog[open]").scrollTop, y: scrollY, at: document.elementFromPoint(195, 560)?.className, id: document.querySelector("dialog[open]").id }));
        assert.ok(after.inner > 0, `${look} ${where}: the pop-up scrolls ${JSON.stringify(after)}`);
        assert.equal(after.y, before.y, `${look} ${where}: the page behind stays put`);
      }
      await p.keyboard.press("Escape");
      // Closing a sheet steps back past its history entry; a new page load started in the same
      // instant would be undone by that step, so wait for it as a person's next tap would
      await p.waitForFunction(() => !document.querySelector("dialog[open]"));
      await settle(p);
    }
    assert.deepEqual(p.errors, [], look);
  }
});

// A trip's whole life, not just the middle of it. 20703 on 11 Dec 2026 is real: the railway's last
// report was 3 km before Yesvantpur at 1:43 PM, and it never reported the arrival. Before, the
// island stayed pinned for days and the arrival slid to "due now" the next day (30h 20m trip).
await test("a run the railway stops reporting: ask, let go of the island, and the answer flows everywhere", async () => {
  const run = rec("run-20703-unreported-arrival.json");
  const trip = { id: "t20703", no: "20703", name: "Vande Bharat Express", startDate: "2026-12-11", from: { code: "KCG", name: "Kacheguda" }, to: { code: "YPR", name: "Yesvantpur Jn (Bengaluru)" }, dep: "2026-12-11T00:15:00Z", arr: "2026-12-11T08:30:00Z", schedMin: 495, result: { depSched: "2026-12-11T00:15:00Z", depActual: "2026-12-11T00:15:00Z", arrSched: "2026-12-11T08:30:00Z", arrActual: null, arrDelay: 0, complete: false } };
  // The island as the app saved it before this rule existed: no "until"
  const pin = { mode: "train", no: "20703", date: "2026-12-11", stop: "YPR", island: { mode: "train", top: "20703 · Yesvantpur Jn (Bengaluru)", main: [{ text: "Due now" }], chip: { cls: "late", text: "Due now" }, detail: [], progress: 0.99, live: true, updatedAt: "2026-12-11T09:00:00Z" } };
  const open = async (at) => {
    const p = await page();
    await p.clock.setFixedTime(new Date(at));
    await p.addInitScript(([t, pn]) => {
      if (sessionStorage.getItem("seeded")) return;
      sessionStorage.setItem("seeded", "1");
      localStorage.setItem("journeys", JSON.stringify([t]));
      localStorage.setItem("pinned", JSON.stringify(pn));
    }, [trip, pin]);
    await p.context().route(`${API}/api/train**`, (route) => route.fulfill({ status: 200, contentType: "application/json", headers: { "Access-Control-Allow-Origin": new URL(SITE).origin }, body: run }));
    return p;
  };
  const islandText = (p) => p.evaluate(() => { const el = document.querySelector(".island"); return el?.classList.contains("show") ? el.textContent.replace(/\s+/g, " ") + (el.classList.contains("ask") ? " [ask]" : "") : null; });

  // 45 minutes after it was due, nothing heard: the island asks instead of counting down
  let p = await open("2026-12-11T14:45:00+05:30");
  await p.goto(SITE);
  await settle(p, 2500);
  assert.match((await islandText(p)) || "", /Did you reach it\?Tell Track.*\[ask\]$/);
  await p.close();

  // The next day: the island has let go, Today asks, and the page holds still at 2:00 PM
  p = await open("2026-12-12T12:04:00+05:30");
  await p.goto(SITE);
  await settle(p, 2500);
  assert.equal(await islandText(p), null, "no island the day after");
  assert.equal(await p.evaluate(() => localStorage.getItem("pinned")), null, "and the pin is gone for good");
  assert.match(await p.locator(".ended-card").textContent(), /Did you reach Yesvantpur Jn \(Bengaluru\)\?/);
  await p.locator(".ended-go").click();
  await p.locator(".tell").waitFor();
  assert.equal((await p.locator(".hero-time").textContent()).replace(/\s+/g, ""), "Expected~2:00PM", "the expected time, stepped back once it went unreported");
  assert.match(await p.locator(".hero-when").textContent(), /Fri 11 Dec.*Not reported/);
  assert.match(await p.locator(".hero-card").textContent(), /8h 15m/, "not 30h 20m");
  assert.match(await p.locator(".now-card").textContent(), /3 km before Yesvantpur Jn \(Bengaluru\), at 1:43 PM yesterday/);

  // Tell it: got in five minutes after it was expected, platform 3
  await p.locator(".tell-choice.yes").click();
  await p.locator(".tell-nudge", { hasText: "+5" }).click();
  assert.equal(await p.locator(".tell-time-big").textContent(), "2:05 PM");
  await p.locator(".tell-pf", { hasText: "3" }).click();
  await p.locator(".tell-save").click();
  await p.locator(".hero-chips", { hasText: "You told Track" }).waitFor();
  assert.match(await p.locator(".hero-chips").textContent(), /Arrived 5m late/);
  assert.equal((await p.locator(".hero-time").textContent()).replace(/\s+/g, ""), "2:05PM");
  assert.equal(await p.locator(".tell").count(), 0, "asked once");
  // Today no longer asks; My trips and You count it, in the same words
  await p.goto(SITE);
  await settle(p, 1500);
  assert.equal(await p.locator(".ended-card").count(), 0);
  await p.goto(`${SITE}?m=train&v=journeys`);
  await settle(p, 800);
  await p.locator(".jn-tabs [role=radio]").nth(1).click();
  assert.match(await p.locator(".jcard").first().textContent(), /2:05 PM.*5m late.*8h 20m/);
  // Changed your mind: it goes back to waiting for the railway
  await p.goto(`${SITE}?m=train&no=20703&d=2026-12-11&s=YPR`);
  await p.locator(".now-undo").click();
  await p.locator(".tell").waitFor();
  assert.match(await p.locator(".hero-when").textContent(), /Not reported/);
  assert.deepEqual(p.errors, []);
  await p.close();
});

// The same trip at each stage, on Today's pass, the island and My trips: nothing says "On its way"
// before it leaves or after it gets in, and a late train shows the time it will really arrive.
await test("a trip's stages say the same thing on every screen", async () => {
  const base = JSON.parse(rec("run-20703-unreported-arrival.json"));
  const stage = (fn) => { const j = structuredClone(base); fn(j); return j; };
  const notStarted = stage((j) => {
    j.status = { phase: "not_started", delayMin: null, lastUpdated: null, checkedAt: "2026-12-10T23:20:00Z" };
    j.position = null;
    for (const x of j.stops) Object.assign(x, { passed: false, actual: { arr: null, dep: null }, expected: { arr: null, dep: null }, delay: { arr: null, dep: null } });
  });
  const late48 = stage((j) => {
    const i = j.stops.findIndex((x) => x.code === "KRNT");
    j.stops.forEach((x, k) => {
      if (k < i) x.passed = true;
      else if (k === i) Object.assign(x, { passed: true, actual: { arr: new Date(Date.parse(x.sched.arr) + 48 * 60000).toISOString(), dep: new Date(Date.parse(x.sched.dep) + 48 * 60000).toISOString() }, delay: { arr: 48, dep: 48 } });
      else Object.assign(x, { passed: false, actual: { arr: null, dep: null }, expected: { arr: null, dep: null }, delay: { arr: null, dep: null } });
    });
    j.status = { phase: "running", delayMin: 48, lastUpdated: "2026-12-11T04:35:00Z", checkedAt: "2026-12-11T04:36:00Z" };
    j.position = { kmDone: 239, kmTotal: 610, stationCode: "KRNT", stationName: "Kurnool City", state: "passed", kmPast: 2 };
  });
  const in12 = stage((j) => {
    const y = j.stops.find((x) => x.code === "YPR");
    Object.assign(y, { passed: true, actual: { arr: "2026-12-11T08:42:00Z", dep: null }, delay: { arr: 12, dep: null } });
    j.status = { phase: "arrived", delayMin: 12, lastUpdated: "2026-12-11T08:42:00Z", checkedAt: "2026-12-11T08:43:00Z" };
    j.position = { kmDone: 610, kmTotal: 610, stationCode: "YPR", stationName: y.name, state: "at" };
  });
  const trip = { id: "s20703", no: "20703", name: "Vande Bharat Express", startDate: "2026-12-11", from: { code: "KCG", name: "Kacheguda" }, to: { code: "YPR", name: "Yesvantpur Jn (Bengaluru)" }, dep: "2026-12-11T00:15:00Z", arr: "2026-12-11T08:30:00Z", schedMin: 495, cls: "CC", coach: "C3", seat: "41" };
  const at = async (when, run) => {
    const p = await page();
    await p.clock.setFixedTime(new Date(when));
    await p.addInitScript((t) => sessionStorage.getItem("seeded") || (sessionStorage.setItem("seeded", "1"), localStorage.setItem("journeys", JSON.stringify([t]))), trip);
    await p.context().route(`${API}/api/train**`, (route) => route.fulfill({ status: 200, contentType: "application/json", headers: { "Access-Control-Allow-Origin": new URL(SITE).origin }, body: JSON.stringify(run) }));
    await p.goto(SITE);
    await p.locator(".hj-live:not([hidden])").waitFor({ timeout: 8000 });
    const pass = (await p.locator("#home-journey .home-jn.hero").textContent()).replace(/\s+/g, " ");
    await p.goto(`${SITE}?m=train&v=journeys`);
    await settle(p, 600);
    const card = (await p.locator(".jcard").first().textContent()).replace(/\s+/g, " ");
    assert.deepEqual(p.errors, []);
    await p.close();
    return { pass, card };
  };
  // 45 min before it leaves: a countdown, not "On its way"
  let r = await at("2026-12-11T05:00:00+05:30", notStarted);
  assert.match(r.pass, /in 45 min/);
  assert.match(r.pass, /Not started yet/);
  assert.doesNotMatch(r.pass + r.card, /On its way/);
  // 48 min late: the time it will really get in, the plan struck beside it, the same "48m late"
  r = await at("2026-12-11T10:10:00+05:30", late48);
  assert.match(r.pass, /On its way/);
  assert.match(r.pass, /~2:45 PM.*2:00 PM/);
  assert.match(r.pass, /48m late/);
  // Got in 12 min late: arrived, how late, the real time; My trips agrees
  r = await at("2026-12-11T14:20:00+05:30", in12);
  assert.match(r.pass, /Arrived/);
  assert.match(r.pass, /2:12 PM.*12m late/);
  assert.doesNotMatch(r.pass + r.card, /On its way/);
  assert.match(r.card, /2:12 PM.*12m late.*8h 27m/);
});

// Boarding passes: a made-up passenger's pass, read from a picture the way an emailed or
// screenshotted pass would be, filed with the flight, and shown full screen, with its code
// redrawn to read back exactly.
await test("boarding passes: read from a picture, filed with the flight, shown full screen", async () => {
  const trip = { id: "fAI", kind: "flight", no: "AI2621", name: "Air India", startDate: "2026-12-14", from: { code: "BOM", name: "Mumbai" }, to: { code: "BLR", name: "Bengaluru" }, dep: "2026-12-14T08:20:00Z", arr: "2026-12-14T10:15:00Z", depTz: "Asia/Kolkata", arrTz: "Asia/Kolkata" };
  // IATA's format: name, booking ref, from, to, airline, flight, day of year (348 = 14 Dec), cabin, seat, sequence
  const text = "M1SHARMA/ANANYA MS    EQ7XK2P BOMBLRAI 2621 348Y014C0009 100";
  const p = await page();
  await p.clock.setFixedTime(new Date("2026-12-12T20:00:00+05:30"));
  await p.addInitScript((t) => sessionStorage.getItem("seeded") || (sessionStorage.setItem("seeded", "1"), localStorage.setItem("journeys", JSON.stringify([t]))), trip);
  await p.goto(SITE);
  await settle(p, 1500);
  // The app draws the code as a picture (as a screenshot of the pass would be)
  const png = await p.evaluate(async (t) => {
    const m = await import("./js/pass-scan.js");
    return (await m.drawBarcode(t, "qr_code")).split(",")[1];
  }, text);
  await p.locator(".home-pass-btn", { hasText: "Add boarding pass" }).click();
  await p.locator("#wallet-add input[type=file]").setInputFiles({ name: "boarding-pass.png", mimeType: "image/png", buffer: Buffer.from(png, "base64") });
  await p.locator(".wl-review").waitFor({ timeout: 20000 });
  const review = (await p.locator("#wallet-add .jn-sheet-body").textContent()).replace(/\s+/g, " ");
  assert.match(review, /Ananya Sharma/);
  assert.match(review, /Booking ?Q7XK2P ?Seq ?9 ?Cabin ?Economy/i);
  assert.match(review, /AI 2621 ?Mon,? 14 Dec.*Seat ?14C/i);
  assert.match(review, /Goes with your saved flight/);
  await p.locator("#wallet-add .wl-actions .cta:not(.secondary)").click();
  await p.locator(".home-pass-btn", { hasText: "Boarding pass" }).waitFor();
  await p.locator(".home-pass-btn", { hasText: "Boarding pass" }).click();
  const pass = (await p.locator("#wallet .wl-pass").textContent()).replace(/\s+/g, " ");
  assert.match(pass, /BOM.*BLR/);
  assert.match(pass, /Departs ?1:50 PM/i);
  assert.match(pass, /Ananya Sharma/);
  assert.match(pass, /Seat ?14C/i);
  // the redrawn code reads back to the pass's own text
  const back = await p.evaluate(async () => {
    const m = await import("./js/pass-scan.js");
    const src = document.querySelector("#wallet .wl-code img").src.split(",")[1];
    const bin = atob(src);
    const u = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    return (await m.readFile(new File([u], "x.png", { type: "image/png" })))[0]?.text;
  });
  assert.equal(back, text);
  // and it's on the trip, in My trips
  assert.equal(JSON.parse(await p.evaluate(() => localStorage.getItem("journeys")))[0].seat, "14C", "the seat filled in from the pass");
  assert.deepEqual(p.errors, []);
  await p.close();
});

await test("old boarding passes: each scan becomes a past trip, with the year asked for and no times made up", async () => {
  const p = await page();
  await p.clock.setFixedTime(new Date("2026-12-26T12:00:00+05:30"));
  let looked = 0;
  await p.context().route(`${API}/api/flight**`, (route) => (looked++, route.abort("failed")));
  await p.goto(`${SITE}?m=train&v=journeys`);
  await settle(p, 900);
  const png = (text, kind) => p.evaluate(async ([t, k]) => (await (await import("./js/pass-scan.js")).drawBarcode(t, k)).split(",")[1], [text, kind]);
  // No issue date on this one; the second was issued on day 200 of a year ending in 3
  const cards = [await png("M1SHARMA/ANANYA MS    EQ7XK2P BOMBLR9W 0411 120Y014C0009 100", "pdf417"), await png("M1SHARMA/ANANYA MS    EZX9Q2LBBLRDXBEK 0565 200Y029G0003 10F>60B0WW3200BEK ", "aztec")];
  const shot = async (n) => process.env.SHOTS && p.screenshot({ path: `${process.env.SHOTS}/old-${n}.png` });
  await p.locator(".jn-tabs").getByRole("radio", { name: /Past/ }).click();
  await shot("past");
  await p.getByRole("button", { name: /Add old boarding passes/ }).click();
  await settle(p, 500);
  await shot("start");
  const sheet = p.locator("#wallet-add");
  const pick = (i) => sheet.locator("input[type=file]").setInputFiles({ name: "card.png", mimeType: "image/png", buffer: Buffer.from(cards[i], "base64") });
  await pick(0);
  await sheet.getByText("Which year was 30 April?").waitFor({ timeout: 20000 });
  const add = sheet.getByRole("button", { name: "Add trip" });
  assert.ok(await add.isDisabled(), "not until the year is known");
  await settle(p, 1000);
  await shot("year");
  await sheet.getByRole("radio", { name: "2018, a Monday" }).or(sheet.getByRole("button", { name: "Earlier" })).first().click();
  if (await add.isDisabled()) await sheet.getByRole("radio", { name: "2018, a Monday" }).click();
  assert.match(await sheet.locator(".wl-ticket").innerText(), /Jet Airways\s+9W 411[\s\S]*Mon,? 30 Apr 2018[\s\S]*Mumbai[\s\S]*Bengaluru/);
  await shot("ready");
  await add.click();
  await sheet.getByText("is in your past trips").waitFor();
  await settle(p, 900);
  await shot("added");
  // Straight on to the next card, whose code says its year
  await pick(1);
  await sheet.getByText("The code says the year ends in 3.").waitFor({ timeout: 20000 });
  assert.equal(await sheet.locator(".wl-year-chip").count(), 2, "2023 or 2013");
  await sheet.getByRole("radio", { name: /^2023/ }).click();
  assert.match(await sheet.locator(".wl-ticket").innerText(), /19 Jul 2023/);
  await sheet.getByRole("button", { name: "Add trip" }).click();
  await sheet.getByText("from 2 old trips").waitFor();
  await sheet.getByRole("button", { name: "Done" }).click();
  await settle(p, 700);
  await shot("list");
  const list = await p.locator("#view-journeys, main").first().innerText();
  assert.match(list, /April 2018/i);
  assert.match(list, /July 2023/i);
  const saved = JSON.parse(await p.evaluate(() => localStorage.getItem("journeys")));
  assert.deepEqual(saved.map((j) => [j.no, j.startDate, j.noTimes, j.arr ?? null, j.seat, j.km > 700]), [["9W411", "2018-04-30", true, null, "14C", true], ["EK565", "2023-07-19", true, null, "29G", true]]);
  await p.locator(".jcard", { hasText: "9W 411" }).click();
  await settle(p, 1200);
  await shot("trip");
  const detail = await p.locator("dialog[open]").innerText();
  assert.match(detail, /30 April 2018/);
  assert.match(detail, /Added from your boarding pass/);
  assert.doesNotMatch(detail + list, /\d:\d\d|Invalid|NaN|undefined/, "no made-up times");
  await p.getByRole("button", { name: "Edit details" }).click();
  await settle(p, 500);
  assert.doesNotMatch(await p.locator("dialog[open]").innerText(), /\d:\d\d|Invalid|NaN/);
  assert.equal(looked, 0, "no look-up for a flight this old");
  assert.deepEqual(p.errors, []);
  await p.context().close();
});

await test("asking again really asks: a train and a plane that failed, and a damaged backup opens nothing blank", async () => {
  const p = await page();
  let asked = 0;
  const bad = (route) => (asked++, route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: "{oops" }));
  await p.context().route(`${API}/api/train?**`, bad);
  await p.context().route(`${API}/api/aircraft**`, bad);
  await p.goto(`${SITE}?m=train&no=12786`);
  await p.getByRole("button", { name: "Try again now" }).waitFor();
  asked = 0;
  await p.getByRole("button", { name: "Try again now" }).click();
  await p.waitForTimeout(400);
  assert.ok(asked > 0, "the button sends a new request");
  await p.goto(`${SITE}?m=flight&reg=VT-IIK`);
  await p.locator("#view-status").getByRole("button", { name: "Try again" }).waitFor();
  asked = 0;
  await p.locator("#view-status").getByRole("button", { name: "Try again" }).click();
  await p.waitForTimeout(400);
  assert.ok(asked > 0);
  // Import: wrong types inside good trips, and a person who isn't one
  const day = addDays(istToday(), -3);
  const trip = { kind: "flight", no: "SQ26", name: "Singapore Airlines", startDate: day, from: { code: "FRA", name: "Frankfurt" }, to: { code: "JFK", name: "New York" }, dep: `${day}T07:20:00Z`, arr: `${day}T16:00:00Z`, for: {}, pnr: 5, aircraft: 5, changes: 5, result: { stations: "x", steps: 5 } };
  await p.goto(`${SITE}?v=profile`);
  await settle(p, 600);
  await p.locator("#data-import-file").setInputFiles({ name: "t.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({ journeys: [trip], records: { [`flight|SQ26|${day}`]: { track: [null], plane: { model: 5 } } }, plans: 5, passes: {}, settings: { people: '{"mum":null}' } })) });
  await p.locator("#toast, .toast").filter({ hasText: "Imported 1 trip" }).first().waitFor();
  await p.goto(`${SITE}?m=flight&v=journeys&f=past`);
  await settle(p, 600);
  await p.getByRole("button", { name: /^Past/ }).or(p.getByRole("tab", { name: /^Past/ })).or(p.getByText(/^Past/)).first().click();
  await p.locator(".jcard").first().click();
  await p.locator("dialog[open]").getByText("Frankfurt").first().waitFor();
  assert.deepEqual(p.errors, []);
  await p.context().close();
});

await test("add a trip: a late PNR answer never takes over the sheet, and a double tap doesn't close it", async () => {
  const p = await page();
  let asked = 0;
  let answer;
  await p.context().route(`${API}/api/pnr**`, (route) => (asked++, (answer = () => route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ pnr: "1234567890", no: "12786", name: "Kacheguda Express", from: { code: "SBC", name: "KSR Bengaluru" }, to: { code: "KCG", name: "Kacheguda" }, boardDate: istToday(), passengers: [] }) }))));
  await p.goto(`${SITE}?m=train&v=journeys`);
  await settle(p, 900);
  await p.getByRole("button", { name: /^Add a trip/ }).first().dblclick();
  await settle(p, 500);
  const add = p.locator("#journey-add");
  assert.ok(await add.evaluate((d) => d.open), "the second tap of a double tap leaves it open");
  await add.locator("#jn-pnr-find").fill("1234567890");
  await p.keyboard.press("Enter");
  await p.keyboard.press("Enter");
  await p.waitForTimeout(300);
  assert.equal(asked, 1, "one look-up");
  await p.keyboard.press("Escape");
  await settle(p, 400);
  await p.getByRole("button", { name: /^Add a trip/ }).first().click();
  await settle(p, 400);
  await add.locator("#jn-pnr-find").fill("55");
  await answer();
  await p.waitForTimeout(1500);
  assert.equal(await add.locator("#jn-pnr-find").inputValue(), "55", "what you're typing stays");
  assert.deepEqual(p.errors, []);
  await p.context().close();
});

await test("past flights: how they went is filled in after the day, from free sources, with the airline's logo", async () => {
  const p = await page();
  const day = istToday();
  const [d1, d6] = [addDays(day, -1), addDays(day, -6)];
  const trip = (id, no, name, d, more = {}) => ({ id, kind: "flight", no, name, startDate: d, from: { code: "BLR", name: "Bengaluru" }, to: { code: "DEL", name: "Delhi" }, dep: `${d}T04:00:00.000Z`, arr: `${d}T06:45:00.000Z`, depTz: "Asia/Kolkata", arrTz: "Asia/Kolkata", schedMin: 165, km: 1700, ...more });
  await p.addInitScript((list) => localStorage.getItem("journeys") || localStorage.setItem("journeys", JSON.stringify(list)), [
    trip("pa", "6E903", "IndiGo", d1), trip("pb", "LH754", "Lufthansa", d6), trip("pc", "ZZ12", "Unknown Air", addDays(day, -40)), trip("pn", "SQ503", "Singapore Airlines", addDays(day, 1), { seat: "14C" }),
  ]);
  const asked = [];
  const run = (d, a, b) => ({ sched: `${d}T${a}:00.000Z`, actual: `${d}T${b}:00.000Z` });
  const flight = (no, d, more) => ({
    number: no, date: d, status: { phase: "landed", raw: "Landed", source: "flightaware-web", updatedAt: `${d}T07:00:00Z`, delayDep: 10, delayArr: 20 }, airline: { name: "IndiGo" },
    departure: { code: "BLR", name: "Bengaluru", city: "Bengaluru", tz: "Asia/Kolkata", lat: 13.2, lon: 77.7, sched: `${d}T04:00:00.000Z`, actual: `${d}T04:10:00.000Z`, gate: "22", terminal: "1" },
    arrival: { code: "DEL", name: "Delhi", city: "Delhi", tz: "Asia/Kolkata", lat: 28.56, lon: 77.1, sched: `${d}T06:45:00.000Z`, actual: `${d}T07:05:00.000Z`, gate: "41", terminal: "3", belt: "7" },
    times: { out: run(d, "04:00", "04:10"), off: run(d, "04:12", "04:24"), on: run(d, "06:35", "06:55"), in: run(d, "06:45", "07:05") },
    aircraft: { model: "Airbus A321neo", code: "A21N", reg: "VT-IUA" }, distanceKm: 1700, history: [], seats: { business: 12, economy: 208 }, codeshares: ["QF 8001"], ...more,
  });
  await p.context().route(`${API}/api/flight**`, (route) => {
    const q = new URL(route.request().url()).searchParams;
    asked.push([q.get("no"), q.get("date"), q.get("free")]);
    const ok = (f) => route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(f) });
    if (q.get("no") === "6E903" && q.get("date") === d1) return ok(flight("6E 903", d1));
    if (q.get("no") === "LH754" && q.get("date") === day)
      return ok(flight("LH 754", day, { status: { phase: "scheduled", raw: "Scheduled", source: "flightaware-web" }, times: {}, history: [{ date: d6, out: run(d6, "04:00", "04:31"), in: run(d6, "06:45", "07:09"), depDelay: 31, arrDelay: 24, type: "A20N", off: run(d6, "04:10", "04:44"), on: run(d6, "06:35", "07:01"), dep: { gate: "B24", terminal: "1" }, arr: { gate: "12", terminal: "3" }, plan: { eteMin: 141, speedKmh: 850, altitudeFt: 36000 }, reg: "D-AINA" }] }));
    return route.fulfill({ status: 404, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: '{"error":"not_found"}' });
  });
  const shot = async (n, el) => process.env.SHOTS && (el || p).screenshot({ path: `${process.env.SHOTS}/past-${n}.png` });
  await p.goto(SITE);
  await settle(p, 1200);
  assert.equal(await p.locator(".hj-top .al-mark img").first().evaluate((i) => i.complete && i.naturalWidth), 132, "the airline's logo on Today's pass");
  await shot("home");
  const saved = (id) => p.evaluate((k) => JSON.parse(localStorage.getItem("journeys")).find((j) => j.id === k), id);
  for (let i = 0; i < 40 && !(await saved("pb")).result; i++) await p.waitForTimeout(300);
  assert.deepEqual([(await saved("pa")).result.arrDelay, (await saved("pb")).result.arrDelay, (await saved("pc")).result ?? null], [20, 24, null]);
  assert.ok(asked.filter((a) => a[1] < day || a[0] === "LH754").every((a) => a[2] === "1"), "free sources only");
  assert.ok(!asked.some((a) => a[0] === "ZZ12"), "too old to look up");
  const before = asked.length;
  await p.goto(`${SITE}?m=train&v=journeys`);
  await settle(p, 900);
  await p.locator(".jn-tabs").getByRole("radio", { name: /Past/ }).click();
  await settle(p, 500);
  await shot("list");
  const text = {};
  for (const no of ["6E 903", "LH 754", "ZZ 12"]) {
    await p.locator(".jcard", { hasText: no }).click();
    await settle(p, 1200);
    text[no] = await p.locator("dialog[open]").innerText();
    await shot(no.replace(" ", ""));
    if (process.env.SHOTS) {
      await p.locator("dialog[open]").evaluate((d) => [d, ...d.querySelectorAll("*")].forEach((e) => e.scrollHeight > e.clientHeight + 40 && (e.scrollTop = 620)));
      await settle(p, 400);
      await shot(`${no.replace(" ", "")}b`);
    }
    await p.keyboard.press("Escape");
    await settle(p, 500);
  }
  assert.match(text["6E 903"], /A321neo[\s\S]*VT-IUA/);
  assert.match(text["6E 903"], /220[\s\S]*12 business, 208 economy/);
  assert.match(text["6E 903"], /Belt 7/);
  assert.match(text["6E 903"], /QF 8001/);
  assert.match(text["LH 754"], /D-AINA/);
  assert.match(text["LH 754"], /Not recorded for this flight: the path it flew\./);
  assert.match(text["LH 754"], /B24 → 12[\s\S]*T1 → T3/, "gates and terminals, as on a live flight");
  assert.match(text["LH 754"], /2h 17m[\s\S]*in the air, planned 2h 21m/);
  assert.match(text["LH 754"], /Minute by minute/);
  assert.match(text["ZZ 12"], /Not recorded for this flight/);
  assert.doesNotMatch(Object.values(text).join(" "), /Invalid|NaN|undefined|null/);
  assert.ok(asked.slice(before).every((a) => a[0] === "SQ503" || a[0] === "6E903"), `not asked again: ${JSON.stringify(asked.slice(before))}`);
  assert.deepEqual(p.errors, []);
  await p.context().close();
});

await test("journeys: a late flight says what it does to the train after it, on Today and in the journey", async () => {
  const p = await page();
  await p.addInitScript(() => {
    const at = (min) => new Date(Date.now() + min * 60000).toISOString();
    const NRT = { name: "Tokyo Narita", code: "NRT", lat: 35.7653, lon: 140.3856 };
    const TYO = { name: "Tokyo Station", lat: 35.6812, lon: 139.7671 };
    const day = at(-300).slice(0, 10);
    localStorage.setItem("journeys", JSON.stringify([{ id: "kn1", kind: "flight", no: "AI306", name: "Air India", startDate: day, from: { code: "DEL", name: "Delhi" }, to: { code: "NRT", name: "Tokyo Narita" }, dep: at(-300), arr: at(60), depTz: "Asia/Kolkata", arrTz: "Asia/Tokyo", lastSeen: { dep: at(-300), arr: at(150) } }]));
    localStorage.setItem("plans", JSON.stringify([{ id: "knplan", name: "Japan", createdAt: at(0), updatedAt: at(0), legs: [
      { id: "l1", mode: "flight", tripId: "kn1", no: "AI306", from: { name: "Delhi", code: "DEL" }, to: NRT, dep: at(-300), arr: at(60) },
      { id: "l2", mode: "metro", line: "Narita Express", from: NRT, to: TYO, dep: at(120), arr: at(180), tz: "Asia/Tokyo" },
      { id: "l3", mode: "train", line: "Nozomi 45", from: TYO, to: { name: "Kyoto", lat: 34.9858, lon: 135.7588 }, dep: at(240), arr: at(375), tz: "Asia/Tokyo" },
    ] }]));
  });
  await p.goto(SITE);
  await settle(p, 900);
  const card = p.locator("#home-knock .pl-knock");
  const says = /AI 306 now lands .*1h 30m late[\s\S]*Narita Express leaves .*30m before you get in \(planned 1h\)[\s\S]*Nozomi 45 leaves .*1h 30m after you get in \(planned 3h\)/;
  assert.match(await card.innerText(), says);
  assert.match(await card.innerText(), /From an earlier check/, 'how old the news is');
  assert.doesNotMatch(await card.innerText(), /miss|enough|tight/i, "times only, never a verdict");
  if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/knock-home.png`, fullPage: true });
  await card.click();
  await settle(p, 1200);
  assert.match(await p.locator("#view-plans .pl-knock").innerText(), says);
  assert.match(await p.locator(".pl-leg").first().innerText(), /Now due .*1h 30m late/);
  assert.match(await p.locator(".pl-between.overlap").innerText(), /now leaves 30m before this one gets in, planned 1h/);
  if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/knock-plan.png`, fullPage: true });
  // A train outside India is typed in, not looked up
  await p.getByRole("button", { name: "Add a leg" }).click();
  await settle(p, 400);
  if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/knock-add.png` });
  await p.getByRole("button", { name: "Add a train outside India" }).click();
  assert.equal(await p.locator("dialog[open] .pl-seg [aria-checked=true]").innerText(), "Train");
  if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/knock-local.png` });
  assert.deepEqual(p.errors, []);
  await p.context().close();
});

await test("Indian Railways leads only when it's yours", async () => {
  for (const [zone, hint, tab] of [["Asia/Kolkata", "Train, flight or PNR", "?m=train"], ["Asia/Tokyo", "Flight number", "?m=flight"]]) {
    const p = await page({ timezoneId: zone });
    await p.goto(SITE);
    await settle(p, 500);
    assert.equal(await p.locator("#omni-q").getAttribute("placeholder"), hint);
    assert.equal(await p.locator("#omni-hint .hint-pill", { hasText: "PNR" }).isVisible(), zone === "Asia/Kolkata");
    assert.equal(await p.locator('.tab[data-tab="search"]').getAttribute("href"), tab);
    if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/rail-${zone.slice(5)}.png` });
    await p.context().close();
  }
});

await test("journeys: trips that connect become one journey, a missing link is added, and it's shared without any PNR", async () => {
  const p = await page();
  const day = addDays(istToday(), 5);
  const trips = [
    { id: "jt1", no: "20703", name: "Vande Bharat Express", startDate: day, from: { code: "KCG", name: "Kacheguda" }, to: { code: "YPR", name: "Yesvantpur Jn" }, dep: `${day}T00:15:00Z`, arr: `${day}T08:30:00Z`, pnr: "1234567890" },
    { id: "jt2", kind: "flight", no: "6E2131", name: "IndiGo", startDate: day, from: { code: "BLR", name: "Bengaluru" }, to: { code: "DEL", name: "Delhi" }, dep: `${day}T11:00:00Z`, arr: `${day}T13:50:00Z`, depTz: "Asia/Kolkata", arrTz: "Asia/Kolkata", bookingCode: "Q7XK2P" },
  ];
  await p.addInitScript((list) => localStorage.getItem("journeys") || localStorage.setItem("journeys", JSON.stringify(list)), trips);
  await p.goto(`${SITE}?v=plans`);
  await settle(p, 800);
  assert.match(await p.locator(".pl-offer").innerText(), /Train 20703, then Flight 6E2131/);
  await p.getByRole("button", { name: "Make them one journey" }).click();
  await settle(p, 1200);
  assert.match(await p.locator(".pl-title").innerText(), /Kacheguda to Delhi/);
  // Yesvantpur and the airport aren't one place: the journey asks how you get between them
  assert.match(await p.locator(".pl-between.gap").innerText(), /From Yesvantpur Jn to Bengaluru.*how will you get there\?/);
  await p.locator(".pl-between.gap").getByRole("button", { name: "Add it" }).click();
  await settle(p, 500);
  const [dep, arr] = await p.evaluate(({ a, b }) => [a, b].map((iso) => new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(iso))), { a: `${day}T08:45:00Z`, b: `${day}T09:45:00Z` });
  await p.locator("dialog[open] input[type=time]").first().fill(dep);
  await p.locator("dialog[open] input[type=time]").nth(1).fill(arr);
  await p.getByRole("button", { name: "Add to journey" }).dblclick(); // twice is still one leg
  await settle(p, 800);
  const legs = await p.locator(".pl-legs").innerText();
  assert.match(legs, /15m at Yesvantpur Jn between legs, as planned/);
  assert.match(legs, /1h 15m at Bengaluru between legs, as planned/);
  assert.doesNotMatch(legs, /tight|too short|allow/i, "no verdict from a guessed minimum");
  assert.equal(await p.locator(".pl-leg").count(), 3);
  // Share: the link carries the journey, never the PNR or booking code
  await p.evaluate(() => {
    navigator.share = undefined;
    window.__copied = null;
    navigator.clipboard.writeText = async (t) => void (window.__copied = t);
  });
  await p.getByRole("button", { name: "Share journey" }).click();
  await settle(p, 1200);
  const copied = await p.evaluate(() => window.__copied);
  const url = copied.split(" ").pop();
  const inside = await p.evaluate(async (hash) => JSON.stringify(await (await import("./js/links.js")).unpackShare(hash)), url.split("#")[1]);
  assert.ok(!/1234567890|Q7XK2P|pnr|bookingCode/.test(inside), inside);
  // Someone opens it: they see it, and can save it as their own
  const q = await page();
  await q.goto(`${SITE}?v=journey#${url.split("#")[1]}`);
  await settle(q, 1500);
  assert.match(await q.locator(".pl-shared").innerText(), /shared this journey with you/);
  assert.equal(await q.locator(".pl-leg").count(), 3);
  await q.getByRole("button", { name: "Save to my journeys" }).click();
  await settle(q, 800);
  assert.match(new URL(q.url()).search, /v=plans&id=/);
  assert.equal(await q.evaluate(() => JSON.parse(localStorage.getItem("plans")).length), 1);
  // Back on the first phone, Back goes to the list, which shows the journey
  await p.goBack();
  await settle(p, 800);
  assert.match(await p.locator(".pl-card").first().innerText(), /Kacheguda to Delhi/);
});


// The design guide (docs/DESIGN.md) as checks, on every screen and sheet: tappable capsules are the
// pill component; a status is a tag, not a capsule; main buttons show what they do; heights are
// the tokens; targets are 44px; nested corners run parallel; no text under 12px.
async function designAudit(p, where) {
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
    const painted = (e) => { const c = getComputedStyle(e); return c.backgroundColor !== "rgba(0, 0, 0, 0)" || c.borderTopWidth !== "0px" || c.boxShadow !== "none"; };
    // The radius as drawn: 999px on a 44px box is a 22px curve (a capsule in a capsule is
    // concentric by construction)
    const rad = (e) => { const r = e.getBoundingClientRect(); return Math.min(parseFloat(getComputedStyle(e).borderTopLeftRadius) || 0, r.height / 2, r.width / 2); };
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
      const capsule = rad(e) >= r.height / 2 - 1 && r.width > r.height + 4 && r.height >= 16 && r.height <= 56;
      const pill = getComputedStyle(e).getPropertyValue("--pill-h").trim();
      // The close cross hidden on touch (a 1px box for screen readers) is deliberate
      if (r.width <= 2 && r.height <= 2) continue;
      if (tappable(e) && !inSentence(e)) {
        // A tappable capsule is the pill component
        // (a main button, a segment or a tab is its own component, whatever its look's shape)
        if (capsule && painted(e) && !pill && !e.matches(".island, .island *, .cta, .tell-save, .segmented > *, .ms-tab, .tab")) add("capsule not on the pill component", e, `${Math.round(r.height)}px`);
        // Heights from the tokens (or a row or card, 44 and up)
        const hgt = Math.round(r.height);
        if (painted(e) && hgt < 44 && ![24, 36].includes(hgt) && !e.matches(".df-day, .df-wk")) add("height off the tokens", e, `${hgt}px`);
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
    return out;
  }, where);
}

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1";
for (const [who, opts] of [["", {}], [", iPhone", { userAgent: IPHONE }], [", iPhone dark", { userAgent: IPHONE, dark: true }]]) await test(`design rules hold on every screen and sheet${who}`, async () => {
  const found = [];
  const day = istToday();
  const soon = new Date(Date.now() + 5 * 3600e3).toISOString();
  const trips = [
    { id: "jdfl", kind: "flight", no: "6E6254", name: "IndiGo", startDate: day, from: { code: "BLR", name: "Bengaluru" }, to: { code: "DEL", name: "Delhi" }, dep: soon, arr: new Date(Date.parse(soon) + 165 * 60000).toISOString(), depTz: "Asia/Kolkata", arrTz: "Asia/Kolkata", for: "Asha", seat: "14C" },
    { id: "jdtr", no: "12786", name: "Ashokapuram - Kacheguda SF Express", startDate: addDays(day, 3), from: { code: "SBC", name: "KSR Bengaluru" }, to: { code: "KCG", name: "Kacheguda" }, dep: `${addDays(day, 3)}T12:15:00.000Z`, arr: `${addDays(day, 4)}T00:10:00.000Z`, schedMin: 715, cls: "3A", coach: "B3", seat: "59", pnr: "1234567890" },
    { id: "jdpf", kind: "flight", no: "AI2621", name: "Air India", startDate: "2026-12-14", from: { code: "BOM", name: "Mumbai" }, to: { code: "BLR", name: "Bengaluru" }, dep: "2026-12-14T08:20:00Z", arr: "2026-12-14T10:15:00Z", depTz: "Asia/Kolkata", arrTz: "Asia/Kolkata", km: 834, aircraft: "Airbus A320neo",
      result: { depSched: "2026-12-14T08:20:00Z", depActual: "2026-12-14T08:57:00Z", arrSched: "2026-12-14T10:15:00Z", arrActual: "2026-12-14T10:52:00Z", depDelay: 37, arrDelay: 37, travelMin: 115, schedMin: 115, km: 834, complete: true, steps: [{ k: "out", s: "2026-12-14T08:20:00Z", a: "2026-12-14T08:57:00Z" }, { k: "in", s: "2026-12-14T10:15:00Z", a: "2026-12-14T10:52:00Z" }] } },
    { id: "jdpt", no: "12785", name: "Kacheguda - Ashokapuram SF Express", startDate: "2026-12-05", from: { code: "KCG", name: "Kacheguda" }, to: { code: "SBC", name: "KSR Bengaluru" }, dep: "2026-12-05T13:35:00Z", arr: "2026-12-06T00:40:00Z", schedMin: 665,
      result: { depSched: "2026-12-05T13:35:00Z", depActual: "2026-12-05T13:40:00Z", arrSched: "2026-12-06T00:40:00Z", arrActual: "2026-12-06T01:10:00Z", depDelay: 5, arrDelay: 30, travelMin: 690, schedMin: 665, km: 612, complete: true, stations: [{ c: "KCG", n: "Kacheguda", km: 0, ad: "2026-12-05T13:40:00Z", d: 5 }, { c: "DMM", n: "Dharmavaram", km: 400, sa: "2026-12-05T20:00:00Z", aa: "2026-12-05T20:30:00Z", sd: "2026-12-05T20:02:00Z", ad: "2026-12-05T20:32:00Z", d: 30 }, { c: "SBC", n: "KSR Bengaluru", km: 612, sa: "2026-12-06T00:40:00Z", aa: "2026-12-06T01:10:00Z", d: 30 }] } },
  ];
  const plan = { id: "pdesign1", name: "Bengaluru to Delhi", createdAt: "2026-12-01T00:00:00Z", updatedAt: "2026-12-01T00:00:00Z", legs: [{ id: "l1", mode: "car", from: { name: "Home", lat: 12.97, lon: 77.59 }, to: { name: "Bengaluru airport", code: "BLR", lat: 13.2, lon: 77.7 }, dep: soon, arr: soon, tz: "Asia/Kolkata" }, { id: "l2", mode: "flight", no: "6E6254", tripId: "jdfl", from: { name: "Bengaluru", code: "BLR", lat: 13.2, lon: 77.7 }, to: { name: "Delhi", code: "DEL", lat: 28.56, lon: 77.1 }, dep: soon, arr: new Date(Date.parse(soon) + 165 * 60000).toISOString(), tz: "Asia/Kolkata" }] };
  const p = await page({ env: { flightStatus: true }, ...opts });
  await p.addInitScript(([list, plans]) => {
    if (sessionStorage.getItem("design-empty")) return;
    if (!localStorage.getItem("journeys")) localStorage.setItem("journeys", JSON.stringify(list));
    if (!localStorage.getItem("plans")) localStorage.setItem("plans", JSON.stringify(plans));
  }, [trips, [plan]]);
  await p.context().route(`${API}/api/train**`, (route) => route.fulfill({ status: 200, contentType: "application/json", headers: { "Access-Control-Allow-Origin": new URL(SITE).origin }, body: rec("run-12785-running.json") }));
  // SHOTS=dir saves every screen the audit measures, to look at by eye (rules can't catch everything)
  const look = async (where) => {
    found.push(...(await designAudit(p, where)));
    if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/${String(++shot).padStart(2, "0")}-${where.replace(/[^a-z0-9]+/gi, "-")}.png`, fullPage: true });
  };
  let shot = 0;
  const go = async (url, where, ms = 1200) => (await p.goto(`${SITE}${url}`), await settle(p, ms), await look(where));
  const sheet = async (where) => (await settle(p, 900), await look(where), await p.keyboard.press("Escape"), await settle(p, 500));

  await go("", "today", 2000);
  await go("?m=train&v=journeys", "trips");
  await p.locator(".jcard", { hasText: "12786" }).first().click();
  await sheet("trip sheet, train ahead");
  await p.locator(".jn-tabs button", { hasText: "Past" }).click();
  await settle(p, 500);
  await look("trips past");
  await p.locator(".jcard", { hasText: "AI" }).first().click();
  await sheet("trip sheet, flight past");
  await p.locator(".jcard", { hasText: "12785" }).first().click();
  await sheet("trip sheet, train past");
  await p.locator("#journeys-add").click();
  await settle(p, 700);
  await look("add a trip");
  await p.keyboard.press("Escape");
  await settle(p, 500);
  // An upcoming flight's sheet, and adding its boarding pass
  await p.locator(".jn-tabs button", { hasText: "Upcoming" }).click();
  await settle(p, 400);
  await p.locator(".jcard", { hasText: "6E" }).first().click();
  await settle(p, 900);
  await look("trip sheet, flight ahead");
  await p.locator("#journey-detail .cta", { hasText: "Add boarding pass" }).click();
  await sheet("add a boarding pass");
  await go("?m=train", "search, number");
  await go("?m=train&by=route", "search, route");
  await go(`?m=train&from=NDLS&to=HWH&d=${addDays(day, 5)}`, "train results", 1500);
  await go(`?m=flight&from=DEL&to=BLR&d=${addDays(day, 2)}`, "flight results", 1500);
  await go(`?m=flight&no=6E2131&d=${addDays(day, 2)}`, "flight status", 2000);
  await p.locator("#status-share").click();
  await sheet("share sheet");
  await go(`?m=train&no=12785&d=2026-11-05&s=SBC`, "train status", 2000);
  await go("?v=plans", "journeys");
  await go(`?v=plans&id=${plan.id}`, "a journey", 1800);
  await p.locator(".cta", { hasText: "Add a leg" }).click();
  await sheet("add a leg");
  await go("?v=ask", "ask", 900);
  await p.goto(`${SITE}?m=flight`);
  await settle(p, 400);
  await p.locator("#q").fill("vt-iik");
  await p.locator("#search-form").evaluate((f) => f.requestSubmit());
  await p.waitForURL(/reg=VT-IIK/);
  await p.locator(".plane-page").waitFor();
  await settle(p, 600);
  await look("plane page");
  await go("?v=profile", "you");
  await p.locator('#view-profile [data-open="sources"]').click();
  await sheet("sources");
  await go("privacy.html", "privacy", 600);
  await go("no-such-page", "404", 600);

  // Empty states: nothing saved yet (the first screens a new person sees)
  await p.goto(SITE);
  await p.evaluate(() => (localStorage.clear(), sessionStorage.setItem("design-empty", "1")));
  for (const [url, where] of [["", "today, empty"], ["?m=train&v=journeys", "trips, empty"], ["?v=plans", "journeys, empty"], ["?v=profile", "you, empty"]]) await go(url, where, 900);
  // The narrowest phone
  await p.setViewportSize({ width: 320, height: 760 });
  for (const [url, where] of [["?v=plans", "journeys, empty, 320"], ["?m=train&by=route", "search, 320"]]) await go(url, where, 900);
  await p.evaluate(() => sessionStorage.removeItem("design-empty"));
  for (const [url, where] of [["", "today, 320"], ["?m=train&v=journeys", "trips, 320"], [`?v=plans&id=${plan.id}`, "a journey, 320"], ["?v=profile", "you, 320"]]) await go(url, where, 1200);
  // A tablet and a desktop: from 720px the layout widens and the footer's bubbles float
  for (const [w, h] of [[820, 1180], [1280, 800]]) {
    await p.setViewportSize({ width: w, height: h });
    for (const [url, where] of [["", "today"], ["?m=train&v=journeys", "trips"], ["?m=train&by=route", "search"], [`?m=flight&no=6E2131&d=${addDays(day, 2)}`, "flight status"], [`?v=plans&id=${plan.id}`, "a journey"], ["?v=profile", "you"]]) await go(url, `${where}, ${w}`, 1500);
    await p.goto(SITE);
    await settle(p, 1200);
    const chai = p.locator(".bubble-float.chai .bubble-btn");
    if (await chai.count()) {
      await chai.click();
      await settle(p, 800);
      await look(`floating bubble, ${w}`);
      await p.keyboard.press("Escape");
    }
  }

  if (found.length) console.log(`  ${found.length} design rule breaks:\n  ${found.join("\n  ")}`);
  assert.deepEqual(found, []);
  assert.deepEqual(p.errors, []);
});

// The states no other test opens, so every component is drawn somewhere and held to the rules
// (the check runs on each settle). The run's coverage list (COVER=file) says what's still missing.
await test("every component: the states no other test opens are drawn and held to the rules", async () => {
  const origin = { "Access-Control-Allow-Origin": new URL(SITE).origin };
  const day = istToday();
  const soon = new Date(Date.now() + 5 * 3600e3).toISOString();
  const trips = [{ id: "ecfl", kind: "flight", no: "6E6254", name: "IndiGo", startDate: day, from: { code: "BLR", name: "Bengaluru" }, to: { code: "DEL", name: "Delhi" }, dep: soon, arr: new Date(Date.parse(soon) + 165 * 60000).toISOString(), depTz: "Asia/Kolkata", arrTz: "Asia/Kolkata", seat: "14C" }];
  // A tiny photo: a 1px PNG
  const photo = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
  let p = await page({ env: { flightStatus: true } });
  await p.addInitScript(([list, ph]) => {
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    localStorage.setItem("journeys", JSON.stringify(list));
    localStorage.setItem("myPhoto", JSON.stringify(ph));
  }, [trips, photo]);

  // Today's footer: the chai and install bubbles, opened
  await p.goto(SITE);
  await settle(p, 1500);
  for (const name of ["chai", "install"]) {
    const btn = p.locator(`.bubble.${name} .bubble-btn`).first();
    if (await btn.count()) {
      await btn.scrollIntoViewIfNeeded();
      await btn.click();
      await settle(p, 700);
      await p.keyboard.press("Escape");
      await settle(p, 300);
    }
  }
  // You, with a photo of your own (Remove, and the photo in the tab bar)
  await p.goto(`${SITE}?v=profile`);
  await settle(p, 900);
  // A flight's freshness note, opened ("Why?")
  await p.goto(`${SITE}?m=flight&no=6E2131&d=${addDays(day, 2)}`);
  await settle(p, 2000);
  if (await p.locator(".fresh-why").count()) {
    await p.locator(".fresh-why").first().click();
    await settle(p, 600);
  }
  // The time sheet, with a city being typed
  if (await p.locator(".tz-chip").count()) {
    await p.locator(".tz-chip").first().click();
    await settle(p, 800);
    await p.locator(".tz-add-in").fill("Lon");
    await settle(p, 700);
    await p.keyboard.press("Escape");
    await settle(p, 400);
  }
  // A live status that can't be reached: the error, counting down to its retry
  await p.context().route(`${API}/api/train**`, (route) => route.abort("failed"));
  await p.goto(`${SITE}?m=train&no=12785&d=${day}`);
  await settle(p, 2500);
  await p.context().unroute(`${API}/api/train**`);
  // A journey's leg, with a place being typed and suggested
  await p.context().route(`${API}/api/place**`, (route) =>
    route.fulfill({ status: 200, contentType: "application/json", headers: origin, body: JSON.stringify({ places: [{ name: "Yesvantpur Jn", label: "Yesvantpur Jn, Bengaluru, Karnataka", lat: 13.02, lon: 77.55 }, { name: "Yelahanka", label: "Yelahanka, Bengaluru, Karnataka", lat: 13.1, lon: 77.59 }] }) })
  );
  await p.goto(`${SITE}?v=plans`);
  await settle(p, 900);
  await p.locator(".cta", { hasText: "New journey" }).click();
  await settle(p, 1200);
  const leg = p.locator(".cta", { hasText: /Add the first leg|Add a leg/ });
  if (await leg.count()) {
    // (tapped directly: the island floats over the bottom of the page here)
    await leg.first().evaluate((b) => b.click());
    await settle(p, 900);
    const cab = p.locator(".pl-modebtn", { hasText: "Cab or car" });
    if (await cab.count()) {
      await cab.evaluate((b) => b.click());
      await settle(p, 900);
      await p.locator(".pl-field input").first().fill("Yesv");
      await settle(p, 1500);
    }
  }
  await p.close();

  // The install guide on an iPhone: Safari's steps, drawn
  p = await page({ userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1" });
  await p.goto(SITE);
  await settle(p, 1200);
  const install = p.locator(".bubble.install .bubble-btn").first();
  if (await install.count()) {
    await install.scrollIntoViewIfNeeded();
    await install.click();
    await settle(p, 900);
  }
  await p.close();

  // "Did you reach it?" with the train still on board: the stations it may have passed
  const run = rec("run-20703-unreported-arrival.json");
  const trip = { id: "t20703", no: "20703", name: "Vande Bharat Express", startDate: "2026-12-11", from: { code: "KCG", name: "Kacheguda" }, to: { code: "YPR", name: "Yesvantpur Jn (Bengaluru)" }, dep: "2026-12-11T00:15:00Z", arr: "2026-12-11T08:30:00Z", schedMin: 495, result: { depSched: "2026-12-11T00:15:00Z", depActual: "2026-12-11T00:15:00Z", arrSched: "2026-12-11T08:30:00Z", arrActual: null, arrDelay: 0, complete: false } };
  p = await page();
  await p.clock.setFixedTime(new Date("2026-12-11T14:45:00+05:30"));
  await p.addInitScript((t) => {
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    localStorage.setItem("journeys", JSON.stringify([t]));
  }, trip);
  await p.context().route(`${API}/api/train**`, (route) => route.fulfill({ status: 200, contentType: "application/json", headers: origin, body: run }));
  await p.goto(`${SITE}?m=train&no=20703&d=2026-12-11&s=YPR`);
  await settle(p, 2500);
  const still = p.locator(".tell-choice:not(.yes)");
  if (await still.count()) {
    await still.first().click();
    await settle(p, 900);
  }
  await p.close();
  assert.ok(true);
});

// A flight in each phase, with everything a source can send: the plane flying in (and its flight
// before), the four gate times, recent days with a cancellation and a type change, a live position
// and a flown track, a baggage belt. Every folded section is opened, so all of it is drawn.
await test("every component: a flight before, during and after, with every section open", async () => {
  const origin = { "Access-Control-Allow-Origin": new URL(SITE).origin };
  const now = Date.now();
  const iso = (min) => new Date(now + min * 60000).toISOString();
  const day = istToday();
  const airport = (code, city, lat, lon, icao) => ({ code, icao, name: city, city, tz: "Asia/Kolkata", lat, lon, sched: null, revised: null, predicted: null, runway: null, terminal: "1", gate: null, checkIn: null, belt: null, actual: null });
  const base = (no, depMin, arrMin) => ({
    kind: "flight",
    number: no,
    date: day,
    airline: { name: "IndiGo", iata: "6E" },
    callsign: `IGO${no.replace(/\D/g, "")}`,
    status: { phase: "pre", raw: "Expected", source: "aerodatabox", reported: true, lastUpdated: iso(-2), checkedAt: iso(-2), windowMin: 30 },
    departure: { ...airport("DEL", "Delhi", 28.56, 77.1, "VIDP"), sched: iso(depMin), gate: "42B" },
    arrival: { ...airport("BLR", "Bengaluru", 13.2, 77.7, "VOBL"), sched: iso(arrMin), liveEta: null },
    distanceKm: 1709,
    aircraft: { model: "Airbus A321 NEO", code: "A21N", maker: "Airbus", reg: "VT-IUA", hex: "801234" },
    position: null,
    legs: 1,
    history: [
      { date: addDays(day, -1), depDelay: 4, arrDelay: 2, type: "A21N" },
      { date: addDays(day, -2), depDelay: 38, arrDelay: 31, type: "A21N" },
      { date: addDays(day, -3), cancelled: true, type: "A21N" },
      { date: addDays(day, -4), depDelay: -6, arrDelay: -9, type: "A320" },
      { date: addDays(day, -5), depDelay: 12, arrDelay: 6, type: "A21N" },
      { date: addDays(day, -6), depDelay: 0, arrDelay: -3, type: "A21N" },
    ],
  });
  // A flown path: [lon, lat, feet, km/h, time], climbing out of Delhi
  const track = (fromMin, n) => Array.from({ length: n }, (_, i) => [77.1 - i * 0.05, 28.56 - i * 0.4, Math.min(37000, 4000 + i * 6000), Math.min(840, 300 + i * 90), iso(fromMin + i * 6)]);
  const pre = {
    ...base("6E 901", 150, 315),
    times: { out: { sched: iso(150), est: iso(165) }, off: { sched: iso(165), est: iso(180) }, on: { sched: iso(300) }, in: { sched: iso(315) } },
    departure: { ...base("6E 901", 150, 315).departure, revised: iso(165) },
    inbound: {
      number: "6E 724",
      phase: "air",
      from: { code: "GOI", city: "Goa" },
      to: { code: "DEL", city: "Delhi" },
      liveEta: iso(60),
      progress: 55,
      times: { out: { sched: iso(-90) }, off: { sched: iso(-80) }, on: { sched: iso(55), est: iso(60) }, in: { sched: iso(62), est: iso(66) } },
      prev: { number: "6E 300", phase: "pre", from: { code: "HYD", city: "Hyderabad" }, times: { out: { sched: iso(-200), est: iso(-190) }, in: { sched: iso(-120) } } },
    },
  };
  const air = {
    ...base("6E 902", -70, 95),
    status: { ...base("6E 902", -70, 95).status, phase: "air", raw: "En route" },
    departure: { ...base("6E 902", -70, 95).departure, actual: iso(-62), runway: iso(-55) },
    times: { out: { sched: iso(-70), actual: iso(-62) }, off: { sched: iso(-60), actual: iso(-55) }, on: { sched: iso(85), est: iso(90) }, in: { sched: iso(95), est: iso(98) } },
    position: { lat: 22.1, lon: 77.3, altFt: 37000, speedKmh: 840, trackDeg: 175, source: "live", at: iso(-0.3), ageSec: 20 },
    track: track(-55, 9),
  };
  const landed = {
    ...base("6E 903", -200, -30),
    status: { ...base("6E 903", -200, -30).status, phase: "landed", raw: "Arrived" },
    departure: { ...base("6E 903", -200, -30).departure, actual: iso(-195), runway: iso(-188) },
    arrival: { ...base("6E 903", -200, -30).arrival, actual: iso(-28), belt: "7", gate: "12" },
    times: { out: { sched: iso(-200), actual: iso(-195) }, off: { sched: iso(-190), actual: iso(-188) }, on: { sched: iso(-40), actual: iso(-36) }, in: { sched: iso(-30), actual: iso(-28) } },
    track: track(-188, 12),
  };
  const flights = { 901: pre, 902: air, 903: landed };
  const plane = { reg: "VT-IUA", icaoType: "A21N", maker: "Airbus", model: "Airbus A321neo", variant: "A321-251NX", owner: "IndiGo", hex: "801234", position: { lat: 22.1, lon: 77.3, altFt: 37000, speedKmh: 840 }, flights: [] };

  const p = await page();
  // A flight saved five days out: its trip sheet shows the arrival's weather tile (forecasts open later)
  const later = { id: "ecwx", kind: "flight", no: "6E901", name: "IndiGo", startDate: addDays(day, 5), from: { code: "DEL", name: "Delhi" }, to: { code: "BLR", name: "Bengaluru" }, dep: `${addDays(day, 5)}T04:00:00Z`, arr: `${addDays(day, 5)}T06:45:00Z`, depTz: "Asia/Kolkata", arrTz: "Asia/Kolkata", aircraft: "Boeing 737-800" };
  await p.addInitScript((t) => {
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    localStorage.setItem("journeys", JSON.stringify([t]));
  }, later);
  await p.context().route(`${API}/api/flight**`, (route) => {
    const no = new URL(route.request().url()).searchParams.get("no") || "";
    const f = flights[no.replace(/\D/g, "").slice(-3)];
    return f ? route.fulfill({ status: 200, contentType: "application/json", headers: origin, body: JSON.stringify(f) }) : route.fulfill({ status: 404, contentType: "application/json", headers: origin, body: JSON.stringify({ error: "not_found" }) });
  });
  await p.context().route(`${API}/api/aircraft**`, (route) => route.fulfill({ status: 200, contentType: "application/json", headers: origin, body: JSON.stringify(plane) }));
  for (const no of ["6E901", "6E902", "6E903"]) {
    await p.goto(`${SITE}?m=flight&no=${no}&d=${day}`);
    await settle(p, 2500);
    // Every folded section, open
    await p.evaluate(() => document.querySelectorAll("details").forEach((d) => (d.open = true)));
    await settle(p, 900);
    // Your booking code, typed wrong: the field and its note
    if (no === "6E901" && (await p.locator(".fm-slot").count())) {
      await p.locator(".fm-slot").first().evaluate((b) => b.click());
      await settle(p, 400);
      await p.locator(".fm-input:visible").first().fill("AB");
      await p.keyboard.press("Enter");
      await settle(p, 600);
    }
  }
  // The plane, in the air now
  await p.goto(`${SITE}?m=flight&reg=VT-IUA`);
  await settle(p, 2000);
  // The trip five days out, opened from Trips
  await p.goto(`${SITE}?m=flight&v=journeys`);
  await settle(p, 1200);
  await p.locator(".jcard").first().click();
  await settle(p, 2500);
  await p.evaluate(() => document.querySelectorAll("dialog[open] details").forEach((d) => (d.open = true)));
  await settle(p, 900);
  assert.deepEqual(p.errors, []);
  await p.close();
});

// Trips with everything that can be on them: a booking with two seats, what changed, a connection
// to the next leg, someone else's trip, past trips Track followed (and a flight's story with its
// plane's photo); the train page with its coach order and a failed refresh; "Still on board";
// a journey with a leg under way, legs that overlap, a rename and following you on the map.
await test("every component: trips, trains and journeys with everything on them", async () => {
  const origin = { "Access-Control-Allow-Origin": new URL(SITE).origin };
  const now = Date.now();
  const iso = (min) => new Date(now + min * 60000).toISOString();
  const day = istToday();
  const trainA = {
    id: "ecA", no: "12786", name: "Ashokapuram - Kacheguda SF Express", startDate: iso(20 * 60).slice(0, 10),
    from: { code: "KCG", name: "Kacheguda" }, to: { code: "SBC", name: "KSR Bengaluru" },
    dep: iso(20 * 60), arr: iso(30 * 60), schedMin: 600, cls: "3A", coach: "B3", seat: "59",
    booking: { pnr: "1234567890", chart: false, at: iso(-60), passengers: [{ n: 1, coach: "B3", berth: "59", berthType: "Upper", booked: "CNF", status: "CNF", kind: "confirmed" }, { n: 2, coach: "B3", berth: "60", berthType: "Side lower", booked: "CNF", status: "CNF", kind: "confirmed" }] },
    changes: [{ key: "dep", from: iso(20 * 60 - 10), to: iso(20 * 60), at: iso(-120) }, { key: "platform", from: "3", to: "5", at: iso(-60) }],
  };
  // The flight on from Bengaluru three hours after the train gets in: a connection
  const flightB = { id: "ecB", kind: "flight", no: "6E6254", name: "IndiGo", startDate: iso(33 * 60).slice(0, 10), from: { code: "BLR", name: "Bengaluru" }, to: { code: "DEL", name: "Delhi" }, dep: iso(33 * 60), arr: iso(35 * 60 + 45), depTz: "Asia/Kolkata", arrTz: "Asia/Kolkata" };
  const theirs = { id: "ecC", no: "12785", name: "Kacheguda - Ashokapuram SF Express", for: "Asha Rao", startDate: iso(50 * 60).slice(0, 10), from: { code: "SBC", name: "KSR Bengaluru" }, to: { code: "KCG", name: "Kacheguda" }, dep: iso(50 * 60), arr: iso(61 * 60) };
  // Three past runs Track followed, for the typical arrival; and a past flight with its story
  const past = (k, late) => ({ id: `ecP${k}`, no: "12785", name: "Kacheguda - Ashokapuram SF Express", startDate: addDays(day, -10 - k), from: { code: "KCG", name: "Kacheguda" }, to: { code: "SBC", name: "KSR Bengaluru" }, dep: `${addDays(day, -10 - k)}T13:35:00Z`, arr: `${addDays(day, -9 - k)}T00:40:00Z`, schedMin: 665, result: { depSched: `${addDays(day, -10 - k)}T13:35:00Z`, depActual: `${addDays(day, -10 - k)}T13:40:00Z`, arrSched: `${addDays(day, -9 - k)}T00:40:00Z`, arrActual: new Date(Date.parse(`${addDays(day, -9 - k)}T00:40:00Z`) + late * 60000).toISOString(), depDelay: 5, arrDelay: late, travelMin: 665 + late, schedMin: 665, km: 612, complete: true } });
  const fly = { id: "ecF", kind: "flight", no: "AI2621", name: "Air India", startDate: addDays(day, -3), from: { code: "BOM", name: "Mumbai" }, to: { code: "BLR", name: "Bengaluru" }, dep: `${addDays(day, -3)}T08:20:00Z`, arr: `${addDays(day, -3)}T10:15:00Z`, depTz: "Asia/Kolkata", arrTz: "Asia/Kolkata", km: 834,
    result: { depSched: `${addDays(day, -3)}T08:20:00Z`, depActual: `${addDays(day, -3)}T08:30:00Z`, arrSched: `${addDays(day, -3)}T10:15:00Z`, arrActual: `${addDays(day, -3)}T10:20:00Z`, depDelay: 10, arrDelay: 5, travelMin: 110, schedMin: 115, km: 834, complete: true, steps: [{ k: "out", s: `${addDays(day, -3)}T08:20:00Z`, a: `${addDays(day, -3)}T08:30:00Z` }, { k: "in", s: `${addDays(day, -3)}T10:15:00Z`, a: `${addDays(day, -3)}T10:20:00Z` }] } };
  const photo = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
  const records = { [`flight|AI2621|${addDays(day, -3)}`]: { plane: { reg: "VT-EXA", model: "Airbus A320neo", maker: "Airbus", code: "A20N" }, photo: { src: photo, link: "https://example.org/photo", by: "A photographer" }, usual: { n: 6, within15: 4, median: 7 } } };
  // A journey: a cab under way now, then a train that leaves before the cab gets in (an overlap),
  // and stops close together so the map's labels need leader lines
  const plan = { id: "ecplan", name: "Across Bengaluru", createdAt: iso(-600), updatedAt: iso(-600), legs: [
    { id: "q1", mode: "car", from: { name: "Home", lat: 12.97, lon: 77.59 }, to: { name: "KSR Bengaluru", code: "SBC", lat: 12.978, lon: 77.57 }, dep: iso(-30), arr: iso(30), tz: "Asia/Kolkata" },
    { id: "q2", mode: "metro", from: { name: "Majestic", lat: 12.976, lon: 77.572 }, to: { name: "Cubbon Park", lat: 12.98, lon: 77.6 }, dep: iso(20), arr: iso(45), tz: "Asia/Kolkata" },
    { id: "q3", mode: "walk", from: { name: "Cubbon Park", lat: 12.98, lon: 77.6 }, to: { name: "MG Road", lat: 12.975, lon: 77.607 }, dep: iso(50), arr: iso(65), tz: "Asia/Kolkata" },
  ] };

  const p = await page();
  await p.context().grantPermissions(["geolocation"], { origin: new URL(SITE).origin });
  await p.context().setGeolocation({ latitude: 12.972, longitude: 77.585, accuracy: 600 });
  await p.addInitScript(([list, recs, pl]) => {
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    localStorage.setItem("journeys", JSON.stringify(list));
    localStorage.setItem("run-records", JSON.stringify(recs));
    localStorage.setItem("plans", JSON.stringify([pl]));
  }, [[trainA, flightB, theirs, past(1, 4), past(2, 22), past(3, 41), fly], records, plan]);

  // Today: the pass says what changed; the trips after it, one of them someone else's
  await p.goto(SITE);
  await settle(p, 1500);
  // Half a swipe at the pass's perforation: the split-flap stage, drawn mid-flip (seen, not
  // measured: it's turning)
  await p.evaluate(async () => {
    const hero = document.querySelector(".home-jn.hero");
    const foot = hero.querySelector(".hj-foot").getBoundingClientRect();
    const x = foot.left + foot.width / 2;
    const y = foot.top + 10;
    const t = (yy) => new Touch({ identifier: 1, target: hero, clientX: x, clientY: yy });
    hero.dispatchEvent(new TouchEvent("touchstart", { touches: [t(y)], bubbles: true, cancelable: true }));
    for (let i = 1; i <= 4; i++) {
      hero.dispatchEvent(new TouchEvent("touchmove", { touches: [t(y - 15 * i)], bubbles: true, cancelable: true }));
      await new Promise((ok) => setTimeout(ok, 16));
    }
  });
  await cover(p);
  if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/zz-flap.png` });
  await p.evaluate(() => document.querySelector(".home-jn.hero")?.dispatchEvent(new TouchEvent("touchend", { touches: [], bubbles: true, cancelable: true })));
  await settle(p, 1500);

  // Trips: the connection between the train and the flight on; the train's sheet with both seats
  // and what changed
  await p.goto(`${SITE}?m=train&v=journeys`);
  await settle(p, 1200);
  await p.locator(".jcard", { hasText: "Ashokapuram - Kacheguda" }).first().click();
  await settle(p, 2500);
  await p.keyboard.press("Escape");
  await settle(p, 600);
  // Past: the flight's story, with its plane's photo and the days before
  await p.locator(".segmented button", { hasText: "Past" }).click();
  await settle(p, 900);
  await p.locator(".jcard", { hasText: "AI 2621" }).first().click();
  await settle(p, 2500);
  await p.evaluate(() => document.querySelectorAll("dialog[open] details").forEach((d) => (d.open = true)));
  await settle(p, 800);
  await p.keyboard.press("Escape");
  await settle(p, 600);
  // You: the typical arrival, from three followed trips
  await p.goto(`${SITE}?v=profile`);
  await settle(p, 1000);

  // A journey: a leg under way, an overlap, labels with leaders; rename it; follow me on the map
  await p.goto(`${SITE}?v=plans&id=ecplan`);
  await settle(p, 2500);
  await p.locator(".pl-rename").click();
  await settle(p, 600);
  await p.keyboard.press("Escape");
  await settle(p, 400);
  await p.locator(".pl-follow").evaluate((b) => b.click());
  await settle(p, 900);
  const go = p.locator("dialog[open] .cta", { hasText: "Continue" });
  if (await go.count()) {
    await go.click();
    await settle(p, 2500);
  }
  await p.close();

  // The train page with its coach order, then a refresh that fails while it shows the last one
  const run = JSON.parse(rec("run-12785-running.json"));
  run.coaches = [{ code: "KCG", list: ["ENG", "SLR", "GS", "S1", "S2", "S3", "B1", "B2", "B3", "A1", "H1", "GS", "SLR"].map((id) => ({ id })) }];
  const q = await page();
  await q.clock.install({ time: new Date("2026-11-06T00:12:00Z") });
  let fail = false;
  await q.context().route(`${API}/api/train**`, (route) => (fail ? route.abort("failed") : route.fulfill({ status: 200, contentType: "application/json", headers: origin, body: JSON.stringify(run) })));
  await q.goto(`${SITE}?m=train&no=12785&d=2026-11-05&s=BNC`);
  await q.locator(".hero-card").waitFor();
  await settle(q, 1500);
  fail = true;
  await q.locator("#status-refresh").click();
  await settle(q, 2500);
  await q.close();

  // "Still on board": the railway last heard from it three stops before yours
  const quiet = JSON.parse(rec("run-20703-unreported-arrival.json"));
  const halting = quiet.stops.map((x, i) => (x.halts ? i : -1)).filter((i) => i >= 0);
  const cut = halting[halting.length - 4];
  quiet.stops.forEach((x, i) => {
    if (i > cut) Object.assign(x, { passed: false, actual: { arr: null, dep: null } });
  });
  quiet.position = { kmDone: quiet.stops[cut].km, kmTotal: 610, stationCode: quiet.stops[cut].code, stationName: quiet.stops[cut].name, state: "passed", kmPast: 0 };
  const tripQ = { id: "t20703", no: "20703", name: "Vande Bharat Express", startDate: "2026-12-11", from: { code: "KCG", name: "Kacheguda" }, to: { code: "YPR", name: "Yesvantpur Jn (Bengaluru)" }, dep: "2026-12-11T00:15:00Z", arr: "2026-12-11T08:30:00Z", schedMin: 495, result: { depSched: "2026-12-11T00:15:00Z", depActual: "2026-12-11T00:15:00Z", arrSched: "2026-12-11T08:30:00Z", arrActual: null, arrDelay: 0, complete: false } };
  const r = await page();
  await r.clock.setFixedTime(new Date("2026-12-12T12:04:00+05:30"));
  await r.addInitScript((t) => {
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    localStorage.setItem("journeys", JSON.stringify([t]));
  }, tripQ);
  await r.context().route(`${API}/api/train**`, (route) => route.fulfill({ status: 200, contentType: "application/json", headers: origin, body: JSON.stringify(quiet) }));
  await r.goto(SITE);
  await settle(r, 2500);
  if (await r.locator(".ended-go").count()) {
    await r.locator(".ended-go").click();
    await r.locator(".tell").waitFor();
    await settle(r, 800);
    const still = r.locator(".tell-choice:not(.yes)");
    if (await still.count()) {
      await still.first().click();
      await settle(r, 900);
    }
  }
  await r.close();
  assert.ok(true);
});

// The moments in between: lists, results, a plane and a journey still loading; a pass being read;
// the camera; installing from other iPhone browsers; a copy that couldn't reach the clipboard;
// and the old address handing everything over to the new one.
await test("every component: loading, the camera, other browsers and the move to a new address", async () => {
  const origin = { "Access-Control-Allow-Origin": new URL(SITE).origin };
  const day = istToday();
  const slow = (ms) => async (route) => (await new Promise((ok) => setTimeout(ok, ms)), route.fallback());
  const iphone = (browser = "Version/26.1 Mobile/15E148 Safari/604.1", os = "26_1") => `Mozilla/5.0 (iPhone; CPU iPhone OS ${os} like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) ${browser}`;

  // Adding a train by stations: the station list still loading, then results on their way, with a
  // train from a nearby station among them
  let p = await page();
  await p.route("**/data/stations.json", slow(2500));
  await p.goto(`${SITE}?m=train&v=journeys`);
  await settle(p, 600);
  await p.locator("#journeys-add").click();
  const sheet = p.locator("#journey-add");
  await sheet.locator("#jn-from").focus();
  await settle(p, 500);
  await sheet.locator("#jn-from-list .st-opt").first().waitFor({ timeout: 10000 });
  await sheet.locator("#jn-from").fill("ndls");
  await settle(p);
  await p.keyboard.press("Enter");
  await sheet.locator("#jn-to").fill("howrah");
  await settle(p);
  await p.keyboard.press("Enter");
  await sheet.locator("#jn-date").fill(addDays(day, 5));
  await p.context().route(`${API}/api/between**`, slow(2000));
  await sheet.locator(".cta", { hasText: "Find my train" }).click();
  await settle(p, 500);
  await sheet.locator(".jn-pick button").first().waitFor({ timeout: 10000 });
  await settle(p, 600);
  await p.close();

  // Today's trains, each a link to its live run; one train's seats on their way
  p = await page();
  await p.context().route(`${API}/api/seats**`, async (route) => (await new Promise((ok) => setTimeout(ok, 2000)), route.fulfill({ status: 503, contentType: "application/json", headers: origin, body: JSON.stringify({ error: "upstream_unavailable" }) })));
  await p.goto(`${SITE}?m=train&from=NDLS&to=HWH&d=${day}`);
  await settle(p, 1800);
  if (await p.locator(".seat-cls").count()) {
    await p.locator(".seat-cls").first().click();
    await settle(p, 500);
  }
  await settle(p, 2200);
  // A plane's page, still loading
  await p.context().route(`${API}/api/aircraft**`, async (route) => (await new Promise((ok) => setTimeout(ok, 2500)), route.fulfill({ status: 404, contentType: "application/json", headers: origin, body: JSON.stringify({ error: "not_found" }) })));
  await p.goto(`${SITE}?m=flight&reg=VT-IUA`);
  await settle(p, 600);
  await settle(p, 2500);
  // A shared journey, still opening
  await p.context().route(`${API}/api/short**`, async (route) => (await new Promise((ok) => setTimeout(ok, 2000)), route.fulfill({ status: 404, contentType: "application/json", headers: origin, body: "{}" })));
  await p.goto(`${SITE}?v=journey&s=AbCdEf1`);
  await settle(p, 500);
  await settle(p, 2200);
  await p.close();
  // A boarding pass being read (its reader still loading): Today, with a flight today
  const soon = new Date(Date.now() + 5 * 3600e3).toISOString();
  const flight = { id: "ecW", kind: "flight", no: "6E6254", name: "IndiGo", startDate: day, from: { code: "BLR", name: "Bengaluru" }, to: { code: "DEL", name: "Delhi" }, dep: soon, arr: new Date(Date.parse(soon) + 165 * 60000).toISOString(), depTz: "Asia/Kolkata", arrTz: "Asia/Kolkata" };
  p = await page();
  await p.addInitScript((t) => localStorage.setItem("journeys", JSON.stringify([t])), flight);
  await p.route("**/vendor/zxing/**", slow(2500));
  await p.goto(SITE);
  await settle(p, 1000);
  await p.locator(".home-pass-btn", { hasText: "Add boarding pass" }).click();
  await p.locator("#wallet-add[open]").waitFor();
  const file = p.locator("#wallet-add input[type=file]");
  if (await file.count()) {
    await file.setInputFiles({ name: "pass.png", mimeType: "image/png", buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64") });
    await settle(p, 500);
    await settle(p, 2500);
  }
  await p.close();

  // "Copy for my Track app" on an iPhone, when the copy doesn't go through: the link to copy by hand
  const run = rec("run-12785-running.json");
  p = await page({ userAgent: iphone() });
  await p.clock.install({ time: new Date("2026-11-06T00:12:00Z") });
  await p.addInitScript(() => Object.defineProperty(navigator, "clipboard", { value: { writeText: async () => Promise.reject(new Error("blocked")) } }));
  await p.context().route(`${API}/api/train**`, (route) => route.fulfill({ status: 200, contentType: "application/json", headers: origin, body: run }));
  await p.goto(`${SITE}?m=train&no=12785&d=2026-11-05&s=BNC&shared=1`);
  await p.locator(".shared-card").waitFor();
  await p.locator(".shared-card .cta", { hasText: "Copy for my Track app" }).click();
  await settle(p, 700);
  await p.close();

  // Installing from other iPhone browsers: Firefox's own steps (and Safari as the other way); an
  // older iPhone where only Safari can add it; and Safari with trips saved, which says where they stay
  const trip = { id: "ecI", no: "12786", name: "Ashokapuram - Kacheguda SF Express", startDate: addDays(day, 3), from: { code: "SBC", name: "KSR Bengaluru" }, to: { code: "KCG", name: "Kacheguda" }, dep: `${addDays(day, 3)}T12:15:00.000Z`, arr: `${addDays(day, 4)}T00:10:00.000Z` };
  for (const [ua, trips] of [[iphone("FxiOS/140.0 Mobile/15E148 Safari/605.1.15"), false], [iphone("FxiOS/120.0 Mobile/15E148 Safari/605.1.15", "16_1"), false], [iphone(), true]]) {
    p = await page({ userAgent: ua });
    if (trips) await p.addInitScript((t) => localStorage.setItem("journeys", JSON.stringify([t])), trip);
    await p.goto(SITE);
    await settle(p, 1000);
    const install = p.locator(".bubble.install .bubble-btn").first();
    if (await install.count()) {
      await install.scrollIntoViewIfNeeded();
      await install.click();
      await settle(p, 900);
    }
    await p.close();
  }

  // The camera, with a stand-in one: the frame to hold the code in
  const cam = await chromium.launch({ args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] });
  try {
    const ctx = await cam.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, permissions: ["camera"] });
    await ctx.route(`${API}/**`, (route) => route.fulfill({ status: 404, contentType: "application/json", headers: origin, body: "{}" }));
    const c = await ctx.newPage();
    await c.addInitScript((t) => localStorage.setItem("journeys", JSON.stringify([t])), flight);
    await c.goto(SITE);
    await settle(c, 1000);
    await c.locator(".home-pass-btn", { hasText: "Add boarding pass" }).click();
    await c.locator("#wallet-add[open]").waitFor();
    await settle(c, 500);
    const scan = c.locator("#wallet-add button", { hasText: "Scan it" });
    if (await scan.count()) {
      await scan.click();
      await settle(c, 1500);
    }
  } finally {
    await cam.close();
  }

  // The old address, opened from the old home-screen app on an iPhone: the card that moves it all
  p = await page({ userAgent: iphone() });
  await p.addInitScript(() => Object.defineProperty(navigator, "standalone", { get: () => true }));
  await p.context().route("https://parth8.github.io/**", async (route) => {
    const path = new URL(route.request().url()).pathname.replace(/^\/track/, "") || "/";
    // (the page may close while its service worker is still fetching)
    const res = await route.fetch({ url: new URL(path, SITE).href }).catch(() => null);
    if (res) await route.fulfill({ response: res }).catch(() => {});
  });
  await p.goto("https://parth8.github.io/track/");
  await settle(p, 2500);
  await p.close();
  assert.ok(true);
});

await test("design rules hold in every state any test reaches", async () => {
  const all = [...breaks.values()];
  if (all.length) console.log(`  ${all.length} design rule breaks:\n  ${all.join("\n  ")}`);
  assert.deepEqual(all, []);
});

if (process.env.COVER) writeFileSync(process.env.COVER, JSON.stringify([...covered].sort()));
await browser.close();
const failed = results.filter(([s]) => s !== "ok").length;
console.log(`\n# pass ${results.length - failed}\n# fail ${failed}`);
process.exit(failed ? 1 : 0);
