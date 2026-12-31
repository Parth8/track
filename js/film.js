// The film of a year. One line does all the drawing: it writes the year, closes into the Earth,
// becomes a clock, a route, the rhythm of your delays, a postmark, and last your own signature,
// without ever being lifted between scenes. Every scene is a pure function of its own time, so the
// same film plays on the screen, stops as a picture and is recorded as a video.
//
// The line is Track's own mark: six tracks side by side, midnight blue to coral. On a scene in one of
// those colours it draws in a single ink instead (scene.line).
//
// Canvas only, in a space 1080 wide; H is as tall as the screen is (1920 for a story).

import { drawBall } from "./globe.js";
import { replay } from "./film-replay.js";
import { after, arrive, burst, hitOf, QUESTION, rush, skyAt, takes, wall } from "./film-punch.js";
import { film as filmed, HIGH, WIDE } from "./record.js";

export const W = 1080;
const N = 420; // points along the line
const TAU = Math.PI * 2;
export const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, k) => a + (b - a) * k;
export const out = (k) => 1 - (1 - clamp(k)) ** 4;
export const both = (k) => ((k = clamp(k)), k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2);
/** Past the mark a little, then back: things that land. */
const land = (k) => ((k = clamp(k)), k === 1 ? 1 : 1 - 2 ** (-9 * k) * Math.cos(k * 9));
export const MORPH = 1.15; // seconds the line takes from one shape to the next

const font = (x, size, weight) => (weight === VOICE ? voice(x, size) : (x.font = `${weight} ${size}px "Geist Variable", system-ui, sans-serif`));
/** Track's own voice, for the celebration. Facts that have to be read (times, codes) stay in Geist. */
const voice = (x, size) => (x.font = `700 ${size}px "Comfortaa Variable", "Geist Variable", system-ui, sans-serif`);
export const VOICE = "voice"; // a weight for rise(), fit() : Comfortaa
/** Words in the font set. Track's voice is drawn a little bolder than its boldest, as in the app (poster, index.css). */
export const say = (x, text, px, py) => {
  if (x.font.includes("Comfortaa") && x.globalAlpha > 0.98) { // (half seen through, the outline would show inside the letters)
    x.strokeStyle = x.fillStyle;
    x.lineJoin = "round";
    x.lineWidth = parseFloat(/([\d.]+)px/.exec(x.font)[1]) * 0.05;
    x.strokeText(text, px, py);
  }
  x.fillText(text, px, py);
};
/** The largest size up to `size` at which it fits. */
export function fit(x, text, size, weight, width) {
  font(x, size, weight);
  const w = x.measureText(text).width;
  const s = w > width ? Math.floor((size * width) / w) : size;
  font(x, s, weight);
  return s;
}
export const alpha = (hex, a) => `rgba(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(",")},${a})`;
const mix = (a, b, k) => `rgb(${[1, 3, 5].map((i) => Math.round(lerp(parseInt(a.slice(i, i + 2), 16), parseInt(b.slice(i, i + 2), 16), k))).join(",")})`;

/* ---------------- shapes the line can take: { pts: [[x, y] * N], gaps } ---------------- */

const spread = (fn) => ({ pts: Array.from({ length: N }, (_, i) => fn(i / (N - 1), i)), gaps: [] });
export const ring = (cx, cy, r, from = -0.25) => spread((k) => [cx + r * Math.cos((k + from) * TAU), cy + r * Math.sin((k + from) * TAU)]);

// Each figure written with one stroke, in a box 100 by 160
const STROKES = [
  "M50 0C15 0 0 40 0 80C0 120 15 160 50 160C85 160 100 120 100 80C100 40 85 0 50 0",
  "M20 35L55 0L55 160",
  "M5 42C5 12 28 0 50 0C78 0 95 18 95 45C95 80 45 110 5 160L100 160",
  "M8 22C18 6 34 0 50 0C76 0 92 16 92 40C92 64 74 76 48 76C78 76 98 92 98 118C98 144 78 160 50 160C28 160 10 150 2 132",
  "M72 160L72 0L0 112L100 112",
  "M90 0L20 0L12 70C24 60 38 56 52 56C80 56 98 76 98 106C98 138 78 160 48 160C28 160 10 150 2 134",
  "M78 4C40 14 4 56 4 108C4 140 22 160 50 160C78 160 96 140 96 112C96 84 78 66 52 66C28 66 8 82 4 108",
  "M0 0L100 0L38 160",
  "M50 76C24 76 10 60 10 38C10 14 26 0 50 0C74 0 90 14 90 38C90 60 76 76 50 76C20 76 2 94 2 118C2 144 22 160 50 160C78 160 98 144 98 118C98 94 80 76 50 76",
  "M22 156C60 146 96 104 96 52C96 20 78 0 50 0C22 0 4 20 4 48C4 76 22 94 48 94C72 94 92 78 96 52",
];
const wrote = new Map(); // measuring a path is slow: once, not once per frame
/** A number written out by the line, in two rows from four figures up, lifted only between them: cx, cy its middle, width across. */
export function written(text, cx, cy, width) {
  if (!wrote.has(text)) wrote.set(text, write(text));
  const { pts, gaps, zero } = wrote.get(text);
  return { pts: pts.map(([u, v]) => [cx + u * width, cy + v * width]), gaps, zero };
}
/** zero: which points are its first 0, for the camera to go through. */
function write(text) {
  const n = text.length;
  const across = n < 4 ? n : Math.ceil(n / 2);
  const [w, h] = [across * 100 + (across - 1) * 44, n < 4 ? 160 : 160 * 2 + 52];
  const each = Math.floor(N / n);
  const pts = [];
  const gaps = [];
  let zero = null;
  [...text].forEach((c, i) => {
    const p = document.createElementNS("http://www.w3.org/2000/svg", "path");
    p.setAttribute("d", STROKES[+c]);
    const len = p.getTotalLength();
    const count = i === n - 1 ? N - pts.length : each;
    if (c === "0" && !zero) zero = [pts.length, pts.length + count];
    for (let k = 0; k < count; k++) {
      const at = p.getPointAtLength((len * k) / (count - 1));
      pts.push([((i % across) * 144 + at.x - w / 2) / w, (Math.floor(i / across) * 212 + at.y - h / 2) / w]);
    }
    if (i < n - 1) gaps.push(pts.length - 1);
  });
  return { pts, gaps, zero };
}
/** On the way into the first 0 of a number, k of the way: it opens into a circle of radius r at cx, cy, and the rest passes the camera. */
function dive({ pts, gaps, zero }, k, cx, cy, r) {
  const own = pts.slice(...zero);
  const [x0, x1, y0, y1] = [Math.min(...own.map((p) => p[0])), Math.max(...own.map((p) => p[0])), Math.min(...own.map((p) => p[1])), Math.max(...own.map((p) => p[1]))];
  const e = both(k);
  const [mx, my, hw, hh] = [(x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) / 2, (y1 - y0) / 2];
  const [sx, sy] = [(r / hw) ** e, (r / hh) ** e];
  const [u, v] = [lerp(mx, cx, e), lerp(my, cy, e)];
  return { line: { pts: pts.map(([px, py]) => [u + (px - mx) * sx, v + (py - my) * sy]), gaps: gaps.map((i) => [i, 0]) }, at: { cx: u, cy: v, r: Math.min(hw * sx, hh * sy) } };
}

/**
 * Your signature: a rose whose petals are your places, whose turns are your trips and whose reach
 * is your distance. The same year always draws the same one.
 */
export function signature({ places, trips, km }, cx, cy, r, turn = 0) {
  const petals = clamp(places, 2, 24);
  const loops = 2 + (trips % 5);
  const deep = 0.22 + 0.2 * clamp(Math.log10(Math.max(10, km)) / 5);
  return spread((k) => {
    const a = k * TAU * loops;
    const q = (1 - deep) + deep * Math.sin((petals * a) / loops + 0.6 * Math.sin(a / loops));
    return [cx + r * q * Math.cos(a + turn), cy + r * q * Math.sin(a + turn)];
  });
}

/* ---------------- the line itself ---------------- */

/** Between two shapes, the start of the line going first: it flows, it doesn't fade. */
function between(a, b, k) {
  if (k >= 1 || !a) return { pts: b.pts, gaps: b.gaps.map((i) => [i, 0]) };
  const pts = b.pts.map((q, i) => {
    const m = both(k * 1.5 - (0.5 * i) / N);
    const p = a.pts[i];
    // a slight swing on the way, so it bends like something drawn
    const w = Math.sin(m * Math.PI) * 46 * Math.sin(i / 38);
    return [lerp(p[0], q[0], m) + w, lerp(p[1], q[1], m) - w];
  });
  const m = both(k);
  return { pts, gaps: [...a.gaps.map((i) => [i, m]), ...b.gaps.map((i) => [i, 1 - m])] };
}
/** The film's own colours, the same whatever Track is wearing: the six tracks, night and white. */
export const INK = { night: "#0d1033", white: "#ffffff", mist: "#b9c4f2", cobalt: "#2f5dff", sky: "#4fc3ff", mint: "#3fdca4", sun: "#ffd23f", tangerine: "#ff8a35", coral: "#ff4d6d" };
export const TRACKS = ["cobalt", "sky", "mint", "sun", "tangerine", "coral"].map((k) => INK[k]);
/** The colour of each track: the six, or all of them one ink. */
const tracksOf = (scene) => (scene.line ? TRACKS.map(() => INK[scene.line]) : TRACKS);

/** One line, or with `tracks` six of them side by side, each a sixth of the way across. */
function stroke(x, { pts, gaps }, from, to, width, color, tracks = null) {
  const [a, b] = [Math.floor(from * (N - 1)), Math.ceil(to * (N - 1))];
  if (b <= a) return;
  x.lineCap = x.lineJoin = "round";
  const lifts = new Map(gaps);
  const go = (list, w, ink) => {
    x.lineWidth = w;
    x.strokeStyle = ink;
    x.beginPath();
    x.moveTo(...list[a]);
    for (let i = a + 1; i <= b; i++) x[lifts.has(i - 1) ? "moveTo" : "lineTo"](...list[i]);
    x.stroke();
    for (const [i, see] of gaps) if (see > 0.01 && i >= a && i < b) ((x.globalAlpha = see), x.beginPath(), x.moveTo(...list[i]), x.lineTo(...list[i + 1]), x.stroke(), (x.globalAlpha = 1));
  };
  if (!tracks) return go(pts, width, color);
  // Square to the way the line runs, looking a little either side so the tracks bend together
  const side = pts.map((_, i) => {
    let [p, q] = [Math.max(0, i - 2), Math.min(N - 1, i + 2)];
    for (const [g] of gaps) (g >= p && g < i && (p = g + 1), g >= i && g < q && (q = g));
    const [u, v] = [pts[q][0] - pts[p][0], pts[q][1] - pts[p][1]];
    const len = Math.hypot(u, v) || 1;
    return [-v / len, u / len];
  });
  const w = width / 6;
  tracks.forEach((ink, n) => go(pts.map(([px, py], i) => [px + side[i][0] * (n - 2.5) * w, py + side[i][1] * (n - 2.5) * w]), w * 1.12, ink));
}
/** The train or plane at the head of the line, facing the way it's going. */
export function rider(x, pts, at, kind, color, edge, size = 1) {
  const i = clamp(Math.round(at * (N - 1)), 0, N - 1);
  const [a, b] = [pts[Math.max(0, i - 3)], pts[Math.min(N - 1, i + 3)]];
  x.save();
  x.translate(...pts[i]);
  x.rotate(Math.atan2(b[0] - a[0], a[1] - b[1]));
  x.scale(size, size);
  x.beginPath();
  if (kind === "flight") (x.moveTo(0, -34), x.lineTo(24, 24), x.lineTo(0, 11), x.lineTo(-24, 24));
  else x.roundRect(-14, -32, 28, 64, 14);
  x.closePath();
  x.fillStyle = color;
  x.strokeStyle = edge;
  x.lineWidth = 6;
  x.stroke();
  x.fill();
  x.restore();
}

/* ---------------- words ---------------- */

/** Words that rise out of their own line, one after another. */
export function rise(x, text, px, py, size, weight, color, t, { width = 936, lead = 1.3, align = "left" } = {}) {
  font(x, size, weight);
  const rows = [[]];
  let w = 0;
  const gap = x.measureText(" ").width;
  for (const word of String(text).split(" ")) {
    const ww = x.measureText(word).width;
    if (w && w + ww > width) (rows.push([]), (w = 0));
    rows.at(-1).push([word, w, ww]);
    w += ww + gap;
  }
  x.fillStyle = color;
  x.textAlign = "left";
  let n = 0;
  rows.forEach((row, r) => {
    const y = py + r * size * lead;
    const left = align === "center" ? px - (row.at(-1)[1] + row.at(-1)[2]) / 2 : px;
    x.save();
    x.beginPath();
    x.rect(0, y - size * 1.05, W, size * 1.36);
    x.clip();
    for (const [word, at] of row) say(x, word, left + at, y + (1 - out((t - n++ * 0.05) / 0.7)) * size * 1.4);
    x.restore();
  });
  return rows.length;
}
/* ---------------- what's behind it all ---------------- */

// Each colour as three neighbours on the wheel, lit from the top left: they turn, they never just darken
const TURNS = { sun: ["#fff3b0", "#ffcf4a", "#ff8f6b", "#ff9ed2"], mint: ["#e6ffb0", "#4fe0ae", "#5aa9ff", "#fff0a0"], coral: ["#ffd08a", "#ff7a80", "#d982ff", "#fff0a8"], cobalt: ["#37b6ff", "#2f5dff", "#7a2ff0", "#ff6fb5"] };
/** A scene's whole ground: clouds of colour melting into each other under the grain of film; at night, stars and a slow aurora. */
function ground(x, name, H, bleed, t, C) {
  const [left, wide] = [-bleed, W + 2 * bleed];
  const turn = TURNS[name];
  if (!turn) {
    x.fillStyle = C[name];
    x.fillRect(left, 0, wide, H);
    for (const [px, py, r, hue, a] of [[0.12 + 0.06 * Math.sin(t * 0.23), 0.02, 0.75, C.cobalt, 0.34], [0.95 + 0.05 * Math.cos(t * 0.19), 0.3, 0.6, "#8d4dff", 0.24], [0.3 + 0.08 * Math.sin(t * 0.17 + 2), 1.02, 0.6, C.coral, 0.15]]) {
      const g = x.createRadialGradient(px * W, py * H, 0, px * W, py * H, r * W);
      g.addColorStop(0, alpha(hue, a));
      g.addColorStop(1, alpha(hue, 0));
      x.fillStyle = g;
      x.fillRect(left, 0, wide, H);
    }
    for (let i = 0; i < 70; i++) {
      const s = 2 + (i % 4);
      const see = 0.16 + 0.34 * (0.5 + 0.5 * Math.sin(t * (0.7 + (i % 5) * 0.2) + i * 2));
      x.fillStyle = `rgba(255,255,255,${see})`;
      x.fillRect(left + (((i * 7919) % 997) / 997) * wide, (((i * 104729) % 991) / 991) * H * 0.72, s, s);
    }
    return;
  }
  x.fillStyle = turn[1];
  x.fillRect(left, 0, wide, H);
  // Clouds of the others melting into it, each on its own slow way
  const sway = (a, b) => 0.07 * Math.sin(t * a + b);
  for (const [px, py, r, hue, a] of [[0.05 + sway(0.21, 0), 0.1, 0.95, turn[0], 0.95], [1 + sway(0.17, 2), 0.86 + sway(0.13, 1), 1.05, turn[2], 0.95], [0.92 + sway(0.25, 4), 0.02, 0.62, turn[3], 0.9], [0.1, 0.92 + sway(0.19, 3), 0.7, turn[0], 0.55]]) {
    const g = x.createRadialGradient(px * W, py * H, 0, px * W, py * H, r * W);
    g.addColorStop(0, alpha(hue, a));
    g.addColorStop(0.45, alpha(hue, a * 0.5));
    g.addColorStop(1, alpha(hue, 0));
    x.fillStyle = g;
    x.fillRect(left, 0, wide, H);
  }
  grain ||= speckle();
  x.fillStyle = x.createPattern(grain, "repeat");
  x.fillRect(left, 0, wide, H);
}
let grain = null;
/** The grain of film: one small square of it, laid like tiles. */
function speckle() {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const x = c.getContext("2d");
  const d = x.createImageData(256, 256);
  let n = 7;
  for (let i = 0; i < d.data.length; i += 4) {
    n = (n * 16807) % 2147483647;
    d.data[i] = d.data[i + 1] = d.data[i + 2] = n % 2 ? 255 : 10;
    d.data[i + 3] = (n >> 8) % 26;
  }
  x.putImageData(d, 0, 0);
  return c;
}

/* ---------------- the player's one frame ---------------- */

/**
 * One frame. scene and prev: from scenes(); t: seconds into it (Infinity: as it ends up).
 * prevT: how long the one before had been on, so its line leaves from where it was.
 * mark: the address at the foot, for what leaves the phone.
 */
export function frame(x, { scene, prev, prevT = 60, t, H, C, mark = false, bleed = 0 }) {
  const T = Math.min(t, 60);
  const k = prev ? clamp(T / MORPH) : 1;
  const low = scene.last && scene.kicker ? 140 : 0; // a button sits under these words
  const room = H - 760 - low; // above the words
  const s = Math.max(0, T - (prev ? MORPH * 0.55 : 0)); // the scene's own time, once the line is nearly there
  // raw: since the card turned. from: the card before, whose picture this one's grows out of
  const at = { H, C, t: T, cx: W / 2, cy: room / 2 + 30, r: Math.min(500, room / 2 - 60), bleed, prevT: prev ? prevT : 0, raw: T, k, from: prev?.id };
  const was = { ...at, t: prevT, prevT: 0, from: null, k: 1, to: scene.id };
  const shape = scene.shape(at);
  const left = k < 1 && prev.shape(was);
  const into = left && scene.dive && left.zero && dive(left, k, at.cx, at.cy, at.r);
  const line = into ? into.line : between(left, shape, k);
  // One colour melts into the next (one clock for the ground, so it doesn't jump)
  const same = prev && prev.bg === scene.bg;
  ground(x, k < 1 && !same ? prev.bg : scene.bg, H, bleed, (prev && (same || k < 1) ? prevT : 0) + T, C);
  if (k < 1 && !same) {
    x.globalAlpha = both(k);
    ground(x, scene.bg, H, bleed, T, C);
    x.globalAlpha = 1;
  }
  const said = Math.max(0, prevT - MORPH * 0.55); // as far as it had got: a card passed early doesn't give its answer away
  // A board that turns over keeps what it says until it does
  const stay = prev?.num && scene.enter === "flap";
  if (stay && !s) words(x, prev, H, C, said);
  if (prev && k < 0.5) {
    const gone = { ...was, t: Math.max(0, prevT - MORPH * 0.55), pts: line.pts };
    x.save();
    x.globalAlpha = 1 - both(k / 0.5);
    if (!prev.keep || !scene.under) prev.under?.(x, gone); // (the next scene carries on with the same ball)
    if (!into) prev.over?.(x, gone);
    x.translate(0, -90 * both(k / 0.5)); // its words lift away
    if (!stay) words(x, prev, H, C, said);
    x.restore();
  }
  const hit = hitOf(scene);
  const { shake, kick } = after(hit == null ? -1 : s - hit, scene.enter == null);
  const jolt = shake + (scene.jolt?.(s) || 0);
  /** The camera: always leaning in a little, knocked by a hit. */
  const lens = () => {
    const z = 1 + 0.03 * Math.min(1, s / 6) + (prev ? 0.03 * (1 - both(k)) : 0) + kick;
    x.translate(at.cx + Math.sin(T * 90) * jolt, at.cy + Math.cos(T * 70) * jolt);
    x.scale(z, z);
    x.translate(-at.cx, -at.cy);
  };
  x.save();
  lens();
  scene.under?.(x, { ...at, t: s, ...(into ? into.at : {}) });
  const [inkWas, inkNow] = [prev && k < 1 ? tracksOf(prev) : null, tracksOf(scene)];
  const tracks = inkWas ? inkNow.map((c, i) => mix(inkWas[i], c, k)) : inkNow;
  const thick = (of, a) => (typeof of?.width === "function" ? of.width(a) : of?.width || 30);
  const width = lerp(thick(prev, was), thick(scene, { ...at, t: s }), both(k));
  if (into) {
    // Through the 0: it's the ring already, and lets go of its colour for the way ahead
    x.globalAlpha = 1 - 0.8 * clamp((k - 0.65) / 0.35);
    stroke(x, line, 0, 1, width, null, tracks);
    x.globalAlpha = 1;
  } else {
    const had = prev ? (prev.fill ? prev.fill({ ...was, t: said }) : 1) : 0;
    const done = scene.fill ? lerp(had, scene.fill({ ...at, t: s }), both(k)) : prev ? lerp(had, 1, both(k)) : 1;
    if (done < 1 && scene.fill && scene.rest !== false) stroke(x, line, 0, 1, width, alpha(C[scene.ink || "mist"], 0.2 * k));
    stroke(x, line, 0, done, width, null, tracks);
    if (scene.rider) rider(x, line.pts, Math.max(0.01, done), scene.rider, C[scene.ink || "white"], C[scene.bg], (scene.ridden || 1.6) * (k < 1 && prev && !prev.rider ? k : 1));
  }
  scene.over?.(x, { ...at, t: s, pts: line.pts });
  x.restore();
  words(x, scene, H, C, s, prev);
  if (mark) ((x.textAlign = "right"), font(x, 38, 700), (x.fillStyle = C[scene.soft || "mist"]), x.fillText("trackapp.dev", W - 72, H - 72));
}
/** The words, at the foot: a question first, on the cards that have one; then the answer, in its own way (film-punch.js). */
function words(x, scene, H, C, s, prev) {
  const [ink, soft] = [C[scene.ink || "white"], C[scene.soft || "mist"]];
  const foot = H - 250 - (scene.last ? 140 : 0); // the last one has a button under its words
  const text = scene.num || scene.big;
  let t = s - (scene.wait || 0);
  if (scene.ask && t < QUESTION) {
    if (t <= 0) return;
    x.save();
    x.globalAlpha *= clamp((QUESTION - t) / 0.12);
    rise(x, scene.ask, 72, foot - 330, 132, VOICE, ink, t, { width: 936, lead: 1.12 });
    return x.restore();
  }
  if (scene.ask) t -= QUESTION;
  if (!text) return;
  const size = fit(x, text, 330, VOICE, 936);
  const y = foot - 150;
  const how = scene.enter || "slam";
  const landed = t - takes(scene);
  // Most say what's coming; the slam speaks first
  if (scene.kicker) rise(x, scene.kicker, 72, y - (how === "slot" ? 330 : size * 0.78 + 44), 50, 700, C[scene.line || scene.soft || "sun"], how === "slam" ? landed : t);
  if (scene.party) burst(x, W / 2, y - size * 0.35, landed, 64, 900);
  arrive(x, { how, text, px: 72, py: y, size, color: ink, t, H, takes: takes(scene), at: scene.at, reel: scene.reel, was: prev?.num });
  if (scene.sub) rise(x, scene.sub, 72, y + Math.max(90, size * 0.24 + 52), 46, 400, soft, landed - 0.12);
}

/* ---------------- the scenes ---------------- */

/** A stamp on its own paper, in its country's ink: round from a flight, square from a train. since: seconds after it hit. */
const stamp = (x, p, px, py, r, k, since) => {
  if (k <= 0) return;
  const s = k < 1 ? lerp(4.2, 1, k ** 2) : 1;
  const box = (q) => (x.beginPath(), p.kind === "flight" ? x.arc(0, 0, q, 0, TAU) : x.roundRect(-q * 0.92, -q * 0.92, q * 1.84, q * 1.84, q * 0.34));
  x.save();
  x.translate(px, py);
  if (since > 0 && since < 0.5) {
    x.globalAlpha = 1 - since / 0.5; // the thump of it
    x.strokeStyle = "#fff";
    x.lineWidth = 16 * (1 - since / 0.5);
    box(r * (1 + since * 1.1));
    x.stroke();
  }
  x.globalAlpha = clamp(k * 1.6);
  x.rotate(p.tilt);
  x.scale(s, s);
  x.shadowColor = "rgba(20,8,40,.35)";
  x.shadowBlur = 34;
  x.shadowOffsetY = 14;
  x.fillStyle = "#fffaf0";
  box(r);
  x.fill();
  x.shadowColor = "transparent";
  x.strokeStyle = x.fillStyle = p.ink || INK.night;
  x.lineWidth = r * 0.05;
  box(r * 0.93);
  x.stroke();
  x.lineWidth = r * 0.022;
  x.setLineDash([r * 0.06, r * 0.06]);
  box(r * 0.81);
  x.stroke();
  x.setLineDash([]);
  x.textAlign = "center";
  if (p.flag) (font(x, r * 0.36, 400), x.fillText(p.flag, 0, -r * 0.32));
  fit(x, p.code, r * 0.56, 800, r * 1.35);
  x.fillText(p.code, 0, r * (p.flag ? 0.24 : 0.14));
  font(x, r * 0.24, 700);
  x.fillText(p.month, 0, r * (p.flag ? 0.54 : 0.48));
  x.restore();
};
/** A point of the ball on the screen, or null behind it. */
const spotOn = (p, { lon, lat }, cx, cy, r) => {
  const [a, b] = [(-lon * Math.PI) / 180, (lat * Math.PI) / 180];
  const z = p[2] * Math.cos(a) - p[0] * Math.sin(a);
  return p[1] * Math.sin(b) + z * Math.cos(b) > 0.05 ? [cx + (p[0] * Math.cos(a) + p[2] * Math.sin(a)) * r, cy - (p[1] * Math.cos(b) - z * Math.sin(b)) * r] : null;
};
/** The places on the ball, seen from closer as it turns to them. Clipped to the ring, like a window. */
function ball(x, a, S, { lines, grow, near }) {
  const r = a.r * near.zoom;
  x.save();
  x.beginPath();
  x.arc(a.cx, a.cy, a.r - 6, 0, TAU);
  x.clip();
  // (its sun stands to the left of the viewer: evening on one side, city lights on)
  drawBall(x, { real: S.real, sun: [near.lon - 48, 12], fine: Math.min(1, x.getTransform().a), beat: a.t, cx: a.cx, cy: a.cy, r, w: W, h: a.H, lon: near.lon, lat: near.lat, land: S.land, lines, grow, scale: 3.4, col: { sea: alpha(a.C.mist, 0.08), land: alpha(a.C.mist, 0.45), train: a.C.tangerine, flight: a.C.sky } });
  x.restore();
}

/**
 * The film for one year. S: { year, trips, ride, km, round, roundText, lines, view, land, places,
 * minutes, minutesText, longest, delays, onTime, latest, months, who }, all from yearFacts.
 */
export function scenes(S) {
  const list = [];
  const add = (s) => list.push({ dur: 5, say: [s.kicker, s.num || s.big, s.sub].filter(Boolean).join(". "), ...s, hits: [...(s.hits || []), hitOf(s)].filter((h) => h != null) });
  // Spun hard, then turning
  const turning = (t) => ({ lon: S.view.lon - 200 + t * 26 - 620 * (1 - out(t / 2.6)), lat: 14, zoom: 1 });

  add({
    id: "open", bg: "night", dur: 5.4, rider: S.ride, ridden: 2.4, rest: false,
    // The year is written over the whole screen, then pulls back to let the number in
    shape: (a) => {
      const k = both((a.t - 2.05) / 0.7);
      return written(S.written, a.cx, lerp(a.H * 0.47, a.cy, k), lerp(850, Math.min(700, a.r * 1.28), k));
    },
    width: (a) => lerp(168, 128, both((a.t - 2.05) / 0.7)),
    wait: 2.3, party: true,
    fill: (a) => both(a.t / 2),
    kicker: S.owner, num: S.openText, sub: S.openSub,
  });
  if (S.km > 0)
    add({
      id: "distance", bg: "night", keep: true, dive: true, dur: 6.4, enter: "count", at: S.kmAt, width: 54, rider: S.ride, ask: "How far did you go?",
      shape: (a) => ring(a.cx, a.cy, a.r),
      fill: (a) => Math.max(0.012, Math.min(1, S.round) * both((a.t - QUESTION) / 2.4)), // with the count
      under: (x, a) => {
        x.save();
        if (a.from === "open") x.globalAlpha *= clamp(a.k * 4); // the world inside the 0
        ball(x, a, S, { lines: [], grow: 0, near: turning(a.t) });
        x.restore();
      },
      kicker: "You covered", num: S.kmText, sub: S.roundText,
    });
  if (S.lines.length)
    add({
      id: "places", bg: "night", keep: !!S.legs?.length, dur: 6, width: 36, enter: "flap",
      shape: (a) => ring(a.cx, a.cy, a.r),
      under: (x, a) => {
        const k = both(a.t / 2.2);
        const from = turning(Math.max(0, a.prevT - MORPH * 0.55));
        const spin = ((S.view.lon - from.lon + 540) % 360) - 180;
        ball(x, a, S, { lines: S.lines, grow: clamp((a.t - 1.2) / 3.2), near: { lon: from.lon + spin * k + clamp(a.t - 2.2, 0, 5) * 2, lat: lerp(from.lat, S.view.lat, k), zoom: lerp(1, S.view.zoom, k) } });
      },
      over: (x, a) => {
        // Each place says its code as its line lands
        const k = both(a.t / 2.2);
        if (k < 1 || !S.codes) return;
        const near = { lon: S.view.lon + clamp(a.t - 2.2, 0, 5) * 2, lat: S.view.lat };
        const taken = [];
        const seen = new Set();
        S.codes.forEach(([from, to], i) => [[from, 0], [to, 40]].forEach(([code, n]) => {
          if (seen.has(code)) return;
          seen.add(code);
          const p = spotOn(S.lines[i].pts[n], near, a.cx, a.cy, a.r * S.view.zoom);
          if (!p || Math.hypot(p[0] - a.cx, p[1] - a.cy) > a.r - 70 || taken.some((q) => Math.abs(q[0] - p[0]) < 128 && Math.abs(q[1] - p[1]) < 62)) return;
          taken.push(p);
          const z = land((a.t - 2.2 - taken.length * 0.13) / 0.5);
          if (a.t < 2.2 + taken.length * 0.13) return;
          x.save();
          x.translate(p[0], p[1] - 46);
          x.scale(z, z);
          x.beginPath();
          font(x, 38, 800);
          const wide = Math.max(116, x.measureText(code).width + 44);
          x.roundRect(-wide / 2, -30, wide, 58, 29);
          x.fillStyle = a.C.white;
          x.fill();
          x.fillStyle = a.C.night;
          x.textAlign = "center";
          x.fillText(code, 0, 13);
          x.restore();
        }));
      },
      kicker: "It took you to", num: S.placesText, sub: S.fromTo,
    });
  if (S.legs?.length) list.push(replay(S));
  if (S.minutes > 0)
    add({
      id: "time", bg: "sun", line: "night", ink: "night", soft: "night", dur: 6, width: 34, wait: 0.3,
      shape: (a) => ring(a.cx, a.cy, a.r * 0.96),
      over: (x, a) => {
        const e = both(a.t / 3);
        // The hands stop where that many hours would leave them, after three times round at most
        const hours = S.minutes / 60 > 36 ? 24 + ((S.minutes / 60) % 12) : S.minutes / 60;
        // The earth it came from is the clock's own sky
        const seen = a.from ? both(a.k / 0.6) : 1;
        const c = a.from === "replay" ? lerp(0.86, 1, out(a.t / 0.8)) : out((a.t - 0.1) / 0.8);
        x.save();
        x.globalAlpha *= seen;
        // The days and nights those hours went through
        skyAt(x, a.cx, a.cy, a.r * 0.93 * c, 6 + hours * e, a.t);
        // The long hand leaves the way it came behind it, gone once it stops
        const going = clamp((3 - a.t) / 0.8) * 0.5;
        for (let i = 0; i < 26 && going > 0; i++) {
          const q = hours * TAU * e - i * 0.075;
          if (q < 0) break;
          x.fillStyle = alpha(a.C.coral, going * (1 - i / 26) ** 1.6);
          x.beginPath();
          x.moveTo(a.cx, a.cy);
          x.arc(a.cx, a.cy, a.r * 0.7 * c, q - Math.PI / 2 - 0.078, q - Math.PI / 2);
          x.fill();
        }
        x.lineCap = "round";
        for (let i = 0; i < 12; i++) {
          const g = out((a.t - i * 0.04) / 0.6) * (i % 3 ? 22 : 44);
          const [u, v] = [Math.sin((i * TAU) / 12), -Math.cos((i * TAU) / 12)];
          x.strokeStyle = a.C.white;
          x.lineWidth = 12;
          x.beginPath();
          x.moveTo(a.cx + u * a.r * 0.86, a.cy + v * a.r * 0.86);
          x.lineTo(a.cx + u * (a.r * 0.86 - g), a.cy + v * (a.r * 0.86 - g));
          x.stroke();
        }
        for (const [turns, len, w, col] of [[hours / 12, 0.42, 34, "white"], [hours, 0.7, 20, "coral"]]) {
          const q = turns * TAU * e;
          x.strokeStyle = a.C[col];
          x.lineWidth = w;
          x.beginPath();
          x.moveTo(a.cx, a.cy);
          x.lineTo(a.cx + Math.sin(q) * a.r * len * c, a.cy - Math.cos(q) * a.r * len * c);
          x.stroke();
        }
        x.restore();
      },
      kicker: "On board for", num: S.minutesText, enter: "count", takes: 3 - 0.3, at: S.minutesAt, sub: S.minutesNote,
    });
  if (S.longest)
    add({
      id: "longest", bg: "cobalt", line: "white", soft: "white", dur: 5.6, width: 30, enter: "tow", rider: S.longest.kind, ridden: 2.3,
      under: (x, a) => rush(x, a.H, a.bleed, a.t, S.longest.kind === "flight" ? -0.35 : 0, clamp(a.t / 0.3) * (1 - 0.75 * both((a.t - 2) / 1))),
      shape: (a) => spread((k) => [130 + 820 * k, a.cy + 230 - Math.sin(k * Math.PI) * (S.longest.kind === "flight" ? a.r * 1.25 : 60 + 26 * Math.sin(k * 21))]),
      fill: (a) => both((a.t - 0.1) / 2.3),
      over: (x, a) => {
        S.longest.ends.forEach((e, i) => {
          const px = i ? 950 : 130;
          x.fillStyle = a.C.white;
          x.beginPath();
          x.arc(px, a.cy + 230, 26 * land((a.t - i * 2.1) / 0.7), 0, TAU);
          x.fill();
          font(x, 150, 800);
          rise(x, e.code, i ? 1008 - x.measureText(e.code).width : 72, a.cy + 425, 150, 800, a.C.white, a.t - i * 2.1, { width: 2000 });
        });
      },
      kicker: "Your longest trip", num: S.longest.text, sub: S.longest.names,
    });
  /** Where the longest delay's label sits: { x, y, half its width }. */
  const late = (x, a) => {
    font(x, 76, 800);
    const half = x.measureText(S.latest).width / 2 + 34;
    const px = 72 + (936 * (S.delays.indexOf(Math.max(...S.delays)) + 0.5)) / S.delays.length;
    return { x: clamp(px, 72 + half, 1008 - half), y: a.cy - a.r * 0.75 - 96, half };
  };
  const last = S.months.length - 1;
  /** The sun over the busiest month. */
  const sunAt = (a) => ({ x: clamp(72 + (936 * (S.busiest?.i || 0)) / last, 220, 860), y: a.cy + a.r * 0.3 - a.r * 1.05, r: a.r * 0.34 });
  if (S.delays.length > 1)
    add({
      id: "rhythm", bg: "night", dur: 5.4, width: 54, enter: "beat",
      hits: S.latest ? [1.35] : [], jolt: (t) => (S.latest && t > 1.35 ? 16 * Math.exp(-(t - 1.35) * 9) : 0),
      shape: (a) => {
        const n = S.delays.length;
        const top = Math.max(30, ...S.delays);
        const wide = Math.min(46, 380 / n);
        const sway = Math.min(1, Math.max(0, a.t - 1)) * 4;
        return spread((k) => {
          const px = 72 + 936 * k;
          let y = a.cy + a.r * 0.6 + Math.sin(k * 26 + a.t * 3) * sway;
          S.delays.forEach((d, i) => (y -= (Math.max(d, -20) / top) * a.r * 1.35 * Math.exp(-(((px - (72 + (936 * (i + 0.5)) / n)) / wide) ** 2))));
          return [px, y];
        });
      },
      fill: (a) => both(a.t / 2),
      over: (x, a) => {
        // Its light falls below it, as far as the line has been drawn
        const foot = a.cy + a.r * 1.25;
        x.save();
        x.beginPath();
        x.rect(0, 0, 72 + 936 * both(a.t / 2), foot);
        x.clip();
        const g = x.createLinearGradient(0, a.cy - a.r * 0.7, 0, foot);
        for (const [at, ink, see] of [[0, "coral", 0.5], [0.45, "tangerine", 0.24], [0.75, "cobalt", 0.2], [1, "cobalt", 0]]) g.addColorStop(at, alpha(a.C[ink], see));
        x.fillStyle = g;
        x.beginPath();
        x.moveTo(72, foot);
        for (const [px, py] of a.pts) x.lineTo(px, py + 20);
        x.lineTo(1008, foot);
        x.fill();
        x.restore();
        if (!S.latest) return;
        const k = land((a.t - 1.35) / 0.8);
        if (a.t < 1.35) return;
        const pill = late(x, a);
        x.save();
        x.translate(pill.x, pill.y);
        x.scale(k, k);
        if (a.to !== "months") {
          x.fillStyle = a.C.sun; // (it goes on to be the next card's sun)
          x.beginPath();
          x.roundRect(-pill.half, -74, pill.half * 2, 148, 74);
          x.fill();
        }
        font(x, 76, 800);
        x.fillStyle = a.C.night;
        x.textAlign = "center";
        x.fillText(S.latest, 0, 27);
        x.restore();
      },
      kicker: "The rhythm of your arrivals", num: S.onTime, sub: S.latest ? `arrived within 15 minutes. The tallest peak: ${S.latestAt}` : "arrived within 15 minutes",
    });
  if (S.busiest)
    add({
      id: "months", bg: "mint", line: "night", ink: "night", soft: "night", dur: 4.6, width: 20, enter: "grow", wait: 0.5,
      shape: (a) => {
        const top = Math.max(...S.months);
        return spread((k) => {
          const m = k * last;
          const y = S.months.reduce((n, v, i) => n + (v / top) * Math.exp(-(((m - i) / 0.52) ** 2)), 0);
          return [72 + 936 * k, a.cy + a.r * 0.62 - Math.min(1.05, y) * a.r * 1.05];
        });
      },
      under: (x, a) => {
        wall(x, S.busiest.name, a.cy + a.r * 0.7, a.bleed, a.t, a.C.night, 0.085);
        if (a.to === "stamps") return; // it has gone on to be a stamp
        // The label over the longest delay rounds itself into the sun; without one, it rises
        const sun = sunAt(a);
        const label = a.from === "rhythm" && S.latest ? late(x, a) : null;
        const e = label ? both(a.raw / 1.25) : out((a.t - 0.2) / 1.8);
        const [u, v] = [lerp(label?.x ?? sun.x, sun.x, e), lerp(label?.y ?? sun.y + a.r * 1.05, sun.y, e)];
        for (const [size, see] of [[2.12, 0.16], [1.53, 0.28]]) {
          x.fillStyle = alpha(a.C.sun, see * (label ? e : 1));
          x.beginPath();
          x.arc(u, v, sun.r * size * (1 + 0.04 * Math.sin(a.t * 1.6 + size * 3)), 0, TAU);
          x.fill();
        }
        const [hw, hh] = [lerp(label?.half ?? sun.r, sun.r, e), lerp(label ? 74 : sun.r, sun.r, e)];
        x.fillStyle = a.C.sun;
        x.beginPath();
        x.roundRect(u - hw, v - hh, hw * 2, hh * 2, Math.min(hw, hh));
        x.fill();
      },
      over: (x, a) => {
        const k = out(a.t / 1.2);
        x.save();
        x.beginPath();
        x.moveTo(72, a.cy + a.r * 0.74);
        for (const q of a.pts) x.lineTo(...q);
        x.lineTo(1008, a.cy + a.r * 0.74);
        x.closePath();
        x.globalAlpha = k;
        const g = x.createLinearGradient(0, a.cy - a.r * 0.4, 0, a.cy + a.r * 0.74);
        g.addColorStop(0, "#7a4df5");
        g.addColorStop(1, a.C.cobalt);
        x.fillStyle = g;
        x.fill();
        // The sun on the water
        x.clip();
        const px = clamp(72 + (936 * S.busiest.i) / last, 220, 860);
        x.fillStyle = a.C.sun;
        for (let i = 0; i < 7; i++) {
          const w = a.r * (0.34 - i * 0.03) * (0.8 + 0.2 * Math.sin(a.t * 2 + i * 1.7));
          x.globalAlpha = k * (0.62 - i * 0.07);
          x.beginPath();
          x.roundRect(px - w, a.cy + a.r * (0.68 - i * 0.075), w * 2, 9, 5);
          x.fill();
        }
        x.restore();
        S.ticks.forEach((m, i) => rise(x, m, 72 + (936 * i) / last, a.cy + a.r * 0.74 + 70, 38, i === S.busiest.i ? 800 : 400, a.C.night, a.t - 0.4 - i * 0.05, { align: "center" }));
      },
      kicker: S.busiest.kicker, big: S.busiest.name, sub: S.busiest.text,
    });
  const nine = S.places.slice(-9);
  const when = (i) => 0.25 + i * 0.25; // two to the half second
  const across = nine.length < 5 ? Math.min(2, nine.length) : 3;
  const size = across < 3 ? 214 : 160;
  const cell = (i, a) => {
    const row = Math.floor(i / across);
    const inRow = Math.min(across, nine.length - row * across);
    const rows = Math.ceil(nine.length / across);
    return [a.cx + ((i % across) - (inRow - 1) / 2) * size * 2.06, a.cy + (row - (rows - 1) / 2) * size * 2];
  };
  if (nine.length) {
    add({
      id: "stamps", bg: "coral", line: "night", ink: "night", soft: "night", dur: 3.4 + nine.length * 0.25, width: 6, enter: "stamp", takes: 0.45 + nine.length * 0.25,
      // The count goes up with every one that lands
      at: (t) => {
        const i = nine.findLastIndex((_, n) => t >= when(n) + 0.2);
        return i < 0 ? null : { text: S.placesAt(S.places.length - nine.length + i + 1), since: t - when(i) - 0.2 };
      },
      under: (x, a) => {
        if (a.from !== "months" || a.t > when(0) + 0.2) return;
        const [sun, e, to] = [sunAt(a), both(a.raw / 1), cell(0, a)];
        x.fillStyle = mix(INK.sun, "#fffaf0", e);
        x.beginPath();
        x.arc(lerp(sun.x, to[0], e), lerp(sun.y, to[1], e), lerp(sun.r, size, e), 0, TAU);
        x.fill();
      },
      shape: (a) => ring(...cell(nine.length - 1, a), size),
      hits: nine.map((_, i) => when(i) + 0.2),
      jolt: (t) => nine.reduce((n, _, i) => n + (t > when(i) + 0.2 ? 12 * Math.exp(-(t - when(i) - 0.2) * 13) : 0), 0),
      over: (x, a) => a.to !== "you" && nine.forEach((p, i) => stamp(x, p, ...cell(i, a), size, clamp((a.t - when(i)) / 0.2), a.t - when(i) - 0.2)),
      kicker: "Stamped into your collection", num: S.placesText, sub: S.places.length > 9 ? "Here are the last nine" : "Every station and airport you passed through",
    });
  }
  add({
    id: "you", bg: "night", dur: S.who ? 7.6 : 5, width: 46, party: true,
    ...(S.who ? { ask: "So what kind of traveller were you?", enter: "slot", reel: S.kinds.filter((k) => k !== S.who.name) } : { enter: "grow" }),
    // Your places leave their stamps and go to be its petals
    over: (x, a) => {
      if (a.from !== "stamps") return;
      nine.forEach((p, i) => {
        const e = both((a.raw - i * 0.05) / 1.15);
        const off = clamp((a.raw - i * 0.05 - 1.05) / 0.35);
        if (off >= 1) return;
        const [[u, v], [q, w]] = [cell(i, a), a.pts[Math.round(((i + 0.5) / nine.length) * (N - 1))]];
        x.save();
        x.globalAlpha *= 1 - off;
        stamp(x, { ...p, tilt: p.tilt + e * 2.2 }, lerp(u, q, e), lerp(v, w, e) - Math.sin(e * Math.PI) * 120, lerp(size, 26, e), 1, 9);
        x.restore();
      });
    },
    shape: (a) => signature(S.sig, a.cx, a.cy, a.r * 0.98 * (1 + 0.015 * Math.sin(a.t * 1.7)), a.t * 0.16 + 5 * out(a.t / 3)),
    fill: (a) => both(a.t / 2.6),
    rest: false,
    kicker: S.who ? "Your travel type" : "Your year, as one line", big: S.who?.name || "Yours alone", sub: S.who?.why || S.sigText,
  });
  add({
    id: "end", bg: "night", dur: Infinity, width: 18, last: true,
    shape: (a) => signature(S.sig, 830, 350, 150, (a.prevT + a.t) * 0.16 + 5),
    // Your earth comes up from the foot of the card, every trip lit
    under: (x, a) => {
      const top = 740 + Math.ceil(S.sum.length / 2) * 180 + 90;
      const r = 960;
      const up = (1 - out((a.t - 0.2) / 1.8)) * 700;
      drawBall(x, { real: S.real, sun: [S.view.lon - 62, 20], fine: Math.min(1, x.getTransform().a), beat: a.t, cx: a.cx, cy: top + r + up, r, w: W, h: a.H, lon: S.view.lon + a.t * 0.4, lat: S.view.lat - 38, land: S.land, lines: S.lines, grow: clamp((a.t - 1) / 2.6), scale: 3.4, col: { sea: alpha(a.C.mist, 0.1), land: alpha(a.C.mist, 0.7), flight: a.C.sky, train: a.C.tangerine } });
      const g = x.createLinearGradient(0, a.H - 760, 0, a.H);
      g.addColorStop(0, alpha(a.C.night, 0));
      g.addColorStop(1, alpha(a.C.night, 0.86));
      x.fillStyle = g;
      x.fillRect(-a.bleed, a.H - 760, W + 2 * a.bleed, 760);
    },
    over: (x, a) => {
      burst(x, 400, 380, a.t - 0.35, 64, 900);
      rise(x, S.endTitle, 72, 450, fit(x, S.endTitle, 220, VOICE, 560), VOICE, a.C.white, a.t, { width: 2000 });
      rise(x, S.endLine, 72, 530, 46, 700, a.C.white, a.t - 0.1);
      S.sum.forEach(([key, val], i) => {
        const [px, py] = [72 + (i % 2) * 480, 740 + Math.floor(i / 2) * 180];
        rise(x, key, px, py, 38, 400, a.C.mist, a.t - 0.25 - i * 0.07, { width: 440 });
        font(x, 72, 800);
        rise(x, val, px, py + 84, fit(x, val, 72, 800, 440), 800, a.C.white, a.t - 0.3 - i * 0.07, { width: 2000 });
      });
    },
    say: `${S.endTitle}. ${S.sum.map(([k, v]) => `${k}: ${v}`).join(". ")}`,
  });
  return list;
}

/** Two years side by side: yours and a friend's. A, B: { name, sig, km, trips, places, minutes, share }, B null alone. */
export function duel(D) {
  const two = !!D.b;
  const pair = (a, r) => (two ? [[a.cx, a.cy - r * 1.08], [a.cx, a.cy + r * 1.08]] : [[a.cx, a.cy]]);
  /** One line, both signatures: lifted once, half way. */
  const signs = (a, r, turn) => {
    const at = pair(a, r);
    const one = signature(D.a.sig, ...at[0], r, turn).pts;
    if (!two) return { pts: one, gaps: [] };
    const other = signature(D.b.sig, ...at[1], r, -turn).pts;
    const h = N / 2;
    const every = (p) => Array.from({ length: h }, (_, i) => p[Math.round((i * (N - 1)) / (h - 1))]);
    return { pts: [...every(one), ...every(other)], gaps: [h - 1] };
  };
  const list = [{ id: "meet", bg: "night", width: 24, shape: (a) => signs(a, two ? a.r * 0.62 : a.r, a.t * 0.16), fill: (a) => both(a.t / 2.8), rest: false, party: true, kicker: D.year, big: D.title, sub: D.sub }];
  for (const r of D.races)
    list.push({
      id: r.id, enter: { km: "tow", time: "beat" }[r.id] || "grow", bg: r.bg, line: r.line, ink: r.ink, soft: r.ink, width: 26,
      shape: (a) => spread((k) => [72 + 936 * k, a.cy]),
      over: (x, a) => {
        // Two lanes, and how far down its lane each of you got
        const top = Math.max(r.a, r.b, 1);
        [[D.a.name, r.a, r.aText, -1], [D.b.name, r.b, r.bText, 1]].forEach(([name, v, text, up], i) => {
          const y = a.cy + up * a.r * 0.62 + (up < 0 ? 40 : 0);
          const col = a.C[i ? r.two : r.one];
          const end = 100 + 880 * Math.max(0.04, v / top) * both((a.t - 0.2) / 2.2);
          x.lineCap = "round";
          for (const [to, w, c] of [[980, 56, alpha(a.C[r.ink], 0.12)], [end, 56, col]]) ((x.strokeStyle = c), (x.lineWidth = w), x.beginPath(), x.moveTo(100, y), x.lineTo(to, y), x.stroke());
          rider(x, Array.from({ length: N }, (_, n) => [end - 10 - N + n, y]), 1, r.ride[i], a.C[r.ink], col, 1);
          font(x, 64, 800);
          const room = 900 - x.measureText(text).width;
          rise(x, name, 72, y - 64, fit(x, name, 46, 700, room), 700, a.C[r.ink], a.t - 0.2, { width: 2000 });
          font(x, 64, 800);
          rise(x, text, 1008 - x.measureText(text).width, y - 64, 64, 800, a.C[r.ink], a.t - 1.6, { width: 2000 });
        });
      },
      kicker: r.kicker, big: r.big, sub: r.sub,
    });
  if (D.both)
    list.push({
      id: "both", enter: "grow", bg: "night", width: 24, shape: (a) => signs(a, a.r * 0.62, a.t * 0.16),
      kicker: "Places you've both been", num: D.both.n, sub: D.both.text,
    });
  const last = list.at(-1);
  last.last = true;
  last.dur = Infinity;
  return list.map((s) => ({ dur: 5.4, say: [s.kicker, s.num || s.big, s.sub].filter(Boolean).join(". "), ...s }));
}

/* ---------------- a video of it ---------------- */

/** The film as a video, a little quicker than on the screen. on(0..1): how far it has got. → the video, or null when stopped. */
export function record(list, C, { on, signal }) {
  const c = Object.assign(document.createElement("canvas"), { width: WIDE, height: HIGH });
  const x = c.getContext("2d", { alpha: false });
  const PACE = 1.1;
  const cut = list.map((s) => (s.last ? 5.6 : s.full ? s.dur : Math.max(4, s.dur - 0.7)));
  return filmed(c, cut.reduce((a, b) => a + b, 0) / PACE, (at) => {
    let i = 0;
    let t = at * PACE;
    while (i < cut.length - 1 && t > cut[i]) t -= cut[i++];
    frame(x, { scene: list[i], prev: list[i - 1], prevT: cut[i - 1], t, H: HIGH, C, mark: true });
  }, { on, signal });
}
