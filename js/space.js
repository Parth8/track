// Your travel from space: the earth filling the screen, its curve at the top, your routes standing off
// it. One light pass on the graphics chip draws the ball (a ray for each pixel, no model to load), and
// a plain canvas over it draws the lines, places and names. A map engine asked a phone for more memory
// than it gives a web page; this keeps to four pictures of 2048 dots. Pictures: NASA's Blue Marble and Black Marble.

import { greatCircle, prefersReducedMotion } from "./util.js";
import { film as filmed, FPS, HIGH, WIDE } from "./record.js";
import { sunOver } from "./sun.js";

const R = Math.PI / 180;
const VIEW = 45 * R; // how much a phone's height takes in
export const NEAR = 0.2; // how close and how far you can go, in earths' radii off the ground
export const FAR = 3.8;

/* ---------- where things are ---------- */

export const ball = (lon, lat) => [Math.cos(lat * R) * Math.sin(lon * R), Math.sin(lat * R), Math.cos(lat * R) * Math.cos(lon * R)];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
const unit = (a) => a.map((v) => v / (Math.hypot(...a) || 1));
const lonLat = (p) => [Math.atan2(p[0], p[2]) / R, Math.asin(Math.max(-1, Math.min(1, p[1]))) / R];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ease = (k) => k * k * (3 - 2 * k);
const near180 = (lon, to) => to + ((((lon - to + 540) % 360) + 360) % 360) - 180; // the same place, the short way round

/** Straight down from afar; leaning towards the horizon the closer you are. */
export const leanAt = (d) => 0.1 + 0.72 * (1 - ease(clamp((d - 0.35) / 1.5, 0, 1)));

/**
 * The camera: looking at { lon, lat } from d away, h degrees off north, that place at `mid` on screen.
 * → { eye, right, up, fwd, f, see(p) → [x, y, distance] or null when the earth is in the way }
 */
export function cameraAt({ lon, lat, d, h = 0, lean = leanAt(d) }, size, mid) {
  const top = ball(lon, lat);
  const north = [-Math.sin(lat * R) * Math.sin(lon * R), Math.cos(lat * R), -Math.sin(lat * R) * Math.cos(lon * R)];
  const east = [Math.cos(lon * R), 0, -Math.sin(lon * R)];
  const [ch, sh, cl, sl] = [Math.cos(h * R), Math.sin(h * R), Math.cos(lean), Math.sin(lean)];
  const ahead = north.map((v, i) => v * ch + east[i] * sh);
  const right = east.map((v, i) => v * ch - north[i] * sh);
  const eye = top.map((v, i) => v + d * (v * cl - ahead[i] * sl));
  const fwd = top.map((v, i) => -v * cl + ahead[i] * sl);
  const up = ahead.map((v, i) => v * cl + top[i] * sl);
  const f = Math.max(size.h, size.w * 0.8) / 2 / Math.tan(VIEW / 2);
  const room = dot(eye, eye) - 1;
  const see = (p, through) => {
    const v = [p[0] - eye[0], p[1] - eye[1], p[2] - eye[2]];
    const z = dot(v, fwd);
    if (z <= 0.01) return null;
    const far = Math.hypot(...v);
    const b = dot(eye, v) / far;
    const cut = b * b - room;
    if (!through && cut > 0 && -b - Math.sqrt(cut) < far - 0.004) return null;
    return [mid[0] + (f * dot(v, right)) / z, mid[1] - (f * dot(v, up)) / z, far];
  };
  return { eye, right, up, fwd, f, see };
}

/** Where to look from so that every point fits in `box` ({ l, t, r, b }, screen pixels). */
export function fit(points, size, box) {
  // The middle of the smallest circle round them all, wherever most of them are: step towards the farthest, less each time
  let c = unit(points[0]);
  for (let i = 1; i < 60; i++) c = unit(mix(c, unit(points.reduce((a, b) => (dot(c, unit(b)) < dot(c, unit(a)) ? b : a))), 1 / (i + 1)));
  const [lon, lat0] = lonLat(c);
  const lat = clamp(lat0, -62, 62);
  const mid = [(box.l + box.r) / 2, (box.t + box.b) / 2];
  const all = (d) => {
    const cam = cameraAt({ lon, lat, d }, size, mid);
    return points.every((p) => {
      const q = cam.see(p);
      return q && q[0] > box.l && q[0] < box.r && q[1] > box.t && q[1] < box.b;
    });
  };
  if (!all(FAR)) return { lon, lat, d: FAR, h: 0 };
  let [a, b] = [NEAR, FAR];
  for (let i = 0; i < 16; i++) all((a + b) / 2) ? (b = (a + b) / 2) : (a = (a + b) / 2);
  return { lon, lat, d: b, h: 0 };
}

const angle = (a, b) => Math.acos(clamp(dot(a, b), -1, 1));
/** A path of any points as 73 evenly spaced ones; `upto` of its points in, how far along that is, 0 to 1. */
export function evenly(line, upto = 0) {
  const pts = line.map(([x, y]) => ball(x, y));
  const sum = [0];
  for (let i = 1; i < pts.length; i++) sum.push(sum[i - 1] + angle(pts[i - 1], pts[i]));
  const all = sum.at(-1);
  if (!all) return { pts: Array(73).fill(pts[0]), at: 0 };
  let k = 0;
  const out = Array.from({ length: 73 }, (_, i) => {
    const want = (all * i) / 72;
    while (k < pts.length - 2 && sum[k + 1] < want) k++;
    return unit(mix(pts[k], pts[k + 1], clamp((want - sum[k]) / (sum[k + 1] - sum[k] || 1), 0, 1)));
  });
  return { pts: out, at: sum[Math.min(upto, sum.length - 1)] / all };
}

/** A route as points off the ground: an arc for a flight, along the ground for a train. `line`: the way it really goes. */
export function arcOf(r) {
  const { pts } = evenly(r.line?.length > 1 ? r.line : greatCircle(r.from, r.to, 72));
  const far = angle(pts[0], pts.at(-1));
  const lift = r.kind === "flight" && !r.flat ? Math.min(0.16, far * 0.2) : 0.0015;
  return { far, pts: pts.map((p, i) => p.map((v) => v * (1.0008 + lift * Math.sin((i / 72) * Math.PI)))) };
}

/** A live map's route (flight-view.js, train-view.js) for here: the way it really goes, and how far along it is while it's going. */
export function fromMap(opts, kind, note) {
  const ends = opts.ends || opts.stops;
  const [a, b] = [ends[0], ends.at(-1)];
  const here = opts.hideMarker ? null : opts.position;
  const f = opts.fraction;
  const done = opts.done || (here && f > 0 && f < 1 ? greatCircle(a.at, here, 48) : null);
  const line = done ? [...done, ...(opts.ahead || greatCircle(here, b.at, 48))] : opts.line;
  const at = done && here ? evenly(line, done.length - 1).at : null;
  return { from: a.at, to: b.at, kind, ends: [a, b].map((s) => ({ code: s.name, name: s.name })), trips: 1, note, line, ...(at > 0.002 && at < 0.998 ? { at } : {}) };
}

/* ---------- the earth ---------- */

const VERT = "#version 300 es\nin vec2 p;void main(){gl_Position=vec4(p,0.,1.);}";
const FRAG = `#version 300 es
precision highp float;
uniform vec2 size, mid;
uniform vec3 eye, right, up, fwd, sun;
uniform float f, real;
uniform sampler2D day, night, far, near;
uniform vec4 farBox, nearBox;  // where each closer picture lies, and how much of the earth it covers
uniform vec2 shown;            // how far each has faded in
out vec4 o;
const float PI = 3.14159265;
float hash(vec3 p) { p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
vec4 patch_(sampler2D s, vec4 box, vec2 uv, float foot) {
  vec2 q = vec2(fract(uv.x - box.x), uv.y - box.y) / box.zw;
  vec2 e = min(q, 1. - q);
  float a = smoothstep(0., .07, e.x) * (box.y < .01 ? 1. : smoothstep(0., .07, q.y)) * (box.y + box.w > .99 ? 1. : smoothstep(0., .07, 1. - q.y));
  return q.x > 1. || q.y < 0. || q.y > 1. ? vec4(0.) : vec4(textureLod(s, q, max(0., log2(2048. * foot / box.z))).rgb, a);
}
void main() {
  vec2 s = vec2(gl_FragCoord.x - mid.x, gl_FragCoord.y - (size.y - mid.y)) / f;
  vec3 dir = normalize(right * s.x + up * s.y + fwd);
  float b = dot(eye, dir), cut = b * b - dot(eye, eye) + 1.;
  float off = sqrt(max(0., dot(eye, eye) - b * b));       // how near this ray passes to the middle
  float px = max(.001, -b) / f;                           // a pixel, at the edge of the earth
  vec3 c = vec3(.008, .012, .03);
  vec3 cell = floor(dir * 150.);
  float star = hash(cell);
  if (star > .9965) c += vec3(.75, .82, 1.) * (star - .9965) * 240. * smoothstep(.5, .08, length(fract(dir * 150.) - .5));
  float air = b < 0. ? exp(-max(0., off - 1.) * 34.) : 0.;
  vec3 at = normalize(eye + dir * -b);
  float sunny = mix(1., smoothstep(-.3, .3, dot(at, sun)), real);
  c = c * (1. - air * step(1., off)) + vec3(.42, .66, 1.) * air * air * mix(.12, .62, sunny);
  if (cut > 0. && b < 0.) {
    float t = -b - sqrt(cut);
    vec3 n = eye + dir * t;
    float mu = dot(n, -dir);
    vec2 uv = vec2(atan(n.x, n.z) / (2. * PI) + .5, .5 - asin(clamp(n.y, -1., 1.)) / PI);
    float foot = t / f / sqrt(max(.12, mu)) / (2. * PI);  // of the way round the earth, one pixel
    float lod = max(0., log2(2048. * foot));
    vec3 land = textureLod(day, uv, lod).rgb;
    if (shown.x > 0.) { vec4 p = patch_(far, farBox, uv, foot); land = mix(land, p.rgb, p.a * shown.x); }
    if (shown.y > 0.) { vec4 p = patch_(near, nearBox, uv, foot); land = mix(land, p.rgb, p.a * shown.y); }
    float sea = smoothstep(.015, .1, land.b - max(land.r, land.g));
    vec3 g = pow(land, vec3(.8)) * 1.22;
    float y = dot(g, vec3(.3, .6, .1));
    g = mix(g, vec3(.055, .135, .24) + vec3(.5, .62, .7) * y * .62, sea * .8);
    // Daylight from over your shoulder, a shade darker to one side; or the sun, where it is
    vec3 lamp = normalize(normalize(eye) * 1.25 + right * .62 + up * .28);
    float side = dot(n, lamp);
    vec3 lit = g * (.42 + .72 * smoothstep(-.1, .95, side));
    if (real > 0.) {
      float s = dot(n, sun);
      vec3 town = textureLod(night, uv, lod).rgb;
      float gold = smoothstep(.2, .75, max(town.r, town.g));
      vec3 dark = g * vec3(.07, .09, .16) + vec3(1., .76, .42) * gold * 1.1;
      vec3 noon = g * (.5 + .62 * max(0., s));
      vec3 now = mix(dark, noon, smoothstep(-.12, .2, s)) + vec3(1., .45, .2) * exp(-pow((s + .01) / .07, 2.)) * .05;
      lit = mix(lit, now, real);
    }
    float haze = pow(1. - mu, 3.6);
    lit = mix(lit, vec3(.6, .77, .98) * mix(.25, 1., sunny), haze * .78);
    c = mix(c, lit, clamp((1. - off) / px + .5, 0., 1.));
  }
  c += (hash(vec3(gl_FragCoord.xy, 1.)) - .5) / 255.;     // no steps in the dark
  o = vec4(c, 1.);
}`;

/** A picture ready for the graphics chip, let go of as soon as it's there. */
async function picture(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} ${res.status}`);
  const blob = await res.blob();
  if (globalThis.createImageBitmap) return createImageBitmap(blob);
  const img = new Image();
  img.src = URL.createObjectURL(blob);
  await img.decode();
  URL.revokeObjectURL(img.src);
  return img;
}

/** The closer pictures: two sizes of tile, four at a time, over what you're looking at. */
const LEVELS = [
  { dir: "far", cols: 8, rows: 4 },
  { dir: "near", cols: 16, rows: 8 },
];
/** Which four tiles lie round a place: the column and row of the first. */
export const tilesFor = ({ lon, lat }, { cols, rows }) => [
  (Math.round(((lon + 180) / 360) * cols) - 1 + cols) % cols,
  clamp(Math.round(((90 - lat) / 180) * rows) - 1, 0, rows - 2),
];

async function ground(canvas, changed) {
  const gl = canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: "default" });
  if (!gl) return null;
  const pictures = await Promise.all([picture("/earth/day.webp"), picture("/earth/night.webp")]).catch((e) => {
    gl.getExtension("WEBGL_lose_context")?.loseContext(); // its memory back: it will be tried again
    throw e;
  });
  if (gl.isContextLost()) return null;
  const prog = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]]) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    gl.attachShader(prog, s);
  }
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog) || "shader");
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(gl.getAttribLocation(prog, "p"));
  gl.vertexAttribPointer(gl.getAttribLocation(prog, "p"), 2, gl.FLOAT, false, 0, 0);
  const at = Object.fromEntries("size mid eye right up fwd sun f real day night far near farBox nearBox shown".split(" ").map((n) => [n, gl.getUniformLocation(prog, n)]));
  const texture = (i, name, round) => {
    gl.activeTexture(gl.TEXTURE0 + i);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (!round) gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.uniform1i(at[name], i);
  };
  pictures.forEach((img, i) => {
    texture(i, ["day", "night"][i], true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    gl.generateMipmap(gl.TEXTURE_2D);
    img.close?.();
  });
  const close = LEVELS.map((l, i) => (texture(2 + i, l.dir), { ...l, key: "", box: [0, 0, 1, 1], shown: 0, want: "", made: false }));
  let gone = false;

  return {
    lost: () => gl.isContextLost(),
    draw(cam, size, mid, real, dpr) {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(at.size, canvas.width, canvas.height);
      gl.uniform2f(at.mid, mid[0] * dpr, mid[1] * dpr);
      for (const k of ["eye", "right", "up", "fwd"]) gl.uniform3fv(at[k], cam[k]);
      gl.uniform3fv(at.sun, ball(...sunOver(Date.now())));
      gl.uniform1f(at.f, cam.f * dpr);
      gl.uniform1f(at.real, real);
      gl.uniform4fv(at.farBox, close[0].box);
      gl.uniform4fv(at.nearBox, close[1].box);
      gl.uniform2f(at.shown, ease(close[0].shown), ease(close[1].shown));
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    /** Sharper pictures for where you've stopped. Without a connection, the whole earth's own does. */
    async look(place, level) {
      const l = close[level];
      const [col, row] = tilesFor(place, l);
      const key = `${col}-${row}`;
      if (l.want === key) return;
      l.want = key;
      try {
        const four = await Promise.all([0, 1, 2, 3].map((n) => picture(`/earth/${l.dir}/${(col + (n % 2)) % l.cols}-${row + (n >> 1)}.webp`)));
        if (gone || gl.isContextLost() || l.want !== key) return four.forEach((x) => x.close?.());
        gl.activeTexture(gl.TEXTURE2 + level);
        if (!l.made) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 2048, 2048, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        l.made = true;
        four.forEach((img, n) => (gl.texSubImage2D(gl.TEXTURE_2D, 0, (n % 2) * 1024, (n >> 1) * 1024, gl.RGBA, gl.UNSIGNED_BYTE, img), img.close?.()));
        gl.generateMipmap(gl.TEXTURE_2D);
        l.box = [col / l.cols, row / l.rows, 2 / l.cols, 2 / l.rows];
        l.shown = 0;
        changed();
      } catch {
        if (l.want === key) l.want = "";
      }
    },
    /** Fade in what has just come. True while there's more to. */
    fade(dt) {
      let more = false;
      for (const l of close) if (l.made && l.shown < 1) (l.shown = Math.min(1, l.shown + dt / 450)), (more = true);
      return more;
    },
    end() {
      gone = true;
      gl.getExtension("WEBGL_lose_context")?.loseContext(); // its memory back now
    },
  };
}

/* ---------- every trip, one after another ---------- */

/** How long each leg gets, in seconds: longer the farther, all of them in about a minute, a little more when there are hundreds. */
export function paceOf(fars) {
  const want = fars.map((far) => 1.7 + Math.min(1.6, far) * 2.1);
  const all = want.reduce((a, b) => a + b, 0);
  const k = Math.min(1, 62 / all);
  const least = Math.min(0.55, Math.max(0.2, 70 / fars.length));
  return want.map((s) => Math.max(least, s * k));
}
const EARTH = 6371;
const n0 = (n) => Math.round(n).toLocaleString("en-US");

/* ---------- your travel on it ---------- */

const EDGE = "rgba(4,10,34,.72)";
/** Thicker the more often: once, 2 to 9 times, 10 or more. */
const often = (n) => (n >= 10 ? 2 : n >= 2 ? 1 : 0);
const PLANE = "M10 0c0 .8-.9 1.2-2 1.2H4.6L.4 7.6h-2L.5 1.2h-4.3L-5.6 3.4h-1.7L-6.2 0l-1.1-3.4h1.7l1.8 2.2H.5L-1.6-7.6h2l4.2 6.4H8c1.1 0 2 .4 2 1.2z";

/**
 * box: an element to fill. inks: a colour for each route in turn. routes: [{ from, to: [lon, lat], kind, trips, ends: [{ code, name }] }],
 * with { line: its real path, at: how far along it is now, 0 to 1 } for one on its way; flat: along the ground, though it flies.
 * on: { ready(), pick(n), lost() }.
 */
export async function space(box, routes, inks, on) {
  const still = prefersReducedMotion();
  const [under, over] = ["", ""].map(() => box.appendChild(Object.assign(document.createElement("canvas"), { style: "position:absolute;inset:0;width:100%;height:100%" })));
  over.style.touchAction = "none";
  let dirty = true;
  const earth = await ground(under, () => poke());
  if (!earth) throw new Error("no WebGL 2");
  const x = over.getContext("2d");
  const plane = new Path2D(PLANE);
  const arcs = routes.map(arcOf);
  const ink = (i) => inks[i % inks.length];
  const places = new Map();
  routes.forEach((r, i) => r.ends.forEach((e, k) => {
    const p = places.get(e.code) || { at: arcs[i].pts.at(k ? -1 : 0), name: e.name, ink: ink(i), n: 0, on: [] };
    p.n += r.trips;
    p.on.push(i);
    places.set(e.code, p);
  }));
  const towns = [...places.values()].sort((a, b) => b.n - a.n);

  let size = { w: 1, h: 1 };
  let dpr = 1;
  let foot = 0; // how much of the bottom the cards cover
  let mid = [0, 0];
  let cam = null;
  let chosen = -1;
  let real = 0;
  let realTo = 0;
  let going = null; // a move of the camera
  let ride = null;
  let drift = null; // what a flick leaves behind
  let tour = null; // every trip, one after another
  let mark = null; // something to look at: { name, at, place, line }, as points on the ball
  let lookAt = null; // and where from
  let born = 0;
  let last = 0;
  let frame = 0;
  let gone = false;
  let rested = 0;

  const safe = () => ({ l: 44, r: size.w - 44, t: 118, b: size.h - foot - 40 });
  const aim = () => {
    const s = safe();
    return [(s.l + s.r) / 2, (s.t + s.b) / 2];
  };
  const view = (list) => fit(list.flatMap((i) => [arcs[i].pts[0], arcs[i].pts[36], arcs[i].pts.at(-1)]), size, safe());
  const everything = () => view(routes.map((_, i) => i));

  function go(to, ms) {
    drift = null;
    if (still || !ms) return void ((cam = { ...to }), (mid = aim()), (dirty = true));
    const [a, b] = [ball(cam.lon, cam.lat), ball(to.lon, to.lat)];
    going = { from: { ...cam }, to, a, b, t: 0, ms, up: Math.acos(clamp(dot(a, b), -1, 1)) * 0.45, mid: [...mid] };
  }
  function measure() {
    for (const c of [under, over]) c.style.objectFit = "";
    size = { w: box.clientWidth || 1, h: box.clientHeight || 1 };
    dpr = Math.min(2, devicePixelRatio || 1, Math.sqrt(3.2e6 / (size.w * size.h))); // a big screen gets no more pixels than it can move
    for (const c of [under, over]) [c.width, c.height] = [Math.round(size.w * dpr), Math.round(size.h * dpr)];
    dirty = true;
  }

  /** A white plane, or a train, at p on the screen, pointing along its way. */
  function vehicle(p, way, kind, big, color) {
    x.save();
    x.translate(p[0], p[1]);
    x.rotate(way);
    x.scale(big, big);
    x.shadowColor = "rgba(0,0,0,.55)";
    x.shadowBlur = 6 * dpr;
    x.shadowOffsetY = 3 * dpr;
    x.fillStyle = "#fff";
    if (kind === "flight") x.fill(plane);
    else {
      x.beginPath();
      x.roundRect(-9, -3.4, 18, 6.8, 3.4);
      x.fill();
      x.shadowColor = "transparent";
      x.fillStyle = color;
      for (const l of [-5.4, -1.4, 2.6]) x.fillRect(l, -1.4, 2.4, 2.8);
    }
    x.restore();
  }

  /* what's drawn over the earth */
  function overlay(c, now) {
    x.setTransform(dpr, 0, 0, dpr, 0, 0);
    x.clearRect(0, 0, size.w, size.h);
    x.lineCap = x.lineJoin = "round";
    const grown = arcs.map((_, i) => (still ? 1 : ease(clamp((born - 1300 - Math.min(i, 12) * 140) / 900, 0, 1))));
    const seen = arcs.map((a) => a.pts.map((p) => c.see(p)));
    const order = routes.map((_, i) => i).sort((a, b) => Number(a === chosen) - Number(b === chosen) || routes[a].trips - routes[b].trips);
    for (const i of order) {
      const r = routes[i];
      const upto = grown[i] * 72;
      if (!upto) continue;
      x.globalAlpha = chosen < 0 || chosen === i ? 1 : 0.28;
      const wide = [2.6, 3.6, 4.8][often(r.trips)] + (chosen === i ? 0.8 : 0);
      const trace = (a, b) => {
        x.beginPath();
        let pen = false;
        for (let k = a; k <= b; k++) {
          const p = seen[i][k];
          if (p) x[pen ? "lineTo" : "moveTo"](p[0], p[1]);
          pen = !!p;
        }
        for (const [w, c] of [[wide + 2.4, EDGE], [wide, ink(i)]]) (x.lineWidth = w), (x.strokeStyle = c), x.stroke();
      };
      const done = r.at == null ? 72 : Math.round(r.at * 72);
      trace(0, Math.min(upto, done));
      if (upto <= done) continue;
      x.setLineDash([1, 9]); // still to come
      trace(done, upto);
      x.setLineDash([]);
    }
    if (mark) {
      // What to look out for: a river lit along its length, a place joined to the way by a dotted line
      if (mark.line) {
        x.beginPath();
        let pen = false;
        for (const q of mark.line) {
          const p = c.see(q);
          if (p) x[pen ? "lineTo" : "moveTo"](p[0], p[1]);
          pen = !!p;
        }
        for (const [w, ink_] of [[9, "rgba(90,200,255,.28)"], [3, "#8fe3ff"]]) (x.lineWidth = w), (x.strokeStyle = ink_), x.stroke();
      }
      const [p, q] = [c.see(mark.at), mark.place && c.see(mark.place)];
      if (p && q) {
        x.setLineDash([1, 7]);
        (x.lineWidth = 2.4), (x.strokeStyle = "rgba(255,255,255,.85)");
        x.beginPath(), x.moveTo(p[0], p[1]), x.lineTo(q[0], q[1]), x.stroke();
        x.setLineDash([]);
        for (const [r, ink_] of [[9, "rgba(255,255,255,.3)"], [5, "#fff"]]) (x.beginPath(), x.arc(q[0], q[1], r, 0, 7), (x.fillStyle = ink_), x.fill());
      }
    }
    // Places, then the plane or train on its way
    for (const t of towns.slice().reverse()) {
      const p = c.see(t.at);
      if (!p || (!still && born < 1300)) continue;
      const lit = chosen < 0 || t.on.includes(chosen);
      const s = [4.2, 5.2, 6.4][often(t.n)];
      x.globalAlpha = lit ? 1 : 0.3;
      x.beginPath();
      x.arc(p[0], p[1], s + 1.9, 0, 7);
      x.fillStyle = "#fff";
      x.shadowColor = "rgba(0,0,0,.45)";
      x.shadowBlur = 5;
      x.fill();
      x.shadowBlur = 0;
      x.beginPath();
      x.arc(p[0], p[1], s, 0, 7);
      x.fillStyle = t.ink;
      x.fill();
    }
    x.globalAlpha = 1;
    // On the route you picked, or a few of them, something is on its way
    const moving = ride ? [ride.i] : chosen >= 0 ? [chosen] : routes.length <= 6 ? order : [];
    for (const i of moving) {
      const now_ = !ride && routes[i].at != null; // where it really is
      if (still && !now_) continue;
      const ms = 5200 + arcs[i].far * 5200;
      const k = ride ? ride.at : now_ ? routes[i].at : ((now + i * 1700) % (ms + 900)) / ms;
      if (k > 1 || grown[i] < 1) continue;
      const spot = (v) => {
        const g = clamp(v, 0, 1) * 72;
        const n = Math.min(71, Math.floor(g));
        return c.see(mix(arcs[i].pts[n], arcs[i].pts[n + 1], g - n));
      };
      const [a, p, b] = [spot(Math.max(0, k - 0.012)), spot(k), spot(Math.min(1, k + 0.012))];
      if (!a || !p || !b) continue;
      x.globalAlpha = now_ ? 1 : Math.min(1, k * 14, (1 - k) * 14 + (ride ? 1 : 0));
      vehicle(p, Math.atan2(b[1] - a[1], b[0] - a[0]), routes[i].kind, ride ? 1.9 : now_ ? 1.7 : 1.2, ink(i));
      x.globalAlpha = 1;
    }
    // Their names, over it all, where there's room
    const taken = [];
    const free = (b) => b.l > 6 && b.r < size.w - 6 && b.t > 60 && b.b < size.h - foot - 4 && !taken.some((o) => b.l < o.r && b.r > o.l && b.t < o.b && b.b > o.t);
    towns.forEach((t) => {
      const p = c.see(t.at);
      if (p) taken.push({ l: p[0] - 8, r: p[0] + 8, t: p[1] - 8, b: p[1] + 8 });
    });
    x.textBaseline = "middle";
    const spot = mark && c.see(mark.place || mark.at);
    if (spot) {
      x.font = '700 17px "Geist Variable", system-ui, sans-serif';
      const w = x.measureText(mark.name).width;
      const l = clamp(spot[0] - w / 2, 14, size.w - 14 - w);
      const y = spot[1] - 28;
      taken.push({ l: l - 4, r: l + w + 4, t: y - 12, b: y + 12 });
      (x.lineWidth = 4.5), (x.strokeStyle = "rgba(2,8,20,.7)"), x.strokeText(mark.name, l, y), (x.fillStyle = "#fff"), x.fillText(mark.name, l, y);
    }
    x.font = '600 13px "Geist Variable", system-ui, sans-serif';
    for (const t of towns) {
      if (chosen >= 0 && !t.on.includes(chosen)) continue;
      const p = c.see(t.at);
      if (!p || (!still && born < 1900)) continue;
      const w = x.measureText(t.name).width;
      const spots = [[p[0] - w / 2, p[1] + 21], [p[0] - w / 2, p[1] - 21], [p[0] + 14, p[1]], [p[0] - 14 - w, p[1]]];
      const s = spots.find(([l, y]) => free({ l: l - 3, r: l + w + 3, t: y - 9, b: y + 9 }));
      if (!s) continue;
      taken.push({ l: s[0] - 3, r: s[0] + w + 3, t: s[1] - 9, b: s[1] + 9 });
      x.globalAlpha = still ? 1 : clamp((born - 1900) / 400, 0, 1);
      x.lineWidth = 3.5;
      x.strokeStyle = "rgba(2,8,20,.62)";
      x.strokeText(t.name, s[0], s[1]);
      x.fillStyle = "#fff";
      x.fillText(t.name, s[0], s[1]);
    }
    x.globalAlpha = 1;
  }

  /** Where a tour is at T seconds: which leg, how far along it, and what's been travelled. */
  function onTour() {
    const { ends, arcs: way, T, total } = tour;
    let i = ends.findIndex((e) => T < e);
    if (i < 0) i = way.length;
    const start = i ? ends[i - 1] : 0;
    const k = i < way.length ? ease(clamp((T - start) / (ends[i] - start) / 0.86, 0, 1)) : 1;
    const gone_ = way.slice(0, i).reduce((s, a) => s + a.far, 0) + (way[i]?.far || 0) * (i < way.length ? k : 0);
    return { i, k, km: gone_ * EARTH, over: i >= way.length, tail: clamp((T - (ends.at(-1) || 0)) / (total - ends.at(-1)), 0, 1) };
  }
  function fly(dt) {
    const { arcs: way } = tour;
    tour.T += dt / 1000;
    const { i, k, over } = onTour();
    if (tour.at !== i) {
      tour.at = i; // sharper ground for where this one goes
      const [lon, lat] = over ? [tour.home.lon, tour.home.lat] : lonLat(unit(way[i].pts[40]));
      tour.ground = earth.look({ lon, lat }, 0);
    }
    let goal;
    if (over) goal = tour.home;
    else {
      const f = Math.min(0.999, k) * 72;
      const [lon, lat] = lonLat(unit(mix(way[i].pts[Math.floor(f)], way[i].pts[Math.floor(f) + 1], f % 1)));
      goal = { lon, lat, d: clamp(way[i].far * 1.15, 0.5, 2) + 0.25 * Math.sin(k * Math.PI) * Math.min(1, way[i].far) };
    }
    const soft = 1 - (over ? 0.965 : 0.9) ** (dt / 16);
    const at = unit(mix(ball(cam.lon, cam.lat), ball(goal.lon, goal.lat), soft));
    const [lon, lat] = lonLat(at);
    cam = { lon: lon + (over ? dt * 0.0012 : 0), lat: clamp(lat, -72, 72), h: 0, d: cam.d + (goal.d - cam.d) * soft * 0.6 };
    mid = [size.w / 2, size.h * 0.43];
    dirty = true;
    tour.on?.(clamp(tour.T / tour.total, 0, 1));
    if (tour.T >= tour.total) stopTour(true);
  }
  function stopTour(whole = false) {
    if (!tour) return;
    const { done } = tour;
    tour = null;
    measure();
    done(whole);
    go(everything(), 900);
    ask();
  }
  /** The lines so far, the plane or train on this one, and the words, which are in the video too. */
  function overTour(c) {
    const { arcs: way, legs, title } = tour;
    const { i, k, km, over, tail } = onTour();
    x.setTransform(dpr, 0, 0, dpr, 0, 0);
    x.clearRect(0, 0, size.w, size.h);
    x.lineCap = x.lineJoin = "round";
    const trace = (pts, to) => {
      x.beginPath();
      let pen = false;
      for (let n = 0; n <= to; n++) {
        const p = c.see(n < Math.floor(to) || n === to ? pts[n] : mix(pts[n], pts[Math.min(72, n + 1)], to - n));
        if (p) x[pen ? "lineTo" : "moveTo"](p[0], p[1]);
        pen = !!p;
      }
    };
    way.forEach((a, n) => {
      if (n > i) return;
      const here = n === i;
      const bright = here || over || n >= i - 2;
      trace(a.pts, here ? k * 72 : 72);
      for (const [w, ink_, see] of [[here ? 5.6 : 4.2, EDGE, 0.8], [here ? 3.4 : 2.2, inks[n % inks.length], 1]]) (x.lineWidth = w), (x.strokeStyle = ink_), (x.globalAlpha = see * (bright ? 1 : 0.6)), x.stroke();
    });
    x.globalAlpha = 1;
    const seen = new Set();
    const spots = [];
    const put = (at, name, ink_, big) => {
      const p = c.see(at);
      if (!p || seen.has(name)) return;
      seen.add(name);
      for (const [r, ink2] of [[big ? 7 : 4.4, "#fff"], [big ? 5 : 2.8, ink_]]) (x.beginPath(), x.arc(p[0], p[1], r, 0, 7), (x.fillStyle = ink2), x.fill());
      if (big) spots.push([p, name]);
    };
    if (!over) (put(way[i].pts[0], legs[i].from_, inks[i % inks.length], true), k > 0.9 && put(way[i].pts[72], legs[i].to_, inks[i % inks.length], true));
    way.slice(0, i).forEach((a, n) => (put(a.pts[0], legs[n].from_, inks[n % inks.length]), put(a.pts[72], legs[n].to_, inks[n % inks.length])));
    x.textAlign = "center";
    x.textBaseline = "middle";
    x.font = '600 14px "Geist Variable", system-ui, sans-serif';
    for (const [p, name] of spots) (x.lineWidth = 4), (x.strokeStyle = "rgba(2,8,20,.65)"), x.strokeText(name, p[0], p[1] + 21), (x.fillStyle = "#fff"), x.fillText(name, p[0], p[1] + 21);
    if (!over) {
      const spot = (v) => {
        const g = clamp(v, 0, 1) * 72;
        const n = Math.min(71, Math.floor(g));
        return c.see(mix(way[i].pts[n], way[i].pts[n + 1], g - n));
      };
      const [a, p, b] = [spot(k - 0.012), spot(k), spot(k + 0.012)];
      if (a && p && b) vehicle(p, Math.atan2(b[1] - a[1], b[0] - a[0]), legs[i].kind, 1.7, inks[i % inks.length]);
    }
    // The words
    const [L, H] = [24, size.h];
    const g = x.createLinearGradient(0, H - 260, 0, H);
    g.addColorStop(0, "rgba(2,3,10,0)");
    g.addColorStop(1, "rgba(2,3,10,.94)");
    x.fillStyle = g;
    x.fillRect(0, H - 260, size.w, 260);
    x.textAlign = "left";
    x.textBaseline = "alphabetic";
    const words = (text, y, font, color, see = 1) => {
      let px = +/(\d+)px/.exec(font)[1];
      do x.font = font.replace(/\d+px/, `${px}px`);
      while (x.measureText(text).width > size.w - 2 * L && --px > 13);
      x.globalAlpha = see;
      x.fillStyle = color;
      x.fillText(text, L, y);
      x.globalAlpha = 1;
    };
    const voice = '700 34px "Comfortaa Variable", "Geist Variable", system-ui, sans-serif';
    const plain = '500 15px "Geist Variable", system-ui, sans-serif';
    const bar = H - 46;
    if (over) {
      const see = clamp(tail * 5, 0, 1);
      words(title, H - 122, voice.replace("34", "42"), "#fff", see);
      words(`${legs.length} trip${legs.length === 1 ? "" : "s"}, ${new Set(legs.flatMap((l) => [l.from_, l.to_])).size} places`, H - 92, plain.replace("15", "17"), "#fff", see * 0.9);
      words(`${n0(km)} km as the crow flies`, H - 68, plain.replace("15", "17"), "#fff", see * 0.9);
    } else {
      words(legs[i].date, H - 128, plain.replace("500", "600"), `color-mix(in oklab, ${inks[i % inks.length]} 55%, #fff)`);
      words(legs[i].title, H - 94, voice, "#fff");
      words(legs[i].sub || " ", H - 68, plain, "#fff", 0.8);
      x.font = plain.replace("500", "600");
      x.textAlign = "right";
      x.fillStyle = "#fff";
      x.fillText(`${n0(km)} km`, size.w - L, H - 128);
      x.textAlign = "left";
    }
    x.fillStyle = "rgba(255,255,255,.2)";
    x.fillRect(L, bar, size.w - 2 * L, 3);
    const upto = (over ? 1 : (i + k) / way.length) * (size.w - 2 * L);
    const six = x.createLinearGradient(L, 0, size.w - L, 0);
    inks.forEach((ink_, n) => (six.addColorStop(n / 6, ink_), six.addColorStop((n + 1) / 6 - 0.001, ink_)));
    x.fillStyle = six;
    x.fillRect(L, bar, upto, 3);
    words("trackapp.dev · Earth by NASA Earth Observatory", H - 22, plain.replace("15", "11"), "#fff", 0.55);
  }

  function tick(t) {
    frame = 0;
    if (gone || document.hidden || tour?.filming) return;
    if (earth.lost()) return on.lost?.();
    const dt = Math.min(200, t - (last || t)); // a slow phone sees fewer frames, not slower ones
    last = t;
    born += dt;
    if (tour) fly(dt);
    else if (going) {
      const g = going;
      g.t += dt;
      const k = ease(Math.min(1, g.t / g.ms));
      const [lon, lat] = lonLat(unit(mix(g.a, g.b, k)));
      const lean = g.from.lean == null ? undefined : g.from.lean * (1 - k) + leanAt(g.to.d) * k; // up from a ride's low view
      const turn = (((g.to.h || 0) - (g.from.h || 0) + 540) % 360) - 180;
      cam = { lon, lat, h: (g.from.h || 0) + turn * k, d: Math.exp(Math.log(g.from.d) * (1 - k) + Math.log(g.to.d) * k) + g.up * Math.sin(k * Math.PI) * Math.min(1, g.up), lean: k < 1 ? lean : undefined };
      mid = mix(g.mid, aim(), k);
      dirty = true;
      if (g.t >= g.ms) going = null;
    } else if (ride) {
      const { i, ms, d } = ride;
      const k = (ride.k = Math.min(1, ride.k + dt / ms));
      const pts = arcs[i].pts;
      const f = Math.min(0.999, ease(k)) * 72;
      const here = unit(mix(pts[Math.floor(f)], pts[Math.floor(f) + 1], f % 1));
      const [lon, lat] = lonLat(here);
      const [lon2, lat2] = lonLat(unit(pts[Math.min(72, Math.floor(f) + 2)]));
      const head = Math.atan2(Math.sin((lon2 - lon) * R) * Math.cos(lat2 * R), Math.cos(lat * R) * Math.sin(lat2 * R) - Math.sin(lat * R) * Math.cos(lat2 * R) * Math.cos((lon2 - lon) * R)) / R;
      const soft = 1 - 0.94 ** (dt / 16);
      const turn = ((head - (cam.h || 0) + 540) % 360) - 180;
      cam = { lon, lat, h: (cam.h || 0) + (f < 70 ? turn * soft : 0), d: cam.d + (d * (1.25 - 0.4 * Math.sin(k * Math.PI)) - cam.d) * soft, lean: (cam.lean ?? leanAt(cam.d)) + (0.98 - (cam.lean ?? leanAt(cam.d))) * soft };
      mid = mix(mid, [aim()[0], aim()[1] + size.h * 0.06], soft);
      ride.at = ease(k);
      dirty = true;
      if (k === 1) land();
    } else if (drift) {
      cam.lon += drift[0] * dt;
      cam.lat = clamp(cam.lat + drift[1] * dt, -78, 78);
      drift = drift.map((v) => v * 0.95 ** (dt / 16));
      dirty = true;
      if (Math.hypot(...drift) < 0.0008) drift = null;
    }
    if (real !== realTo) (real += clamp(realTo - real, -dt / 600, dt / 600)), (dirty = true);
    if (earth.fade(dt)) dirty = true;
    const c = cameraAt(cam, size, mid);
    if (dirty) (earth.draw(c, size, mid, ease(real), dpr), (rested = 0));
    else if ((rested += dt) > 120 && rested - dt <= 120) sharpen();
    dirty = false;
    if (tour) overTour(c);
    else overlay(c, t);
    if (!still || held.size || going || realTo !== real || rested <= 120) ask();
  }
  const ask = () => (frame ||= requestAnimationFrame(tick));
  const poke = () => ((dirty = true), ask());
  const sharpen = () => {
    const wide = (Math.max(size.h, size.w) / cameraAt(cam, size, mid).f) * cam.d;
    void earth.look(cam, 0);
    if (wide < 1.05) void earth.look(cam, 1);
  };

  function land() {
    if (!ride) return;
    const { done, i } = ride;
    ride = null;
    done();
    go(view([i]), 1600);
  }

  /* your hands */
  const held = new Map();
  let from = null;
  const spread = () => {
    const [a, b] = [...held.values()];
    return b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  };
  const grab = () => (from = { gap: spread(), d: cam.d });
  const zoom = (d) => ((cam.d = clamp(d, NEAR, FAR)), (dirty = true));
  over.addEventListener("pointerdown", (e) => {
    if (tour) return;
    over.setPointerCapture(e.pointerId);
    held.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t: performance.now(), v: [0, 0] });
    if (ride) {
      const { done } = ride;
      ride = null;
      done();
    }
    going = drift = null;
    grab();
    poke();
  });
  over.addEventListener("pointermove", (e) => {
    const p = held.get(e.pointerId);
    if (!p) return;
    const [dx, dy, dt] = [e.clientX - p.x, e.clientY - p.y, Math.max(4, performance.now() - p.t)];
    Object.assign(p, { x: e.clientX, y: e.clientY, t: performance.now() });
    if (held.size > 1) return void (from.gap && zoom((from.d * from.gap) / Math.max(20, spread())));
    // The ground under your finger stays under it
    const per = Math.min(0.5, cam.d / cameraAt(cam, size, mid).f / R);
    const [c, s] = [Math.cos((cam.h || 0) * R), Math.sin((cam.h || 0) * R)];
    const step = [((-dx * c + dy * s) * per) / Math.max(0.25, Math.cos(cam.lat * R)), (dx * s + dy * c) * per];
    cam.lon += step[0];
    cam.lat = clamp(cam.lat + step[1], -78, 78);
    p.v = step.map((v, i) => p.v[i] * 0.6 + (v / dt) * 0.4);
    dirty = true;
  });
  const drop = (e) => {
    const p = held.get(e.pointerId);
    held.delete(e.pointerId);
    if (!p) return;
    if (held.size) return void grab();
    const tap = Math.hypot(e.clientX - p.x0, e.clientY - p.y0) < 8;
    if (tap && e.type === "pointerup") return hit(e.clientX, e.clientY);
    if (!still && performance.now() - p.t < 60) drift = p.v.map((v) => clamp(v, -0.12, 0.12));
  };
  for (const n of ["pointerup", "pointercancel"]) over.addEventListener(n, drop);
  over.addEventListener("wheel", (e) => {
    e.preventDefault();
    going = drift = null;
    zoom(cam.d * Math.exp(e.deltaY * 0.0014));
    ask();
  }, { passive: false });
  /** A tap on a line picks it. */
  function hit(cx, cy) {
    const b = box.getBoundingClientRect();
    const c = cameraAt(cam, size, mid);
    let best = [22, -1];
    arcs.forEach((a, i) => a.pts.forEach((p) => {
      const q = c.see(p);
      const far = q ? Math.hypot(q[0] - cx + b.left, q[1] - cy + b.top) : 99;
      if (far < best[0]) best = [far, i];
    }));
    if (best[1] >= 0) on.pick?.(best[1]);
  }

  const eye = new ResizeObserver(() => {
    if (tour) return;
    measure();
    if (cam) (mid = aim()), poke();
  });
  measure();
  const wake = () => document.hidden || ((last = 0), poke());
  document.addEventListener("visibilitychange", wake);

  return {
    /** How much of the foot the cards cover. */
    room(bottom) {
      foot = bottom;
      if (tour) return;
      if (!cam) {
        const home = everything();
        cam = still ? home : { lon: home.lon - 38, lat: home.lat * 0.4, d: FAR, h: 0 };
        mid = aim();
        eye.observe(box);
        sharpenFor(home);
        go(home, 2400);
        on.ready();
      } else if (!ride && lookAt) going || go(lookAt, 500);
      else if (!ride) go(chosen < 0 ? everything() : view([chosen]), 700);
      ask();
    },
    /** One route (its number), or all of them (-1). */
    pick(n) {
      chosen = n;
      if (ride) ride = null;
      const to = n < 0 ? everything() : view([n]);
      sharpenFor(to);
      go(to, 1500);
      ask();
    },
    fly(n, done) {
      chosen = n;
      going = drift = null;
      ride = { i: n, k: 0, at: 0, ms: 6500 + Math.min(7000, arcs[n].far * 9000), d: clamp(arcs[n].far * 0.9, 0.42, 0.9), done };
      ask();
    },
    land,
    light(on) {
      realTo = on ? 1 : 0;
      if (still) real = realTo;
      poke();
    },
    /** On a single route: what's at `at` on it ({ at: [lon, lat], name, place, line }), with the plane or train there. Null: the whole way again. */
    look(m) {
      mark = m && { name: m.name, at: ball(...m.at), place: m.place && ball(...m.place), line: m.line?.map((q) => ball(...q)) };
      const r = routes[0];
      if (!m) {
        lookAt = null;
        delete r.at;
        go(everything(), 1300);
        return ask();
      }
      const p = ball(...m.at);
      const flat = arcs[0].pts.map(unit);
      let [best, n] = [-2, 0];
      flat.forEach((q, i) => dot(p, q) > best && ((best = dot(p, q)), (n = i)));
      const [a, b] = [flat[Math.max(0, n - 1)], flat[Math.min(72, n + 1)]];
      const k = clamp(dot(p.map((v, i) => v - a[i]), b.map((v, i) => v - a[i])) / (dot(b.map((v, i) => v - a[i]), b.map((v, i) => v - a[i])) || 1), 0, 1);
      r.at = clamp((Math.max(0, n - 1) + k * (Math.min(72, n + 1) - Math.max(0, n - 1))) / 72, 0, 1);
      const far = m.place ? angle(p, ball(...m.place)) : 0;
      const to = { lon: m.place ? (m.at[0] + near180(m.place[0], m.at[0])) / 2 : m.at[0], lat: m.place ? (m.at[1] + m.place[1]) / 2 : m.at[1], d: clamp(Math.max(far * 7, r.kind === "flight" ? 0.42 : 0.24), NEAR, 1), h: 0 };
      lookAt = to;
      sharpenFor(to);
      go(to, 1500);
      ask();
    },
    /**
     * Every trip, one after another: legs: [{ from, to, kind, date, title, sub, from_, to_ }], title for the end.
     * → a promise of true if it played to its end. on(0..1): how far. film: also returns it as a video.
     */
    async play(legs, title, { on: say = null, signal = null, film = false } = {}) {
      await document.fonts.load('700 34px "Comfortaa Variable"').catch(() => {});
      if (gone || !legs.length) return null;
      const way = legs.map(arcOf);
      const ends = [];
      for (const s of paceOf(way.map((a) => a.far))) ends.push((ends.at(-1) || 0.9) + s);
      going = drift = ride = null;
      if (film) {
        size = { w: 390, h: (390 * HIGH) / WIDE };
        dpr = WIDE / 390;
        for (const c of [under, over]) ([c.width, c.height] = [WIDE, HIGH]), (c.style.objectFit = "cover");
      }
      const [lon, lat] = legs[0].from;
      const home = fit(way.flatMap((a) => [a.pts[0], a.pts[72]]), size, { l: 30, r: size.w - 30, t: 60, b: size.h * 0.74 });
      cam = { lon: lon - 30, lat: lat * 0.5, d: 2.6, h: 0 };
      let ended = () => {};
      const over_ = new Promise((ok) => (ended = ok));
      tour = { legs, title, arcs: way, ends, total: ends.at(-1) + 5, T: 0, home, on: film ? null : say, done: ended, filming: film };
      signal?.addEventListener("abort", () => stopTour(false), { once: true });
      if (!film) return void earth.look({ lon, lat }, 0), poke(), over_;
      // A video: each frame drawn for itself, its ground waited for
      const mine = tour;
      const c = Object.assign(document.createElement("canvas"), { width: WIDE, height: HIGH });
      const y = c.getContext("2d", { alpha: false });
      const stopped = new AbortController();
      void over_.then(() => stopped.abort());
      await earth.look({ lon, lat }, 0);
      try {
        return await filmed(c, mine.total - 0.05, async (t) => {
          if (tour !== mine) return;
          if (earth.lost()) throw new Error("the phone took the picture's memory back"); // never a video of a frozen earth
          const dt = Math.max(0, t - mine.T) * 1000 || 1000 / FPS;
          born += dt;
          fly(dt);
          if (mine.ground) (await mine.ground, (mine.ground = null));
          if (tour !== mine) return;
          earth.fade(dt);
          const view = cameraAt(cam, size, mid);
          earth.draw(view, size, mid, ease(real), dpr);
          overTour(view);
          y.drawImage(under, 0, 0);
          y.drawImage(over, 0, 0);
        }, { on: say, signal: stopped.signal });
      } finally {
        if (tour === mine) stopTour(true);
      }
    },
    stop: () => stopTour(false),
    /** What's on the screen as a picture, with words at its foot. → a PNG, or null */
    async picture({ title, sub }) {
      await document.fonts.load('700 34px "Comfortaa Variable"').catch(() => {});
      if (gone) return null;
      const was = foot;
      dpr = Math.min(4, 1440 / size.w); // sharper than the screen: it's kept
      for (const c of [under, over]) [c.width, c.height] = [Math.round(size.w * dpr), Math.round(size.h * dpr)];
      foot = 70; // names may go where the cards were
      const c = cameraAt(cam, size, mid);
      earth.draw(c, size, mid, ease(real), dpr);
      overlay(c, performance.now());
      const out = Object.assign(document.createElement("canvas"), { width: over.width, height: over.height });
      const y = out.getContext("2d");
      y.drawImage(under, 0, 0);
      y.drawImage(over, 0, 0);
      foot = was;
      y.scale(dpr, dpr);
      const dark = y.createLinearGradient(0, size.h - 220, 0, size.h);
      dark.addColorStop(0, "rgba(2,3,10,0)");
      dark.addColorStop(1, "rgba(2,3,10,.92)");
      y.fillStyle = dark;
      y.fillRect(0, size.h - 220, size.w, 220);
      y.fillStyle = "#fff";
      let big = 34;
      do y.font = `700 ${big}px "Comfortaa Variable", "Geist Variable", system-ui, sans-serif`;
      while (y.measureText(title).width > size.w - 48 && --big > 16);
      y.fillText(title, 24, size.h - 72);
      y.font = '500 15px "Geist Variable", system-ui, sans-serif';
      y.globalAlpha = 0.85;
      y.fillText(sub, 24, size.h - 46);
      y.font = '500 12px "Geist Variable", system-ui, sans-serif';
      y.globalAlpha = 0.6;
      y.fillText("trackapp.dev · Earth by NASA Earth Observatory", 24, size.h - 22);
      measure();
      return new Promise((ok) => out.toBlob(ok, "image/png"));
    },
    end() {
      gone = true;
      cancelAnimationFrame(frame);
      eye.disconnect();
      document.removeEventListener("visibilitychange", wake);
      earth.end();
      for (const c of [under, over]) (c.width = c.height = 0), c.remove();
    },
  };
  function sharpenFor(to) {
    void earth.look(to, 0);
    if ((Math.max(size.h, size.w) / cameraAt(to, size, mid).f) * to.d < 1.05) void earth.look(to, 1);
  }
}
