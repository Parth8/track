// Out of your window: the rivers a train or a plane crosses, the cities, peaks and lakes that pass on
// each side, and the sun and the moon, each with about when. Worked out on the phone from a bundled map
// (data/window.json, tools/build-window.py), so it's there with no signal. The path is the one Track
// knows: a train's own stations, a flight's real track so far and the direct way on.

import { sunOnTrip } from "./sun.js";
import { bearing } from "./util.js";

const R = Math.PI / 180;
const MIN = 60000;
let load = null;
/** The map, once. Null with no signal and no copy. */
export const outsideMap = () =>
  (load ||= fetch(new URL("../data/window.json", import.meta.url))
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`window ${r.status}`))))
    .then((m) => ({ ...m, rivers: m.rivers.map(([name, d]) => ({ name, pts: unpack(d) })) }))
    .catch(() => (load = null)));
/** [lon, lat, step, step, ...] in hundredths of a degree → [[lon, lat], ...] */
export function unpack(d) {
  let [x, y] = d;
  const out = [[x / 100, y / 100]];
  for (let i = 2; i < d.length; i += 2) out.push([(x += d[i]) / 100, (y += d[i + 1]) / 100]);
  return out;
}

const near = (lon, to) => to + ((((lon - to + 540) % 360) + 360) % 360) - 180; // the same place, on this side of the date line
const km = (a, b) => {
  const [p, q] = [a[1] * R, b[1] * R];
  const h = Math.sin((q - p) / 2) ** 2 + Math.cos(p) * Math.cos(q) * Math.sin(((b[0] - a[0]) * R) / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
};
/** Where two short lines cross, as how far along the first: 0 to 1, or null. */
function cross(a, b, c, d) {
  const [rx, ry, sx, sy] = [b[0] - a[0], b[1] - a[1], d[0] - c[0], d[1] - c[1]];
  const n = rx * sy - ry * sx;
  if (!n) return null;
  const [t, u] = [((c[0] - a[0]) * sy - (c[1] - a[1]) * sx) / n, ((c[0] - a[0]) * ry - (c[1] - a[1]) * rx) / n];
  return t >= 0 && t < 1 && u >= 0 && u < 1 ? t : null;
}

/* ---------- the moon ---------- */

/** The moon from a place at a moment: { alt, az } in degrees, lit 0 to 1. Good to about a degree. */
export function moonAt(ms, lat, lon) {
  const d = ms / 86400000 - 10956; // days since 31 December 1999, 0h
  const wrap = (v) => ((v % 360) + 360) % 360;
  const N = wrap(125.1228 - 0.0529538083 * d) * R;
  const [i, w, a, e] = [5.1454 * R, wrap(318.0634 + 0.1643573223 * d) * R, 60.2666, 0.0549];
  const M = wrap(115.3654 + 13.0649929509 * d) * R;
  let E = M + e * Math.sin(M) * (1 + e * Math.cos(M));
  for (let n = 0; n < 4; n++) E -= (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
  const [xv, yv] = [a * (Math.cos(E) - e), a * Math.sqrt(1 - e * e) * Math.sin(E)];
  const [v, r] = [Math.atan2(yv, xv), Math.hypot(xv, yv)];
  const u = v + w;
  const xh = r * (Math.cos(N) * Math.cos(u) - Math.sin(N) * Math.sin(u) * Math.cos(i));
  const yh = r * (Math.sin(N) * Math.cos(u) + Math.cos(N) * Math.sin(u) * Math.cos(i));
  const zh = r * Math.sin(u) * Math.sin(i);
  let L = Math.atan2(yh, xh) / R;
  let B = Math.atan2(zh, Math.hypot(xh, yh)) / R;
  // The sun's pull on it, the large terms
  const ws = 282.9404 + 4.70935e-5 * d;
  const Ms = wrap(356.047 + 0.9856002585 * d);
  const Ls = wrap(Ms + ws + (1.915 * Math.sin(Ms * R) + 0.02 * Math.sin(2 * Ms * R)));
  const Lm = wrap(M / R + w / R + N / R);
  const D = (Lm - wrap(Ms + ws)) * R;
  const F = (Lm - N / R) * R;
  const S = Ms * R;
  L += -1.274 * Math.sin(M - 2 * D) + 0.658 * Math.sin(2 * D) - 0.186 * Math.sin(S) - 0.059 * Math.sin(2 * M - 2 * D) - 0.057 * Math.sin(M - 2 * D + S) + 0.053 * Math.sin(M + 2 * D) + 0.046 * Math.sin(2 * D - S) + 0.041 * Math.sin(M - S) - 0.035 * Math.sin(D) - 0.031 * Math.sin(M + S);
  B += -0.173 * Math.sin(F - 2 * D) - 0.055 * Math.sin(M - F - 2 * D) - 0.046 * Math.sin(M + F - 2 * D) + 0.033 * Math.sin(F + 2 * D) + 0.017 * Math.sin(2 * M + F);
  const ec = (23.4393 - 3.563e-7 * d) * R;
  const [x, y, z] = [Math.cos(L * R) * Math.cos(B * R), Math.sin(L * R) * Math.cos(B * R), Math.sin(B * R)];
  const [ye, ze] = [y * Math.cos(ec) - z * Math.sin(ec), y * Math.sin(ec) + z * Math.cos(ec)];
  const [ra, dec] = [Math.atan2(ye, x) / R, Math.asin(ze)];
  const gmst = 280.46061837 + 360.98564736629 * (ms / 86400000 - 10957.5);
  const hour = wrap(gmst + lon - ra) * R;
  const p = lat * R;
  const alt = Math.asin(Math.sin(p) * Math.sin(dec) + Math.cos(p) * Math.cos(dec) * Math.cos(hour));
  const az = Math.atan2(-Math.sin(hour), Math.tan(dec) * Math.cos(p) - Math.sin(p) * Math.cos(hour));
  const apart = Math.acos(Math.cos((L - Ls) * R) * Math.cos(B * R));
  // It's near enough that where you stand matters: lower by up to a degree
  return { alt: alt / R - 0.95 * Math.cos(alt), az: wrap(az / R), lit: (1 - Math.cos(apart)) / 2 };
}

/* ---------- what passes ---------- */

const REACH = { flight: { city: 110, peak: 190, lake: 90 }, train: { city: 14, peak: 45, lake: 14 } };
/** Room between two cities on the list, in minutes: a plane passes one every few. */
const ROOM = { flight: 6, train: 25 };

/** Where along the path a place is closest: { t, km, side, at, f } (f: of the way, by time). */
function closest(path, lon, lat, reach) {
  let best = null;
  for (let i = 1; i < path.length; i++) {
    const [a, b] = [path[i - 1], path[i]];
    if (Math.min(Math.abs(a.lat - lat), Math.abs(b.lat - lat)) > reach / 111 + Math.abs(a.lat - b.lat)) continue;
    const c = Math.cos(lat * R);
    const [ax, bx, px] = [0, (near(b.lon, a.lon) - a.lon) * c, (near(lon, a.lon) - a.lon) * c];
    const [by, py] = [b.lat - a.lat, lat - a.lat];
    const n = bx * bx + by * by;
    const k = n ? Math.max(0, Math.min(1, (px * bx + py * by) / n)) : 0;
    const far = Math.hypot(px - ax - bx * k, py - by * k) * 111.2;
    if (far <= reach && (!best || far < best.km)) best = { km: far, t: a.t + (b.t - a.t) * k, side: bx * py - by * px > 0 ? "left" : "right", at: [a.lon + (near(b.lon, a.lon) - a.lon) * k, a.lat + by * k] };
  }
  return best;
}

/**
 * path: [{ lon, lat, t }] in order, t in ms. mode: "flight" | "train".
 * → in the order they come: { kind: "river" | "city" | "peak" | "lake" | "sunrise" | "sunset" | "moonrise" | "moonset" | "moon", name, t, side, km, at, place, line, more }
 */
export function outside(path, map, mode) {
  const pts = (path || []).filter((p) => [p.lon, p.lat, p.t].every(Number.isFinite));
  if (pts.length < 2 || pts.at(-1).t <= pts[0].t) return [];
  const reach = REACH[mode] || REACH.train;
  const [t0, t1] = [pts[0].t, pts.at(-1).t];
  const list = [];
  if (map) {
    const lats = pts.map((p) => p.lat);
    const [lo, hi] = [Math.min(...lats) - 2, Math.max(...lats) + 2];
    const last = new Map();
    const found = [];
    for (const r of map.rivers) {
      if (r.pts.every((p) => p[1] < lo || p[1] > hi)) continue;
      for (let i = 1; i < pts.length; i++) {
        const [a, b] = [pts[i - 1], pts[i]];
        const A = [a.lon, a.lat];
        const B = [near(b.lon, a.lon), b.lat];
        const [x0, x1, y0, y1] = [Math.min(A[0], B[0]), Math.max(A[0], B[0]), Math.min(A[1], B[1]), Math.max(A[1], B[1])];
        for (let k = 1; k < r.pts.length; k++) {
          const c = [near(r.pts[k - 1][0], a.lon), r.pts[k - 1][1]];
          const d = [near(r.pts[k][0], c[0]), r.pts[k][1]];
          if (Math.max(c[0], d[0]) < x0 || Math.min(c[0], d[0]) > x1 || Math.max(c[1], d[1]) < y0 || Math.min(c[1], d[1]) > y1) continue;
          const f = cross(A, B, c, d);
          if (f != null) found.push({ kind: "river", name: r.name, t: a.t + (b.t - a.t) * f, side: null, km: 0, at: [A[0] + (B[0] - A[0]) * f, A[1] + (B[1] - A[1]) * f], line: r.pts });
        }
      }
    }
    // A winding river is crossed once, not five times
    for (const x of found.sort((a, b) => a.t - b.t)) {
      if (x.t - (last.get(x.name) ?? -Infinity) > (mode === "flight" ? 25 : 90) * MIN) list.push(last.has(x.name) ? { ...x, again: true } : x);
      last.set(x.name, x.t);
    }
    const passes = (rows, kind, r, more) => rows.flatMap(([name, lat, lon, n]) => {
      if (lat < lo || lat > hi) return [];
      const c = closest(pts, lon, lat, r);
      return c ? [{ kind, name, ...c, place: [lon, lat], more: more?.(n), big: n || 0 }] : [];
    });
    // The biggest first, and nothing too close to a bigger one; not where you start or end
    const cities = [];
    const ends = [pts[0], pts.at(-1)].map((p) => [p.lon, p.lat]);
    for (const c of passes(map.cities, "city", reach.city).sort((a, b) => b.big / (20 + b.km) - a.big / (20 + a.km)))
      if (ends.every((e) => km(e, c.place) > (mode === "flight" ? 60 : 25)) && cities.every((o) => Math.abs(o.t - c.t) > ROOM[mode] * MIN)) cities.push(c);
    const peaks = [];
    for (const p of passes(map.peaks, "peak", reach.peak, (m) => `${m.toLocaleString("en-US")} m`).filter((p) => p.big >= (mode === "flight" ? 2500 : 700)).sort((a, b) => b.big - a.big))
      if (peaks.every((o) => Math.abs(o.t - p.t) > 8 * MIN)) peaks.push(p);
    list.push(...cities.slice(0, 16), ...peaks.slice(0, 8), ...passes(map.lakes, "lake", reach.lake).slice(0, 5));
  }
  // The sky
  const where = (t) => {
    const i = Math.max(1, pts.findIndex((p) => p.t >= t));
    const [a, b] = [pts[i - 1], pts[i]];
    const k = b.t > a.t ? (t - a.t) / (b.t - a.t) : 0;
    return { at: [a.lon + (near(b.lon, a.lon) - a.lon) * k, a.lat + (b.lat - a.lat) * k], head: bearing([a.lon, a.lat], [b.lon, b.lat]) };
  };
  const sideOf = (az, head) => {
    const off = ((az - head + 540) % 360) - 180;
    return Math.abs(off) < 15 || Math.abs(off) > 165 ? null : off > 0 ? "right" : "left";
  };
  for (const e of sunOnTrip(pts, { flying: mode === "flight" })?.events || []) list.push({ kind: e.kind, name: e.kind === "sunrise" ? "Sunrise" : "Sunset", t: e.t, side: e.side, km: null, at: where(e.t).at });
  let up = null;
  for (let t = t0; t <= t1; t += 4 * MIN) {
    const w = where(t);
    const m = moonAt(t, w.at[1], w.at[0]);
    const now = m.alt > -0.3;
    const about = { side: sideOf(m.az, w.head), km: null, at: w.at, more: `${Math.round(m.lit * 100)}% lit` };
    if (m.lit > 0.04 && up !== null && now !== up) list.push({ kind: now ? "moonrise" : "moonset", name: now ? "Moonrise" : "Moonset", t, ...about });
    else if (m.lit > 0.15 && up === null && now && t1 - t0 > 40 * MIN) {
      // Up from the start: said once, in the middle of the trip's first hour, when it's dark enough to matter
      const t2 = Math.min(t0 + 30 * MIN, (t0 + t1) / 2);
      const w2 = where(t2);
      const m2 = moonAt(t2, w2.at[1], w2.at[0]);
      const dark = (sunOnTrip([{ lon: w2.at[0], lat: w2.at[1], t: t2 - 10 * MIN }, { lon: w2.at[0] + 0.01, lat: w2.at[1], t: t2 + 10 * MIN }])?.day || 0) === 0;
      if (dark && m2.alt > 3) list.push({ kind: "moon", name: "The moon", t: t2, side: sideOf(m2.az, w2.head), km: null, at: w2.at, more: `${Math.round(m2.lit * 100)}% lit` });
    }
    up = now;
  }
  return list.filter((x) => x.t > t0 && x.t < t1).sort((a, b) => a.t - b.t).map((x) => ({ ...x, f: (x.t - t0) / (t1 - t0) }));
}

/** A train's run as a path between two of its stops: every station it passes, the ones without a time placed by distance. */
export function runPath(run, fromCode, toCode, day = null) {
  const all = (run?.stops || []).filter((s) => Number.isFinite(s.lat) && Number.isFinite(s.lon)).sort((a, b) => a.km - b.km);
  const [a, b] = [all.findIndex((s) => s.code === fromCode), all.findIndex((s) => s.code === toCode)];
  if (a < 0 || b <= a) return [];
  const time = (s, k) => Date.parse(s.actual?.[k] || s.est?.[k] || s.sched?.[k] || "");
  const pts = [];
  all.slice(a, b + 1).forEach((s, i, l) => {
    const [arr, dep] = [i ? time(s, "arr") : NaN, i < l.length - 1 ? time(s, "dep") : NaN];
    if (Number.isFinite(arr)) pts.push({ lon: s.lon, lat: s.lat, t: arr, km: s.km });
    if (Number.isFinite(dep)) pts.push({ lon: s.lon, lat: s.lat, t: dep, km: s.km });
    if (!Number.isFinite(arr) && !Number.isFinite(dep)) pts.push({ lon: s.lon, lat: s.lat, t: null, km: s.km });
  });
  pts.forEach((p, i) => {
    if (p.t != null) return;
    const before = pts.slice(0, i).findLast((q) => q.t != null);
    const after = pts.slice(i).find((q) => q.t != null);
    if (before && after && after.km > before.km) p.t = before.t + ((after.t - before.t) * (p.km - before.km)) / (after.km - before.km);
  });
  const timed = pts.filter((p) => p.t != null);
  for (let i = 1; i < timed.length; i++) timed[i].t = Math.max(timed[i].t, timed[i - 1].t); // a report and a timetable can disagree by a minute
  // Another day's run stands in for one that isn't out yet: the same clock, on your day
  const shift = day && timed.length ? Math.round((Date.parse(day) - timed[0].t) / 86400000) * 86400000 : 0;
  return timed.map((p) => ({ ...p, t: p.t + shift }));
}

/** Where a place is against the path: how far off it, and how far along, 0 to 1 by time. */
export function placeOn(path, lon, lat) {
  const c = closest(path, lon, lat, 25000);
  return c ? { km: c.km, t: c.t, f: (c.t - path[0].t) / (path.at(-1).t - path[0].t) } : null;
}
/** The nearest city to a place: { name, km }. */
export function nearestCity(map, lon, lat) {
  let best = null;
  for (const [name, y, x, big] of map?.cities || []) {
    if (Math.abs(y - lat) > 3) continue;
    const d = km([lon, lat], [x, y]);
    if (!best || d < best.km) best = { name, km: d, big, at: [x, y] };
  }
  return best;
}
