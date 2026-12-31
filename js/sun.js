// Where the sun is, worked out on the phone: which side of a train or plane gets the sunrise or
// sunset, and whether it's day at a place now. The low-precision solar position of the US Naval
// Observatory (good to a small part of a degree until 2050): no service is asked.

import { bearing } from "./util.js";

const R = Math.PI / 180;
const wrap = (d) => ((d % 360) + 360) % 360;
/** The upper edge of the sun on the horizon, with the air's bending: the usual meaning of sunrise. */
const HORIZON = -0.833;
/** From cruising height (about 11 km) the horizon is this much lower: the sun sets later and rises sooner. */
const DIP = 3.4;
/** How high a plane is, 0 to 1 of the way to its cruise: up in the first 20 minutes, down in the last 25. */
const height = (t, a, b) => Math.max(0, Math.min(1, (t - a) / 1200000, (b - t) / 1500000));
/** Within this of straight ahead or behind, the sun is on neither side. */
const AHEAD = 15;

/** Its place in the sky at a moment: right ascension (degrees), declination (radians), and Greenwich's hour (degrees). */
function sky(ms) {
  const d = ms / 86400000 - 10957.5; // days since noon on 1 January 2000
  const g = (357.529 + 0.98560028 * d) * R;
  const q = 280.459 + 0.98564736 * d;
  const l = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * R;
  const e = (23.439 - 0.00000036 * d) * R;
  const ra = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l)) / R;
  return { ra, dec: Math.asin(Math.sin(e) * Math.sin(l)), gmst: 280.46061837 + 360.98564736629 * d };
}
/** Where on earth the sun is overhead: [lon, lat]. */
export function sunOver(ms) {
  const { ra, dec, gmst } = sky(ms);
  return [wrap(ra - gmst + 180) - 180, dec / R];
}

/** The sun from a place at a moment: { alt, az } in degrees (alt above the horizon, az from north, clockwise). */
export function sunAt(ms, lat, lon) {
  const { ra, dec, gmst } = sky(ms);
  const hour = wrap(gmst + lon - ra) * R;
  const p = lat * R;
  const alt = Math.asin(Math.sin(p) * Math.sin(dec) + Math.cos(p) * Math.cos(dec) * Math.cos(hour));
  const az = Math.atan2(-Math.sin(hour), Math.tan(dec) * Math.cos(p) - Math.sin(p) * Math.cos(hour));
  return { alt: alt / R, az: wrap(az / R) };
}

/**
 * A trip's sun. path: [{ lon, lat, t, name? }] in order, t in ms (a halt may come twice: in, out).
 * → { events: [{ kind: "sunrise" | "sunset", t, side: "left" | "right" | null, near }], left, right, day, mins }
 * left, right: minutes with the sun up on that side, facing the way it goes. Null with too little to go on.
 */
export function sunOnTrip(path, { step = 60000, flying = false } = {}) {
  const pts = (path || []).filter((p) => [p.lon, p.lat, p.t].every(Number.isFinite));
  if (pts.length < 2 || pts.at(-1).t - pts[0].t < 10 * step) return null;
  const out = { events: [], left: 0, right: 0, day: 0, mins: Math.round((pts.at(-1).t - pts[0].t) / 60000) };
  let i = 0;
  let head = null;
  let was = null;
  for (let t = pts[0].t; t <= pts.at(-1).t; t += step) {
    while (i < pts.length - 2 && t > pts[i + 1].t) i++;
    const [a, b] = [pts[i], pts[i + 1]];
    if (a.lon !== b.lon || a.lat !== b.lat) head = bearing([a.lon, a.lat], [b.lon, b.lat]); // at a halt it still faces the way it came in
    const k = b.t > a.t ? Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t))) : 0;
    const across = ((b.lon - a.lon + 540) % 360) - 180; // the short way round, over the date line too
    const s = sunAt(t, a.lat + (b.lat - a.lat) * k, a.lon + across * k);
    const off = head == null ? 0 : ((s.az - head + 540) % 360) - 180; // right is positive
    const side = Math.abs(off) < AHEAD || Math.abs(off) > 180 - AHEAD ? null : off > 0 ? "right" : "left";
    const up = s.alt > HORIZON - (flying ? DIP * Math.sqrt(height(t, pts[0].t, pts.at(-1).t)) : 0);
    if (up) {
      out.day += step / 60000;
      if (side) out[side] += step / 60000;
    }
    if (was != null && was !== up) out.events.push({ kind: up ? "sunrise" : "sunset", t, side, near: (k < 0.5 ? a : b).name || null });
    was = up;
  }
  return out;
}

/** What light it is there: "dawn" | "day" | "golden" | "dusk" | "night". */
export function lightAt(ms, lat, lon) {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    const h = new Date(ms).getHours(); // no place to go by: the phone's own clock
    return h < 5 || h >= 20 ? "night" : h < 8 ? "dawn" : h < 16 ? "day" : h < 19 ? "golden" : "dusk";
  }
  const alt = sunAt(ms, lat, lon).alt;
  const rising = sunAt(ms + 600000, lat, lon).alt > alt;
  return alt < -8 ? "night" : alt < 0 ? (rising ? "dawn" : "dusk") : alt < 14 ? (rising ? "dawn" : "golden") : "day";
}
