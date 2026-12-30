// Draws the pictures a link shows in a chat (app/public): Track.jpg, share-train.jpg, share-flight.jpg,
// on the ground and with the mark of js/mark.js.
//   NODE_PATH=$(npm root -g) node tools/build-previews.mjs

import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { bar, GROUND, lift, RACK, TEE, TRACK, TRACKS } from "../js/mark.js";

const require = createRequire(import.meta.url);
const font = (p) => readFileSync(new URL(`../node_modules/@fontsource-variable/${p}`, import.meta.url)).toString("base64");
const OUT = new URL("../app/public/", import.meta.url);
const ground = `${GROUND.clouds.slice(0, 3).map(([c, x, y, r]) => `radial-gradient(${r * 1.1}% ${r * 1.6}% at ${x}% ${y}%, ${c}ee, ${c}66 45%, ${c}00)`).join(",")}, ${GROUND.base}`;
const tracks = (list) => `<g stroke-width="${TRACK + 0.7}">${list.map((d, i) => `<path d="${d}" stroke="${TRACKS[i]}"/>`).join("")}</g>`;
const tee = `<path d="${TEE.d}" stroke="#fff" stroke-width="${TEE.width}" stroke-linecap="round"/>`;
const word = `<g fill="#fff" stroke="#fff" stroke-width="19" stroke-linejoin="round">${RACK.map((d) => `<path d="${d}"/>`).join("")}</g>`;
/** The tracks fly through the t of the word, or through a big t beside the words. */
const page = (title, line) => `<!doctype html><style>
@font-face { font-family: Geist; src: url(data:font/woff2;base64,${font("geist/files/geist-latin-wght-normal.woff2")}); font-weight: 100 900; }
@font-face { font-family: Comfortaa; src: url(data:font/woff2;base64,${font("comfortaa/files/comfortaa-latin-wght-normal.woff2")}); font-weight: 300 700; }
body { margin: 0; width: 1200px; height: 630px; overflow: hidden; position: relative; background: ${ground}; color: #fff; font-family: Geist; }
svg { position: absolute; overflow: visible; fill: none; } div { position: absolute; left: 76px; bottom: 64px; }
h1 { margin: 0 0 14px; font: 700 92px/1.08 Comfortaa; letter-spacing: -.045em; -webkit-text-stroke: .034em currentColor; white-space: pre-line; } p { margin: 0; font-size: 36px; font-weight: 500; opacity: .88; white-space: pre-line; }
</style>${title
    ? `<svg viewBox="0 0 512 512" style="width:400px;left:720px;top:60px">${tracks(lift(-3000, 2000))}${tee}</svg><div><h1>${title}</h1><p>${line}</p></div>`
    : `<svg viewBox="0 0 512 512" style="width:318px;left:20px;top:100px"><clipPath id="c"><rect x="-900" y="150" width="1228" height="140" rx="26"/></clipPath><g clip-path="url(#c)">${tracks(lift(-900, 0))}</g>${tee}${word}</svg><div><p>${line}</p></div>`}`;

const { chromium } = require("playwright");
const browser = await chromium.launch();
const p = await browser.newPage({ viewport: { width: 1200, height: 630 } });
for (const [name, title, line] of [
  ["Track.jpg", "", "Trains and flights, live. No ads, no sign-ups."],
  ["share-train.jpg", "Follow\nthis train", "Live on Track"],
  ["share-flight.jpg", "Follow\nthis flight", "Live on Track"],
]) {
  await p.setContent(page(title, line));
  await p.evaluate(() => document.fonts.ready);
  await p.screenshot({ path: new URL(name, OUT).pathname, quality: 90 });
}
await browser.close();
