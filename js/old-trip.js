// A boarding pass kept from an old flight becomes a past trip.

import { addDays, todayIn, IST } from "./util.js";
import { loadJourneys, flownOn, historyRow, flightJourney, passJourney, isFlight } from "./journeys.js";
import { get as getLive } from "./live.js";
import { airlineName, loadAirlines } from "./airline.js";
import { loadAirports, airportByCode } from "./airports.js";
import { airportGeo } from "./places.js";
import { km as kmBetween } from "./plans.js";

/** Flown more than two days ago: past what a live look-up covers. */
export const isOld = (date) => !!date && date < addDays(todayIn(IST), -2);

/** The trip a pass belongs to. who (null: you): their trip on that flight, never someone else's. */
export const tripFor = (flight, date, who) => loadJourneys().find((j) => isFlight(j) && j.no === flight && j.startDate === date && (who === undefined || (j.for || null) === (who || null))) || null;

/**
 * The trip for an old pass. In the last two weeks: how it really went, from the flight's own
 * record (the free page, never a paid look-up). Older, or not on record: the airports, the day
 * and the distance, with no times rather than made-up ones.
 */
export async function oldTrip(l, extra) {
  if (l.date >= addDays(todayIn(IST), -14)) {
    const until = Date.now() + 8000; // a slow source doesn't hold the trip up: its times are filled in later (catch-up.js)
    for (const d of [todayIn(IST), addDays(todayIn(IST), -1)]) {
      const f = await Promise.race([getLive("flight", l.flight, d, { free: true }).catch(() => null), new Promise((ok) => setTimeout(ok, until - Date.now(), null))]);
      const rec = historyRow(f, { startDate: l.date, from: { code: l.from }, to: { code: l.to } });
      if (rec?.out?.sched && rec.in?.sched && f.departure?.code === l.from && f.arrival?.code === l.to) return flownOn({ ...flightJourney(f, extra), startDate: l.date }, rec);
      if (f) break;
    }
  }
  const [geo] = await Promise.all([airportGeo().catch(() => ({})), loadAirports().catch(() => null), loadAirlines()]);
  const [a, b] = [geo[l.from], geo[l.to]];
  const km = a && b ? Math.round(kmBetween({ lat: a[0], lon: a[1] }, { lat: b[0], lon: b[1] })) : null;
  return passJourney(l, { name: airlineName(l.carrier, l.date), from: airportByCode(l.from)?.name, to: airportByCode(l.to)?.name, km, ...extra });
}
