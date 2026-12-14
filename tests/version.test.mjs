import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("the page and the code carry the same version (a mismatch makes the app reload)", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const js = readFileSync(new URL("../js/version.js", import.meta.url), "utf8");
  const page = /name="app-version" content="([^"]+)"/.exec(html)?.[1];
  const code = /VERSION\s*=\s*"([^"]+)"/.exec(js)?.[1];
  assert.ok(page && code);
  assert.equal(page, code);
});
