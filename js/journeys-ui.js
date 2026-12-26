// My trips: the list (Upcoming, Past, All) of trains and flights, swipe left to delete with Undo,
// a trip's details, and the sheet for adding or editing one. Everything stays on this device.

import { openAddPass, openWallet } from "./wallet.js";
import { airlineMark } from "./airline.js";
import { catchUpFlight, pastFlight, pastRow } from "./catch-up.js";
import { keepRunRecord, distilFlight } from "./trip-record.js";
import { passesFor } from "./passes.js";
import { closeOnBackdrop, h, put, svg, clock, timeNode, dayShift, duration, fmtMin, longDate, addDays, todayIn, IST, ago, prefersReducedMotion, LATE_FROM, delayTone, tzOffset, flightNo } from "./util.js";
import { icons } from "./icons.js";
import { api, ApiError } from "./api.js";
import { get as getLive } from "./live.js";
import { statsLine } from "./stats-ui.js";
import { flightStory, trainStory } from "./trip-story.js";
import { tripLink } from "./links.js";
import { stationField, shortDay } from "./finder.js";
import { stationSource } from "./stations.js";
import { endBadge, tripFacts } from "./marks.js";
import { zoneChip } from "./tz.js";
import { knowBefore, describeChange } from "./know.js";
import { createDateField } from "./datefield.js";
import { pickRange, dayHint, dayKind } from "./dates.js";
import { avatar, peopleBook, setPerson, personPhoto, myPhoto, canPickContact, pickContact, photoInput } from "./people.js";
import {
  isFlight,
  flightJourney, flownOn, historyRow,
  loadJourneys,
  addJourney,
  updateJourney,
  removeJourney,
  journeyById,
  journeysSize,
  sortedJourneys,
  isPast,
  tripStage,
  samePlane,
  isTrackable,
  isLiveNow,
  pastStats,
  journeyIcs,
  boardDay,
  timetableTimes,
  coachInfo,
  inDayOf,
  DAYOF_HOURS,
  bookingFrom,
  seatFrom,
  bookingDue,
  bookingChip,
  berthGuide,
  berthNo,
  coachWalk,
  BERTH_NAMES,
  stopOf,
  connection,
} from "./journeys.js";

const today = () => todayIn(IST);
/** replaceChildren without the empty slots, which it would otherwise print as "null". */
/**
 * Whose trip is it? Yours, or someone you're following (Mum, Riya): their name shows on the
 * pass, the cards and in Ask Track. Names used before are offered again.
 */
function whoField(current = null) {
  // Everyone you've followed before, and anyone you've added a photo for
  const known = [...new Map([...loadJourneys().map((x) => x.for).filter(Boolean), ...Object.values(peopleBook()).map((p) => p.name)].map((n) => [n.toLowerCase(), n])).values()].slice(0, 10);
  let other = !!current;
  const name = h("input", { class: "jn-input", id: "jn-for", autocomplete: "off", autocapitalize: "words", maxLength: 24, placeholder: "Their name, like Mum or Riya", value: current || "" });
  const chips = h("div", { class: "who-chips in-form" });
  const paintChips = () =>
    chips.replaceChildren(
      ...known.map((n) => {
        const on = name.value.trim().toLowerCase() === n.toLowerCase();
        return h("button", { type: "button", class: `who-chip${on ? " on" : ""}`, "aria-pressed": String(on), on: { click: () => ((name.value = n), paintChips()) } }, avatar(n, { size: "xs", label: false }), h("span", { text: n }));
      }),
      canPickContact()
        ? h(
            "button",
            {
              type: "button",
              class: "who-chip add",
              on: {
                click: async () => {
                  const c = await pickContact().catch(() => null);
                  if (!c) return;
                  setPerson(c.name, c.photo ? { photo: c.photo } : {});
                  if (!known.some((n) => n.toLowerCase() === c.name.toLowerCase())) known.unshift(c.name);
                  name.value = c.name;
                  paintChips();
                },
              },
            },
            svg(icons.user),
            h("span", { text: "From contacts" })
          )
        : null
    );
  name.addEventListener("input", paintChips);
  paintChips();
  const theirsBox = h("div", { class: "who-theirs", hidden: !other }, chips, name);
  const btn = (label, on) => h("button", { type: "button", role: "radio", "aria-checked": String(on === other), text: label, on: { click: () => set(on) } });
  const mine = btn("Mine", false);
  const theirs = btn("Someone else's", true);
  function set(v) {
    other = v;
    mine.setAttribute("aria-checked", String(!v));
    theirs.setAttribute("aria-checked", String(v));
    theirsBox.hidden = !v;
    if (v && !known.length) name.focus();
  }
  return {
    node: h("div", { class: "jn-who" }, h("p", { class: "field-label", id: "jn-who-label", text: "Whose trip?" }), h("div", { class: "segmented two", role: "radiogroup", "aria-labelledby": "jn-who-label" }, mine, theirs), theirsBox),
    value: () => (other ? name.value.trim().replace(/\s+/g, " ") || null : null),
  };
}

/**
 * Airlines don't publish booking status anywhere free: each shows it on its own site, behind
 * your booking code and surname. So this copies your code and opens that page: directly for
 * the airlines whose page we've checked, else a search that lands on it.
 */
const MANAGE_BOOKING = {
  QP: "https://www.akasaair.com/manage-booking",
  IX: "https://www.airindiaexpress.com/manage-booking",
  BA: "https://www.britishairways.com/travel/managebooking/public/en_gb",
};
function manageBooking(j) {
  const iata = j.no.slice(0, 2);
  const airline = j.name || iata;
  const href = MANAGE_BOOKING[iata] || `https://www.google.com/search?q=${encodeURIComponent(`${airline} manage booking`)}`;
  return h(
    "a",
    {
      class: "jn-manage",
      href,
      target: "_blank",
      rel: "noopener noreferrer",
      on: {
        click: (e) => {
          if (!j.bookingCode) return;
          // Say whether it worked, right where you tapped
          const note = e.currentTarget.querySelector("small");
          const said = (t) => note && (note.textContent = t);
          (navigator.clipboard?.writeText(j.bookingCode) || Promise.reject())
            .then(() => said(`Copied ${j.bookingCode}. Paste it on ${airline}'s page.`))
            .catch(() => said(`Couldn't copy. The booking code is ${j.bookingCode}.`));
        },
      },
    },
    svg(icons.ticket),
    h("span", {}, h("b", { text: `${j.for ? `${j.for}'s` : "Your"} booking on ${airline}'s site` }), h("small", { text: j.bookingCode ? `Copies ${j.bookingCode} to paste in. Seats, bags and check-in are there; airlines don't share booking status anywhere else.` : "Check-in, seats and bags. Add your booking code above to have it ready to paste." })),
    svg(icons.next)
  );
}

/** "Yesvantpur Jn (Bengaluru)" reads as "Yesvantpur Jn" where space is short. */
const shortPlace = (name) => String(name || "").replace(/\s*\([^)]*\)\s*$/, "");

/** The time between two legs, by the timetables. Whether it's enough is for the traveller to judge. */
function connectRow(c) {
  const what = { "train>train": "the trains", "flight>flight": "the flights", "flight>train": "landing and the train leaving", "train>flight": "the train getting in and the flight leaving" }[c.kinds];
  return h(
    "li",
    { class: "jn-connect ok", role: "note" },
    h("span", { class: "jn-cn-line", "aria-hidden": "true" }),
    h("span", { class: "jn-cn-text" }, h("b", {}, `${duration(c.minutes * 60000)} in ${c.place}`), h("small", { text: `Between ${what}, by the timetables. Delays on the day change it.` }))
  );
}

/** Changes that are real: not one plane type spelt two ways by two sources. */
const realChanges = (j) => (j.changes || []).filter((c) => !(c.key === "plane" && samePlane(c.from, c.to)));

/** What changed on a trip since you saved it, newest first, as a short timeline. */
function changesSection(j) {
  const list = realChanges(j).reverse().slice(0, 8);
  return h(
    "section",
    { class: "jn-changes", "aria-label": "What changed" },
    h("p", { class: "in-kicker", text: "What changed" }),
    h(
      "ol",
      { class: "jn-ch-list" },
      list.map((c) => h("li", { class: `jn-ch k-${c.key}` }, h("i", { "aria-hidden": "true" }), h("span", { text: describeChange(c, j) }), h("small", { text: ago(c.at) })))
    )
  );
}
const fill = (el, ...kids) => {
  for (const m of el.querySelectorAll(".st-map-card")) m.destroy?.();
  el.replaceChildren(...kids.flat(3).filter((k) => k != null && k !== false));
};
const CLASS_NAMES = { "1A": "AC First Class", "2A": "AC 2 Tier", "3A": "AC 3 Tier", "3E": "AC 3 Economy", EA: "Anubhuti", EC: "Executive Chair", EV: "Vistadome", CC: "AC Chair Car", FC: "First Class", SL: "Sleeper", "2S": "Second Sitting" };
const daysUntil = (iso) => Math.round((Date.parse(`${iso.slice(0, 10)}T00:00:00Z`) - Date.parse(`${today()}T00:00:00Z`)) / 86400000);
const boardDate = boardDay;
const trackLink = (j) => ({ m: "train", no: j.no, d: j.startDate, s: stopOf(j).code });
const PNR_PRIVACY = "Your PNR goes through Track's server to RailYatri's public PNR status, only to read your booking. It isn't logged or stored there, and the booking is kept on this device.";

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

function bookingNews(j, before, after) {
  if (!before) return null;
  const seat = seatFrom(after);
  const where = seat ? `: ${seat.coach} ${seat.seat}` : "";
  if (before.overall !== "confirmed" && after.overall === "confirmed") return `${j.no} on ${shortDay(boardDate(j))} is confirmed${where}`;
  if (before.chart !== "prepared" && after.chart === "prepared") return `Chart prepared for ${j.no}${where}`;
  const a = bookingChip(before)?.text;
  const b = bookingChip(after)?.text;
  return a && b && a !== b ? `${j.no} on ${shortDay(boardDate(j))} moved from ${a} to ${b}` : null;
}

/**
 * Where the times come from, said plainly: checked against two timetables and the ticket, or
 * what didn't line up. Nothing when there's nothing to say.
 */
function timesNote(j) {
  const c = j.timeCheck;
  if (!c) return null;
  const both = c.sources && c.sources.fromDep === "both" && c.sources.toArr === "both";
  let text = null;
  if (c.onlyTicket) text = "Times as on your ticket. The timetable couldn't be reached to check them.";
  else if (c.fromMatch === "arrival") text = `Your ticket shows ${clock(j.fromArr)}, when the train gets to ${j.from.name}. It leaves at ${clock(j.dep)}${both ? ", as both timetables say" : ""}.`;
  else if (c.fromMatch === "neither") text = `Your ticket shows ${c.ticketFrom} at ${j.from.name}, which doesn't match the timetable (${clock(j.dep)}). Check the time on IRCTC.`;
  else if (both) text = "Times checked against two timetables and your ticket.";
  if (c.toMatch === false) text = `${text ? `${text} ` : ""}Your ticket's arrival (${c.ticketTo}) differs from the timetable's.`;
  return text ? h("p", { class: "jn-fine small jn-times-note", text }) : null;
}

/** "B3 · 59 Lower", "RAC 7", "Waitlist 12", from one passenger. */
function passengerLine(p) {
  if (p.coach && p.berth) return [p.coach, [p.berth, p.berthType].filter(Boolean).join(" ")].join(" · ");
  if (p.kind === "waitlist") return p.position ? `Waitlist ${p.position}` : "Waitlisted";
  if (p.kind === "rac") return p.position ? `RAC ${p.position}` : "RAC";
  if (p.kind === "cancelled") return "Cancelled";
  return p.current || "Status not shown";
}
const NUMBERED_COACH = /^[A-Z]{1,2}\d{1,2}$/;
const ordinal = (n) => `${n}${["th", "st", "nd", "rd"][(n % 100 >> 3) ^ 1 && n % 10] || "th"}`;
const KIND_WORD = { confirmed: "Confirmed", rac: "RAC", waitlist: "Waitlist", cancelled: "Cancelled", unknown: "" };

const GENDERS = { F: "Female", M: "Male", T: "Transgender" };
/** "Parth Aggarwal · 27 · Male", from what you added; "Passenger 1" until then. */
const whoLine = (p, t) => (t?.name ? [t.name, t.age, GENDERS[t.gender]].filter(Boolean).join(" · ") : `Passenger ${p.n}`);

/**
 * Who's travelling on the booking: one row each, so a solo trip is one line and a family of six
 * is six. Public PNR status shows seats, not names, so each passenger's name, age and gender can
 * be added by hand (`travellers`, kept by passenger number, so a re-check never overwrites them).
 */
function passengersBlock(b, { travellers = {}, onSave } = {}) {
  const ps = b.passengers || [];
  const row = (p) => {
    const t = travellers[p.n];
    const li = h("li", { class: `jn-pax-row ${p.kind}` });
    const show = () =>
      fill(li, 
        h("span", { class: "jn-pax-n", "aria-hidden": "true", text: String(p.n) }),
        h("span", { class: "jn-pax-who" }, h("b", { text: passengerLine(p) }), h("small", { text: `${whoLine(p, t)}${p.booking ? ` · booked ${p.booking}` : ""}` })),
        KIND_WORD[p.kind] ? h("span", { class: `jn-pax-kind ${p.kind}`, text: KIND_WORD[p.kind] }) : null,
        onSave ? h("button", { type: "button", class: "icon-btn small jn-pax-edit", "aria-label": `${t?.name ? "Edit" : "Add"} details for passenger ${p.n}`, on: { click: edit } }, svg(icons.edit)) : null
      );
    function edit() {
      const id = (k) => `jn-pax-${p.n}-${k}`;
      const name = h("input", { class: "jn-input", id: id("name"), value: t?.name || "", maxLength: 40, autocomplete: "off", placeholder: "Name" });
      const age = h("input", { class: "jn-input", id: id("age"), value: t?.age || "", inputMode: "numeric", maxLength: 3, autocomplete: "off", placeholder: "Age" });
      const gender = h("select", { class: "jn-input", id: id("gender") }, h("option", { value: "", text: "—" }), Object.entries(GENDERS).map(([k, v]) => h("option", { value: k, text: v, selected: t?.gender === k })));
      age.addEventListener("input", () => (age.value = age.value.replace(/\D/g, "").slice(0, 3)));
      const save = () => {
        const next = { name: name.value.trim().replace(/\s+/g, " "), age: age.value ? Number(age.value) : null, gender: gender.value || null };
        onSave(p.n, next.name || next.age || next.gender ? next : null);
      };
      fill(li, 
        h("span", { class: "jn-pax-n", "aria-hidden": "true", text: String(p.n) }),
        h(
          "div",
          { class: "jn-pax-form" },
          h("label", { class: "sr-only", for: id("name"), text: `Passenger ${p.n}'s name` }),
          name,
          h("div", { class: "jn-pax-form-row" }, h("label", { class: "sr-only", for: id("age"), text: "Age" }), age, h("label", { class: "sr-only", for: id("gender"), text: "Gender" }), gender),
          h("div", { class: "jn-pax-form-row" }, h("button", { type: "button", class: "pill-btn", text: "Cancel", on: { click: show } }), h("button", { type: "button", class: "pill-btn primary", text: "Save", on: { click: save } }))
        )
      );
      name.addEventListener("keydown", (e) => e.key === "Enter" && save());
      name.focus();
    }
    show();
    return li;
  };
  return h("ol", { class: `jn-pax${ps.length === 1 ? " solo" : ""}`, "aria-label": `${ps.length} passenger${ps.length > 1 ? "s" : ""}` }, ps.map(row));
}

function pnrError(e) {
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
export async function checkDueBookings(toast, { max = 3 } = {}) {
  if (sweeping || !navigator.onLine) return 0;
  sweeping = true;
  let n = 0;
  try {
    const due = sortedJourneys("upcoming").filter((j) => bookingDue(j) && Date.parse(j.dep) - Date.now() < 30 * 86400000);
    for (const j of due.slice(0, max)) {
      try {
        const news = await checkBooking(j);
        n++;
        if (news) toast(news);
      } catch {
        /* try again next time */
      }
    }
  } finally {
    sweeping = false;
  }
  return n;
}

/**
 * Share a trip: a message with a link that opens this train's live status at your stop, so
 * whoever's picking you up sees when you'll actually arrive.
 */
export function shareTrip(j, toast) {
  const fl = isFlight(j);
  const stop = fl ? j.to : stopOf(j);
  // A short link on Track's own address: https://trackapp.dev/t/20703-11Dec-YPR
  const urlP = Promise.resolve(tripLink({ mode: fl ? "flight" : "train", no: j.no, date: j.startDate, stop: fl ? null : stop.code, board: fl ? null : j.from.code }));
  const text = tripMessage(j);
  const title = fl ? `Flight ${flightNo(j.no)} to ${shortPlace(stop.name)}` : `Train ${j.no} to ${shortPlace(stop.name)}`;
  // Started now, while the tap still counts, so the words are on the clipboard too: some apps
  // keep only the picture when a share has one.
  const copied = copyLater(urlP.then((url) => `${text} ${url}`));
  return urlP.then((url) => sendTrip(j, { title, text, url, copied }, toast, fl ? "Trip link copied. It opens the flight's live status." : "Trip link copied. It opens live status at your stop."));
}

/**
 * The words that go with a shared trip: warm, short, and true to where the trip is. Yours read
 * in the first person; someone else's by their name, never a guessed pronoun.
 */
export function tripMessage(j) {
  const fl = isFlight(j);
  const stop = fl ? j.to : stopOf(j);
  const bd = boardDate(j);
  const d = daysUntil(bd);
  const who = j.for || null;
  const icon = fl ? "✈️" : "🚆";
  const from = shortPlace(j.from.name);
  const to = shortPlace(stop.name);
  const dep = clock(j.dep, tzFrom(j));
  const arr = stop === j.to && j.arr ? clock(j.arr, tzTo(j)) : null;
  const nextDay = arr && dayShift(j.arr, bd, tzTo(j)) > 0 ? " the next day" : "";
  const when = d === 0 ? "today" : d === 1 ? "tomorrow" : `on ${shortDay(bd)}`;
  const ride = fl ? `${flightNo(j.no)}${j.name ? ` (${j.name})` : ""}` : j.name ? `the ${j.name.replace(/^\d+\s*/, "")} (${j.no})` : `train ${j.no}`;
  const sleeper = !["CC", "EC", "2S", "EA", "EV"].includes(j.cls || "");
  const seat = who ? null : fl ? (j.seat ? `Seat ${j.seat}.` : null) : j.coach && j.seat ? `Coach ${j.coach}, ${sleeper ? "berth" : "seat"} ${j.seat}.` : j.coach ? `Coach ${j.coach}.` : null;
  const follow = who ? `Follow ${fl ? "the flight" : "the train"} live:` : "Follow along live:";

  if (isPast(j)) {
    const r = j.result;
    const how = r && Number.isFinite(r.arrDelay) ? (Math.abs(r.arrDelay) < LATE_FROM ? ", right on time" : r.arrDelay > 0 ? `, ${fmtMin(r.arrDelay)} late` : `, ${fmtMin(-r.arrDelay)} early`) : "";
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
function tripPass(j) {
  const fl = isFlight(j);
  const stop = fl ? j.to : stopOf(j);
  const bd = boardDate(j);
  const r = j.result;
  const d = daysUntil(bd);
  const stage = tripStage(j);
  const status = isPast(j)
    ? (r && resultChip(r)) || { cls: "info", text: "Past trip" }
    : stage === "arrived"
      ? (r && resultChip(r)) || { cls: "ok", text: fl ? "Landed" : "Arrived" }
      : stage === "onway"
        ? { cls: "ok", text: "On its way" }
        : stage === "unreported"
          ? { cls: "info", text: "Arrival not reported" }
          : { cls: "info", text: d <= 0 ? "Today" : d === 1 ? "Tomorrow" : `In ${d} days` };
  const mins = tripMin(j);
  const sleeper = !["CC", "EC", "2S", "EA", "EV"].includes(j.cls || "");
  return {
    mode: fl ? "flight" : "train",
    kicker: fl ? `Flight ${flightNo(j.no)}` : `Train ${j.no}`,
    subtitle: j.name || "",
    fromCode: j.from.code,
    fromName: shortPlace(j.from.name),
    fromTime: j.noTimes ? "\u00a0" : clock(j.dep, tzFrom(j)),
    toCode: stop.code,
    toName: shortPlace(stop.name),
    toTime: j.noTimes ? "\u00a0" : stop === j.to && j.arr ? clock(j.arr, tzTo(j)) : "",
    fraction: isPast(j) ? 1 : 0,
    status,
    fields: fl
      ? [{ label: "Seat", value: j.seat }, { label: "Plane", value: j.aircraft ? j.aircraft.replace(/^(Airbus|Boeing|ATR|Embraer|Bombardier)\s+/i, "") : null }]
      : [{ label: "Coach", value: j.coach }, { label: sleeper ? "Berth" : "Seat", value: j.seat }, { label: "Class", value: j.cls }],
    now: [mins > 0 ? `${duration(mins * 60000)} ${fl ? "gate to gate" : "on the move"}` : null, j.km ? `${Math.round(j.km).toLocaleString("en-IN")} km` : null, r && Number.isFinite(r.depDelay) && Math.abs(r.depDelay) >= 5 ? `left ${fmtMin(Math.abs(r.depDelay))} ${r.depDelay > 0 ? "late" : "early"}` : null].filter(Boolean).join(" · "),
    day: withYear(bd),
    who: j.for || null,
    mine: !j.for,
    photo: j.for ? personPhoto(j.for) : myPhoto(),
    updated: "",
  };
}

/** Share a trip with its picture where the phone can; else the words and link, or a copy. */
async function sendTrip(j, { title, text, url, copied: wordsCopied }, toast, copied) {
  let file = null;
  try {
    const { renderShareImage } = await import("./share-card.js");
    const blob = await renderShareImage(tripPass(j));
    if (blob) file = new File([blob], `${isFlight(j) ? "flight" : "train"}-${j.no}.png`, { type: "image/png" });
  } catch {
    /* the words and link still go */
  }
  try {
    if (file && navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], title, text: `${text} ${url}` });
      if (await wordsCopied) toast("Sent. The message is on your clipboard too, if the app only took the picture.");
      return;
    }
    if (navigator.share) return void (await navigator.share({ title, text, url }));
  } catch (e) {
    if (e.name === "AbortError") return;
  }
  try {
    await navigator.clipboard.writeText(`${text} ${url}`);
    toast(copied);
  } catch {
    toast("Couldn't share the trip");
  }
}

/** Chart and overall state, with when it was checked. */
function bookingHead(b) {
  const chip = bookingChip(b);
  const chart = b.chart === "prepared" ? "Chart prepared" : b.chart === "not_prepared" ? "Chart not prepared yet" : null;
  return h(
    "p",
    { class: "jn-bk-head" },
    ...[chip ? h("span", { class: `chip ${chip.cls}`, text: chip.text }) : null, chart ? h("span", { class: "jn-bk-chart", text: chart }) : null, b.checkedAt ? h("small", { text: `Checked ${ago(b.checkedAt)}` }) : null].filter(Boolean)
  );
}

/** How it went, as a chip: "42 min late", "On time", "5 min early". */
function resultChip(r) {
  if (!r || !Number.isFinite(r.arrDelay)) return null;
  // The same words as the trip page: under 5 minutes either way is on time
  if (r.arrDelay >= LATE_FROM) return { cls: "late", text: `${fmtMin(r.arrDelay)} late` };
  if (r.arrDelay <= -LATE_FROM) return { cls: "early", text: `${fmtMin(-r.arrDelay)} early` };
  return { cls: "ok", text: "On time" };
}

/** When it is, in words: "Live now", "Today", "Tomorrow", "In 5 days". */
function whenChip(j) {
  const stage = tripStage(j);
  if (stage === "unreported") return { cls: "info", text: "Not reported" };
  if (stage === "onway") return { cls: "accent live", text: "On its way" };
  if (stage === "arrived") return { cls: "ok", text: isFlight(j) ? "Landed" : "Arrived" };
  const d = daysUntil(boardDate(j));
  if (d <= 0) return { cls: "accent", text: "Today" };
  if (d === 1) return { cls: "info", text: "Tomorrow" };
  return { cls: "quiet", text: d < 30 ? `In ${d} days` : shortDay(boardDate(j)) };
}

/** The day a moment falls on in India, "Sat 14 Nov", so each end of a trip says its own date. */
const dayOf = (iso) => shortDay(boardDay({ dep: iso }));
/** A long date, with its year when it isn't this one: "Saturday 14 November 2020". */
const withYear = (d) => (d.slice(0, 4) === todayIn(IST).slice(0, 4) ? longDate(d) : `${longDate(d)} ${d.slice(0, 4)}`);
/** The timetable's journey time, in minutes. */
const tripMin = (j) => (j.noTimes ? null : j.schedMin) ?? Math.round((Date.parse(j.arr) - Date.parse(j.dep)) / 60000);

const seatText = (j) => (isFlight(j) ? [j.seat ? `Seat ${j.seat}` : null, j.bookingCode ? `Booking ${j.bookingCode}` : null] : [j.cls, j.coach, j.seat]).filter(Boolean).join(" · ");
/** "6E 6254" from "6E6254". */
/** A trip's own time zones: a flight's airports, India for trains. */
const tzFrom = (j) => (isFlight(j) && j.depTz) || IST;
const tzTo = (j) => (isFlight(j) && j.arrTz) || IST;

/** Why a past flight doesn't show how it went. */
const PAST_NOTE = (j) =>
  daysUntil(j.startDate) < -360 ? " Flight records go back about a year, so how it went isn't known." : j.pastAt ? " Track looked, and found no record of how it went." : " Track is looking for how it went.";

/* ================================================================== */
/* The list                                                            */
/* ================================================================== */

export function createJourneysView({ root, navigate, toast, sheets }) {
  let filter = "upcoming";
  let whose = null; // null everyone, "" yours, or a name

  function card(j, i) {
    // Got in (or past): the card shows how it really went
    const past = isPast(j) || tripStage(j) === "arrived";
    const r = j.result;
    // A past trip that left but was never reported getting in says so (not "on time")
    const chip = past ? resultChip(r) || (r?.depActual && !r.arrActual ? { cls: "info", text: "Arrival not reported" } : null) : whenChip(j);
    const dep = (past && r?.depActual) || j.dep;
    const arr = (past && r?.arrActual) || j.arr;
    const bd = boardDate(j);
    // The day you board, at the station or airport you board at (a 1 AM London flight is that day in London)
    const [wd, dd, mm] = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: tzFrom(j) })
      .formatToParts(new Date(j.dep))
      .filter((p) => p.type !== "literal")
      .map((p) => p.value);
    // A booking still on the waitlist or RAC says so on the card; a confirmed one just shows its seat.
    const bk = !past ? bookingChip(j.booking) : null;
    const bkChip = bk && bk.cls !== "ok" ? bk : null;
    const pax = j.booking?.passengers?.length || 0;
    const seatLine = [seatText(j), pax > 1 ? `${pax} travellers` : null].filter(Boolean).join(" · ");
    const fl = isFlight(j);
    const spoken = `${fl ? `Flight ${flightNo(j.no)}` : j.no} ${j.name}, ${longDate(bd)}. ${j.noTimes ? `${j.from.name} to ${j.to.name}` : `${j.from.name} at ${clock(dep, tzFrom(j))} to ${j.to.name} at ${clock(arr, tzTo(j))}`}.${chip ? ` ${chip.text}.` : ""}${bkChip ? ` Booking ${bkChip.text}.` : ""}${seatLine ? ` ${seatLine}.` : ""} ${isTrackable(j) && !past ? "Opens live status." : "Opens details."} Press Delete to remove it.`;

    const face = h(
      "button",
      { type: "button", class: `jcard${past ? " past" : ""}`, "aria-label": spoken, "data-id": j.id },
      h("span", { class: "jc-date", "aria-hidden": "true" }, h("small", { text: wd }), h("b", { text: dd }), h("small", { text: mm })),
      h(
        "span",
        { class: "jc-body", "aria-hidden": "true" },
        h("span", { class: "jc-top" }, h("span", { class: `jc-for${j.for ? "" : " mine"}` }, avatar(j.for || null, { size: "xs", label: false }), j.for ? `${j.for}'s trip` : "Your trip"), chip ? h("span", { class: `chip ${chip.cls}`, text: chip.text }) : null),
        h("span", { class: "jc-route", text: `${shortPlace(j.from.name)} to ${shortPlace(j.to.name)}` }),
        j.noTimes ? h("span", { class: "jc-times" }, h("span", { text: j.from.code }), h("i", { text: "→" }), h("span", { text: j.to.code })) : h("span", { class: "jc-times" }, timeNode(dep, tzFrom(j)), h("i", { text: "→" }), timeNode(arr, tzTo(j), { shift: Math.max(0, dayShift(arr, bd, tzTo(j))) })),
        h("span", { class: "jc-train" }, fl ? airlineMark(j.no, "s", j.startDate) : svg(icons.trainFront), h("span", { class: "tn", text: fl ? flightNo(j.no) : j.no }), ` ${j.name}`),
        h(
          "span",
          { class: "jc-meta" },
          // A past trip shows its real times, so its real length too (the timetable's goes with planned times)
          tripFacts({ km: j.noTimes ? j.km : null, ms: past && r?.travelMin > 0 ? r.travelMin * 60000 : tripMin(j) > 0 ? tripMin(j) * 60000 : null, overnight: dayShift(arr, bd, tzTo(j)) > 0 }),
          bkChip ? h("span", { class: `chip small ${bkChip.cls}`, text: bkChip.text }) : null,
          seatLine ? h("span", {}, svg(icons.seat), seatLine) : null,
          j.notes ? h("span", { class: "jc-note" }, svg(icons.note), j.notes) : null
        )
      )
    );
    const del = h("button", { type: "button", class: "jcard-del", tabindex: "-1", "aria-label": `Delete ${j.no} on ${longDate(bd)}` }, svg(icons.trash), h("span", { text: "Delete" }));
    const li = h("li", { class: "jcard-wrap", vars: { "--i": String(i) } }, del, face);
    del.addEventListener("click", () => remove(j, li));
    face.addEventListener("click", (e) => {
      if (li.dataset.swiped) return void (delete li.dataset.swiped, e.preventDefault());
      if (li.classList.contains("open")) return close(li);
      sheets.openDetail(j.id); // live status opens inside, so the booking stays one place
    });
    swipeToDelete(li, face, () => remove(j, li));
    // The keyboard's way to the same thing: Delete (or Backspace) on a card, with Undo
    face.addEventListener("keydown", (e) => {
      if (e.key === "Delete" || e.key === "Backspace") (e.preventDefault(), remove(j, li));
    });
    return li;
  }

  function close(li) {
    li.classList.remove("open");
    li.querySelector(".jcard").style.transform = "";
    li.querySelector(".jcard-del").tabIndex = -1;
  }

  /** Delete, folding the row away, with Undo in the toast. */
  function remove(j, li) {
    const undo = removeJourney(j.id);
    if (!undo) return toast("Couldn't delete it: this phone's storage refused the change.");
    const done = () => paint();
    if (prefersReducedMotion() || !li) done();
    else {
      li.style.height = `${li.offsetHeight}px`;
      li.classList.add("going");
      requestAnimationFrame(() => (li.style.height = "0px"));
      setTimeout(done, 320);
    }
    toast(`Deleted ${j.no} on ${shortDay(boardDate(j))}`, { label: "Undo", run: () => (undo(), paint()) });
  }

  function paint() {
    const all = loadJourneys();
    const counts = { upcoming: sortedJourneys("upcoming").length, past: sortedJourneys("past").length, all: all.length };
    const names = [...new Map(all.filter((j) => j.for).map((j) => [j.for.toLowerCase(), j.for])).values()];
    if (whose && !names.some((n) => n.toLowerCase() === whose.toLowerCase())) whose = null;
    const mineOrTheirs = (j) => whose === null || (whose === "" ? !j.for : (j.for || "").toLowerCase() === whose.toLowerCase());
    const list = sortedJourneys(filter).filter(mineOrTheirs);
    const tabs = h(
      "div",
      { class: "segmented three jn-tabs", role: "radiogroup", "aria-label": "Show trips" },
      [
        ["upcoming", "Upcoming"],
        ["past", "Past"],
        ["all", "All"],
      ].map(([k, label]) =>
        h(
          "button",
          { type: "button", role: "radio", "aria-checked": String(filter === k), on: { click: () => ((filter = k), paint()) } },
          label,
          counts[k] ? h("small", { class: "jn-count", text: String(counts[k]) }) : null
        )
      )
    );

    // Whose trips: yours, or one person's. Only when you follow someone.
    const whoChip = (value, label, face) =>
      h("button", { type: "button", class: `who-chip${whose === value ? " on" : ""}`, "aria-pressed": String(whose === value), on: { click: () => ((whose = whose === value ? null : value), paint()) } }, face, h("span", { class: "pill-label", text: label }));
    const whoRow = names.length
      ? h("div", { class: "who-chips", role: "group", "aria-label": "Whose trips" }, whoChip(null, "Everyone", null), whoChip("", "Mine", avatar(null, { size: "xs", label: false })), names.map((n) => whoChip(n, n, avatar(n, { size: "xs", label: false }))))
      : null;
    const nodes = [tabs, whoRow];
    if (filter === "past" && counts.past) {
      // The numbers for whoever the filter shows, in one line: the trips are what this list is for, the full count is on You
      const scope = whose == null ? (names.length ? "Everyone's past trips" : "Your past trips") : whose === "" ? "Your past trips" : `${whose}'s past trips`;
      nodes.push(statsLine(pastStats(mineOrTheirs), { title: scope }));
    }

    // Old boarding passes become past trips, a scan each
    if (filter === "past" && !whose)
      nodes.push(h("button", { type: "button", class: "wl-way jn-old-pass", on: { click: () => openAddPass({ toast, onSaved: paint, old: true }) } }, h("span", { class: "wl-way-ic" }, svg(icons.ticket)), h("span", {}, h("b", { text: "Add old boarding passes" }), h("small", { text: "Scan a card and it becomes a trip" }))));
    if (!list.length) {
      const msg = {
        upcoming: ["No upcoming trips", "Add your next train or flight to keep its date, seat and booking in one place, a tap away from live status."],
        past: ["No past trips yet", "Once a trip is over it moves here, with how it actually went: when you left, when you arrived, and the delay."],
        all: ["No trips yet", "Add a train or a flight to keep its date, seat and booking in one place."],
      }[filter];
      nodes.push(
        h(
          "div",
          { class: "empty compact jn-empty" },
          h("span", { class: "err-icon" }, svg(icons.calendar)),
          h("h2", { class: "display", text: msg[0] }),
          h("p", { text: msg[1] }),
          filter !== "past" ? h("button", { type: "button", class: "cta", on: { click: () => sheets.openAdd() } }, svg(icons.plus), "Add a trip") : null
        )
      );
    } else {
      // Grouped by month, the way a diary reads.
      const groups = new Map();
      for (const j of list) {
        const k = new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: tzFrom(j) }).format(new Date(j.dep));
        if (!groups.has(k)) groups.set(k, []);
        groups.get(k).push(j);
      }
      let i = 0;
      for (const [month, items] of groups) {
        // Two legs at the same place on the same day: show the connection between them
        const rows = [];
        items.forEach((j, k) => {
          const prev = items[k - 1];
          const c = prev && !isPast(j) && (connection(prev, j) || connection(j, prev));
          if (c) rows.push(connectRow(c));
          rows.push(card(j, i++));
        });
        nodes.push(h("h2", { class: "jn-month", text: month }), h("ol", { class: "jn-list", "aria-label": month }, rows));
      }
      nodes.push(h("p", { class: "jn-hint", text: "Swipe a trip left to delete it, or open it for more." }));
    }
    const kb = Math.max(1, Math.round(journeysSize() / 1024));
    nodes.push(
      h(
        "p",
        { class: "jn-device" },
        svg(icons.info),
        `Kept only on this device (${all.length ? `${kb} KB` : "nothing yet"}). A PNR leaves it only when you ask for its status, to look up the booking.`
      )
    );
    root.replaceChildren(...nodes.filter(Boolean));
  }

  // Tapping anywhere else closes a row left half-swiped open.
  document.addEventListener("pointerdown", (e) => {
    for (const li of root.querySelectorAll(".jcard-wrap.open")) if (!li.contains(e.target)) close(li);
  });

  return {
    open(f) {
      if (f) filter = f;
      paint();
      checkDueBookings(toast).then((n) => n && !root.closest("[hidden]") && paint());
    },
    paint,
  };
}

/**
 * Swipe left on a row: it follows your finger; let go past halfway and it's deleted, or past
 * a short distance and it stays open on its Delete button. Vertical scrolling is untouched.
 */
function swipeToDelete(li, face, onDelete) {
  let x0 = 0;
  let y0 = 0;
  let dx = 0;
  let dragging = false;
  let decided = false;
  let id = null;
  const OPEN = 96;

  face.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    x0 = e.clientX;
    y0 = e.clientY;
    dx = 0;
    dragging = true;
    decided = false;
    id = e.pointerId;
  });
  face.addEventListener("pointermove", (e) => {
    if (!dragging || e.pointerId !== id) return;
    const mx = e.clientX - x0;
    const my = e.clientY - y0;
    if (!decided) {
      if (Math.abs(mx) < 8 && Math.abs(my) < 8) return;
      decided = true;
      if (Math.abs(my) > Math.abs(mx)) return void (dragging = false); // a scroll, not a swipe
      face.setPointerCapture(id);
      li.classList.add("dragging");
    }
    const base = li.classList.contains("open") ? -OPEN : 0;
    dx = Math.min(0, base + mx);
    // a little resistance past the button, like a native list
    const shown = dx < -OPEN ? -OPEN + (dx + OPEN) * 0.6 : dx;
    face.style.transform = `translateX(${shown}px)`;
  });
  const end = () => {
    if (!dragging) return;
    dragging = false;
    li.classList.remove("dragging");
    if (!decided) return;
    li.dataset.swiped = "1";
    const w = face.offsetWidth;
    if (dx < -w * 0.5) {
      face.style.transform = `translateX(${-w}px)`;
      onDelete();
    } else if (dx < -OPEN * 0.55) {
      li.classList.add("open");
      face.style.transform = `translateX(${-OPEN}px)`;
      li.querySelector(".jcard-del").tabIndex = 0;
    } else {
      li.classList.remove("open");
      face.style.transform = "";
    }
    setTimeout(() => delete li.dataset.swiped, 50);
  };
  face.addEventListener("pointerup", end);
  face.addEventListener("pointercancel", end);
  // Keyboard: Delete or Backspace on a focused journey.
  face.addEventListener("keydown", (e) => {
    if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      onDelete();
    }
  });
}



/** Whose trip this is, with their face: yours or someone you follow. Photos are set in You. */
function tripWhoLine(j) {
  return h("div", { class: `jn-for-line${j.for ? "" : " mine"}` }, avatar(j.for || null, { size: "s", label: false }), h("span", { text: j.for ? `${j.for}'s trip` : "Your trip" }));
}

/* ---------------- a past trip, station by station ---------------- */

// The same colour rule as every chip (util.js delayTone); early arrivals read as on time here
const lateCls = (d) => ({ early: "ok" })[delayTone(d)] || delayTone(d) || "";
const lateText = (d) => (!Number.isFinite(d) ? "No report" : Math.abs(d) < LATE_FROM ? "On time" : `${fmtMin(Math.abs(d))} ${d > 0 ? "late" : "early"}`);

/** How the delay grew or shrank along the way: one small line, a dot per halt. */
function delayLine(st) {
  const pts = st.map((x, i) => [i, Number.isFinite(x.d) ? x.d : null]).filter(([, d]) => d != null);
  if (pts.length < 2) return null;
  const W = 300, H = 64, P = 6;
  const max = Math.max(15, ...pts.map(([, d]) => d));
  const min = Math.min(0, ...pts.map(([, d]) => d));
  const x = (i) => P + (i / Math.max(1, st.length - 1)) * (W - 2 * P);
  const y = (d) => P + (1 - (d - min) / (max - min || 1)) * (H - 2 * P);
  const line = pts.map(([i, d], n) => `${n ? "L" : "M"}${x(i).toFixed(1)} ${y(d).toFixed(1)}`).join("");
  const dots = pts.map(([i, d]) => `<circle class="${lateCls(d)}" cx="${x(i).toFixed(1)}" cy="${y(d).toFixed(1)}" r="3.2"/>`).join("");
  const zero = `<line x1="${P}" x2="${W - P}" y1="${y(0).toFixed(1)}" y2="${y(0).toFixed(1)}"/>`;
  const worst = pts.reduce((a, b) => (b[1] > a[1] ? b : a));
  return h(
    "figure",
    { class: "run-chart" },
    svg(`<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Delay at each halt, at most ${worst[1]} minutes">${zero}<path d="${line}"/>${dots}</svg>`),
    h("figcaption", {}, h("span", { text: "Delay at each halt" }), h("span", { text: worst[1] >= 5 ? `Most late: ${fmtMin(worst[1])} at ${st[worst[0]].n}` : "On time all the way" }))
  );
}

/** Every halt you passed, with when it was due, when it came, and the platform. */
function runTimeline(r) {
  const st = r?.stations;
  if (!Array.isArray(st) || st.length < 2) return h("p", { class: "jn-fine", text: "Station-by-station times are kept for trips recorded from now on." });
  const rows = st.map((x, i) => {
    const sched = x.sa || x.sd;
    const actual = x.aa || x.ad;
    const end = i === 0 ? "Boarded" : i === st.length - 1 ? "Got off" : null;
    return h(
      "li",
      { class: `run-stop ${lateCls(x.d)}${end ? " end" : ""}` },
      h("i", { "aria-hidden": "true" }),
      h(
        "span",
        { class: "run-name" },
        h("b", { text: x.n }),
        h("small", { text: [x.c, end, x.pf ? `PF ${x.pf}` : null, x.sa && x.sd && i > 0 && i < st.length - 1 ? `${Math.round((Date.parse(x.sd) - Date.parse(x.sa)) / 60000)} min halt` : null].filter(Boolean).join(" · ") })
      ),
      h(
        "span",
        { class: "run-time" },
        actual ? timeNode(actual) : sched ? timeNode(sched) : "--:--",
        h("small", { class: `run-late ${lateCls(x.d)}`, text: actual && sched && Math.abs((Date.parse(actual) - Date.parse(sched)) / 60000) >= 5 ? `${lateText(x.d)} · due ${clock(sched)}` : lateText(x.d) })
      )
    );
  });
  // How the delay moved along the way is the run's picture: always shown; the list folds under it
  const chart = delayLine(st);
  return [
    chart ? h("div", { class: "card st-card st-delay" }, chart) : null,
    h(
      "details",
      { class: "run-detail" },
      h("summary", {}, h("span", {}, h("b", { text: "Station by station" }), h("small", { text: `${st.length} halts, as they were reported` })), svg(icons.next)),
      h("ol", { class: "run-stops" }, rows)
    ),
  ];
}

const STEP_NAMES = { out: "Left the gate", off: "Took off", on: "Landed", in: "At the gate" };
/** A past flight, minute by minute: gate out, take-off, landing, gate in. */
function flightSteps(r, j, tzOf) {
  const steps = (r?.steps || []).filter((x) => x.a || x.s);
  if (steps.length < 2) return null;
  return h(
    "details",
    { class: "run-detail" },
    h("summary", {}, h("span", {}, h("b", { text: "Minute by minute" }), h("small", { text: "Gate, take-off, landing, gate" })), svg(icons.next)),
    h(
      "ol",
      { class: "run-stops" },
      steps.map((x) => {
        const d = x.a && x.s ? Math.round((Date.parse(x.a) - Date.parse(x.s)) / 60000) : null;
        const tz = tzOf(x.k);
        return h(
          "li",
          { class: `run-stop ${lateCls(d)}` },
          h("i", { "aria-hidden": "true" }),
          h("span", { class: "run-name" }, h("b", { text: STEP_NAMES[x.k] }), h("small", { text: x.k === "out" || x.k === "off" ? j.from.code : j.to.code })),
          h("span", { class: "run-time" }, timeNode(x.a || x.s, tz), h("small", { class: `run-late ${lateCls(d)}`, text: x.a ? (d != null && Math.abs(d) >= 5 ? `${lateText(d)} · planned ${clock(x.s, tz)}` : d != null ? "On time" : "Reported") : "Planned" }))
        );
      })
    )
  );
}

/* ================================================================== */
/* Sheets: details, and add or edit                                    */
/* ================================================================== */

export function createJourneySheets({ navigate, toast, onSaved, mountLive }) {
  const detail = sheet("journey-detail");
  const add = sheet("journey-add");

  function sheet(id) {
    const titleId = `${id}-title`;
    const body = h("div", { class: "jn-sheet-body" });
    const title = h("h2", { class: "display", id: titleId });
    const closeBtn = h("button", { type: "button", class: "icon-btn", "aria-label": "Close" }, svg(icons.close));
    const d = h(
      "dialog",
      { class: "sheet jn-sheet", id, "aria-labelledby": titleId },
      h("div", { class: "sheet-inner" }, h("span", { class: "sheet-grab", "aria-hidden": "true" }), h("div", { class: "sheet-head" }, title, closeBtn), body)
    );
    closeBtn.addEventListener("click", () => d.close());
    closeOnBackdrop(d);
    document.body.append(d);
    return { d, title, body };
  }

  /* ---------------- details ---------------- */

  function openDetail(jid, { focus = null } = {}) {
    const j = journeyById(jid);
    if (!j) return;
    if (isFlight(j)) return openFlightDetail(j);
    const past = isPast(j);
    const r = j.result;
    const bd = boardDate(j);
    detail.title.textContent = `${j.from.code} to ${j.to.code}`;
    const row = (label, value, sub) => h("div", { class: "jn-row" }, h("span", { text: label }), h("span", {}, value, sub ? h("small", { text: sub }) : null));
    const leg = (side) => {
      const s = side === "from" ? j.from : j.to;
      const sched = side === "from" ? j.dep : j.arr;
      const actual = past && r ? (side === "from" ? r.depActual : r.arrActual) : null;
      const delay = r ? (side === "from" ? r.depDelay : r.arrDelay) : null;
      const pf = r ? (side === "from" ? r.fromPf : r.toPf) : side === "from" && j.booking?.platform ? `${j.booking.platform} (tentative)` : null;
      const shift = Math.max(0, dayShift(actual || sched, bd));
      return h(
        "div",
        { class: "jn-leg" },
        h("span", { class: "jn-leg-dot", "aria-hidden": "true" }),
        h(
          "div",
          {},
          h("p", { class: "jn-leg-place" }, h("b", { text: s.name }), h("span", { class: "tc-code", text: s.code })),
          h("p", { class: "jn-leg-sub", text: [side === "from" ? "Board" : stopOf(j) !== j.to ? `Ticket's stop · you're getting off at ${stopOf(j).name}` : "Get off", pf ? `PF ${pf}` : null].filter(Boolean).join(" · ") }),
          // The train is at your station before it leaves: say when it gets in, and the halt.
          side === "from" && !actual && j.fromArr && j.fromArr !== j.dep
            ? h("p", { class: "jn-leg-sub", text: `Arrives ${clock(j.fromArr)}, ${Math.round((Date.parse(j.dep) - Date.parse(j.fromArr)) / 60000)} min halt` })
            : null
        ),
        h(
          "div",
          { class: "jn-leg-time" },
          timeNode(actual || sched, IST, { shift }),
          h("small", { class: "jn-leg-day", text: dayOf(actual || sched) }),
          actual && Number.isFinite(delay) && Math.abs(delay) >= 3 ? h("small", { text: `planned ${clock(sched)}` }) : null
        )
      );
    };

    const nodes = [
      h("p", { class: "jn-sub" }, h("b", { text: `${j.no} ${j.name}` }), h("span", { text: longDate(bd) })),
      tripWhoLine(j),
      h(
        "div",
        { class: "jn-legs" },
        leg("from"),
        tripMin(j) > 0 ? h("p", { class: "jn-leg-dur" }, svg(icons.clock), `${duration(tripMin(j) * 60000)} journey`) : null,
        leg("to")
      ),
      timesNote(j),
    ];

    if (past) {
      if (r && (r.depActual || r.arrActual)) {
        const chip = resultChip(r);
        const diff = r.travelMin != null && r.schedMin != null ? r.travelMin - r.schedMin : null;
        const tiles = [
          chip ? ["Arrived", chip.text, r.arrActual ? `at ${clock(r.arrActual)}${r.arrByYou ? ", as you told Track" : ""}` : null, chip.cls] : null,
          r.travelMin != null ? ["On board", duration(r.travelMin * 60000), diff == null ? null : Math.abs(diff) < LATE_FROM ? "as the timetable says" : `${fmtMin(Math.abs(diff))} ${diff > 0 ? "longer" : "shorter"} than the timetable's ${duration(r.schedMin * 60000)}`] : null,
          Number.isFinite(r.depDelay) ? ["Left", Math.abs(r.depDelay) < LATE_FROM ? "On time" : `${fmtMin(Math.abs(r.depDelay))} ${r.depDelay > 0 ? "late" : "early"}`, r.depActual ? `at ${clock(r.depActual)}` : null] : null,
          r.km ? ["Distance", `${r.km.toLocaleString("en-IN")} km`, r.travelMin ? `${Math.round((r.km / r.travelMin) * 60)} km/h on average` : null] : null,
        ].filter(Boolean);
        nodes.push(
          h("p", { class: "sheet-label", text: "How it went" }),
          h("div", { class: "jn-tiles" }, tiles.map(([l, v, s, cls]) => h("div", { class: `jn-tile${cls ? ` ${cls}` : ""}` }, h("span", { text: l }), h("strong", { text: v }), s ? h("small", { text: s }) : null))),
          !r.complete ? h("p", { class: "jn-fine", text: r.arrActual ? "Recorded while the trip was on." : "Recorded while the trip was on. The railway never reported it getting in." }) : null,
          // Not reported in: you can say how it ended, while the run can still be opened
          !r.arrActual && r.depActual && isTrackable(j) && !isFlight(j)
            ? h("button", { type: "button", class: "ended-go in-sheet", on: { click: () => (detail.d.close(), navigate({ m: "train", no: j.no, d: j.startDate, s: j.stopOverride?.code || j.to.code })) } }, j.for ? `Did ${j.for} reach ${stopOf(j).name}? Tell Track` : `Did you reach ${stopOf(j).name}? Tell Track`, svg(icons.next))
            : null,
          runTimeline(r)
        );
        nodes.push(...trainStory(j));
      } else {
        const late = j.createdAt && Date.parse(j.createdAt) - Date.parse(j.dep) > 3 * 864e5;
        nodes.push(h("p", { class: "jn-fine", text: late ? "You added this trip after it ran. Live records go back 3 days, so how it ran isn't known; the times above are the timetable's." : "We couldn't record how this trip ran. Track keeps a record when it can still see the run, up to 3 days after it starts. Open it in the app during or soon after your trip next time." }));
      }
    } else {
      const d = daysUntil(bd);
      nodes.push(
        h(
          "p",
          { class: "jn-when" },
          svg(icons.clock),
          tripStage(j) === "onway" ? "On its way now." : isTrackable(j) ? "Live status is ready." : `Live status opens ${j.startDate === bd ? "on the day" : `on ${shortDay(j.startDate)}, when its run starts`}.`,
          d > 0 ? ` That's ${d === 1 ? "tomorrow" : `in ${d} days`}.` : ""
        )
      );
    }

    nodes.push(h("p", { class: "sheet-label", text: j.for ? `${j.for}'s booking` : "Your booking" }));
    const checkNow = async (btn) => {
      btn.disabled = true;
      btn.classList.add("spinning");
      try {
        const news = await checkBooking(journeyById(j.id) || j, { fresh: true });
        toast(news || "Booking status is up to date");
      } catch (e) {
        toast(pnrError(e));
      }
      if (detail.d.open && detail.d.dataset.id === j.id) openDetail(j.id);
      onSaved?.();
    };
    if (j.booking) {
      nodes.push(
        h(
          "div",
          { class: "jn-bk" },
          bookingHead(j.booking),
          passengersBlock(j.booking, {
            travellers: j.travellers || {},
            onSave: (n, t) => {
              const all = { ...(j.travellers || {}) };
              if (t) all[n] = t;
              else delete all[n];
              updateJourney(j.id, { travellers: all });
              openDetail(j.id);
            },
          }),
          !past && j.pnr
            ? h("button", { type: "button", class: "pill-btn jn-bk-refresh", on: { click: (e) => checkNow(e.currentTarget) } }, svg(icons.refresh), "Check again")
            : null
        )
      );
    } else if (j.pnr && !past) {
      nodes.push(
        h(
          "div",
          { class: "jn-bk empty" },
          h("p", { class: "jn-fine", text: "See whether it's confirmed, your coach and berth, and the chart, from your PNR." }),
          h("button", { type: "button", class: "pill-btn jn-bk-refresh", on: { click: (e) => checkNow(e.currentTarget) } }, svg(icons.ticket), "Get booking status"),
          h("p", { class: "jn-fine small", text: PNR_PRIVACY })
        )
      );
    }
    if (!past) nodes.push(platformGuide(j));
    const pnr = j.pnr
      ? h(
          "button",
          {
            type: "button",
            class: "jn-copy",
            "aria-label": `Copy PNR ${j.pnr.split("").join(" ")}`,
            on: {
              click: async () => {
                try {
                  await navigator.clipboard.writeText(j.pnr);
                  toast("PNR copied");
                } catch {
                  toast("Couldn't copy the PNR");
                }
              },
            },
          },
          h("span", { class: "tn pill-label", text: j.pnr.replace(/(\d{3})(\d{3})(\d{4})/, "$1 $2 $3") }),
          svg(icons.copy)
        )
      : h("span", { class: "jn-none", text: "Not added" });
    nodes.push(
      h(
        "div",
        { class: "jn-rows" },
        row("Class", j.cls ? `${j.cls}` : h("span", { class: "jn-none", text: "Not added" }), j.cls ? CLASS_NAMES[j.cls] : null),
        row("Coach and seat", j.coach || j.seat ? [j.coach, j.seat].filter(Boolean).join(" · ") : h("span", { class: "jn-none", text: "Not added" })),
        row("PNR", pnr),
        j.notes ? row("Notes", j.notes) : null
      )
    );

    if (realChanges(j).length) nodes.push(changesSection(j));
    if (!past) nodes.push(knowBefore(j));
    if (!past && isTrackable(j) && mountLive) nodes.push(liveSection(j));
    const actions = [];
    actions.push(h("button", { type: "button", class: "cta secondary", on: { click: () => shareTrip(j, toast) } }, svg(icons.share), "Share trip"));
    if (!past) actions.push(h("button", { type: "button", class: "cta secondary", on: { click: () => downloadIcs(j) } }, svg(icons.calendar), "Add to calendar"));
    actions.push(h("button", { type: "button", class: "cta secondary", on: { click: () => (detail.d.close(), openEdit(j.id)) } }, svg(icons.edit), "Edit details"));
    actions.push(
      h(
        "button",
        {
          type: "button",
          class: "jn-delete",
          on: {
            click: () => {
              const undo = removeJourney(j.id);
              if (!undo) return toast("Couldn't delete it: this phone's storage refused the change.");
              detail.d.close();
              toast(`Deleted ${j.no} on ${shortDay(bd)}`, { label: "Undo", run: () => (undo(), onSaved?.()) });
              onSaved?.();
            },
          },
        },
        svg(icons.trash),
        "Delete trip"
      )
    );
    nodes.push(h("div", { class: "jn-actions" }, actions));
    fill(detail.body, nodes);
    detail.d.dataset.id = j.id;
    if (!detail.d.open) detail.d.showModal();
    if (focus === "platform") requestAnimationFrame(() => detail.body.querySelector(".jn-plat")?.scrollIntoView({ block: "start", behavior: prefersReducedMotion() ? "instant" : "smooth" }));

    // A linked booking that's due a look is checked quietly while you read.
    if (bookingDue(j) && !checking.has(j.id)) {
      checking.add(j.id);
      checkBooking(j)
        .then((news) => {
          if (news) toast(news);
          if (detail.d.open && detail.d.dataset.id === j.id) openDetail(j.id);
          onSaved?.();
        })
        .catch(() => {})
        .finally(() => checking.delete(j.id));
    }
  }
  const checking = new Set();

  /* ---------------- a flight trip ---------------- */

  function openFlightDetail(j) {
    const past = isPast(j);
    // Not open when it landed? How it went is fetched now, and the page fills in
    if (past)
      catchUpFlight(j).then((got) => {
        if (got && detail.d.open && detail.d.dataset.id === j.id) openDetail(j.id);
      });
    const r = j.result;
    const bd = boardDate(j);
    detail.title.textContent = `${j.from.code} to ${j.to.code}`;
    const row = (label, value, sub) => h("div", { class: "jn-row" }, h("span", { text: label }), h("span", {}, value, sub ? h("small", { text: sub }) : null));
    const none = () => h("span", { class: "jn-none", text: "Not added" });
    const leg = (side) => {
      const a = side === "from" ? j.from : j.to;
      const tz = side === "from" ? tzFrom(j) : tzTo(j);
      const sched = side === "from" ? j.dep : j.arr;
      const actual = past && r ? (side === "from" ? r.depActual : r.arrActual) : null;
      const delay = r ? (side === "from" ? r.depDelay : r.arrDelay) : null;
      const shift = Math.max(0, dayShift(actual || sched, bd, tz));
      return h(
        "div",
        { class: "jn-leg" },
        h("span", { class: "jn-leg-dot", "aria-hidden": "true" }),
        h(
          "div",
          {},
          h("p", { class: "jn-leg-place" }, endBadge(side === "from" ? "leave" : "arrive"), h("b", { text: a.name }), h("span", { class: "tc-code", text: a.code })),
          h("p", { class: "jn-leg-sub", text: j.noTimes ? "" : side === "from" ? "Leaves the gate" : "Reaches the gate" })
        ),
        j.noTimes ? null : h(
          "div",
          { class: "jn-leg-time" },
          h("span", {}, timeNode(actual || sched, tz, { shift }), zoneChip(actual || sched, tz, { label: a.name, places: [{ tz: tzFrom(j), city: j.from.name, role: "Departure" }, { tz: tzTo(j), city: j.to.name, role: "Arrival" }] })),
          h("small", { class: "jn-leg-day", text: shortDay(new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date(actual || sched))) }),
          actual && Number.isFinite(delay) && Math.abs(delay) >= 3 ? h("small", { text: `planned ${clock(sched, tz)}` }) : null
        )
      );
    };
    const overnight = dayShift(j.arr, bd, tzTo(j)) > 0;
    const nodes = [
      h("p", { class: "jn-sub" }, h("b", {}, airlineMark(j.no, "m", j.startDate), ` ${flightNo(j.no)} ${j.name}`), h("span", { text: withYear(bd) })),
      tripWhoLine(j),
      h(
        "div",
        { class: "jn-legs" },
        leg("from"),
        h("p", { class: "jn-leg-dur" }, tripFacts({ ms: tripMin(j) > 0 ? tripMin(j) * 60000 : null, km: j.km, overnight })),
        leg("to")
      ),
    ];
    if (past) {
      if (r && (r.depActual || r.arrActual)) {
        const chip = resultChip(r);
        const tiles = [
          chip ? ["Arrived", chip.text, r.arrActual ? `at ${clock(r.arrActual, tzTo(j))}` : null, chip.cls] : null,
          r.travelMin != null ? ["Gate to gate", duration(r.travelMin * 60000), r.schedMin ? `planned ${duration(r.schedMin * 60000)}` : null] : null,
          Number.isFinite(r.depDelay) ? ["Left", Math.abs(r.depDelay) < LATE_FROM ? "On time" : `${fmtMin(Math.abs(r.depDelay))} ${r.depDelay > 0 ? "late" : "early"}`, r.depActual ? `at ${clock(r.depActual, tzFrom(j))}` : null] : null,
        ].filter(Boolean);
        nodes.push(
          h("p", { class: "sheet-label", text: "How it went" }),
          h("div", { class: "jn-tiles" }, tiles.map(([l, v, sub, cls]) => h("div", { class: `jn-tile${cls ? ` ${cls}` : ""}` }, h("span", { text: l }), h("strong", { text: v }), sub ? h("small", { text: sub }) : null))),
          flightSteps(r, j, (k) => (k === "out" || k === "off" ? tzFrom(j) : tzTo(j)))
        );
        nodes.push(...flightStory(j, { tzFrom: tzFrom(j), tzTo: tzTo(j) }));
      } else {
        if (j.noTimes) nodes.push(h("p", { class: "jn-fine", text: "Added from your boarding pass. A pass's code has no times." + PAST_NOTE(j) }));
        if (!j.noTimes) nodes.push(h("p", { class: "jn-fine", text: `The times above are the schedule's.${PAST_NOTE(j)}` }));
        // Still: where it went, and the plane if Track saw it
        nodes.push(...flightStory(j, { tzFrom: tzFrom(j), tzTo: tzTo(j) }));
      }
    } else {
      const d = daysUntil(bd);
      nodes.push(h("p", { class: "jn-when" }, svg(icons.clock), tripStage(j) === "onway" ? "On its way now." : d > 2 ? "Times are the schedule for now. Gates and delays show from two days before." : isTrackable(j) ? "Live status is ready." : "Live status opens a week before.", d > 0 ? ` That's ${d === 1 ? "tomorrow" : `in ${d} days`}.` : ""));
    }
    const copy = (text, what) =>
      h(
        "button",
        {
          type: "button",
          class: "jn-copy",
          "aria-label": `Copy ${what} ${text.split("").join(" ")}`,
          on: {
            click: async () => {
              try {
                await navigator.clipboard.writeText(text);
                toast(`${what} copied`);
              } catch {
                toast(`Couldn't copy the ${what.toLowerCase()}`);
              }
            },
          },
        },
        h("span", { class: "tn pill-label", text }),
        svg(icons.copy)
      );
    // Boarding passes for this flight: shown here, opened full screen; or a way to add one
    const passBox = h("div", { class: "jn-passes" });
    const passLabel = h("p", { class: "sheet-label", text: "Boarding pass" });
    const fillPasses = async () => {
      const list = await passesFor(j.no, j.startDate);
      // A past trip with no pass says nothing here (no empty section, no stray "null")
      passLabel.hidden = past && !list.length;
      passBox.hidden = past && !list.length;
      fill(passBox,
        ...list.map((p) =>
          h(
            "button",
            { type: "button", class: "jn-pass", on: { click: () => openWallet({ flight: j.no, date: j.startDate, startId: p.id, toast, onChange: fillPasses }) } },
            p.img ? h("img", { src: p.img, alt: "" }) : null,
            h("span", {}, h("b", { text: p.name }), h("small", { text: [p.seat ? `Seat ${p.seat}` : null, p.seq ? `Seq ${p.seq}` : null, p.from && p.to ? `${p.from} to ${p.to}` : null].filter(Boolean).join(" · ") })),
            h("span", { class: "x-chev", "aria-hidden": "true" }, svg(icons.next))
          )
        ),
        !past || list.length ? h("button", { type: "button", class: "cta secondary", on: { click: () => openAddPass({ trip: j, toast, onSaved: fillPasses }) } }, svg(icons.ticket), list.length ? "Add another passenger's pass" : "Add boarding pass") : null
      );
    };
    fillPasses();
    nodes.push(passLabel, passBox);
    nodes.push(
      h("p", { class: "sheet-label", text: j.for ? `${j.for}'s booking` : "Your booking" }),
      h(
        "div",
        { class: "jn-rows" },
        row("Booking code", j.bookingCode ? copy(j.bookingCode, "Booking code") : none()),
        row("Seat", j.seat || none()),
        j.aircraft && !past ? row("Aircraft", j.aircraft) : null, // a past flight shows its plane in full above
        j.notes ? row("Notes", j.notes) : null
      ),
      !past ? manageBooking(j) : null
    );
    if (realChanges(j).length) nodes.push(changesSection(j));
    if (!past) nodes.push(knowBefore(j));
    if (!past && isTrackable(j) && mountLive) nodes.push(liveSection(j));
    const actions = [];
    actions.push(h("button", { type: "button", class: "cta secondary", on: { click: () => shareTrip(j, toast) } }, svg(icons.share), "Share trip"));
    if (!past) actions.push(h("button", { type: "button", class: "cta secondary", on: { click: () => downloadIcs(j) } }, svg(icons.calendar), "Add to calendar"));
    actions.push(h("button", { type: "button", class: "cta secondary", on: { click: () => (detail.d.close(), openEdit(j.id)) } }, svg(icons.edit), "Edit details"));
    actions.push(
      h(
        "button",
        {
          type: "button",
          class: "jn-delete",
          on: {
            click: () => {
              const undo = removeJourney(j.id);
              if (!undo) return toast("Couldn't delete it: this phone's storage refused the change.");
              detail.d.close();
              toast(`Deleted ${flightNo(j.no)} on ${shortDay(bd)}`, { label: "Undo", run: () => (undo(), onSaved?.()) });
              onSaved?.();
            },
          },
        },
        svg(icons.trash),
        "Delete trip"
      )
    );
    nodes.push(h("div", { class: "jn-actions" }, actions));
    fill(detail.body, nodes);
    detail.d.dataset.id = j.id;
    if (!detail.d.open) detail.d.showModal();
  }

  /**
   * Add a flight: its number and day, looked up so the airports and times are right, then your
   * booking code and seat. Editing a saved one skips the look-up.
   */
  function stepFlight(pre = {}) {
    const editingJ = editing ? journeyById(editing) : null;
    add.title.textContent = editingJ ? "Edit flight" : "Add a flight";
    const noIn = h("input", { class: "jn-input", id: "jn-fno", autocomplete: "off", autocapitalize: "characters", spellcheck: "false", maxLength: 8, placeholder: "e.g. 6E 6254", value: pre.no ? flightNo(pre.no) : "" });
    const dateBox = h("div", { class: "jn-datefield" });
    const date = createDateField(dateBox, { value: pre.date || today(), min: pickRange(today())[0], max: pickRange(today())[1], id: "jn-fdate", label: "Day you fly", hint: (v) => dayHint("flight", v, today(), { adding: true }) });
    const err = h("p", { class: "field-error", role: "alert", hidden: true });
    const out = h("div", { class: "jn-flight-found", "aria-live": "polite" });
    const find = h("button", { type: "button", class: "cta trail", on: { click: () => look() } }, "Find my flight", svg(icons.next));
    noIn.addEventListener("keydown", (e) => e.key === "Enter" && look());

    const details = (base) => {
      const code = h("input", { class: "jn-input", id: "jn-fcode", autocomplete: "off", autocapitalize: "characters", spellcheck: "false", maxLength: 8, placeholder: "e.g. X7KQ2P", value: base.bookingCode || "" });
      const seat = h("input", { class: "jn-input", id: "jn-fseat", autocomplete: "off", autocapitalize: "characters", spellcheck: "false", maxLength: 4, placeholder: "e.g. 14C", value: base.seat || "" });
      const notes = h("textarea", { class: "jn-input", id: "jn-fnotes", rows: 2, maxLength: 200, placeholder: "Anything to remember", value: base.notes || "" });
      const who = whoField(editingJ?.for || base.for || null);
      const ferr = h("p", { class: "field-error", role: "alert", hidden: true });
      code.addEventListener("input", () => (code.value = code.value.toUpperCase().replace(/[^A-Z0-9]/g, "")));
      seat.addEventListener("input", () => (seat.value = seat.value.toUpperCase().replace(/[^A-Z0-9]/g, "")));
      const bd = boardDate(base);
      const save = h(
        "button",
        {
          type: "button",
          class: "cta",
          on: {
            click: () => {
              ferr.hidden = true;
              if (code.value && !/^[A-Z0-9]{5,8}$/.test(code.value)) return void ((ferr.textContent = "Booking codes have 5 to 8 letters and numbers."), (ferr.hidden = false));
              if (seat.value && !/^\d{1,2}[A-K]$/.test(seat.value)) return void ((ferr.textContent = "Seats look like 14C."), (ferr.hidden = false));
              const fields = { bookingCode: code.value || null, seat: seat.value || null, notes: notes.value.trim() || null, for: who.value() };
              const saved = editingJ ? (updateJourney(editingJ.id, fields) ? journeyById(editingJ.id) : null) : addJourney({ ...base, ...fields });
              if (!saved) return void ((ferr.textContent = "Couldn't save on this device. Storage may be full or blocked."), (ferr.hidden = false));
              add.d.close();
              toast(editingJ ? "Trip updated" : "Saved to My trips");
              onSaved?.(editingJ ? null : saved);
              if (!editingJ) saidSaved(saved);
            },
          },
        },
        svg(icons.bookmark),
        editingJ ? "Save changes" : "Save flight"
      );
      return [
        h(
          "div",
          { class: "jn-summary" },
          base.noTimes ? h("div", { class: "jn-summary-t" }, h("span", { class: "jn-end" }, withYear(bd))) : h(
            "div",
            { class: "jn-summary-t" },
            h("span", { class: "jn-end" }, timeNode(base.dep, tzFrom(base)), h("small", { class: "jn-end-day", text: shortDay(bd) })),
            h("i", { "aria-hidden": "true", text: "→" }),
            h("span", { class: "jn-end" }, timeNode(base.arr, tzTo(base), { shift: Math.max(0, dayShift(base.arr, bd, tzTo(base))) })),
            tripFacts({ ms: tripMin(base) > 0 ? tripMin(base) * 60000 : null, overnight: dayShift(base.arr, bd, tzTo(base)) > 0 })
          ),
          h("p", { class: "jn-summary-r" }, endBadge("leave"), `${base.from.name} to ${base.to.name}`),
          h("p", { class: "jn-summary-n" }, airlineMark(base.no, "m"), h("b", { class: "tn", text: ` ${flightNo(base.no)}` }), ` ${base.name}`)
        ),
        h("div", { class: "jn-two" }, h("div", {}, h("label", { class: "field-label", for: "jn-fcode", text: "Booking code" }), code), h("div", {}, h("label", { class: "field-label", for: "jn-fseat", text: "Seat" }), seat)),
        who.node,
        h("label", { class: "field-label", for: "jn-fnotes", text: "Notes" }),
        notes,
        ferr,
        save,
        h("p", { class: "jn-device" }, svg(icons.info), "Kept only on this device. Your booking code never leaves it."),
      ];
    };

    async function look() {
      const raw = noIn.value.toUpperCase().replace(/\s+/g, "");
      err.hidden = true;
      if (!/^[A-Z0-9]{2}\d{1,4}[A-Z]?$/.test(raw)) return void ((err.textContent = "Flight numbers look like 6E 6254 or AI 101."), (err.hidden = false), noIn.focus());
      find.disabled = true;
      out.replaceChildren(h("div", { class: "seat-loading" }, h("span", { class: "skel", vars: { width: "80%", height: "18px" } }), h("span", { class: "skel", vars: { width: "60%", height: "18px" } })));
      try {
        // Within two days: the flight itself. Further ahead, read the same number from the free
        // page around today and move its times to your day (never the paid source for far dates).
        // Further back than two days: the same, and the flight's record (about two weeks of
        // real times) fills in how that day actually went.
        const far = date.value > addDays(today(), 2) || date.value < addDays(today(), -2);
        const back = date.value < addDays(today(), -2);
        let f = null;
        let own = null; // that day's own record, looked up once
        // Through the shared copy (live.js): the same answer every screen shows, asked once
        if (!far) f = await getLive("flight", raw, date.value);
        else
          for (const d of [today(), addDays(today(), 1), addDays(today(), -1), addDays(today(), 2)]) {
            f = await getLive("flight", raw, d, { free: true }).catch((e) => (e instanceof ApiError && e.code === "not_found" ? null : Promise.reject(e)));
            if (f) break;
          }
        let base = f && flightJourney(f);
        if (base && far) {
          let shift = Date.parse(`${date.value}T00:00:00Z`) - Date.parse(`${f.date}T00:00:00Z`);
          // Same local clock time across a clock change (whole UTC days would be an hour out)
          const ref = Date.parse(base.dep || "");
          if (base.depTz && Number.isFinite(ref)) shift += (tzOffset(base.depTz, new Date(ref)) - tzOffset(base.depTz, new Date(ref + shift))) * 60000;
          const move = (iso) => (iso ? new Date(Date.parse(iso) + shift).toISOString() : iso);
          base = { ...base, startDate: date.value, dep: move(base.dep), arr: move(base.arr), ...(back ? {} : { planned: true }) };
        }
        const rec = back && f ? historyRow(f, base) || (f.history || []).find((r) => r.date === date.value && r.cancelled) : null;
        if (rec && !rec.cancelled) {
          base = flownOn(base, rec);
        } else if (back && !rec && dayKind("flight", date.value, today()) !== "old") {
          own = await pastFlight(raw, date.value);
          if (own?.status?.phase === "landed") {
            base = flownOn({ ...flightJourney(own), startDate: date.value }, pastRow(own));
            keepRunRecord("flight", raw, date.value, distilFlight(own));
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
        out.replaceChildren(...(note ? [h("p", { class: "jn-fine", text: note })] : []), ...details(base));
      } catch (e) {
        out.replaceChildren();
        err.textContent = e instanceof ApiError && e.code === "not_found" ? `No flight ${flightNo(raw)} on that day. Check the number and the date.` : e instanceof ApiError && e.message ? e.message : "Couldn't look the flight up just now. Try again in a moment.";
        err.hidden = false;
      } finally {
        find.disabled = false;
      }
    }

    if (editingJ) return void fill(add.body, ...details(editingJ));
    fill(
      add.body,
      kindTabs("flight"),
      // Got the boarding pass already? It has everything: flight, day, seat, booking code
      h("button", { type: "button", class: "wl-way main jn-from-pass", on: { click: () => (add.d.close(), openAddPass({ toast, onSaved })) } }, h("span", { class: "wl-way-ic" }, svg(icons.ticket)), h("span", {}, h("b", { text: "Add from a boarding pass" }), h("small", { text: "Scan it, or pick a PDF or photo. Old ones work too" }))),
      h("p", { class: "jn-or", text: "or by flight number" }),
      h("label", { class: "field-label", for: "jn-fno", text: "Flight number" }),
      noIn,
      h("label", { class: "field-label", for: "jn-fdate", text: "Day it leaves" }),
      dateBox,
      err,
      find,
      out
    );
    requestAnimationFrame(() => noIn.focus({ preventScroll: true }));
  }

  /** Train or flight: what you're adding. */
  function kindTabs(kind) {
    return h(
      "div",
      { class: "segmented two jn-kind", role: "radiogroup", "aria-label": "What are you adding?" },
      [
        ["train", "Train", icons.trainFront],
        ["flight", "Flight", icons.plane],
      ].map(([k, label, icon]) =>
        h("button", { type: "button", role: "radio", "aria-checked": String(kind === k), on: { click: () => kind !== k && (k === "flight" ? stepFlight() : stepFind()) } }, svg(icon), label)
      )
    );
  }

  /* ---------------- live status, inside the booking ---------------- */

  let liveCtl = null; // the tracker drawn in the open sheet, if any
  const liveOpen = new Set(); // journeys whose live status you've opened, kept open across redraws
  detail.d.addEventListener("close", () => (liveCtl?.stop(), (liveCtl = null)));

  /**
   * "Live status ⌄": the tracker for this trip's run and stop, expanding in place. It refreshes at
   * its own calm pace while open, and stops when folded away or the sheet closes.
   */
  function liveSection(j) {
    liveCtl?.stop();
    liveCtl = null;
    const panel = h("div", { class: "jn-live-panel", id: `jn-live-${j.id}`, hidden: true });
    const onway = tripStage(j) === "onway";
    const sub = isFlight(j) ? (onway ? "On its way now · gate, delays and your plane" : "Gate, delays and your plane") : onway ? `On its way now · ${j.for ? `${j.for}'s` : "your"} stop: ${stopOf(j).name}` : `${j.for ? `${j.for}'s` : "Your"} stop: ${stopOf(j).name}`;
    const btn = h(
      "button",
      { type: "button", class: "jn-live-btn", "aria-expanded": "false", "aria-controls": panel.id },
      h("span", { class: "jn-live-ico", "aria-hidden": "true" }, svg(isFlight(j) ? icons.plane : icons.trainFront), isLiveNow(j) ? h("i", { class: "live-dot" }) : null),
      h("span", { class: "jn-live-text" }, h("b", { text: "Live status" }), h("small", { text: sub })),
      h("span", { class: "jn-live-chev", "aria-hidden": "true" })
    );
    const set = (open) => {
      btn.setAttribute("aria-expanded", String(open));
      panel.hidden = !open;
      if (open) {
        liveOpen.add(j.id);
        liveCtl?.stop();
        liveCtl = mountLive(panel, j);
        if (motion()) panel.animate([{ opacity: 0, transform: "translateY(-6px)" }, { opacity: 1, transform: "none" }], { duration: 320, easing: "cubic-bezier(0.32, 0.72, 0, 1)" });
        requestAnimationFrame(() => btn.scrollIntoView({ block: "start", behavior: motion() ? "smooth" : "instant" }));
      } else {
        liveOpen.delete(j.id);
        liveCtl?.stop();
        liveCtl = null;
        panel.replaceChildren();
      }
    };
    btn.addEventListener("click", () => set(btn.getAttribute("aria-expanded") !== "true"));
    const wrap = h("section", { class: "jn-live", "aria-label": "Live status" }, btn, panel);
    if (liveOpen.has(j.id)) requestAnimationFrame(() => set(true));
    return wrap;
  }

  /* ---------------- on the platform: your coach, your berth, your platform ---------------- */

  /** Each seat on the booking (or the one you typed in), with whose it is. */
  function seatsOf(j) {
    const ps = (j.booking?.passengers || []).filter((p) => p.coach && p.berth);
    if (ps.length)
      return ps.map((p) => ({ n: p.n, who: j.travellers?.[p.n]?.name || `Passenger ${p.n}`, coach: p.coach, berth: Number(p.berth), type: p.berthType, typeFrom: p.berthFrom }));
    return j.coach ? [{ n: 1, who: "Your seat", coach: j.coach.toUpperCase(), berth: berthNo(j.seat), type: null, typeFrom: null }] : [];
  }

  const NAMES = { erail: "erail.in", confirmtkt: "ConfirmTkt", etrain: "etrain.info", railyatri: "RailYatri", ntes: "NTES" };
  const DAYOF_EVERY = 3 * 60000;
  let dayOfTimer = null; // one sheet open at a time, so one timer
  detail.d.addEventListener("close", () => clearTimeout(dayOfTimer));
  const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
  const listOf = (xs) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);
  // Bays in a coach, only for builds whose numbering is known. LHB and ICF coaches differ.
  const BAYS = { "3A:LHB": 9, "SL:LHB": 10, "3A:ICF": 8, "SL:ICF": 9 };
  // Every size a class's coaches come in (ICF and LHB), when the build isn't published.
  const BAY_SIZES = { "3A": [8, 9], SL: [9, 10] };
  const today_ = today;
  const motion = () => !prefersReducedMotion();

  function platformGuide(j) {
    const seats = seatsOf(j);
    if (!seats.length && !j.booking?.platform) return null;
    let info = j.coachOrder && Date.now() - Date.parse(j.coachOrder.at) < 3 * 86400000 ? j.coachOrder : null;
    let failed = null;
    let pick = 0;
    let here = null;
    let today = null; // what today's run says at your station, from /api/dayof
    let seen = null; // the tracker's platform for the last run
    const dayOf = !isPast(j) && inDayOf(j);
    const pass = h("div", { class: "jn-pass", role: "group", "aria-label": "Your platform, coach and berth" });
    const todayBox = h("div", { class: "jn-today", "aria-live": "polite" });
    const coachBox = h("div", { class: "jn-coachbox" });
    const berthBox = h("div", { class: "jn-berthbox" });
    const picker = seats.length > 1 ? h("div", { class: "jn-seatpick", role: "radiogroup", "aria-label": "Whose seat" }) : null;
    const stopAt = (code) => info?.stops?.find((s) => s.code === code) || null;
    /** "How sure?": the evidence, folded away until asked for. */
    const sure = (...lines) => {
      const body = lines.flat().filter(Boolean);
      return body.length ? h("details", { class: "jn-sure" }, h("summary", {}, "How sure?"), body.map((t) => (typeof t === "string" ? h("p", { text: t }) : t))) : null;
    };

    function paintPicker() {
      if (!picker) return;
      fill(
        picker,
        seats.map((s, i) =>
          h("button", { type: "button", role: "radio", class: "pill-btn", "aria-checked": String(i === pick), text: `${s.who.split(" ")[0]} · ${s.coach} ${s.berth}`, on: { click: () => ((pick = i), (here = null), paintAll()) } })
        )
      );
    }

    /* ---------- the answers: platform, coach, berth ---------- */

    /** The platform, and how far to trust it. Only the railway's system on the day confirms one. */
    function platformAnswer() {
      const n = today?.platform?.ntes;
      if (n?.pf) return { pf: n.pf, label: n.mark ? "Provisional" : "Confirmed", tone: "ok", says: [["The railway's enquiry system (NTES), today", n.pf]] };
      const says = [];
      if (j.booking?.platform) says.push(["Your ticket", j.booking.platform]);
      const st = stopAt(j.from.code);
      if (st?.pf && st.from?.pf === "both") says.push(["RailYatri's timetable", st.pf], ["ConfirmTkt's timetable", st.pf]);
      else if (st?.pf) says.push([`${NAMES[st.from?.pf] || "The"}'s timetable`.replace("The's", "The"), st.pf]);
      else if (st?.from?.pf && typeof st.from.pf === "object") for (const [k, v] of Object.entries(st.from.pf)) says.push([`${NAMES[k]}'s timetable`, v]);
      if (today?.platform?.railyatri) says.push(["RailYatri's live status", today.platform.railyatri]);
      if (today?.platform?.confirmtkt) says.push(["ConfirmTkt's running status", today.platform.confirmtkt]);
      if (!dayOf && seen?.pf) says.push(["The tracker, last run", seen.pf]);
      if (!says.length) return null;
      const count = new Map();
      for (const [, v] of says) count.set(v, (count.get(v) || 0) + 1);
      const ranked = [...count.entries()].sort((a, b) => b[1] - a[1]);
      if (ranked.length === 1) return { pf: ranked[0][0], label: dayOf ? "Planned" : "Likely", tone: dayOf ? "warn" : "quiet", says };
      return { pf: ranked.slice(0, 2).map(([v]) => v).join(" or "), label: "Unsure", tone: "warn", says };
    }

    function paintPass() {
      const seat = seats[pick];
      const pf = platformAnswer();
      const g = seat?.berth ? berthGuide(j.cls, seat.berth) : null;
      const type = g ? BERTH_NAMES[g.type] : seat?.type;
      const tile = (label, value, sub, tone) => h("div", { class: `jn-pass-tile${tone ? ` ${tone}` : ""}` }, h("small", { text: label }), h("b", { text: value }), sub ? h("span", { text: sub }) : null);
      fill(pass, [
        pf ? tile("Platform", pf.pf, pf.label, pf.tone) : tile("Platform", "–", "Not published yet", "quiet"),
        seat ? tile("Coach", seat.coach, today?.coaches ? "Today's order" : j.cls ? CLASS_NAMES[j.cls] : null) : null,
        seat?.berth ? tile("Berth", String(seat.berth), type || null) : null,
      ]);
    }

    /** On the day: one slim line of what today's run says, the detail folded away. */
    function paintToday() {
      if (!dayOf) return fill(todayBox, !isPast(j) && isTrackable(j) ? h("p", { class: "jn-fine small", text: `From ${DAYOF_HOURS} hours before you board, this checks today's run with the railway's own system.` }) : null);
      if (!today) return fill(todayBox, h("p", { class: "jn-today-t" }, h("span", { class: "spinner", "aria-hidden": "true" }), "Checking today's run…"));
      if (today.failed) return fill(todayBox, h("p", { class: "jn-today-t" }, h("span", { text: "Couldn't check today's run just now. Trying again in a few minutes." })));
      const d = today.delay || {};
      const ds = [["NTES", d.ntes], ["RailYatri", d.railyatri], ["ConfirmTkt", d.confirmtkt]].filter(([, v]) => Number.isFinite(v));
      const lo = Math.min(...ds.map(([, v]) => v));
      const hi = Math.max(...ds.map(([, v]) => v));
      const late = !ds.length ? null : hi <= 0 && lo >= -2 ? "on time" : lo === hi ? (lo > 0 ? `${lo} min late` : `${-lo} min early`) : lo <= 0 ? `up to ${hi} min late` : `${lo}–${hi} min late`;
      const ok = (today.sources || []).filter((x) => x.ok).map((x) => NAMES[x.name]);
      const no = (today.sources || []).filter((x) => !x.ok).map((x) => `${NAMES[x.name]} (${x.why})`);
      fill(
        todayBox,
        h("p", { class: "jn-today-t" }, h("span", { class: "jn-live-dot", "aria-hidden": "true" }), h("span", { text: `Today's run${late ? ` · ${late} at ${j.from.name}` : ""}` }), h("small", { text: ago(today.status.checkedAt) })),
        sure(
          ds.length > 1 && lo !== hi ? `Delay at ${j.from.name}: ${ds.map(([w, v]) => `${w} ${v} min`).join(", ")}.` : null,
          ok.length ? `Answered: ${listOf(ok)}.` : null,
          no.length ? `No answer: ${listOf(no)}.` : null,
          today.platform?.ntes?.pf || today.coaches ? null : "The railway's enquiry system hasn't confirmed the platform or coach order yet. This checks again every few minutes while it's open."
        )
      );
    }

    /* ---------- find your coach ---------- */

    function orderSure(list, live, sameAsPlan) {
      if (live) return [`Today's order at ${j.from.name}, from the railway's enquiry system (NTES).`, sameAsPlan === false ? "It differs from the published order, so go by this one." : sameAsPlan ? "It matches the published order." : null];
      const src = info.sources || [];
      const yes = src.filter((s) => s.agrees).map((s) => NAMES[s.name]);
      const no = src.filter((s) => !s.agrees).map((s) => NAMES[s.name]);
      const lines = [];
      if (info.agreement === "all") lines.push(`${listOf(yes)} list this order.`);
      else if (info.agreement === "majority") lines.push(`${listOf(yes)} list this order; ${listOf(no)} ${no.length > 1 ? "list" : "lists"} another.`);
      else if (info.agreement === "tie") lines.push(`The sources list different orders. This is ${yes[0]}'s, the most recently dated.`);
      else lines.push(`Only ${yes[0]} lists an order for this train.`);
      const spot = spotAgree(list, seats[pick]?.coach);
      if (spot?.total && spot.between.length) lines.push(`${listOf(spot.yes) || "No source"} ${spot.yes.length > 1 ? "put" : "puts"} ${seats[pick].coach} between ${spot.between.join(" and ")}${spot.no.length ? `; ${listOf(spot.no)} ${spot.no.length > 1 ? "list" : "lists"} it elsewhere` : ""}.`);
      const front = frontLine(list);
      if (front) lines.push(front);
      lines.push("Orders change now and then; the coach display on the platform shows today's.");
      return lines;
    }

    /**
     * Which end comes in first: said only when every source that shows the engine puts it at the
     * same end, counting only reversals a timetable actually lists.
     */
    function frontLine(list) {
      if (info?.engineFirst == null || !info.stops?.length) return null;
      const i = info.stops.findIndex((s) => s.code === j.from.code);
      if (i < 0) return null;
      const before = info.stops.slice(0, i).filter((s) => s.reversal);
      const engineLeads = before.length % 2 === 0 ? info.engineFirst : !info.engineFirst;
      const lead = engineLeads ? list[0] : list.at(-1);
      // Where the run starts, the train usually stands at the platform already: no "comes in first".
      if (i === 0) return `The engine is probably at the ${lead.id} end, as the sources that show it list it there.`;
      return `The ${lead.id} end probably comes in first, behind the engine${before.length ? ` (it changes ends at ${listOf(before.map((s) => s.code))})` : ", as no reversal is listed before here"}.`;
    }

    /**
     * What matters is where your coach is, not whether whole trains match: sources that order the
     * sleepers differently can still agree exactly on where B1 is. A source agrees on the spot when
     * it lists your coach between the same two coaches (read either way round).
     */
    function spotAgree(list, coach) {
      const seq = list.filter((c) => NUMBERED_COACH.test(c.id)).map((c) => c.id);
      const k = seq.indexOf(coach);
      if (k < 0) return null;
      const around = (q, at) => [q[at - 1] || "", q[at + 1] || ""].sort().join("|");
      const want = around(seq, k);
      const src = (info?.sources || []).filter((x) => x.order);
      const yes = src.filter((x) => {
        const q = x.order.split(" ");
        const at = q.indexOf(coach);
        return at >= 0 && around(q, at) === want;
      });
      return { yes: yes.map((x) => NAMES[x.name]), no: src.filter((x) => !yes.includes(x)).map((x) => NAMES[x.name]), total: src.length, between: [seq[k - 1], seq[k + 1]].filter(Boolean) };
    }

    function agreeChip(live, spot, coach) {
      if (live) return h("span", { class: "chip small ok" }, svg(icons.check), "Today's run");
      if (!spot?.total) return null;
      const n = spot.yes.length;
      return h("span", { class: `chip small ${n === spot.total ? "ok" : n > spot.total / 2 ? "quiet" : "warn"}`, text: n === spot.total ? `All ${n} sources place ${coach}` : `${n} of ${spot.total} sources place ${coach}` });
    }

    // The coach order, drawn as the train. Tap the coach in front of you to see which way to walk.
    function paintCoach() {
      const seat = seats[pick];
      if (!seat) return fill(coachBox);
      if (!info && !failed && !today?.coaches) return fill(coachBox, h("div", { class: "jn-coaches-skel", "aria-hidden": "true" }, Array.from({ length: 9 }, () => h("i", { class: "skel" }))));
      const live = today?.coaches?.list?.length ? today.coaches.list.map((c) => ({ id: c.id, kind: /^[A-Z]+/.exec(c.id)?.[0] || c.id, cls: c.cls })) : null;
      if (!live && !info?.coaches) return fill(coachBox, h("p", { class: "jn-fine", text: failed || "No coach order is published for this train. The coach display on the platform shows it on the day." }));
      const list = live || info.coaches;
      const seqOf = (l) => l.filter((c) => NUMBERED_COACH.test(c.id)).map((c) => c.id).join(" ");
      const sameAsPlan = live && info?.coaches ? seqOf(live) === seqOf(info.coaches) : null;
      const mine = list.findIndex((c) => c.id === seat.coach);
      const say = h("p", { class: "jn-coach-say", role: "status", "aria-live": "polite" });
      if (mine < 0) say.textContent = `${seat.coach} isn't in the listed order. Check the coach display on the platform.`;
      else if (here == null) say.append(h("span", { class: "jn-tap", "aria-hidden": "true" }, svg(icons.tap)), "Tap the coach you're standing at");
      else {
        const walk = coachWalk(list, here, seat.coach);
        if (walk?.steps === 0) say.append(h("b", { text: "You're at your coach" }));
        else if (walk) say.append(h("b", { text: `Walk ${walk.steps} coach${walk.steps > 1 ? "es" : ""} towards ${walk.toward}` }), h("span", { class: "jn-say-sub", text: `about ${walk.meters} m` }));
      }
      const lo = here == null || mine < 0 ? -1 : Math.min(here, mine);
      const hi = here == null || mine < 0 ? -1 : Math.max(here, mine);
      const engineFirst = live ? null : info.engineFirst; // drawn only from the published order's marks
      const engine = (end) => (engineFirst === (end === "start") ? h("li", { class: "jn-loco", "aria-hidden": "true" }, h("span", { text: "Engine" })) : null);
      const strip = h(
        "ol",
        { class: `jn-coaches${here != null ? " walking" : ""}`, "aria-label": "Coach order. Tap the coach you're at." },
        engine("start"),
        list.map((c, i) =>
          h(
            "li",
            {},
            h(
              "button",
              {
                type: "button",
                class: `jn-coach${i === mine ? " mine" : ""}${i === here ? " here" : ""}${i > lo && i < hi ? " path" : ""}${NUMBERED_COACH.test(c.id) ? "" : " utility"}`,
                vars: { "--d": String(Math.abs(i - (here ?? 0))) },
                "aria-label": `${c.id}${i === mine ? ", your coach" : ""}${i === here ? ", you're here" : ""}`,
                "aria-pressed": String(i === here),
                on: { click: () => ((here = i === here ? null : i), paintCoach()) },
              },
              h("b", { text: c.id }),
              c.cls ? h("small", { text: c.cls }) : null
            )
          )
        ),
        engine("end")
      );
      fill(coachBox, [
        h("div", { class: "jn-card-head" }, h("p", { class: "jn-card-t", text: "Find your coach" }), agreeChip(!!live, live ? null : spotAgree(list, seat.coach), seat.coach)),
        strip,
        say,
        sure(orderSure(list, live, sameAsPlan)),
      ]);
      // Keep both you and your coach in view, gliding there rather than jumping.
      requestAnimationFrame(() => {
        const a = (strip.querySelector(".here") || strip.querySelector(".mine"))?.closest("li");
        const b = strip.querySelector(".mine")?.closest("li") || a;
        if (!a) return;
        const mid = (Math.min(a.offsetLeft, b.offsetLeft) + Math.max(a.offsetLeft + a.offsetWidth, b.offsetLeft + b.offsetWidth)) / 2;
        strip.scrollTo({ left: mid - strip.clientWidth / 2, behavior: motion() && here != null ? "smooth" : "instant" });
      });
    }

    /* ---------- find your berth ---------- */

    /**
     * Where the bay sits in the coach, without knowing which door you came in by: said only when
     * every coach size this class comes in puts it in the same place, and in terms you can see
     * (the numbers above the bays).
     */
    function bayPlace(g, build) {
      const sizes = build && BAYS[`${g.cls}:${build}`] ? [BAYS[`${g.cls}:${build}`]] : BAY_SIZES[g.cls] || [];
      if (!sizes.length) return null;
      const place = (n) => (g.bay <= 2 ? "low" : g.bay >= n - 1 ? "high" : g.bay > n / 3 && g.bay <= n - n / 3 ? "middle" : null);
      const all = sizes.map(place);
      if (!all[0] || !all.every((x) => x === all[0])) return null;
      return { low: "near the door at the end with berth 1", high: "near the door at the end with the highest numbers", middle: "in the middle of the coach" }[all[0]];
    }

    function paintBerth() {
      const seat = seats[pick];
      if (!seat?.berth) return fill(berthBox);
      const g = berthGuide(j.cls, seat.berth);
      const from = seat.typeFrom === "railway" ? "on your booking" : seat.typeFrom === "layout" ? `from the standard numbering of ${CLASS_NAMES[j.cls] || j.cls} coaches` : null;
      if (!g)
        return fill(berthBox, [
          h("p", { class: "jn-card-t", text: "Find your berth" }),
          h("p", { class: "jn-coach-say" }, h("b", { text: `Berth ${seat.berth}${seat.type ? ` · ${seat.type}` : ""}` })),
          sure(seat.type && from ? `${seat.type}, ${from}.` : null, `${CLASS_NAMES[j.cls] || "This class"} coaches don't all number berths the same way, so it isn't drawn here.`),
        ]);
      const build = info?.coaches?.find((c) => c.id === seat.coach)?.build || null;
      const where = bayPlace(g, build);
      const main = g.places.slice(0, -2);
      const half = main.length / 2;
      const cell = (p, k) => h("span", { class: `jn-b${p.n === g.berth ? " mine" : ""}`, vars: { "--k": String(k) }, "aria-hidden": "true" }, h("b", { text: String(p.n) }), h("small", { text: p.type }));
      fill(berthBox, [
        h("p", { class: "jn-card-t", text: "Find your berth" }),
        h("p", { class: "jn-coach-say" }, h("b", { text: `Look for ${g.first}–${g.last}` }), h("span", { class: "jn-say-sub", text: `above the bay${where ? `, ${where}` : ""}` })),
        h(
          "div",
          { class: "jn-bay", role: "img", "aria-label": `Bay ${g.first} to ${g.last}. Berth ${g.berth} is the ${BERTH_NAMES[g.type].toLowerCase()} berth${g.side ? " on the side, along the aisle" : " in the main bay"}.` },
          h("span", { class: "jn-bay-face" }, main.slice(0, half).map((p, k) => cell(p, k))),
          h("span", { class: "jn-bay-face" }, main.slice(half).map((p, k) => cell(p, k + half))),
          h("span", { class: "jn-bay-aisle" }, h("small", { text: "aisle" })),
          h("span", { class: "jn-bay-face side" }, g.places.slice(-2).map((p, k) => cell(p, k + main.length)))
        ),
        h("p", { class: "jn-berth-is" }, h("b", { text: `${g.berth} · ${BERTH_NAMES[g.type]}` }), g.side ? " · along the aisle" : " · in the main bay"),
        sure(
          `${BERTH_NAMES[g.type]}${from ? `, ${from}` : ""}.`,
          "Each bay's berth numbers are marked above it, and they rise from one end of the coach to the other, so you can find it from either door.",
          !where ? "Where the bay sits in the coach depends on the coach's build, which isn't published for this train." : null
        ),
      ]);
    }

    /* ---------- loading ---------- */

    async function loadSeen() {
      if (dayOf) return; // on the day, today's run speaks instead
      const fresh = j.platformSeen && Date.now() - Date.parse(j.platformSeen.at) < 12 * 3600000 && !j.platformSeen.live ? j.platformSeen : null;
      if (fresh) return void (seen = fresh);
      try {
        const data = await getLive("train", j.no, addDays(today_(), -1));
        const stop = (data.stops || []).find((x) => x.code === j.from.code);
        seen = { pf: stop?.platform || null, live: false, at: new Date().toISOString() };
        updateJourney(j.id, { platformSeen: seen });
        paintPass();
      } catch {
        /* the other sources stand on their own */
      }
    }

    async function loadToday(force = false) {
      clearTimeout(dayOfTimer);
      if (!dayOf || !detail.d.open || detail.d.dataset.id !== j.id) return;
      try {
        today = await api("/api/dayof", { no: j.no, date: j.startDate, at: j.from.code, fresh: force ? 1 : null }, { timeout: 20000, retries: 0 });
      } catch {
        // Keep what we had; with nothing yet, say so rather than spin.
        if (!today) today = { failed: true };
      }
      if (detail.d.open && detail.d.dataset.id === j.id) {
        paintAll();
        dayOfTimer = setTimeout(loadToday, DAYOF_EVERY);
      }
    }

    const paintAll = () => (paintPass(), paintToday(), paintPicker(), paintCoach(), paintBerth());
    paintAll();
    loadSeen();
    if (dayOf) requestAnimationFrame(() => loadToday());
    if (!info) {
      api("/api/coaches", { no: j.no }, { timeout: 20000, retries: 1 })
        .then((d) => {
          info = coachInfo(d);
          updateJourney(j.id, { coachOrder: info });
        })
        .catch((e) => (failed = e instanceof ApiError && e.code === "no_coach_order" ? null : "Couldn't reach the coach order just now."))
        .finally(paintAll);
    }

    return h(
      "section",
      { class: "jn-plat", "aria-label": "On the platform" },
      h("p", { class: "sheet-label", text: "On the platform" }),
      pass,
      todayBox,
      picker,
      seats.length ? h("div", { class: "jn-card" }, coachBox) : null,
      seats.some((x) => x.berth) ? h("div", { class: "jn-card" }, berthBox) : null
    );
  }

  function downloadIcs(j) {
    const link = new URL(isFlight(j) ? `?m=flight&no=${j.no}&d=${j.startDate}` : `?m=train&no=${j.no}&d=${j.startDate}&s=${stopOf(j).code}`, location.href).href;
    const blob = new Blob([journeyIcs(j, link)], { type: "text/calendar" });
    const a = h("a", { href: URL.createObjectURL(blob), download: `${isFlight(j) ? "flight" : "train"}-${j.no}-${boardDate(j)}.ics` });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    toast("Calendar event ready, with a reminder 3 hours before");
  }

  /* ---------------- add and edit ---------------- */

  let fieldsMade = null;
  let onceSaved = null;
  const saidSaved = (j) => {
    const fn = onceSaved;
    onceSaved = null;
    if (fn && j) fn(j);
  };
  let editing = null; // journey id while editing
  let chosen = null; // the train picked in step 1

  function stepFind(pre = {}) {
    add.title.textContent = "Add a train";
    const status = h("span", { class: "sr-only", role: "status", "aria-live": "polite" });
    const field = (end, label) => {
      const input = h("input", { class: "jf-input", id: `jn-${end}`, type: "text", placeholder: "Station name or code", autocomplete: "off", spellcheck: "false", role: "combobox", "aria-autocomplete": "list", "aria-expanded": "false", "aria-controls": `jn-${end}-list` });
      const codeEl = h("span", { class: "jf-code", hidden: true });
      const list = h("ul", { class: "st-list", id: `jn-${end}-list`, role: "listbox", "aria-label": `Stations to ${end === "from" ? "board at" : "get off at"}`, hidden: true });
      const wrap = h("div", { class: "jf", "data-end": end }, h("label", { class: "jf-label", for: `jn-${end}`, text: label }), h("div", { class: "jf-box" }, input, codeEl), list);
      return { wrap, input, list, codeEl };
    };
    const f = field("from", "Board at");
    const t = field("to", "Get off at");
    const fromF = stationField({ ...f, status, source: () => stationSource, onPick: (p) => p && !toF.value && requestAnimationFrame(() => toF.input.focus()) });
    const toF = stationField({ ...t, status, source: () => stationSource, onPick: (p) => p && toF.input.blur() });
    if (pre.from) fromF.setCode(pre.from);
    if (pre.to) toF.setCode(pre.to);
    const dateBox = h("div", { class: "jn-datefield" });
    const date = createDateField(dateBox, { value: pre.date || today(), min: pickRange(today())[0], max: pickRange(today())[1], id: "jn-date", label: "Day you board", hint: (v) => dayHint("train", v, today(), { adding: true }) });
    const err = h("p", { class: "field-error", role: "alert", hidden: true });
    const results = h("div", { class: "jn-trains", "aria-live": "polite" });
    const find = h("button", { type: "button", class: "cta trail", on: { click: () => search() } }, "Find my train", svg(icons.next));

    async function search() {
      const a = fromF.resolve();
      const b = toF.resolve();
      err.hidden = true;
      if (!a || !b) return void ((err.textContent = !a ? "Choose the station you board at." : "Choose where you get off."), (err.hidden = false));
      if (a.code === b.code) return void ((err.textContent = "Pick two different stations."), (err.hidden = false));
      if (!date.value) return void ((err.textContent = "Pick the day you board."), (err.hidden = false));
      results.replaceChildren(h("div", { class: "seat-loading" }, h("span", { class: "skel", vars: { width: "80%", height: "18px" } }), h("span", { class: "skel", vars: { width: "60%", height: "18px" } })));
      try {
        // Older than 3 days: the timetable service only looks ahead, so ask for the same weekday
        // this coming week (the same trains run) and move the times back to your day.
        // The same goes for more than 4 months ahead, the other way: weeks moves your day into
        // the window the timetable service answers for (3 days back to 120 ahead), weekday kept.
        const ago = Math.round((Date.parse(today()) - Date.parse(date.value)) / 864e5);
        const weeks = ago > 3 ? Math.ceil(ago / 7) : ago < -120 ? -Math.ceil((-ago - 120) / 7) : 0;
        const ask = weeks ? addDays(date.value, weeks * 7) : date.value;
        const data = await api("/api/between", { from: a.code, to: b.code, date: ask }, { timeout: 15000, retries: 1 });
        const back = (iso) => (iso && weeks ? new Date(Date.parse(iso) - weeks * 7 * 864e5).toISOString() : iso);
        const trains = (data.trains || []).map((tr) => (weeks ? { ...tr, dep: back(tr.dep), arr: back(tr.arr), startDate: tr.startDate ? addDays(tr.startDate, -weeks * 7) : tr.startDate } : tr));
        if (!trains.length) return void results.replaceChildren(h("p", { class: "jn-fine", text: "No direct train between these stations that day. Check the date, or try a nearby station." }));
        put(
          results,
          weeks > 0 ? h("p", { class: "jn-fine", text: "Too old for us to fetch how it ran, so the times are from the current timetable. Check they match your ticket." }) : weeks < 0 ? h("p", { class: "jn-fine", text: "Times are from the current timetable. Track fills in the live details as the day comes closer." }) : null,
          h("p", { class: "sheet-label", text: "Which one is yours?" }),
          h(
            "ol",
            { class: "jn-pick" },
            trains.map((tr) => {
              const shift = Math.max(0, dayShift(tr.arr, date.value));
              const near = tr.from.code !== a.code || tr.to.code !== b.code;
              return h(
                "li",
                {},
                h(
                  "button",
                  {
                    type: "button",
                    on: {
                      click: () => {
                        chosen = { no: tr.number, name: tr.name, startDate: tr.startDate, from: tr.from, to: tr.to, dep: tr.dep, arr: tr.arr, schedMin: tr.durationMin, km: tr.distanceKm ?? null, classes: tr.classes || [] };
                        stepDetails();
                      },
                    },
                  },
                  h("span", { class: "jn-pick-t" }, timeNode(tr.dep), h("i", { text: "→" }), timeNode(tr.arr, IST, { shift })),
                  h("span", { class: "jn-pick-n" }, h("b", { class: "tn", text: tr.number }), ` ${tr.name}`),
                  near ? h("span", { class: "jn-pick-near", text: `${tr.from.code} → ${tr.to.code}, a nearby station` }) : null
                )
              );
            })
          )
        );
      } catch (e) {
        results.replaceChildren(h("p", { class: "jn-fine", text: e instanceof ApiError && e.code === "offline" ? "You're offline. Try again when you're connected." : "Couldn't load trains just now. Try again in a moment." }));
      }
    }

    // The quickest way in: a PNR fills in the train, the day, your stations, class, seats and
    // everyone on the booking. Looking it up is your choice, made by tapping the button.
    const pnrIn = h("input", { class: "jn-input jn-pnr-in", id: "jn-pnr-find", inputMode: "numeric", autocomplete: "off", maxLength: 12, placeholder: "10-digit PNR", "aria-describedby": "jn-pnr-why" });
    const pnrErr = h("p", { class: "field-error", role: "alert", hidden: true });
    const pnrBtn = h("button", { type: "button", class: "cta", on: { click: () => byPnr() } }, svg(icons.ticket), "Fill in from PNR");
    pnrIn.addEventListener("input", () => (pnrIn.value = pnrIn.value.replace(/\D/g, "").slice(0, 10)));
    pnrIn.addEventListener("keydown", (e) => e.key === "Enter" && byPnr());

    async function byPnr() {
      if (pnrBtn.disabled) return;
      const p = pnrIn.value.replace(/\D/g, "");
      pnrErr.hidden = true;
      if (p.length !== 10) return void ((pnrErr.textContent = "A PNR has 10 digits. You'll find it at the top of your ticket or booking SMS."), (pnrErr.hidden = false), pnrIn.focus());
      pnrBtn.disabled = true;
      const gone = () => !add.d.open || !pnrBtn.isConnected; // the sheet was closed, or shows something else now
      // The first look-up of a booking can take a while: RailYatri fetches it from the railway
      // then. Say what's happening as it goes, rather than leave a spinner to guess at.
      const say = (text) => pnrBtn.replaceChildren(h("span", { class: "spinner", "aria-hidden": "true" }), text);
      say("Reading your booking…");
      status.textContent = "Reading your booking";
      const steps = [
        setTimeout(() => say("Fetching it from the railway…"), 4000),
        setTimeout(() => say("Still fetching, nearly there…"), 14000),
      ];
      try {
        const t0 = Date.now();
        let data;
        try {
          data = await api("/api/pnr", { pnr: p }, { timeout: 45000, retries: 0 });
        } catch (e) {
          // A quick "not found" means the booking wasn't ready the moment we asked: ask once more.
          if (!(e instanceof ApiError && e.code === "pnr_not_found" && Date.now() - t0 < 10000)) throw e;
          say("Fetching it from the railway…");
          await new Promise((r) => setTimeout(r, 6000));
          data = await api("/api/pnr", { pnr: p, fresh: 1 }, { timeout: 45000, retries: 0 });
        }
        if (gone()) return;
        const found = await journeyFromPnr(data, p);
        if (gone()) return;
        chosen = found;
        stepDetails();
      } catch (e) {
        pnrErr.textContent = pnrError(e);
        pnrErr.hidden = false;
        pnrBtn.disabled = false;
        pnrBtn.replaceChildren(svg(icons.ticket), "Fill in from PNR");
      } finally {
        steps.forEach(clearTimeout);
      }
    }

    fill(add.body, 
      kindTabs("train"),
      h("label", { class: "field-label", for: "jn-pnr-find", text: "Your PNR" }),
      h("div", { class: "jn-pnr-row" }, pnrIn),
      pnrErr,
      pnrBtn,
      h("p", { class: "jn-fine small", id: "jn-pnr-why", text: PNR_PRIVACY }),
      h("p", { class: "jn-or", "aria-hidden": "true" }, h("span", { text: "or find your train" })),
      h("p", { class: "jn-fine", text: "No PNR yet? Find your train by where you board, where you get off and the day." }),
      h("div", { class: "journey jn-journey" }, f.wrap, t.wrap),
      h("label", { class: "field-label", for: "jn-date", text: "Day you board" }),
      dateBox,
      err,
      find,
      status,
      results
    );
  }

  /**
   * Turn a PNR answer into a journey. The timetable search gives the exact times and the day the
   * run starts (which the live tracker needs, and which can be the day before you board); if it
   * can't be reached, the PNR's own times stand in.
   */
  async function journeyFromPnr(d, pnr) {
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

  function stepDetails() {
    const j = editing ? journeyById(editing) : chosen;
    if (!j) return;
    add.title.textContent = editing ? "Edit trip" : "Your booking";
    const bd = boardDate(j);
    const classes = (j.classes?.length ? j.classes : ["SL", "3A", "2A", "1A", "CC", "2S"]).filter((c) => CLASS_NAMES[c]);
    let cls = j.cls || null;
    const clsBtns = classes.map((c) =>
      h("button", {
        type: "button",
        class: `seat-cls${cls === c ? " on" : ""}`,
        "aria-pressed": String(cls === c),
        title: CLASS_NAMES[c],
        text: c,
        on: {
          click: (e) => {
            cls = cls === c ? null : c;
            for (const b of clsBtns) {
              b.classList.toggle("on", b.textContent === cls);
              b.setAttribute("aria-pressed", String(b.textContent === cls));
            }
            void e;
          },
        },
      })
    );
    const input = (id, label, attrs, value) => [h("label", { class: "field-label", for: id, text: label }), h("input", { class: "jn-input", id, value: value || "", autocomplete: "off", ...attrs })];
    const [coachL, coach] = input("jn-coach", "Coach", { placeholder: "B2", maxLength: 5, autocapitalize: "characters" }, j.coach);
    const [seatL, seat] = input("jn-seat", "Seat or berth", { placeholder: "34 LB", maxLength: 10, autocapitalize: "characters" }, j.seat);
    const [pnrL, pnr] = input("jn-pnr", "PNR (optional)", { placeholder: "10 digits", inputMode: "numeric", maxLength: 12 }, j.pnr);
    const notes = h("textarea", { class: "jn-input", id: "jn-notes", rows: 2, maxLength: 200, placeholder: "Who's picking you up, a food order, anything to remember" });
    notes.value = j.notes || "";
    const who = whoField(j.for || null);
    const err = h("p", { class: "field-error", role: "alert", hidden: true });
    pnr.addEventListener("input", () => (pnr.value = pnr.value.replace(/\D/g, "").slice(0, 10)));

    const save = h(
      "button",
      {
        type: "button",
        class: "cta",
        on: {
          click: () => {
            const p = pnr.value.replace(/\D/g, "");
            if (p && p.length !== 10) return void ((err.textContent = "A PNR has 10 digits. Leave it empty if you don't have it yet."), (err.hidden = false), pnr.focus());
            const details = { cls, coach: coach.value.trim().toUpperCase(), seat: seat.value.trim().toUpperCase(), pnr: p, notes: notes.value.trim(), for: who.value() };
            // A different PNR is a different booking: the old status no longer applies.
            if (p !== (j.pnr || "")) Object.assign(details, { booking: null, pnrLinked: false });
            const ok = editing ? updateJourney(editing, details) : addJourney({ ...chosen, ...details });
            if (!ok) return void ((err.textContent = "Couldn't save on this device. Its storage may be full or switched off."), (err.hidden = false));
            add.d.close();
            toast(editing ? "Trip updated" : "Saved to My trips");
            onSaved?.(editing ? null : ok);
            if (!editing) saidSaved(ok);
          },
        },
      },
      svg(icons.bookmark),
      editing ? "Save changes" : "Save trip"
    );

    fill(add.body, 
      h(
        "div",
        { class: "jn-summary" },
        h(
          "div",
          { class: "jn-summary-t" },
          h("span", { class: "jn-end" }, timeNode(j.dep), h("small", { class: "jn-end-day", text: dayOf(j.dep) })),
          h("i", { "aria-hidden": "true", text: "→" }),
          h("span", { class: "jn-end" }, timeNode(j.arr, IST, { shift: Math.max(0, dayShift(j.arr, bd)) }), h("small", { class: "jn-end-day", text: dayOf(j.arr) })),
          tripMin(j) > 0 ? h("span", { class: "jn-dur", text: duration(tripMin(j) * 60000) }) : null
        ),
        h("p", { class: "jn-summary-r", text: `${j.from.name} to ${j.to.name}` }),
        h("p", { class: "jn-summary-n" }, h("b", { class: "tn", text: j.no }), ` ${j.name}`),
        !editing && !fieldsMade?.fromResults && !j.booking ? h("button", { type: "button", class: "pill-btn", text: "Change train", on: { click: () => stepFind({ from: j.from.code, to: j.to.code, date: bd }) } }) : null
      ),
      j.booking && !editing ? h("div", { class: "jn-bk found" }, bookingHead(j.booking), passengersBlock(j.booking)) : null,
      h("label", { class: "field-label", id: "jn-class-label", text: "Class" }),
      h("div", { class: "seat-classes jn-classes", role: "group", "aria-labelledby": "jn-class-label" }, clsBtns),
      h("div", { class: "jn-two" }, h("div", {}, coachL, coach), h("div", {}, seatL, seat)),
      pnrL,
      pnr,
      who.node,
      h("label", { class: "field-label", for: "jn-notes", text: "Notes" }),
      notes,
      err,
      save,
      h(
        "p",
        { class: "jn-device" },
        svg(icons.info),
        j.pnrLinked
          ? "Kept only on this device. Track checks this PNR's status now and then until the chart is out, so changes reach you. Nothing is stored on our side."
          : "Kept only on this device. Your PNR stays here unless you ask for its booking status."
      )
    );
    (editing ? coach : coach).focus({ preventScroll: true });
  }

  /** Add: from scratch, or from a train picked in route search. */
  function openAdd(train = null, { kind = "train", pnr = null, then = null, pre = null } = {}) {
    editing = null;
    onceSaved = then; // a journey adding a leg: it gets the trip this saves, once
    fieldsMade = { fromResults: !!train };
    if (train) {
      chosen = train;
      stepDetails();
    } else {
      chosen = null;
      if (kind === "flight") stepFlight();
      else stepFind(pre || {});
    }
    add.d.showModal();
    // A PNR typed elsewhere (the box on Today): read the booking straight away
    const pnrIn = pnr && add.d.querySelector("#jn-pnr-find");
    if (pnrIn) {
      pnrIn.value = String(pnr).replace(/\D/g, "").slice(0, 10);
      pnrIn.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
    }
  }

  function openEdit(jid) {
    onceSaved = null;
    editing = jid;
    fieldsMade = { fromResults: true };
    if (isFlight(journeyById(jid))) stepFlight();
    else stepDetails();
    add.d.showModal();
  }

  return { openAdd, openEdit, openDetail };
}
