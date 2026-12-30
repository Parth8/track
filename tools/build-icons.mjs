// Draws the app icon and the pictures an iPhone shows while Track opens, all from js/mark.js.
//   npm run build && NODE_PATH=$(npm root -g) node tools/build-icons.mjs
// The startup pictures are the first moment of the startup screen itself (index.html), so one runs into the other.

import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { icon } from "../js/mark.js";
import { serve } from "../tests/world.mjs";

const require = createRequire(import.meta.url);
const OUT = new URL("../app/public/", import.meta.url);
/** Every iPhone and iPad since 2016: width, height, dots a point. index.html names the same files. */
export const SCREENS = [[440, 956, 3], [420, 912, 3], [402, 874, 3], [430, 932, 3], [393, 852, 3], [428, 926, 3], [390, 844, 3], [375, 812, 3], [414, 896, 3], [414, 896, 2], [414, 736, 3], [375, 667, 2], [320, 568, 2], [744, 1133, 2], [768, 1024, 2], [810, 1080, 2], [820, 1180, 2], [834, 1112, 2], [834, 1194, 2], [834, 1210, 2], [1024, 1366, 2], [1032, 1376, 2]];

if (import.meta.url === `file://${process.argv[1]}`) {
  writeFileSync(new URL("favicon.svg", OUT), icon({ round: 116, grain: false }));
  const { chromium } = require("playwright");
  const browser = await chromium.launch();
  // iOS and Android round the corners themselves; Android may cut to a circle, so there the t comes in a little
  for (const [file, size, look] of [["track-180", 180, {}], ["track-192", 192, { round: 116 }], ["track-512", 512, { round: 116 }], ["track-maskable-512", 512, { small: 0.86 }]]) {
    const page = await browser.newPage({ viewport: { width: size, height: size } });
    await page.setContent(`<body style="margin:0">${icon(look).replace("<svg ", `<svg width="${size}" height="${size}" style="display:block" `)}`);
    await page.screenshot({ path: new URL(`icons/${file}.png`, OUT).pathname, omitBackground: true });
    await page.close();
  }
  mkdirSync(new URL("startup/", OUT), { recursive: true });
  const site = await serve();
  for (const [width, height, deviceScaleFactor] of SCREENS) {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor });
    await page.route(/assets\/|theme\.js/, (r) => r.abort()); // the startup screen alone, at its first moment
    await page.goto(site.url);
    await page.addStyleTag({ content: "#splash,#splash *{animation:none!important}#splash .s-fly,#splash .s-word{display:none}" });
    await page.screenshot({ path: new URL(`startup/${width}x${height}@${deviceScaleFactor}.jpg`, OUT).pathname, quality: 86 });
    await page.close();
  }
  site.close();
  await browser.close();
}
