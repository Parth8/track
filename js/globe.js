// Your travel on a globe: every past trip an arc between its two real places, on the earth as it's
// lit this minute (earth.js), or on a dotted one where a phone can't paint that. Works offline.
// Drag it sideways to spin it; left alone it sways slowly over your places, and it rests when it's off the screen.

import { h, greatCircle, prefersReducedMotion } from "./util.js";
import { earth } from "./earth.js";
import { sunOver } from "./sun.js";
import { decodeWorld } from "./world.js";

const R = Math.PI / 180;
const TURN = 0.0035; // degrees a millisecond, left alone, at its quickest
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
  const [lon, lat] = [Math.atan2(mid[0], mid[2]) / R, Math.max(-72, Math.min(72, Math.asin(mid[1] / len) / R))];
  const eye = ball(lon, lat); // how far out they are from where it really looks
  const reach = Math.max(0.12, ...ends.map((p) => Math.acos(Math.max(-1, Math.min(1, p.reduce((s, v, i) => s + v * eye[i], 0))))));
  return { lon, lat, zoom: Math.max(1, Math.min(2.6, 0.8 / Math.sin(Math.min(Math.PI / 2, reach)))) };
}

/**
 * The ball itself, onto any canvas: { cx, cy, r } where it sits, { w, h } what's worth drawing,
 * { lon, lat } what faces you, grow 0..1 how much of the trips has been drawn, scale the thickness.
 * real: the painted earth, with { sun } where the sun is overhead and { fine } its pixels to one of
 * these. beat: seconds, for the light that runs along each trip once it's drawn.
 */
export function drawBall(x, { cx, cy, r, w, h: hgt, lon, lat, land, lines = [], grow = 1, col, scale = 1, real = null, sun, fine = 1, beat = null, parts = null, coast = null }) {
  const [sl, cl, st, ct] = [Math.sin(-lon * R), Math.cos(-lon * R), Math.sin(lat * R), Math.cos(lat * R)];
  const turn = (p, up = 1) => {
    const a = p[0] * cl + p[2] * sl;
    const b = p[2] * cl - p[0] * sl;
    return [cx + a * r * up, cy - (p[1] * ct - b * st) * r * up, p[1] * st + b * ct];
  };
  // (null: the phone took the painted earth's memory back, so the drawn one stands in)
  const painted = real?.draw({ w: w * fine, h: hgt * fine, cx: cx * fine, cy: cy * fine, r: r * fine, lon, lat, sun });
  if (painted) x.drawImage(painted, 0, 0, w, hgt);
  else {
    x.fillStyle = col.sea;
    x.beginPath();
    x.arc(cx, cy, r, 0, 7);
    x.fill();
  }
  if (land && !painted) {
    x.fillStyle = col.land;
    const size = Math.max(1.4 * scale, r * 0.0115);
    for (let i = 0; i < land.length; i += 3) {
      const [px, py, pz] = turn([land[i], land[i + 1], land[i + 2]]);
      if (pz < 0.02 || px < -4 || px > w + 4 || py < -4 || py > hgt + 4) continue;
      const s = size * (0.45 + 0.55 * pz); // smaller towards the edge, as on a ball
      x.fillRect(px - s / 2, py - s / 2, s, s);
    }
  }
  // Close up, the painted earth goes soft: its coasts and borders stay sharp
  if (coast && r > w * 0.75) {
    x.strokeStyle = "#fff";
    x.lineWidth = 0.45 * scale;
    x.globalAlpha = Math.min(0.34, (r / w - 0.75) * 0.4);
    x.beginPath();
    for (const c of coast) {
      let pen = false;
      for (let i = 0; i < c.length; i += 3) {
        const p = turn([c[i], c[i + 1], c[i + 2]]);
        const on = p[2] > 0.05 && p[0] > -60 && p[0] < w + 60 && p[1] > -60 && p[1] < hgt + 60;
        if (on) x[pen ? "lineTo" : "moveTo"](p[0], p[1]);
        pen = on;
      }
    }
    x.stroke();
    x.globalAlpha = 1;
  }
  x.lineCap = x.lineJoin = "round";
  /** Where trip l is, f of the way along it: null behind the earth. */
  const spot = (l, f) => {
    const g = Math.max(0, Math.min(40, f * 40));
    const [a, b] = [l.pts[Math.floor(g)], l.pts[Math.min(40, Math.floor(g) + 1)]];
    const p = turn(a.map((v, n) => v + (b[n] - v) * (g % 1)), 1 + l.lift * Math.sin((g / 40) * Math.PI));
    return p[2] > 0 || Math.hypot(p[0] - cx, p[1] - cy) > r ? p : null;
  };
  lines.forEach((l, k) => {
    const part = parts ? parts[k] : Math.max(0, Math.min(1, grow * (1 + lines.length * 0.25) - k * 0.25)); // one after another
    if (!part) return;
    const color = l.kind === "flight" ? col.flight : col.train;
    const at = (f) => spot(l, f);
    const trace = (from, to, steps) => {
      let pen = false;
      x.beginPath();
      for (let i = 0; i <= steps; i++) {
        const p = at(from + ((to - from) * i) / steps);
        if (p) x[pen ? "lineTo" : "moveTo"](p[0], p[1]);
        pen = !!p;
      }
      x.stroke();
    };
    const dot = (p, size, ink) => p && ((x.fillStyle = ink), x.beginPath(), x.arc(p[0], p[1], size * scale, 0, 7), x.fill());
    x.strokeStyle = color;
    // Light has a core and a glow
    for (const [wide, a] of real ? [[9, 0.12], [5, 0.24], [2, 1]] : [[2, 1]]) {
      x.globalAlpha = a;
      x.lineWidth = wide * scale;
      trace(0, part, 40);
    }
    x.globalAlpha = 1;
    for (const p of [at(0), part === 1 ? at(1) : null]) dot(p, 4, color), dot(p, 1.8, "#fff");
    const run = part < 1 ? part : beat == null ? null : (beat / (2.6 + l.lift * 6) + k * 0.37) % 1.25;
    if (run == null || run > 1.2) return;
    x.strokeStyle = "#fff";
    for (let i = 0; i < 7; i++) {
      const [a, b] = [run - 0.2 + i * 0.0286, run - 0.2 + (i + 1) * 0.0286];
      if (b <= 0 || a >= 1) continue;
      x.globalAlpha = ((i + 1) / 7) ** 2 * 0.9;
      x.lineWidth = (0.8 + i * 0.3) * scale;
      trace(Math.max(0, a), Math.min(1, b), 2);
    }
    x.globalAlpha = 1;
    if (run <= 1) for (const [size, ink, see] of [[7, color, 0.22], [4.4, color, 0.5], [2, "#fff", 1]]) ((x.globalAlpha = see), dot(at(run), size, ink));
    x.globalAlpha = 1;
  });
  return (k, f) => spot(lines[k], f);
}
/** Coasts and borders as points on the ball, for drawing over the painted earth. */
export const coastOf = (world) => (world ? [...world.land, ...(world.borders || [])].map((c) => new Float32Array(c.flatMap(([lon, lat]) => ball(lon, lat)))) : null);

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
  // Start over the middle of your places
  const home = { ...viewOf(lines), zoom: 1.06 }; // the whole earth in its card; the 3D one goes close
  let [lon, lat, zoom] = still ? [home.lon, home.lat, home.zoom] : [home.lon - 130, 12, 0.9];
  let [grow, spin, held, seen, frame, last, gone] = [still ? 1 : 0, 0, null, false, 0, 0, false];
  let land = null;
  let real = null;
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
    // The stars turn with you, a little slower than the earth
    if (real)
      for (let i = 0; i < 90; i++) {
        const px = ((((i * 7919) % 997) / 997) * w * 1.2 - lon * 0.6 * (1 + (i % 3) * 0.4)) % (w * 1.2);
        x.globalAlpha = (0.25 + (i % 5) * 0.13) * (still ? 1 : 0.7 + 0.3 * Math.sin(born / 900 + i));
        x.fillStyle = "#fff";
        x.fillRect(px < 0 ? px + w * 1.2 : px, (((i * 104729) % 991) / 991) * hgt, 1 + (i % 7 === 0), 1 + (i % 7 === 0));
      }
    x.globalAlpha = 1;
    drawBall(x, { cx: w / 2, cy: hgt / 2 + 12, r: (Math.min(w, hgt) / 2) * 0.84 * zoom, w, h: hgt, lon, lat, land, lines, grow, col, real, sun: sunOver(Date.now()), fine: dpr, beat: still ? null : born / 1000 });
  }
  const ease = (k) => 1 - (1 - k) ** 3;
  function tick(now) {
    frame = 0;
    if (gone || !seen || document.hidden || document.documentElement.dataset.covered != null || document.documentElement.dataset.resting != null || !(real || land)) return;
    // Only swaying: 20 pictures a second are enough
    if (!still && !held && grow === 1 && born > 2300 && Math.abs(spin) < 0.002 && last && now - last < 45) return ask();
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
        if (Math.abs(spin) < 0.002) lon += Math.cos((born - 2300) / 7000) * TURN * dt;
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
  document.addEventListener("covered", wake); // a screen over it opened, or closed
  const theme = new MutationObserver(() => (colours(), draw()));
  theme.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  // The painted earth, or the dotted one if it can't be; the trips wait for whichever it is
  earth().then(async (got) => {
    if (gone) return got?.end();
    if (!(real = got)) land = landDots((await worldLines())?.land || []);
    born = 0;
    el.dataset.ready = "";
    if (col) (draw(), wake());
  });
  return {
    el,
    destroy() {
      gone = true;
      real?.end();
      cancelAnimationFrame(frame);
      eye.disconnect();
      size.disconnect();
      theme.disconnect();
      document.removeEventListener("visibilitychange", wake);
      document.removeEventListener("covered", wake);
    },
  };
}
