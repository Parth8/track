// Builds data/world.json: the land and country borders for the journey planner's map, small
// enough to ship with the app so the map draws with no signal.
//
// Source: world-atlas (npm, ISC licence; the shapes are Natural Earth 1:50m, public domain).
// It's needed only to run this, never shipped or vendored:
//
//   mkdir /tmp/world && cd /tmp/world && npm i world-atlas topojson-client
//   node /path/to/track/tools/build-world.mjs          (run from that folder)
//
// Output: { unit, land: [ring, ...], borders: [line, ...] }, each ring or line a flat list of whole
// fortieths of a degree, the first point as is and every later one as the step from the one before:
//   [lon0, lat0, dLon1, dLat1, dLon2, dLat2, ...]     (divide by 40 for degrees)
// Rings are open (the last point joins the first). Tiny islands, Antarctica and border stubs shorter
// than the map can show are left out. js/plan-map.js decodes this (decodeWorld).

import { createRequire } from "node:module";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const require = createRequire(join(process.cwd(), "noop.js"));
const topojson = require("topojson-client");
const atlas = (name) => JSON.parse(readFileSync(require.resolve(`world-atlas/${name}`), "utf8"));

const UNIT = 40; // stored units per degree
const MIN_AREA = 0.15; // square degrees: smaller islands are dots at any zoom the land is drawn at
const MIN_BORDER = 0.3; // degrees of length

const q = ([lon, lat]) => [Math.round(lon * UNIT), Math.round(lat * UNIT)];

/** Rounded, without repeated points (or the closing repeat for rings). */
function clean(points, ring) {
  const out = [];
  for (const p of points.map(q)) {
    const last = out.at(-1);
    if (!last || last[0] !== p[0] || last[1] !== p[1]) out.push(p);
  }
  if (ring && out.length > 1 && out[0][0] === out.at(-1)[0] && out[0][1] === out.at(-1)[1]) out.pop();
  // Across the date line (Chukotka, Fiji) keep going past 180° rather than jumping back to -180°,
  // which would draw a line across the whole world. The map draws the overhang again at the far edge.
  let shift = 0;
  for (let i = 1; i < out.length; i++) {
    const step = out[i][0] + shift - out[i - 1][0];
    if (step > 180 * UNIT) shift -= 360 * UNIT;
    else if (step < -180 * UNIT) shift += 360 * UNIT;
    out[i] = [out[i][0] + shift, out[i][1]];
  }
  const mean = out.reduce((s, p) => s + p[0], 0) / out.length;
  if (Math.abs(mean) > 180 * UNIT) for (const p of out) p[0] -= Math.sign(mean) * 360 * UNIT;
  // Drop points that sit on the straight line between their neighbours: they draw nothing.
  for (let i = out.length - 2; i >= 1; i--) {
    const [a, b, c] = [out[i - 1], out[i], out[i + 1]];
    if ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) === 0) out.splice(i, 1);
  }
  return out;
}

/** Points that move a line by less than this don't earn their bytes (Douglas-Peucker), in stored units. */
const SLACK = 2.4; // 0.06 of a degree, about 6 km
function simplify(pts) {
  const keep = new Set([0, pts.length - 1]);
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [i, j] = stack.pop();
    const [ax, ay] = pts[i];
    const [dx, dy] = [pts[j][0] - ax, pts[j][1] - ay];
    const len = Math.hypot(dx, dy);
    let [far, at] = [SLACK, -1];
    for (let k = i + 1; k < j; k++) {
      const d = len ? Math.abs((pts[k][0] - ax) * dy - (pts[k][1] - ay) * dx) / len : Math.hypot(pts[k][0] - ax, pts[k][1] - ay);
      if (d > far) [far, at] = [d, k];
    }
    if (at > 0) (keep.add(at), stack.push([i, at], [at, j]));
  }
  return pts.filter((_, i) => keep.has(i));
}

const area = (r) => Math.abs(r.reduce((s, p, i) => s + p[0] * r[(i + 1) % r.length][1] - r[(i + 1) % r.length][0] * p[1], 0) / 2) / UNIT ** 2;
const length = (l) => l.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - l[i][0], p[1] - l[i][1]), 0) / UNIT;

function encode(points) {
  const flat = [points[0][0], points[0][1]];
  for (let i = 1; i < points.length; i++) flat.push(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
  return flat;
}

const landTopo = atlas("land-50m.json");
const land = topojson.feature(landTopo, landTopo.objects.land);
const polygons = land.type === "FeatureCollection" ? land.features.flatMap((f) => f.geometry.coordinates) : land.geometry.coordinates;
const rings = polygons
  .flat()
  .map((r) => simplify(clean(r, true)))
  .filter((r) => r.length >= 4 && area(r) >= MIN_AREA && Math.max(...r.map((p) => p[1])) > -60 * UNIT);

const countries = atlas("countries-50m.json");
const mesh = topojson.mesh(countries, countries.objects.countries, (a, b) => a !== b);
const borders = mesh.coordinates.map((l) => simplify(clean(l, false))).filter((l) => l.length >= 2 && length(l) >= MIN_BORDER);

const out = JSON.stringify({ unit: UNIT, land: rings.map(encode), borders: borders.map(encode) });
writeFileSync(new URL("../data/world.json", import.meta.url), out + "\n");
const pts = (list) => list.reduce((s, l) => s + l.length, 0);
console.log(`data/world.json: ${rings.length} rings (${pts(rings)} points), ${borders.length} borders (${pts(borders)} points), ${(out.length / 1024).toFixed(1)} KB`);
