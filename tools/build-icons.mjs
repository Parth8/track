// Draws the app icon in every size the site needs, from Track's one mark: six tracks climbing one bend.
//   NODE_PATH=$(npm root -g) node tools/build-icons.mjs
// The same shape is drawn in the app by TrackMark (app/src/components/app/bands.tsx).

import { writeFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const TRACKS = ["#2f5dff", "#4fc3ff", "#3fdca4", "#ffd23f", "#ff8a35", "#ff4d6d"];

/** full: fill the whole square (iOS and Android round the corners themselves). */
export function mark({ full = false } = {}) {
  const paths = TRACKS.map((c, i) => {
    const r = 4 + i * 5;
    const w = 33 - r;
    return `<path d="M-4 ${32 + r}H15.5A${r} ${r} 0 0 0 ${15.5 + r} 32A${w} ${w} 0 0 1 48.5 ${32 - w}H68" stroke="${c}"/>`;
  }).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><clipPath id="c"><rect width="64" height="64" rx="${full ? 0 : 15}"/></clipPath><g clip-path="url(#c)"><rect width="64" height="64" fill="#0d1033"/><g fill="none" stroke-width="5.2">${paths}</g></g></svg>`;
}

const OUT = new URL("../app/public/", import.meta.url);
const pngs = {
  "icons/apple-touch-icon.png": [180, mark({ full: true })],
  "icons/icon-192.png": [192, mark()],
  "icons/icon-512.png": [512, mark()],
  "icons/icon-maskable-512.png": [512, mark({ full: true })], // the tracks run edge to edge, so any crop works
};

writeFileSync(new URL("favicon.svg", OUT), mark());
const { chromium } = require("playwright");
const browser = await chromium.launch();
for (const [file, [size, svg]] of Object.entries(pngs)) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(`<body style="margin:0">${svg.replace("<svg ", `<svg width="${size}" height="${size}" style="display:block" `)}`);
  await page.screenshot({ path: new URL(file, OUT).pathname, omitBackground: true });
  await page.close();
}
await browser.close();
