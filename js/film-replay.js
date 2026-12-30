// The year film's journey: every trip in the order you took it, on the earth. The camera flies along
// with whatever carried you, a plane, a train, a bus, a cab or a boat, from A to B, and the way
// you came stays lit behind it. With a great many trips they set off one on top of another and the
// camera stands back to watch them all.

import { alpha, both, clamp, fit, lerp, out, rise, W } from "./film.js";
import { arcs, drawBall, viewOf } from "./globe.js";

const LONG = 13; // seconds for a whole year, however many trips
const CROWD = 16; // more than this and the camera watches from further off
const HOLD = 1.8; // at the end, all of it
const D = 180 / Math.PI;

const unit = ([a, b, c]) => { const l = Math.hypot(a, b, c) || 1; return [a / l, b / l, c / l]; };
const swing = (a, b, k) => {
  const w = Math.acos(clamp(a[0] * b[0] + a[1] * b[1] + a[2] * b[2], -1, 1));
  if (w < 1e-4) return b;
  const [p, q] = [Math.sin((1 - k) * w) / Math.sin(w), Math.sin(k * w) / Math.sin(w)];
  return unit(a.map((v, i) => v * p + b[i] * q));
};
const angle = (a, b) => Math.acos(clamp(a[0] * b[0] + a[1] * b[1] + a[2] * b[2], -1, 1));
/** A point f of the way along an arc. */
const along = (l, f) => {
  const g = clamp(f) * (l.pts.length - 1);
  const i = Math.min(l.pts.length - 2, Math.floor(g));
  return unit(l.pts[i].map((v, n) => lerp(v, l.pts[i + 1][n], g - i)));
};

/** When each trip sets off and gets in: { at, move, ride }, in seconds. Pure, so it's tested. */
export function pace(n) {
  if (n > CROWD) {
    const ride = 1.6;
    const gap = (LONG - ride) / (n - 1);
    return { crowd: true, end: LONG, legs: Array.from({ length: n }, (_, i) => ({ at: i * gap, move: 0, ride })) };
  }
  const each = Math.min(3.4, LONG / n);
  const move = Math.min(0.8, each * 0.28);
  return { crowd: false, end: 0.5 + each * n, legs: Array.from({ length: n }, (_, i) => ({ at: 0.5 + i * each, move, ride: each - move - Math.min(0.25, each * 0.1) })) };
}

/* What carried you, seen from above, facing up. Each about 100 long. */
const BODY = {
  flight: "M0-52C5-52 8-44 8-34V-14L50 16V25L8 13V34L20 43V49L0 44-20 49V43L-8 34V13L-50 25V16L-8-14V-34C-8-44-5-52 0-52Z",
  ferry: "M0-52C14-38 19-20 19 0V38Q19 46 11 46H-11Q-19 46-19 38V0C-19-20-14-38 0-52Z",
  car: "M-19-32Q-19-44-7-45H7Q19-44 19-32V34Q19 44 9 44H-9Q-19 44-19 34Z",
  bus: "M-18-44Q-18-52-10-52H10Q18-52 18-44V46Q18 52 12 52H-12Q-18 52-18 46Z",
};
const paths = new Map();
const path = (d) => paths.get(d) || paths.set(d, new Path2D(d)).get(d);

function vehicle(x, kind, [px, py], turn, size, C) {
  x.save();
  x.translate(px, py);
  x.rotate(turn);
  x.scale(size, size);
  const body = path(BODY[kind] || BODY.bus);
  x.shadowColor = "rgba(0,0,0,.45)";
  x.shadowBlur = 26;
  x.shadowOffsetY = 12;
  x.fillStyle = C.white;
  x.fill(body);
  x.shadowColor = "transparent";
  x.fillStyle = C.night;
  if (kind === "flight") {
    x.fillStyle = C.coral;
    x.fill(path("M-3.5 30H3.5V47L0 44-3.5 47Z"));
    x.fillStyle = C.night;
    x.fill(path("M-5-41Q0-46 5-41L4-36H-4Z"));
  } else if (kind === "ferry") {
    x.fillStyle = C.sky;
    x.fill(path("M-10-12H10V30H-10Z"));
  } else {
    x.fill(path("M-13-30Q0-37 13-30L11-18H-11Z"));
    x.fillStyle = kind === "car" ? C.sun : C.mint;
    x.fill(path(kind === "car" ? "M-12-12H12V22H-12Z" : "M-11-10H11V42H-11Z"));
  }
  x.restore();
}
/** A train bends with its line: coaches one behind another, each facing its own way. */
function train(x, at, f, size, C) {
  const head = at(f);
  if (!head) return;
  // How much of the line one coach takes up here
  const probe = at(Math.max(0, f - 0.02)) || head;
  const step = Math.hypot(head[0] - probe[0], head[1] - probe[1]) > 0.5 ? (0.02 * 58 * size) / Math.hypot(head[0] - probe[0], head[1] - probe[1]) : 0;
  for (let i = step ? 3 : 0; i >= 0; i--) {
    const g = f - i * step;
    if (g < 0) continue;
    const [p, q] = [at(g), at(Math.max(0, g - 0.012))];
    const [u, v] = [at(Math.min(1, g + 0.012)) || p, q || p];
    if (!p) continue;
    x.save();
    x.translate(p[0], p[1]);
    x.rotate(Math.atan2(u[0] - v[0], v[1] - u[1]));
    x.scale(size, size);
    x.shadowColor = "rgba(0,0,0,.45)";
    x.shadowBlur = 20;
    x.shadowOffsetY = 8;
    x.fillStyle = C.white;
    x.beginPath();
    x.roundRect(-15, -26, 30, 52, i ? 6 : [15, 15, 6, 6]);
    x.fill();
    x.shadowColor = "transparent";
    x.fillStyle = C.tangerine;
    x.fillRect(-15, i ? -4 : 6, 30, 8);
    x.fillStyle = C.night;
    if (!i) (x.beginPath(), x.roundRect(-9, -17, 18, 11, 5), x.fill());
    x.restore();
  }
}

/** legs: [{ from, to: [lon, lat], kind, date, title, sub }] in the order they happened. */
export function replay(S) {
  const legs = S.legs;
  const n = legs.length;
  const lines = arcs(legs.map((l) => ({ ...l, kind: l.kind === "flight" ? "flight" : "train" })));
  const all = viewOf(lines);
  const plan = pace(n);
  const home = unit([Math.cos(all.lat / D) * Math.sin(all.lon / D), Math.sin(all.lat / D), Math.cos(all.lat / D) * Math.cos(all.lon / D)]);
  /** Close enough that the trip fills the middle of the screen, never past what the picture can show. */
  const near = lines.map((l) => clamp(0.46 / Math.sin(Math.max(0.06, Math.min(Math.PI / 2, angle(l.pts[0], l.pts.at(-1)) / 2))), 1.05, 5.2));

  const state = (t) => {
    const parts = plan.legs.map((g) => (t < g.at + g.move ? 0 : both((t - g.at - g.move) / g.ride)));
    const i = Math.max(0, plan.legs.findLastIndex((g) => t >= g.at));
    const g = plan.legs[i];
    let [eye, zoom] = [home, all.zoom];
    if (!plan.crowd) {
      // The camera leads the traveller a little; between trips it swings over, standing back on the way
      const spot = (k, f) => swing(along(lines[k], f), along(lines[k], 0.5), 0.35);
      if (t < g.at + g.move) {
        const k = both((t - g.at) / g.move);
        const [a, za] = i ? [spot(i - 1, 1), near[i - 1]] : [home, all.zoom];
        const b = spot(i, 0);
        eye = swing(a, b, k);
        zoom = Math.exp(lerp(Math.log(za), Math.log(near[i]), k)) * (1 - Math.sin(k * Math.PI) * Math.min(0.45, angle(a, b) * 0.5));
      } else [eye, zoom] = [spot(i, parts[i]), near[i]];
    }
    const back = both((t - plan.end) / 1.3);
    if (back > 0) [eye, zoom] = [swing(eye, home, back), lerp(zoom, all.zoom, back)];
    return { parts, i, eye, zoom, back };
  };

  return {
    id: "replay", bg: "night", dur: plan.end + HOLD, full: true, pose: plan.end + HOLD, width: 20, ink: "white",
    // The six tracks become the year itself, filling up as it goes by
    shape: (a) => {
      const y = a.H - 700;
      const pts = Array.from({ length: 420 }, (_, i) => [72 + (936 * i) / 419, y]);
      return { pts, gaps: [] };
    },
    fill: (a) => clamp(state(Math.min(a.t, plan.end)).parts.reduce((s, p) => s + p, 0) / n, 0.004, 1),
    under: (x, a) => {
      const { parts, i, eye, zoom } = state(a.t);
      const [lat, lon] = [Math.asin(eye[1]) * D, Math.atan2(eye[0], eye[2]) * D + (a.from === "places" ? 2 * clamp(a.prevT - 2.83, 0, 5) * (1 - both(a.t / 1.1)) : 0)];
      // Out of the ring and the angle the last story ended on
      const go = a.from === "places" ? both(a.t / 1.1) : 1;
      const r = lerp(a.r, 430, go) * zoom;
      const cy = lerp(a.cy, (a.H - 700) / 2 + 40, both(a.t / 1));
      x.save();
      // It opens out of the ring the last story ended on
      const iris = both(a.t / 0.9);
      if (iris < 1) (x.beginPath(), x.arc(a.cx, a.cy, a.r - 6 + iris * a.H, 0, 7), x.clip());
      const at = drawBall(x, { real: S.real, sun: [lon - 40, 14], fine: Math.min(1, x.getTransform().a), cx: a.cx, cy, r, w: W, h: a.H, lon, lat, land: S.land, lines, parts, scale: 3.6, coast: S.coast, col: { sea: alpha(a.C.mist, 0.08), land: alpha(a.C.mist, 0.5), flight: a.C.sky, train: a.C.tangerine } });
      // Everyone still on the move, and the last one as it gets in
      const size = plan.crowd ? 0.62 : clamp(0.8 + zoom * 0.12, 0.9, 1.3);
      legs.forEach((l, k) => {
        if (!parts[k] || (parts[k] === 1 && (plan.crowd || k !== i))) return;
        const show = Math.min(1, parts[k] * 14) * (plan.crowd ? 1 : 1 - both((a.t - plan.end) / 0.6));
        if (show <= 0) return;
        x.globalAlpha = show;
        if (l.kind === "train" || l.kind === "metro") train(x, (f) => at(k, f), parts[k], size, a.C);
        else {
          const [p, u, v] = [at(k, parts[k]), at(k, Math.min(1, parts[k] + 0.01)), at(k, Math.max(0, parts[k] - 0.01))];
          if (p && u && v) vehicle(x, l.kind, p, Math.atan2(u[0] - v[0], v[1] - u[1]), size * 1.5, a.C);
        }
        x.globalAlpha = 1;
      });
      const top = x.createLinearGradient(0, 0, 0, 300); // the buttons read on any land
      top.addColorStop(0, alpha(a.C.night, 0.7));
      top.addColorStop(1, alpha(a.C.night, 0));
      x.fillStyle = top;
      x.fillRect(-a.bleed, 0, W + 2 * a.bleed, 300);
      const shade = x.createLinearGradient(0, a.H - 1000, 0, a.H - 560);
      shade.addColorStop(0, alpha(a.C.night, 0));
      shade.addColorStop(1, alpha(a.C.night, 0.94));
      x.fillStyle = shade;
      x.fillRect(-a.bleed, a.H - 1000, W + 2 * a.bleed, 1000);
      x.restore();
    },
    over: (x, a) => {
      const y = a.H - 510;
      const { i, back } = state(a.t);
      if (back > 0.25) {
        const t = a.t - plan.end - 0.4;
        rise(x, S.thatWas, 72, y, 46, 700, a.C.sun, t);
        rise(x, S.tripsText, 72, y + 150, fit(x, S.tripsText, 150, 800, 936), 800, a.C.white, t - 0.1, { width: 2000 });
        return rise(x, S.kindsText, 72, y + 250, 44, 400, a.C.mist, t - 0.25);
      }
      const l = legs[i];
      const quick = plan.crowd ? 9 : a.t - plan.legs[i].at; // too many to roll each one in
      rise(x, l.date, 72, y, 46, 700, a.C.sun, quick);
      rise(x, l.title, 72, y + 128, fit(x, l.title, 140, 800, 936), 800, a.C.white, quick - 0.06, { width: 2000 });
      rise(x, l.sub, 72, y + 205, 44, 400, a.C.mist, quick - 0.14);
      const count = `${i + 1} of ${n}`;
      x.font = '700 46px "Geist Variable", system-ui, sans-serif';
      x.fillStyle = a.C.mist;
      x.textAlign = "right";
      x.globalAlpha = out(a.t / 0.6);
      x.fillText(count, 1008, y);
      x.globalAlpha = 1;
      x.textAlign = "left";
    },
    say: `Your trips in order. ${legs.slice(0, 12).map((l) => `${l.date}: ${l.title}`).join(". ")}${n > 12 ? `, and ${n - 12} more` : ""}`,
  };
}
