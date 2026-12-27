// The journey map's pure helpers: node --test tests/plan-map.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { project, wobble, arc, fitView, nudge, stillCrowded, pillLabel, decodeWorld } from "../js/plan-map.js";

const near = (a, b, eps = 1e-9, msg) => assert.ok(Math.abs(a - b) <= eps, `${msg ?? ""} ${a} ≉ ${b}`);
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** Distance from p to the straight line through a and b. */
const offLine = (p, a, b) => Math.abs((b[0] - a[0]) * (a[1] - p[1]) - (a[0] - p[0]) * (b[1] - a[1])) / dist(a, b);

test("project: Web Mercator onto 0..1, north up", () => {
  assert.deepEqual(project(0, 0), [0.5, 0.5]);
  near(project(-180, 0)[0], 0);
  near(project(180, 0)[0], 1);
  near(project(0, 85.0511287798)[1], 0, 1e-9, "the top edge");
  near(project(0, -85.0511287798)[1], 1, 1e-9, "the bottom edge");
  assert.ok(project(77.6, 28.6)[1] < project(77.6, 12.9)[1], "Delhi is above Bengaluru");
  // Mercator stretches north-south away from the equator, never squashes
  const [x0, y0] = project(10, 60);
  const [x1, y1] = project(11, 61);
  assert.ok(Math.abs(y1 - y0) > Math.abs(x1 - x0));
  // Poles are clamped, not infinite
  assert.ok(Number.isFinite(project(0, 90)[1]) && Number.isFinite(project(0, -90)[1]));
  near(project(0, 90)[1], 0);
});

test("wobble: the same line and seed always give the same ink", () => {
  const line = [
    [10, 10],
    [310, 90],
  ];
  const a = wobble(line, "t1");
  const b = wobble(line, "t1");
  assert.deepEqual(a, b);
  assert.notDeepEqual(wobble(line, "t2"), a, "another leg wobbles differently");
  assert.ok(a.length > 20, "resampled into many short steps");
});

test("wobble: ends stay put, the line stays close to where it was", () => {
  const line = [
    [0, 0],
    [400, 0],
  ];
  const w = wobble(line, 42);
  assert.deepEqual(w[0], [0, 0]);
  assert.deepEqual(w.at(-1), [400, 0]);
  const worst = Math.max(...w.map((p) => Math.abs(p[1])));
  assert.ok(worst > 0.3, `it does wobble (${worst})`);
  assert.ok(worst < 4, `but only slightly (${worst})`);
  // Points still run start to finish
  for (let i = 1; i < w.length; i++) assert.ok(w[i][0] > w[i - 1][0]);
});

test("wobble: a short line barely moves; odd input is handled", () => {
  const w = wobble(
    [
      [0, 0],
      [12, 0],
    ],
    "x"
  );
  assert.ok(Math.max(...w.map((p) => Math.abs(p[1]))) < 0.4);
  assert.deepEqual(wobble([[5, 5]], 1), [[5, 5]]);
  assert.deepEqual(wobble([], 1), []);
  assert.deepEqual(
    wobble(
      [
        [3, 3],
        [3, 3],
      ],
      1
    ),
    [
      [3, 3],
      [3, 3],
    ]
  );
  assert.ok(wobble([[0, 0], [NaN, 1], [100, 0]], 1).every((p) => Number.isFinite(p[0]) && Number.isFinite(p[1])));
});

test("arc: a gentle curve from a to b, bowing toward the nearer pole", () => {
  const del = project(77.1, 28.56);
  const dxb = project(55.37, 25.25);
  const pts = arc(del, dxb);
  assert.deepEqual(pts[0], del);
  assert.deepEqual(pts.at(-1), dxb);
  const mid = pts[Math.floor(pts.length / 2)];
  const sag = offLine(mid, del, dxb) / dist(del, dxb);
  assert.ok(sag > 0.05 && sag < 0.15, `gentle: ${sag}`);
  const chordMidY = (del[1] + dxb[1]) / 2;
  assert.ok(mid[1] < chordMidY, "north of the straight line in the northern hemisphere");
  // Southern hemisphere: bows south
  const syd = project(151.2, -33.9);
  const jnb = project(28.2, -26.1);
  const s = arc(syd, jnb);
  assert.ok(s[Math.floor(s.length / 2)][1] > (syd[1] + jnb[1]) / 2, "south of the line down under");
  // The same both ways round (drawn from either end, the same curve)
  const back = arc(dxb, del).reverse();
  pts.forEach((p, i) => near(dist(p, back[i]), 0, 1e-12));
  // A zero-length flight is just its two ends
  assert.equal(arc(del, del).length, 2);
});

test("fitView: frames the bounds inside the padding", () => {
  const a = project(77.5, 13);
  const b = project(78.5, 17.4);
  const bounds = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])];
  const [w, h] = [390, 300];
  const pad = { top: 40, right: 30, bottom: 50, left: 30 };
  const v = fitView(bounds, w, h, pad);
  const screen = ([x, y]) => [(x - v.x) * v.k + w / 2, (y - v.y) * v.k + h / 2];
  const [s0, s1] = [screen([bounds[0], bounds[1]]), screen([bounds[2], bounds[3]])];
  assert.ok(s0[0] >= pad.left - 1e-6 && s1[0] <= w - pad.right + 1e-6, "inside left and right");
  assert.ok(s0[1] >= pad.top - 1e-6 && s1[1] <= h - pad.bottom + 1e-6, "inside top and bottom");
  // It's tight on the constraining side: the taller-than-wide box fills the height
  near(s1[1] - s0[1], h - pad.top - pad.bottom, 1e-6);
  // Centred in the padded box
  near((s0[0] + s1[0]) / 2, pad.left + (w - pad.left - pad.right) / 2, 1e-6);
  near((s0[1] + s1[1]) / 2, pad.top + (h - pad.top - pad.bottom) / 2, 1e-6);
  // A number pads all four sides
  const even = fitView(bounds, w, h, 20);
  assert.ok(even.k > v.k);
});

test("fitView: never past the whole world, never closer than a few km", () => {
  const world = fitView([0, 0, 1, 1], 390, 300, 0);
  assert.equal(world.k, 390, "the world's width fits the map's width at most");
  const p = project(77.59, 12.97);
  const one = fitView([p[0], p[1], p[0], p[1]], 390, 300, 30);
  const metresAcross = (390 / one.k) * 40075016.686 * Math.cos((12.97 * Math.PI) / 180);
  assert.ok(metresAcross >= 3999 && metresAcross < 4100, `one place: about 4 km across (${metresAcross})`);
  near(one.x, p[0], 1e-12);
});

test("nudge: overlapping pills move apart, others stay", () => {
  const boxes = [
    { x: 100, y: 100, w: 90, h: 24 },
    { x: 110, y: 104, w: 90, h: 24 },
    { x: 300, y: 300, w: 90, h: 24 },
  ];
  const out = nudge(boxes, 4);
  const [a, b, c] = out;
  assert.ok(Math.abs(a.y - b.y) >= 24 + 4 - 1e-9 || Math.abs(a.x - b.x) >= 90 + 4 - 1e-9, "no longer overlapping");
  assert.ok(a.y < b.y, "the upper one goes up");
  assert.deepEqual(c, boxes[2]);
  assert.deepEqual(boxes[0], { x: 100, y: 100, w: 90, h: 24 }, "input untouched");
  assert.deepEqual(nudge(boxes), nudge(boxes), "deterministic");
});

test("pillLabel: what a screen reader hears", () => {
  const leg = { mode: "train", from: { name: "Kacheguda" }, to: { name: "Yesvantpur" }, label: "20703 · 5:45 AM", state: "next" };
  assert.equal(pillLabel(leg), "Train 20703, Kacheguda to Yesvantpur, 5:45 AM");
  assert.equal(pillLabel({ ...leg, state: "done" }), "Train 20703, Kacheguda to Yesvantpur, 5:45 AM, done");
  assert.equal(pillLabel({ ...leg, mode: "flight", label: "6E 2131 · 4:30 PM", state: "now" }), "Flight 6E 2131, Kacheguda to Yesvantpur, 4:30 PM, under way");
  assert.equal(pillLabel({ mode: "walk", from: { name: "Gate 4" }, to: { name: "Metro" } }), "Walk, Gate 4 to Metro");
  assert.equal(pillLabel({ mode: "hovercraft", label: "Solent" }), "Leg Solent");
});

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

test("nudge with the map's edge: pills pushed apart stay apart once kept on the map", () => {
  // Two pills side by side near the right edge (map 300 wide): pushing one off the edge and then
  // pulling it back would put it on the other again; separating inside the edge keeps them apart
  const keep = (b) => ((b.x = Math.min(Math.max(b.x, b.w / 2 + 7), 300 - b.w / 2 - 7)), b);
  const boxes = [
    { x: 220, y: 100, w: 140, h: 24 },
    { x: 240, y: 104, w: 140, h: 24 },
  ];
  const out = nudge(boxes, 4, 40, keep);
  assert.equal(stillCrowded(out), -1, "no two pills overlap");
  for (const b of out) assert.ok(b.x + b.w / 2 <= 293.01, "and both stay on the map");
});

test("stillCrowded: finds a pair that still overlaps, the later one; fixed boxes alone don't count", () => {
  assert.equal(stillCrowded([{ x: 0, y: 0, w: 50, h: 20 }, { x: 10, y: 5, w: 50, h: 20 }]), 1);
  assert.equal(stillCrowded([{ x: 0, y: 0, w: 50, h: 20 }, { x: 100, y: 0, w: 50, h: 20 }]), -1);
  assert.equal(stillCrowded([{ x: 0, y: 0, w: 50, h: 20, fixed: true }, { x: 5, y: 0, w: 50, h: 20, fixed: true }]), -1);
  assert.equal(stillCrowded([{ x: 0, y: 0, w: 50, h: 20 }, { x: 5, y: 0, w: 12, h: 12, fixed: true }]), 0, "a pill on a place: the pill");
});
