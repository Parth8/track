/**
 * Short, readable links for sharing, on Track's own address:
 *
 *   https://trackapp.dev/t/20703-11Dec-YPR    train 20703, the run of 11 Dec, your stop YPR
 *   https://trackapp.dev/f/AI2803-14Dec       flight AI 2803 on 14 Dec
 *
 * No year in the link: the day is read as the nearest 11 Dec to today, which is always the
 * trip someone means when they share it. The site's 404 page reads these and opens the trip.
 */

import { HOME } from "./move.js";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** The app's home, wherever it's served: "https://trackapp.dev/" */
export function appBase(href = globalThis.location?.href || "https://trackapp.dev/") {
  const u = new URL(href);
  const path = u.pathname.replace(/\/(t|f)\/[^/]*\/?$/, "/").replace(/[^/]*$/, "");
  return `${u.origin}${path}`;
}

/** Where shared links point: always Track's own address, except a copy running on this computer. */
export const shareBase = () => (HOME && !/^(localhost|127\.0\.0\.1)$/.test(globalThis.location?.hostname || "") ? HOME : appBase());

/** { mode, no, date: "2026-12-11", stop } -> "https://.../track/t/20703-11Dec-YPR" */
export function tripLink({ mode, no, date, stop = null }, base = shareBase()) {
  const [, m, d] = date.split("-").map(Number);
  const day = `${d}${MONTHS[m - 1]}`;
  const code = String(no).toUpperCase().replace(/\s+/g, "");
  return `${base}${mode === "flight" ? "f" : "t"}/${code}-${day}${stop && mode !== "flight" ? `-${String(stop).toUpperCase()}` : ""}`;
}

/** A link's path back to the trip, or null. today: "2026-12-08", for the year. */
export function readTripPath(pathname, today) {
  const m = /\/(t|f)\/([A-Za-z0-9]{2,8})-(\d{1,2})([A-Za-z]{3})(?:-([A-Za-z]{1,5}))?\/?$/.exec(pathname || "");
  if (!m) return null;
  const month = MONTHS.findIndex((x) => x.toLowerCase() === m[4].toLowerCase());
  const day = Number(m[3]);
  if (month < 0 || day < 1 || day > 31) return null;
  // The nearest such day to today: last year's, this year's or next year's
  const y = Number(today.slice(0, 4));
  const t = Date.parse(`${today}T00:00:00Z`);
  const pad = (n) => String(n).padStart(2, "0");
  const date = [y - 1, y, y + 1]
    .map((yy) => `${yy}-${pad(month + 1)}-${pad(day)}`)
    .filter((iso) => !Number.isNaN(Date.parse(`${iso}T00:00:00Z`)) && new Date(`${iso}T00:00:00Z`).getUTCDate() === day)
    .sort((a, b) => Math.abs(Date.parse(`${a}T00:00:00Z`) - t) - Math.abs(Date.parse(`${b}T00:00:00Z`) - t))[0];
  if (!date) return null;
  const mode = m[1] === "f" ? "flight" : "train";
  const no = m[2].toUpperCase();
  if (mode === "train" ? !/^\d{5}$/.test(no) : !/^[A-Z0-9]{2}\d{1,4}[A-Z]?$/.test(no)) return null;
  return { mode, no, date, stop: mode === "train" && m[5] ? m[5].toUpperCase() : null };
}

/** The app's own address for a trip: what the short link opens. */
export function appUrl({ mode, no, date, stop }, base = appBase()) {
  const q = new URLSearchParams({ m: mode, no, d: date, ...(stop ? { s: stop } : {}) });
  return `${base}?${q}`;
}
