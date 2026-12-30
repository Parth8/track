// What makes the film hit: numbers that slam down, the six tracks wiping one card off the next, sparks,
// and rushing lines. Everything here is a pure function of its own time, like the rest of the film.

import { both, clamp, fit, INK, lerp, out, say, TRACKS, VOICE, W } from "./film.js";

const TAU = Math.PI * 2;
/** A steady pseudo-random number for a whole number: the same sparks every time. */
const rnd = (n) => ((Math.sin(n * 127.1) * 43758.5453) % 1 + 1) % 1;
/** Down past the mark, back, still. */
const drop = (k) => ((k = clamp(k)), k === 1 ? 1 : 1 - 2 ** (-9 * k) * Math.cos(k * 9));

/** A number's first moment is this long, filling the screen; then it falls to its place, and this is when it hits. */
const HOLD = 0.3;
export const HIT = HOLD + 0.09;
export const QUESTION = 1.35; // how long a card's question stands before its answer
export const REEL = 1.25;
/** When a card's number hits, in the card's own time. Null for one with no number. */
export const hitOf = (s) => (s.num || s.big ? (s.wait || 0) + (s.ask ? QUESTION : 0) + (s.reel ? REEL : 0) + 0.1 + HIT : null);
/** What a hit does to everything else: { shake, kick } at t seconds after it. */
export const after = (t) => (t < 0 || t > 1.2 ? { shake: 0, kick: 0 } : { shake: 20 * Math.exp(-t * 11), kick: 0.075 * Math.exp(-t * 6) });

/** Words that arrive filling the screen, their digits still spinning, and slam into place with the six colours behind them. */
export function slam(x, text, px, py, size, color, t, H) {
  if (t <= 0) return;
  const s = fit(x, text, size, VOICE, 936);
  const w = x.measureText(text).width;
  const big = Math.max(1.6, 860 / s);
  const pose = (at) => {
    const k = drop((at - HOLD) / 0.5);
    const z = lerp(big * (1.12 - 0.12 * clamp(at / HOLD)), 1, k);
    return [z, lerp(W / 2 - (w * z) / 2 + 60 - at * 130, px, k), lerp(H * 0.47 + s * z * 0.34, py, k)];
  };
  let n = 0;
  const shown = text.replace(/\d/g, (d) => (t > HOLD + n++ * 0.045 + 0.06 ? d : String((Math.floor(t * 26) * 7 + n * 3) % 10)));
  const put = (at, ink, see) => {
    const [z, u, v] = pose(at);
    x.save();
    x.globalAlpha *= see;
    x.translate(u, v);
    x.scale(z, z);
    x.fillStyle = ink;
    say(x, shown, 0, 0);
    x.restore();
  };
  x.textAlign = "left";
  // Its path down, in the colours of the tracks
  if (t < HOLD + 0.55) for (let i = 5; i >= 0; i--) if (t - (i + 1) * 0.028 > 0) put(t - (i + 1) * 0.028, TRACKS[i], 0.92);
  put(t, color, clamp(t / 0.05));
}

/** Sparks out of a point, in the colours of the tracks. */
export function burst(x, cx, cy, t, count, reach = 620) {
  if (t <= 0 || t > 1.5) return;
  x.lineCap = "round";
  for (let i = 0; i < count; i++) {
    const a = (i / count) * TAU + rnd(i) * 0.5;
    const far = reach * (0.45 + rnd(i + 50) * 0.75);
    const life = 0.7 + rnd(i + 9) * 0.7;
    const k = out(t / life);
    const tail = out(Math.max(0, t - 0.09) / life);
    const fall = 260 * t * t;
    x.globalAlpha = clamp((life - t) / 0.35);
    if (x.globalAlpha <= 0) continue;
    x.strokeStyle = TRACKS[i % 6];
    x.lineWidth = 8 + rnd(i + 20) * 12;
    x.beginPath();
    x.moveTo(cx + Math.cos(a) * far * tail, cy + Math.sin(a) * far * tail * 0.8 + fall);
    x.lineTo(cx + Math.cos(a) * far * k, cy + Math.sin(a) * far * k * 0.8 + fall);
    x.stroke();
  }
  x.globalAlpha = 1;
}

/** Lines rushing past, at an angle, as fast as `speed` (0 to 1). */
export function rush(x, H, bleed, t, angle, speed, ink = "#ffffff") {
  if (speed <= 0.01) return;
  const L = Math.hypot(W + 2 * bleed, H);
  x.save();
  x.translate(W / 2, H / 2);
  x.rotate(angle);
  x.lineCap = "round";
  x.strokeStyle = ink;
  for (let i = 0; i < 34; i++) {
    const long = (120 + rnd(i) * 420) * speed;
    const fast = 1500 + rnd(i + 40) * 2600;
    const px = L / 2 - ((t * fast + rnd(i + 80) * L * 1.6) % (L * 1.6)) + L * 0.3;
    x.globalAlpha = (0.12 + rnd(i + 11) * 0.3) * speed;
    x.lineWidth = 3 + rnd(i + 31) * 7;
    x.beginPath();
    x.moveTo(px, (rnd(i + 7) - 0.5) * L);
    x.lineTo(px + long, (rnd(i + 7) - 0.5) * L);
    x.stroke();
  }
  x.restore();
}

const WAYS = [0.32, -1.25, Math.PI - 0.32, 1.25]; // from the left, up from the foot, from the right, down from the top
const BAND = 170;
/** The six tracks crossing the screen: what they've passed is the next card. k: 0 to 1. n: which card, so no two in a row come the same way. */
export function wipe(H, bleed, k, n) {
  const L = Math.hypot(W + 2 * bleed, H) / 2 + 60;
  const way = WAYS[n % WAYS.length];
  const edge = lerp(-L, L + 6 * BAND, both(k));
  const box = (x, a, b) => {
    x.translate(W / 2, H / 2);
    x.rotate(way);
    x.beginPath();
    x.rect(a, -L * 1.2, Math.max(0, b - a), L * 2.4);
    x.rotate(-way);
    x.translate(-W / 2, -H / 2);
  };
  return {
    clip: (x) => (box(x, -L * 1.2, edge - 6 * BAND), x.clip()),
    bands: (x) => TRACKS.forEach((ink, i) => (box(x, edge - (6 - i) * BAND, edge - (5 - i) * BAND + 2), (x.fillStyle = ink), x.fill())),
  };
}

/** One word again and again, rows sliding against each other: a wall to stand something in front of. */
export function wall(x, text, H, bleed, t, ink, see, size = 250) {
  fit(x, text, size, VOICE, 9999);
  const w = x.measureText(`${text}  `).width;
  x.textAlign = "left";
  x.fillStyle = ink;
  for (let r = 0; r * size * 0.98 < H + size; r++) {
    const way = r % 2 ? 1 : -1;
    const off = (((t * 90 * way + r * w * 0.37) % w) + w) % w;
    x.globalAlpha = see * out((t - r * 0.05) / 0.4);
    for (let px = -bleed - w + off; px < W + bleed; px += w) x.fillText(text, px, r * size * 0.98 + size * 0.6);
  }
  x.globalAlpha = 1;
}

/** The sky at an hour, in a circle: the sun and the moon going round, day turning to night and back. */
export function skyAt(x, cx, cy, r, hour, t) {
  const phi = (hour / 24) * TAU + Math.PI; // noon at the top
  const day = clamp(0.5 - Math.cos((hour / 24) * TAU) * 0.75);
  const edge = clamp(1 - Math.abs(day - 0.5) * 2.2);
  const blend = (a, b, k) => `rgb(${[1, 3, 5].map((i) => Math.round(lerp(parseInt(a.slice(i, i + 2), 16), parseInt(b.slice(i, i + 2), 16), k))).join(",")})`;
  x.save();
  x.beginPath();
  x.arc(cx, cy, r, 0, TAU);
  x.clip();
  const g = x.createLinearGradient(0, cy - r, 0, cy + r);
  g.addColorStop(0, blend("#0b0f3a", "#2f7dff", day));
  g.addColorStop(1, blend("#2b1f6b", "#9fe4ff", day));
  x.fillStyle = g;
  x.fillRect(cx - r, cy - r, 2 * r, 2 * r);
  const dusk = x.createLinearGradient(0, cy, 0, cy + r);
  dusk.addColorStop(0, "rgba(255,120,90,0)");
  dusk.addColorStop(1, `rgba(255,120,90,${0.85 * edge})`);
  x.fillStyle = dusk;
  x.fillRect(cx - r, cy, 2 * r, r);
  x.fillStyle = "#fff";
  for (let i = 0; i < 40; i++) {
    x.globalAlpha = (1 - day) * (0.4 + 0.5 * rnd(i + 3)) * (0.7 + 0.3 * Math.sin(t * 3 + i));
    x.fillRect(cx + (rnd(i) - 0.5) * 2 * r, cy + (rnd(i + 60) - 0.5) * 2 * r, 5, 5);
  }
  x.globalAlpha = 1;
  for (const [a, size, ink, halo] of [[phi, 0.17, INK.sun, "rgba(255,210,63,.3)"], [phi + Math.PI, 0.13, "#f4f1ff", "rgba(244,241,255,.16)"]]) {
    const [u, v] = [cx + Math.sin(a) * r * 0.66, cy - Math.cos(a) * r * 0.66];
    for (const [s, c] of [[size * 1.7, halo], [size, ink]]) (x.beginPath(), x.arc(u, v, r * s, 0, TAU), (x.fillStyle = c), x.fill());
  }
  x.restore();
  return day;
}
