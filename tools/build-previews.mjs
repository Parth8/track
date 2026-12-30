// Draws the pictures a link shows in a chat (app/public): Track.jpg, share-train.png, share-flight.png.
//   NODE_PATH=$(npm root -g) node tools/build-previews.mjs

import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const file = (p) => readFileSync(new URL(p, import.meta.url));
const OUT = new URL("../app/public/", import.meta.url);
const font = file("../node_modules/@fontsource-variable/geist/files/geist-latin-wght-normal.woff2").toString("base64");
const TRACKS = ["#2f5dff", "#4fc3ff", "#3fdca4", "#ffd23f", "#ff8a35", "#ff4d6d"];

/** Six tracks sweeping in from the left and up out of the top right. */
const sweep = TRACKS.map((c, i) => {
  const r = 30 + i * 46;
  const w = 320 - r;
  return `<path d="M-20 ${330 + r}H560A${r} ${r} 0 0 0 ${560 + r} 330A${w} ${w} 0 0 1 880 ${330 - w}H1240" stroke="${c}"/>`;
}).join("");
const page = (title, line) => `<!doctype html><style>
@font-face { font-family: Geist; src: url(data:font/woff2;base64,${font}); font-weight: 100 900; }
body { margin: 0; width: 1200px; height: 630px; overflow: hidden; position: relative; background: #0d1033; color: #fff; font-family: Geist; }
svg { position: absolute; inset: 0; } div { position: absolute; left: 72px; top: 52px; }
h1 { margin: 0; font-size: 96px; line-height: 1; letter-spacing: -.04em; font-weight: 800; white-space: pre-line; } p { margin: 28px 0 0; font-size: 34px; color: #c3ccf5; white-space: pre-line; }
</style><svg viewBox="0 0 1200 630" fill="none" stroke-width="47">${sweep}</svg><div><h1>${title}</h1><p>${line}</p></div>`;

const { chromium } = require("playwright");
const browser = await chromium.launch();
const p = await browser.newPage({ viewport: { width: 1200, height: 630 } });
for (const [name, title, line] of [
  ["Track.jpg", "Track", "Trains and flights, live.\nNo ads, no sign-ups."],
  ["share-train.png", "Follow\nthis train", "Live on Track"],
  ["share-flight.png", "Follow\nthis flight", "Live on Track"],
]) {
  await p.setContent(page(title, line));
  await p.evaluate(() => document.fonts.ready);
  await p.screenshot({ path: new URL(name, OUT).pathname, ...(name.endsWith("jpg") ? { quality: 90 } : {}) });
}
await browser.close();
