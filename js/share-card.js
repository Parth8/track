// The picture that goes with a shared trip (1080 x 1350, a phone-shaped portrait that chat apps show
// large): a poster of this one trip, never the same twice.
//
//   - Its ground is the light of the way: the sky where and when it leaves at the top, melting through
//     each hour between into the sky where and when it gets in, under the grain of film.
//   - The Earth rises at its foot, turned to the route and lit as it is then. The six tracks lift off it
//     at the start, go behind and in front of the two codes, and come down at the end, with the train or
//     plane as far along as it really is.
//
// Drawn from the live screen's summary plus your saved trip, if there is one: whose trip it is and their
// photo, coach and seat, the stop you get off at.

import { earth } from "./earth.js";
import { ball } from "./globe.js";
import { GROUND, lift, STROKE, TRACKS } from "./mark.js";
import { tripEnds } from "./places.js";
import { lightAt, sunOver } from "./sun.js";

const W = 1080;
const H = 1350;
const INK = "#0d1033";
const TONE = { ok: "#0c6b45", early: "#0c6b45", good: "#0c6b45", info: "#3a3f66", accent: "#0c6b45", late: "#8a4b00", warn: "#8a4b00", bad: "#b3123a" };
const F = (size, weight = 700) => `${weight} ${size}px "Geist Variable", system-ui, sans-serif`;
// Lucide's plane and train, the ones used all over Track (ISC)
const PLANE = "M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z";
const TRAIN = "M8 3.1V7a4 4 0 0 0 8 0V3.1M9 15l-1-1M15 15l1-1M9 19c-2.8 0-5-2.2-5-5v-4a8 8 0 0 1 16 0v4c0 2.8-2.2 5-5 5ZM8 19l-2 3M16 19l2 3";

/** Each light as three neighbours on the wheel: its own colour, and two that glow in it. All deep enough for white letters. */
const LIGHT = {
  dawn: ["#d9468f", "#ff8a5c", "#5b3df0"],
  day: ["#1267f5", "#14b8e8", "#5a4bff"],
  golden: ["#f0532d", "#ffa62b", "#d92f86"],
  dusk: ["#7a24c9", "#e0457b", "#2b2bb8"],
  night: ["#17105e", "#4a22c4", "#0a2a86"],
};
const alpha = (hex, a) => `rgba(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(",")},${a})`;
const RAD = Math.PI / 180;

/**
 * summary (from train-view.js or flight-view.js):
 *   mode, kicker, subtitle, fromCode, fromName, fromTime, toCode, toName, toTime, leaves, gets (the same
 *   two as moments), fraction (0..1), status { text, cls }, fields [{ label, value }], now, updated,
 *   who ("Mum" or null), photo (data URL or null), day
 */
export async function renderShareImage(s) {
  const flight = s.mode === "flight";
  const ends = tripEnds({ kind: s.mode, from: { code: s.fromCode }, to: { code: s.toCode } }).catch(() => ({}));
  const [photo, real, { from, to }] = await Promise.all([
    s.photo ? loadImage(s.photo).catch(() => null) : null,
    earth("-large").catch(() => null),
    ends,
    document.fonts.load(F(100, 800)).catch(() => {}),
    document.fonts.load(F(40, 600)).catch(() => {}),
  ]);
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const x = canvas.getContext("2d");
  x.textBaseline = "alphabetic";
  const f = Math.min(1, Math.max(0, Number(s.fraction) || 0));
  const t0 = Date.parse(s.leaves || "") || Date.now();
  const t1 = Math.max(t0, Date.parse(s.gets || "") || t0);

  sky(x, t0, t1, from, to);

  // Where the Earth stands: its edge always as high, and as near as it takes to tell the two places apart
  const cx = W / 2;
  const apart = from && to ? Math.acos(Math.min(1, ball(...from).reduce((n, v, i) => n + v * ball(...to)[i], 0))) : 1;
  const R = Math.min(2600, Math.max(930, 190 / (apart || 0.01)));
  const cy = 792 + R;
  const see = from && to ? view(from, to, Math.asin((cy - 930) / R) / RAD) : { lon: 78, lat: -28 };
  const lit = f > 0 && f < 1 ? Date.now() : f === 1 ? t1 : t0;
  planet(x, real, { cx, cy, r: R, ...see, sun: sunOver(lit) });
  const spot = (p, side) => (p && from && to ? onBall(p, see, cx, cy, R) : [cx + side * 600, 1010]); // (a place Track can't put on a map isn't given one)
  const [a, b] = [spot(from, -1), spot(to, 1)];

  // The two codes, as wide as the poster, and the tracks woven through them
  const across = W - 2 * 56;
  const size = Math.min(...[s.fromCode, s.toCode].map((c) => shrink(x, c || "", across, (n) => F(n, 800), 408, 150)));
  const cap = size * 0.72;
  const y0 = 176 + cap + (408 * 0.72 - cap) * 0.7; // smaller ones stand a little lower, nearer the middle
  const y1 = y0 + cap + 44;
  // Round to the left from its start, or to the right when it goes west: it never crosses itself
  const west = a[0] > b[0];
  const turn = ([u, v]) => [west ? W - u : u, v];
  const way = path([a, ...[[Math.max(60, turn(a)[0] - 130), a[1] - 90], [46, y1 - cap * 0.55], [150, y0 - cap * 0.02], [470, y0 - cap * 0.62], [820, y0 - cap * 0.7], [1016, y0 + cap * 0.1], [968, y1 - cap * 0.42], [800, y1 - 6], [turn(b)[0] + 40, b[1] - 110]].map(turn), b]);
  const wide = (k) => 9 + 92 * Math.sin(Math.PI * Math.min(1, Math.max(0, k))) ** 1.5;
  // Over the first letter it comes to, behind all the others, whose shadow falls on it
  x.font = F(size, 800);
  const [one, two] = [s.fromCode || "", s.toCode || ""];
  const place = (word, left, y) => [...word].map((c, i) => [c, left + x.measureText(word.slice(0, i + 1)).width - x.measureText(c).width, y]);
  const all = [...place(one, 56 - size * 0.02, y0), ...place(two, W - 56 + size * 0.02 - x.measureText(two).width, y1)];
  const under = all.splice(west ? one.length - 1 : 0, 1);
  const letters = (list) => {
    x.save();
    x.font = F(size, 800);
    x.shadowColor = "rgba(8,6,50,.5)";
    x.shadowBlur = 30;
    x.shadowOffsetY = 12;
    x.fillStyle = "#fff";
    for (const l of list) x.fillText(...l);
    x.restore();
  };
  letters(under);
  ribbon(x, way, wide);
  letters(all);
  for (const [p, on] of from && to ? [[a, true], [b, f === 1]] : []) {
    for (const [r, c] of [[24, "rgba(255,255,255,.28)"], [12, "#fff"], [5, on ? INK : "#ff4d6d"]]) (x.beginPath(), x.arc(p[0], p[1], r, 0, 7), (x.fillStyle = c), x.fill());
  }
  rider(x, way, f, wide, flight);
  grain(x);

  // What's said, over the Earth's dark side
  const veil = x.createLinearGradient(0, 950, 0, H);
  [[0, 0], [0.34, 0.72], [1, 0.95]].forEach(([at, o]) => veil.addColorStop(at, `rgba(7,8,38,${o})`));
  x.fillStyle = veil;
  x.fillRect(0, 950, W, H - 950);
  const top = x.createLinearGradient(0, 0, 0, 170);
  [[0, 0.42], [1, 0]].forEach(([at, o]) => top.addColorStop(at, `rgba(10,8,60,${o})`));
  x.fillStyle = top;
  x.fillRect(0, 0, W, 170);
  head(x, s, photo);
  facts(x, s);
  real?.end();
  return new Promise((resolve) => canvas.toBlob((b_) => resolve(b_), "image/jpeg", 0.93));
}

/* ---------- the picture ---------- */

/** The light at each hour of the way, from the top down, clouds of it melting into each other. */
function sky(x, t0, t1, from, to) {
  const n = 7;
  const lights = Array.from({ length: n }, (_, i) => {
    const k = i / (n - 1);
    const at = from && to ? [from[1] + (to[1] - from[1]) * k, from[0] + ((((to[0] - from[0] + 540) % 360) + 360) % 360 - 180) * k] : [];
    return LIGHT[lightAt(t0 + (t1 - t0) * k, ...at)];
  });
  const foot = 1120; // the Earth covers the rest
  const g = x.createLinearGradient(0, 0, W * 0.16, foot);
  lights.forEach((l, i) => g.addColorStop(i / (n - 1), l[0]));
  x.fillStyle = g;
  x.fillRect(0, 0, W, H);
  lights.forEach((l, i) => {
    const y = (i / (n - 1)) * foot;
    x.globalCompositeOperation = "screen"; // light added to light: orange over blue glows, it doesn't go brown
    for (const [px, c, r, o] of [[i % 2 ? 0.98 : 0.02, l[1], 470, 0.5], [i % 2 ? 0.1 : 0.9, l[2], 520, 0.36]]) {
      const q = x.createRadialGradient(px * W, y, 0, px * W, y, r);
      [[0, o], [0.45, o / 2], [1, 0]].forEach(([at, v]) => q.addColorStop(at, alpha(c, v)));
      x.fillStyle = q;
      x.fillRect(0, 0, W, H);
    }
  });
  x.globalCompositeOperation = "source-over";
}

let speck = null;
/** Coarse grain, light and dark alike, over all of the picture but its words. */
function grain(x) {
  if (!speck) {
    speck = Object.assign(document.createElement("canvas"), { width: 320, height: 320 });
    const y = speck.getContext("2d");
    const d = y.createImageData(320, 320);
    let n = 11;
    for (let i = 0; i < d.data.length; i += 4) {
      n = (n * 16807) % 2147483647;
      d.data[i] = d.data[i + 1] = d.data[i + 2] = n % 2 ? 255 : 0;
      d.data[i + 3] = (n >> 8) % 118;
    }
    y.putImageData(d, 0, 0);
  }
  x.save();
  x.globalCompositeOperation = "overlay";
  x.fillStyle = x.createPattern(speck, "repeat");
  x.fillRect(0, 0, W, H);
  x.restore();
}

/** Looking from `down` degrees south of the way's middle, so it stands near the Earth's edge at the top. */
function view(from, to, down) {
  const [p, q] = [ball(...from), ball(...to)];
  const m = p.map((v, i) => v + q[i]);
  const len = Math.hypot(...m) || 1;
  return { lon: Math.atan2(m[0], m[2]) / RAD, lat: Math.asin(m[1] / len) / RAD - down };
}
/** Where a place is on the ball; one over the edge is held at it. */
function onBall([lon, lat], see, cx, cy, r) {
  const p = ball(lon, lat);
  const [sl, cl, st, ct] = [Math.sin(-see.lon * RAD), Math.cos(-see.lon * RAD), Math.sin(see.lat * RAD), Math.cos(see.lat * RAD)];
  const [u, w] = [p[0] * cl + p[2] * sl, p[2] * cl - p[0] * sl];
  const v = p[1] * ct - w * st;
  const k = p[1] * st + w * ct > 0.05 ? 1 : 0.985 / Math.hypot(u, v);
  return [Math.min(W - 90, Math.max(90, cx + u * r * k)), Math.min(1010, cy - v * r * k)];
}

function planet(x, real, { cx, cy, r, lon, lat, sun }) {
  // Its air, outside the edge
  const glow = x.createRadialGradient(cx, cy, r - 28, cx, cy, r + 120);
  [[0, 0.85], [0.18, 0.45], [1, 0]].forEach(([at, o]) => glow.addColorStop(at, `rgba(126,196,255,${o})`));
  x.fillStyle = glow;
  x.fillRect(0, 0, W, H);
  const got = real?.draw({ w: W, h: H, cx, cy, r, lon, lat, sun });
  x.save();
  x.beginPath();
  x.arc(cx, cy, r, 0, 7);
  x.clip();
  x.fillStyle = "#0a1a55";
  x.fillRect(0, 0, W, H);
  if (got) x.drawImage(got, 0, 0, W, H);
  // By night the land still shows, as under a full moon
  x.globalAlpha = 0.3;
  const moonlit = got && real.draw({ w: W, h: H, cx, cy, r, lon, lat, sun: [lon, lat + 45] });
  if (moonlit) x.drawImage(moonlit, 0, 0, W, H);
  x.globalAlpha = 1;
  const rim = x.createRadialGradient(cx, cy, r - 64, cx, cy, r);
  [[0, 0], [1, 0.5]].forEach(([at, o]) => rim.addColorStop(at, `rgba(150,215,255,${o})`));
  x.fillStyle = rim;
  x.fillRect(0, 0, W, H);
  x.restore();
}

/** A smooth way through the points, as many even steps. */
function path(pts, steps = 520) {
  const at = (i) => pts[Math.max(0, Math.min(pts.length - 1, i))];
  const raw = [];
  for (let i = 0; i < pts.length - 1; i++)
    for (let k = 0; k < 40; k++) {
      const t = k / 40;
      const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
      raw.push([0, 1].map((d) => 0.5 * (2 * p1[d] + (p2[d] - p0[d]) * t + (2 * p0[d] - 5 * p1[d] + 4 * p2[d] - p3[d]) * t * t + (3 * p1[d] - p0[d] - 3 * p2[d] + p3[d]) * t ** 3)));
    }
  raw.push(pts.at(-1));
  const far = [0];
  for (let i = 1; i < raw.length; i++) far.push(far[i - 1] + Math.hypot(raw[i][0] - raw[i - 1][0], raw[i][1] - raw[i - 1][1]));
  let j = 1;
  return Array.from({ length: steps + 1 }, (_, n) => {
    const want = (far.at(-1) * n) / steps;
    while (j < far.length - 1 && far[j] < want) j++;
    const t = (want - far[j - 1]) / (far[j] - far[j - 1] || 1);
    return [0, 1].map((d) => raw[j - 1][d] + (raw[j][d] - raw[j - 1][d]) * t);
  });
}
const normal = (way, i) => {
  const [p, q] = [way[Math.max(0, i - 2)], way[Math.min(way.length - 1, i + 2)]];
  const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
  return [-(q[1] - p[1]) / l, (q[0] - p[0]) / l];
};
/** The six tracks along the way: narrow where they're far, wide where they pass you, with a shadow on what's behind. */
function ribbon(x, way, wide) {
  const n = way.length - 1;
  const edge = (u, dir) => {
    const list = [];
    for (let i = 0; i <= n; i++) {
      const [nx, ny] = normal(way, i);
      const w = wide(i / n) * u;
      list.push([way[i][0] + nx * w, way[i][1] + ny * w]);
    }
    return dir < 0 ? list.reverse() : list;
  };
  const band = (u, v) => {
    x.beginPath();
    [...edge(u, 1), ...edge(v, -1)].forEach((p, i) => x[i ? "lineTo" : "moveTo"](...p));
    x.closePath();
    x.fill();
  };
  x.save();
  x.shadowColor = "rgba(8,6,50,.55)";
  x.shadowBlur = 34;
  x.shadowOffsetY = 16;
  x.fillStyle = TRACKS[2];
  band(-0.48, 0.48);
  x.restore();
  TRACKS.forEach((c, i) => ((x.fillStyle = c), band(-0.5 + i / 6 - 0.004, -0.5 + (i + 1) / 6 + 0.004)));
}
/** The train or the plane, on the tracks as far as it has got, as big as they are there. */
function rider(x, way, f, wide, flight) {
  const n = way.length - 1;
  const at = (k) => {
    const i = Math.round(Math.max(0, Math.min(1, k)) * n);
    const [nx, ny] = normal(way, i);
    return { p: way[i], turn: Math.atan2(-nx, ny), z: Math.max(0.42, wide(i / n) / 92) };
  };
  const k = Math.max(0.035, Math.min(0.965, f));
  x.save();
  x.shadowColor = "rgba(8,6,50,.6)";
  x.shadowBlur = 18;
  x.shadowOffsetY = 8;
  x.fillStyle = "#fff";
  if (flight) {
    const { p, turn, z } = at(k);
    x.translate(...p);
    x.rotate(turn);
    x.scale(z * 8.4, z * 8.4);
    x.fill(new Path2D("M10 0c0 .8-.9 1.2-2 1.2H4.6L.4 7.6h-2L.5 1.2h-4.3L-5.6 3.4h-1.7L-6.2 0l-1.1-3.4h1.7l1.8 2.2H.5L-1.6-7.6h2l4.2 6.4H8c1.1 0 2 .4 2 1.2z"));
  } else
    for (let c = 4; c >= 0; c--) {
      const { z } = at(k);
      const { p, turn } = at(k - (c * 64 * z) / (n * step(way)));
      x.save();
      x.translate(...p);
      x.rotate(turn);
      x.scale(z, z);
      x.beginPath();
      x.roundRect(-28, -19, 56, 38, c ? 9 : [9, 19, 19, 9]);
      x.fill();
      x.shadowColor = "transparent";
      x.fillStyle = INK;
      for (let w = 0; w < 3; w++) x.fillRect(-20 + w * 14, -11, 8, 22);
      x.restore();
    }
  x.restore();
}
const step = (way) => Math.hypot(way[1][0] - way[0][0], way[1][1] - way[0][1]);

/* ---------- its words ---------- */

/** Whose trip, the day, and how it's going. */
function head(x, s, photo) {
  const y = 92;
  if (photo) {
    x.save();
    x.beginPath();
    x.arc(96, y, 40, 0, 7);
    x.clip();
    x.drawImage(photo, 56, y - 40, 80, 80);
    x.restore();
    ring(x, 96, y, 40, "#fff", 5);
  } else {
    x.fillStyle = "rgba(255,255,255,.2)";
    round(x, 56, y - 40, 80, 80, 26);
    x.fill();
    glyph(x, s.mode, 74, y - 22, 44, "#fff");
  }
  let left = W - 56;
  if (s.status?.text) {
    x.font = F(34, 800);
    const text = fit(x, s.status.text, 380);
    const w = x.measureText(text).width + 60;
    left -= w;
    x.fillStyle = "#fff";
    round(x, left, y - 35, w, 70, 35);
    x.fill();
    x.fillStyle = TONE[s.status.cls] || INK;
    x.fillText(text, left + 30, y + 12);
  }
  const room = left - 160 - 24;
  x.fillStyle = "#fff";
  x.font = F(36, 800);
  x.fillText(fit(x, s.who ? `${s.who}'s ${s.mode}` : `${s.mine ? "Your" : "Live"} ${s.mode}`, room), 160, y - 4);
  x.font = F(29, 600);
  x.fillText(fit(x, s.day || "", room), 160, y + 34);
}

/** Which one it is, from when to when, and what you'd look for. */
function facts(x, s) {
  const [L, R] = [56, W - 56];
  const half = (R - L) / 2 - 24;
  x.fillStyle = "#ffd23f";
  x.font = F(30, 700);
  x.fillText(fit(x, [s.kicker, s.mode === "train" ? s.subtitle : String(s.subtitle || "").split(", ")[0]].filter(Boolean).join(" · "), R - L), L, 1066);
  x.fillStyle = "#fff";
  timeText(x, s.fromTime, L, 1140, "left");
  timeText(x, s.toTime, R, 1140, "right");
  x.fillStyle = "rgba(255,255,255,.86)";
  x.font = F(30, 600);
  x.fillText(fit(x, s.fromName || "", half), L, 1184);
  x.textAlign = "right";
  x.fillText(fit(x, s.toName || "", half), R, 1184);
  x.textAlign = "left";
  // The mark, the address, and on the right the seat, the platform, or how it's going
  logo(x, L, 1236, 72);
  x.fillStyle = "#fff";
  x.font = F(33, 800);
  x.fillText("Follow it live", L + 94, 1266);
  x.fillStyle = "rgba(255,255,255,.8)";
  x.font = F(27, 600);
  x.fillText("trackapp.dev", L + 94, 1302);
  const own = (s.fields || []).filter((v) => v?.value).slice(0, 3);
  let at = R;
  for (const v of own.reverse()) {
      x.font = F(36, 800);
      const big = fit(x, String(v.value), 210);
      const w = x.measureText(big).width;
      x.font = F(24, 600);
      const wide = Math.max(w, x.measureText(v.label).width);
      if (at - wide < 440) break;
      x.fillStyle = "rgba(255,255,255,.8)";
      x.fillText(v.label, at - wide, 1260);
      x.fillStyle = "#fff";
      x.font = F(36, 800);
      x.fillText(big, at - wide, 1302);
      at -= wide + 40;
    }
  if (s.now && at > 760) {
    x.fillStyle = "rgba(255,255,255,.86)";
    x.font = F(27, 600);
    wrap(x, s.now, 440, 1264, at - 440, 38, 2);
  }
}

function timeText(ctx, t, x, y, align) {
  const [digits, ampm] = String(t || "--:--").split(" ");
  ctx.font = F(64, 800);
  const dw = ctx.measureText(digits).width;
  ctx.font = F(30, 800);
  const aw = ampm ? ctx.measureText(ampm).width + 10 : 0;
  const start = align === "right" ? x - dw - aw : x;
  ctx.textAlign = "left";
  ctx.font = F(64, 800);
  ctx.fillText(digits, start, y);
  if (ampm) {
    ctx.font = F(30, 800);
    ctx.fillText(ampm, start + dw + 10, y);
  }
}

/** An icon in lines, as Lucide draws them. */
function glyph(ctx, mode, x, y, size, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 24, size / 24);
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.lineCap = ctx.lineJoin = "round";
  ctx.setLineDash([]);
  ctx.stroke(new Path2D(mode === "flight" ? PLANE : TRAIN));
  ctx.restore();
}

/** Track's mark (js/mark.js) in its rounded square. */
function logo(ctx, x, y, size) {
  ctx.save();
  round(ctx, x, y, size, size, size * 0.225);
  ctx.clip();
  ctx.translate(x, y);
  ctx.scale(size / 512, size / 512);
  ctx.fillStyle = GROUND.base;
  ctx.fillRect(0, 0, 512, 512);
  for (const [c, px, py, r, o] of GROUND.clouds) {
    const g = ctx.createRadialGradient(px * 5.12, py * 5.12, 0, px * 5.12, py * 5.12, r * 5.12);
    [[0, o], [0.45, o / 2], [1, 0]].forEach(([at, a]) => g.addColorStop(at, c + Math.round(a * 255).toString(16).padStart(2, "0")));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 512);
  }
  ctx.lineWidth = STROKE;
  ctx.lineCap = "butt";
  lift().forEach((d, i) => ((ctx.strokeStyle = TRACKS[i]), ctx.stroke(new Path2D(d))));
  ctx.restore();
}

function ring(ctx, x, y, r, color, w) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.strokeStyle = color;
  ctx.lineWidth = w;
  ctx.stroke();
}

function wrap(ctx, text, x, y, maxW, lh, maxLines) {
  const words = String(text).split(/\s+/);
  let lineText = "";
  let n = 0;
  for (let i = 0; i < words.length; i++) {
    const test = lineText ? `${lineText} ${words[i]}` : words[i];
    if (ctx.measureText(test).width > maxW && lineText) {
      if (n === maxLines - 1) return void ctx.fillText(fit(ctx, `${lineText} ${words.slice(i).join(" ")}`, maxW), x, y + n * lh);
      ctx.fillText(lineText, x, y + n * lh);
      n++;
      lineText = words[i];
    } else lineText = test;
  }
  if (lineText) ctx.fillText(lineText, x, y + n * lh);
}

function loadImage(src) {
  return new Promise((ok, no) => {
    const img = new Image();
    img.onload = () => ok(img);
    img.onerror = no;
    img.src = src;
  });
}

function round(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}


function fit(ctx, text, maxW) {
  if (ctx.measureText(text).width <= maxW) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(`${t}…`).width > maxW) t = t.slice(0, -1);
  return `${t.trimEnd()}…`;
}

function shrink(ctx, text, maxW, font, start, min) {
  let size = start;
  ctx.font = font(size);
  while (size > min && ctx.measureText(text).width > maxW) {
    size -= 4;
    ctx.font = font(size);
  }
  return size;
}
