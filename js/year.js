// Your year in travel: a film drawn from your own past trips (js/film.js), with its controls. Tap
// right or left to move, hold to pause, swipe down to close. Every number is added up on the phone;
// a scene with nothing recorded behind it isn't in it. It leaves as a video, a picture of any
// scene, or a link that puts a friend's year beside yours.

import { h, svg, put, dtf, duration, fmtMin, IST, prefersReducedMotion } from "./util.js";
import { icons } from "./icons.js";
import { stopOf } from "./journeys.js";
import { placesBeen, stampTilt } from "./stats-ui.js";
import { tripRoutes, yearOf } from "./places.js";
import { arcs, viewOf, landDots, worldLines } from "./globe.js";
import { openStage } from "./stage.js";
import { W, frame, scenes, duel, record, videoKind, alpha } from "./film.js";

const EARTH_KM = 40075; // round the equator
const n0 = (n) => Math.round(n).toLocaleString("en-US");
const kmOf = (j) => j.result?.km ?? j.km ?? 0;
const minOf = (j) => (j.result?.travelMin > 0 ? j.result.travelMin : j.schedMin > 0 ? j.schedMin : 0);
const plural = (n, w) => `${n0(n)} ${w}${n === 1 ? "" : "s"}`;

/** What one year adds up to. */
export function yearFacts(trips, year) {
  const list = trips.filter((j) => yearOf(j) === year).sort((a, b) => Date.parse(a.dep) - Date.parse(b.dep));
  const flights = list.filter((j) => j.kind === "flight");
  const seen = list.filter((j) => j.result?.arrActual && Number.isFinite(j.result.arrDelay));
  const long = [...list].sort((a, b) => kmOf(b) - kmOf(a))[0];
  const late = [...seen].sort((a, b) => b.result.arrDelay - a.result.arrDelay)[0];
  const km = list.reduce((n, j) => n + kmOf(j), 0);
  return {
    year,
    list,
    flights: flights.length,
    trains: list.length - flights.length,
    km,
    round: km / EARTH_KM,
    minutes: list.reduce((n, j) => n + minOf(j), 0),
    longest: long && kmOf(long) > 0 ? { j: long, km: kmOf(long) } : null,
    seen: seen.map((j) => j.result.arrDelay),
    onTime: seen.filter((j) => j.result.arrDelay <= 15).length,
    latest: late?.result.arrDelay > 15 ? { j: late, min: late.result.arrDelay } : null,
    places: placesBeen(list),
  };
}

/** "Half way round the Earth", said as what it is. */
export const roundText = (r) => (r >= 1 ? `${r.toFixed(1)} times round the Earth` : `${Math.max(1, Math.round(r * 100))}% of the way round the Earth`);

/** The hour a trip left, on the clock of the place it left. Null when its times were never known. */
const hourOf = (j) => (j.noTimes ? null : +dtf("en-GB", { hour: "2-digit", hourCycle: "h23", timeZone: j.depTz || IST }).format(new Date(j.dep)));

/**
 * What kind of year it was: { name, why }, the first of these your trips really bear out, with the
 * count that says so. Null for fewer than three trips.
 */
export function yearKind(f) {
  const n = f.list.length;
  if (n < 3) return null;
  const hours = f.list.map(hourOf).filter((x) => x != null);
  const night = hours.filter((x) => x >= 20 || x < 5).length;
  const early = hours.filter((x) => x >= 5 && x < 8).length;
  const pairs = {};
  for (const j of f.list) {
    const k = [j.from.name, stopOf(j).name].sort().join(" and ");
    pairs[k] = (pairs[k] || 0) + 1;
  }
  const [route, times] = Object.entries(pairs).sort((a, b) => b[1] - a[1])[0];
  const of = (x) => (x === n ? `All ${n}` : `${x} of your ${n}`);
  if (night >= hours.length / 2 && night > 1) return { name: "Night mover", why: `${of(night)} trips left between 8 PM and 5 AM` };
  if (early >= hours.length / 2 && early > 1) return { name: "First-light leaver", why: `${of(early)} trips left between 5 and 8 AM` };
  if (times > 2 && times >= n / 2) return { name: "Route regular", why: `${of(times)} trips were between ${route}` };
  if (f.km / n >= 2500) return { name: "Long hauler", why: `Your trips averaged ${n0(f.km / n)} km` };
  if (f.flights >= n * 0.7) return { name: "Sky person", why: `${of(f.flights)} trips were flights` };
  if (f.trains >= n * 0.7) return { name: "Rail loyal", why: `${of(f.trains)} trips were by train` };
  if (f.places.length >= n * 1.5) return { name: "Place collector", why: `${f.places.length} places in ${n} trips` };
  return { name: "Rail and sky", why: `${plural(f.trains, "train")} and ${plural(f.flights, "flight")}` };
}

const signOf = (f) => ({ places: f.places.length, trips: f.list.length, km: Math.round(f.km) });

/* ---------------- a year in a link: totals and places, never a trip, a date or a booking ---------------- */

const LINK = "y1.";
export const isYear = (text) => typeof text === "string" && text.startsWith(LINK);
export function packYear(f, name = "") {
  const v = [f.year, Math.round(f.km), f.list.length, f.flights, f.minutes, f.places.map((p) => p.code).slice(-60).join(" "), String(name).slice(0, 24)];
  return LINK + btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(v)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
/** Read back, trusting nothing in it: null unless every part is what it should be. */
export function readYear(text) {
  if (!isYear(text) || text.length > 2000) return null;
  try {
    const v = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(text.slice(LINK.length).replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0))));
    const [year, km, trips, flights, minutes, codes, name] = v;
    const whole = (n, top) => Number.isInteger(n) && n >= 0 && n <= top;
    const places = String(codes).split(" ").filter((c) => /^[A-Z0-9]{1,6}$/.test(c));
    if (!/^20\d\d$/.test(year) || !whole(km, 5e6) || !whole(trips, 5000) || !trips || !whole(flights, trips) || !whole(minutes, 6e5) || places.length > 60) return null;
    return { year, km, trips, flights, minutes, places, name: String(name || "").replace(/[^\p{L}\p{M}\p{N} .'-]/gu, "").trim().slice(0, 24) };
  } catch {
    return null;
  }
}

/* ---------------- the player ---------------- */

function palette() {
  const css = getComputedStyle(document.documentElement);
  return Object.fromEntries(["green", "night", "brown", "sand", "mercury", "chalk", "coffee", "nutmeg", "neutral"].map((k) => [k, css.getPropertyValue(`--${k}`).trim()]));
}
const fontsReady = () => Promise.all([800, 700, 400].map((w) => document.fonts.load(`${w} 40px Manrope`))).catch(() => {});

/** Play a list of scenes full screen. acts: what's offered on the last one. share(blob, name, text): hands a picture on. */
function play(list, { id, label, acts, C, shareAs }) {
  const still = prefersReducedMotion();
  const canvas = h("canvas", { class: "yr-film", role: "img", "aria-label": label });
  const x = canvas.getContext("2d", { alpha: false });
  let [at, t, from, fromT, frameId, last, held, stopped, gone, busy] = [0, 0, null, 0, 0, 0, false, still, false, false];
  const bars = list.map(() => h("i"));
  const said = h("p", { class: "sr-only yr-said", role: "status" });
  const pause = h("button", { type: "button", class: "icon-btn yr-pause" });
  const send = h("button", { type: "button", class: "icon-btn yr-send", "aria-label": "Share this card" }, svg(icons.share));
  const back = h("button", { type: "button", class: "yr-tap back", "aria-label": "Previous card" });
  const next = h("button", { type: "button", class: "yr-tap next", "aria-label": "Next card" });
  const foot = h("div", { class: "yr-acts" }, acts);
  const { d, body } = openStage({ id, label, onClose: () => ((gone = true), cancelAnimationFrame(frameId), size.disconnect()) });
  d.classList.add("yr");
  d.prepend(canvas);
  put(body, h("div", { class: "yr-bars", "aria-hidden": "true" }, bars), said, back, next, h("div", { class: "yr-ctl" }, pause, send), foot);

  const draw = () => {
    const [w, hg] = [d.clientWidth, d.clientHeight];
    if (!w || !hg) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const [pw, ph] = [Math.round(w * dpr), Math.round(hg * dpr)];
    if (canvas.width !== pw || canvas.height !== ph) [canvas.width, canvas.height] = [pw, ph];
    // A phone upright fills its screen; anything wider holds a 9:16 film, its colour running to the edges
    const k = Math.min(pw / W, ph / 1700);
    const left = (pw - W * k) / 2;
    x.setTransform(k, 0, 0, k, left, 0);
    frame(x, { scene: list[at], prev: from == null ? null : list[from], prevT: fromT, t: still ? Infinity : t, H: ph / k, C, bleed: left / k + 1 });
  };
  const face = () => (put(pause, svg(stopped ? icons.play : icons.pause)), pause.setAttribute("aria-label", stopped ? "Play" : "Pause"));
  const show = (i) => {
    if (i < 0 || i >= list.length || i === at) return;
    [from, fromT] = still ? [null, 0] : [at, t];
    [at, t] = [i, 0];
    settle();
  };
  function settle() {
    const s = list[at];
    said.textContent = s.say;
    d.classList.toggle("at-end", !!s.last);
    d.dataset.scene = s.id;
    d.style.setProperty("--ink-now", C[s.ink || "chalk"]);
    d.style.setProperty("--ink-low", alpha(C[s.ink || "chalk"], 0.3));
    d.style.setProperty("--ink-well", alpha(C[s.ink || "chalk"], 0.12));
    back.disabled = !at;
    next.disabled = !!s.last;
    bars.forEach((b, k) => b.style.setProperty("--p", k < at || (s.last && k === at) ? "100%" : "0%"));
    draw();
  }
  const tick = (now) => {
    if (gone) return;
    const dt = Math.min(50, now - (last || now)) / 1000;
    last = now;
    const s = list[at];
    const over = !!document.querySelector(`dialog[open]:not(#${id})`);
    if (!held && !stopped && !busy && !over && !document.hidden) {
      const was = t;
      t += dt;
      if (s.hits?.some((q) => was < q + 0.63 && t >= q + 0.63)) navigator.vibrate?.(12); // each stamp, where the phone can
      if (!s.last) bars[at].style.setProperty("--p", `${Math.min(100, (t / s.dur) * 100)}%`);
      if (t >= s.dur) show(at + 1);
      else draw();
    }
    frameId = requestAnimationFrame(tick);
  };
  // A tap turns the card; a longer hold only pauses
  let down = 0;
  for (const [el, by] of [[back, -1], [next, 1]]) {
    el.addEventListener("pointerdown", () => ((down = performance.now()), (held = true)));
    for (const n of ["pointerup", "pointercancel", "pointerleave"]) el.addEventListener(n, () => (held = false));
    el.addEventListener("click", () => {
      if (!down || performance.now() - down < 350) show(at + by);
      down = 0;
    });
  }
  d.addEventListener("keydown", (e) => {
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") show(at + (e.key === "ArrowRight" ? 1 : -1));
  });
  pause.addEventListener("click", () => ((stopped = !stopped), face()));
  send.addEventListener("click", async () => {
    const blob = await still1080(list[at], C);
    if (blob) shareAs(blob, `track-${list[at].id}.png`, `${list[at].say}.`.replace(/\.\.$/, "."));
  });
  const size = new ResizeObserver(draw);
  size.observe(d);
  face();
  settle();
  if (!still) frameId = requestAnimationFrame(tick);
  return { d, hold: (v) => (busy = v) };
}

/** One scene as it ends up, 1080 by 1920: the size of a story. */
function still1080(scene, C) {
  const c = h("canvas", { width: 1080, height: 1920 });
  frame(c.getContext("2d", { alpha: false }), { scene, t: scene.id === "open" ? 6 : 12, H: 1920, C, mark: true });
  return new Promise((ok) => c.toBlob(ok, "image/png"));
}

const act = (icon, text, cls = "") => h("button", { type: "button", class: `cta ${cls}` }, svg(icons[icon]), h("span", { text }));

/**
 * trips: your own past ones. share(blob, name, text): hands a picture or a video on.
 * sendLink(text, url): hands a link on. name: yours, if you've given one.
 */
export async function openYear(trips, year, { share, sendLink, name }) {
  const f = yearFacts(trips, year);
  const [{ routes }, world] = await Promise.all([tripRoutes(f.list), worldLines(), fontsReady()]);
  const C = palette();
  const list = scenes(film(f, routes, world));
  const text = `My ${year} in travel: ${plural(f.list.length, "trip")}, ${n0(f.km)} km, ${plural(f.places.length, "place")}.`;

  const video = videoKind() ? act("play", "Make a video", "yr-video") : null;
  const poster = act("share", "Share the picture", video ? "secondary yr-share" : "yr-share");
  const friend = act("user", "Compare with a friend", "secondary yr-friend");
  const p = play(list, { id: "year", label: `Your ${year} in travel`, acts: [video, poster, friend].filter(Boolean), C, shareAs: share });
  poster.addEventListener("click", async () => share(await still1080(list.at(-1), C), `my-${year}-in-travel.png`, text));
  friend.addEventListener("click", () => sendLink(`${text} Put yours beside it:`, packYear(f, name)));
  const stop = new AbortController();
  p.d.addEventListener("close", () => stop.abort());
  let made = null;
  video?.addEventListener("click", async () => {
    const say = (s) => (video.lastChild.textContent = s);
    // Phones only open their share sheet straight from a tap, so the finished video waits for one
    if (made) return share(made, `my-${year}-in-travel.${made.type.includes("mp4") ? "mp4" : "webm"}`, text);
    video.disabled = true;
    p.hold(true);
    try {
      made = await record(list, C, { on: (k) => say(`Making your video, ${Math.round(k * 100)}%`), signal: stop.signal });
      say(made ? "Share the video" : "Make a video");
    } catch {
      say("A video can't be made here");
      return;
    } finally {
      p.hold(false);
      if (video.lastChild.textContent !== "A video can't be made here") video.disabled = false;
    }
  });
}

/** What the film needs, in the words it will say. */
function film(f, routes, world) {
  const lines = arcs(routes);
  const months = Array.from({ length: 12 }, (_, m) => f.list.filter((j) => +String(j.startDate || j.dep).slice(5, 7) === m + 1).length);
  const top = Math.max(...months);
  const only = f.list.length > 2 && months.filter((m) => m === top).length === 1 ? months.indexOf(top) : -1;
  const at = (p) => p.name.replace(/\s*\([^)]*\)\s*$/, "");
  const [first, end] = [f.list[0], f.list.at(-1)];
  return {
    year: f.year,
    owner: "Your year in travel",
    ride: f.flights > f.trains ? "flight" : "train",
    tripsText: plural(f.list.length, "trip"),
    kindsText: [f.trains ? plural(f.trains, "train") : null, f.flights ? plural(f.flights, "flight") : null].filter(Boolean).join(" and "),
    km: f.km,
    round: f.round,
    kmText: `${n0(f.km)} km`,
    roundText: roundText(f.round),
    lines,
    view: lines.length ? viewOf(lines) : { lon: 78, lat: 20, zoom: 1 },
    land: world ? landDots(world.land) : null,
    fromTo: f.list.length > 1 ? `${at(first.from)} first, ${at(stopOf(end))} last` : `${at(first.from)} to ${at(stopOf(first))}`,
    places: f.places.map((p) => ({ code: p.code, kind: p.kind, month: new Date(p.at).toLocaleDateString("en-US", { month: "short" }), tilt: (parseFloat(stampTilt(p.code)) * Math.PI) / 180 })),
    placesText: plural(f.places.length, "place"),
    minutes: f.minutes,
    minutesText: duration(f.minutes * 60000),
    minutesNote: "as your trips ran, or by the timetable where that wasn't recorded",
    longest: f.longest && { kind: f.longest.j.kind === "flight" ? "flight" : "train", ends: [f.longest.j.from, stopOf(f.longest.j)], text: `${n0(f.longest.km)} km`, names: `${at(f.longest.j.from)} to ${at(stopOf(f.longest.j))}` },
    delays: f.seen.slice(-40),
    onTime: `${f.onTime} of ${f.seen.length}`,
    latest: f.latest && `${fmtMin(f.latest.min)} late`,
    latestAt: f.latest && at(stopOf(f.latest.j)),
    months,
    busiest: only < 0 ? null : { i: only, name: new Date(Date.UTC(2026, only, 15)).toLocaleDateString("en-US", { month: "long", timeZone: "UTC" }), text: `${plural(top, "trip")} set off` },
    who: yearKind(f),
    sig: signOf(f),
    sigText: `Drawn from your ${plural(f.list.length, "trip")}, ${plural(f.places.length, "place")} and ${n0(f.km)} km`,
    endLine: yearKind(f)?.name || "in travel",
    sum: summary(f),
  };
}

/* ---------------- your year beside a friend's ---------------- */

/** friend: from readYear(). trips: your own past ones. */
export async function openDuel(friend, trips, { share, sendLink, name, onAdd }) {
  await fontsReady();
  const C = palette();
  const f = yearFacts(trips, friend.year);
  const mine = f.list.length > 0;
  const them = friend.name || "Your friend";
  const b = { name: them, sig: { places: friend.places.length, trips: friend.trips, km: friend.km } };
  const both = mine ? f.places.filter((p) => friend.places.includes(p.code)) : [];
  const mode = (flights, trips) => (flights * 2 > trips ? "flight" : "train");
  const ride = [mode(f.flights, f.list.length), mode(friend.flights, friend.trips)];
  const ahead = (x, y, more, same) => (x === y ? same : `${x > y ? "You" : them} ${more}`);
  const D = mine
    ? {
        year: `${friend.year} in travel`,
        title: `You and ${them}`,
        sub: "Each line is drawn from one year's trips, places and distance",
        a: { name: "You", sig: signOf(f) },
        b,
        both: both.length ? { n: plural(both.length, "place"), text: `${both.slice(-6).map((p) => p.name.replace(/\s*\([^)]*\)\s*$/, "")).join(", ")}${both.length > 6 ? " and more" : ""}` } : null,
        races: [
          { id: "km", bg: "brown", one: "sand", two: "mercury", ink: "chalk", a: f.km, b: friend.km, aText: `${n0(f.km)} km`, bText: `${n0(friend.km)} km`, ride, kicker: "Distance", big: ahead(Math.round(f.km), friend.km, "went further", "Level"), sub: `${n0(Math.abs(f.km - friend.km))} km between you` },
          { id: "time", bg: "sand", line: "green", one: "green", two: "nutmeg", ink: "night", a: f.minutes, b: friend.minutes, aText: duration(f.minutes * 60000), bText: duration(friend.minutes * 60000), ride, kicker: "Time on board", big: ahead(f.minutes, friend.minutes, "sat longer", "Level"), sub: `${duration(Math.abs(f.minutes - friend.minutes) * 60000)} between you` },
          { id: "places", bg: "nutmeg", one: "sand", two: "mercury", ink: "chalk", a: f.places.length, b: friend.places.length, aText: plural(f.places.length, "place"), bText: plural(friend.places.length, "place"), ride, kicker: "Places", big: ahead(f.places.length, friend.places.length, "saw more", "Level"), sub: `You took ${plural(f.list.length, "trip")}, ${them} ${friend.trips}` },
        ],
      }
    : { year: `${friend.year} in travel`, title: them, sub: `${plural(friend.trips, "trip")}, ${n0(friend.km)} km, ${plural(friend.places.length, "place")}. Add your ${friend.year} trips to put yours beside it`, a: b, b: null, both: null, races: [] };
  const list = duel(D);
  const reply = mine ? act("share", "Send yours back") : act("plus", "Add your trips");
  const p = play(list, { id: "duel", label: `${friend.year} in travel: ${D.title}`, acts: [reply], C, shareAs: share });
  reply.addEventListener("click", () => (mine ? sendLink(`My ${friend.year} in travel: ${plural(f.list.length, "trip")}, ${n0(f.km)} km. Here's mine beside yours:`, packYear(f, name)) : (p.d.close(), onAdd())));
}

const summary = (f) =>
  [
    ["Trips", n0(f.list.length)],
    f.km > 0 ? ["Distance", `${n0(f.km)} km`] : null,
    f.minutes > 0 ? ["On board", duration(f.minutes * 60000)] : null,
    ["Places", n0(f.places.length)],
    f.seen.length ? ["Within 15 min", `${f.onTime} of ${f.seen.length}`] : null,
    f.longest ? ["Longest", `${f.longest.j.from.code} → ${stopOf(f.longest.j).code}`] : null,
  ].filter(Boolean);
