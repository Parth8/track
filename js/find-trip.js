// Finding the trip you mean, to save it: by PNR, by its stations and day, or by a flight's number.

import { addDays, todayIn, IST, tzOffset, flightNo } from "./util.js";
import { api, ApiError } from "./api.js";
import { get as getLive } from "./live.js";
import { dayKind } from "./dates.js";
import { pastFlight, pastRow } from "./catch-up.js";
import { keepRunRecord, distilFlight } from "./trip-record.js";
import { flightJourney, flownOn, historyRow, bookingFrom, seatFrom, timetableTimes, coachInfo } from "./journeys.js";

const today = () => todayIn(IST);

/**
 * A booking, read from its PNR: a trip ready to save. The first look-up can take a while (RailYatri
 * fetches it from the railway then), so `say` is told what's happening as it goes.
 */
export async function findByPnr(pnr, say = () => {}) {
  say("Reading your booking…");
  const steps = [setTimeout(() => say("Fetching it from the railway…"), 4000), setTimeout(() => say("Still fetching, nearly there…"), 14000)];
  try {
    const t0 = Date.now();
    let data;
    try {
      data = await api("/api/pnr", { pnr }, { timeout: 45000, retries: 0 });
    } catch (e) {
      // A quick "not found" means the booking wasn't ready the moment we asked: ask once more
      if (!(e instanceof ApiError && e.code === "pnr_not_found" && Date.now() - t0 < 10000)) throw e;
      say("Fetching it from the railway…");
      await new Promise((r) => setTimeout(r, 6000));
      data = await api("/api/pnr", { pnr, fresh: 1 }, { timeout: 45000, retries: 0 });
    }
    return await journeyFromPnr(data, pnr);
  } finally {
    steps.forEach(clearTimeout);
  }
}

/** Direct trains between two stations on a day: { trains, note }. */
export async function findTrains(from, to, day) {
  // Older than 3 days: the timetable service only looks ahead, so ask for the same weekday this
  // coming week (the same trains run) and move the times back to your day. The same goes for more
  // than 4 months ahead, the other way.
  const ago = Math.round((Date.parse(today()) - Date.parse(day)) / 864e5);
  const weeks = ago > 3 ? Math.ceil(ago / 7) : ago < -120 ? -Math.ceil((-ago - 120) / 7) : 0;
  const data = await api("/api/between", { from, to, date: weeks ? addDays(day, weeks * 7) : day }, { timeout: 15000, retries: 1 });
  const back = (iso) => (iso && weeks ? new Date(Date.parse(iso) - weeks * 7 * 864e5).toISOString() : iso);
  return {
    trains: (data.trains || []).map((tr) => (weeks ? { ...tr, dep: back(tr.dep), arr: back(tr.arr), startDate: tr.startDate ? addDays(tr.startDate, -weeks * 7) : tr.startDate } : tr)),
    note: weeks > 0 ? "Too old for us to fetch how it ran, so the times are from the current timetable. Check they match your ticket." : weeks < 0 ? "Times are from the current timetable. Track fills in the live details as the day comes closer." : null,
  };
}
export const tripFromTrain = (tr) => ({ no: tr.number, name: tr.name, startDate: tr.startDate, from: tr.from, to: tr.to, dep: tr.dep, arr: tr.arr, schedMin: tr.durationMin, km: tr.distanceKm ?? null, classes: tr.classes || [] });

/** A flight on a day, near or far, as a trip ready to save: { base, note }. Throws "not_found". */
export async function findFlight(raw, day) {
  // Within two days: the flight itself. Further ahead, read the same number from the free
  // page around today and move its times to your day (never the paid source for far dates).
  // Further back than two days: the same, and the flight's record (about two weeks of
  // real times) fills in how that day actually went.
  const far = day > addDays(today(), 2) || day < addDays(today(), -2);
  const back = day < addDays(today(), -2);
  let f = null;
  let own = null; // that day's own record, looked up once
  // Through the shared copy (live.js): the same answer every screen shows, asked once
  if (!far) f = await getLive("flight", raw, day);
  else
    for (const d of [today(), addDays(today(), 1), addDays(today(), -1), addDays(today(), 2)]) {
      f = await getLive("flight", raw, d, { free: true }).catch((e) => (e instanceof ApiError && e.code === "not_found" ? null : Promise.reject(e)));
      if (f) break;
    }
  let base = f && flightJourney(f);
  if (base && far) {
    let shift = Date.parse(`${day}T00:00:00Z`) - Date.parse(`${f.date}T00:00:00Z`);
    // Same local clock time across a clock change (whole UTC days would be an hour out)
    const ref = Date.parse(base.dep || "");
    if (base.depTz && Number.isFinite(ref)) shift += (tzOffset(base.depTz, new Date(ref)) - tzOffset(base.depTz, new Date(ref + shift))) * 60000;
    const move = (iso) => (iso ? new Date(Date.parse(iso) + shift).toISOString() : iso);
    base = { ...base, startDate: day, dep: move(base.dep), arr: move(base.arr), ...(back ? {} : { planned: true }) };
  }
  const rec = back && f ? historyRow(f, base) || (f.history || []).find((r) => r.date === day && r.cancelled) : null;
  if (rec && !rec.cancelled) {
    base = flownOn(base, rec);
  } else if (back && !rec && dayKind("flight", day, today()) !== "old") {
    own = await pastFlight(raw, day);
    if (own?.status?.phase === "landed") {
      base = flownOn({ ...flightJourney(own), startDate: day }, pastRow(own));
      keepRunRecord("flight", raw, day, distilFlight(own));
    } else own = null;
  }
  if (!base) throw new ApiError("not_found", "not found", 404);
  const note = !far
    ? null
    : !back
      ? `Times are from ${flightNo(raw)}'s current schedule. Track checks the real flight from two days before.`
      : rec?.cancelled
        ? `${flightNo(raw)} was cancelled that day, by its record.`
        : rec || own
          ? `From ${flightNo(raw)}'s record for that day: when it really left and arrived.`
          : `No record of how it went, so the times are from ${flightNo(raw)}'s current schedule. Check they match your ticket.`;
  return { base, note };
}

/**
 * Turn a PNR answer into a journey. The timetable search gives the exact times and the day the
 * run starts (which the live tracker needs, and which can be the day before you board); if it
 * can't be reached, the PNR's own times stand in.
 */
export async function journeyFromPnr(d, pnr) {
  const booking = bookingFrom(d);
  // Three looks at the same trip, side by side: the timetable search (for the day the run
  // starts, distance and classes), the train's stops from two timetables (for the times at
  // your stations), and the ticket (checked against those times, never assumed to be either).
  const [between, info] = await Promise.all([
    d.boardDate ? api("/api/between", { from: d.from.code, to: d.to.code, date: d.boardDate }, { timeout: 15000, retries: 1 }).catch(() => null) : null,
    api("/api/coaches", { no: d.no }, { timeout: 20000, retries: 1 }).catch(() => null),
  ]);
  const tr = (between?.trains || []).find((x) => x.number === d.no && x.from.code === d.from.code && x.to.code === d.to.code);
  const tt = info?.stops ? timetableTimes(info.stops, d.from.code, d.to.code, d.boardDate, { from: d.from.time, to: d.to.time }) : null;
  const base = { cls: d.cls || null, pnr, pnrLinked: true, booking, ...(seatFrom(booking) || {}), ...(info?.coaches || info?.stops ? { coachOrder: coachInfo(info) } : {}) };
  if (tr)
    return {
      no: tr.number,
      name: d.name || tr.name,
      startDate: tr.startDate,
      from: tr.from,
      to: tr.to,
      dep: tt?.dep || tr.dep,
      arr: tt?.arr || tr.arr,
      fromArr: tt?.fromArr || null,
      schedMin: tt?.schedMin ?? tr.durationMin,
      timeCheck: tt?.check || null,
      km: tr.distanceKm ?? null,
      classes: tr.classes || [],
      ...base,
    };
  // No timetable search: the stops' times if we have them, else the ticket's own, marked as such.
  const day = d.boardDate || today();
  const dep = tt?.dep || new Date(`${day}T${d.from.time || "00:00"}:00+05:30`).toISOString();
  const arr = tt?.arr || new Date(Date.parse(dep) + (d.journeyMin || 0) * 60000).toISOString();
  return {
    no: d.no,
    name: d.name || "",
    startDate: day,
    from: { code: d.from.code, name: d.from.name },
    to: { code: d.to.code, name: d.to.name },
    dep,
    arr,
    fromArr: tt?.fromArr || null,
    schedMin: tt?.schedMin ?? d.journeyMin,
    timeCheck: tt?.check || { ticketFrom: d.from.time, ticketTo: d.to.time, fromMatch: null, toMatch: null, onlyTicket: true },
    km: null,
    classes: d.cls ? [d.cls] : [],
    ...base,
  };
}

