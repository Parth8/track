import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// docs/DESIGN.md, Lines and Depth: three weights of line, and depth from two tokens. A new one-off
// border or shadow is how two cards on the same screen end up with different edges.
const FILES = ["styles.css", "platforms.css", "flavour.css", "theme.css", "plan.css", "adaptive.css"];
const decls = (prop) =>
  FILES.flatMap((f) => {
    const css = readFileSync(new URL(`../${f}`, import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "));
    return [...css.matchAll(new RegExp(`(?<![-\\w])(?:${prop})\\s*:\\s*([^;{}]+)`, "g"))].map((m) => ({ at: `${f}:${css.slice(0, m.index).split("\n").length}`, value: m[1].replace(/\s*!important/, "").replace(/\s+/g, " ").trim() }));
  });

test("lines are 1px (an edge), 2px (a route, a ring) or 3px (a stop)", () => {
  // The two exceptions: the dotted rail ahead is as wide as the solid one behind it; an iPhone list divider is a half point
  const ok = (v) => [...v.matchAll(/(?<![\w.])([\d.]+)px/g)].every(([, n]) => ["0", "1", "2", "3"].includes(n)) || /^4px dotted/.test(v) || v === "0.5px";
  assert.deepEqual(decls("border(?:-(?:top|right|bottom|left))?(?:-width)?|outline").filter((d) => !ok(d.value)).map((d) => `${d.at} ${d.value}`), []);
});

test("depth is --shadow or --shadow-float: nothing else casts one", () => {
  // Drawn, not depth: rings (no blur), and the few lit objects named here
  const ring = /^(inset )?0 0 0 [\d.]+(px)? \S/;
  const LIT = /--(glass|glow|isl|pm)-|^inset 0 1px 0 rgba\(255, 255, 255, 0\.07\)|^0 2px 6px rgba\(0, 0, 0, 0\.25\)$|^0 0 0 3px var\(--card\), 0 4px 10px -4px/;
  const parts = (v) => v.split(/,(?![^()]*(?:\([^()]*\)[^()]*)*\))/).map((x) => x.trim());
  const off = decls("box-shadow").filter((d) => !LIT.test(d.value) && !parts(d.value).every((v) => /^(none|var\(--shadow(-float)?\))$/.test(v) || ring.test(v)));
  assert.deepEqual(off.map((d) => `${d.at} ${d.value}`), []);
});
