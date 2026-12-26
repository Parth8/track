import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// docs/DESIGN.md, Type and Shape: one short list of sizes, weights and corners, shared by every stylesheet.
// A screen that needs a size that isn't here is using the wrong part, not missing a size.
const FILES = ["styles.css", "platforms.css", "flavour.css", "theme.css", "plan.css", "adaptive.css"];
const RULES = {
  "font-size": /^(var\(--t-(label|foot|body|lead|title|sheet|num|head|display|hero)\)|inherit|revert|0|\d+(\.\d+)?r?em|(max|clamp)\(.*\))$/,
  "font-weight": /^(400|600|700|800|inherit|bolder|200 800)$/,
  "line-height": /^(0|1|1\.1|1\.25|1\.35|1\.5|inherit|revert|normal|\d+px|var\(.*\))$/,
  "letter-spacing": /^(-0\.03em|-0\.02em|-0\.01em|0|0\.08em|normal|inherit)$/,
};
const CORNER = /^(0|2px|4px|8px|12px|999px|50%|inherit|var\(--r-(sheet|card|nest|tag)\)|var\(--radius-sm\)|(calc|max)\(.*\))$/;

const decls = (prop) =>
  FILES.flatMap((f) => {
    const css = readFileSync(new URL(`../${f}`, import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "));
    return [...css.matchAll(new RegExp(`(?<![-\\w])${prop}\\s*:\\s*([^;{}]+)`, "g"))].map((m) => ({ at: `${f}:${css.slice(0, m.index).split("\n").length}`, value: m[1].replace(/\s*!important/, "").trim() }));
  });

for (const [prop, ok] of Object.entries(RULES))
  test(`one scale: every ${prop} is on it`, () => {
    // The drawing of the guide (.guide .t) is an illustration, in its own units
    const off = decls(prop).filter((d) => !ok.test(d.value) && !(prop === "font-size" && d.value === "6px"));
    assert.deepEqual(off.map((d) => `${d.at} ${prop}: ${d.value}`), []);
  });

test("one scale: every corner is on it", () => {
  const off = decls("border(?:-(?:top|bottom)-(?:left|right))?-radius").filter((d) => !(CORNER.test(d.value) || d.value.split(/\s+/).every((v) => CORNER.test(v))));
  assert.deepEqual(off.map((d) => `${d.at} radius: ${d.value}`), []);
});
