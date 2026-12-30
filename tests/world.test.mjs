// The land and borders the globe is drawn from.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { decodeWorld } from "../js/world.js";

test("data/world.json: small, and decodes to sensible land and borders", () => {
  const raw = readFileSync(new URL("../data/world.json", import.meta.url), "utf8");
  assert.ok(raw.length < 150 * 1024, `${raw.length} bytes`);
  const { land, borders } = decodeWorld(JSON.parse(raw));
  assert.ok(land.length > 50 && borders.length > 50);
  for (const line of [...land, ...borders]) {
    line.forEach(([lon, lat], i) => {
      // Chukotka and Fiji run on past 180° (no line ever jumps back across the world)
      assert.ok(lon >= -195 && lon <= 195 && lat >= -90 && lat <= 84, `${lon},${lat}`);
      assert.ok(Math.abs(lon * 40 - Math.round(lon * 40)) < 1e-6, "a fortieth of a degree");
      if (i) assert.ok(Math.abs(lon - line[i - 1][0]) < 180, "no jump across the date line");
    });
    // ...and rings close without one either
    assert.ok(Math.abs(line[0][0] - line.at(-1)[0]) < 180);
  }
  // India's outline passes near Kanyakumari (8.1°N 77.5°E), its southern tip
  const tip = land.some((r) => r.some(([lon, lat]) => Math.abs(lon - 77.5) < 0.8 && Math.abs(lat - 8.1) < 0.8));
  assert.ok(tip, "India's southern tip");
  assert.deepEqual(decodeWorld({ unit: 40, land: [[40, 80, 20, -20, 0, 40]], borders: "nope" }), { land: [[[1, 2], [1.5, 1.5], [1.5, 2.5]]], borders: [] });
  assert.deepEqual(decodeWorld({ land: [[10, 20, 5, -5]] }).land, [[[1, 2], [1.5, 1.5]]], "a copy saved before the file named its unit");
  assert.deepEqual(decodeWorld(null), { land: [], borders: [] });
});
