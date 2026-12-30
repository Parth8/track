// Every screen, on every size of phone, foldable, tablet and desktop, light and dark: nothing off the
// side, nothing cut, nothing unreadable, nothing too small to tap, no stray "null".
//   npm run build && NODE_PATH=$(npm root -g) node tests/screens.e2e.mjs [group 0-3]

import { api, chromium, flightWorld, JOURNEY, run, serve, TRIPS } from "./world.mjs";

const SIZES = [[320, 568], [390, 844, "dark"], [375, 667], [430, 932], [1180, 820, "dark"], [653, 900], [390, 844], [834, 1194], [1440, 900], [844, 390], [360, 800, "light", 1.5]];
const groups = process.argv[2] === undefined ? SIZES : SIZES.filter((_, i) => i % 4 === +process.argv[2]);
const only = process.env.ONLY?.split(","); // just these screens, by name
const { day } = flightWorld();
const at = Date.parse(run.status.lastUpdated || run.status.checkedAt) + 120000;
const tap = (name) => (p) => p.getByRole("button", { name }).first().click();
const SCREENS = [
  ["today", ""], ["trips", "?m=train&v=journeys"], ["search train", "?m=train"], ["search flight", "?m=flight&by=route"],
  ["trains", `?m=train&from=KCG&to=SBC&d=${day}`], ["flights", `?m=flight&from=DEL&to=BLR&d=${day}`],
  ["train", `?m=train&no=12785&d=${run.date}`, null, at], ["flight to come", `?m=flight&no=6E901&d=${day}`], ["flight in the air", `?m=flight&no=6E902&d=${day}`], ["flight landed", `?m=flight&no=6E903&d=${day}`],
  ["not found", `?m=flight&no=6E404&d=${day}`], ["plane", "?m=flight&reg=VT-IUA"], ["you", "?v=profile"], ["ask", "?v=ask"], ["journeys", "?v=plans"], ["journey", "?v=plans&id=demo1234"],
  ["trip", "?m=train&v=journeys", (p) => p.getByRole("button", { name: /^12785 / }).first().click()],
  ["add a trip", "?m=train&v=journeys", tap(/^Add/)], ["where data comes from", "?v=profile", tap(/Where the data comes from|Sources|data comes from/i)],
];

/** What's wrong with the page as it stands. */
function faults() {
  const bad = [];
  const open = [...document.querySelectorAll("[role=dialog]")].at(-1);
  const root = open || document.body;
  if (document.documentElement.scrollWidth > innerWidth) bad.push(`page scrolls sideways: ${document.documentElement.scrollWidth} in ${innerWidth}`);
  const ink = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  const rgba = (c) => (ink.clearRect(0, 0, 1, 1), (ink.fillStyle = "#000"), (ink.fillStyle = c), ink.fillRect(0, 0, 1, 1), [...ink.getImageData(0, 0, 1, 1).data].map((v, i) => (i === 3 ? v / 255 : v)));
  const over = (a, b) => [0, 1, 2].map((i) => a[i] * a[3] + b[i] * (1 - a[3])).concat(1);
  const lum = (c) => [0.2126, 0.7152, 0.0722].reduce((s, k, i) => s + k * ((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))(c[i] / 255), 0);
  const say = (el, t) => `"${(t || el.textContent).trim().slice(0, 40)}" <${el.tagName.toLowerCase()} ${String(el.className.baseVal ?? el.className).slice(0, 60)}>`;
  const shown = (el) => el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && el.getBoundingClientRect().width > 1;
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const seen = new Set();
  for (let n; (n = walk.nextNode()); ) {
    const el = n.parentElement;
    const text = n.data.trim();
    if (!text || el.closest("script,style,noscript,.sr-only,[data-sonner-toaster]") || !shown(el)) continue;
    if (/\b(null|undefined|NaN|Invalid Date)\b|\[object/.test(text)) bad.push(`stray text ${say(el, text)}`);
    if (seen.has(el)) continue;
    seen.add(el);
    const s = getComputedStyle(el);
    const r = document.createRange();
    r.selectNodeContents(n);
    const b = r.getBoundingClientRect();
    // cut by a box that hides what doesn't fit, without the three dots
    for (let up = el, k = 0; up && k < 4; up = up.parentElement, k++) {
      const u = getComputedStyle(up);
      if (u.overflowX === "auto" || u.overflowX === "scroll" || up.closest("[role=group][aria-roledescription=slide],.embla,[data-slot=carousel]")) break;
      if (/hidden|clip/.test(u.overflowX) && u.textOverflow !== "ellipsis" && u.webkitLineClamp === "none" && b.right > up.getBoundingClientRect().right + 2) { bad.push(`cut ${say(el, text)}`); break; }
    }
    if (parseFloat(s.fontSize) < 11 && text.length > 2 && !el.closest("svg,sup")) bad.push(`tiny ${s.fontSize} ${say(el, text)}`);
    // contrast, where what's behind is a plain colour
    let back = null;
    const stack = [];
    let plain = true;
    for (let up = el; up; up = up.parentElement) {
      const u = getComputedStyle(up);
      if (u.backgroundImage !== "none" || u.backdropFilter !== "none" || +u.opacity < 1 || u.mixBlendMode !== "normal" || (up !== el && [...up.children].some((c) => !c.contains(el) && getComputedStyle(c).position === "absolute" && c.getBoundingClientRect().width > 30))) { plain = false; break; }
      const c = rgba(u.backgroundColor);
      if (c[3]) stack.push(c);
      if (c[3] === 1) { back = stack.reverse().reduce((a, x) => over(x, a)); break; }
    }
    if (plain && back && !el.closest("[disabled],[aria-disabled=true],svg")) {
      const [a, z] = [lum(over(rgba(s.color), back)), lum(back)].sort((x, y) => y - x);
      const ratio = (a + 0.05) / (z + 0.05);
      const big = parseFloat(s.fontSize) >= 24 || (parseFloat(s.fontSize) >= 18.6 && +s.fontWeight >= 700);
      if (ratio < (big ? 3 : 4.5)) bad.push(`contrast ${ratio.toFixed(1)} ${say(el, text)}`);
    }
  }
  for (const el of root.querySelectorAll("button,a[href],input,textarea,select,[role=tab],[role=switch],[role=radio]")) {
    if (!shown(el) || el.closest(".sr-only") || el.closest("[aria-hidden=true]")) continue;
    const b = el.getBoundingClientRect();
    const inline = el.tagName === "A" && getComputedStyle(el).display === "inline";
    const reach = getComputedStyle(el, "::after");
    const field = el.closest("label")?.getBoundingClientRect().height || 0;
    const h = Math.max(b.height, parseFloat(reach.height) || 0, field);
    const w = Math.max(b.width, parseFloat(reach.width) || 0);
    if (!inline && (h < 32 || w < 23)) bad.push(`small to tap ${Math.round(w)}x${Math.round(h)} ${say(el, el.getAttribute("aria-label"))}`);
    const name = el.getAttribute("aria-label") || el.textContent.trim() || el.getAttribute("aria-labelledby") || el.labels?.[0]?.textContent || el.title || el.placeholder;
    if (!name) bad.push(`no name <${el.tagName.toLowerCase()} ${el.className}>`);
    if (b.width && (b.right > innerWidth + 1 || b.left < -1) && !el.closest("[data-slot=carousel],.overflow-x-auto,[class*=overflow-x]") && !(getComputedStyle(el).position === "absolute")) bad.push(`off the side ${say(el)}`);
  }
  for (const i of root.querySelectorAll("img:not([alt])")) bad.push(`no alt ${i.src.slice(0, 60)}`);
  const ids = [...document.querySelectorAll("[id]")].map((e) => e.id);
  for (const id of new Set(ids.filter((x, i) => ids.indexOf(x) !== i))) if (!/^«|radix|^clip|^:/.test(id)) bad.push(`id twice: ${id}`);
  return [...new Set(bad)];
}

const site = await serve();
const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const found = new Map();
let n = 0;
for (const [width, height, colorScheme = "light", zoom = 1] of groups) {
  const phone = width < 700 || height < 500;
  const open = async () => {
    const c = await browser.newContext({ viewport: { width, height }, colorScheme, hasTouch: phone, isMobile: phone, timezoneId: "Asia/Kolkata", locale: "en-IN", serviceWorkers: "block", reducedMotion: "reduce" });
    await api(c);
    await c.addInitScript(TRIPS + JOURNEY + (zoom > 1 ? `addEventListener("DOMContentLoaded",()=>document.documentElement.style.fontSize="${zoom * 100}%");` : ""));
    return c;
  };
  const c = await open();
  await Promise.all([0, 1].map(async (lane) => {
    for (const [name, q, act, when] of SCREENS.filter((s) => !only || only.includes(s[0])).filter((_, i) => i % 2 === lane)) {
      const own = when ? await open() : null; // the clock is the whole context's: another screen's page must not share it
      const p = await (own || c).newPage();
      p.setDefaultTimeout(4000);
      const t0 = Date.now();
      const where = name;
      const note = (f) => (found.get(`${where}: ${f}`) || found.set(`${where}: ${f}`, []).get(`${where}: ${f}`)).push(`${width}${colorScheme[0]}${zoom > 1 ? "+" : ""}`);
      p.on("pageerror", (e) => note(`error ${String(e.stack).slice(0, 200)}`));
      p.on("console", (m) => m.type() === "error" && !/status of (503|404)/.test(m.text()) && note(`console ${m.text().slice(0, 200)}`));
      if (when) await p.clock.setSystemTime(new Date(when));
      try {
        await p.goto(site.url + q);
        await p.waitForFunction(() => document.querySelector("main h1, main h2, [role=main]") && !document.querySelector("main [aria-busy=true]"), null, { timeout: 5000 }).catch(() => note("still loading after 5 s"));
        if (act) await act(p), await p.waitForSelector("[role=dialog]");
        await p.waitForTimeout(500);
        for (const f of await p.evaluate(faults)) note(f);
      } catch (e) {
        note(`stopped: ${String(e).split("\n")[0].slice(0, 160)}`);
      }
      n++;
      if (process.env.TIME) console.log(name, width, Date.now() - t0);
      await (own || p).close();
    }
  }));
  await c.close();
}
await browser.close();
site.close();
for (const [f, where] of found) console.log(`✗ ${f}  [${where.join(" ")}]`);
console.log(`${n} screens looked at, ${found.size} faults`);
process.exitCode = found.size ? 1 : 0;
