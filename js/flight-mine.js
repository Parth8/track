// Your booking code and seat for a flight, kept on this phone only: on the saved trip when there
// is one, else on their own for this flight.

import { flightTrips, updateJourney } from "./journeys.js";

const KEY = "flightMine";
/** Your own trips on it: a seat or booking code typed here is never someone else's. */
const yours = (f) => flightTrips(f.number, f.date).filter((j) => !j.for);
const id = (f) => `${f.number.replace(/\s+/g, "")}/${f.date}`;
const all = () => {
  try {
    return JSON.parse(localStorage.getItem(KEY) || "{}") || {};
  } catch {
    return {};
  }
};

export function flightMine(f) {
  const trip = yours(f)[0];
  return trip ? { code: trip.bookingCode || null, seat: trip.seat || null } : all()[id(f)] || {};
}

export function saveMine(f, patch) {
  for (const trip of yours(f)) updateJourney(trip.id, { ...("code" in patch ? { bookingCode: patch.code } : {}), ...("seat" in patch ? { seat: patch.seat } : {}) });
  const kept = all();
  const k = id(f);
  kept[k] = { ...kept[k], ...patch };
  if (!kept[k].code && !kept[k].seat) delete kept[k];
  // Keep it small: drop entries for flights more than a month old
  const cutoff = new Date(Date.now() - 31 * 86400000).toISOString().slice(0, 10);
  for (const x of Object.keys(kept)) if (x.split("/")[1] < cutoff) delete kept[x];
  try {
    localStorage.setItem(KEY, JSON.stringify(kept));
  } catch {
    /* storage full or blocked: it just isn't kept */
  }
}

export const clean = { code: (v) => v.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8), seat: (v) => v.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4) };
export const valid = { code: (v) => /^[A-Z0-9]{5,8}$/.test(v), seat: (v) => /^\d{1,2}[A-K]$/.test(v) };
