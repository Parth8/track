// Dark by choice and dark because the phone is dark are the same dark. Each rule for one has its twin
// for the other: without it, "Device" at night shows a light screen's colour on a dark one.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const FILES = ["styles", "platforms", "flavour", "theme", "plan", "adaptive"];

/** Every plain rule of a sheet: [its @media, its selector, its declarations]. Fails on a stray brace. */
function rules(css, name) {
  const s = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const out = [];
  const open = [];
  let start = 0;
  for (const m of s.matchAll(/[{}]/g)) {
    const text = s.slice(start, m.index);
    if (m[0] === "{") open.push(text.slice(text.lastIndexOf(";") + 1).trim().replace(/\s+/g, " "));
    else {
      assert.ok(open.length, `${name}.css has a } too many near: ${text.trim().slice(0, 60)}`);
      const sel = open.pop();
      if (text.trim()) out.push([open.join(" "), sel, text.trim().replace(/\s+/g, " ")]);
    }
    start = m.index + 1;
  }
  assert.equal(open.length, 0, `${name}.css leaves a { open: ${open.at(-1)}`);
  return out;
}

test("dark: every rule for a chosen dark is there for the phone's own dark too", () => {
  const all = FILES.flatMap((f) => rules(readFileSync(new URL(`../${f}.css`, import.meta.url), "utf8"), f));
  const split = (sel) => sel.split(/,(?![^(]*\))/).map((x) => x.trim());
  const key = (sel) => sel.replace(/:not\(\[data-theme="(light|dark)"\]\)|\[data-theme="(dark|auto)"\]/g, "§").replace(/§+/g, "§");
  const lines = (body) => body.split(";").map((x) => x.trim()).filter(Boolean);
  const auto = new Map();
  for (const [at, sel, body] of all) if (/prefers-color-scheme: ?dark/.test(at)) for (const x of split(sel)) auto.set(key(x), [...(auto.get(key(x)) || []), ...lines(body)]);
  const alone = [];
  for (const [, sel, body] of all)
    for (const x of split(sel))
      if (/(?<!not\()\[data-theme="dark"\]/.test(x)) {
        const missing = lines(body).filter((d) => !auto.get(key(x))?.includes(d));
        if (missing.length) alone.push(`${x} { ${missing.join("; ").slice(0, 120)}`);
      }
  assert.deepEqual(alone, []);
});
