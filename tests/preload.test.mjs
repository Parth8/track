// Startup: every module main.js loads statically is named in index.html, so they fetch together.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("index.html preloads exactly main.js's static import graph", () => {
  const seen = new Set(["js/main.js"]);
  for (const file of seen) {
    for (const [, path] of read(file).matchAll(/^(?:(?:import|export)\b[^;"']*?\bfrom|import)\s*["'](\.[^"']+)["']/gm)) seen.add(new URL(path, `file:///${file}`).pathname.slice(1));
  }
  seen.delete("js/main.js"); // its own script tag
  const listed = [...read("index.html").matchAll(/<link rel="modulepreload" href="([^"]+)">/g)].map((m) => m[1]);
  assert.deepEqual(listed.sort(), [...seen].sort());
});
