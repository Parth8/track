import { addDays } from "~/util.js";
import { catchUpFlights } from "~/catch-up.js";
import { bookingDue, isFlight, isPast, needsRecord, recordFlight, recordRun, sortedJourneys, updateJourney } from "~/journeys.js";
import { checkBooking } from "~/trips.js";
import { sharedRun } from "~/know.js";
import { peek, put, watchAll } from "~/live.js";
import { movedAway } from "~/move.js";
import { resumeOnboard } from "~/onboard.js";
import { rideIn } from "~/links.js";
import { checkRides, followRide } from "~/ride.js";
import { withTravellerReports } from "~/run-end.js";
import { outsideMap } from "~/outside.js";
import { loadStationGeo } from "~/plans.js";
import { VERSION } from "~/version.js";
import { toast } from "@/components/app/toast";
import { keepPin, pinToday } from "./pin";
import { onRoute, today } from "./router";

/** What Track does by itself while it's open: trips recorded, filled in and checked, quietly and a few at a time. */

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const once = (run: () => Promise<unknown>) => {
  let on: Promise<unknown> | null = null;
  return () => (on ||= run().catch(() => {}).finally(() => (on = null)));
};

/** When you really left and arrived: the railway's records go back 4 days, so a trip that ended is read soon after. */
const recordFinished = once(async () => {
  const seen = new Set<string>();
  for (const j of (needsRecord() as any[]).slice(0, 4)) {
    const k = `${j.no}/${j.startDate}`;
    if (seen.has(k)) continue;
    seen.add(k);
    const data = await sharedRun("train", j.no, j.startDate);
    if (data) recordRun(j.no, j.startDate, data);
  }
});

/**
 * A flight saved ahead of time starts from the schedule. From two days before, its real times, zones
 * and plane replace that: three at a time, at most every six hours each.
 */
const fillUpcoming = once(async () => {
  const due = (sortedJourneys("upcoming") as any[])
    .filter((j) => isFlight(j) && j.startDate <= addDays(today(), 2) && !isPast(j) && (!j.filledAt || Date.now() - Date.parse(j.filledAt) > 6 * 3600e3))
    .slice(0, 3);
  for (const j of due) {
    const f: any = await sharedRun("flight", j.no, j.startDate);
    if (!f) continue; // no answer, or not listed yet: asked again next time
    const filledAt = new Date().toISOString();
    // The same number can fly two legs a day: only your airports' times are yours
    const yours = (a: any, b: any) => !a?.code || !b?.code || a.code === b.code;
    if (f.departure?.sched && yours(f.departure, j.from) && yours(f.arrival, j.to)) {
      recordFlight(f);
      updateJourney(j.id, {
        dep: f.departure.sched,
        arr: f.arrival.sched || j.arr,
        depTz: f.departure.tz || j.depTz || null,
        arrTz: f.arrival.tz || j.arrTz || null,
        schedMin: f.arrival.sched ? Math.round((Date.parse(f.arrival.sched) - Date.parse(f.departure.sched)) / 60000) : j.schedMin,
        aircraft: j.aircraft || f.aircraft?.model || null, // the plane you saved stays, so a swap still shows as a change
        planned: false,
        noTimes: false, // (an imported flight had only its day)
        filledAt,
      });
    } else updateJourney(j.id, { filledAt });
    await wait(1500); // gentle on the free sources
  }
});

/** Bookings due a look (a waitlist moving, a chart coming out). Says something only when it changed. */
export const checkBookings = once(async () => {
  if (!navigator.onLine) return;
  const due = (sortedJourneys("upcoming") as any[]).filter((j) => bookingDue(j) && Date.parse(j.dep) - Date.now() < 30 * 86400000).slice(0, 3);
  for (const j of due) {
    const news = await checkBooking(j).catch(() => null);
    if (news) toast(news);
  }
});

/** Runs followed from a phone on board. */
const lookForRides = () => {
  if (document.hidden) return;
  checkRides((no: string, date: string) => {
    const run = peek("train", no, date);
    if (run) put("train", no, date, withTravellerReports(run, no, date));
  });
};

/** A link from someone on board: follow their phone's times, and take the code out of the address. */
function takeRide() {
  const at = new URL(location.href);
  const code = rideIn(at.hash) || at.searchParams.get("f"); // (older links have it in the address itself)
  if (!code) return;
  if (followRide(at.searchParams.get("no") || "", at.searchParams.get("d") || "", code)) lookForRides();
  at.searchParams.delete("f");
  if (rideIn(at.hash)) at.hash = "";
  history.replaceState(history.state, "", at);
}

/* ---- a newer Track ---- */
export async function updateApp() {
  try {
    const there = navigator.onLine !== false && (await fetch(`${location.pathname}?__net=${Date.now()}`, { cache: "no-store" }).then((r) => r.ok, () => false));
    if (!there) return void toast("No connection on this phone. Update when you're back online.");
  } catch {
    /* reload anyway */
  }
  location.reload();
}
let looked = 0;
export let newer: string | null = null; // the version waiting, for You
/** Nothing open or half typed: starting again on the new version loses nothing. */
export const idle = () => !document.querySelector('[role="dialog"], [data-full]') && [...document.querySelectorAll("input, textarea")].every((el) => !(el as HTMLInputElement).value);
export async function checkForUpdate(back = false) {
  looked = Date.now();
  const text = await fetch(`/js/version.js?__net=${Date.now()}`, { cache: "no-store" }).then((r) => (r.ok ? r.text() : ""), () => "");
  const latest = /VERSION\s*=\s*"([^"]+)"/.exec(text)?.[1];
  if (!latest || latest === VERSION) return;
  newer = latest;
  // Back in a Track that was left open: move to the new one by itself, once
  if (back && idle() && sessionStorage.getItem("moved-to") !== latest) {
    sessionStorage.setItem("moved-to", latest);
    return location.reload();
  }
  toast("A newer Track is ready.", { label: "Update", run: updateApp });
}

/** Works with no signal: the service worker keeps every file of the app (offline.json, listed by the build). */
function keepForOffline() {
  if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) {
    navigator.serviceWorker
      .register("/sw.js", { scope: "/", updateViaCache: "none" })
      // An installed app may still run an older version's worker: ask now, so the files only that one
      // needed go today, and nobody has to install Track again
      .then((reg) => reg.update().catch(() => {}))
      .then(() => navigator.serviceWorker.ready)
      .then((reg) => reg.active?.postMessage("keep"))
      .catch(() => {});
  }
}

export function start() {
  watchAll((data: any, { kind, key }: any) => {
    const [, no, date] = key.split("|");
    kind === "flight" ? recordFlight(data) : recordRun(no, date, data);
  });
  takeRide();
  onRoute(takeRide);
  resumeOnboard();
  // Your trips are the only copy: the browser is asked not to clear them when the phone runs low on room
  if (sortedJourneys("all").length) navigator.storage?.persist?.().catch(() => {});
  keepPin();
  setInterval(lookForRides, 5 * 60000);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) return;
    lookForRides();
    if (Date.now() - looked > 10 * 60000) checkForUpdate(true); // a home-screen app can sit open for days
  });
  // Once the first screen has settled; "when idle" alone may never come while Today's colours are moving
  setTimeout(() => {
    lookForRides();
    recordFinished();
    fillUpcoming().then(() => catchUpFlights());
    checkForUpdate();
    if (!movedAway()) keepForOffline();
    pinToday();
    checkBookings();
    if (sortedJourneys("upcoming").length) void outsideMap().catch(() => {}); // rivers and cities on the way, with no signal
    void loadStationGeo(); // train trips can go on a map, with no signal too
  }, 1200);
}
