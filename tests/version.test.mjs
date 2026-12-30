import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

test("the page takes its version from js/version.js, the one place it's written", () => {
  assert.match(read("js/version.js"), /VERSION\s*=\s*"\d{4}\.\d{1,2}\.\d{1,2}\.\d+"/);
  assert.match(read("app/index.html"), /name="app-version" content="%VERSION%"/);
});

test("what the page, the manifest and the opener point at is there", () => {
  for (const page of ["app/index.html", "app/public/404.html", "app/public/privacy.html"])
    for (const [, f] of read(page).matchAll(/(?:href|src)="\/([\w./-]+\.\w+)"/g)) if (!f.startsWith("src/")) assert.ok(existsSync(new URL(`../app/public/${f}`, import.meta.url)), `${page}: ${f}`);
  const m = JSON.parse(read("app/public/manifest.webmanifest"));
  for (const i of [...m.icons, ...(m.screenshots || [])]) assert.ok(existsSync(new URL(`../app/public/${i.src.replace(/^\.?\//, "")}`, import.meta.url)), i.src);
});

test("the old address hands over: its page is small, and its worker only clears itself away", () => {
  assert.ok(read("index.html").length < 9000);
  assert.match(read("index.html"), /packAll\(localStorage, passes\)/);
  assert.match(read("sw.js"), /registration\.unregister\(\)/);
  assert.doesNotMatch(read("sw.js"), /addEventListener\("fetch"/);
});
