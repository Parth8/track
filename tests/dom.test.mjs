// The browser's own append() and replaceChildren() write a missing part as the word "null". put() and
// h() skip it. So a part that may be missing never goes straight to the browser's own.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

const DIR = new URL("../js/", import.meta.url);

/** The call's arguments as written, with everything inside brackets, strings and comments blanked. */
function args(src, from) {
  const out = [""];
  let depth = 0;
  for (let i = from; i < src.length; i++) {
    const c = src[i];
    if (src.startsWith("//", i)) i = src.indexOf("\n", i);
    else if (src.startsWith("/*", i)) i = src.indexOf("*/", i) + 1;
    else if (c === '"' || c === "'" || c === "`") {
      const at = i;
      for (i++; src[i] !== c; i++) if (src[i] === "\\") i++;
      if (!depth) out[out.length - 1] += i === at + 1 ? '""' : '"…"';
    } else if ("([{".includes(c)) depth++;
    else if (")]}".includes(c)) {
      if (!depth--) return out;
    } else if (!depth) c === "," ? out.push("") : (out[out.length - 1] += c);
  }
  return out;
}

test('dom: nothing that may be missing is handed to the browser to write as "null"', () => {
  const found = [];
  for (const f of readdirSync(DIR).filter((x) => x.endsWith(".js"))) {
    const src = readFileSync(new URL(f, DIR), "utf8");
    for (const m of src.matchAll(/\.(append|prepend|replaceChildren|before|after|replaceWith)\(/g))
      for (const a of args(src, m.index + m[0].length))
        if (/&&|(\?|:)\s*(null|false|undefined)\b/.test(a)) found.push(`${f}:${src.slice(0, m.index).split("\n").length} ${m[1]}(${a.trim().replace(/\s+/g, " ").slice(0, 80)})`);
  }
  assert.deepEqual(found, []);
});
