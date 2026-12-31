// What people do in Track, done with real taps on a phone: add, change, delete and undo a trip, look
// things up, plan a journey, back up and start over, move from the old address, share, go offline.
//   npm run build && NODE_PATH=$(npm root -g) node tests/flows.e2e.mjs [part of a name]
//   SLOW=4 does the same on a phone four times slower

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { api, chromium, flightWorld, JOURNEY, run, serve, TRIPS } from "./world.mjs";

const { day } = flightWorld();
const site = await serve();
const browser = await chromium.launch({ args: ["--use-fake-ui-for-media-stream", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const saved = (p, key = "journeys") => p.evaluate((k) => JSON.parse(localStorage.getItem(k) || "null"), key);
const said = (p, text) => p.locator("[data-sonner-toast]").filter({ hasText: text }).first().waitFor();
const button = (p, name) => p.getByRole("button", { name }).first();
const pick = async (p, label, type, name) => {
  await p.getByLabel(label, { exact: true }).fill(type);
  await p.getByRole("option", { name }).first().click();
};
const BCBP = "M1SHARMA/ANANYA MS    EQ7XK2P DELBLR6E 0901 364Y014A0042 100";

const flows = {
  async "find a train, save it, see it in Trips"(p) {
    await p.goto(`${site.url}?m=train&v=journeys`);
    const before = (await saved(p)).length;
    await button(p, "Add a trip").click();
    await pick(p, "Board at", "KCG", /Kacheguda/);
    await pick(p, "Get off at", "SBC", /Bengaluru/);
    await button(p, "Find my train").click();
    await p.getByRole("button", { name: /12785/ }).last().click();
    await p.getByLabel("Coach", { exact: true }).fill("b2");
    await p.getByLabel("Seat or berth").fill("34");
    await button(p, "Save trip").click();
    await p.waitForFunction((n) => JSON.parse(localStorage.journeys).length === n + 1, before);
    const j = (await saved(p)).find((x) => x.no === "12785" && x.coach === "B2" && x.seat === "34");
    assert.ok(j?.dep && j.from.code === "KCG", JSON.stringify(j));
  },
  async "on a slow phone, what's typed in From stays in From, and picking moves on to To"(p) {
    await (await p.context().newCDPSession(p)).send("Emulation.setCPUThrottlingRate", { rate: 4 });
    await p.goto(`${site.url}?m=train&v=journeys`);
    await button(p, "Add a trip").click();
    const [from, to] = ["Board at", "Get off at"].map((n) => p.getByLabel(n, { exact: true }));
    await p.getByText("Board at", { exact: true }).last().click(); // its name, not the box
    await p.keyboard.type("KCG", { delay: 60 });
    assert.deepEqual([await from.inputValue(), await to.inputValue()], ["KCG", ""]);
    await p.getByRole("option", { name: /Kacheguda/ }).first().click();
    await p.keyboard.type("SBC", { delay: 60 });
    await p.getByRole("option", { name: /KSR Bengaluru/ }).first().click();
    assert.match(await from.inputValue(), /Kacheguda/);
    assert.match(await to.inputValue(), /Bengaluru/);
  },
  async "find a flight and save it; the form won't take nonsense"(p) {
    await p.goto(`${site.url}?m=train&v=journeys`);
    await button(p, "Add a trip").click();
    await p.getByRole("radio", { name: "Flight" }).click();
    await p.getByLabel("Flight number").fill("zz");
    await button(p, "Find my flight").click();
    await p.getByRole("dialog").getByText(/flight number|like 6E/i).first().waitFor();
    await p.getByLabel("Flight number").fill("6E902");
    await button(p, "Find my flight").click();
    await p.getByLabel("Seat", { exact: true }).fill("14c");
    await button(p, "Save flight").click();
    await p.waitForFunction(() => JSON.parse(localStorage.journeys).some((x) => x.no.replace(/\s/g, "") === "6E902" && x.seat === "14C"));
  },
  async "change a trip, delete it, take that back"(p) {
    await p.goto(`${site.url}?m=train&v=journeys`);
    const before = JSON.stringify(await saved(p));
    await p.getByRole("button", { name: /^12785 / }).click();
    const sheet = p.getByRole("dialog");
    await sheet.getByRole("button", { name: /^Edit/ }).click();
    await p.getByLabel("Seat or berth").fill("60");
    await button(p, "Save changes").click();
    await p.waitForFunction(() => JSON.parse(localStorage.journeys).find((x) => x.id === "bbbb2").seat === "60");
    await p.waitForTimeout(500);
    if (!(await p.getByRole("button", { name: "Delete trip" }).count())) await p.getByRole("button", { name: /^12785 / }).click();
    await button(p, "Delete trip").click();
    await p.getByRole("alertdialog").getByRole("button", { name: /Delete/ }).click({ timeout: 1000 }).catch(() => {});
    await p.waitForFunction(() => !JSON.parse(localStorage.journeys).some((x) => x.id === "bbbb2"));
    await p.locator("[data-sonner-toast] button", { hasText: "Undo" }).click();
    await p.waitForFunction(() => JSON.parse(localStorage.journeys).some((x) => x.id === "bbbb2"));
    assert.equal(JSON.stringify((await saved(p)).map((j) => j.id).sort()), JSON.stringify(JSON.parse(before).map((j) => j.id).sort()));
  },
  async "swipe a trip away"(p) {
    await p.goto(`${site.url}?m=train&v=journeys`);
    const card = await p.getByRole("button", { name: /^12785 / }).boundingBox();
    await p.mouse.move(card.x + 300, card.y + 40);
    await p.mouse.down();
    await p.mouse.move(card.x + 200, card.y + 40, { steps: 6 });
    await p.mouse.move(card.x + 170, card.y + 40, { steps: 4 });
    await p.mouse.up();
    await p.getByRole("button", { name: /^Delete 12785/ }).click({ position: { x: card.width - 30, y: 40 } });
    await p.waitForFunction(() => !JSON.parse(localStorage.journeys).some((x) => x.id === "bbbb2"));
    await p.locator("[data-sonner-toast] button", { hasText: "Undo" }).click();
    await p.waitForFunction(() => JSON.parse(localStorage.journeys).some((x) => x.id === "bbbb2"));
  },
  async "the box on Today: a train, a plane, a question, a link"(p) {
    const box = p.getByRole("search").getByRole("textbox");
    const go = async (text, url) => {
      await p.goto(site.url);
      await box.fill(text);
      await box.press("Enter");
      await p.waitForURL(url);
    };
    await go("12785", /m=train&no=12785/);
    await go("6e 901", /m=flight&no=6E901/);
    await go("6E-901", /m=flight&no=6E901/);
    await go("VT-IUA", /reg=VT-IUA/);
    await go("Follow my train: https://trackapp.dev/t/12785-5Nov-MBNR-DMM", /no=12785.*s=DMM&b=MBNR/);
    await go("https://trackapp.dev/j/abcdefg", /v=journey&s=abcdefg/);
    await go("when is my next trip", /v=ask/);
    await p.getByText(/6E ?901/).first().waitFor();
    await go(`https://trackapp.dev/?m=train&no=12785&d=${day}&f=abcdefghijklmnopqrstuv`, /no=12785/);
    await p.waitForFunction(() => !location.search.includes("f=") && /abcdefghijklmnopqrstuv/.test(localStorage["rides-followed"]));
    await p.goto(site.url);
    await box.fill("??");
    await box.press("Enter");
    await p.locator("#omni-error").waitFor();
  },
  async "Back while editing a trip asks first, and never leaves Track"(p) {
    await p.goto(`${site.url}?m=train&v=journeys`);
    for (let i = 0; i < 4; i++) {
      await p.getByRole("button", { name: /^12785 / }).tap();
      await p.waitForTimeout(500);
      await button(p, /^Edit/).tap();
      await p.getByLabel("Seat or berth").fill(`${i + 10}`);
      await p.waitForTimeout(300);
      await p.goBack();
      await p.getByRole("alertdialog").getByRole("button", { name: "Close" }).tap();
      await p.waitForFunction(() => !document.querySelector("[role=dialog]"));
      assert.match(p.url(), /v=journeys/);
    }
  },
  async "two quick taps do a thing once; a long name stays on the page; closing gives the keyboard its place back"(p) {
    await p.goto(`${site.url}?v=plans&id=demo1234`);
    await button(p, "Add a leg").click();
    const row = p.getByRole("dialog").getByRole("button", { name: /12785/ });
    if (await row.count()) await row.evaluate((el) => (el.click(), el.click()));
    await p.waitForTimeout(700);
    assert.ok((await saved(p, "plans")).find((x) => x.id === "demo1234").legs.filter((l) => l.no === "12785").length <= 1);
    await p.evaluate(() => {
      const all = JSON.parse(localStorage.plans);
      all[0].legs[0].from = { name: "W".repeat(80) };
      all[0].legs[1].dep = "not a time"; // damage in one leg doesn't stop the rest
      localStorage.plans = JSON.stringify(all);
    });
    await p.reload();
    await p.locator("[data-leg]").first().waitFor();
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await p.goto(`${site.url}?m=train&v=journeys`);
    const trip = p.getByRole("button", { name: /^12785 / });
    await trip.focus();
    await p.keyboard.press("Enter");
    await p.getByRole("dialog").waitFor();
    await p.keyboard.press("Escape");
    await p.getByRole("dialog").waitFor({ state: "detached" });
    assert.match(await p.evaluate(() => document.activeElement.getAttribute("aria-label") || ""), /^12785/);
  },
  async "back closes a sheet, then goes back; tabs keep their place"(p) {
    await p.goto(`${site.url}?m=train&v=journeys`);
    await p.getByRole("button", { name: /^12785 / }).click();
    await p.getByRole("dialog").waitFor();
    await p.goBack();
    await p.getByRole("dialog").waitFor({ state: "detached" });
    assert.match(p.url(), /v=journeys/);
    await p.getByRole("link", { name: "You" }).click();
    await p.getByRole("heading", { name: "You", exact: true }).waitFor();
    await p.goBack();
    await p.getByRole("heading", { name: "My trips" }).waitFor();
  },
  async "export, delete everything, import: all of it is back"(p) {
    await p.goto(`${site.url}?v=profile`);
    const before = [await saved(p), await saved(p, "plans")];
    const [file] = await Promise.all([p.waitForEvent("download"), button(p, /Export your data/).click()]);
    const path = await file.path();
    await button(p, /Delete everything on this phone/).click();
    await Promise.all([p.waitForURL((u) => !u.search), p.getByRole("alertdialog").getByRole("button", { name: "Delete everything" }).click()]);
    await p.goto(`${site.url}?v=profile`);
    assert.equal(((await saved(p)) || []).length, 0);
    await p.locator("label", { hasText: "Import from a file" }).locator("input").or(p.locator("input[type=file][accept*=json]")).first().setInputFiles({ name: "track.json", mimeType: "application/json", buffer: readFileSync(path) });
    await p.waitForFunction((n) => JSON.parse(localStorage.journeys || "[]").length === n, before[0].length);
    const key = (l) => l.map((j) => `${j.no}|${j.startDate}|${j.seat || ""}|${j.for || ""}|${!!j.result}`).sort();
    assert.deepEqual(key(await saved(p)), key(before[0]));
    assert.equal((await saved(p, "plans"))[0].legs.length, before[1][0].legs.length);
  },
  async "looks: dark, 24-hour, your name, a person"(p) {
    await p.goto(`${site.url}?v=profile`);
    await p.getByRole("radio", { name: "Dark" }).click();
    await p.getByRole("radio", { name: /24-hour/ }).click();
    assert.equal(await p.evaluate(() => document.querySelector('meta[name="theme-color"]').content), await p.evaluate(() => getComputedStyle(document.querySelector("#root .scene-wash")).getPropertyValue("--sc-page").trim()));
    await p.reload();
    assert.deepEqual(await p.evaluate(() => [document.documentElement.dataset.theme, document.documentElement.dataset.clock]), ["dark", "24"]);
    await button(p, "Add someone").click();
    await p.getByLabel("Add someone by name").fill("Riya");
    await button(p, /^Add$/).click();
    await button(p, "Remove Riya").click();
    await said(p, "Removed Riya");
  },
  async "a journey: start one, add a cab and a trip of yours, share it"(p) {
    await p.goto(`${site.url}?v=plans`);
    await button(p, "New journey").click();
    await p.waitForURL(/v=plans&id=/);
    await p.getByRole("dialog").getByRole("button", { name: /12785/ }).click();
    await said(p, "12785 added");
    const id = new URL(p.url()).searchParams.get("id");
    assert.equal((await saved(p, "plans")).find((x) => x.id === id).legs.length, 1);
    await p.goto(`${site.url}?v=plans&id=demo1234`);
    await p.getByText("New Year in Goa").first().waitFor();
  },
  async "moving from the old address brings trips, passes and settings, and asks first"(p, c) {
    // the old page as GitHub serves it, from this repository's root
    await c.route("https://parth8.github.io/track/**", (r) => {
      const f = new URL(r.request().url()).pathname.replace("/track/", "") || "index.html";
      try {
        return r.fulfill({ body: readFileSync(new URL(`../${f}`, import.meta.url)), contentType: f.endsWith(".js") ? "text/javascript" : f.endsWith(".svg") ? "image/svg+xml" : f.endsWith(".json") ? "application/json" : "text/html" });
      } catch {
        return r.fulfill({ status: 404, body: "" });
      }
    });
    await c.route("https://trackapp.dev/**", async (r) => {
      const u = new URL(r.request().url());
      const res = await fetch(site.url + u.pathname.slice(1));
      return r.fulfill({ status: res.status, body: Buffer.from(await res.arrayBuffer()), contentType: res.headers.get("content-type") });
    });
    await p.goto("https://parth8.github.io/track/404-nothing"); // the origin, without its page
    await p.evaluate(async (raw) => {
      const { savePasses } = await import("https://parth8.github.io/track/js/passes.js");
      const { parseBcbp } = await import("https://parth8.github.io/track/js/bcbp.js");
      await savePasses(parseBcbp(raw), { format: "aztec", img: null });
    }, BCBP);
    await p.goto("https://parth8.github.io/track/");
    await p.waitForURL(/^https:\/\/trackapp\.dev\//);
    const box = p.getByRole("alertdialog");
    await box.waitFor();
    assert.ok(!p.url().includes("trackmove"), "out of the address bar");
    await box.getByRole("button").last().click();
    await said(p, /moved with you|here already|are here/);
    const passes = await p.evaluate(() => new Promise((ok) => { const q = indexedDB.open("track-passes"); q.onsuccess = () => { const g = q.result.transaction("passes").objectStore("passes").getAll(); g.onsuccess = () => ok(g.result); }; }));
    assert.equal(passes[0]?.raw, BCBP);
  },
  async "share a train with its picture"(p) {
    await p.addInitScript(() => { navigator.canShare = () => true; navigator.share = async (d) => { window.shared = { files: d.files?.map((f) => [f.name, f.size]), text: d.text, url: d.url }; }; });
    await p.clock.setSystemTime(new Date(Date.parse(run.status.lastUpdated || run.status.checkedAt) + 120000));
    await p.goto(`${site.url}?m=train&no=12785&d=${run.date}`);
    await button(p, "Share").click();
    await p.waitForFunction(() => window.shared);
    const s = await p.evaluate(() => window.shared);
    assert.ok(s.files[0][1] > 20000, JSON.stringify(s));
    assert.match(`${s.text} ${s.url}`, /trackapp\.dev|localhost/);
  },
  async "the year film plays to its end, and a friend's year opens beside yours"(p) {
    await p.goto(`${site.url}?v=profile`);
    await button(p, /Play your/).click();
    await button(p, "Next card").waitFor();
    for (let i = 0; i < 12 && (await button(p, "Next card").isEnabled()); i++) await p.evaluate(() => document.querySelector("[aria-label='Next card']").click());
    await button(p, "Share the picture").waitFor();
    await button(p, "Compare with a friend").waitFor();
    await button(p, "Close").click();
    await p.getByRole("dialog").waitFor({ state: "detached" });
  },
  async "years: one choice for the totals, the film, the globe and its 3D, and a lifetime of them"(p) {
    await p.goto(site.url);
    await p.evaluate(() => { const all = JSON.parse(localStorage.journeys); const old = all.filter((j) => Date.parse(j.arr || j.dep) < Date.now() - 864e5)[0]; const move = (s) => s && s.replace(/^\d{4}/, "2023"); localStorage.journeys = JSON.stringify([...all, { ...old, id: "jold2023", startDate: move(old.startDate), dep: move(old.dep), arr: move(old.arr), result: null }]); });
    await p.goto(`${site.url}?v=profile`);
    await button(p, /^Play your travel life/).waitFor();
    await p.getByRole("radio", { name: "2023" }).first().click();
    await button(p, /^Play your 2023 in travel/).waitFor();
    const globe = p.getByRole("region", { name: "Your travel globe" });
    await globe.getByText(/^1 route,/).waitFor();
    await globe.getByRole("button", { name: "See it in 3D" }).click();
    const all = p.getByRole("dialog");
    await all.getByRole("radio", { name: "Lifetime" }).click();
    await all.getByRole("button", { name: /^All \d+ routes/ }).waitFor();
    await all.getByRole("button", { name: "Close" }).click();
  },
  async "a boarding pass: pasted as text, opened, kept"(p) {
    await p.goto(`${site.url}?m=train&v=journeys`);
    await p.getByRole("button", { name: /^Flight 6E 901 IndiGo/ }).click();
    await button(p, "Add boarding pass").click();
    await p.waitForTimeout(400);
    const text = p.getByRole("dialog").last().getByRole("textbox");
    if (!(await text.count())) await p.getByRole("dialog").last().getByRole("button", { name: /text|type|paste/i }).first().click();
    await text.first().fill(BCBP);
    await p.getByRole("dialog").last().getByRole("button", { name: /Read|Add|Save|Use/i }).last().click();
    await p.waitForFunction(() => new Promise((ok) => { const q = indexedDB.open("track-passes"); q.onsuccess = () => { try { const g = q.result.transaction("passes").objectStore("passes").count(); g.onsuccess = () => ok(g.result > 0); } catch { ok(false); } q.result.close?.(); }; }));
  },
  async "a train run: change your stop, pin it, unpin it"(p) {
    await p.clock.setSystemTime(new Date(Date.parse(run.status.lastUpdated || run.status.checkedAt) + 120000));
    await p.goto(`${site.url}?m=train&no=12785&d=${run.date}`);
    await button(p, /^(Pin|Unpin)/).click();
    const stop = p.getByRole("button", { name: /Set as your stop/ }).last();
    await stop.click();
    await p.waitForURL(/[?&]s=/);
    await p.waitForFunction(() => document.querySelectorAll('main li button[aria-pressed="true"]').length === 1);
    await p.getByRole("button", { name: /Arr.*Your stop\./ }).waitFor(); // said with its times
  },
  async "a train you're looking at is saved from there, with its stops to confirm"(p) {
    await p.clock.setSystemTime(new Date(Date.parse(run.status.lastUpdated || run.status.checkedAt) + 120000));
    await p.goto(site.url);
    await p.evaluate(() => (localStorage.journeys = "[]"));
    await p.goto(`${site.url}?m=train&no=12785&d=${run.date}`);
    await button(p, "Save trip").click();
    const sheet = p.getByRole("dialog");
    await sheet.getByLabel("Get off at").selectOption({ index: 1 });
    await sheet.getByRole("button", { name: "Save trip" }).click();
    await p.waitForFunction(() => JSON.parse(localStorage.journeys).length === 1);
    const [j] = await saved(p);
    assert.ok(j.no === "12785" && !j.halts && Date.parse(j.arr) > Date.parse(j.dep) && j.km > 0, JSON.stringify(j));
  },
  async "the phone's own bar has the colour at the top of every tab, not one of its own"(p) {
    const seen = new Set();
    for (const q of ["", "?m=train&v=journeys", "?v=plans", "?m=train", "?v=profile"]) {
      await p.goto(site.url + q);
      await p.locator("#root .scene-top").first().waitFor({ state: "attached" });
      await p.waitForFunction(() => {
        const sky = getComputedStyle(document.querySelector("#root .scene-top")).getPropertyValue("--sc-sky-a").trim();
        return document.querySelector("meta[name=theme-color]").content === sky && document.body.style.backgroundColor !== "";
      });
      seen.add(await p.evaluate(() => document.querySelector("meta[name=theme-color]").content));
    }
    assert.equal(seen.size, 5);
  },
  async "a sheet: the keyboard goes into it, turning the phone keeps what's typed, and one that breaks says so"(p) {
    await p.goto(`${site.url}?m=train&v=journeys`);
    await p.getByRole("button", { name: /^12785 / }).focus();
    await p.keyboard.press("Enter");
    await p.waitForFunction(() => document.querySelector("[role=dialog]")?.contains(document.activeElement));
    await p.keyboard.press("Delete");
    await p.waitForTimeout(300);
    assert.ok((await saved(p)).some((x) => x.no === "12785"), "Delete does nothing under an open sheet");
    await p.getByRole("dialog").getByRole("button", { name: /^Edit/ }).click();
    await p.getByLabel("Seat or berth").fill("77");
    await p.setViewportSize({ width: 844, height: 390 });
    await p.waitForTimeout(400);
    assert.equal(await p.getByLabel("Seat or berth").inputValue(), "77");
    await p.setViewportSize({ width: 390, height: 844 });
    await p.route("**/assets/year-*.js", (r) => r.abort());
    await p.goto(`${site.url}?v=profile`);
    await button(p, /^Play your/).click();
    await said(p, "needs a connection");
    await p.getByRole("navigation").first().waitFor();
  },
  async "the 3D earth: opens, a route, a ride along it, all of them, close; and again"(p) {
    await p.goto(`${site.url}?v=profile`);
    for (let i = 0; i < 2; i++) {
      await button(p, "See it in 3D").click();
      const all = p.getByRole("dialog");
      await all.getByText("Bringing the earth").waitFor({ state: "detached" });
      await all.getByRole("button", { name: /1 trip/ }).first().click();
      await all.getByRole("button", { name: /^(Fly|Ride) this route$/ }).click();
      await all.getByRole("button", { name: "Stop" }).click();
      await all.getByRole("button", { name: /^All \d+ route/ }).click();
      if (i) {
        await all.getByRole("button", { name: "Play every trip" }).click();
        await all.getByRole("button", { name: "Stop" }).click();
        await all.getByRole("button", { name: "Play every trip" }).waitFor();
      }
      await all.getByRole("button", { name: "Close" }).click();
      await p.waitForFunction(() => !document.querySelector("[role=dialog]"));
    }
    assert.equal(await p.evaluate(() => "covered" in document.documentElement.dataset), false);
  },
  async "a live flight from space: its card says when, a picture of it is saved, and the page is back after"(p) {
    await p.goto(`${site.url}?m=flight&no=6E902&d=${day}`);
    await button(p, "See it on the 3D earth").click();
    const all = p.getByRole("dialog");
    await all.getByText("Bringing the earth").waitFor({ state: "detached" });
    await all.getByText(/^Live position, \d/).waitFor();
    const [file] = await Promise.all([p.waitForEvent("download"), all.getByRole("button", { name: "Share a picture" }).click()]);
    assert.equal(file.suggestedFilename(), "track-earth.png");
    await said(p, "Picture saved");
    await all.getByRole("button", { name: "Close" }).click();
    await p.getByRole("button", { name: "Back" }).waitFor(); // hidden while the earth was over it
  },
  async "out of your window: what passes, one by one, and where you are by GPS"(p) {
    await p.context().grantPermissions(["geolocation"]);
    await p.context().setGeolocation({ longitude: 77.6, latitude: 22.2 });
    await p.goto(`${site.url}?m=flight&no=6E901&d=${day}`);
    const card = p.getByRole("region", { name: "Out of your window" });
    await card.getByText("Over the Narmada").waitFor();
    await card.getByRole("button", { name: "Look out" }).click();
    const all = p.getByRole("dialog");
    await all.getByText("Bringing the earth").waitFor({ state: "detached" });
    await all.getByRole("button", { name: /^Over the Chambal/ }).click();
    await all.getByRole("img", { name: /^Over the Chambal, about/ }).waitFor();
    await all.getByRole("button", { name: "Where am I?" }).click();
    await all.getByText(/km from Bhopal/).waitFor();
    await all.getByText("Next: Over the Tapti").waitFor();
    await all.getByRole("button", { name: "Close" }).click();
  },
  async "another app's trips: a CSV is read, shown, added once, and drawn on the globe"(p) {
    const csv = `Date,Airline,Flight,From,To,Canceled,Gate Departure (Scheduled),Gate Departure (Actual),Gate Arrival (Scheduled),Gate Arrival (Actual),Seat
2026-03-04,IGO,902,DEL,BLR,false,2026-03-04T18:15,2026-03-04T18:27,2026-03-04T20:55,2026-03-04T20:50,14A
2026-05-10,AIC,111,DEL,LHR,false,2026-05-10T13:30,,2026-05-10T18:25,,22K
2026-05-11,AIC,,DEL,LHR,false,,,,,`;
    const bring = async () => {
      await p.goto(`${site.url}?v=profile`);
      await p.locator('input[type=file][accept*=".csv"]').setInputFiles({ name: "my flights.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
      await p.getByRole("dialog").getByRole("heading", { name: "2 trips" }).waitFor();
    };
    await p.goto(site.url);
    const before = (await saved(p)).length;
    await bring();
    await p.getByRole("dialog").getByText("1 row left out").waitFor();
    await button(p, "Add 2 trips").click();
    await p.waitForFunction((n) => JSON.parse(localStorage.journeys).length === n + 2, before);
    assert.equal((await saved(p)).find((j) => j.no === "6E902" && j.startDate === "2026-03-04").result.depDelay, 12);
    await bring();
    await button(p, "Fill in the gaps").click();
    await said(p, "2 trips you had filled in");
    assert.equal((await saved(p)).length, before + 2);
  },
  async "the startup screen: there from the first moment, gone by itself, and not again on a reload"(p) {
    await p.addInitScript(() => sessionStorage.getItem("seen") || (sessionStorage.removeItem("opened"), sessionStorage.setItem("seen", "1")));
    await p.goto(site.url, { waitUntil: "commit" });
    await p.locator("#splash svg").waitFor();
    await p.locator("#splash").waitFor({ state: "detached" });
    await p.getByRole("heading", { level: 1 }).waitFor();
    await p.reload();
    await p.getByRole("heading", { level: 1 }).waitFor();
    assert.equal(await p.locator("#splash").count(), 0);
  },
  async "only past trips: somewhere to go next, your ways again, and your year"(p) {
    await p.goto(site.url);
    await p.evaluate(() => localStorage.setItem("journeys", JSON.stringify(JSON.parse(localStorage.getItem("journeys")).filter((j) => Date.parse(j.arr || j.dep) < Date.now() - 864e5))));
    await p.reload();
    await p.getByRole("heading", { name: "Where to next?" }).waitFor();
    await p.getByRole("button", { name: /^Play your \d+ in travel/ }).waitFor();
  },
  async "a screen whose file comes a moment late opens by itself"(p, c) {
    await p.addInitScript(() => sessionStorage.setItem("reloaded-at", String(Date.now()))); // it has just started again already
    let asked = 0;
    await c.route(/assets\/you-/, (r) => (asked++ ? r.continue() : r.fulfill({ status: 404 })));
    await p.goto(`${site.url}?v=profile`);
    await p.getByRole("heading", { name: "You", level: 1 }).waitFor();
    assert.equal(asked, 2);
  },
  async "a screen whose file is gone (a release just now) says so, asks a few times at most, and opens on Reload"(p, c) {
    let asked = 0;
    await c.route(/assets\/you-/, (r) => (asked++, r.fulfill({ status: 404 })));
    await p.goto(site.url);
    await p.waitForTimeout(5000); // (it starts again by itself, once)
    await p.getByRole("navigation").getByRole("link", { name: "You" }).click();
    await p.getByText("This screen couldn't open").waitFor();
    await p.waitForTimeout(1500);
    assert.ok(asked > 0 && asked < 12, `asked ${asked} times`);
    await c.unroute(/assets\/you-/);
    await button(p, "Reload Track").click();
    await p.getByRole("heading", { name: "You", level: 1 }).waitFor();
  },
  async "with no signal, every tab and a saved trip still open"(p, c) {
    await p.goto(site.url);
    await p.waitForFunction(async () => { const list = await fetch("/offline.json").then((r) => r.json()); const k = await caches.open("track-offline-v3"); return (await Promise.all(list.map((u) => k.match(u)))).every(Boolean); }, null, { timeout: 25000, polling: 500 });
    await p.waitForFunction(() => !!navigator.serviceWorker.controller);
    await p.reload();
    await c.setOffline(true);
    await p.reload();
    for (const [tab, title] of [["Trips", "My trips"], ["Journeys", "Journeys"], ["Search", "Search"], ["You", "You"]]) {
      await p.getByRole("navigation").getByRole("link", { name: tab }).click();
      await p.getByRole("heading", { name: title, level: 1 }).waitFor();
    }
    await p.getByRole("link", { name: "Trips" }).first().click();
    await p.getByRole("button", { name: /^12785 / }).click();
    await p.getByRole("dialog").getByText("Kacheguda").first().waitFor();
    await c.setOffline(false);
  },
};

const ONLINE = new Set(["with no signal, every tab and a saved trip still open"]);
const names = Object.keys(flows).filter((n) => !process.argv[2] || n.includes(process.argv[2]));
let bad = 0;
const queue = [...names];
await Promise.all([0, 1, 2].map(async () => {
  for (let name; (name = queue.shift()); ) {
    const c = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, timezoneId: "Asia/Kolkata", locale: "en-IN", serviceWorkers: ONLINE.has(name) ? "allow" : "block", acceptDownloads: true });
    await api(c);
    await c.addInitScript(`if(window.name!=="seeded"&&/^localhost$|parth8/.test(location.hostname)){${TRIPS}${JOURNEY}window.name="seeded"}`);
    const p = await c.newPage();
    const slow = +process.env.SLOW || 1; // SLOW=4: as a cheap phone would run it, where races show
    if (slow > 1) await (await c.newCDPSession(p)).send("Emulation.setCPUThrottlingRate", { rate: slow });
    p.setDefaultTimeout(8000 * slow);
    const errors = [];
    p.on("pageerror", (e) => errors.push(String(e.stack).slice(0, 300)));
    const t = Date.now();
    try {
      await flows[name](p, c);
      assert.deepEqual(errors, []);
      console.log(`✓ ${name} (${((Date.now() - t) / 1000).toFixed(1)} s)`);
    } catch (e) {
      bad++;
      console.log(`✗ ${name}\n    ${String(e.message).split("\n").slice(0, 8).join("\n    ").slice(0, 900)}`);
      if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/${name.slice(0, 20).replace(/\W+/g, "-")}.png` }).catch(() => {});
    }
    await c.close();
  }
}));
await browser.close();
site.close();
console.log(`${names.length - bad} of ${names.length} flows work`);
process.exitCode = bad ? 1 : 0;
