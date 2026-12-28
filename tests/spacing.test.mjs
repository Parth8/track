import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// docs/DESIGN.md, Layout and spacing: a 4px grid, with 1, 2 and 6 for the inside of small parts.
const FILES = ["tokens.css", "styles.css", "platforms.css", "flavour.css", "theme.css", "plan.css", "adaptive.css"];

test("spacing: every padding, gap and margin sits on the grid", () => {
  const off = [];
  for (const f of FILES) {
    const css = readFileSync(new URL(`../${f}`, import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "));
    for (const m of css.matchAll(/(?<![-\w])((?:padding|margin)(?:-\w+)*|(?:row-|column-)?gap)\s*:\s*([^;{}]+)/g)) {
      if (/calc|env\(/.test(m[2])) continue;
      for (const [, v] of m[2].matchAll(/(?<![\w.-])(\d+(?:\.\d+)?)px/g))
        if (![1, 2, 6].includes(+v) && +v % 4) off.push(`${f}:${css.slice(0, m.index).split("\n").length} ${m[0].trim()}`);
    }
  }
  assert.deepEqual(off, []);
});
