import { useSyncExternalStore } from "react";
import { addDays } from "~/util.js";
import { flightCadence } from "~/cadence.js";
import { flightIsland, flightView } from "~/flight-view.js";
import { flightTrips, isFlight, isTravelDay, journeyById, journeysForRun, sortedJourneys, stopOf, tripStage } from "~/journeys.js";
import { sharedRun } from "~/know.js";
import { get, liveKey, watchAll } from "~/live.js";
import { trainCadence, trainView } from "~/train-view.js";
import { toast } from "@/components/app/toast";
import { currentRoute, onRoute, today, type Mode } from "./router";
import { keep } from "./store";

/**
 * The trip kept at the top of every screen, also after the app is closed and opened again. You pin
 * it, or on a travel day your trip pins itself; once you unpin that one, it stays down.
 */
export type Pin = { mode: Mode; no: string; date: string; stop?: string | null; island: any; auto?: string };
const KEY = "pinned";
const OFF = "autopin-off"; // trips you took down

/** Over? Each trip says when it lets go (island.until); a copy from before that existed goes once its day is past. */
export function pinOver(p: Pin | null, now = Date.now()) {
  if (!p) return false;
  if (p.island?.until) return now > Date.parse(p.island.until);
  return p.date < addDays(today(), -1) || (p.date < today() && now - Date.parse(p.island?.updatedAt || 0) > 12 * 3600000);
}
function read(): Pin | null {
  try {
    const p = JSON.parse(keep.get(KEY) || "null");
    if (p && (p.mode === "train" || p.mode === "flight") && p.no && p.island && !pinOver(p)) return p;
  } catch {
    /* a bad copy: nothing pinned */
  }
  keep.set(KEY, null);
  return null;
}

let pin = read();
const subs = new Set<() => void>();
export const usePin = () => useSyncExternalStore((fn) => (subs.add(fn), () => void subs.delete(fn)), () => pin);
let ends: any = 0;
function save(p: Pin | null) {
  pin = p;
  p ? keep.set(KEY, JSON.stringify(p)) : keep.set(KEY, null);
  clearTimeout(ends); // it leaves on time even if nothing else happens on the screen
  const left = p?.island?.until ? Date.parse(p.island.until) - Date.now() : null;
  if (left != null && left < 6 * 3600000) ends = setTimeout(() => pin && pinOver(pin) && letGo(), Math.max(0, left) + 1000);
  subs.forEach((fn) => fn());
}
const off = (): string[] => {
  try {
    return JSON.parse(keep.get(OFF) || "[]");
  } catch {
    return [];
  }
};
const stayDown = (id?: string) => id && keep.set(OFF, JSON.stringify([...off().filter((x) => x !== id), id].slice(-30)));
function letGo() {
  stayDown(pin?.auto);
  save(null);
}

type Run = { mode: Mode; no: string; date: string };
export const samePin = (p: Pin | null, s: Run) => !!p && p.mode === s.mode && p.no === s.no && p.date === s.date;
const onItsPage = () => {
  const r = currentRoute();
  return r.screen === "status" && samePin(pin, { mode: r.mode!, no: r.no, date: r.date || today() });
};

/** What the capsule says about a run: the same view its own page draws. */
export const islandOf = (s: Run & { stop?: string | null }, data: any, journey: any): any => (s.mode === "train" ? (trainView(data, { stop: s.stop, journey }) as any).island : flightIsland(flightView(data, { journey } as any)));
/** Whose trip it is: the one that pinned itself, else yours on that run getting off at that stop. */
function tripOf(p: Pin): any {
  if (p.auto && journeyById(p.auto)) return journeyById(p.auto);
  if (p.mode === "flight") return flightTrips(p.no, p.date)[0] || null;
  const runs: any[] = journeysForRun(p.no, p.date);
  return runs.find((j) => (stopOf(j) as any).code === p.stop) || runs[0] || null;
}

export function togglePin(s: Run & { stop?: string | null }, island: any) {
  if (samePin(pin, s)) return unpin();
  save({ mode: s.mode, no: s.no, date: s.date, stop: s.stop || null, island });
  toast("Pinned. It stays on top, even after you close the app.");
}
export function unpin() {
  stayDown(pin?.auto);
  save(null);
  toast("Unpinned");
}
/** The page of the pinned trip keeps the capsule in step with itself: saved only when it says something new (saving draws the page again). */
export function pinFrom(s: Run & { stop?: string | null }, island: any) {
  if (!samePin(pin, s)) return;
  const next = { ...pin!, stop: s.stop || null, island };
  if (JSON.stringify(next) !== JSON.stringify(pin)) save(next);
}

/* ---- fresh while you're elsewhere: at the trip's own pace, never more than every 45 seconds ---- */
let timer: any = 0;
let lookedAt = 0;
function look(data: any) {
  const island = pin && islandOf(pin, data, tripOf(pin));
  if (pin && island) save({ ...pin, island });
}
async function refresh(force = false) {
  clearTimeout(timer);
  if (!pin || document.hidden || onItsPage()) return;
  const wait = 45000 - (Date.now() - lookedAt);
  if (!force && wait > 0) return void (timer = setTimeout(() => refresh(true), wait));
  lookedAt = Date.now();
  const p = pin;
  const data: any = await get(p.mode, p.no, p.date, { maxAgeMs: 15000 } as any).catch(() => null); // no answer: the saved copy says how old it is
  if (!data || !samePin(pin, p)) return;
  look(data);
  const every = p.mode === "train" ? (data.status?.phase === "arrived" ? 0 : (trainCadence(data, p.stop) as any).ms) : (flightCadence(data) as any).ms;
  if (every && !pinOver(pin)) timer = setTimeout(() => refresh(true), Math.min(every, 2 ** 31 - 1));
}

let trying = 0;
/** Travel day: your trip is at the top when you open the app on the platform. Never over a pin you chose. */
export async function pinToday() {
  if (pin || document.hidden || Date.now() - trying < 120000) return;
  const down = off();
  const j: any = sortedJourneys("upcoming").find((x: any) => isTravelDay(x) && !down.includes(x.id) && tripStage(x) !== "unreported");
  if (!j) return;
  trying = Date.now();
  const mode: Mode = isFlight(j) ? "flight" : "train";
  const data = await sharedRun(mode, j.no, j.startDate);
  if (!data || pin) return; // no live data yet: tried again next time the app comes up
  const stop = mode === "train" ? (stopOf(j) as any).code : null;
  const island = islandOf({ mode, no: j.no, date: j.startDate, stop }, data, j);
  if (!island) return;
  if (island.until && Date.now() > Date.parse(island.until)) return void stayDown(j.id);
  lookedAt = Date.now();
  save({ mode, no: j.no, date: j.startDate, stop, island, auto: j.id });
  refresh();
}

export function keepPin() {
  if (pin) save(pin);
  watchAll((data: any, { key }: any) => pin && !onItsPage() && liveKey(pin.mode, pin.no, pin.date) === key && ((lookedAt = Date.now()), look(data)));
  onRoute(() => refresh());
  document.addEventListener("visibilitychange", () => document.hidden || (pin && pinOver(pin) ? letGo() : refresh(), pinToday()));
  refresh();
}
