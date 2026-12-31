import * as React from "react";
import { ApiError } from "~/api.js";
import { flightCadence } from "~/cadence.js";
import { recordFlight, recordRun } from "~/journeys.js";
import { forgetErrors, peek, stampOf, watch } from "~/live.js";
import { fetchRun, nextCheck } from "~/session.js";
import { trainCadence } from "~/train-view.js";
import type { Mode } from "@/lib/router";

/** What this phone already holds of it, from today, with its own time, until something newer comes. */
function started(mode: Mode, no: string, date: string) {
  const held: any = peek(mode, no, date);
  const at = held ? stampOf(held) || 0 : 0;
  return { data: held && !held.status?.planned && Date.now() - at < 24 * 3600000 ? held : null, err: null, busy: true, at };
}

/**
 * One run, kept fresh: loaded, checked again at the agreed pace, on return to the app and when the
 * connection comes back. The newest answer wins; a failed refresh keeps what's on screen.
 */
export function useSession(mode: Mode, no: string, date: string, stop?: string) {
  const [s, set] = React.useState<{ data: any; err: any; busy: boolean; at: number }>(() => started(mode, no, date));
  const seq = React.useRef(0);
  const timer = React.useRef<any>(0);
  const okOld = React.useRef(false);
  const stopRef = React.useRef(stop);
  stopRef.current = stop;
  const cur = React.useRef(s);
  cur.current = s;
  const every = (d: any) => nextCheck(mode, date, d, mode === "train" ? trainCadence(d, stopRef.current).ms : flightCadence(d).ms);

  // A check that comes due while the app is out of sight waits for you to come back (see back())
  const load = React.useCallback(
    async (fresh = false) => {
      const me = ++seq.current;
      clearTimeout(timer.current);
      set((x) => ({ ...x, busy: true }));
      try {
        if (!navigator.onLine) throw new ApiError("offline", "You're offline.");
        const data: any = await fetchRun(mode, no, date, { fresh, timetableOk: okOld.current });
        if (me !== seq.current) return false;
        set({ data, err: null, busy: false, at: Date.now() });
        mode === "train" ? recordRun(no, date, data) : recordFlight(data);
        const wait = every(data);
        if (wait) timer.current = setTimeout(() => document.hidden || load(), Math.min(wait, 2 ** 31 - 1));
        return true;
      } catch (err) {
        if (me !== seq.current) return false;
        const had = cur.current.data;
        set((x) => ({ ...x, err, busy: false }));
        const wait = had && every(had);
        if (wait) timer.current = setTimeout(() => document.hidden || load(), Math.min(wait, 2 ** 31 - 1));
        return false;
      }
    },
    [mode, no, date]
  );

  React.useEffect(() => {
    set(started(mode, no, date));
    load();
    // A copy another screen fetched, or something you told Track about this run
    const off = watch(mode, no, date, (d: any) => cur.current.data && !d?.status?.planned && !cur.current.data.status?.past && !cur.current.data.status?.planned && set((x) => ({ ...x, data: d }))) as () => void;
    const back = () => {
      const c = cur.current;
      if (document.visibilityState === "visible" && c.data && Date.now() - c.at > (every(c.data) || Infinity)) load();
    };
    const online = () => (cur.current.err || !cur.current.data) && load();
    document.addEventListener("visibilitychange", back);
    window.addEventListener("online", online);
    return () => {
      seq.current++;
      clearTimeout(timer.current);
      off();
      document.removeEventListener("visibilitychange", back);
      window.removeEventListener("online", online);
    };
  }, [load]);

  return {
    ...s,
    refresh: () => (forgetErrors(), load(true)),
    retry: () => (forgetErrors(), void load()),
    timetable: () => ((okOld.current = true), void load()),
    /** Take the shared copy again (after you told Track something). */
    reread: () => set((x) => ({ ...x, data: peek(mode, no, date) || x.data })),
  };
}
