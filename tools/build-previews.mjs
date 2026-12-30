// Draws the pictures a link shows in a chat (app/public): Track.jpg, share-train.jpg, share-flight.jpg,
// on the ground and with the mark of js/mark.js.
//   NODE_PATH=$(npm root -g) node tools/build-previews.mjs

import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { DAWN, GROUND, lift, TRACKS, WORD_W, word } from "../js/mark.js";

const require = createRequire(import.meta.url);
const font = readFileSync(new URL("../node_modules/@fontsource-variable/comfortaa/files/comfortaa-latin-wght-normal.woff2", import.meta.url)).toString("base64");
const OUT = new URL("../app/public/", import.meta.url);
const ground = `${GROUND.clouds.slice(0, 3).map(([c, x, y, r]) => `radial-gradient(${r * 1.1}% ${r * 1.6}% at ${x}% ${y}%, ${c}ee, ${c}66 45%, ${c}00)`).join(",")}, ${GROUND.base}`;
const sweep = (o) => `<svg viewBox="0 0 1200 630" style="inset:0"><g stroke-width="${o.track + 0.8}">${lift(o).map((d, i) => `<path d="${d}" stroke="${TRACKS[i]}"/>`).join("")}</g></svg>`;
/** The name, or a few words, and the tracks going past. Nothing else. */
const page = (title) => `<!doctype html><style>
@font-face { font-family: Comfortaa; src: url(data:font/woff2;base64,${font}); font-weight: 300 700; }
body { margin: 0; width: 1200px; height: 630px; overflow: hidden; position: relative; background: ${ground}; color: #fff; }
svg { position: absolute; overflow: visible; fill: none; }
h1 { position: absolute; left: 76px; top: 64px; margin: 0; font: 700 104px/1.08 Comfortaa; letter-spacing: -.045em; white-space: pre-line; padding: 0 .2em .2em 0; background: linear-gradient(110deg, ${DAWN.join(", ")}); -webkit-background-clip: text; -webkit-text-fill-color: transparent; }
</style>${sweep({ from: -20, y: 500, turn: 620, bend: 330, far: 900, track: 26 })}${title ? `<h1>${title}</h1>` : `<svg viewBox="0 0 ${WORD_W} 800" style="width:560px;left:76px;top:84px">${word()}</svg>`}`;

const { chromium } = require("playwright");
const browser = await chromium.launch();
const p = await browser.newPage({ viewport: { width: 1200, height: 630 } });
for (const [name, title] of [
  ["Track.jpg", ""],
  ["share-train.jpg", "Follow\nthis train"],
  ["share-flight.jpg", "Follow\nthis flight"],
]) {
  await p.setContent(page(title));
  await p.evaluate(() => document.fonts.ready);
  await p.screenshot({ path: new URL(name, OUT).pathname, quality: 90 });
}
await browser.close();
