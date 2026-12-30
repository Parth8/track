import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
globalThis.fetch = async (u) => new Response(readFileSync(new URL(u)));
const { loadAirports } = await import("../js/airports.js");
const { byCountry, flagOf, INKS, inkOf } = await import("../js/countries.js");
await loadAirports();

test("stamps: every country people go to most has an ink of its own, and the rest have one too", () => {
  const hues = Object.values(INKS).sort((a, b) => a - b);
  assert.ok(hues.every((h, i) => !i || h - hues[i - 1] >= 4), "no two alike");
  const { countries } = JSON.parse(readFileSync(new URL("../data/airports.json", import.meta.url), "utf8"));
  assert.ok(Object.keys(INKS).every((c) => countries[c]), "all real");
  const looks = Object.keys(countries).map((c) => `${inkOf(c).h} ${inkOf(c).quiet}`);
  assert.ok(new Set(looks).size > looks.length * 0.7);
});

test("stamps: by country, most first; stations are India's; an airport nobody knows is kept", () => {
  const p = (code, kind, at) => ({ code, kind, at, name: code, n: 1 });
  const all = byCountry([p("LHR", "flight", "2026-01-01"), p("DEL", "flight", "2026-01-01"), p("SBC", "train", "2026-02-01"), p("QQQ", "flight", "2026-02-01")]);
  assert.deepEqual(all.map((c) => [c.cc, c.places.map((x) => x.code)]), [["IN", ["SBC", "DEL"]], ["", ["QQQ"]], ["GB", ["LHR"]]]);
  assert.deepEqual([flagOf("IN"), flagOf("")], ["🇮🇳", ""]);
});
