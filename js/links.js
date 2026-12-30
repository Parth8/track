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
  const path = u.pathname.replace(/\/(t|f|j)\/[^/]*\/?$/, "/").replace(/[^/]*$/, "");
  return `${u.origin}${path}`;
}

/** Where shared links point: always Track's own address, except a copy running on this computer. */
export const shareBase = () => (HOME && !/^(localhost|127\.0\.0\.1)$/.test(globalThis.location?.hostname || "") ? HOME : appBase());

/**
 * { mode, no, date: "2026-12-11", stop, board } -> "https://.../track/t/20703-11Dec-YPR", or with
 * where they board along the way, "…/t/20703-11Dec-SBC-YPR" (board, then stop)
 */
export function tripLink({ mode, no, date, stop = null, board = null, ride = null }, base = shareBase()) {
  const [, m, d] = date.split("-").map(Number);
  const day = `${d}${MONTHS[m - 1]}`;
  const code = String(no).toUpperCase().replace(/\s+/g, "");
  const train = mode !== "flight";
  const via = train && stop && board && board !== stop ? `-${String(board).toUpperCase()}` : "";
  return `${base}${train ? "t" : "f"}/${code}-${day}${stop && train ? `${via}-${String(stop).toUpperCase()}` : ""}${ride ? `#f=${ride}` : ""}`;
}
/** The code for following a phone on board (ride.js), after the # so no server on the way sees it. */
export const rideIn = (hash) => /^#f=([A-Za-z0-9_-]{22})$/.exec(hash || "")?.[1] || null;

/** A link's path back to the trip, or null. today: "2026-12-08", for the year. */
export function readTripPath(pathname, today) {
  const m = /\/(t|f)\/([A-Za-z0-9]{2,8})-(\d{1,2})([A-Za-z]{3})(?:-([A-Za-z]{1,5}))?(?:-([A-Za-z]{1,5}))?\/?$/.exec(pathname || "");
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
  // One code is the stop; two are where they board, then the stop
  const [board, stop] = m[6] ? [m[5], m[6]] : [null, m[5]];
  return { mode, no, date, stop: mode === "train" && stop ? stop.toUpperCase() : null, ...(mode === "train" && board ? { board: board.toUpperCase() } : {}) };
}

/** The app's own address for a trip: what the short link opens. */
export function appUrl({ mode, no, date, stop, board, ride }, base = appBase()) {
  const q = new URLSearchParams({ m: mode, no, d: date, ...(stop ? { s: stop } : {}), ...(board ? { b: board } : {}), ...(ride ? { f: ride } : {}) });
  return `${base}?${q}`;
}

/* ---------- Journeys: short links, and the no-server fallback ---------- */

const API_BASE = () => (globalThis.document?.querySelector('meta[name="api-base"]')?.content || "").replace(/\/$/, "");

const toB64u = (bytes) => {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
const fromB64u = (text) => {
  const b64 = text.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
};
async function pipe(bytes, stream) {
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
}

/** obj -> "trackj1.g.<base64url gzip JSON>" ("trackj1.p.<base64url JSON>" where gzip isn't available) */
export async function packShare(obj) {
  const raw = new TextEncoder().encode(JSON.stringify(obj));
  if (typeof CompressionStream === "function") {
    try {
      return `trackj1.g.${toB64u(await pipe(raw, new CompressionStream("gzip")))}`;
    } catch {
      /* fall through to plain */
    }
  }
  return `trackj1.p.${toB64u(raw)}`;
}

/** The reverse of packShare: the object, or null for anything that isn't one of ours. */
export async function unpackShare(text) {
  try {
    const m = /^trackj1\.([gp])\.([A-Za-z0-9_-]+)$/.exec(String(text || "").trim().replace(/^#/, ""));
    if (!m) return null;
    let bytes = fromB64u(m[2]);
    if (m[1] === "g") bytes = await pipe(bytes, new DecompressionStream("gzip"));
    const obj = JSON.parse(new TextDecoder().decode(bytes));
    return obj && typeof obj === "object" ? obj : null;
  } catch {
    return null;
  }
}

/**
 * A link for a journey or trip. kind: "journey" | "trip". Tries the Worker for a short link
 * (https://trackapp.dev/j/Ab3xY9Z); on any failure, or offline, the whole thing travels in the
 * link itself. Never throws.
 */
export async function shortLink(kind, data) {
  try {
    const base = API_BASE();
    if (base && !base.includes("YOUR-") && globalThis.navigator?.onLine !== false) {
      const res = await fetch(`${base}/api/short`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind, data }),
        signal: globalThis.AbortSignal?.timeout?.(8000),
      });
      if (res.ok) {
        const j = await res.json();
        if (j && typeof j.id === "string" && /^[0-9A-Za-z]{7}$/.test(j.id)) {
          keepLink({ id: j.id, key: j.key, kind, name: String(data?.name || data?.no || "").slice(0, 60), at: Date.now() });
          return { url: `${shareBase()}j/${j.id}`, short: true };
        }
      }
    }
  } catch {
    /* fall back below */
  }
  try {
    return { url: `${shareBase()}j#${await packShare({ kind, data })}`, short: false };
  } catch {
    return { url: `${shareBase()}j`, short: false };
  }
}

/* ---------------- links you've made, so you can take them back ---------------- */

const MADE = "links-made";
const YEARISH = 400 * 86400000; // the service forgets a link by itself after this

/** The short links this phone made and can still delete: [{ id, key, kind, name, at }], newest first. */
export function linksMade() {
  try {
    const v = JSON.parse(localStorage.getItem(MADE) || "[]");
    return (Array.isArray(v) ? v : []).filter((x) => x && /^[0-9A-Za-z]{7}$/.test(x.id) && typeof x.key === "string" && Date.now() - x.at < YEARISH);
  } catch {
    return [];
  }
}
function saveLinks(list) {
  try {
    localStorage.setItem(MADE, JSON.stringify(list.slice(0, 300)));
  } catch {
    /* the link still works; it just can't be deleted from here */
  }
}
const keepLink = (x) => x.key && saveLinks([x, ...linksMade()]);

/** Delete every short link this phone made. → how many couldn't be reached and are still up. */
export async function deleteLinks() {
  const left = [];
  for (const x of linksMade()) {
    const res = await fetch(`${API_BASE()}/api/short`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: x.id, key: x.key, end: true }), signal: globalThis.AbortSignal?.timeout?.(8000) }).catch(() => null);
    if (!res?.ok) left.push(x);
  }
  saveLinks(left);
  return left.length;
}

/** The journey or trip behind a short id; null when there is none (expired, unknown), { trouble } when it couldn't be asked. */
export async function fetchShort(id) {
  try {
    const base = API_BASE();
    if (!base || !/^[0-9A-Za-z]{7}$/.test(String(id))) return null;
    const res = await fetch(`${base}/api/short?id=${encodeURIComponent(id)}`, { signal: globalThis.AbortSignal?.timeout?.(15000) });
    if (!res.ok) return [400, 404, 410].includes(res.status) ? null : { trouble: true };
    const j = await res.json();
    return j && j.kind && j.data ? { kind: j.kind, data: j.data } : { trouble: true };
  } catch {
    return { trouble: true };
  }
}
