/**
 * One rule for dates, everywhere in the app. You can pick any day. What Track can show for it
 * depends on how far it is from today, and every date picker says so in one plain line:
 *
 *   Trains   later than today        the timetable now; live running once it starts
 *            today and 4 days back   live: where it is, or how it ran
 *            older                   too old to fetch how it ran
 *
 *   Flights  more than 2 days ahead  the schedule now; gates and delays from 2 days before
 *            2 days either side      live: gates, delays and the plane
 *            3 to 360 days back      its record: when it really left and landed
 *            older                   too old to fetch how it went
 */
import { addDays } from "./util.js";

export const EARLIEST = "1990-01-01";
export const LATEST_DAYS = 365;
/** How far back a train's run can be read: the longest take over three days. (worker.js: RUN_BACK) */
export const TRAIN_DAYS = 4;
/** How far back a flight's record can be looked up. */
export const FLIGHT_DAYS = 360;
export const pickRange = (today) => [EARLIEST, addDays(today, LATEST_DAYS)];

const days = (a, b) => Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 864e5);

/** kind: "ahead" | "live" | "record" | "old" */
export function dayKind(mode, date, today) {
  const n = days(date, today);
  if (mode === "flight") {
    if (n > 2) return "ahead";
    if (n >= -2) return "live";
    if (n >= -FLIGHT_DAYS) return "record";
    return "old";
  }
  if (n > 0) return "ahead";
  if (n >= -TRAIN_DAYS) return "live";
  return "old";
}

/** The line under a date picker: what you'll get for this day. */
export function dayHint(mode, date, today, { adding = false } = {}) {
  const kind = dayKind(mode, date, today);
  const n = days(date, today);
  const train = mode !== "flight";
  const text = {
    ahead: train
      ? "Coming up. The timetable now; live running from the day it starts."
      : `Coming up. The schedule now; gates and delays from two days before${n > 2 ? `, ${shortDay(addDays(date, -2))}` : ""}.`,
    live: n > 0 || (n === 0 && !adding) ? (train ? "Live: where it is and how it's running." : "Live: gate, delays and the plane.") : train ? "Live records: how it ran, stop by stop." : "Live: gate, delays and how it went.",
    record: "From its record: when it really left and landed.",
    old: train ? "Too old for us to fetch how it ran. Trains are kept for 4 days." : "Too old for us to fetch how it went. Flights are kept for about a year.",
  }[kind];
  return { kind, text, tone: kind === "old" ? "old" : kind === "ahead" ? "ahead" : "live" };
}

const shortDay = (iso) => new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${iso}T12:00:00Z`));
