// The five stylesheets load one after another. When the same selector sets the same property again
// further on, the first one is dead text that looks alive: someone edits it and nothing changes, or
// removes the second and an old look comes back. So each property of a selector is set in one place.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const FILES = ["styles", "platforms", "flavour", "theme", "plan", "adaptive"];
// A newer value after a plain one is a fallback for older browsers, not a mistake
const NEWER = /dvh|svh|lvh|color-mix|light-dark|-webkit-|env\(|min\(|max\(|clamp\(|linear\(/;

/** Every rule in order: { file, ctx, selectors, decls }. Skips keyframes and font faces. */
function rules(css, file) {
  const out = [];
  const src = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const walk = (from, to, ctx) => {
    let i = from;
    while (i < to) {
      const open = src.indexOf("{", i);
      if (open < 0 || open >= to) return;
      let depth = 1;
      let k = open + 1;
      for (; depth; k++) depth += src[k] === "{" ? 1 : src[k] === "}" ? -1 : 0;
      const head = src.slice(i, open).split(";").pop().trim().replace(/\s+/g, " ");
      if (/^@(media|supports)/.test(head)) walk(open + 1, k - 1, `${ctx}|${head}`);
      else if (!head.startsWith("@")) out.push({ file, ctx, selectors: list(head, ","), decls: list(src.slice(open + 1, k - 1), ";").filter((d) => d.includes(":")) });
      i = k;
    }
  };
  walk(0, src.length, "");
  return out;
}

function list(text, sep) {
  const out = [""];
  let depth = 0;
  for (const c of text) {
    depth += "([".includes(c) ? 1 : ")]".includes(c) ? -1 : 0;
    if (c === sep && !depth) out.push("");
    else out[out.length - 1] += c;
  }
  return out.map((s) => s.trim()).filter(Boolean);
}

test("no selector sets the same property twice, in any stylesheet", () => {
  const all = FILES.flatMap((f) => rules(readFileSync(new URL(`../${f}.css`, import.meta.url), "utf8"), f));
  assert.ok(all.length > 2000);
  const later = new Map();
  const dead = [];
  for (const r of all.reverse()) {
    const keys = r.selectors.map((s) => `${r.ctx} ${s}`);
    const mine = [];
    for (const d of r.decls) {
      const prop = d.slice(0, d.indexOf(":")).trim();
      const loud = d.includes("!important");
      if (keys.every((k) => later.get(k)?.has(`!${prop}`) || (!loud && later.get(k)?.has(prop)))) dead.push(`${r.file}.css ${r.selectors[0]} { ${d} }`);
      else if (!NEWER.test(d)) mine.push(loud ? `!${prop}` : prop);
    }
    for (const k of keys) later.set(k, new Set([...(later.get(k) || []), ...mine]));
  }
  assert.deepEqual(dead, []);
});
