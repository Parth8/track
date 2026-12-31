/**
 * Moving Track to a new address, without losing anything.
 *
 * Each site keeps its own storage, so a phone's trips, people, photos and settings stay behind
 * at the old address unless they're carried. Once HOME is set, the old address packs all of
 * them into one short-lived parcel and hands it to the new one:
 *
 *   - in a browser tab: by opening the new address with the parcel after the "#" (the part of
 *     a link that's never sent to any server), where it's unpacked and then wiped from the bar
 *   - in an iPhone home-screen app, which iOS keeps apart from Safari: by copying the parcel,
 *     for pasting into the new app's search box (the same move as a shared trip)
 *
 * Only the OLD addresses move; anywhere else (Track itself, a copy on a laptop) stays put.
 */
export const HOME = "https://trackapp.dev/";
// Where Track used to live: these forward to HOME, carrying everything along
export const OLD = ["https://parth8.github.io"];

const PREFIX = "trackmove1.";

const toB64 = (bytes) => {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
const fromB64 = (text) => {
  const s = atob(text.replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
};
const pipe = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());

/** Everything this phone has saved for Track, as one text parcel. `passes`: its boarding passes, from passesForBackup(). */
export async function packAll(store = globalThis.localStorage, passes = []) {
  const data = {};
  for (let i = 0; i < store.length; i++) {
    const k = store.key(i);
    if (k) data[k] = store.getItem(k);
  }
  const json = new TextEncoder().encode(JSON.stringify({ v: 1, at: new Date().toISOString(), data, ...(passes.length ? { passes } : {}) }));
  // gzip where the browser has it (every current one does); plain if not, marked "p"
  if (typeof CompressionStream === "function") return `${PREFIX}g.${toB64(await pipe(json, new CompressionStream("gzip")))}`;
  return `${PREFIX}p.${toB64(json)}`;
}

export const isParcel = (text) => typeof text === "string" && text.trim().startsWith(PREFIX);

/** A parcel back to { at, data }, or null if it isn't one. */
export async function unpack(text) {
  if (!isParcel(text)) return null;
  try {
    const [kind, body] = text.trim().slice(PREFIX.length).split(".");
    let bytes = fromB64(body);
    if (kind === "g") bytes = await pipe(bytes, new DecompressionStream("gzip"));
    const out = JSON.parse(new TextDecoder().decode(bytes));
    return out?.v === 1 && out.data && typeof out.data === "object" ? out : null;
  } catch {
    return null;
  }
}

// What Track itself saves. Anything else in a parcel is ignored, whoever made it.
const OURS = new Set("journeys people plans passes rides-followed run-records train-runs live-copies myName myPhoto theme look clock tzHintSeen tzCities onboard pinned links-made autopin-off flightMine planeMaker station-geo ask-log plans-offers-off plans-location-ok stamped".split(" "));
// Kept by run or by flight: both sites' entries are kept, this site's first
const BY_KEY = new Set(["run-records", "train-runs", "flightMine"]);
const place = (x) => !!x && typeof x.code === "string" && typeof x.name === "string";
const tripKey = (j) => [j.no, j.startDate, j.from?.code, j.to?.code, String(j.for || "").trim().toLowerCase()].join("|"); // (as in journeys.js; this file stands alone for the old address)
const aTrip = (j) => !!j && typeof j.id === "string" && typeof j.no === "string" && place(j.from) && place(j.to) && !Number.isNaN(Date.parse(j.dep)) && /^\d{4}-\d{2}-\d{2}$/.test(j.startDate || "");
const read = (v, fallback) => {
  try {
    return JSON.parse(v) ?? fallback;
  } catch {
    return fallback;
  }
};
const listOf = (v) => (Array.isArray(v) ? v : []);
/** How many trips a parcel would bring, to ask before it's opened. */
export const parcelTrips = (parcel) => listOf(read(parcel?.data?.journeys, [])).filter(aTrip).length;

/**
 * Put a parcel's contents into this site's storage. Nothing here is lost: trips and
 * journeys are merged by id, people by name; any other setting this site already has stays as it is.
 * Returns how many trips came across.
 */
export function applyParcel(parcel, store = globalThis.localStorage) {
  const data = parcel?.data || {};
  let trips = 0;
  // All of it or none: if the phone runs out of room halfway, what was here is put back
  const before = new Map();
  const put = (k, v) => {
    if (!before.has(k)) before.set(k, store.getItem(k));
    try {
      store.setItem(k, v);
    } catch (e) {
      for (const [key, old] of before) old == null ? store.removeItem(key) : store.setItem(key, old);
      throw e;
    }
  };
  for (const [k, v] of Object.entries(data)) {
    if (typeof v !== "string" || !OURS.has(k)) continue;
    if (k === "journeys") {
      const here = listOf(read(store.getItem(k), []));
      const came = listOf(read(v, []));
      const ids = new Set(here.map((j) => j?.id));
      // One added on each side is still one trip: what was noted there fills this one's gaps
      const mine = new Map(here.filter(aTrip).map((j) => [tripKey(j), j]));
      const known = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v != null && v !== ""));
      const add = came.filter((j) => {
        if (!aTrip(j) || ids.has(j.id)) return false;
        const same = mine.get(tripKey(j));
        if (same) Object.assign(same, { ...j, ...known(same) });
        return !same;
      });
      trips = add.length;
      put(k, JSON.stringify([...here, ...add]));
    } else if (k === "plans" || k === "links-made") {
      const here = listOf(read(store.getItem(k), []));
      const ids = new Set(here.map((x) => x?.id));
      put(k, JSON.stringify([...here, ...listOf(read(v, [])).filter((x) => typeof x?.id === "string" && !ids.has(x.id))]));
    } else if (k === "people") {
      put(k, JSON.stringify({ ...read(v, {}), ...read(store.getItem(k), {}) }));
    } else if (BY_KEY.has(k)) {
      const [came, here] = [read(v, {}), read(store.getItem(k), {})];
      put(k, JSON.stringify({ ...came, ...here }));
    } else if (store.getItem(k) == null) put(k, v);
  }
  return trips;
}

/** Is this the old address, now that Track has a new one? */
export const movedAway = (loc = globalThis.location) => !!HOME && OLD.includes(loc?.origin);
