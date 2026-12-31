// The camera of the 3D earth (js/space.js): sums that can go wrong without a page error.
import { test } from "node:test";
import assert from "node:assert/strict";
import { arcOf, ball, cameraAt, FAR, fit, fromMap, NEAR, paceOf, tilesFor } from "../js/space.js";

const size = { w: 390, h: 844 };
const box = { l: 44, r: 346, t: 118, b: 460 };
const mid = [195, 289];
const DEL = [77.1, 28.56], BLR = [77.7, 13.2], LHR = [-0.45, 51.47], SYD = [151.18, -33.95], SFO = [-122.38, 37.62], NAN = [177.44, -17.76];

test("space: the place looked at is where it should be, north up and east right", () => {
  const c = cameraAt({ lon: 77, lat: 20, d: 1 }, size, mid);
  const [x, y] = c.see(ball(77, 20));
  assert.ok(Math.hypot(x - mid[0], y - mid[1]) < 0.01);
  assert.ok(c.see(ball(77, 25))[1] < y && c.see(ball(82, 20))[0] > x);
  assert.equal(c.see(ball(-103, -20)), null, "the far side is hidden");
});

test("space: every route fits between the buttons and the sheet, near ones close up", () => {
  for (const pts of [[DEL, BLR], [DEL, BLR, LHR], [SFO, NAN], [DEL, DEL]]) {
    const at = pts.map((p) => ball(...p));
    const v = fit(at, size, box);
    assert.ok(v.d >= NEAR && v.d <= FAR);
    const c = cameraAt(v, size, mid);
    for (const p of at) {
      const q = c.see(p);
      assert.ok(q && q[0] >= box.l - 1 && q[0] <= box.r + 1 && q[1] >= box.t - 1 && q[1] <= box.b + 1, JSON.stringify([pts, v, q]));
    }
  }
  assert.ok(fit([DEL, BLR].map((p) => ball(...p)), size, box).d < 1);
  assert.equal(fit([SFO, SYD, LHR, DEL].map((p) => ball(...p)), size, box).d, FAR, "round the world: as far as it goes");
});

test("space: a flight's arc leaves and lands on the ground; a trip that goes nowhere is still drawn", () => {
  const { pts } = arcOf({ from: DEL, to: LHR, kind: "flight" });
  const h = pts.map((p) => Math.hypot(...p) - 1);
  assert.ok(h[0] < 0.001 && h.at(-1) < 0.001 && h[36] > 0.05);
  assert.ok(arcOf({ from: DEL, to: DEL, kind: "train" }).pts.every((p) => p.every(Number.isFinite)));
});

test("space: the four close pictures lie round the place, across the date line too", () => {
  assert.deepEqual(tilesFor({ lon: 77, lat: 20 }, { cols: 16, rows: 8 }), [10, 2]);
  assert.deepEqual(tilesFor({ lon: 179, lat: -80 }, { cols: 8, rows: 4 }), [7, 2]);
  assert.deepEqual(tilesFor({ lon: -179, lat: 89 }, { cols: 8, rows: 4 }), [7, 0]);
});

test("space: a live flight lies on the path it flew, with the plane where it is", () => {
  const stops = [{ name: "Delhi", at: DEL }, { name: "Bengaluru", at: BLR }];
  const here = [78, 21];
  const on = fromMap({ stops, done: [DEL, [77.6, 25], here], ahead: [here, BLR], position: here, fraction: 0.5 }, "flight", "Live position");
  assert.ok(on.at > 0.45 && on.at < 0.55, on.at);
  const p = arcOf(on).pts[Math.round(on.at * 72)];
  assert.ok(Math.abs(Math.atan2(p[0], p[2]) * 57.2958 - 78) < 0.4);
  const guess = fromMap({ stops, position: here, fraction: 0.5, line: [DEL, BLR] }, "flight", "Estimated position");
  assert.ok(guess.at > 0.4 && guess.at < 0.6);
  assert.equal(fromMap({ stops, position: DEL, fraction: 0, line: [DEL, BLR] }, "flight", "Waiting").at, undefined);
  assert.equal(fromMap({ stops: [], ends: stops, fraction: 1, line: [DEL, BLR] }, "flight", "Flown").at, undefined);
});

test("space: every trip gets its turn, a lifetime of them in about a minute", () => {
  const sum = (l) => l.reduce((a, b) => a + b, 0);
  assert.ok(paceOf([0.02])[0] > 1.5 && paceOf([1.5])[0] > paceOf([0.1])[0]);
  assert.ok(sum(paceOf(Array(40).fill(0.4))) < 64);
  assert.ok(paceOf(Array(300).fill(0.1)).every((s) => s >= 0.23));
});
