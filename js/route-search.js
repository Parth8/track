// Trains and flights between two places: how far a search can go, what goes in the list and in
// what order, and what each one is flagged with. No drawing here.

import { addDays, clock, delayChip, dtf, hm, IST, LATE_FROM, phoneToday, todayIn } from "./util.js";
import { TRAIN_DAYS } from "./dates.js";
import { makerOf } from "./plane-facts.js";

const today = () => todayIn(IST);
export const trainRange = () => [addDays(today(), -TRAIN_DAYS), addDays(today(), 120)];
export const flightRange = () => [addDays(phoneToday(), -1), addDays(phoneToday(), 7)]; // what flight tracking can show

export const minutesOf = (hhmm) => (/^\d{2}:\d{2}$/.test(hhmm || "") ? +hhmm.slice(0, 2) * 60 + +hhmm.slice(3) : null);
const at24 = (iso) => clock(iso, IST, false); // compared in 24 hours, whatever clock is shown
export const nowHHMM = () => at24(new Date().toISOString());
/** The chosen time in words: "now" when Now was picked, else the clock time. */
export const atText = (t) => (t === "now" ? "now" : hm(t));
export const weekday = (d) => dtf("en-GB", { weekday: "short", timeZone: "UTC" }).format(new Date(`${d}T00:00:00Z`));

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
/** "Runs daily", "Runs daily except Fri", "Runs Mon, Wed, Sat". */
export function runsText(days = []) {
  const off = DAYS.filter((d) => !days.includes(d));
  if (!days.length) return null;
  return !off.length ? "Runs daily" : off.length <= 2 ? `Runs daily except ${off.join(", ")}` : `Runs ${DAYS.filter((d) => days.includes(d)).join(", ")}`;
}
const PREMIUM = /(Vande Bharat|Rajdhani|Shatabdi|Duronto|Tejas|Humsafar|Garib Rath|Amrit Bharat|Gatimaan|Antyodaya|Sampark Kranti|Double Decker|Uday)/i;
export const premiumOf = (name) => (String(name).match(PREMIUM) || [])[1] || null;
/** The live tracker covers runs from the last five days. */
export const trackable = (startDate) => startDate >= addDays(today(), -TRAIN_DAYS) && startDate <= today();
export const nightsLater = (dep, arr) => (dep && arr ? Math.max(0, Math.round((Date.parse(`${arr.slice(0, 10)}T00:00:00Z`) - Date.parse(`${dep.slice(0, 10)}T00:00:00Z`)) / 86400000)) : 0);

/** The one that takes the least time, when there are enough to compare and none ties with it. */
function quickest(list) {
  if (list.length < 3) return null;
  const best = Math.min(...list.map((x) => x.durationMin));
  const at = list.filter((x) => x.durationMin === best);
  return at.length === 1 ? at[0] : null;
}
/** Before the chosen time, folded away unless nothing leaves after it. */
function split(list, isLater, expanded) {
  const later = list.filter(isLater);
  return { later, open: expanded || !later.length, earlier: list.length - later.length };
}

/**
 * Trains between exactly the two stations asked for come first. Ones that use a station nearby
 * (Yesvantpur for KSR Bengaluru) get their own list, unless nothing goes exactly between the two.
 */
export function trainList({ trains = [] }, r, expanded = false) {
  const from = minutesOf(r.time === "now" ? nowHHMM() : r.time); // "now" is now in India, where every train runs
  const isLater = (t) => from == null || minutesOf(at24(t.dep)) >= from;
  const exact = trains.filter((t) => t.from.code === r.from && t.to.code === r.to);
  const nearby = trains.filter((t) => !exact.includes(t));
  const main = exact.length ? exact : nearby;
  const extra = exact.length ? nearby : [];
  const { later, open, earlier } = split(main, isLater, expanded);
  return {
    count: main.length, after: later.length && earlier ? later.length : 0,
    onlyNearby: !exact.length && main.length > 0, noneLater: !later.length && earlier > 0,
    hidden: open ? 0 : earlier + extra.filter((t) => !isLater(t)).length,
    main: open ? main : later, extra: open ? extra : extra.filter(isLater),
    next: r.date === today() ? main.find((t) => Date.parse(t.dep) > Date.now() && isLater(t))?.number : null,
    fastest: quickest(main)?.number || null,
  };
}

/** Has the departure board swapped this flight's timetable time for its latest one? Then it isn't the schedule. */
export const boardMoved = (f) => ["air", "landed"].includes(f.status.phase) || /Boarding|GateClosed|Departed/.test(f.status.raw || "");

/** What the airline says right now. Days ahead have nothing live to say. */
export function flightChip(f, isToday) {
  const s = f.status;
  if (s.phase === "cancelled") return { cls: "bad", text: "Cancelled" };
  if (s.phase === "diverted") return { cls: "late", text: "Diverted" };
  if (s.phase === "landed") return { cls: "ok", text: "Landed" };
  if (s.phase === "air") {
    // The board only says it left: well past its landing time, "In the air" would be a guess
    const due = Date.parse(f.arr.revised || f.arr.sched || "");
    return Number.isFinite(due) && Date.now() > due + 20 * 60000 ? { cls: "info", text: "Departed" } : { cls: "ok", text: "In the air" };
  }
  if (s.raw === "Boarding") return { cls: "accent", text: "Boarding" };
  if (s.raw === "GateClosed") return { cls: "late", text: "Gate closed" };
  if (s.delayMin >= LATE_FROM) return delayChip(s.delayMin);
  return isToday && s.raw === "CheckIn" ? { cls: "info", text: "Check-in open" } : null;
}

/** maker: only that maker's planes (Airbus, Boeing...), when this route has them. */
export function flightList({ flights = [] }, r, { expanded = false, maker = null } = {}) {
  const from = minutesOf(r.time);
  const isToday = r.date === phoneToday();
  const leaves = (f) => Date.parse(f.dep.revised || f.dep.sched);
  // "now" is the moment itself; a clock time is local to the airport you leave from, as timetables are
  const isLater = (f) => (r.time === "now" ? leaves(f) >= Date.now() : from == null || minutesOf(f.dep.local) >= from);
  const makers = [...new Set(flights.map((f) => makerOf(f.aircraft)).filter(Boolean))].filter((m) => ["Airbus", "Boeing", "ATR", "Embraer"].includes(m));
  const pick = maker && makers.includes(maker) ? maker : null;
  const list = pick ? flights.filter((f) => makerOf(f.aircraft) === pick) : flights;
  const { later, open, earlier } = split(list, isLater, expanded);
  return {
    count: list.length, total: flights.length, after: later.length && earlier ? later.length : 0,
    noneLater: !later.length && earlier > 0, hidden: open ? 0 : earlier, main: open ? list : later,
    makers: makers.length > 1 ? makers : [], maker: pick,
    next: isToday ? flights.find((f) => f.status.phase === "pre" && leaves(f) > Date.now() && isLater(f))?.no : null,
    shortest: quickest(flights.filter((f) => f.durationMin && f.status.phase !== "cancelled" && !(isToday && boardMoved(f))))?.no || null,
  };
}

/** One number's times and length on the list: new times lead only once they matter. */
export function flightTimes(f, r) {
  const moved = r.date === phoneToday() && boardMoved(f);
  const late = f.status.delayMin >= LATE_FROM;
  const newDep = late && f.dep.revisedLocal !== f.dep.local ? f.dep.revisedLocal : null;
  const newArr = newDep && f.arr.revisedLocal !== f.arr.local ? f.arr.revisedLocal : null;
  const date = f.dep.localDate || r.date;
  return { date, dep: f.dep.local, arr: f.arr.local || null, newDep, newArr, nights: nightsLater(date, f.arr.localDate), moved, min: f.durationMin && !moved ? f.durationMin : null };
}

export const CLASS_NAMES = { "1A": "AC First Class", "2A": "AC 2 Tier", "3A": "AC 3 Tier", "3E": "AC 3 Economy", EA: "AC Executive Anubhuti", EC: "Executive Chair Car", EV: "Vistadome AC", CC: "AC Chair Car", FC: "First Class", SL: "Sleeper", "2S": "Second Sitting" };
/** Seat states in a few characters, for the days after. */
export const seatShort = (d) => (d.kind === "available" ? (d.count ? `${d.count} left` : "Seats") : d.kind === "rac" ? d.label : d.kind === "waitlist" ? (d.count ? `WL ${d.count}` : "WL") : d.kind === "regret" ? "Full" : d.kind === "closed" ? "Closed" : "–");
export const seatHint = (d) =>
  ({
    available: "Seats are open to book.",
    rac: "RAC lets you board and share a berth until one frees up.",
    waitlist: d.chance == null ? "Waitlisted tickets confirm only if others cancel." : null,
    regret: "The waitlist is full. Try another class or day.",
  })[d.kind] || null;
