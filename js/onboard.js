// On board: this phone's location as a source of its own, for when the railway goes quiet.
//
// Every station on the line, stops and pass-throughs alike, has a place and a timetable time. So
// the phone's position says how far along the line the train is, and the moment it passes a
// station says how late it is there: measured, not guessed. Between stations only the position is
// shown. What it measures is kept with the saved trip as your own report ("told", run-end.js), so
// every screen follows, and a railway report for the same station still wins.
//
// The location itself never leaves the phone, and nothing runs unless you say you're on board.

import { h, svg, clock, fmtMin, ago } from "./util.js";
import { icons } from "./icons.js";
import { peek, put } from "./live.js";
import { journeyById, updateJourney, stopOf } from "./journeys.js";
import { tellArrival, withTravellerReports } from "./run-end.js";
import { km as kmBetween } from "./plans.js";
import { startRide, stopRide, rideTrouble } from "./ride.js";
import { tripLink } from "./links.js";

const MIN = 60000;
const OFF_KM = 3; // further than this from the line between two stations: not on this line
const ROUGH_M = 1500; // a fix vaguer than this says nothing useful
const GAP_MS = 3 * MIN; // fixes further apart than this can't time what happened between them
const EDGE_KM = 0.3; // a stop is reached this far before its point, and left this far after
const TOP_KMH = 200; // faster than any train here: a bad fix

const placed = (stops) => stops.filter((s) => Number.isFinite(s.lat) && Number.isFinite(s.lon) && Number.isFinite(s.km));

/**
 * Where a fix falls on the line: { km, from, to, away } (km by the railway's own distances, from
 * and to the stations either side), or { off: true, away } when it isn't near it.
 */
export function onLine(stops, fix, lastKm = null) {
  const g = placed(stops);
  let best = null;
  for (let i = 0; i < g.length - 1; i++) {
    const [a, b] = [g[i], g[i + 1]];
    if (lastKm != null && b.km < lastKm - 2) continue; // trains don't go back
    // Flat enough over one section of line
    const kx = 111.32 * Math.cos((fix.lat * Math.PI) / 180);
    const [bx, by] = [(b.lon - a.lon) * kx, (b.lat - a.lat) * 110.57];
    const [px, py] = [(fix.lon - a.lon) * kx, (fix.lat - a.lat) * 110.57];
    const len = bx * bx + by * by;
    const f = len ? Math.min(1, Math.max(0, (px * bx + py * by) / len)) : 0;
    const away = Math.hypot(px - f * bx, py - f * by);
    if (!best || away < best.away) best = { away, km: a.km + f * (b.km - a.km), from: a, to: b };
  }
  if (!best) return null;
  return best.away > OFF_KM ? { off: true, away: best.away } : best;
}

/**
 * What happened between two places on the line, { km, at } each (at in ms): a stop reached or left,
 * a station passed. → [{ code, arr?, dep? }] with the times between the two fixes, in line order.
 */
export function passed(stops, a, b) {
  const gone = b.km - a.km;
  const took = b.at - a.at;
  if (!(gone > 0) || !(took > 0) || took > GAP_MS || gone / (took / 3600000) > TOP_KMH) return [];
  const when = (km) => (a.km < km && b.km >= km ? new Date(a.at + ((km - a.km) / gone) * took).toISOString() : null);
  const g = placed(stops);
  const out = [];
  g.forEach((s, i) => {
    const last = i === g.length - 1;
    const arr = i === 0 ? null : when(s.halts && !last ? s.km - EDGE_KM : s.km - (last ? 0.05 : 0));
    const dep = last ? null : s.halts ? when(s.km + EDGE_KM) : arr;
    // Half an hour ahead of the timetable: this isn't that train
    const early = (at, sched) => at && sched && Date.parse(sched) - Date.parse(at) > 30 * MIN;
    if ((arr || dep) && !early(arr, s.sched?.arr) && !early(dep, s.sched?.dep)) out.push({ code: s.code, name: s.name, halts: !!s.halts, ...(arr ? { arr } : {}), ...(dep ? { dep } : {}) });
  });
  return out;
}

/** Keep what was measured with the trip: every stop, and only the newest station passed without stopping. */
export function noteSeen(told, list) {
  let seen = told?.seen || [];
  for (const x of list) {
    const was = seen.find((s) => s.code === x.code && s.gps);
    seen = seen.filter((s) => s.code !== x.code && !(s.gps && !s.halts));
    seen.push({ ...was, ...x, gps: true, at: x.dep || x.arr });
  }
  return { ...(told || {}), seen };
}

/* ---------------- following ---------------- */

const KEY = "onboard";
let trip = null; // { id, no, date }
let watchId = null;
let last = null; // { km, at } of the newest good fix
let state = null; // what the card says
const cards = new Set();
let said = null; // what just happened with the family link (the page redraws under the card)
const hears = new Set();
/** What it knows now, for a screen: { state, trip }; and hearing every change. */
export const onboardNow = () => ({ state, trip });
export const onOnboard = (fn) => (hears.add(fn), () => hears.delete(fn));
const say = (s) => {
  state = s;
  for (const fn of hears) fn();
  for (const c of cards) c.el.isConnected || c.fresh ? c.paint() : cards.delete(c);
};
const keep = (t) => {
  try {
    t ? localStorage.setItem(KEY, JSON.stringify(t)) : localStorage.removeItem(KEY);
  } catch {
    /* it follows until the app closes */
  }
};

export function stopOnboard() {
  if (watchId != null) navigator.geolocation.clearWatch(watchId);
  watchId = last = trip = null;
  keep(null);
  say(null);
}

export function startOnboard(j) {
  said = null;
  if (watchId != null) stopOnboard();
  trip = { id: j.id, no: j.no, date: j.startDate };
  last = null;
  keep(trip);
  say({ finding: true });
  watchId = navigator.geolocation.watchPosition(onFix, onFail, { enableHighAccuracy: true, timeout: 30000, maximumAge: 5000 });
}

/** The app was closed on the way: carry on, only when the browser needn't ask again. */
export async function resumeOnboard() {
  try {
    const t = JSON.parse(localStorage.getItem(KEY) || "null");
    if (!t || watchId != null) return;
    const j = journeyById(t.id);
    if (!j || j.result?.arrActual || Date.now() - Date.parse(j.arr || j.dep) > 24 * 60 * MIN) return keep(null);
    const ok = await navigator.permissions?.query({ name: "geolocation" });
    if (ok?.state === "granted" && watchId == null) startOnboard(j);
  } catch {
    /* start it again by hand */
  }
}

function onFail(e) {
  if (e.code !== 1) return say({ ...(state || {}), finding: !state?.km, weak: true }); // no fix just now: keep trying
  stopOnboard();
  say({ error: "Location is off for Track in this browser. Turn it on in your browser's settings to use this." });
}

function onFix(p) {
  const j = trip && journeyById(trip.id);
  if (!j) return stopOnboard();
  const { latitude: lat, longitude: lon, accuracy, speed } = p.coords;
  if (accuracy > ROUGH_M) return say({ ...(state || {}), finding: !state?.km, weak: true });
  const run = peek("train", trip.no, trip.date);
  if (!run?.stops?.length) return say({ finding: true });
  // Some browsers count a fix's time from another start: then it's simply now
  const at = Math.abs(p.timestamp - Date.now()) < 10 * MIN ? p.timestamp : Date.now();
  const spot = onLine(run.stops, { lat, lon }, last?.km);
  if (!spot || spot.off) return say({ off: spot ? Math.round(spot.away) : null, at });
  const stop = stopOf(j);
  const mine = run.stops.find((s) => s.code === stop.code);
  const board = run.stops.find((s) => s.code === j.from.code);
  const now = { km: last ? Math.max(last.km, spot.km) : spot.km, at }; // a wobble backwards isn't travel
  const found = last ? passed(run.stops, last, now) : [];
  last = now;
  say({ km: now.km, from: spot.from, to: spot.to, kmh: speed > 1.5 ? Math.round(speed * 3.6) : null, at });

  const got = found.find((x) => x.code === mine?.code && x.arr);
  // Standing at your stop counts too, when its point on the map is a little past the platform
  const there = !got && mine && now.km > (board?.km ?? 0) + 1 && kmBetween({ lat, lon }, mine) < 0.4 && speed != null && speed >= 0 && speed < 1;
  const on = found.filter((x) => {
    const s = run.stops.find((y) => y.code === x.code);
    return s.km >= (board?.km ?? 0) && s.km < (mine?.km ?? Infinity);
  });
  // Where you board, only its leaving is yours to report
  for (const x of on) if (x.code === board?.code) delete x.arr;
  const list = on.filter((x) => x.arr || x.dep);
  if (list.length) updateJourney(j.id, { told: noteSeen(j.told, list) });
  if (got || there) {
    tellArrival(journeyById(j.id), { code: mine.code, name: mine.name, at: got?.arr || new Date(at).toISOString() });
    stopOnboard();
  }
  // Every screen showing this run redraws from the merged copy
  if (list.length || got || there) put("train", j.no, j.startDate, withTravellerReports(run, j.no, j.startDate));
}

/* ---------------- the card ---------------- */

/** On the train's page, for your own trip while it's on: start it, or see where you are. */
export function onboardCard(j) {
  if (!("geolocation" in navigator)) return null;
  const el = h("section", { class: "onb", "aria-label": "Where you are" });
  const c = { el, fresh: true, paint };
  setTimeout(() => (c.fresh = false), 1000);
  /** Let family follow: the link, and turning it off. */
  function family(stop) {
    const on = journeyById(j.id)?.ride;
    const btn = (icon, text, run) => h("button", { type: "button", class: "cta small secondary", on: { click: run } }, svg(icon), text);
    const send = async () => {
      said = null;
      const ride = await startRide(journeyById(j.id));
      const to = stopOf(journeyById(j.id));
      const url = tripLink({ mode: "train", no: j.no, date: j.startDate, stop: to.code, board: j.from.code, ride });
      const text = `Follow my train ${j.no} to ${to.name}:`;
      try {
        if (navigator.share) await navigator.share({ text, url });
        else await navigator.clipboard.writeText(`${text} ${url}`), (said = "Link copied. Send it to whoever's following.");
      } catch (e) {
        if (e?.name !== "AbortError") said = `Copy this link: ${url}`;
      }
      say(state); // whichever card is on the page now
    };
    const note = said || (on && rideTrouble()) || (on ? "Whoever has your link sees when you pass each station. It's deleted after 3 days." : "Family can follow too. They see when you pass each station, never where you are.");
    return [
      h("p", { class: "onb-note", role: "status", text: note }),
      h(
        "div",
        { class: "onb-acts" },
        btn(icons.share, on ? "Send link again" : "Let family follow", send),
        on
          ? btn(icons.close, "Stop sharing", async () => {
              said = (await stopRide(j)) ? "Sharing is off, and the times are deleted." : "Couldn't reach Track's server, so it's still on. Try again when you have signal.";
              say(state); // whichever card is on the page now
            })
          : null,
        stop
      ),
    ];
  }
  function paint() {
    const mine = trip?.id === j.id;
    const s = mine || state?.error ? state : null;
    const row = (title, ...lines) =>
      h("div", { class: "onb-row" }, h("span", { class: "onb-ic", "aria-hidden": "true" }, svg(icons.pin)), h("div", { class: "onb-txt" }, h("b", { text: title }), ...lines.filter(Boolean).map((t) => h("span", { text: t }))));
    if (!mine)
      return void el.replaceChildren(
        row("On board? Follow it from this phone", s?.error || "For when the railway goes quiet. Your location stays on this phone, and it works while Track is open on screen."),
        h("button", { type: "button", class: "cta secondary", on: { click: () => startOnboard(j) } }, svg(icons.pin), "I'm on board")
      );
    const stop = h("button", { type: "button", class: "cta small secondary", on: { click: stopOnboard } }, svg(icons.close), "Stop tracking");
    if (s?.km == null)
      return void el.replaceChildren(s?.off !== undefined ? row("Not on this train's line", s.off ? `This phone is about ${s.off} km from it.` : null) : row("Finding you…", s?.weak ? "No clear signal yet. A window seat helps." : null), stop);
    const left = Math.max(0, s.to.km - s.km);
    const seen = (journeyById(j.id)?.told?.seen || []).filter((x) => x.gps).at(-1);
    const run = seen && peek("train", j.no, j.startDate)?.stops?.find((x) => x.code === seen.code);
    const sched = seen && (seen.dep ? run?.sched?.dep : run?.sched?.arr);
    const late = sched ? Math.round((Date.parse(seen.at) - Date.parse(sched)) / MIN) : null;
    el.replaceChildren(
      row(
        left < 0.5 ? `At ${s.to.name}` : `${left < 10 ? left.toFixed(1) : Math.round(left)} km before ${s.to.name}`,
        [`After ${s.from.name}`, s.kmh ? `${s.kmh} km/h` : null, `this phone, ${ago(new Date(s.at).toISOString())}`].filter(Boolean).join(" · "),
        seen ? `${seen.dep ? (seen.halts ? "Left" : "Passed") : "Reached"} ${seen.name} ${clock(seen.at)}${late == null ? "" : Math.abs(late) < 5 ? ", on time" : `, ${fmtMin(late)} ${late > 0 ? "late" : "early"}`}` : "How late it is shows at the next station."
      ),
      ...family(stop)
    );
  }
  cards.add(c);
  paint();
  return el;
}
