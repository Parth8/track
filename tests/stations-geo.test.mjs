// Every station a train trip can start or end at should be on the map from the day it's saved.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const json = (f) => JSON.parse(readFileSync(new URL(`../${f}`, import.meta.url), "utf8"));
const store = new Map();
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => void store.set(k, String(v)), removeItem: (k) => void store.delete(k) };
globalThis.fetch = async (u) => new Response(readFileSync(new URL(u)));
const { rememberStations, stationGeo } = await import("../js/plans.js");
const { tripRoutes } = await import("../js/places.js");
const geo = json("data/station-geo.json");
const km = (a, b) => Math.hypot(a[0] - b[0], (a[1] - b[1]) * Math.cos((a[0] * Math.PI) / 180)) * 111.2;

test("stations: nearly all placed, all in or near India, and where a real run says they are", () => {
  const all = json("data/stations.json");
  assert.ok(all.filter(([c]) => geo[c]).length / all.length > 0.94);
  assert.ok(Object.values(geo).every(([lat, lon]) => lat > 6 && lat < 37.5 && lon > 60 && lon < 98));
  const seen = json("tests/fixtures/run-12785-running.json").stops.filter((s) => Number.isFinite(s.lat) && geo[s.code]);
  assert.ok(seen.length > 90);
  for (const s of seen) assert.ok(km(geo[s.code], [s.lat, s.lon]) < 3, s.code);
});

test("stations: a trip typed in by hand is drawn, one learned here too, and the rest say which place", async () => {
  const t = (a, b) => ({ kind: "train", no: "12951", from: { code: a, name: a }, to: { code: b, name: b }, dep: "2026-11-05T10:00:00Z" });
  rememberStations([{ code: "ZZQ", lat: 20, lon: 77 }]);
  const { routes, missing, unknown } = await tripRoutes([t("MMCT", "NDLS"), t("ZZQ", "SBC"), t("NDLS", "NOPE")]);
  assert.deepEqual([routes.length, missing, unknown], [2, 1, ["NOPE"]]);
  assert.ok(km([routes[0].from[1], routes[0].from[0]], [18.97, 72.82]) < 3);
  assert.deepEqual(Object.keys(JSON.parse(store.get("station-geo"))), ["ZZQ"], "only what was learned is kept on the phone");
  assert.equal(stationGeo().toString, geo.toString);
});
