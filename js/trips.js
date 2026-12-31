// What Track says and works out about a saved trip: its words, its booking, how it went. No screens
// here (app/ draws them), so it all runs under node's tests too.

import { clock, dayShift, duration, dayLabel, fmtMin, longDate, minWords, todayIn, IST, LATE_FROM, delayChip, flightNo } from "./util.js";
import { api, ApiError } from "./api.js";
import { personPhoto, myPhoto } from "./people.js";
import { heldStatus } from "./know.js";
import { isFlight, updateJourney, sortedJourneys, isPast, tripStage, samePlane, isLiveNow, boardDay, bookingFrom, seatFrom, bookingDue, bookingChip, stopOf, calledOff, SEATED } from "./journeys.js";

const today = () => todayIn(IST);
export const shortDay = (d) => dayLabel(`${d}T12:00:00Z`);
/** "Yesvantpur Jn (Bengaluru)" reads as "Yesvantpur Jn" where space is short. */
export const shortPlace = (name) => String(name || "").replace(/\s*\([^)]*\)\s*$/, "");
export const CLASS_NAMES = { "1A": "AC First Class", "2A": "AC 2 Tier", "3A": "AC 3 Tier", "3E": "AC 3 Economy", EA: "Anubhuti", EC: "Executive Chair", EV: "Vistadome", CC: "AC Chair Car", FC: "First Class", SL: "Sleeper", "2S": "Second Sitting" };
export const daysUntil = (iso) => Math.round((Date.parse(`${iso.slice(0, 10)}T00:00:00Z`) - Date.parse(`${today()}T00:00:00Z`)) / 86400000);
/** Days until you board, counted where the trip leaves from. */
export const daysToGo = (j) => Math.round((Date.parse(`${boardDay(j)}T00:00:00Z`) - Date.parse(`${todayIn(tzFrom(j))}T00:00:00Z`)) / 86400000);
/** Where you get off: the stop you chose on a train, else the ticket's. */
export const endOf = (j) => (isFlight(j) ? j.to : stopOf(j));
/** When it's due there by the timetable. Null for a stop you chose until its timetable has been read. */
export const planArr = (j) => (endOf(j) === j.to ? j.arr : j.result?.stopCode === endOf(j).code ? j.result.arrSched : null) || null;
export const realChanges = (j) => (j.changes || []).filter((c) => !(c.key === "plane" && samePlane(c.from, c.to)));
export const PNR_PRIVACY = "Track's server sends your PNR to RailYatri to read your booking. It doesn't log it, and keeps the answer for 5 minutes.";
export const withYear = (d) => (d.slice(0, 4) === todayIn(IST).slice(0, 4) ? longDate(d) : `${longDate(d)} ${d.slice(0, 4)}`);
export const hasArrival = (j) => Number.isFinite(Date.parse(j.arr));
export const tripMin = (j) => (j.noTimes ? null : j.schedMin) ?? (hasArrival(j) ? Math.round((Date.parse(j.arr) - Date.parse(j.dep)) / 60000) : null);
export const seatText = (j) => (isFlight(j) ? [j.seat ? `Seat ${j.seat}` : null] : [j.cls, j.coach, j.seat]).filter(Boolean).join(" · ");
export const recordOf = (j) => (isPast(j) || j.result?.complete ? j.result : null);
export const latest = (j) => (!j.result?.complete && !j.noTimes && Date.parse(j.dep) - Date.now() < 24 * 3600000 ? heldStatus(j) : null);
export const tripNumber = (j) => [isFlight(j) ? flightNo(j.no) : j.no, j.name].filter(Boolean).join(" ");
export const tripTitle = (j) => [shortPlace(j.from.name), shortPlace(endOf(j).name)].filter(Boolean).join(" to ") || `${isFlight(j) ? "Flight" : "Train"} ${flightNo(j.no)}`;
export const tzFrom = (j) => (isFlight(j) && j.depTz) || IST;
export const tzTo = (j) => (isFlight(j) && j.arrTz) || IST;
export const resultChip = (r) => (r ? delayChip(r.arrDelay) : null);
export const GENDERS = { F: "Female", M: "Male", T: "Transgender" };
export const whoLine = (p, t) => (t?.name ? [t.name, t.age, GENDERS[t.gender]].filter(Boolean).join(" · ") : `Passenger ${p.n}`);
export const KIND_WORD = { confirmed: "Confirmed", rac: "RAC", waitlist: "Waitlist", cancelled: "Cancelled", unknown: "" };
/** Why a past flight doesn't show how it went. */
export const PAST_NOTE = (j) =>
  daysUntil(j.startDate) < -360 ? " Flight records go back about a year, so how it went isn't known." : j.pastAt ? " Track looked, and found no record of how it went." : " Track is looking for how it went.";

/**
 * Check a saved journey's booking against its PNR and keep what changed. Returns a line worth
 * telling you ("now confirmed: B3 59"), or null when nothing that matters moved.
 */
export async function checkBooking(j, { fresh = false } = {}) {
  const data = await api("/api/pnr", { pnr: j.pnr, fresh: fresh ? 1 : null }, { timeout: 45000, retries: 0 });
  if (data.no !== j.no) throw new ApiError("pnr_other_train", `This PNR is for train ${data.no}, not ${j.no}.`, 409);
  const before = j.booking;
  const booking = bookingFrom(data);
  updateJourney(j.id, { booking, pnrLinked: true, cls: j.cls || data.cls || null, ...(seatFrom(booking) || {}) });
  return bookingNews(j, before, booking);
}

export function bookingNews(j, before, after) {
  if (!before) return null;
  const seat = seatFrom(after);
  const where = seat ? `: ${seat.coach} ${seat.seat}` : "";
  if (before.overall !== "confirmed" && after.overall === "confirmed") return `${j.no} on ${shortDay(boardDay(j))} is confirmed${where}`;
  if (before.chart !== "prepared" && after.chart === "prepared") return `Chart prepared for ${j.no}${where}`;
  const a = bookingChip(before)?.text;
  const b = bookingChip(after)?.text;
  return a && b && a !== b ? `${j.no} on ${shortDay(boardDay(j))} moved from ${a} to ${b}` : null;
}

/**
 * Where the times come from, said plainly: checked against two timetables and the ticket, or
 * what didn't line up. Nothing when there's nothing to say.
 */
export function timesNote(j) {
  const c = j.timeCheck;
  if (!c) return null;
  const both = c.sources && c.sources.fromDep === "both" && c.sources.toArr === "both";
  let text = null;
  if (c.onlyTicket) text = "Times as on your ticket. The timetable couldn't be reached to check them.";
  else if (c.fromMatch === "arrival") text = `Your ticket shows ${clock(j.fromArr)}, when the train gets to ${j.from.name}. It leaves at ${clock(j.dep)}${both ? ", as both timetables say" : ""}.`;
  else if (c.fromMatch === "neither") text = `Your ticket shows ${c.ticketFrom} at ${j.from.name}, which doesn't match the timetable (${clock(j.dep)}). Check the time on IRCTC.`;
  else if (both) text = "Times checked against two timetables and your ticket.";
  if (c.toMatch === false) text = `${text ? `${text} ` : ""}Your ticket's arrival (${c.ticketTo}) differs from the timetable's.`;
  return text;
}

/** "B3 · 59 Lower", "RAC 7", "Waitlist 12", from one passenger. */
export function passengerLine(p) {
  if (p.coach && p.berth) return [p.coach, [p.berth, p.berthType].filter(Boolean).join(" ")].join(" · ");
  if (p.kind === "waitlist") return p.position ? `Waitlist ${p.position}` : "Waitlisted";
  if (p.kind === "rac") return p.position ? `RAC ${p.position}` : "RAC";
  if (p.kind === "cancelled") return "Cancelled";
  return p.current || "Status not shown";
}

export function pnrError(e) {
  if (!(e instanceof ApiError)) return "Couldn't check the booking just now.";
  // Most often a digit typed wrong: say so first
  if (e.code === "pnr_not_found") return "No booking found for this PNR. Check the 10 digits against your ticket or SMS. A booking made minutes ago can take a minute to show, and PNRs are cleared some time after the trip.";
  if (e.code === "invalid_pnr" || e.code === "pnr_other_train") return e.message;
  if (e.code === "network" || e.code === "timeout") return "Couldn't reach the booking status. Check your connection and try again.";
  // The Worker's own words say what actually went wrong: "couldn't read this booking", "too many
  // requests", "slow right now". Only an error with no message of its own gets the general line.
  if (e.message && e.code !== "http_error") return e.message;
  return "Couldn't check the booking just now. Try again in a minute.";
}

/**
 * Upcoming journeys whose booking is due a look, checked one at a time (a few at most) when the
 * app opens or you open My trips. Tells you only when something changed.
 */
let sweeping = false;
export async function checkDueBookings(say, { max = 3 } = {}) {
  if (sweeping || !navigator.onLine) return 0;
  sweeping = true;
  let n = 0;
  try {
    const due = sortedJourneys("upcoming").filter((j) => bookingDue(j) && Date.parse(j.dep) - Date.now() < 30 * 86400000);
    for (const j of due.slice(0, max)) {
      try {
        const news = await checkBooking(j);
        n++;
        if (news) say(news);
      } catch {
        /* try again next time */
      }
    }
  } finally {
    sweeping = false;
  }
  return n;
}

/** When it is, in words: "Live now", "Today", "Tomorrow", "In 5 days". */
export function whenChip(j) {
  const stage = tripStage(j);
  if (stage === "cancelled") return { cls: "bad", text: "Cancelled" };
  if (stage === "unreported") return { cls: "info", text: "Not reported" };
  if (stage === "onway") return { cls: "accent live", text: "On its way" };
  if (stage === "arrived") return { cls: "ok", text: isFlight(j) ? "Landed" : "Arrived" };
  const d = daysToGo(j);
  if (d <= 0) return { cls: "accent", text: "Today" };
  if (d === 1) return { cls: "info", text: "Tomorrow" };
  return { cls: "quiet", text: d < 30 ? `In ${d} days` : shortDay(boardDay(j)) };
}

/**
 * The words that go with a shared trip: warm, short, and true to where the trip is. Yours read
 * in the first person; someone else's by their name, never a guessed pronoun.
 */
export function tripMessage(j) {
  const fl = isFlight(j);
  const stop = fl ? j.to : stopOf(j);
  const bd = boardDay(j);
  const d = daysToGo(j);
  const who = j.for || null;
  const icon = fl ? "✈️" : "🚆";
  const from = shortPlace(j.from.name);
  const to = shortPlace(stop.name);
  const dep = clock(j.dep, tzFrom(j));
  const arr = stop === j.to && j.arr ? clock(j.arr, tzTo(j)) : null;
  const nights = arr ? dayShift(j.arr, bd, tzTo(j)) : 0;
  const nextDay = nights > 1 ? ` ${nights} days later` : nights > 0 ? " the next day" : "";
  const when = d === 0 ? "today" : d === 1 ? "tomorrow" : `on ${shortDay(bd)}`;
  const ride = fl ? `${flightNo(j.no)}${j.name ? ` (${j.name})` : ""}` : j.name ? `the ${j.name.replace(/^\d+\s*/, "")} (${j.no})` : `train ${j.no}`;
  const sleeper = !SEATED.has(j.cls);
  const seat = who ? null : fl ? (j.seat ? `Seat ${j.seat}.` : null) : j.coach && j.seat ? `Coach ${j.coach}, ${sleeper ? "berth" : "seat"} ${j.seat}.` : j.coach ? `Coach ${j.coach}.` : null;
  const follow = who ? `Follow ${fl ? "the flight" : "the train"} live:` : "Follow along live:";

  if (calledOff(j)) return `${icon} ${who ? `${who}'s ${fl ? "flight" : "train"}` : `My ${fl ? "flight" : "train"}`}, ${ride} from ${from} to ${to} ${when}, ${d < 0 ? "was" : "is"} cancelled.`;
  if (isPast(j)) {
    const r = j.result;
    const how = r && Number.isFinite(r.arrDelay) ? (Math.abs(r.arrDelay) < LATE_FROM ? ", right on time" : r.arrDelay > 0 ? `, ${minWords(r.arrDelay)} late` : `, ${minWords(r.arrDelay)} early`) : "";
    return `${icon} ${who ? `${who} made it` : "Made it"} from ${from} to ${to} on ${ride}${how}. Here's how the trip went:`;
  }
  if (isLiveNow(j)) {
    return `${icon} ${who ? `${who} is` : "I'm"} on ${ride} right now, ${fl ? "flying" : "on the way"} from ${from} to ${to}${arr ? `, due ${arr}${nextDay}` : ""}. ${who ? `Watch ${fl ? "the flight" : "the train"} move:` : "Watch it move:"}`;
  }
  const lead = who ? `${who}'s ${fl ? "flying" : "off"} to ${to} ${when}!` : `${fl ? "Flying" : "Off"} to ${to} ${when}!`;
  const body = fl
    ? `${ride} leaves ${from} at ${dep}${arr ? ` and lands around ${arr}${nextDay}` : ""}.`
    : `On ${ride}, leaving ${from} at ${dep}${arr ? ` and rolling into ${to} around ${arr}${nextDay}` : ""}.`;
  return [icon, lead, body, seat, follow].filter(Boolean).join(" ");
}

/** Put text on the clipboard once it's ready, starting while the tap still counts. */
export function copyLater(textP) {
  try {
    if (navigator.clipboard?.write && typeof ClipboardItem === "function") {
      return navigator.clipboard
        .write([new ClipboardItem({ "text/plain": textP.then((t) => new Blob([t], { type: "text/plain" })) })])
        .then(() => true)
        .catch(() => false);
    }
  } catch {
    /* not here: the share sheet still has the words */
  }
  return Promise.resolve(false);
}

/** A saved trip as the share picture: the pass, its seat, whose it is, how it's going or went. */
export function tripPass(j) {
  const fl = isFlight(j);
  const stop = fl ? j.to : stopOf(j);
  const bd = boardDay(j);
  const r = j.result;
  const d = daysToGo(j);
  const stage = tripStage(j);
  const status = calledOff(j)
    ? { cls: "bad", text: "Cancelled" }
    : isPast(j)
    ? (r && resultChip(r)) || { cls: "info", text: "Past trip" }
    : stage === "arrived"
      ? (r && resultChip(r)) || { cls: "ok", text: fl ? "Landed" : "Arrived" }
      : stage === "onway"
        ? { cls: "ok", text: "On its way" }
        : stage === "unreported"
          ? { cls: "info", text: "Arrival not reported" }
          : { cls: "info", text: d <= 0 ? "Today" : d === 1 ? "Tomorrow" : `In ${d} days` };
  const mins = tripMin(j);
  const sleeper = !SEATED.has(j.cls);
  return {
    mode: fl ? "flight" : "train",
    kicker: fl ? `Flight ${flightNo(j.no)}` : `Train ${j.no}`,
    subtitle: j.name || "",
    fromCode: j.from.code,
    fromName: shortPlace(j.from.name),
    fromTime: j.noTimes ? "\u00a0" : clock(j.dep, tzFrom(j)),
    leaves: j.result?.depActual || j.dep,
    gets: j.result?.arrActual || planArr(j) || j.dep,
    toCode: stop.code,
    toName: shortPlace(stop.name),
    toTime: j.noTimes ? "\u00a0" : stop === j.to && j.arr ? clock(j.arr, tzTo(j)) : "",
    fraction: isPast(j) && !calledOff(j) ? 1 : 0,
    status,
    fields: fl
      ? [{ label: "Seat", value: j.seat }, { label: "Plane", value: j.aircraft ? j.aircraft.replace(/^(Airbus|Boeing|ATR|Embraer|Bombardier)\s+/i, "") : null }]
      : [{ label: "Coach", value: j.coach }, { label: sleeper ? "Berth" : "Seat", value: j.seat }, { label: "Class", value: j.cls }],
    now: [mins > 0 ? `${duration(mins * 60000)} ${fl ? "gate to gate" : "on the move"}` : null, j.km ? `${Math.round(j.km).toLocaleString("en-US")} km` : null, r && Number.isFinite(r.depDelay) && Math.abs(r.depDelay) >= 5 ? `left ${fmtMin(Math.abs(r.depDelay))} ${r.depDelay > 0 ? "late" : "early"}` : null].filter(Boolean).join(" · "),
    day: withYear(bd),
    who: j.for || null,
    mine: !j.for,
    photo: j.for ? personPhoto(j.for) : myPhoto(),
    updated: "",
  };
}
