import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { onJourneysChange, sortedJourneys, isFlight } from "~/journeys.js";
import { onPlansChange, loadPlans } from "~/plans.js";
import { onPassesChange } from "~/passes.js";
import { watch, watchAll } from "~/live.js";
import { deviceZone } from "~/zones.js";

/** A counter that goes up when something changes, so any screen can redraw from the saved data. */
function signal(connect?: (bump: () => void) => void) {
  let n = 0;
  const subs = new Set<() => void>();
  const bump = () => {
    n++;
    subs.forEach((fn) => fn());
  };
  connect?.(bump);
  return { bump, use: () => useSyncExternalStore((fn) => (subs.add(fn), () => void subs.delete(fn)), () => n) };
}

export const trips = signal((b) => onJourneysChange(b));
export const plans = signal((b) => onPlansChange(b));
export const passes = signal((b) => onPassesChange(b));
export const lives = signal((b) => watchAll(b)); // a newer copy of any run
export const looks = signal(); // clock, theme, your name and photo, the people you follow

/** Saved trips: "all" | "upcoming" | "past". */
export function useTrips(which: "all" | "upcoming" | "past" = "all") {
  const n = trips.use();
  return useMemo(() => sortedJourneys(which) as any[], [n, which]);
}
export function usePlans() {
  const n = plans.use();
  return useMemo(() => loadPlans() as any[], [n]);
}
export const useRun = (kind: string, no: string, date: string) => {
  const [, set] = useState(0);
  useEffect(() => watch(kind, no, date, () => set((n) => n + 1)) as () => void, [kind, no, date]);
};

/** Now, again every `ms` while the screen is showing. */
export function useNow(ms = 30000) {
  const [now, set] = useState(Date.now);
  useEffect(() => {
    const t = setInterval(() => document.hidden || set(Date.now()), ms);
    const wake = () => document.hidden || set(Date.now());
    document.addEventListener("visibilitychange", wake);
    return () => (clearInterval(t), document.removeEventListener("visibilitychange", wake));
  }, [ms]);
  return now;
}

export function useMedia(q: string) {
  return useSyncExternalStore(
    (fn) => {
      const m = matchMedia(q);
      m.addEventListener("change", fn);
      return () => m.removeEventListener("change", fn);
    },
    () => matchMedia(q).matches
  );
}
export const useWide = () => useMedia("(min-width: 768px)");

/** Indian Railways first when it's yours: a phone on India's time, or a saved train. Everyone else starts from flights. */
export const railFirst = () => /^Asia\/(Kolkata|Calcutta)$/.test(deviceZone()) || sortedJourneys("all").some((j: any) => !isFlight(j));

/** localStorage that never throws: private mode or a full phone just means it lasts for this visit. */
export const keep = {
  get(k: string) {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set(k: string, v: string | null) {
    try {
      v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v);
      return true;
    } catch {
      return false;
    }
  },
};
