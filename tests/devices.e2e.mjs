// Every screen, on the phones, foldables and tablets people hold, with the data they really have:
// everything filled in, almost nothing filled in, and the longest names there are.
//
//   python3 -m http.server 8765        (from the repo root, in another terminal)
//   node tests/devices.e2e.mjs         (ONLY="fold" for some, SHOTS=dir to save every screen)
//
// On each one: the design rules hold, no dead text ("null", "undefined", a loose "·"), nothing wider
// than the screen, nothing you need hidden under the tab bar, no script error. And what's saved on
// the phone is the same after as before.

import assert from "node:assert/strict";
import { SITE, API, istToday, addDays, rec, test, browser, page, designAudit, IPHONE, finish } from "./harness.mjs";

const IPAD = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Safari/605.1.15"; // an iPad says it's a Mac
const PIXEL = "Mozilla/5.0 (Linux; Android 16; Pixel 10) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36";
const DEVICES = [
  ["small iPhone", 320, 568, IPHONE],
  ["iPhone SE", 375, 667, IPHONE],
  ["iPhone", 393, 852, IPHONE],
  ["iPhone Pro Max, dark", 440, 956, IPHONE, true],
  ["iPhone on its side", 852, 393, IPHONE],
  ["Android phone", 412, 915, PIXEL],
  ["fold, closed", 344, 882, PIXEL],
  ["fold, open", 690, 829, PIXEL],
  ["fold, open, on its side, dark", 884, 700, PIXEL, true],
  ["flip, half open", 412, 460, PIXEL],
  ["iPad mini", 744, 1133, IPAD],
  ["iPad", 834, 1194, IPAD, true],
  ["iPad on its side", 1194, 834, IPAD],
];

const day = istToday();
const at = (min) => new Date(Date.now() + min * 60000).toISOString();
const D = 1440;
const T = (id, o) => ({ id, createdAt: at(-90 * D), ...o });
const BLR = { code: "BLR", name: "Bengaluru" };
const DEL = { code: "DEL", name: "Delhi" };
const SBC = { code: "SBC", name: "KSR Bengaluru" };
const KCG = { code: "KCG", name: "Kacheguda" };
const past = (n, min) => ({ depSched: at(-n * D), depActual: at(-n * D + 9), arrSched: at(-n * D + min), arrActual: at(-n * D + min + 31), depDelay: 9, arrDelay: 31, travelMin: min + 22, schedMin: min, km: 1709, complete: true });

const DATA = {
  full: {
    journeys: [
      T("f1", { kind: "flight", no: "6E6254", name: "IndiGo", startDate: day, from: BLR, to: DEL, dep: at(300), arr: at(465), depTz: "Asia/Kolkata", arrTz: "Asia/Kolkata", seat: "14C", bookingCode: "ABC123", for: "Asha", aircraft: "Airbus A321neo" }),
      T("t1", { no: "12786", name: "Ashokapuram - Kacheguda SF Express", startDate: addDays(day, 3), from: SBC, to: KCG, dep: at(3 * D), arr: at(3 * D + 715), coach: "B3", seat: "59", cls: "3A", pnr: "1234567890", notes: "Window side" }),
      T("f2", { kind: "flight", no: "AI2621", name: "Air India", startDate: addDays(day, -12), from: { code: "BOM", name: "Mumbai" }, to: BLR, dep: at(-12 * D), arr: at(-12 * D + 115), depTz: "Asia/Kolkata", arrTz: "Asia/Kolkata", result: past(12, 115), pastAt: at(-D), km: 834 }),
      T("t2", { no: "12785", name: "Kacheguda - Ashokapuram SF Express", startDate: addDays(day, -20), from: KCG, to: SBC, dep: at(-20 * D), arr: at(-20 * D + 665), result: past(20, 665) }),
    ],
    plans: [{ id: "plan0001", name: "Diwali at home", createdAt: at(-D), updatedAt: at(-D), legs: [
      { id: "l1", mode: "car", from: { name: "Home", lat: 12.97, lon: 77.59 }, to: { name: "Bengaluru airport", lat: 13.2, lon: 77.7 }, dep: at(100), arr: at(160), tz: "Asia/Kolkata" },
      { id: "l2", mode: "flight", tripId: "f1", no: "6E6254", from: { ...BLR, lat: 13.2, lon: 77.7 }, to: { ...DEL, lat: 28.56, lon: 77.1 }, dep: at(300), arr: at(465) },
      { id: "l3", mode: "metro", line: "Airport Express", from: { name: "Delhi airport", lat: 28.56, lon: 77.1 }, to: { name: "New Delhi", lat: 28.64, lon: 77.22 }, dep: at(520), arr: at(545), tz: "Asia/Kolkata" },
      { id: "l4", mode: "stay", line: "Room 12", from: { name: "Hotel Sunrise", lat: 28.65, lon: 77.19 }, to: { name: "Hotel Sunrise", lat: 28.65, lon: 77.19 }, dep: at(600), arr: at(600 + 2 * D), tz: "Asia/Kolkata", arrDay: true },
    ] }],
  },
  // What an old version, a scanned pass or a half-filled form leaves: only what a trip can't do without
  sparse: {
    journeys: [
      T("f1", { kind: "flight", no: "ZZ12", name: "", startDate: day, from: { code: "BLR", name: "" }, to: { code: "XQZ", name: null }, dep: at(300), arr: null }),
      T("t1", { no: "12786", name: null, startDate: addDays(day, 3), from: SBC, to: KCG, dep: at(3 * D), arr: null, coach: null, seat: "" }),
      T("f2", { kind: "flight", no: "ZZ13", startDate: addDays(day, -40), from: { code: "BOM" }, to: { code: "BLR" }, dep: at(-40 * D), arr: at(-40 * D + 100), noTimes: true, result: null }),
      T("t2", { no: "12785", name: "", startDate: addDays(day, -20), from: KCG, to: SBC, dep: at(-20 * D), arr: at(-20 * D + 665), result: { depActual: at(-20 * D), arrActual: null } }),
    ],
    plans: [{ id: "plan0001", name: "", createdAt: at(-D), updatedAt: at(-D), legs: [
      { id: "l1", mode: "other", from: { name: "Home" }, to: { name: "Somewhere" }, dep: null, arr: null },
      { id: "l2", mode: "train", from: { name: "Kyoto" }, to: { name: "Tokyo" }, dep: at(400), arr: null, tz: "Asia/Tokyo" },
    ] }],
  },
  long: {
    journeys: [
      T("f1", { kind: "flight", no: "EK9999", name: "Emirates operated by Philippine Airlines", startDate: day, from: { code: "TRV", name: "Thiruvananthapuram International" }, to: { code: "SVO", name: "Moscow Sheremetyevo Alexander S. Pushkin" }, dep: at(300), arr: at(1465), depTz: "Asia/Kolkata", arrTz: "Europe/Moscow", seat: "114C", bookingCode: "ABCDEF", for: "Venkatanarasimharajuvaripeta Subramaniam" }),
      T("t1", { no: "12786", name: "Chhatrapati Shivaji Maharaj Terminus Mumbai - Thiruvananthapuram Netravati Superfast Special", startDate: addDays(day, 3), from: { code: "MMCC", name: "Puratchi Thalaivar Dr. M.G. Ramachandran Central" }, to: { code: "VNRJ", name: "Venkatanarasimharajuvariipeta" }, dep: at(3 * D), arr: at(5 * D), coach: "HA1", seat: "102 SU", cls: "3E", pnr: "1234567890" }),
      T("f2", { kind: "flight", no: "AI2621", name: "Air India", startDate: addDays(day, -12), from: { code: "TRV", name: "Thiruvananthapuram International" }, to: { code: "SVO", name: "Moscow Sheremetyevo Alexander S. Pushkin" }, dep: at(-12 * D), arr: at(-12 * D + 2115), depTz: "Asia/Kolkata", arrTz: "Europe/Moscow", result: past(12, 2115), km: 12345 }),
      T("t2", { no: "12785", name: "Kacheguda - Ashokapuram SF Express", startDate: addDays(day, -20), from: KCG, to: SBC, dep: at(-20 * D), arr: at(-20 * D + 665), result: past(20, 3665) }),
    ],
    plans: [{ id: "plan0001", name: "Grandmother's ninetieth birthday in Thiruvananthapuram", createdAt: at(-D), updatedAt: at(-D), legs: [
      { id: "l1", mode: "bus", line: "Karnataka State Road Transport Corporation Airavat Club Class", from: { name: "Kempegowda Bus Station, Platform 23, Majestic", lat: 12.97, lon: 77.59 }, to: { name: "Thiruvananthapuram Central Bus Station", lat: 8.48, lon: 76.95 }, dep: at(100), arr: at(1000), tz: "Asia/Kolkata" },
      { id: "l2", mode: "stay", line: "Second floor, behind the temple", from: { name: "Sree Padmanabhaswamy Heritage Residency and Conference Centre, East Fort" }, to: { name: "Sree Padmanabhaswamy Heritage Residency and Conference Centre, East Fort" }, dep: at(1100), arr: at(1100 + 5 * D), tz: "Asia/Kolkata", depDay: true },
    ] }],
  },
};

const keep = (list) => list.map(({ caughtAt, pastAt, ...j }) => j);

async function open(w, h, ua, dark, data) {
  const p = await page({ width: w, height: h, userAgent: ua, dark: !!dark, env: { flightStatus: true } });
  await p.addInitScript(([d, ipad]) => {
    if (ipad) Object.defineProperty(navigator, "maxTouchPoints", { get: () => 5 });
    if (!localStorage.getItem("journeys")) localStorage.setItem("journeys", JSON.stringify(d.journeys));
    if (!localStorage.getItem("plans")) localStorage.setItem("plans", JSON.stringify(d.plans));
  }, [data, ua === IPAD]);
  await p.context().route(`${API}/api/train**`, (route) => route.fulfill({ status: 200, contentType: "application/json", headers: { "Access-Control-Allow-Origin": new URL(SITE).origin }, body: rec("run-12785-running.json") }));
  await p.context().route(/openfreemap|openstreetmap|planespotters/, (route) => route.abort());
  return p;
}

/** Still: every animation that ends has ended. */
const still = (p, ms = 250) =>
  p.waitForTimeout(ms).then(() =>
    p.evaluate(() => Promise.race([Promise.all(document.getAnimations().filter((a) => a.effect?.getComputedTiming().iterations !== Infinity).map((a) => a.finished.catch(() => {}))), new Promise((r) => setTimeout(r, 1500))]))
  );

/** What the rules can't see part by part: is the last thing on the page reachable, is the screen used? */
const layout = (p, where) =>
  p.evaluate(async (where) => {
    const out = [];
    const view = [...document.querySelectorAll("main .view")].find((v) => !v.hidden && v.offsetHeight);
    const bar = document.querySelector(".tabbar")?.getBoundingClientRect();
    if (view && bar && !document.querySelector("dialog[open]")) {
      const y = scrollY;
      scrollTo({ top: 1e6, behavior: "instant" });
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const last = [...view.querySelectorAll("button, a[href], p, input")].filter((e) => e.offsetHeight && !e.closest("[hidden], .sr-only") && getComputedStyle(e).position !== "fixed").pop()?.getBoundingClientRect();
      const b = document.querySelector(".tabbar").getBoundingClientRect();
      if (last && b.width > b.height && last.right > b.left && last.left < b.right && last.bottom > b.top + 1) out.push(`${where}: the last thing is under the tab bar: ${Math.round(last.bottom)} past ${Math.round(b.top)}`);
      scrollTo({ top: y, behavior: "instant" });
      // (an unfolded phone and a tablet are for reading across, not a phone's column in the middle)
      const room = innerWidth - (b.width < b.height ? b.right : 0);
      const used = view.getBoundingClientRect().width;
      if (room >= 600 && used < Math.min(room, 720) * 0.85) out.push(`${where}: a ${Math.round(used)}px column in ${Math.round(room)}px`);
    }
    const d = document.querySelector("dialog[open]");
    if (d) {
      const r = d.getBoundingClientRect();
      if (r.left < -1 || r.right > innerWidth + 1 || r.top < -1 || r.bottom > innerHeight + 1) out.push(`${where}: the sheet is off the screen: ${[r.left, r.top, r.right, r.bottom].map(Math.round)}`);
    }
    return out;
  }, where);

async function tour(name, w, h, ua, dark, kind) {
  const p = await open(w, h, ua, dark, DATA[kind]);
  const found = [];
  let n = 0;
  const look = async (where) => {
    await still(p);
    found.push(...(await designAudit(p, where)), ...(await layout(p, where)));
    if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/${name.replace(/\W+/g, "-")}-${kind}-${String(++n).padStart(2, "0")}-${where.replace(/\W+/g, "-")}.png`, fullPage: true });
  };
  const go = async (url, where, ms = 500) => {
    await p.goto(`${SITE}${url}`);
    if (/ status$/.test(where)) await p.locator("#status-root .status-body").waitFor({ timeout: 20000 });
    await p.waitForTimeout(ms);
    await look(where);
  };
  const shut = async () => (await p.keyboard.press("Escape"), await still(p, 350));

  await go("", "today", 900);
  await go("?m=train&v=journeys", "trips");
  for (const [tab, i] of [["Upcoming", 0], ["Upcoming", 1], ["Past", 0], ["Past", 1]]) {
    await p.locator(".jn-tabs button", { hasText: tab }).click();
    await still(p, 200);
    if (tab === "Past" && !i) await look("trips past");
    const card = p.locator(".jcard").nth(i);
    if (!(await card.count())) { found.push(`${tab} trip ${i} isn't listed`); continue; }
    await card.click();
    await p.locator("dialog[open]").waitFor();
    await look(`trip sheet ${tab} ${i}`);
    await p.evaluate(() => { for (const d of document.querySelectorAll("dialog[open] details")) d.open = true; });
    await look(`trip sheet ${tab} ${i}, opened up`);
    await shut();
  }
  await p.locator("#journeys-add").click();
  await look("add a train");
  // The day's times come from the timetable: every wording of the note under it, and none
  await shut();
  await go("?m=train&by=route", "search");
  await go(`?m=train&from=NDLS&to=HWH&d=${addDays(day, 5)}`, "train results", 900);
  await go(`?m=flight&from=DEL&to=BLR&d=${addDays(day, 2)}`, "flight results", 900);
  await go(`?m=flight&no=6E2131&d=${addDays(day, 2)}`, "flight status", 1200);
  await go(`?m=train&no=12785&d=${day}&s=SBC`, "train status", 1200);
  await go("?v=plans", "journeys");
  await go("?v=plans&id=plan0001", "a journey", 1100);
  await go("?v=ask", "ask");
  await go("?v=profile", "you", 700);
  const saved = await p.evaluate(() => [JSON.parse(localStorage.getItem("journeys")), JSON.parse(localStorage.getItem("plans"))]);
  const errors = p.errors;
  await p.context().close();
  // (each break once, with the first screen it was seen on)
  const once = new Map(found.map((f) => [f.slice(f.indexOf(": ") + 2), f]).reverse());
  if (once.size) console.log(`  ${once.size} breaks, ${name}, ${kind}:\n  ${[...once.values()].reverse().join("\n  ")}`);
  assert.equal(once.size, 0);
  assert.deepEqual(errors, []);
  // Nothing saved was lost or changed by looking at it (a flight's times do follow its live status)
  for (const j of DATA[kind].journeys) {
    const got = saved[0].find((x) => x.id === j.id);
    assert.ok(got, `trip ${j.id} is still there`);
    // (a place or a trip without a name is given its code, or a blank: nothing else changes)
    for (const e of ["from", "to"]) {
      assert.equal(got[e].code, j[e].code);
      assert.equal(got[e].name, j[e].name || j[e].code);
    }
    for (const [k, v] of Object.entries(keep([j])[0])) if (v != null && v !== "" && !["result", "dep", "arr", "from", "to"].includes(k)) assert.deepEqual(got[k], v, `${j.id}.${k}`);
  }
  assert.deepEqual(saved[1].map((x) => [x.id, x.legs.length]), DATA[kind].plans.map((x) => [x.id, x.legs.length]));
}

for (const [name, w, h, ua, dark] of DEVICES) await test(`${name} (${w}x${h}): every screen, trips filled in`, () => tour(name, w, h, ua, dark, "full"));
for (const kind of ["sparse", "long"])
  for (const [name, w, h, ua, dark] of DEVICES.filter(([n]) => ["small iPhone", "iPhone", "fold, open", "iPad"].includes(n))) await test(`${name} (${w}x${h}): every screen, ${kind === "sparse" ? "almost nothing filled in" : "the longest names"}`, () => tour(name, w, h, ua, dark, kind));

await test("folding, unfolding and turning the phone keep what you were doing", async () => {
  const p = await open(344, 882, PIXEL, false, DATA.full);
  await p.goto(`${SITE}?m=train&v=journeys`);
  await p.waitForTimeout(500);
  await p.locator("#journeys-add").click();
  await p.locator("#jn-pnr-find").fill("123456");
  for (const [w, h] of [[690, 829], [829, 690], [344, 882]]) {
    await p.setViewportSize({ width: w, height: h });
    await still(p, 300);
    assert.equal(await p.locator("#jn-pnr-find").inputValue(), "123456", `${w}x${h}`);
    assert.deepEqual([...(await designAudit(p, `add, ${w}`)), ...(await layout(p, `add, ${w}`))], []);
  }
  assert.deepEqual(p.errors, []);
  await p.context().close();
});

await test("storage that's broken or from a newer version is never wiped", async () => {
  const p = await open(393, 852, IPHONE, false, DATA.full);
  await p.addInitScript(() => localStorage.setItem("fromALaterVersion", "keep me"));
  await p.goto(`${SITE}?m=train&v=journeys`);
  await p.evaluate(() => {
    const list = JSON.parse(localStorage.getItem("journeys"));
    list[1].newField = { kept: true };
    localStorage.setItem("journeys", JSON.stringify(list));
  });
  await p.reload();
  await p.waitForTimeout(700);
  assert.equal(await p.evaluate(() => localStorage.getItem("fromALaterVersion")), "keep me");
  assert.equal(await p.evaluate(() => JSON.parse(localStorage.getItem("journeys")).length), 4);
  await p.context().close();
});

await finish();
