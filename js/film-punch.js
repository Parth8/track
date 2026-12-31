// How the film's numbers arrive, each in a way its own picture gives it: the opening one slams, a distance
// counts up with the ring, a board flips over, a plane tows one in, one jumps on the beat, one grows like
// the hills behind it, and a reel spins to the last. With them sparks, rushing lines and the clock's sky.
// Everything here is a pure function of its own time, like the rest of the film.

import { both, clamp, fit, INK, lerp, out, say, TRACKS, VOICE, W } from "./film.js";

const TAU = Math.PI * 2;
/** A steady pseudo-random number for a whole number: the same sparks every time. */
const rnd = (n) => ((Math.sin(n * 127.1) * 43758.5453) % 1 + 1) % 1;
/** Down past the mark, back, still. */
const drop = (k) => ((k = clamp(k)), k === 1 ? 1 : 1 - 2 ** (-9 * k) * Math.cos(k * 9));

/** The slam's first moment is this long, filling the screen; then it falls. */
const HOLD = 0.3;
export const QUESTION = 1.35; // how long a card's question stands before its answer
/** How long each way in takes, until the number is there. */
export const TAKES = { slam: 0.1 + HOLD + 0.09, count: 2.4, flap: 1, tow: 2.3, beat: 2, grow: 0.75, stamp: 0, slot: 2.1 };
export const takes = (s) => s.takes ?? TAKES[s.enter || "slam"];
/** When a card's number is there, in the card's own time: the player buzzes on it. Null for one with no number. */
export const hitOf = (s) => (s.num || s.big ? (s.wait || 0) + (s.ask ? QUESTION : 0) + takes(s) : null);
/** What that does to everything else: { shake, kick } at t seconds after it. Only the slam shakes. */
export const after = (t, hard = true) => (t < 0 || t > 1.2 ? { shake: 0, kick: 0 } : { shake: hard ? 20 * Math.exp(-t * 11) : 0, kick: (hard ? 0.075 : 0.022) * Math.exp(-t * 6) });

/** Words that arrive filling the screen, their digits still spinning, and slam into place with the six colours behind them. */
function slam(x, text, px, py, size, color, t, H) {
  t -= 0.1;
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

/** Each letter with its place along the line: [letter, x, width]. */
const letters = (x, text) => {
  let at = 0;
  return [...text].map((c) => {
    const w = x.measureText(c).width;
    const l = [c, at, w];
    at += w;
    return l;
  });
};
/** Each letter drawn through how(i, x, width) → { dy, sx, sy, see } from its foot. */
const each = (x, text, px, py, how) => {
  letters(x, text).forEach(([c, at, w], i) => {
    const { dx = 0, dy = 0, sx = 1, sy = 1, see = 1, tilt = 0 } = how(i, at, w);
    if (see <= 0 || !sx || !sy) return;
    x.save();
    x.globalAlpha *= clamp(see);
    x.translate(px + at + w / 2 + dx, py + dy);
    x.rotate(tilt);
    x.scale(sx, sy);
    say(x, c, -w / 2, 0);
    x.restore();
  });
};
/**
 * The number (or name) of a card on its way in. e: { how, text, px, py, size, color, t, H, takes, at }.
 * at(k): the words at k of the way, for one that counts.
 */
export function arrive(x, e) {
  const { how, text, px, py, size, color, t, H } = e;
  if (t <= 0) return;
  if (how === "slam") return slam(x, text, px, py, size, color, t, H);
  const k = clamp(t / (e.takes || 0.001));
  x.textAlign = "left";
  fit(x, text, size, VOICE, 936);
  x.fillStyle = color;
  if (how === "count") {
    // As far as the picture has got, growing as it goes, and a nod when it's there
    const now = k < 1 ? e.at(both(k)) : text;
    fit(x, now.length > text.length ? now : text, size, VOICE, 936);
    const z = lerp(0.8, 1, k) + 0.07 * Math.exp(-Math.max(0, t - e.takes) * 7) * (k === 1 ? 1 : 0);
    x.save();
    x.translate(px, py);
    x.scale(z, z);
    x.fillStyle = color;
    say(x, now, 0, 0);
    return x.restore();
  }
  if (how === "flap") {
    // A station board: what was there turns over, letter by letter
    const old = e.was || "";
    return each(x, text, px, py, (i) => {
      const f = clamp((t - i * 0.055) / 0.42);
      return { sy: f < 0.5 ? 0 : drop((f - 0.5) * 2), see: f < 0.5 ? 0 : 1 };
    }), void (k < 1 && old && (fit(x, old, size, VOICE, 936), each(x, old, px, py, (i) => ({ sy: Math.max(0, 1 - clamp((t - i * 0.055) / 0.21)) }))));
  }
  if (how === "tow") {
    // Behind the plane like a banner, still waving once it's there
    const wave = 26 * Math.exp(-Math.max(0, t - e.takes) * 1.6);
    const all = x.measureText(text).width;
    const front = lerp(-60, all + 60, both(k));
    return each(x, text, px, py, (i, at, w) => ({ dx: -90 * (1 - out((front - at) / 300)), dy: Math.sin(t * 7 - i * 0.7) * wave, tilt: Math.cos(t * 7 - i * 0.7) * wave * 0.0035, see: (front - at - w * 0.2) / 90 }));
  }
  if (how === "beat") {
    // The line above goes over them, and each jumps as it's passed
    const head = both(k) * 1000;
    return each(x, text, px, py, (i, at, w) => {
      const since = (head - at - w / 2) / 420 + Math.max(0, t - e.takes);
      return since <= 0 ? { see: 0 } : { dy: -120 * Math.exp(-since * 3.4) * Math.abs(Math.cos(since * 6)), sy: 1 + 0.35 * Math.exp(-since * 5), see: since * 9 };
    });
  }
  if (how === "grow") return each(x, text, px, py, (i) => ({ sy: drop((t - i * 0.05) / 0.8) }));
  if (how === "stamp") {
    const now = e.at(t);
    if (!now) return;
    const z = 1 + 0.16 * Math.exp(-now.since * 11);
    x.save();
    x.translate(px, py);
    x.scale(z, z);
    say(x, now.text, 0, 0);
    return x.restore();
  }
  if (how === "slot") {
    // A reel, slower and slower, that stops on yours
    const reel = [...e.reel, ...e.reel, ...e.reel].slice(0, 15).concat(text);
    const pos = (reel.length - 1) * (1 - (1 - k) ** 3.2) + (k < 1 ? 0 : 0);
    const row = 330;
    x.save();
    x.beginPath();
    x.rect(0, py - 300, W, 400);
    x.clip();
    for (let i = k < 1 ? Math.max(0, Math.floor(pos) - 1) : reel.length - 1; i <= Math.min(reel.length - 1, Math.ceil(pos) + 1); i++) {
      const mine = i === reel.length - 1;
      fit(x, reel[i], size, VOICE, 936);
      x.fillStyle = mine ? color : TRACKS[i % 6];
      x.globalAlpha = clamp(1.15 - Math.abs(i - pos) * 0.9);
      say(x, reel[i], px, py + (i - pos) * row);
    }
    x.restore();
  }
}

/** Sparks out of a point, in the colours of the tracks. */
export function burst(x, cx, cy, t, count, reach = 620) {
  if (t <= 0 || t > 1.5) return;
  const was = x.globalAlpha; // (a card on its way out is fading as a whole)
  x.lineCap = "round";
  for (let i = 0; i < count; i++) {
    const a = (i / count) * TAU + rnd(i) * 0.5;
    const far = reach * (0.45 + rnd(i + 50) * 0.75);
    const life = 0.7 + rnd(i + 9) * 0.7;
    const k = out(t / life);
    const tail = out(Math.max(0, t - 0.09) / life);
    const fall = 260 * t * t;
    x.globalAlpha = was * clamp((life - t) / 0.35);
    if (x.globalAlpha <= 0) continue;
    x.strokeStyle = TRACKS[i % 6];
    x.lineWidth = 8 + rnd(i + 20) * 12;
    x.beginPath();
    x.moveTo(cx + Math.cos(a) * far * tail, cy + Math.sin(a) * far * tail * 0.8 + fall);
    x.lineTo(cx + Math.cos(a) * far * k, cy + Math.sin(a) * far * k * 0.8 + fall);
    x.stroke();
  }
  x.globalAlpha = was;
}

/** Lines rushing past, at an angle, as fast as `speed` (0 to 1). */
export function rush(x, H, bleed, t, angle, speed, ink = "#ffffff") {
  if (speed <= 0.01) return;
  const L = Math.hypot(W + 2 * bleed, H);
  const was = x.globalAlpha;
  x.save();
  x.translate(W / 2, H / 2);
  x.rotate(angle);
  x.lineCap = "round";
  x.strokeStyle = ink;
  for (let i = 0; i < 34; i++) {
    const long = (120 + rnd(i) * 420) * speed;
    const fast = 1500 + rnd(i + 40) * 2600;
    const px = L / 2 - ((t * fast + rnd(i + 80) * L * 1.6) % (L * 1.6)) + L * 0.3;
    x.globalAlpha = was * (0.12 + rnd(i + 11) * 0.3) * speed;
    x.lineWidth = 3 + rnd(i + 31) * 7;
    x.beginPath();
    x.moveTo(px, (rnd(i + 7) - 0.5) * L);
    x.lineTo(px + long, (rnd(i + 7) - 0.5) * L);
    x.stroke();
  }
  x.restore();
}

/** One word again and again, rows sliding against each other: a wall to stand something in front of. */
export function wall(x, text, H, bleed, t, ink, see, size = 250) {
  const was = x.globalAlpha;
  fit(x, text, size, VOICE, 9999);
  const w = x.measureText(`${text}  `).width;
  x.textAlign = "left";
  x.fillStyle = ink;
  for (let r = 0; r * size * 0.98 < H + size; r++) {
    const way = r % 2 ? 1 : -1;
    const off = (((t * 90 * way + r * w * 0.37) % w) + w) % w;
    x.globalAlpha = was * see * out((t - r * 0.05) / 0.4);
    for (let px = -bleed - w + off; px < W + bleed; px += w) x.fillText(text, px, r * size * 0.98 + size * 0.6);
  }
  x.globalAlpha = was;
}

/** The sky at an hour, in a circle: the sun and the moon going round, day turning to night and back. */
export function skyAt(x, cx, cy, r, hour, t) {
  const phi = (hour / 24) * TAU + Math.PI; // noon at the top
  const day = clamp(0.5 - Math.cos((hour / 24) * TAU) * 0.75);
  const edge = clamp(1 - Math.abs(day - 0.5) * 2.2);
  const blend = (a, b, k) => `rgb(${[1, 3, 5].map((i) => Math.round(lerp(parseInt(a.slice(i, i + 2), 16), parseInt(b.slice(i, i + 2), 16), k))).join(",")})`;
  const was = x.globalAlpha;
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
    x.globalAlpha = was * (1 - day) * (0.4 + 0.5 * rnd(i + 3)) * (0.7 + 0.3 * Math.sin(t * 3 + i));
    x.fillRect(cx + (rnd(i) - 0.5) * 2 * r, cy + (rnd(i + 60) - 0.5) * 2 * r, 5, 5);
  }
  x.globalAlpha = was;
  for (const [a, size, ink, halo] of [[phi, 0.17, INK.sun, "rgba(255,210,63,.3)"], [phi + Math.PI, 0.13, "#f4f1ff", "rgba(244,241,255,.16)"]]) {
    const [u, v] = [cx + Math.sin(a) * r * 0.66, cy - Math.cos(a) * r * 0.66];
    for (const [s, c] of [[size * 1.7, halo], [size, ink]]) (x.beginPath(), x.arc(u, v, r * s, 0, TAU), (x.fillStyle = c), x.fill());
  }
  x.restore();
  return day;
}
