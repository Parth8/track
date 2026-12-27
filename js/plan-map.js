// The journey planner's map: a small paper map of a whole journey, drawn by Track itself (no tiles,
// no library), so it works with no signal. Land and borders come from data/world.json (Natural
// Earth, built by tools/build-world.mjs); without it the map still draws its grid, routes and pills.
//
//   const map = drawPlanMap(container, { legs, me, follow, onPill, onMove });
//   map.update({ legs?, me?, follow? });  map.fit();  map.destroy();
//
// How it stays smooth: everything is drawn once for a view, in screen pixels. Panning and zooming
// only move one <g> (and the few pills, dots and labels, by transform); the paths are drawn again
// when a gesture settles, or when it strays far enough that the drawn area would run out.

import { h } from "./util.js";
import { icons } from "./icons.js";

const NS = "http://www.w3.org/2000/svg";
const EARTH = 40075016.686; // metres round the equator: the width of the Web Mercator world
const MAX_LAT = 85.0511287798; // where Web Mercator stops
const MIN_SPAN = 2000; // metres across at the closest zoom
const FIT_SPAN = 4000; // a fit never frames less than this (one place, or two very close)
const LAND_KM = [140, 420]; // land fades out between these widths: 1:50m coasts are only a sketch close up
const GRID_STEPS = [0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30]; // degrees
const MODES = { train: "Train", flight: "Flight", bus: "Bus", car: "Car", metro: "Metro", ferry: "Ferry", walk: "Walk", other: "Leg", stay: "Stay" };
const GROUND_INK = { amp: 1.7, tremor: 0.6 }; // a hand-drawn line: a gentle sweep and a little tremor
const FLIGHT_INK = { amp: 0, tremor: 0.4 }; // flights are already curves: only the tremor

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const RAD = Math.PI / 180;
const ok = (p) => p && Number.isFinite(+p.lat) && Number.isFinite(+p.lon) && Math.abs(+p.lat) <= 90;

/* ------------------------------------------------------------------ pure helpers */

/** Web Mercator: lon, lat in degrees → [x, y], each 0..1 across the world (y down, north at 0). */
export function project(lon, lat) {
  const s = Math.sin(clamp(lat, -MAX_LAT, MAX_LAT) * RAD);
  return [(lon + 180) / 360, 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)];
}
const latOf = (y) => Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) / RAD;
const lonOf = (x) => x * 360 - 180;
/** Metres on the ground per world unit at height y. */
const metresPerUnit = (y) => EARTH * Math.cos(latOf(clamp(y, 0, 1)) * RAD);

function hash(seed) {
  const s = String(seed ?? "");
  let x = 2166136261;
  for (let i = 0; i < s.length; i++) x = Math.imul(x ^ s.charCodeAt(i), 16777619);
  return x >>> 0;
}
/** A small seeded random source (mulberry32): the same seed always gives the same numbers. */
function seeded(seed) {
  let a = hash(seed);
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * A hand-inked version of a line (screen pixels): resampled every few pixels and nudged sideways by
 * a gentle sweep and a fine tremor. Deterministic: the same points and seed give the same line.
 * The ends stay exactly where they were, so lines still meet their place dots.
 */
export function wobble(points, seed, { amp = GROUND_INK.amp, tremor = GROUND_INK.tremor, step = 6 } = {}) {
  const pts = (points || []).filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]));
  const copy = () => pts.map((p) => [p[0], p[1]]);
  if (pts.length < 2) return copy();
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const L = cum.at(-1);
  if (!(L > 1)) return copy();
  const r = seeded(seed);
  const n = clamp(Math.ceil(L / step), 2, 480);
  // A sweep over the whole line (its shape doesn't change with zoom), then two short wiggles.
  const sweep = Math.min(amp, L * 0.012) * (r() < 0.5 ? -1 : 1);
  const waves = 1 + Math.floor(r() * 2);
  const [p1, p2, p3] = [r(), r(), r()].map((v) => v * 2 * Math.PI);
  const [l2, l3] = [36 + r() * 24, 12 + r() * 7];
  const [a1, a2, a3] = [Math.min(amp * 0.45, L * 0.006), Math.min(tremor, L * 0.01), Math.min(tremor * 0.4, L * 0.004)];
  const base = [];
  let seg = 1;
  for (let i = 0; i <= n; i++) {
    const s = (L * i) / n;
    while (seg < pts.length - 1 && cum[seg] < s) seg++;
    const f = (s - cum[seg - 1]) / (cum[seg] - cum[seg - 1] || 1);
    const [a, b] = [pts[seg - 1], pts[seg]];
    base.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]);
  }
  const out = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const s = L * t;
    const a = base[Math.max(0, i - 1)];
    const b = base[Math.min(n, i + 1)];
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const fade = Math.min(1, s / 14, (L - s) / 14); // wiggles settle before the ends
    const off = sweep * Math.sin(Math.PI * t) + fade * (a1 * Math.sin(2 * Math.PI * waves * t + p1) + a2 * Math.sin((2 * Math.PI * s) / l2 + p2) + a3 * Math.sin((2 * Math.PI * s) / l3 + p3));
    out.push([base[i][0] - ((b[1] - a[1]) / d) * off, base[i][1] + ((b[0] - a[0]) / d) * off]);
  }
  out[0] = [pts[0][0], pts[0][1]];
  out[n] = [pts.at(-1)[0], pts.at(-1)[1]];
  return out;
}

/**
 * Points on a gentle curve from a to b (projected [x, y]): a flight's path. It bows toward the
 * nearer pole, the way great circles do on this map, by about a tenth of its length.
 */
export function arc(a, b, { bend = 0.2, n = 40 } = {}) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const d = Math.hypot(dx, dy);
  if (!(d > 0)) return [[a[0], a[1]], [b[0], b[1]]];
  let [nx, ny] = [dy / d, -dx / d];
  const north = (a[1] + b[1]) / 2 <= 0.5;
  if (ny === 0 ? nx < 0 : north === ny > 0) [nx, ny] = [-nx, -ny];
  const c = [(a[0] + b[0]) / 2 + nx * d * bend, (a[1] + b[1]) / 2 + ny * d * bend];
  const out = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const [u, v, w] = [(1 - t) * (1 - t), 2 * (1 - t) * t, t * t];
    out.push([u * a[0] + v * c[0] + w * b[0], u * a[1] + v * c[1] + w * b[1]]);
  }
  out[0] = [a[0], a[1]];
  out[n] = [b[0], b[1]];
  return out;
}

/**
 * The view that frames bounds [minX, minY, maxX, maxY] (projected units) in a w × h box, keeping
 * pad pixels clear (a number, or { top, right, bottom, left }). Returns { x, y, k }: the centre in
 * projected units and k, the world's width in pixels. Never zooms out past the world, nor in past
 * a few kilometres across.
 */
export function fitView(bounds, w, h, pad = 40) {
  const p = typeof pad === "number" ? { top: pad, right: pad, bottom: pad, left: pad } : { top: 0, right: 0, bottom: 0, left: 0, ...pad };
  const [x0, y0, x1, y1] = bounds;
  const iw = Math.max(1, w - p.left - p.right);
  const ih = Math.max(1, h - p.top - p.bottom);
  const cy = (y0 + y1) / 2;
  const kMax = (w * metresPerUnit(cy)) / FIT_SPAN;
  const k = clamp(Math.min(iw / Math.max(x1 - x0, 1e-12), ih / Math.max(y1 - y0, 1e-12)), w, Math.max(w, kMax));
  // The bounds' centre goes to the centre of the padded box.
  return { x: (x0 + x1) / 2 - (p.left + iw / 2 - w / 2) / k, y: cy - (p.top + ih / 2 - h / 2) / k, k };
}

/**
 * Push overlapping boxes ({ x, y, w, h }, centred) apart, mostly up and down. A box marked fixed
 * (a place dot, you) stays where it is and the other moves the whole way. `keep` (optional) puts a
 * box that was pushed off the map back on it after every round, so the push takes the map's edge
 * into account rather than undoing the separation afterwards. Returns new boxes.
 */
export function nudge(boxes, gap = 4, rounds = 10, keep = null) {
  const out = boxes.map((b) => ({ ...b }));
  for (let r = 0; r < rounds; r++) {
    let moved = false;
    for (let i = 0; i < out.length; i++) {
      for (let j = i + 1; j < out.length; j++) {
        const [a, b] = [out[i], out[j]];
        if (a.hidden || b.hidden || (a.fixed && b.fixed)) continue;
        const ox = (a.w + b.w) / 2 + gap - Math.abs(a.x - b.x);
        const oy = (a.h + b.h) / 2 + gap - Math.abs(a.y - b.y);
        if (ox <= 0.01 || oy <= 0.01) continue;
        moved = true;
        // Shares of the move: half each, or all of it for the one that isn't fixed
        const [ma, mb] = a.fixed ? [0, 1] : b.fixed ? [1, 0] : [0.5, 0.5];
        if (oy <= ox * 1.5) {
          const s = a.y < b.y || (a.y === b.y && a.x <= b.x) ? 1 : -1; // a goes up, b down (or the reverse)
          a.y -= s * oy * ma;
          b.y += s * oy * mb;
        } else {
          const s = a.x <= b.x ? 1 : -1;
          a.x -= s * ox * ma;
          b.x += s * ox * mb;
        }
      }
    }
    if (keep) for (const b of out) if (!b.fixed) keep(b);
    if (!moved) break;
  }
  return out;
}

/** Do any two shown, movable boxes still overlap? → the index of the later one, or -1. */
export function stillCrowded(boxes, gap = 2) {
  for (let i = 0; i < boxes.length; i++)
    for (let j = i + 1; j < boxes.length; j++) {
      const [a, b] = [boxes[i], boxes[j]];
      if (a.hidden || b.hidden || (a.fixed && b.fixed)) continue;
      if ((a.w + b.w) / 2 + gap - Math.abs(a.x - b.x) > 0.5 && (a.h + b.h) / 2 + gap - Math.abs(a.y - b.y) > 0.5) return b.fixed ? i : j;
    }
  return -1;
}

/** What a screen reader hears for a leg's pill: "Train 20703, Kacheguda to Yesvantpur, 5:45 AM". */
export function pillLabel(leg) {
  const mode = MODES[leg?.mode] || MODES.other;
  const parts = String(leg?.label ?? "")
    .split(/\s+·\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const [from, to] = [leg?.from?.name, leg?.to?.name];
  const route = from && to ? `${from} to ${to}` : from || to || "";
  const state = leg?.state === "done" ? "done" : leg?.state === "now" ? "under way" : "";
  return [parts[0] ? `${mode} ${parts[0]}` : mode, route, ...parts.slice(1), state].filter(Boolean).join(", ");
}

/** data/world.json (whole `unit`ths of a degree: tenths in copies phones saved before it said, each point a step from the last) → [[lon, lat], ...] lines. */
export function decodeWorld(json) {
  const unit = json?.unit > 0 ? json.unit : 10;
  const decode = (flat) => {
    const pts = [];
    let [x, y] = [0, 0];
    for (let i = 0; i + 1 < flat.length; i += 2) {
      x += flat[i];
      y += flat[i + 1];
      pts.push([x / unit, y / unit]);
    }
    return pts;
  };
  const list = (v) => (Array.isArray(v) ? v.filter((l) => Array.isArray(l) && l.length >= 4).map(decode) : []);
  return { land: list(json?.land), borders: list(json?.borders) };
}

/** Cut a polyline to the rectangle [x0, y0, x1, y1]. Returns the pieces inside, each with its start's distance along the line. */
function clipLine(pts, [x0, y0, x1, y1]) {
  const pieces = [];
  let cur = null;
  let along = 0;
  for (let i = 1; i < pts.length; i++) {
    const [a, b] = [pts[i - 1], pts[i]];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    // Liang–Barsky
    let [t0, t1] = [0, 1];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const edges = [
      [-dx, a[0] - x0],
      [dx, x1 - a[0]],
      [-dy, a[1] - y0],
      [dy, y1 - a[1]],
    ];
    let inside = true;
    for (const [p, q] of edges) {
      if (p === 0) {
        if (q < 0) inside = false;
      } else {
        const t = q / p;
        if (p < 0) t0 = Math.max(t0, t);
        else t1 = Math.min(t1, t);
      }
    }
    if (inside && t0 <= t1) {
      const pa = [a[0] + dx * t0, a[1] + dy * t0];
      const pb = [a[0] + dx * t1, a[1] + dy * t1];
      if (!cur || t0 > 0) {
        cur = { pts: [pa], start: along + len * t0 };
        pieces.push(cur);
      }
      cur.pts.push(pb);
      if (t1 < 1) cur = null;
    } else cur = null;
    along += len;
  }
  return pieces.filter((p) => p.pts.length > 1);
}

/* ------------------------------------------------------------------ the world outline, loaded once */

let world = null;
let worldLoad = null;

function prepareWorld(json) {
  const { land, borders } = decodeWorld(json);
  const prep = (lines) =>
    lines.map((line) => {
      const xy = new Float64Array(line.length * 2);
      let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
      line.forEach(([lon, lat], i) => {
        const [x, y] = project(lon, lat);
        xy[i * 2] = x;
        xy[i * 2 + 1] = y;
        [x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x), Math.max(y1, y)];
      });
      return { xy, box: [x0, y0, x1, y1] };
    });
  return { land: prep(land), borders: prep(borders) };
}

function loadWorld() {
  if (world) return Promise.resolve(world);
  worldLoad ||= fetch(new URL("../data/world.json", import.meta.url))
    .then((res) => (res.ok ? res.json() : null))
    .then((json) => (json ? (world = prepareWorld(json)) : null))
    .catch(() => null)
    .then((w) => {
      if (!w) worldLoad = null; // offline on first use: try again next time a map is drawn
      return w;
    });
  return worldLoad;
}

/* ------------------------------------------------------------------ static art (trusted strings) */

const ico = (body) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
const MODE_ICONS = {
  train: ico('<rect x="6" y="3" width="12" height="13.5" rx="3.5"/><path d="M6 10h12M8.5 20.5l1.5-3M15.5 20.5l-1.5-3"/><path d="M9.5 13.6h.01M14.5 13.6h.01" stroke-width="2.6"/>'),
  flight: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2c.9 0 1.4 1.8 1.4 3.2v4.3l7.6 4.5v2.2l-7.6-2.5v4.6l2.5 2v1.7l-3.9-1.2-3.9 1.2v-1.7l2.5-2v-4.6L3 16.2V14l7.6-4.5V5.2C10.6 3.8 11.1 2 12 2z"/></svg>',
  bus: ico('<rect x="5" y="3.5" width="14" height="14.5" rx="3"/><path d="M5 11h14M8 20.5V18M16 20.5V18M8.6 14.5h.01M15.4 14.5h.01M3 7.5v2.5M21 7.5v2.5"/>'),
  car: ico('<path d="M4.5 17v-4.6L7 6.5h10l2.5 5.9V17z"/><path d="M4.5 12.4h15M7.3 20v-3M16.7 20v-3"/><path d="M8 14.7h.01M16 14.7h.01" stroke-width="2.6"/>'),
  metro: ico('<circle cx="12" cy="12" r="8.6"/><path d="M8 15.6V8.4l4 4.6 4-4.6v7.2"/>'),
  ferry: ico('<path d="M3 14.5h18l-2.6 5H5.6z"/><path d="M6.5 14.5V10h11v4.5M9.5 10V6.5h5V10"/>'),
  walk: ico('<circle cx="13" cy="4.6" r="1.7"/><path d="M12.6 8.2l-1.1 6.1-2.6 6.7M11.5 14.3l2.8 2.6.6 4.1M12.4 9.6 8.8 12.4M12.4 9.6l3.4 2.7"/>'),
  other: icons.route,
  stay: ico('<path d="M3.5 5v14.5M3.5 16.5h17v3M20.5 16.5v-3a3 3 0 0 0-3-3H11v6"/><circle cx="7.2" cy="12" r="1.9"/>'),
};
/** The small mode icons the map's pills use, for anything else that wants to match them. */
export const modeIcon = (mode) => MODE_ICONS[mode] || MODE_ICONS.other;

const ROSE = `<svg viewBox="0 0 44 48" aria-hidden="true" fill="none" stroke="currentColor" stroke-linejoin="round">
  <circle cx="22" cy="26" r="12.5" stroke-width=".9" opacity=".7"/>
  <circle cx="22" cy="26" r="9.6" stroke-width=".6" stroke-dasharray=".7 1.9" stroke-linecap="round" opacity=".7"/>
  <path d="M13.2 17.2 30.8 34.8M30.8 17.2 13.2 34.8" stroke-width=".6" opacity=".55"/>
  <path d="M22 10.5 24.3 26H19.7z" fill="currentColor" stroke-width=".8"/>
  <path d="M22 41.5 24.3 26H19.7z" stroke-width=".8"/>
  <path d="M6.5 26 22 23.8v4.4zM37.5 26 22 23.8v4.4z" stroke-width=".8"/>
  <circle cx="22" cy="26" r="1.3" fill="currentColor" stroke="none"/>
  <text x="22" y="7.6" text-anchor="middle" fill="currentColor" stroke="none" font-size="7.5" font-weight="700">N</text>
</svg>`;

/* ------------------------------------------------------------------ the map */

const el = (tag, attrs = {}, parent = null) => {
  const node = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  if (parent) parent.append(node);
  return node;
};
const f1 = (v) => Math.round(v * 10) / 10;
const smooth = (lo, hi, v) => {
  const t = clamp((v - lo) / (hi - lo), 0, 1);
  return t * t * (3 - 2 * t);
};
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const reduced = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Mount the map in container. See the top of this file. */
export function drawPlanMap(container, opts = {}) {
  let { onPill, onMove } = opts;
  let follow = !!opts.follow;
  let following = follow; // paused when the person moves the map by hand
  let W = 0;
  let H = 0;
  let view = { x: 0.5, y: 0.5, k: 256 };
  let base = null; // the view the paths are drawn for
  let geo = { legs: [], places: [], extent: [0, 1], centreLon: 0, sig: "" };
  let meGeo = null;
  let pills = [];
  let gone = false;
  let needFit = true;
  let frameReq = 0;
  let anim = 0;
  let settleTimer = 0;
  let lastHand = 0; // when the person last moved the map
  let shownLand = -1;

  /* ---- DOM ---- */
  const saved = ["role", "aria-label", "tabindex"].map((a) => [a, container.getAttribute(a)]);
  container.classList.add("pmap");
  container.setAttribute("role", "group");
  container.setAttribute("aria-label", "Journey map");
  if (!container.hasAttribute("tabindex")) container.tabIndex = 0;

  const root = el("svg", { class: "pm-svg", "aria-hidden": "true", focusable: "false" });
  const worldG = el("g", { class: "pm-world" }, root);
  const landG = el("g", { class: "pm-landg" }, worldG);
  const haloP = el("path", { class: "pm-halo" }, landG);
  const landP = el("path", { class: "pm-land" }, landG);
  const bordersP = el("path", { class: "pm-borders" }, landG);
  const gridP = el("path", { class: "pm-grid" }, worldG);
  const routesG = el("g", { class: "pm-routes" }, worldG);
  const overG = el("g", { class: "pm-over" }, root);
  const leadersG = el("g", { class: "pm-leaders" }, overG);
  const placesG = el("g", { class: "pm-places" }, overG);
  const meG = el("g", { class: "pm-me", visibility: "hidden" }, overG);
  const meAcc = el("circle", { class: "pm-me-acc", r: 0 }, meG);
  el("circle", { class: "pm-me-pulse", r: 7 }, meG);
  el("circle", { class: "pm-me-rim", r: 8.2 }, meG);
  el("circle", { class: "pm-me-dot", r: 6 }, meG);

  const pillsBox = h("div", { class: "pm-pills" });
  const scaleBar = h("i");
  const scaleText = h("span");
  const scale = h("div", { class: "pm-scale", "aria-hidden": "true", hidden: true }, scaleBar, scaleText);
  const meBtn = h("button", { type: "button", class: "pm-btn", "aria-label": "Centre on where I am", hidden: true, text: "Me", on: { click: () => centreMe(true) } });
  const fitBtn = h("button", { type: "button", class: "pm-btn", "aria-label": "Show the whole journey", text: "Fit", on: { click: () => fit(true) } });
  // A still map has nothing to re-centre: no buttons
  const ctrl = h("div", { class: "pm-ctrl", hidden: !!opts.still }, meBtn, fitBtn);
  let ctrlSize = [44, 30];
  const measureCtrl = () => W && (ctrlSize = [ctrl.offsetWidth, ctrl.offsetHeight]);
  const frame = h(
    "div",
    { class: "pm-frame" },
    root,
    pillsBox,
    h("div", { class: "pm-rose", "aria-hidden": "true", svg: ROSE }),
    scale,
    ctrl
  );
  container.append(frame);

  /* ---- coordinates ---- */
  const toScreen = (p, v = view) => [(p[0] - v.x) * v.k + W / 2, (p[1] - v.y) * v.k + H / 2];
  const toWorld = (sx, sy, v = view) => [(sx - W / 2) / v.k + v.x, (sy - H / 2) / v.k + v.y];
  const kmAcross = (v = view) => (W * metresPerUnit(v.y)) / v.k / 1000;

  function limit(v) {
    const [ex0, ex1] = geo.extent;
    const kMin = W / (ex1 - ex0);
    const kMax = Math.max(kMin, (W * metresPerUnit(v.y)) / MIN_SPAN);
    const k = clamp(v.k, kMin, kMax);
    const hw = W / 2 / k;
    const hh = H / 2 / k;
    const x = (ex1 - ex0) * k <= W ? (ex0 + ex1) / 2 : clamp(v.x, ex0 + hw, ex1 - hw);
    const y = k <= H ? 0.5 : clamp(v.y, hh, 1 - hh);
    return { x, y, k };
  }

  /* ---- data ---- */
  function setLegs(list) {
    const legs = (Array.isArray(list) ? list : []).filter(Boolean);
    const usable = legs.filter((l) => ok(l.from) && ok(l.to));
    // Keep a journey in one piece across the date line: every longitude within 180° of the journey's middle.
    const lons = usable.flatMap((l) => [+l.from.lon, +l.to.lon]);
    const sx = lons.reduce((s, l) => s + Math.cos(l * RAD), 0);
    const sy = lons.reduce((s, l) => s + Math.sin(l * RAD), 0);
    const centreLon = lons.length ? Math.atan2(sy, sx) / RAD : 0;
    const near = (lon, to) => lon + 360 * Math.round((to - lon) / 360);

    const places = [];
    const placeAt = (pt, lonU, leg, end) => {
      const key = `${(+pt.lat).toFixed(3)},${(((+pt.lon % 360) + 540) % 360).toFixed(3)}`;
      let p = places.find((q) => q.key === key);
      if (!p) {
        p = { key, name: String(pt.name || "").trim(), approx: true, w: project(lonU, +pt.lat), dirs: [], end: false, now: false };
        places.push(p);
      }
      if (!p.name && pt.name) p.name = String(pt.name).trim();
      p.approx = p.approx && !!pt.approx;
      p.now ||= leg.state === "now";
      p.end ||= end;
      return p;
    };

    const out = [];
    usable.forEach((leg, i) => {
      const aLon = near(+leg.from.lon, centreLon);
      const bLon = near(+leg.to.lon, aLon);
      const a = project(aLon, +leg.from.lat);
      const b = project(bLon, +leg.to.lat);
      const flight = leg.mode === "flight";
      // A real path when there is one (a flight's recorded track, a train through its halts),
      // else an arc for a flight and a straight line for the rest
      const path = Array.isArray(leg.path) && leg.path.length > 1 ? leg.path.filter((p) => Number.isFinite(p?.[0]) && Number.isFinite(p?.[1])) : null;
      const pts = path?.length > 1 ? path.map(([lon, lat]) => project(near(lon, aLon), lat)) : flight ? arc(a, b) : [a, b];
      const mid = flight ? pts[Math.floor(pts.length / 2)] : [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      const pa = placeAt(leg.from, aLon, leg, i === 0);
      const pb = placeAt(leg.to, bLon, leg, i === usable.length - 1);
      const dir = (p, q) => {
        const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
        return d > 0 ? [(q[0] - p[0]) / d, (q[1] - p[1]) / d] : null;
      };
      const da = dir(pts[0], pts[1]);
      const db = dir(pts.at(-1), pts.at(-2));
      if (da) pa.dirs.push(da);
      if (db) pb.dirs.push(db);
      out.push({ leg, mode: MODES[leg.mode] ? leg.mode : "other", state: ["done", "now", "next", "later"].includes(leg.state) ? leg.state : "later", flight, pts, mid, seed: leg.id ?? i });
    });
    // A place nobody's leg could be drawn for still gets its dot (a leg with one end unknown).
    for (const leg of legs) for (const end of [leg.from, leg.to]) if (ok(end) && !usable.includes(leg)) placeAt(end, near(+end.lon, centreLon), leg, false);
    for (const p of places) p.sides = sidesFor(p.dirs);

    const xs = [...out.flatMap((l) => l.pts.map((p) => p[0])), ...places.map((p) => p.w[0])];
    const extent = [Math.min(0, ...xs), Math.max(1, ...xs)];
    const sig = JSON.stringify(usable.map((l) => [l.id, l.mode, +l.from.lat, +l.from.lon, +l.to.lat, +l.to.lon, l.path?.length || 0]));
    const changed = sig !== geo.sig;
    geo = { legs: out, places, extent, centreLon, sig };
    if (meGeo) setMe(meGeo.raw);
    buildLegs();
    return changed;
  }

  /** Which side of its dot a place's name goes, best first: away from its legs. */
  function sidesFor(dirs) {
    const v = dirs.reduce((s, d) => [s[0] + d[0], s[1] + d[1]], [0, 0]);
    const all = ["right", "left", "below", "above"];
    if (!dirs.length) return all;
    if (dirs.length > 1 && Math.hypot(...v) < 0.75) {
      // Legs leave both ways (a change of train): above or below a level line, beside a steep one,
      // on the outside of any bend.
      const d = dirs[0];
      return Math.abs(d[0]) >= Math.abs(d[1])
        ? [v[1] > 0 ? "above" : "below", v[1] > 0 ? "below" : "above", "right", "left"]
        : [v[0] > 0 ? "left" : "right", v[0] > 0 ? "right" : "left", "below", "above"];
    }
    const [ox, oy] = [-v[0], -v[1]];
    const horiz = ox >= 0 ? "right" : "left";
    const vert = oy >= 0 ? "below" : "above";
    const first = Math.abs(ox) >= Math.abs(oy) * 0.7 ? [horiz, vert] : [vert, horiz];
    return [...first, ...all.filter((s) => !first.includes(s))];
  }

  function setMe(m) {
    if (!m || !Number.isFinite(+m.lat) || !Number.isFinite(+m.lon)) {
      meGeo = null;
      meG.setAttribute("visibility", "hidden");
      if (!meBtn.hidden) (meBtn.hidden = true), measureCtrl();
      return;
    }
    const lon = +m.lon + 360 * Math.round((geo.centreLon - +m.lon) / 360);
    meGeo = { raw: m, w: project(lon, +m.lat), acc: Math.max(0, +m.accuracy || 0) };
    meG.removeAttribute("visibility");
    if (meBtn.hidden) (meBtn.hidden = false), measureCtrl();
  }

  /* ---- building (once per change of legs) ---- */
  function buildLegs() {
    routesG.replaceChildren();
    // Done legs underneath, the current one on top.
    const order = { done: 0, later: 1, next: 2, now: 3 };
    for (const L of [...geo.legs].sort((a, b) => order[a.state] - order[b.state])) {
      const cls = `pm-leg is-${L.state} m-${L.mode}`;
      L.halo = L.state === "now" ? el("path", { class: "pm-leg-halo" }, routesG) : null;
      L.path = el("path", { class: cls }, routesG);
    }
    pillsBox.replaceChildren();
    leadersG.replaceChildren();
    pills = geo.legs.map((L) => {
      const label = String(L.leg.label ?? "").trim();
      const btn = h(
        "button",
        {
          type: "button",
          class: `pm-pill is-${L.state}`,
          "aria-label": pillLabel(L.leg),
          "aria-current": L.state === "now" ? "step" : null,
          on: { click: () => onPill?.(L.leg.id) },
        },
        h("span", { class: `pm-ico m-${L.mode}`, svg: modeIcon(L.mode) }),
        label ? h("span", { class: "pm-txt", text: label }) : null
      );
      pillsBox.append(btn);
      return { L, el: btn, w: 0, h: 0, leader: el("line", { class: "pm-leader", visibility: "hidden" }, leadersG), at: "" };
    });
    placesG.replaceChildren();
    for (const p of geo.places) {
      p.g = el("g", { class: `pm-place${p.approx ? " approx" : ""}${p.end ? " end" : ""}${p.now ? " now" : ""}` }, placesG);
      el("circle", { r: p.end || p.now ? 4.4 : 3.6 }, p.g);
      p.t = p.name ? el("text", {}, p.g) : null;
      if (p.t) p.t.textContent = p.name.length > 30 ? `${p.name.slice(0, 28).trim()}…` : p.name;
      p.tw = 0;
      p.side = "";
      p.shown = true;
    }
    measure();
  }

  function measure() {
    if (!W) return;
    measureCtrl();
    for (const p of pills) {
      p.el.classList.remove("is-mini");
      p.full = p.el.offsetWidth;
      p.h = p.el.offsetHeight;
      p.el.classList.toggle("is-mini", !!p.mini);
      p.w = p.mini ? p.h : p.full;
    }
    for (const p of geo.places) {
      try {
        p.tw = p.t ? p.t.getComputedTextLength() : 0;
      } catch {
        p.tw = 0;
      }
      if (p.t && !p.tw) p.tw = p.t.textContent.length * 6.3;
    }
  }

  /* ---- drawing (once per settled view) ---- */
  function render() {
    if (!W || !H || gone) return;
    view = limit(view);
    base = { ...view };
    worldG.removeAttribute("transform");
    const M = Math.max(W, H); // drawn this far beyond each edge, so a pan has room before a redraw
    const rect = [-M, -M, W + M, H + M];
    const [wx0, wy0] = toWorld(rect[0], rect[1]);
    const [wx1, wy1] = toWorld(rect[2], rect[3]);

    // Land, coast and borders (when loaded, and when far enough out to mean anything)
    const land = smooth(LAND_KM[0], LAND_KM[1], kmAcross());
    if (world && land > 0) {
      const minStep = 0.8; // px: closer points draw nothing
      // Only what can be seen: never outside the world (or the journey, where it crosses the date
      // line), with copies one world over for the land that runs past 180° and for such journeys.
      const [xl, xr] = [Math.max(wx0, geo.extent[0]), Math.min(wx1, geo.extent[1])];
      const lines = (list, close) => {
        let d = "";
        for (let o = Math.floor(xl) - 1; o <= Math.floor(xr); o++) {
          for (const { xy, box } of list) {
            if (box[2] + o < xl || box[0] + o > xr || box[3] < wy0 || box[1] > wy1) continue;
            let [lx, ly] = [NaN, NaN];
            let part = "";
            let n = 0;
            for (let i = 0; i < xy.length; i += 2) {
              const sx = (xy[i] + o - view.x) * view.k + W / 2;
              const sy = (xy[i + 1] - view.y) * view.k + H / 2;
              if (n && Math.abs(sx - lx) < minStep && Math.abs(sy - ly) < minStep && i < xy.length - 2) continue;
              part += `${n ? "L" : "M"}${f1(sx)} ${f1(sy)}`;
              [lx, ly] = [sx, sy];
              n++;
            }
            if (n > (close ? 2 : 1)) d += close ? `${part}Z` : part;
          }
        }
        return d;
      };
      const dl = lines(world.land, true);
      landP.setAttribute("d", dl);
      haloP.setAttribute("d", dl);
      haloP.style.strokeWidth = f1(3 + 4 * smooth(1.5, 6, view.k / W)); // a finer wash round the coasts of the whole world
      bordersP.setAttribute("d", kmAcross() < 16000 ? lines(world.borders, false) : "");
      landG.removeAttribute("display");
    } else {
      for (const p of [landP, haloP, bordersP]) p.setAttribute("d", "");
      landG.setAttribute("display", "none");
    }
    shownLand = land;
    landG.style.opacity = land.toFixed(2);

    // The graticule: a few dotted lines across, at a round number of degrees
    const step = GRID_STEPS.find((s) => (s / 360) * view.k >= 72) ?? 30;
    let g = "";
    const [top, bottom] = [Math.max(rect[1], toScreen([0, 0])[1]), Math.min(rect[3], toScreen([0, 1])[1])];
    for (let lon = Math.ceil(lonOf(wx0) / step) * step; lon <= lonOf(wx1); lon += step) {
      const sx = toScreen(project(lon, 0))[0];
      g += `M${f1(sx)} ${f1(top)}V${f1(bottom)}`;
    }
    const latTop = Math.min(MAX_LAT, latOf(clamp(wy0, 0, 1)));
    const latBottom = Math.max(-MAX_LAT, latOf(clamp(wy1, 0, 1)));
    for (let lat = Math.ceil(latBottom / step) * step; lat <= latTop; lat += step) {
      const sy = toScreen(project(0, lat))[1];
      g += `M${f1(rect[0])} ${f1(sy)}H${f1(rect[2])}`;
    }
    gridP.setAttribute("d", g);

    // The legs, hand-inked
    for (const L of geo.legs) {
      const screen = wobble(
        L.pts.map((p) => toScreen(p)),
        L.seed,
        L.flight ? FLIGHT_INK : GROUND_INK
      );
      const far = screen.some((p) => p[0] < rect[0] || p[0] > rect[2] || p[1] < rect[1] || p[1] > rect[3]);
      const pieces = far ? clipLine(screen, rect) : [{ pts: screen, start: 0 }];
      const d = pieces.map((pc) => `M${pc.pts.map((p) => `${f1(p[0])} ${f1(p[1])}`).join("L")}`).join("");
      L.path.setAttribute("d", d);
      // Keep the dashes where they were when the start of the line is cut off
      L.path.style.strokeDashoffset = pieces[0]?.start ? String(-f1(pieces[0].start)) : "";
      if (L.halo) L.halo.setAttribute("d", d);
    }
    if (pills.some((p) => !p.w)) measure();
    place();
  }

  /* ---- per frame: move what's drawn, and the pills, dots and labels ---- */
  function place(crowd = 0) {
    // A fresh layout starts with every pill at full size; a crowded one shrinks pills to icons below
    if (!crowd) for (const p of pills) p.crowded = false;
    if (base && !crowd) {
      const s = view.k / base.k;
      const tx = (W / 2) * (1 - s) + (base.x - view.x) * view.k;
      const ty = (H / 2) * (1 - s) + (base.y - view.y) * view.k;
      if (s === 1 && tx === 0 && ty === 0) worldG.removeAttribute("transform");
      else worldG.setAttribute("transform", `matrix(${s} 0 0 ${s} ${f1(tx)} ${f1(ty)})`);
      const land = smooth(LAND_KM[0], LAND_KM[1], kmAcross());
      if (Math.abs(land - shownLand) > 0.02) {
        if (land > 0 && shownLand <= 0) return render(); // coming into land range: draw it
        shownLand = land;
        landG.style.opacity = land.toFixed(2);
      }
    }

    // Pills ride the middle of each leg. Where a pill would hide most of a short leg it steps to one
    // side (the outside of a flight's curve, else above), and pills never sit on each other, a place or you.
    const mids = [];
    const boxes = pills.map((p) => {
      const L = p.L;
      const [mx, my] = toScreen(L.mid);
      mids.push([mx, my]);
      let [x, y] = [mx, my];
      const a = toScreen(L.pts[0]);
      const b = toScreen(L.pts.at(-1));
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      // A leg only a few pixels long (zoomed far out) gets just its icon
      const mini = !!p.full && (len < Math.max(26, p.full * 0.3) || !!p.crowded);
      if (mini !== !!p.mini) {
        p.mini = mini;
        p.el.classList.toggle("is-mini", mini);
        p.w = mini ? p.h : p.full;
        p.at = "";
      }
      if (len > 0.5 && p.w) {
        const [ux, uy] = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
        let [nx, ny] = [uy, -ux];
        const flip = L.flight ? (mx - (a[0] + b[0]) / 2) * nx + (my - (a[1] + b[1]) / 2) * ny < 0 : ny > 1e-6 || (ny > -1e-6 && nx < 0);
        if (flip) [nx, ny] = [-nx, -ny];
        const covers = (p.w * Math.abs(ux) + p.h * Math.abs(uy)) / len; // how much of the leg the pill would hide
        const clear = (p.h / 2) * Math.abs(ux) + (p.w / 2) * Math.abs(uy) + 4;
        const s = smooth(0.3, 0.6, covers);
        [x, y] = [mx + nx * clear * s, my + ny * clear * s];
      }
      // A leg whose middle is on the map keeps its whole pill on the map
      const inside = mx >= 0 && mx <= W && my >= 0 && my <= H;
      return { x, y, w: p.w, h: p.h, inside, hidden: !p.w || x < -200 || x > W + 200 || y < -100 || y > H + 100 };
    });
    const keepIn = (b) => {
      if (b.inside && !b.hidden) {
        b.x = clamp(b.x, b.w / 2 + 7, W - b.w / 2 - 7);
        b.y = clamp(b.y, b.h / 2 + 7, H - b.h / 2 - 7);
      }
      return b;
    };
    boxes.forEach(keepIn);
    const homes = boxes.map((b) => [b.x, b.y]);
    // The corners' furniture (compass rose, scale, buttons), the place dots and you stay uncovered
    const furniture = [[6, 6, 44, 46], [W - ctrlSize[0] - 15, H - ctrlSize[1] - 15, W - 6, H - 6]];
    if (!scale.hidden) furniture.push([8, H - 28, 60 + (parseFloat(scaleBar.style.width) || 40), H - 8]);
    const fixed = furniture.map(([x0, y0, x1, y1]) => ({ x: (x0 + x1) / 2, y: (y0 + y1) / 2, w: x1 - x0, h: y1 - y0, fixed: true }));
    for (const q of geo.places) {
      const [x, y] = toScreen(q.w);
      fixed.push({ x, y, w: 12, h: 12, fixed: true });
    }
    if (meGeo) {
      const [x, y] = toScreen(meGeo.w);
      fixed.push({ x, y, w: 20, h: 20, fixed: true });
    }
    const pushed = nudge([...boxes, ...fixed], 4, 40, keepIn);
    // Still on top of each other (no room left at the map's edge, or a crowd of places): the later
    // pill shows just its icon, and the layout runs again. Its full label is in its name and the list.
    const crowdedAt = stillCrowded(pushed);
    if (crowdedAt >= 0 && crowdedAt < pills.length && !pills[crowdedAt].crowded && crowd < pills.length) {
      pills[crowdedAt].crowded = true;
      return place(crowd + 1);
    }
    const moved = pushed.slice(0, boxes.length);
    pills.forEach((p, i) => {
      const b = moved[i];
      const at = b.hidden ? "hidden" : `translate(${f1(b.x - p.w / 2)}px, ${f1(b.y - p.h / 2)}px)`;
      if (at !== p.at) {
        p.at = at;
        if (b.hidden) p.el.style.visibility = "hidden";
        else {
          p.el.style.visibility = "";
          p.el.style.transform = at;
        }
      }
      // A thin leader back to the line when a pill had to move away from its place
      const far = !b.hidden && Math.hypot(b.x - homes[i][0], b.y - homes[i][1]) > 10;
      if (far) {
        p.leader.removeAttribute("visibility");
        p.leader.setAttribute("x1", f1(mids[i][0]));
        p.leader.setAttribute("y1", f1(mids[i][1]));
        p.leader.setAttribute("x2", f1(b.x));
        p.leader.setAttribute("y2", f1(b.y));
      } else p.leader.setAttribute("visibility", "hidden");
    });

    // Place dots and names; a name that would sit on another (or on a pill) tries another side, or waits
    const pillBoxes = moved.filter((b) => !b.hidden).map((b) => [b.x - b.w / 2 - 2, b.y - b.h / 2 - 1, b.x + b.w / 2 + 2, b.y + b.h / 2 + 1]);
    pillBoxes.push(...furniture);
    const dots = geo.places.map((p) => toScreen(p.w));
    const dotBoxes = dots.map(([x, y]) => [x - 5, y - 5, x + 5, y + 5]);
    if (meGeo) {
      const [x, y] = toScreen(meGeo.w);
      pillBoxes.push([x - 10, y - 10, x + 10, y + 10]); // names keep off you as they do off pills
    }
    const names = [];
    const hit = (r, list) => list.some((t) => r[0] < t[2] && r[2] > t[0] && r[1] < t[3] && r[3] > t[1]);
    const onScreen = (r) => r[0] >= 2 && r[2] <= W - 2 && r[1] >= 2 && r[3] <= H - 2;
    const roomy = (r) => onScreen(r) && !hit(r, names) && !hit(r, pillBoxes);
    const free = (r) => roomy(r) && !hit(r, dotBoxes);
    const order = [...geo.places.keys()].sort((a, b) => rank(geo.places[b]) - rank(geo.places[a]));
    for (const i of order) {
      const p = geo.places[i];
      const [x, y] = dots[i];
      p.g.setAttribute("transform", `translate(${f1(x)} ${f1(y)})`);
      if (!p.t) continue;
      const tw = p.tw;
      // Above or below, a name near an edge slides along to stay on the map (while still over its dot)
      const slide = () => {
        const cx = clamp(x, 4 + tw / 2, W - 4 - tw / 2);
        return Math.abs(cx - x) <= tw / 2 - 4 ? cx - x : 0;
      };
      const spot = (side) => {
        if (side === "right") return { side, r: [x + 8, y - 7, x + 8 + tw, y + 6], tx: 8, ty: 4, anchor: "start" };
        if (side === "left") return { side, r: [x - 8 - tw, y - 7, x - 8, y + 6], tx: -8, ty: 4, anchor: "end" };
        const dx = slide();
        const [y0, ty] = side === "below" ? [y + 7, 17] : [y - 20, -10];
        return { side, r: [x + dx - tw / 2, y0, x + dx + tw / 2, y0 + 13], tx: f1(dx), ty, anchor: "middle" };
      };
      const spots = p.sides.map(spot);
      // The journey's two ends keep their names even over another dot (never over a pill or a name)
      const best = spots.find((s) => free(s.r)) || (p.end ? spots.find((s) => roomy(s.r)) : null) || spots[0];
      const show = free(best.r) || (p.end && roomy(best.r));
      if (show) names.push(best.r);
      const at = `${best.side} ${best.tx}`;
      if (at !== p.side) {
        p.side = at;
        p.t.setAttribute("x", best.tx);
        p.t.setAttribute("y", best.ty);
        p.t.setAttribute("text-anchor", best.anchor);
      }
      if (show !== p.shown) {
        p.shown = show;
        if (show) p.t.removeAttribute("visibility");
        else p.t.setAttribute("visibility", "hidden");
      }
    }

    // Me
    if (meGeo) {
      const [x, y] = toScreen(meGeo.w);
      meG.setAttribute("transform", `translate(${f1(x)} ${f1(y)})`);
      const r = (meGeo.acc / metresPerUnit(meGeo.w[1])) * view.k;
      meAcc.setAttribute("r", r > 8 ? f1(Math.min(r, 4 * Math.max(W, H))) : 0);
    }

    // Scale bar
    const mpp = metresPerUnit(view.y) / view.k;
    if (kmAcross() > 4000 || !W) scale.hidden = true;
    else {
      const max = mpp * 76;
      const pow = 10 ** Math.floor(Math.log10(max));
      const nice = [5, 2, 1].map((m) => m * pow).find((v) => v <= max);
      const text = nice >= 1000 ? `${(nice / 1000).toLocaleString("en-GB")} km` : `${nice} m`;
      scale.hidden = false;
      scaleBar.style.width = `${f1(nice / mpp)}px`;
      if (scaleText.textContent !== text) scaleText.textContent = text;
    }
  }

  const rank = (p) => (p.end ? 3 : 0) + (p.now ? 2 : 0) + (p.approx ? 0 : 0.5);

  /** Move the view (a frame of a gesture or animation): transform what's drawn, redraw only when it's run out. */
  function moveTo(v) {
    view = limit(v);
    if (!base) return render();
    const s = view.k / base.k;
    const M = Math.max(W, H);
    const tx = (W / 2) * (1 - s) + (base.x - view.x) * view.k;
    const ty = (H / 2) * (1 - s) + (base.y - view.y) * view.k;
    // The screen, in the drawn paths' pixels
    const [bx0, by0, bx1, by1] = [-tx / s, -ty / s, (W - tx) / s, (H - ty) / s];
    if (s < 0.55 || s > 1.9 || bx0 < -M * 0.9 || by0 < -M * 0.9 || bx1 > W + M * 0.9 || by1 > H + M * 0.9) render();
    else place();
  }

  function requestFrame(v) {
    pendingView = v;
    if (!frameReq)
      frameReq = requestAnimationFrame(() => {
        frameReq = 0;
        if (pendingView) moveTo(pendingView);
        pendingView = null;
      });
  }
  let pendingView = null;

  function settle(delay = 0) {
    clearTimeout(settleTimer);
    settleTimer = setTimeout(() => {
      if (!pointers.size && !anim && base && (base.x !== view.x || base.y !== view.y || base.k !== view.k)) render();
    }, delay);
  }

  function stopAnim() {
    if (anim) cancelAnimationFrame(anim);
    anim = 0;
  }

  function flyTo(target, animate = true, ms = 420) {
    stopAnim();
    target = limit(target);
    if (!animate || reduced() || !base) {
      view = target;
      return render();
    }
    const from = { ...view };
    const t0 = performance.now();
    const tick = (now) => {
      const t = Math.min(1, (now - t0) / ms);
      const e = ease(t);
      const v = { x: from.x + (target.x - from.x) * e, y: from.y + (target.y - from.y) * e, k: from.k * (target.k / from.k) ** e };
      if (t < 1) {
        anim = requestAnimationFrame(tick);
        moveTo(v);
      } else {
        anim = 0;
        view = target;
        render();
      }
    };
    anim = requestAnimationFrame(tick);
  }

  function bounds() {
    const xs = [];
    const ys = [];
    for (const L of geo.legs) for (const p of L.pts) xs.push(p[0]), ys.push(p[1]);
    for (const p of geo.places) xs.push(p.w[0]), ys.push(p.w[1]);
    if (meGeo) xs.push(meGeo.w[0]), ys.push(meGeo.w[1]);
    return xs.length ? [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] : null;
  }

  function fit(animate = false) {
    if (!W || !H) return void (needFit = true);
    needFit = false;
    const b = bounds();
    const narrow = W < 360;
    const pad = { top: 46, right: narrow ? 30 : 44, bottom: 54, left: narrow ? 30 : 44 };
    flyTo(b ? fitView(b, W, H, pad) : { x: 0.5, y: 0.5, k: 0 }, animate);
  }

  function centreMe(animate, closer = true) {
    if (!meGeo || !W) return;
    let k = view.k;
    if (closer && kmAcross() > 80) k = (W * metresPerUnit(meGeo.w[1])) / 25000; // from far out, come in to about 25 km across
    flyTo({ x: meGeo.w[0], y: meGeo.w[1], k }, animate, animate === "soft" ? 260 : 380);
  }

  /* ---- gestures: drag, pinch, wheel, double tap, keys ---- */
  const pointers = new Map();
  let gesture = null;
  let dragged = 0;
  let lastTap = null;
  let samples = [];

  const local = (e) => {
    const r = container.getBoundingClientRect();
    return { x: e.clientX - r.left - container.clientLeft, y: e.clientY - r.top - container.clientTop };
  };
  const handMoved = () => {
    following = false;
    lastHand = Date.now();
    onMove?.();
  };
  const startPinch = () => {
    const [a, b] = [...pointers.values()];
    gesture = { kind: "pinch", mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, dist: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), view0: { ...view } };
  };

  function down(e) {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (e.target.closest?.(".pm-ctrl")) return;
    stopAnim();
    inertia && cancelAnimationFrame(inertia);
    inertia = 0;
    const p = local(e);
    pointers.set(e.pointerId, p);
    if (pointers.size === 1) {
      gesture = { kind: "tap", start: p, view0: { ...view }, id: e.pointerId, touch: e.pointerType !== "mouse" };
      samples = [{ t: e.timeStamp, ...p }];
    } else if (pointers.size === 2) {
      if (gesture?.kind !== "pan" && gesture?.kind !== "pinch") handMoved();
      startPinch();
      for (const id of pointers.keys()) {
        try {
          container.setPointerCapture(id);
        } catch {}
      }
    }
  }

  function move(e) {
    if (!pointers.has(e.pointerId) || !gesture) return;
    const p = local(e);
    pointers.set(e.pointerId, p);
    if (gesture.kind === "tap") {
      if (Math.hypot(p.x - gesture.start.x, p.y - gesture.start.y) < (gesture.touch ? 8 : 4)) return;
      gesture.kind = "pan";
      try {
        container.setPointerCapture(e.pointerId);
      } catch {}
      handMoved();
    }
    if (gesture.kind === "pan") {
      const { start, view0 } = gesture;
      samples.push({ t: e.timeStamp, ...p });
      if (samples.length > 6) samples.shift();
      requestFrame({ x: view0.x - (p.x - start.x) / view0.k, y: view0.y - (p.y - start.y) / view0.k, k: view0.k });
    } else if (gesture.kind === "pinch" && pointers.size >= 2) {
      const [a, b] = [...pointers.values()];
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const { view0 } = gesture;
      const k = view0.k * (Math.hypot(a.x - b.x, a.y - b.y) / gesture.dist);
      const [wx, wy] = toWorld(gesture.mid.x, gesture.mid.y, view0); // the spot under the fingers stays under them
      requestFrame({ x: wx - (mid.x - W / 2) / k, y: wy - (mid.y - H / 2) / k, k });
    }
  }

  let inertia = 0;
  function up(e) {
    if (!pointers.has(e.pointerId)) return;
    pointers.delete(e.pointerId);
    if (!gesture) return;
    if (gesture.kind === "pinch") {
      if (pointers.size === 1) {
        // One finger left: carry on panning from where it is
        const [id, p] = [...pointers.entries()][0];
        gesture = { kind: "pan", start: p, view0: { ...(pendingView || view) }, id, touch: true };
        samples = [];
      } else if (!pointers.size) end();
      return;
    }
    if (pointers.size) return;
    if (gesture.kind === "pan") {
      dragged = Date.now();
      // A flick keeps going for a moment
      const s = samples.filter((q) => e.timeStamp - q.t < 90);
      if (s.length > 1 && !reduced() && e.type === "pointerup") {
        const [a, b] = [s[0], s.at(-1)];
        const dt = Math.max(1, b.t - a.t);
        let [vx, vy] = [(b.x - a.x) / dt, (b.y - a.y) / dt]; // px per ms
        if (Math.hypot(vx, vy) > 0.25) {
          let t0 = performance.now();
          const glide = (now) => {
            const dt2 = Math.min(32, now - t0);
            t0 = now;
            const v = pendingView || view;
            const decay = Math.exp(-dt2 / 280);
            vx *= decay;
            vy *= decay;
            moveTo({ x: v.x - (vx * dt2) / v.k, y: v.y - (vy * dt2) / v.k, k: v.k });
            if (Math.hypot(vx, vy) > 0.03 && !gone) inertia = requestAnimationFrame(glide);
            else {
              inertia = 0;
              render();
            }
          };
          inertia = requestAnimationFrame(glide);
          gesture = null;
          return;
        }
      }
      end();
    } else if (gesture.kind === "tap" && gesture.touch && e.type === "pointerup" && !e.target.closest?.("button")) {
      // Double tap to zoom in
      const p = local(e);
      const now = e.timeStamp;
      if (lastTap && now - lastTap.t < 320 && Math.hypot(p.x - lastTap.x, p.y - lastTap.y) < 30) {
        lastTap = null;
        zoomAt(p, 2, true);
        lastTapZoom = Date.now();
      } else lastTap = { t: now, ...p };
      gesture = null;
    } else gesture = null;
  }
  let lastTapZoom = 0;

  function end() {
    gesture = null;
    if (frameReq) {
      cancelAnimationFrame(frameReq);
      frameReq = 0;
      if (pendingView) view = limit(pendingView);
      pendingView = null;
    }
    render();
  }

  function zoomAt(p, factor, animate) {
    handMoved();
    const v = pendingView || view;
    const [wx, wy] = toWorld(p.x, p.y, v);
    const k = limit({ ...v, k: v.k * factor }).k;
    flyTo({ x: wx - (p.x - W / 2) / k, y: wy - (p.y - H / 2) / k, k }, animate, 300);
  }

  let wheelAt = 0;
  function wheel(e) {
    e.preventDefault();
    stopAnim();
    const dy = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? H : 1);
    const factor = Math.exp(-clamp(dy, -120, 120) * (e.ctrlKey ? 0.011 : 0.0025));
    if (Date.now() - wheelAt > 400) handMoved();
    wheelAt = Date.now();
    const p = local(e);
    const v = pendingView || view;
    const [wx, wy] = toWorld(p.x, p.y, v);
    const k = limit({ ...v, k: v.k * factor }).k;
    requestFrame({ x: wx - (p.x - W / 2) / k, y: wy - (p.y - H / 2) / k, k });
    settle(160);
  }

  function dblclick(e) {
    if (e.target.closest?.("button") || Date.now() - lastTapZoom < 600) return;
    e.preventDefault();
    zoomAt(local(e), e.shiftKey ? 0.5 : 2, true);
  }

  function click(e) {
    // The click that ends a drag isn't a tap on a pill
    if (Date.now() - dragged < 250 && !e.target.closest?.(".pm-ctrl")) {
      e.stopPropagation();
      e.preventDefault();
    }
  }

  function key(e) {
    if (e.target !== container) return;
    const pan = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (pan) {
      e.preventDefault();
      handMoved();
      flyTo({ x: view.x + (pan[0] * W * 0.25) / view.k, y: view.y + (pan[1] * H * 0.25) / view.k, k: view.k }, true, 200);
    } else if (e.key === "+" || e.key === "=" || e.key === "-" || e.key === "_") {
      e.preventDefault();
      zoomAt({ x: W / 2, y: H / 2 }, e.key === "+" || e.key === "=" ? 2 : 0.5, true);
    }
  }

  // A still map (a past trip in a sheet) only shows: no drag, pinch or wheel, so the page and the
  // sheet scroll and swipe as usual over it
  if (!opts.still) {
    container.addEventListener("pointerdown", down);
    container.addEventListener("pointermove", move);
    container.addEventListener("pointerup", up);
    container.addEventListener("pointercancel", up);
    container.addEventListener("lostpointercapture", up);
    container.addEventListener("wheel", wheel, { passive: false });
    container.addEventListener("dblclick", dblclick);
  } else container.classList.add("still");
  container.addEventListener("click", click, true);
  container.addEventListener("keydown", key);

  /* ---- size ---- */
  const resized = () => {
    const [w, h2] = [container.clientWidth, container.clientHeight];
    if (w === W && h2 === H) return;
    const first = !W || !H;
    [W, H] = [w, h2];
    if (!W || !H) return;
    if (first) measure();
    if (needFit || first) {
      fit(false);
      if (following && meGeo) centreMe(false);
    } else render();
  };
  const ro = typeof ResizeObserver === "function" ? new ResizeObserver(resized) : null;
  ro?.observe(container);
  // Names are measured in the app's font: measure again once it has loaded
  document.fonts?.ready?.then(() => !gone && (measure(), place()));

  loadWorld().then((w) => {
    if (w && !gone) render();
  });

  /* ---- start ---- */
  setMe(opts.me);
  setLegs(opts.legs);
  resized();

  return {
    update(next = {}) {
      if (gone) return;
      if ("onPill" in next) onPill = next.onPill;
      if ("onMove" in next) onMove = next.onMove;
      let refit = false;
      if ("me" in next) setMe(next.me);
      if ("legs" in next) {
        refit = setLegs(next.legs);
        if (base) render(); // the new routes, drawn for where the map is now
      }
      if ("follow" in next) {
        follow = !!next.follow;
        following = follow;
      }
      if (refit) fit(!!base && Date.now() - lastHand > 1000);
      else if (following && meGeo && ("me" in next || "follow" in next) && !pointers.size && !inertia) centreMe("soft", !!next.follow);
      else if (base) place();
    },
    fit: () => fit(true),
    destroy() {
      gone = true;
      stopAnim();
      cancelAnimationFrame(frameReq);
      cancelAnimationFrame(inertia);
      clearTimeout(settleTimer);
      ro?.disconnect();
      container.removeEventListener("pointerdown", down);
      container.removeEventListener("pointermove", move);
      container.removeEventListener("pointerup", up);
      container.removeEventListener("pointercancel", up);
      container.removeEventListener("lostpointercapture", up);
      container.removeEventListener("wheel", wheel);
      container.removeEventListener("dblclick", dblclick);
      container.removeEventListener("click", click, true);
      container.removeEventListener("keydown", key);
      frame.remove();
      container.classList.remove("pmap");
      for (const [a, v] of saved) v == null ? container.removeAttribute(a) : container.setAttribute(a, v);
    },
  };
}
