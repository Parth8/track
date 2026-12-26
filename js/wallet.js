// The wallet: boarding passes on this phone, Apple-Wallet style but for every airline, including
// the Indian carriers that only email a PDF.
//
// Add a pass three ways: a screenshot, photo, the airline's PDF or a Wallet file; the camera,
// pointed at a printout or another screen; or the code's text, pasted. Track reads the barcode
// (it holds the name, booking reference, flight, date, seat and sequence number), redraws it
// crisp, and files the pass with the flight in My trips (adding the flight if it isn't there).
// At the airport the pass opens full screen, with the gate and time from the live flight, the
// screen kept awake, and with no signal at all.

import { closeOnBackdrop, h, svg, clock, dayLabel, longDate, addDays, todayIn, IST, flightNo } from "./util.js";
import { icons } from "./icons.js";
import { catchUpFlight } from "./catch-up.js";
import { loadJourneys, addJourney, flightJourney, flownOn, historyRow, departsFrom, passJourney, updateJourney, isFlight } from "./journeys.js";
import { peopleBook, myName } from "./people.js";
import { readFile, readText, scanCamera, drawBarcode } from "./pass-scan.js";
import { savePasses, passesFor, removePass } from "./passes.js";
import { runRecord } from "./trip-record.js";
import { airlineMark, airlineName, loadAirlines } from "./airline.js";
import { pastDates, dateLegs } from "./bcbp.js";
import { loadAirports, airportByCode } from "./airports.js";
import { km as kmBetween } from "./plans.js";
import { liveStatus } from "./know.js";
import { get as getLive } from "./live.js";

const fmtFlight = flightNo;
// The trip a pass belongs to. who (null: you): their trip on that flight, never someone else's
const tripFor = (flight, date, who) => loadJourneys().find((j) => isFlight(j) && j.no === flight && j.startDate === date && (who === undefined || (j.for || null) === (who || null))) || null;

function sheetShell(id, titleText) {
  document.getElementById(id)?.remove();
  const titleId = `${id}-title`;
  const body = h("div", { class: "jn-sheet-body wl-add-body" });
  const title = h("h2", { class: "display", id: titleId, text: titleText });
  const closeBtn = h("button", { type: "button", class: "icon-btn", "aria-label": "Close" }, svg(icons.close));
  const d = h("dialog", { class: "sheet jn-sheet wl-add", id, "aria-labelledby": titleId }, h("div", { class: "sheet-inner" }, h("span", { class: "sheet-grab", "aria-hidden": "true" }), h("div", { class: "sheet-head" }, title, closeBtn), body));
  closeBtn.addEventListener("click", () => d.close());
  closeOnBackdrop(d);
  document.body.append(d);
  return { d, body, title };
}

/* ---------------- an old pass becomes a past trip ---------------- */

/** Flown more than two days ago: past what a live look-up covers. */
const isOld = (date) => !!date && date < addDays(todayIn(IST), -2);
const weekday = (date) => new Intl.DateTimeFormat("en-GB", { weekday: "long", timeZone: "UTC" }).format(new Date(`${date}T12:00:00Z`));
let geoLoad = null;
const airportGeo = () => (geoLoad ||= fetch(new URL("../data/airport-geo.json", import.meta.url)).then((r) => (r.ok ? r.json() : {})).catch(() => ((geoLoad = null), {})));

/**
 * The trip for an old pass. In the last two weeks: how it really went, from the flight's own
 * record (the free page, never a paid look-up). Older, or not on record: the airports, the day
 * and the distance, with no times rather than made-up ones.
 */
async function oldTrip(l, extra) {
  if (l.date >= addDays(todayIn(IST), -14)) {
    const until = Date.now() + 8000; // a slow source doesn't hold the trip up: its times are filled in later (catch-up.js)
    for (const d of [todayIn(IST), addDays(todayIn(IST), -1)]) {
      const f = await Promise.race([getLive("flight", l.flight, d, { free: true }).catch(() => null), new Promise((ok) => setTimeout(ok, until - Date.now(), null))]);
      const rec = historyRow(f, { startDate: l.date, from: { code: l.from }, to: { code: l.to } });
      if (rec?.out?.sched && rec.in?.sched && f.departure?.code === l.from && f.arrival?.code === l.to) return flownOn({ ...flightJourney(f, extra), startDate: l.date }, rec);
      if (f) break;
    }
  }
  const [geo] = await Promise.all([airportGeo(), loadAirports().catch(() => null), loadAirlines()]);
  const [a, b] = [geo[l.from], geo[l.to]];
  const km = a && b ? Math.round(kmBetween({ lat: a[0], lon: a[1] }, { lat: b[0], lon: b[1] })) : null;
  return passJourney(l, { name: airlineName(l.carrier, l.date), from: airportByCode(l.from)?.name, to: airportByCode(l.to)?.name, km, ...extra });
}

/**
 * Add a boarding pass. `old`: opened to add past flights. `trip` (optional) is the flight it's for, so a pass for another flight
 * says so before it's filed.
 */
export function openAddPass({ trip = null, old = false, toast = () => {}, onSaved = () => {} } = {}) {
  const { d, body, title } = sheetShell("wallet-add", old ? "Add old boarding passes" : "Add a boarding pass");
  let stopCam = null;
  let again = null; // how the last pass came in, for "the next one"
  const added = []; // old passes made into trips in this sitting
  let closed = false;
  d.addEventListener("close", () => ((closed = true), stopCam?.(), d.remove()));

  const file = h("input", { type: "file", accept: "image/*,application/pdf,.pdf,.pkpass,application/vnd.apple.pkpass", hidden: true });
  const err = h("p", { class: "field-error", role: "alert", hidden: true });
  const fail = (msg) => ((err.textContent = msg), (err.hidden = false));

  const start = () => {
    title.textContent = old ? "Add old boarding passes" : "Add a boarding pass";
    err.hidden = true;
    const paste = h("textarea", { class: "jn-input wl-paste", rows: 3, placeholder: "M1SHARMA/ANANYA MS EQ7XK2P JAIBLR6E 0839 049Y026E0009 100", spellcheck: "false", autocapitalize: "characters" });
    body.replaceChildren(
      ...[
      h("p", { class: "wl-lead" }, old ? "Scan the code on each card, however old. Track makes the trip: no flight numbers to type." : "Any airline, any format: the PDF from the email, a screenshot, a photo of a printout, or a Wallet pass. Track reads the code on it. Old ones work too."),
      h(
        "div",
        { class: "wl-ways" },
        h("button", { type: "button", class: `wl-way${old ? "" : " main"}`, on: { click: () => file.click() } }, h("span", { class: "wl-way-ic" }, svg(icons.ticket)), h("span", {}, h("b", { text: "Choose a pass" }), h("small", { text: "Screenshot, photo, PDF or .pkpass" }))),
        navigator.mediaDevices?.getUserMedia ? h("button", { type: "button", class: `wl-way${old ? " main first" : ""}`, on: { click: camera } }, h("span", { class: "wl-way-ic" }, svg(icons.camera)), h("span", {}, h("b", { text: "Scan it" }), h("small", { text: "Point the camera at the code" }))) : null
      ),
      err,
      h(
        "details",
        { class: "wl-more" },
        h("summary", { text: "Paste the code's text instead" }),
        paste,
        h("button", { type: "button", class: "cta secondary", on: { click: () => found(readText(paste.value), "Pasted text") } }, svg(icons.check), "Read it")
      ),
      h("p", { class: "wl-fine" }, svg(icons.info), "Your pass stays on this phone. It isn't uploaded anywhere."),
      file,
      ].filter(Boolean)
    );
  };

  file.addEventListener("change", async () => {
    const f = file.files?.[0];
    file.value = "";
    if (!f) return;
    again = () => file.click();
    reading(`Reading ${f.name || "the pass"}…`);
    try {
      found(await readFile(f), f.name);
    } catch (e) {
      start();
      fail(/pdf/i.test(f.type || f.name) ? "Couldn't open that PDF here. A screenshot of the pass works too." : "Couldn't read that file. A screenshot of the pass works too.");
    }
  });

  function reading(text) {
    err.hidden = true; // an earlier "no code found" doesn't belong under a pass that reads
    body.replaceChildren(h("div", { class: "wl-reading", role: "status" }, h("span", { class: "spinner", "aria-hidden": "true" }), h("p", { text })));
  }

  async function camera() {
    title.textContent = "Scan a boarding pass";
    again = camera;
    const video = h("video", { class: "wl-video", playsinline: true, muted: true, "aria-label": "Camera" });
    const frame = h("div", { class: "wl-cam" }, video, h("i", { class: "wl-cam-frame", "aria-hidden": "true" }, h("i")));
    body.replaceChildren(frame, h("p", { class: "wl-lead center", text: "Hold the code inside the frame. It reads on its own." }), h("button", { type: "button", class: "cta secondary", on: { click: () => (stopCam?.(), start()) } }, "Cancel"));
    try {
      const stop = await scanCamera(video, (c) => ((stopCam = null), navigator.vibrate?.(30), found([c], "Camera")));
      // Closed while the camera was still starting (the permission prompt): turn it off at once
      if (closed) return void stop?.();
      stopCam = stop;
    } catch {
      start();
      fail("The camera isn't available. Allow it in your browser's settings, or choose a screenshot instead.");
    }
  }

  async function found(codes, source) {
    const pass = codes.find((c) => c.parsed);
    if (!pass) {
      start();
      return fail(codes.length ? "That code isn't a boarding pass. Boarding pass codes start with the passenger's name." : "No boarding pass code found. Try the PDF from the airline's email, or a screenshot where the whole code shows.");
    }
    reading("Getting it ready…");
    let img = null;
    try {
      img = await drawBarcode(pass.text, pass.format);
    } catch {
      img = null; // shown from its text when it can be drawn later
    }
    review(pass, img, source);
  }

  function review(pass, img, source) {
    err.hidden = true;
    const p = pass.parsed;
    const leg = p.legs[0];
    title.textContent = p.legs.length > 1 ? `${p.legs.length} flights on this pass` : "Is this right?";
    // Whose pass: yours, one of your people, or a new name from the pass itself
    const people = Object.values(peopleBook()).map((x) => x.name);
    const mine = myName();
    const guess = mine && p.name.full.toLowerCase().includes(mine.toLowerCase().split(" ")[0]) ? null : people.find((n) => p.name.first.toLowerCase() === n.toLowerCase()) || null;
    let who = trip ? trip.for || null : guess;
    const chips = h("div", { class: "wl-who", role: "radiogroup", "aria-label": "Whose pass" });
    const drawChips = () =>
      chips.replaceChildren(
        ...[null, ...new Set([...people, ...(p.name.first && !people.some((n) => n.toLowerCase() === p.name.first.toLowerCase()) ? [p.name.first] : [])])].map((n) =>
          h("button", { type: "button", role: "radio", class: "wl-who-chip", "aria-checked": String(who === n), on: { click: () => ((who = n), drawChips()) } }, n ? `${n}'s` : "Mine")
        )
      );
    drawChips();
    // The year: on the pass, or close enough to today to be sure, else yours to say
    const years = pastDates(leg.day);
    // An issue date gives only the year's last digit: on an old pass, ten years earlier fits as well
    const sameDigit = p.year === "pass" && isOld(leg.date) ? years.filter((d) => d <= leg.date && (leg.date.slice(0, 4) - d.slice(0, 4)) % 10 === 0) : [];
    let asking = leg.date && (p.year ? sameDigit.length > 1 : years.length > 0);
    let all = false;
    let changing = false; // the years again, after one is known
    const legsBox = h("div", { class: "wl-tickets" });
    const yearBox = h("div", { class: "wl-year" });
    const drawLegs = () => legsBox.replaceChildren(...p.legs.map((l, i) => ticket(p, l, { img: i ? null : img, format: pass.format, unsure: asking })));
    const drawYear = () => {
      const choose = (d) => {
        dateLegs(p, d);
        legsBox.parentElement?.classList.add("settled"); // printed once: changing the year doesn't reprint it
        asking = changing = false;
        p.year = "you";
        drawLegs();
        drawYear();
        drawSave();
      };
      const day = longDate(years[0] || leg.date || "2000-01-01").replace(/^\S+ /, "").replace(",", "");
      yearBox.hidden = !years.length || (!asking && p.year !== "you" && !isOld(leg.date));
      if (yearBox.hidden) return;
      if (!asking && !changing) {
        const change = h("button", { type: "button", class: "cta small secondary", on: { click: () => ((changing = all = true), drawYear(), yearBox.querySelector('[aria-checked="true"]')?.focus()) } }, svg(icons.edit), "Change year");
        return void yearBox.replaceChildren(h("div", { class: "wl-year-set" }, h("p", { class: "wl-year-why", text: p.year === "pass" ? "Year worked out from the pass" : "Year picked by you" }), change));
      }
      const shown = asking && sameDigit.length > 1 ? sameDigit : all ? years : years.slice(0, 8);
      if (!asking && !shown.includes(leg.date) && years.includes(leg.date)) shown.push(leg.date);
      yearBox.replaceChildren(
        h("p", { class: "sheet-label", id: "wl-year-q", text: asking ? `Which year was ${day}?` : "Year" }),
        ...(asking ? [h("p", { class: "wl-year-why", text: sameDigit.length > 1 ? `The code says the year ends in ${leg.date[3]}.` : "The code on a pass has the day but not the year." })] : []),
        h(
          "div",
          { class: "wl-years", role: "radiogroup", "aria-labelledby": "wl-year-q" },
          shown.map((d) => h("button", { type: "button", role: "radio", class: "wl-year-chip", "aria-label": `${d.slice(0, 4)}, a ${weekday(d)}`, "aria-checked": String(!asking && leg.date === d), on: { click: () => choose(d) } }, h("b", { text: d.slice(0, 4) }), h("small", { text: weekday(d).slice(0, 3) }))),
          all || years.length <= 8 || (asking && sameDigit.length > 1) ? null : h("button", { type: "button", class: "wl-year-chip more", on: { click: () => ((all = true), drawYear(), yearBox.querySelectorAll(".wl-year-chip")[8]?.focus()) } }, "Earlier")
        )
      );
    };
    const save = h("button", { type: "button", class: "cta" });
    const drawSave = () => {
      const past = isOld(leg.date) || asking;
      save.replaceChildren(svg(past ? icons.plus : icons.check), past ? (p.legs.length > 1 ? "Add trips" : "Add trip") : p.legs.length > 1 ? "Save both" : "Save pass");
      save.disabled = asking;
    };
    drawLegs();
    drawYear();
    drawSave();
    save.addEventListener("click", async () => {
      save.disabled = true;
      if (p.legs.some((l) => isOld(l.date))) save.replaceChildren(h("span", { class: "spinner", "aria-hidden": "true" }), "Adding…");
      try {
        let unsaved = false; // a trip storage wouldn't take
        const recs = await savePasses(p, { format: pass.format, img, who });
        // The flights, in My trips: found, or added from the live flight data (one lookup each)
        const past = [];
        for (const l of p.legs) {
          const t = tripFor(l.flight, l.date, who);
          if (!t && isOld(l.date)) {
            const j = addJourney(await oldTrip(l, { seat: l.seat || null, bookingCode: l.pnr || null, for: who }));
            if (j) catchUpFlight(j).catch(() => {}); // its times, gates and plane, looked up once
            if (j) past.push(j);
            else unsaved = true;
            continue;
          }
          if (t) {
            const patch = {};
            if (!t.seat && l.seat) patch.seat = l.seat;
            if (!t.bookingCode && l.pnr) patch.bookingCode = l.pnr;
            if (Object.keys(patch).length) updateJourney(t.id, patch);
            continue;
          }
          // A pass whose date couldn't be read: no lookup (it would be for the wrong day), said plainly
          if (!l.date) {
            toast(`Saved. The pass doesn't say which day ${fmtFlight(l.flight)} flies, so no trip was added. Add the flight and the pass joins it.`);
            continue;
          }
          try {
            const f = await getLive("flight", l.flight, l.date);
            if (f?.departure?.sched) {
              if (!addJourney(flightJourney(f, { seat: l.seat || null, bookingCode: l.pnr || null, for: who }))) unsaved = true;
            } else toast(`Saved. ${fmtFlight(l.flight)} on that day has no schedule yet, so no trip was added. Add the flight later and the pass joins it.`);
          } catch {
            toast(`Saved. ${fmtFlight(l.flight)} couldn't be looked up just now; add the flight and the pass will be with it.`);
          }
        }
        onSaved(recs);
        if (past.length) return done(p, past, unsaved);
        d.close();
        toast(unsaved ? "Pass saved, but the trip couldn't be. Storage may be full or blocked." : recs.length > 1 ? "Boarding passes saved" : "Boarding pass saved", { label: "Show", run: () => openWallet({ flight: recs[0].flight, date: recs[0].date, toast }) });
      } catch {
        save.disabled = false;
        fail("Couldn't save the pass on this phone.");
      }
    });
    body.replaceChildren(
      ...[
      h("div", { class: "wl-review" }, legsBox),
      yearBox,
      trip && !p.legs.some((l) => l.flight === trip.no && l.date === trip.startDate) ? h("p", { class: "banner warn" }, svg(icons.info), h("span", { text: `This pass is for ${fmtFlight(leg.flight)}, not ${fmtFlight(trip.no)}. It'll be saved with its own flight.` })) : null,
      h("p", { class: "sheet-label", text: "Whose pass?" }),
      chips,
      err,
      h("div", { class: "wl-actions" }, h("button", { type: "button", class: "cta secondary", on: { click: start } }, svg(icons.refresh), "Try another"), save),
      ].filter(Boolean)
    );
  }

  /** Added: the ticket, stamped, what it came to, and straight on to the next card. */
  function done(p, trips, unsaved) {
    if (closed) return;
    added.push(...trips);
    const km = added.reduce((n, j) => n + (j.km || 0), 0);
    title.textContent = added.length > 1 ? `${added.length} trips added` : "Trip added";
    const next = h("button", { type: "button", class: "cta", on: { click: () => (again || start)() } }, svg(again === camera ? icons.camera : icons.ticket), again === camera ? "Scan the next one" : "Add another");
    body.replaceChildren(
      ...[
        h("div", { class: "wl-review stamped" }, h("div", { class: "wl-tickets" }, p.legs.map((l) => ticket(p, l, { small: true })))),
        h("p", { class: "wl-tally tn", role: "status", text: `${trips.map((j) => `${j.from.name} to ${j.to.name}`).join(", ")} is in your past trips.${added.length > 1 && km ? ` That's ${km.toLocaleString("en-IN")} km from ${added.length} old trips.` : trips[0].km ? ` ${km.toLocaleString("en-IN")} km.` : ""}` }),
        unsaved ? h("p", { class: "field-error", text: "One flight couldn't be saved. Storage may be full or blocked." }) : null,
        h("div", { class: "wl-actions" }, h("button", { type: "button", class: "cta secondary", on: { click: () => d.close() } }, svg(icons.check), "Done"), next),
        file,
      ].filter(Boolean)
    );
    next.focus({ preventScroll: true });
  }

  start();
  d.showModal();
}

/** Who's flying, top left on every pass: the logo, the airline, the flight number under it. */
function airline(no, name, day) {
  const b = h("b", { text: name });
  if (!name) loadAirlines().then(() => (b.textContent = airlineName(no.slice(0, 2), day)));
  return h("span", { class: "wl-air" }, airlineMark(no, "l", day), h("span", { class: "wl-air-t" }, b, h("small", { class: "tn", text: fmtFlight(no) })));
}

/** A pass read back as a ticket: what the code says, set like the card it came from. */
function ticket(p, l, { img = null, format = "", unsure = false, small = false } = {}) {
  const t = unsure ? null : tripFor(l.flight, l.date);
  const field = (label, value, cls = "") => (value ? h("div", { class: `wl-field ${cls}` }, h("small", { text: label }), h("b", { class: "tn", text: value })) : null);
  const city = (code, right) => h("span", { class: `wl-end${right ? " right" : ""}` }, h("b", { text: code }), h("small", { text: airportByCode(code)?.city || "\u00a0", "data-city": code }));
  const thisYear = l.date?.slice(0, 4) === todayIn(IST).slice(0, 4);
  const day = !l.date ? "Date unknown" : unsure ? longDate(l.date).replace(/^\S+ /, "") : `${dayLabel(`${l.date}T12:00:00Z`, "UTC")}${thisYear ? "" : ` ${l.date.slice(0, 4)}`}`;
  const node = h(
    "article",
    { class: "wl-ticket" },
    h(
      "div",
      { class: "wl-head" },
      h("div", { class: "wl-head-row" }, airline(l.flight, airlineName(l.carrier, l.date), l.date), h("span", { class: "wl-day", text: day })),
      h("div", { class: "wl-route" }, city(l.from), h("span", { class: "wl-mid", "aria-hidden": "true" }, h("i"), svg(icons.plane), h("i")), city(l.to, true))
    ),
    small
      ? h("div", { class: "wl-body" }, h("div", { class: "wl-fields" }, field("Passenger", p.name.full, "wide"), field("Seat", l.seat)), h("span", { class: "wl-stamp", "aria-hidden": "true" }, h("b", { text: "Flown" }), h("small", { text: l.date })))
      : h(
          "div",
          { class: "wl-body" },
          h("div", { class: "wl-fields" }, field("Passenger", p.name.full, "wide"), field("Seat", l.seat, "big")),
          h("div", { class: "wl-fields" }, field("Booking", l.pnr), field("Seq", l.seq), field("Cabin", l.cabin)),
          img ? h("img", { class: `wl-review-code ${format}`, src: img, alt: "" }) : null,
          unsure ? null : h("small", { class: `wl-leg-trip${t ? " ok" : ""}`, text: t ? "Goes with your saved flight" : isOld(l.date) ? "Goes in your past trips" : "Not in My trips yet: Track adds it" })
        )
  );
  // The cities come from the airport list on this phone, a moment later the first time
  if (!airportByCode(l.from)) loadAirports().then(() => node.querySelectorAll("[data-city]").forEach((x) => (x.textContent = airportByCode(x.dataset.city)?.city || "")), () => {});
  return node;
}

/* ---------------- the wallet itself ---------------- */

let wakeLock = null;
let wantAwake = false;
async function keepAwake(on) {
  wantAwake = on;
  try {
    if (on && "wakeLock" in navigator) wakeLock = await navigator.wakeLock.request("screen");
    else if (!on && wakeLock) (await wakeLock.release(), (wakeLock = null));
  } catch {
    /* not offered: the screen may dim as usual */
  }
}
// The browser drops the lock when the app goes to the background: take it again on return, so
// the pass stays lit at the gate
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && wantAwake) keepAwake(true);
});

/** The boarding passes for one flight, full screen. */
export async function openWallet({ flight, date, startId = null, toast = () => {}, onChange = () => {} }) {
  const list = await passesFor(flight, date);
  if (!list.length) return;
  const trip = tripFor(flight, date);
  document.getElementById("wallet")?.remove();
  const track = h("div", { class: "wl-track" });
  const dots = h("div", { class: "wl-dots", "aria-hidden": "true" });
  const closeBtn = h("button", { type: "button", class: "wl-close", "aria-label": "Close" }, svg(icons.close));
  // Travelling together: add the next person's pass from here
  const addBtn = h("button", { type: "button", class: "wl-close", "aria-label": "Add another passenger's boarding pass" }, svg(icons.plus));
  addBtn.addEventListener("click", () => (d.close(), openAddPass({ trip, toast, onSaved: () => (onChange(), openWallet({ flight, date, toast, onChange })) })));
  const d = h(
    "dialog",
    { class: "wallet", id: "wallet", "aria-label": `Boarding passes for ${fmtFlight(flight)}` },
    h("div", { class: "wl-top" }, closeBtn, h("span", { class: "wl-top-title", text: list.length > 1 ? `${list.length} boarding passes` : "Boarding pass" }), addBtn),
    track,
    dots
  );
  closeBtn.addEventListener("click", () => d.close());
  d.addEventListener("close", () => (keepAwake(false), d.remove()));
  document.body.append(d);

  // Live details for the flight (gate, terminal, time), when it's within a day
  // The pass opens at once from this phone; the live gate, terminal and time fill in after
  // (at security, on a slow network, nothing may wait for the network)
  const depIso = trip?.dep || null;
  const tz = trip?.depTz || IST;

  const card = (p, i) => {
    const field = (label, value, cls = "") => h("div", { class: `wl-field ${cls}` }, h("small", { text: label }), h("b", { class: "tn", text: value || "--" }));
    const remove = h("button", { type: "button", class: "wl-remove" }, svg(icons.trash), "Remove");
    remove.addEventListener("click", async () => {
      const undo = await removePass(p.id);
      d.close();
      onChange();
      toast("Boarding pass removed", { label: "Undo", run: async () => (await undo(), onChange()) });
    });
    const old = isOld(p.date);
    const mine = trip?.from.code === p.from; // live details belong to the saved flight's own departure
    const flown = mine && old ? runRecord("flight", trip.no, trip.startDate)?.dep : null;
    const at = mine ? { gate: flown?.gate || departsFrom(trip).gate, terminal: flown?.terminal || departsFrom(trip).terminal } : {};
    const departs = depIso && !trip.noTimes && mine ? clock(depIso, tz) : null;
    return h(
      "article",
      { class: "wl-pass", "aria-label": `Boarding pass, ${p.name}, ${fmtFlight(p.flight)}, ${p.from} to ${p.to}, seat ${p.seat || "not given"}` },
      h(
        "div",
        { class: "wl-head" },
        h("div", { class: "wl-head-row" }, airline(p.flight, trip?.name || airlineName(p.carrier, p.date), p.date), h("span", { class: "wl-day", text: !p.date ? "" : `${dayLabel(`${p.date}T12:00:00Z`, "UTC")}${old && p.date.slice(0, 4) !== todayIn(IST).slice(0, 4) ? ` ${p.date.slice(0, 4)}` : ""}` })),
        h(
          "div",
          { class: "wl-route" },
          h("span", { class: "wl-end" }, h("b", { text: p.from }), h("small", { text: trip?.from.code === p.from ? trip.from.name : "" })),
          h("span", { class: "wl-mid", "aria-hidden": "true" }, h("i"), svg(icons.plane), h("i")),
          h("span", { class: "wl-end right" }, h("b", { text: p.to }), h("small", { text: trip?.to.code === p.to ? trip.to.name : "" }))
        ),
        // An old pass with nothing kept about the flight has no row of dashes
        old && !at.gate && !at.terminal && !departs ? null : h(
          "div",
          { class: "wl-fields head" },
          // (live details belong to the saved flight's own departure: only that pass gets them)
          field("Departs", departs, mine ? "f-dep" : ""),
          field("Gate", at.gate || (mine && !old ? "Later" : null), mine ? "f-gate" : ""),
          field("Terminal", at.terminal, mine ? "f-term" : "")
        )
      ),
      h(
        "div",
        { class: "wl-body" },
        h("div", { class: "wl-fields" }, field("Passenger", p.name, "wide"), field("Seat", p.seat, "big")),
        h("div", { class: "wl-fields" }, field("Booking", p.pnr), field("Seq", p.seq), field("Cabin", p.cabin)),
        h("div", { class: `wl-code ${p.format}` }, p.img ? h("img", { src: p.img, alt: `Barcode for ${p.name}` }) : h("p", { text: "This pass's code couldn't be drawn on this phone." })),
        old ? null : h("p", { class: "wl-hint", text: "Show this at security and the gate. If it won't scan, turn the brightness up." }),
        remove
      )
    );
  };
  track.append(...list.map(card));
  dots.append(...list.map(() => h("i")));
  const at = Math.max(0, list.findIndex((p) => p.id === startId));
  const mark = () => {
    const k = Math.round(track.scrollLeft / Math.max(1, track.clientWidth));
    [...dots.children].forEach((x, i) => x.classList.toggle("on", i === k));
  };
  track.addEventListener("scroll", mark, { passive: true });
  d.showModal();
  track.scrollLeft = at * track.clientWidth;
  mark();
  keepAwake(true);
  if (trip)
    liveStatus(trip)
      .then((live) => {
        if (!live || !d.isConnected) return;
        const set = (cls, v) => v && d.querySelectorAll(`.${cls} b`).forEach((b) => b.textContent !== String(v) && ((b.textContent = v), b.closest(".wl-field").classList.add("fresh")));
        set("f-dep", live.dep ? clock(live.dep, tz) : null);
        set("f-gate", live.gate);
        set("f-term", live.terminal);
      })
      .catch(() => {});
}
