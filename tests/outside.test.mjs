// Out of your window: what a real train and a flight pass, on which side, and the moon against an almanac.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

globalThis.fetch = async (u) => new Response(readFileSync(new URL(u)));
const { moonAt, nearestCity, outside, outsideMap, placeOn, runPath, unpack } = await import("../js/outside.js");
const { greatCircle } = await import("../js/util.js");
const json = (f) => JSON.parse(readFileSync(new URL(`../${f}`, import.meta.url), "utf8"));
const map = await outsideMap();
const run = json("tests/fixtures/run-12785-running.json");
const clock = (t) => new Date(t).toLocaleTimeString("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit" });

test("window: the Kacheguda train crosses the Krishna, then the Tungabhadra by Kurnool, then the Penner", () => {
  const path = runPath(run, "KCG", "SBC");
  assert.ok(path.every((p, i) => !i || p.t >= path[i - 1].t), "time only goes forward");
  const seen = outside(path, map, "train");
  assert.deepEqual(seen.filter((x) => x.kind === "river").slice(0, 3).map((x) => x.name), ["Krishna", "Tungabhadra", "Penner"]);
  assert.ok(Math.abs(seen.find((x) => x.name === "Kurnool").t - seen.find((x) => x.name === "Tungabhadra").t) < 25 * 60000);
  assert.ok(seen.every((x, i) => x.f > 0 && x.f < 1 && (!i || x.t >= seen[i - 1].t)));
  // The same train on another day keeps the clock
  const next = runPath(run, "KCG", "SBC", new Date(path[0].t + 10 * 864e5).toISOString());
  assert.equal(next[0].t - path[0].t, 10 * 864e5);
  assert.equal(clock(next[0].t), clock(path[0].t));
});

test("window: Delhi to Leh at dawn has the sun on the right and Nun on the left", () => {
  const t0 = Date.parse("2026-12-25T01:00:00Z");
  const path = greatCircle([77.1, 28.56], [77.55, 34.14], 96).map(([lon, lat], i) => ({ lon, lat, t: t0 + (i / 96) * 78 * 60000 }));
  const seen = outside(path, map, "flight");
  assert.equal(seen.find((x) => x.kind === "sunrise").side, "right");
  const nun = seen.find((x) => x.name === "Mount Nun");
  assert.deepEqual([nun.side, nun.more], ["left", "7,135 m"]);
});

test("window: over the date line, and with no map, nothing breaks", () => {
  const path = greatCircle([-122.38, 37.62], [177.44, -17.76], 96).map(([lon, lat], i) => ({ lon, lat, t: 1.8e12 + i * 4e5 }));
  assert.ok(outside(path, map, "flight").every((x) => Number.isFinite(x.t) && x.at.every(Number.isFinite)));
  assert.ok(Array.isArray(outside(path, null, "flight")));
  assert.deepEqual(outside([], map, "train"), []);
  assert.deepEqual(unpack([7750, 1200, 10, -5]), [[77.5, 12], [77.6, 11.95]]);
});

test("window: the moon is where the almanac has it (PyEphem, from Bengaluru)", () => {
  for (const [at, alt, az, lit] of [["2026-12-24T01:28:00Z", -3.5, 298.8, 0.999], ["2026-12-30T18:00:00Z", -11.7, 94.6, 0.506], ["2027-01-05T14:00:00Z", -44.7, 244, 0.047], ["2026-08-12T17:46:00Z", -57.1, 328.2, 0]]) {
    const m = moonAt(Date.parse(at), 12.97, 77.59);
    assert.ok(Math.abs(m.alt - alt) < 0.7 && Math.abs(m.az - az) < 0.7 && Math.abs(m.lit - lit) < 0.02, `${at} ${JSON.stringify(m)}`);
  }
});

test("window: where you are, by the nearest city and how far along", () => {
  assert.equal(nearestCity(map, 78.05, 15.82).name, "Kurnool");
  const path = runPath(run, "KCG", "SBC");
  const on = placeOn(path, 78.05, 15.82);
  assert.ok(on.km < 5 && on.f > 0.2 && on.f < 0.7);
});
