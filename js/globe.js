// Your travel on a globe: every past trip an arc between its two real places, drawn on a dotted
// earth. Canvas only, from the land outlines the journey map already ships, so it works offline.
// Drag it sideways to spin it; left alone it turns slowly, and it rests when it's off the screen.

import { h, greatCircle, prefersReducedMotion } from "./util.js";
import { decodeWorld } from "./plan-map.js";

const R = Math.PI / 180;
const TURN = 0.004; // degrees a millisecond, left alone
let worldLoad = null;

/** Land and borders as [[lon, lat], ...] lines, once. Null with no signal and no copy. */
export const worldLines = () =>
  (worldLoad ||= fetch(new URL("../data/world.json", import.meta.url))
    .then((r) => (r.ok ? r.json() : null))
    .then((j) => (j ? decodeWorld(j) : ((worldLoad = null), null)))
    .catch(() => ((worldLoad = null), null)));

let dots = null;
/** A dot for every bit of land, evenly spread over the sphere: [x, y, z, ...] on a unit ball. */
export function landDots(land) {
  if (dots) return dots;
  const c = h("canvas", { width: 720, height: 360 });
  const x = c.getContext("2d", { willReadFrequently: true });
  x.beginPath();
  for (const ring of land)
    for (const over of [-360, 0, 360]) {
      ring.forEach(([lon, lat], i) => x[i ? "lineTo" : "moveTo"]((lon + over + 180) * 2, (90 - lat) * 2));
      x.closePath();
    }
  x.fill("evenodd");
  const px = x.getImageData(0, 0, 720, 360).data;
  const out = [];
  const STEP = 1.5;
  for (let lat = -58; lat < 84; lat += STEP) {
    const n = Math.round((360 * Math.cos(lat * R)) / STEP);
    for (let i = 0; i < n; i++) {
      const lon = (i * 360) / n - 180;
      if (px[(Math.floor((90 - lat) * 2) * 720 + Math.floor((lon + 180) * 2)) * 4 + 3] > 127) out.push(...ball(lon, lat));
    }
  }
  return (dots = new Float32Array(out));
}
const ball = (lon, lat) => [Math.cos(lat * R) * Math.sin(lon * R), Math.sin(lat * R), Math.cos(lat * R) * Math.cos(lon * R)];

/** Each trip as points on the ball, lifted off it when it flew. */
export const arcs = (routes) =>
  routes.map((r) => {
    const pts = greatCircle(r.from, r.to, 40).map(([lon, lat]) => ball(lon, lat));
    const far = Math.acos(Math.min(1, pts[0].reduce((s, v, i) => s + v * pts.at(-1)[i], 0)));
    return { pts, lift: r.kind === "flight" ? Math.min(0.28, far * 0.35) : 0.004, kind: r.kind };
  });
/** Where to look from, and how close, to see them all. */
export function viewOf(lines) {
  const ends = lines.flatMap((l) => [l.pts[0], l.pts.at(-1)]);
  const mid = ends.reduce((s, p) => s.map((v, i) => v + p[i]), [0, 0, 0]);
  const len = Math.hypot(...mid) || 1;
  const reach = Math.max(0.12, ...ends.map((p) => Math.acos(Math.max(-1, Math.min(1, p.reduce((s, v, i) => s + (v * mid[i]) / len, 0))))));
  return { lon: Math.atan2(mid[0], mid[2]) / R, lat: Math.max(-50, Math.min(50, Math.asin(mid[1] / len) / R)), zoom: Math.max(1, Math.min(2.6, 0.8 / Math.sin(Math.min(Math.PI / 2, reach)))) };
}

/**
 * The ball itself, onto any canvas: { cx, cy, r } where it sits, { w, h } what's worth drawing,
 * { lon, lat } what faces you, grow 0..1 how much of the trips has been drawn, scale the thickness.
 */
export function drawBall(x, { cx, cy, r, w, h: hgt, lon, lat, land, lines = [], grow = 1, col, scale = 1 }) {
  const [sl, cl, st, ct] = [Math.sin(-lon * R), Math.cos(-lon * R), Math.sin(lat * R), Math.cos(lat * R)];
  const turn = (p, up = 1) => {
    const a = p[0] * cl + p[2] * sl;
    const b = p[2] * cl - p[0] * sl;
    return [cx + a * r * up, cy - (p[1] * ct - b * st) * r * up, p[1] * st + b * ct];
  };
  x.fillStyle = col.sea;
  x.beginPath();
  x.arc(cx, cy, r, 0, 7);
  x.fill();
  if (land) {
    x.fillStyle = col.land;
    const size = Math.max(1.4 * scale, r * 0.0115);
    for (let i = 0; i < land.length; i += 3) {
      const [px, py, pz] = turn([land[i], land[i + 1], land[i + 2]]);
      if (pz < 0.02 || px < -4 || px > w + 4 || py < -4 || py > hgt + 4) continue;
      const s = size * (0.45 + 0.55 * pz); // smaller towards the edge, as on a ball
      x.fillRect(px - s / 2, py - s / 2, s, s);
    }
  }
  lines.forEach((l, k) => {
    const part = Math.max(0, Math.min(1, grow * (1 + lines.length * 0.25) - k * 0.25)); // one after another
    if (!part) return;
    const to = part * 40;
    x.strokeStyle = l.kind === "flight" ? col.flight : col.train;
    x.lineWidth = 2 * scale;
    x.lineCap = "round";
    x.beginPath();
    let pen = false;
    let tip = null;
    for (let i = 0; i <= Math.ceil(to); i++) {
      const f = Math.min(i, to);
      const [a, b] = [l.pts[Math.floor(f)], l.pts[Math.min(40, Math.floor(f) + 1)]];
      const m = f - Math.floor(f);
      const up = 1 + l.lift * Math.sin((f / 40) * Math.PI);
      const p = turn(a.map((v, n) => v + (b[n] - v) * m), up);
      const front = p[2] > 0 || Math.hypot(p[0] - cx, p[1] - cy) > r;
      if (front) x[pen ? "lineTo" : "moveTo"](p[0], p[1]);
      pen = front;
      tip = front ? p : null;
    }
    x.stroke();
    x.fillStyle = x.strokeStyle;
    for (const p of [turn(l.pts[0]), part === 1 ? turn(l.pts[40]) : null, tip])
      if (p && (p === tip || p[2] > 0)) (x.beginPath(), x.arc(p[0], p[1], p === tip && part < 1 ? 4 * scale : 3 * scale, 0, 7), x.fill());
  });
}

/**
 * routes: [{ from: [lon, lat], to: [lon, lat], kind }]. ink: the colours to draw in (CSS names).
 * → { el, destroy }
 */
export function globe(routes, { label, ink }) {
  const canvas = h("canvas", { role: "img", "aria-label": label });
  const el = h("div", { class: "globe" }, canvas);
  const x = canvas.getContext("2d");
  const still = prefersReducedMotion();
  const lines = arcs(routes);
  // Start over the middle of your places, close enough that short trips are more than a dot
  const home = viewOf(lines);
  let [lon, lat, zoom] = still ? [home.lon, home.lat, home.zoom] : [home.lon - 130, 12, 0.9];
  let [grow, spin, held, seen, frame, last, gone] = [still ? 1 : 0, 0, null, false, 0, 0, false];
  let land = null;
  let born = 0;
  let col = null;

  const colours = () => {
    const css = getComputedStyle(el);
    col = Object.fromEntries(Object.entries(ink).map(([k, v]) => [k, css.getPropertyValue(v).trim()]));
  };
  function draw() {
    const w = el.clientWidth;
    const hgt = el.clientHeight;
    if (!w || !hgt) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (canvas.width !== Math.round(w * dpr)) [canvas.width, canvas.height] = [Math.round(w * dpr), Math.round(hgt * dpr)];
    x.setTransform(dpr, 0, 0, dpr, 0, 0);
    x.clearRect(0, 0, w, hgt);
    drawBall(x, { cx: w / 2, cy: hgt / 2, r: (Math.min(w, hgt) / 2 - 10) * zoom, w, h: hgt, lon, lat, land, lines, grow, col });
  }
  const ease = (k) => 1 - (1 - k) ** 3;
  function tick(now) {
    frame = 0;
    if (gone || !seen || document.hidden) return;
    const dt = Math.min(50, now - (last || now));
    last = now;
    if (!still) {
      born += dt;
      const k = ease(Math.min(1, born / 2200));
      if (born < 2300 && !held) [lon, lat, zoom] = [home.lon - 130 * (1 - k), 12 + (home.lat - 12) * k, 0.9 + (home.zoom - 0.9) * k];
      else if (!held) {
        // A flick runs on; then it sways gently over your places rather than turning them out of sight
        lon += spin * dt;
        spin *= 0.95 ** (dt / 16);
        if (Math.abs(spin) < 0.002) lon += home.zoom > 1.3 ? Math.sin(born / 2600) * 0.0012 * dt : TURN * dt;
      }
      grow = Math.min(1, Math.max(0, (born - 1300) / (900 + lines.length * 160)));
    }
    draw();
    if (!still || held) ask();
  }
  const ask = () => (frame ||= requestAnimationFrame(tick));
  const wake = () => (document.hidden ? null : ((last = 0), ask()));

  canvas.addEventListener("pointerdown", (e) => {
    held = { x: e.clientX, t: performance.now(), lon };
    spin = 0;
    born = Math.max(born, 2300);
    canvas.setPointerCapture(e.pointerId);
    ask();
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!held) return;
    const now = performance.now();
    const d = ((held.x - e.clientX) / (Math.min(el.clientWidth, el.clientHeight) * zoom)) * 115;
    spin = Math.max(-0.4, Math.min(0.4, d / Math.max(8, now - held.t)));
    lon += d;
    held = { x: e.clientX, t: now };
  });
  const drop = () => {
    if (held && performance.now() - held.t > 80) spin = 0; // held still before letting go
    held = null;
  };
  for (const n of ["pointerup", "pointercancel"]) canvas.addEventListener(n, drop);
  const eye = new IntersectionObserver(([e]) => {
    seen = e.isIntersecting;
    if (seen) (colours(), wake());
  });
  eye.observe(el);
  const size = new ResizeObserver(() => col && draw());
  size.observe(el);
  document.addEventListener("visibilitychange", wake);
  const theme = new MutationObserver(() => (colours(), draw()));
  theme.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  worldLines().then((w) => {
    if (gone || !w) return;
    land = landDots(w.land);
    if (col) draw();
  });
  return {
    el,
    destroy() {
      gone = true;
      cancelAnimationFrame(frame);
      eye.disconnect();
      size.disconnect();
      theme.disconnect();
      document.removeEventListener("visibilitychange", wake);
    },
  };
}
