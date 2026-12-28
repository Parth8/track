// tokens.css is the only place a value of the design is defined. A one-off typed into a rule is how an app
// ends up with 53 shadows; each of these fails on the first one. docs/DESIGN.md, Tokens.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const FILES = ["styles", "platforms", "flavour", "theme", "plan", "adaptive"];
const read = (f) => readFileSync(new URL(`../${f}.css`, import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "));
const SHEETS = FILES.map((f) => [f, read(f)]);
const TOKENS = read("tokens");
const decls = (prop) =>
  SHEETS.flatMap(([f, css]) =>
    [...css.matchAll(new RegExp(`(?<=[{;\\s])(${prop})\\s*:\\s*([^;{}]+)`, "g"))].map((m) => ({
      at: `${f}.css:${css.slice(0, m.index).split("\n").length}`,
      prop: m[1],
      value: m[2].replace(/\s*!important/, "").replace(/\s+/g, " ").trim(),
    }))
  );
const off = (prop, ok) => decls(prop).filter((d) => !ok(d.value, d)).map((d) => `${d.at} ${d.prop}: ${d.value}`);

test("tokens: no raw colour in a rule", () => {
  // A mask's black is not a colour; the pass's notch shadow and the glass of each platform are drawn light
  assert.deepEqual(off("[\\w-]+", (v, d) => /mask|^--(glass|pm|glow|pass)|^filter$/.test(d.prop) || !/#[0-9a-f]{3,8}\b|\brgba?\(|\bhsla?\(/i.test(v)), []);
});

test("tokens: a line is a named line, and only its colour changes with state", () => {
  assert.deepEqual(off("border(?:-(?:top|right|bottom|left))?|outline", (v) => /^(0|none|var\(--bd-[a-z-]+\)|1px solid (transparent|currentColor|color-mix\(in srgb, currentColor .*\)))$/.test(v)), []);
});

test("tokens: a corner is a named corner", () => {
  const one = /^(0|50%|inherit|var\(--r-(bar|tag|nest|card|sheet|pill)\)|calc\(var\(--(h-icon|al)\).*\))$/;
  assert.deepEqual(off("border(?:-(?:top|bottom)-(?:left|right))?-radius", (v) => one.test(v) || v.split(" ").every((x) => one.test(x))), []);
});

test("tokens: depth has a name, and a ring drawn with a shadow has no blur", () => {
  const LIT = /--(glass|glow|pm)-/;
  const parts = (v) => v.split(/,(?![^()]*(?:\([^()]*\)[^()]*)*\))/).map((x) => x.trim());
  assert.deepEqual(off("box-shadow", (v) => LIT.test(v) || parts(v).every((x) => /^(none|(inset )?var\(--shadow(-[a-z]+)?\)|(inset )?0 0 0 [\d.]+(px)? \S.*)$/.test(x))), []);
});

test("tokens: a movement lasts a named time, with a named ease", () => {
  // Three slow scenes (clouds, a plane's bob, the pass's glide) and a finished gesture set their own
  const scene = /drift|bob|passGlide|^0\.001ms$|1\.4s/;
  assert.deepEqual(off("(?:transition|animation)", (v) => scene.test(v) || !/(?<![\w-])[\d.]*[1-9]m?s\b|cubic-bezier|(?<![\w-])ease(-in|-out)*(?![\w-])/.test(v)), []);
});

test("tokens: an icon is 12, 16, 20 or 24, in one weight", () => {
  const bad = [];
  for (const [f, css] of SHEETS)
    for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      if (!m[1].split(/,(?![^(]*\))/).some((s) => /\bsvg$|\.ic$/.test(s.trim()))) continue;
      const at = `${f}.css:${css.slice(0, m.index).split("\n").length} ${m[1].trim().replace(/\s+/g, " ").slice(0, 80)}`;
      for (const w of m[2].matchAll(/(?<=[{;\s]|^)(?:width|height):\s*([\d.]+)px/g)) if (+w[1] <= 30 && !/loader/.test(m[1])) bad.push(`${at} ${w[0].trim()}`);
      if (/stroke-width:(?! var\(--ic-line\))/.test(m[2])) bad.push(`${at} stroke-width`);
    }
  assert.deepEqual(bad, []);
});

test("tokens: every one that is used is defined, and every one that is defined is used", () => {
  const js = ["icons", "loader", "map", "charts", "plan-map", "marks", "main"].map((f) => readFileSync(new URL(`../js/${f}.js`, import.meta.url), "utf8")).join("\n");
  const all = [TOKENS, ...SHEETS.map(([, c]) => c)].join("\n");
  const defined = new Set([...TOKENS.matchAll(/^\s*(--[\w-]+):/gm)].map((m) => m[1]));
  const used = new Set([...`${all}\n${js}`.matchAll(/var\(\s*(--[\w-]+)|"(--[\w-]+)"/g)].map((m) => m[1] || m[2]));
  assert.deepEqual([...defined].filter((t) => !used.has(t)), [], "defined, never used");
  const anywhere = new Set([...all.matchAll(/(?<=[{;\s])(--[\w-]+)\s*:/g)].map((m) => m[1]));
  const setInJs = /--(i|k|d|w|p|x|y|s|al|pct|n|r|h|deg|a|b|t|tilt)$/;
  const missing = [...all.matchAll(/var\(\s*(--[\w-]+)\s*\)/g)].map((m) => m[1]).filter((t) => !anywhere.has(t) && !setInJs.test(t));
  assert.deepEqual([...new Set(missing)], [], "used, never defined");
});

test("dark is one thing: data-theme, set before the first paint", () => {
  // A media query beside it would be a second dark to keep in step (js/theme.js already follows the phone)
  for (const [f, css] of SHEETS) assert.doesNotMatch(css, /prefers-color-scheme/, `${f}.css`);
  const theme = readFileSync(new URL("../js/theme.js", import.meta.url), "utf8");
  assert.match(theme, /prefers-color-scheme: dark/);
  assert.match(theme, /dataset\.theme/);
});

test("every sheet closes what it opens", () => {
  for (const [f, css] of [["tokens", TOKENS], ...SHEETS]) assert.equal(css.split("{").length, css.split("}").length, `${f}.css`);
});
