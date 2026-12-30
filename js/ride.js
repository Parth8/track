// Family following: the times a phone on board passed each station (onboard.js), for whoever has
// the link. Never where the phone is, and only while you've turned it on.
//
// The phone on board makes a random key and keeps it. The link carries a code worked out from the
// key one way (SHA-256), so whoever has the link can read the times but not write them. The server
// keeps them 3 days (worker.js, /api/ride).

import { journeyById, loadJourneys, updateJourney, onJourneysChange } from "./journeys.js";

const STORE = "rides-followed";
const DAY = 86400000;
const EVERY = 10 * 60000; // send at most this often (arriving goes at once): the server's writes are few
const RETRY = 2 * 60000;
const ID = /^[A-Za-z0-9_-]{22}$/;
const base = () => (globalThis.document?.querySelector('meta[name="api-base"]')?.content || "").replace(/\/$/, "");
const b64u = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

export const isRideId = (id) => ID.test(String(id || ""));
/** The code in a link, from the phone's key: one way, so the link can't be used to write. */
export async function rideId(key) {
  return b64u(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key)))).slice(0, 22);
}

/* ---------------- on board: sending ---------------- */

const sent = new Map(); // trip id → { sig, at, timer }
let trouble = null; // why the last send failed, for the card
export const rideTrouble = () => trouble;

const reportOf = (j) => ({
  no: j.no,
  date: j.startDate,
  seen: (j.told?.seen || []).map((x) => (x.gps ? { code: x.code, ...(x.arr ? { arr: x.arr } : {}), ...(x.dep ? { dep: x.dep } : {}) } : { code: x.code, arr: x.at, dep: x.at })),
  ...(j.told?.arr ? { arr: { code: j.told.arr.code, at: j.told.arr.at } } : {}),
});
const post = (body) =>
  fetch(`${base()}/api/ride`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), credentials: "omit", referrerPolicy: "no-referrer", signal: globalThis.AbortSignal?.timeout?.(10000) });

/** Send what's new, now or when it's due. */
export async function publishRide(id) {
  const j = journeyById(id);
  if (!j?.ride) return;
  const report = reportOf(j);
  const sig = JSON.stringify(report);
  const s = sent.get(id) || { sig: null, at: 0, arr: false };
  sent.set(id, s);
  if (s.sig === sig || s.busy) return;
  clearTimeout(s.timer);
  const wait = report.arr && !s.arr ? 0 : s.at + EVERY - Date.now();
  if (wait > 0) return void (s.timer = setTimeout(() => publishRide(id), wait));
  s.busy = post({ key: j.ride.key, ...report });
  try {
    const res = await s.busy;
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).message || "");
    Object.assign(s, { sig, at: Date.now(), arr: !!report.arr });
    trouble = null;
  } catch {
    trouble = "Couldn't send the latest times. Track keeps trying while it's open.";
    s.timer = setTimeout(() => publishRide(id), RETRY);
  } finally {
    s.busy = null;
  }
  // Something was measured while that was on its way
  if (!trouble && JSON.stringify(reportOf(journeyById(id) || j)) !== sig) publishRide(id);
}

/** Turn it on for a trip. → the code for the link. */
export async function startRide(j) {
  if (j.ride) return j.ride.id;
  const key = b64u(crypto.getRandomValues(new Uint8Array(24)));
  const id = await rideId(key);
  updateJourney(j.id, { ride: { key, id } });
  publishRide(j.id);
  return id;
}

/** Turn it off: the times are deleted from the server. → false when it couldn't be reached. */
export async function stopRide(j) {
  const ride = journeyById(j.id)?.ride;
  if (!ride) return true;
  // One on its way would bring it back after it's deleted: let it land first
  await sent.get(j.id)?.busy?.catch(() => null);
  try {
    const res = await post({ key: ride.key, end: true });
    if (!res.ok) return false;
  } catch {
    return false;
  }
  clearTimeout(sent.get(j.id)?.timer);
  sent.delete(j.id);
  trouble = null;
  updateJourney(j.id, { ride: null });
  return true;
}

const publishAll = () => {
  for (const j of loadJourneys()) if (j.ride && Date.now() - Date.parse(j.arr || j.dep) < 2 * DAY) publishRide(j.id);
};
onJourneysChange(publishAll);
globalThis.addEventListener?.("online", publishAll);

/* ---------------- at home: following ---------------- */

const slot = (no, date) => `${no}|${date}`;
function load() {
  try {
    // Only entries it wrote itself: one damaged one must never stop the app starting
    return Object.fromEntries(Object.entries(JSON.parse(localStorage.getItem(STORE) || "{}") || {}).filter(([k, r]) => k.includes("|") && isRideId(r?.id)));
  } catch {
    return {};
  }
}
function save(all) {
  const fresh = Object.entries(all).filter(([k]) => Date.now() - Date.parse(k.split("|")[1]) < 6 * DAY);
  try {
    localStorage.setItem(STORE, JSON.stringify(Object.fromEntries(fresh)));
  } catch {
    /* the railway's own reports still show */
  }
}

/** A link with a code was opened: this run is followed from now on. */
export function followRide(no, date, id) {
  if (!isRideId(id) || !/^\d{5}$/.test(no)) return false;
  const all = load();
  if (all[slot(no, date)]?.id !== id) save({ ...all, [slot(no, date)]: { id, seen: [], arr: null } });
  return true;
}
/** What the phone on board said about this run, or null when it isn't followed. */
export const followedFor = (no, date) => load()[slot(no, date)] || null;

/** Ask for one followed run's times. → true when there's something new. */
export async function fetchRide(no, date) {
  const r = followedFor(no, date);
  if (!r) return false;
  const res = await fetch(`${base()}/api/ride?id=${r.id}`, { credentials: "omit", referrerPolicy: "no-referrer", signal: globalThis.AbortSignal?.timeout?.(10000) });
  if (!res.ok) return false; // nothing sent yet, or they've turned it off
  const got = await res.json();
  if (got.no !== no || got.date !== date || got.updated === r.updated) return false;
  save({ ...load(), [slot(no, date)]: { id: r.id, seen: got.seen || [], arr: got.arr || null, updated: got.updated } });
  return true;
}

/** Look at every followed run that isn't over. onNew(no, date) for each with something new. */
export async function checkRides(onNew) {
  for (const [k, r] of Object.entries(load())) {
    const [no, date] = k.split("|");
    if (r.arr || Date.now() < Date.parse(`${date}T00:00:00+05:30`)) continue;
    if (await fetchRide(no, date).catch(() => false)) onNew(no, date);
  }
}
