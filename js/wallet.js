// The wallet: boarding passes on this phone, Apple-Wallet style but for every airline, including
// the Indian carriers that only email a PDF.
//
// Add a pass three ways: a screenshot, photo, the airline's PDF or a Wallet file; the camera,
// pointed at a printout or another screen; or the code's text, pasted. Track reads the barcode
// (it holds the name, booking reference, flight, date, seat and sequence number), redraws it
// crisp, and files the pass with the flight in My trips (adding the flight if it isn't there).
// At the airport the pass opens full screen, with the gate and time from the live flight, the
// screen kept awake, and with no signal at all.

import { h, svg, clock, dayLabel, IST, flightNo } from "./util.js";
import { icons } from "./icons.js";
import { loadJourneys, addJourney, flightJourney, updateJourney, isFlight } from "./journeys.js";
import { peopleBook, myName } from "./people.js";
import { readFile, readText, scanCamera, drawBarcode } from "./pass-scan.js";
import { savePasses, passesFor, removePass } from "./passes.js";
import { liveStatus } from "./know.js";
import { get as getLive } from "./live.js";

const fmtFlight = flightNo;
const tripFor = (flight, date) => loadJourneys().find((j) => isFlight(j) && j.no === flight && j.startDate === date) || null;

function sheetShell(id, titleText) {
  document.getElementById(id)?.remove();
  const titleId = `${id}-title`;
  const body = h("div", { class: "jn-sheet-body wl-add-body" });
  const title = h("h2", { class: "display", id: titleId, text: titleText });
  const closeBtn = h("button", { type: "button", class: "icon-btn", "aria-label": "Close" }, svg(icons.close));
  const d = h("dialog", { class: "sheet jn-sheet wl-add", id, "aria-labelledby": titleId }, h("div", { class: "sheet-inner" }, h("span", { class: "sheet-grab", "aria-hidden": "true" }), h("div", { class: "sheet-head" }, title, closeBtn), body));
  closeBtn.addEventListener("click", () => d.close());
  d.addEventListener("click", (e) => e.target === d && d.close());
  document.body.append(d);
  return { d, body, title };
}

/**
 * Add a boarding pass. `trip` (optional) is the flight it's for, so a pass for another flight
 * says so before it's filed.
 */
export function openAddPass({ trip = null, toast = () => {}, onSaved = () => {} } = {}) {
  const { d, body, title } = sheetShell("wallet-add", "Add a boarding pass");
  let stopCam = null;
  let closed = false;
  d.addEventListener("close", () => ((closed = true), stopCam?.(), d.remove()));

  const file = h("input", { type: "file", accept: "image/*,application/pdf,.pdf,.pkpass,application/vnd.apple.pkpass", hidden: true });
  const err = h("p", { class: "field-error", role: "alert", hidden: true });
  const fail = (msg) => ((err.textContent = msg), (err.hidden = false));

  const start = () => {
    title.textContent = "Add a boarding pass";
    err.hidden = true;
    const paste = h("textarea", { class: "jn-input wl-paste", rows: 3, placeholder: "M1SHARMA/ANANYA MS EQ7XK2P JAIBLR6E 0839 049Y026E0009 100", spellcheck: "false", autocapitalize: "characters" });
    body.replaceChildren(
      ...[
      h("p", { class: "wl-lead" }, "Any airline, any format: the PDF from the email, a screenshot, a photo of a printout, or a Wallet pass. Track reads the code on it."),
      h(
        "div",
        { class: "wl-ways" },
        h("button", { type: "button", class: "wl-way main", on: { click: () => file.click() } }, h("span", { class: "wl-way-ic" }, svg(icons.ticket)), h("span", {}, h("b", { text: "Choose a pass" }), h("small", { text: "Screenshot, photo, PDF or .pkpass" }))),
        navigator.mediaDevices?.getUserMedia ? h("button", { type: "button", class: "wl-way", on: { click: camera } }, h("span", { class: "wl-way-ic" }, svg(icons.camera)), h("span", {}, h("b", { text: "Scan it" }), h("small", { text: "Point the camera at the code" }))) : null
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
    const video = h("video", { class: "wl-video", playsinline: true, muted: true, "aria-label": "Camera" });
    const frame = h("div", { class: "wl-cam" }, video, h("i", { class: "wl-cam-frame", "aria-hidden": "true" }));
    body.replaceChildren(frame, h("p", { class: "wl-lead center", text: "Hold the code inside the frame. It reads on its own." }), h("button", { type: "button", class: "cta secondary", on: { click: () => (stopCam?.(), start()) } }, "Cancel"));
    try {
      const stop = await scanCamera(video, (c) => ((stopCam = null), found([c], "Camera")));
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
    const legs = p.legs.map((l) => {
      const t = tripFor(l.flight, l.date);
      return h(
        "div",
        { class: "wl-leg" },
        h("span", { class: "wl-leg-route" }, h("b", { text: l.from }), svg(icons.plane), h("b", { text: l.to })),
        h("span", { class: "wl-leg-meta" }, `${fmtFlight(l.flight)} · ${l.date ? dayLabel(`${l.date}T12:00:00Z`, "UTC") : "date unknown"}${l.seat ? ` · Seat ${l.seat}` : ""}`),
        h("small", { class: `wl-leg-trip${t ? " ok" : ""}`, text: t ? "Goes with your saved flight" : "Not in My trips yet: Track adds it" })
      );
    });
    const save = h("button", { type: "button", class: "cta" }, svg(icons.check), p.legs.length > 1 ? "Save both" : "Save pass");
    save.addEventListener("click", async () => {
      save.disabled = true;
      try {
        let unsaved = false; // a trip storage wouldn't take
        const recs = await savePasses(p, { format: pass.format, img, who });
        // The flights, in My trips: found, or added from the live flight data (one lookup each)
        for (const l of p.legs) {
          const t = tripFor(l.flight, l.date);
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
        d.close();
        onSaved(recs);
        toast(unsaved ? "Pass saved, but the trip couldn't be. Storage may be full or blocked." : recs.length > 1 ? "Boarding passes saved" : "Boarding pass saved", { label: "Show", run: () => openWallet({ flight: recs[0].flight, date: recs[0].date, toast }) });
      } catch {
        save.disabled = false;
        fail("Couldn't save the pass on this phone.");
      }
    });
    body.replaceChildren(
      ...[
      h(
        "div",
        { class: "wl-review" },
        img ? h("img", { class: `wl-review-code ${pass.format}`, src: img, alt: "" }) : null,
        h("div", {}, h("p", { class: "wl-review-name", text: p.name.full }), h("p", { class: "wl-review-sub tn", text: `Booking ${leg.pnr}${leg.seq ? ` · Seq ${leg.seq}` : ""}${leg.cabin ? ` · ${leg.cabin}` : ""}` }))
      ),
      ...legs,
      trip && !p.legs.some((l) => l.flight === trip.no && l.date === trip.startDate) ? h("p", { class: "banner warn" }, svg(icons.info), h("span", { text: `This pass is for ${fmtFlight(leg.flight)}, not ${fmtFlight(trip.no)}. It'll be saved with its own flight.` })) : null,
      h("p", { class: "sheet-label", text: "Whose pass?" }),
      chips,
      err,
      h("div", { class: "wl-actions" }, h("button", { type: "button", class: "cta secondary", on: { click: start } }, svg(icons.refresh), "Try another"), save),
      ].filter(Boolean)
    );
  }

  start();
  d.showModal();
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
    return h(
      "article",
      { class: "wl-pass", "aria-label": `Boarding pass, ${p.name}, ${fmtFlight(p.flight)}, ${p.from} to ${p.to}, seat ${p.seat || "not given"}` },
      h(
        "div",
        { class: "wl-head" },
        h("div", { class: "wl-head-row" }, h("span", { class: "wl-air" }, svg(icons.plane), trip?.name ? `${trip.name} ${fmtFlight(p.flight)}` : fmtFlight(p.flight)), h("span", { class: "wl-day", text: p.date ? dayLabel(`${p.date}T12:00:00Z`, "UTC") : "" })),
        h(
          "div",
          { class: "wl-route" },
          h("span", { class: "wl-end" }, h("b", { text: p.from }), h("small", { text: trip?.from.code === p.from ? trip.from.name : "" })),
          h("span", { class: "wl-mid", "aria-hidden": "true" }, h("i"), svg(icons.plane), h("i")),
          h("span", { class: "wl-end right" }, h("b", { text: p.to }), h("small", { text: trip?.to.code === p.to ? trip.to.name : "" }))
        ),
        h(
          "div",
          { class: "wl-fields head" },
          // (live details belong to the saved flight's own departure: only that pass gets them)
          field("Departs", depIso && trip?.from.code === p.from ? clock(depIso, tz) : null, trip?.from.code === p.from ? "f-dep" : ""),
          field("Gate", trip?.gate || (trip?.from.code === p.from ? "Later" : null), trip?.from.code === p.from ? "f-gate" : ""),
          field("Terminal", trip?.terminal || null, trip?.from.code === p.from ? "f-term" : "")
        )
      ),
      h(
        "div",
        { class: "wl-body" },
        h("div", { class: "wl-fields" }, field("Passenger", p.name, "wide"), field("Seat", p.seat, "big")),
        h("div", { class: "wl-fields" }, field("Booking", p.pnr), field("Seq", p.seq), field("Cabin", p.cabin)),
        h("div", { class: `wl-code ${p.format}` }, p.img ? h("img", { src: p.img, alt: `Barcode for ${p.name}` }) : h("p", { text: "This pass's code couldn't be drawn on this phone." })),
        h("p", { class: "wl-hint", text: "Show this at security and the gate. If it won't scan, turn the brightness up." }),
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
