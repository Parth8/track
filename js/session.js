// Which copy of a run a screen should show for a day: live, the timetable moved to a day still to
// come, or the record of one that's gone. No drawing here.
import { addDays, todayIn, flightNo, IST, otherDays } from "./util.js";
import { ApiError } from "./api.js";
import { get } from "./live.js";
import { planAhead, flightFromRecord } from "./plan-day.js";
import { pastFlight } from "./catch-up.js";
import { dayKind, TRAIN_DAYS } from "./dates.js";

const none = (e) => (e instanceof ApiError && (e.code === "not_found" || e.status === 404) ? null : Promise.reject(e));

/** The first day in `tries` with anything to show, from the free copies only. */
async function firstOf(mode, no, tries) {
  for (const day of tries) {
    const run = await get(mode, no, day, { free: true }).catch(none);
    if (run?.stops?.length || run?.departure) return { run, day };
  }
  return null;
}

/**
 * Live status, or for a day the live source doesn't cover yet (a train before its run starts, a
 * flight more than two days off) the timetable from the latest run or a nearby day, moved to
 * that date and marked planned. Far flight dates never reach the paid source this way.
 */
export async function fetchRun(mode, no, date, { fresh = false, timetableOk = false } = {}) {
  const today = todayIn(IST);
  const train = mode === "train";
  const ahead = train ? date > today : date > addDays(today, 2);
  const before = date < addDays(today, train ? -TRAIN_DAYS : -2);
  if (!ahead && !before) {
    const run = await get(mode, no, date, { fresh, maxAgeMs: 15000 });
    const days = train && otherDays(run);
    if (days) throw new ApiError("not_running", `Train ${no} doesn't run on this day. It runs on ${days}.`, 404);
    return run;
  }
  if (before) return pastDay(mode, no, date, today, timetableOk);
  const near = await firstOf(mode, no, train ? [today, addDays(today, -1), addDays(today, -2)] : [today, addDays(today, 1), addDays(today, -1), addDays(today, 2)]);
  if (near) return planAhead(near.run, near.day, date, mode);
  throw new ApiError("not_found", train ? `Train ${no} wasn't found running recently, so its timetable isn't available.` : `Flight ${flightNo(no)}'s schedule couldn't be read from a free source just now. It shows within two days of the flight, or try again later.`, 404);
}

/** That day's own record, looked up once and kept by the server: gates, belt, plane and real times. */
async function dayRecord(no, date) {
  const f = await pastFlight(no, date);
  if (!["landed", "cancelled", "diverted"].includes(f?.status?.phase)) return null;
  return { ...f, status: { ...f.status, past: true, record: true, reported: true, leftGate: true, planned: false } };
}

/**
 * A day older than the live sources keep. Flights: today's flight carries about two weeks of
 * records (when it really left and arrived); up to a year back, one lookup has that day. Older, and
 * for trains past 4 days, the timetable for that day, marked as such.
 */
async function pastDay(mode, no, date, today, timetableOk) {
  // Too old to fetch: say so plainly (the error screen offers the usual timetable instead)
  if (dayKind(mode, date, today) === "old" && !timetableOk) throw new ApiError("too_old", "too old", 400);
  const train = mode === "train";
  const near = await firstOf(mode, no, train ? [today, addDays(today, -1), addDays(today, -2)] : [today, addDays(today, -1), addDays(today, 1)]);
  if (near) {
    const p = planAhead(near.run, near.day, date, mode);
    p.status.past = true;
    if (train) return p;
    const rec = (near.run.history || []).find((r) => r.date === date);
    if (rec) return Object.assign(p, flightFromRecord(p, rec));
    return (await dayRecord(no, date)) || p;
  }
  const f = train ? null : await dayRecord(no, date);
  if (f) return f;
  throw new ApiError("not_found", train ? `Train ${no} wasn't found running recently, so its timetable isn't available.` : `Flight ${flightNo(no)} wasn't found around today, so its record isn't available.`, 404);
}

/** When a page left open should look again: ms, or 0 for never. */
export function nextCheck(mode, date, run, every) {
  const s = run.status || {};
  // Landed isn't finished: the agreed pattern has one more check 15 min later, for the belt
  const finished = (mode === "train" && s.phase === "arrived") || (mode === "flight" && s.phase === "cancelled");
  if (s.past) return 0;
  if (!s.planned) return finished ? 0 : every || 0;
  // A planned day isn't checked, but a page left open overnight shouldn't stay on the timetable when
  // the day comes: again just after live status opens for it (midnight in India on the day for a
  // train, two days before for a flight), never sooner than an hour from now.
  const opens = Date.parse(`${mode === "train" ? date : addDays(date, -2)}T00:01:00+05:30`);
  const wait = Math.max(3600000, opens - Date.now());
  return wait < 3 * 86400000 ? wait : 0;
}
