// Journeys: the list, one journey (its map, its legs, what lies between them), adding a leg, and
// a journey someone shared. Loaded when you first open the Journeys tab.

import { closeOnBackdrop, h, svg, clock, duration, fmtMin, LATE_FROM, addDays, todayIn, IST, flightNo } from "./util.js";
import { icons } from "./icons.js";
import { drawPlanMap, modeIcon } from "./plan-map.js";
import {
  MODES,
  MODE_NAME,
  loadPlans,
  PLAN_MAX,
  legTitle,
  planById,
  createPlan,
  updatePlan,
  removePlan,
  addLeg,
  updateLeg,
  removeLeg,
  legFromTrip,
  resolveLeg,
  legStates,
  planSummary,
  between,
  chainsIn,
  shareable,
  fromShared,
  stationGeo,
  rememberStations,
  onPlansChange,
} from "./plans.js";
import { shortLink, fetchShort, unpackShare } from "./links.js";
import { isTrackable } from "./journeys.js";
import { deviceZone, zoneCity, offsetMin } from "./tz.js";
import { api } from "./api.js";
import { withExpected, knockOns } from "./knock-on.js";
import { knockCard } from "./knock-ui.js";

const LOCAL_MODES = ["train", "bus", "car", "metro", "ferry", "walk", "other"];
const NOUN = { train: "train", flight: "flight", bus: "bus", car: "ride", metro: "metro", ferry: "ferry", walk: "walk", other: "leg" };
const LINE_HINT = { train: "Train name or number on your ticket", bus: "Bus number or operator", car: "Cab, taxi or who's driving", metro: "Line, like Purple line", ferry: "Ferry or operator", walk: "", other: "What it is" };

/* ---------------- where places are ---------------- */

let airportGeo = null;
let airportGeoLoad = null;
function loadAirportGeo() {
  airportGeoLoad ||= fetch(new URL("../data/airport-geo.json", import.meta.url))
    .then((r) => (r.ok ? r.json() : {}))
    .then((g) => (airportGeo = g))
    .catch(() => ((airportGeoLoad = null), {}));
  return airportGeoLoad;
}
/** Coordinates for a station or airport code, when this phone knows them. */
function geo(code, flight) {
  if (!code) return null;
  const g = flight ? airportGeo?.[code] : stationGeo()[code];
  return g ? { lat: g[0], lon: g[1] } : null;
}

const dayShort = (iso, tz) => new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: tz }).format(new Date(iso));
const dayKey = (iso, tz) => new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date(iso));
const mapsTo = (leg) => {
  const q = (p) => (Number.isFinite(p.lat) ? `${p.lat},${p.lon}` : encodeURIComponent(p.name));
  const how = leg.mode === "walk" ? "walking" : leg.mode === "car" ? "driving" : "transit";
  return `https://www.google.com/maps/dir/?api=1&origin=${q(leg.from)}&destination=${q(leg.to)}${leg.mode ? `&travelmode=${how}` : ""}`;
};

/** A place in words: its name, else its code; and a leg's two ends, or the one that's known. */
const placeName = (x) => x?.name || x?.code || "";
const ends = (a, b) => [placeName(a), placeName(b)].filter(Boolean).join(" to ");

/** A time inside a sentence: "1:00 AM" never splits over two lines. */
const timeIn = (iso, tz) => (iso ? clock(iso, tz || IST).replace(" ", "\u00a0") : "");
const zoneWord = (tz) => (tz === "Asia/Kolkata" || tz === "Asia/Calcutta" ? "India" : zoneCity(tz));
// Phones name India's zone either way (Kolkata or the older Calcutta)
const sameZone = (a, b) => a === b || zoneWord(a) === zoneWord(b);

/* ================================================================== */

export function createPlansView({ root, navigate, toast, tripById, allTrips, openAddTrip, tripStage, openTrip, refreshLegs }) {
  let map = null;
  let watch = null;
  let me = null;
  let showing = null; // { id } or { shared }
  let mapBoxEl = null;
  const resolved = (plan) => plan.legs.map((l) => withExpected(resolveLeg(l, tripById, geo)));

  onPlansChange(() => {
    if (!root.hidden && showing && !showing.shared) paint();
  });

  function stopFollowing() {
    if (watch != null) navigator.geolocation?.clearWatch(watch);
    watch = null;
  }
  function leave() {
    stopFollowing();
    map?.destroy();
    map = null;
    mapBoxEl = null;
  }

  /* ---------------- the list ---------------- */

  function paintList() {
    leave();
    document.title = "Journeys · Track";
    // What's still to come first, soonest at the top; finished journeys after, the latest first
    const nowMs = Date.now();
    const done = (p) => planSummary(p, nowMs).stage === "done";
    const plans = loadPlans().sort((a, b) => done(a) - done(b) || (done(a) ? (planSummary(b).start ?? 0) - (planSummary(a).start ?? 0) : (planSummary(a).start ?? Infinity) - (planSummary(b).start ?? Infinity)));
    const head = h("header", { class: "page-head" }, h("p", { class: "greet", text: "Trips with more than one leg" }), h("h1", { class: "display", id: "plans-title", tabindex: "-1", "data-focus": "", text: "Journeys" }));
    const add = h("button", { type: "button", class: "cta", on: { click: () => startNew() } }, svg(icons.plus), "New journey");

    // Trips you saved that join up (the train gets in, then the flight leaves from there)
    const offers = chainsIn(allTrips(), plans).filter((c) => !dismissed().includes(c.map((j) => j.id).join("+")));
    const offerCards = offers.slice(0, 2).map((chain) => {
      const key = chain.map((j) => j.id).join("+");
      const a = chain[0];
      const z = chain.at(-1);
      return h(
        "section",
        { class: "pl-offer", "aria-label": "Trips that connect" },
        h("p", { class: "pl-offer-k", text: "These trips connect" }),
        h("p", { class: "pl-offer-t" }, chain.map((j) => `${j.kind === "flight" ? "Flight" : "Train"} ${j.no}`).join(", then "), h("small", { text: `${ends(a.from, z.stopOverride || z.to)}, ${dayShort(a.dep, a.depTz || IST)}` })),
        h(
          "div",
          { class: "pl-offer-acts" },
          h("button", { type: "button", class: "cta small", on: { click: () => fromChain(chain) } }, svg(icons.route), "Make them one journey"),
          h("button", { type: "button", class: "cta small secondary", on: { click: () => (dismiss(key), paintList()) } }, "Not now")
        )
      );
    });

    const cards = plans.map((p) => planCard(p));
    const empty = !plans.length
      ? h(
          "div",
          { class: "pl-empty" },
          h("span", { class: "pl-empty-ic", "aria-hidden": "true" }, svg(icons.route)),
          h("h2", { text: "Plan the whole way" }),
          h("p", { text: "A journey holds every leg of a trip: the cab to the station, the train, the flight after it, the metro at the other end. See it on a map, with the time between legs, and share it." })
        )
      : null;
    root.replaceChildren(...[head, ...offerCards, empty, cards.length ? h("div", { class: "pl-cards" }, cards) : null, h("div", { class: "pl-actions" }, add)].filter(Boolean));
  }

  function planCard(p) {
    const legs = resolved(p);
    const sum = planSummary({ legs });
    const tz = legs[0]?.tz || IST;
    const when = sum.start ? (sum.end && dayKey(sum.end, tz) !== dayKey(sum.start, tz) ? `${dayShort(sum.start, tz)} to ${dayShort(sum.end, legs.at(-1)?.arrTz || tz)}` : dayShort(sum.start, tz)) : "No dates yet";
    const stage = { empty: null, planned: null, on: { cls: "live", text: "On now" }, done: { cls: "info", text: "Done" } }[sum.stage];
    const nextAt = sum.states.findIndex((s) => s === "now" || s === "next");
    const nl = nextAt >= 0 ? legs[nextAt] : null;
    const route = legs.length ? ends(legs[0].from, legs.at(-1).to) : "No legs yet";
    const name = p.name || "Journey";
    return h(
      "button",
      { type: "button", class: "pl-card", on: { click: () => navigate({ v: "plans", id: p.id }) }, "aria-label": `${name}. ${route}. ${when}. ${legs.length} leg${legs.length === 1 ? "" : "s"}.${stage ? ` ${stage.text}.` : ""}` },
      h("span", { class: "pl-card-top", "aria-hidden": "true" }, h("b", { text: name }), stage ? h("span", { class: `chip small ${stage.cls}`, text: stage.text }) : null),
      h("span", { class: "pl-card-route", "aria-hidden": "true", text: route }),
      h("span", { class: "pl-card-meta", "aria-hidden": "true" }, h("span", { class: "pl-modes" }, legs.slice(0, 8).map((l) => h("i", { class: `pl-mode m-${l.mode}` }, svg(modeIcon(l.mode))))), h("span", { text: when })),
      nl ? h("span", { class: "pl-card-next", "aria-hidden": "true", text: `${sum.states[nextAt] === "now" ? "Now" : "Next"}: ${legTitle(nl)}${nl.dep ? ` · ${dayShort(nl.dep, nl.tz)}, ${timeIn(nl.dep, nl.tz)}` : ""}` }) : null
    );
  }

  const DISMISS = "plans-offers-off";
  const dismissed = () => {
    try {
      return JSON.parse(localStorage.getItem(DISMISS) || "[]");
    } catch {
      return [];
    }
  };
  const dismiss = (key) => {
    try {
      localStorage.setItem(DISMISS, JSON.stringify([...dismissed(), key].slice(-50)));
    } catch {
      /* it just asks again */
    }
  };

  async function fromChain(chain) {
    await loadAirportGeo();
    const a = chain[0];
    const z = chain.at(-1);
    const p = createPlan(`${a.from.name.split(" ")[0]} to ${(z.stopOverride || z.to).name.replace(/\s*\(.*\)$/, "")}`, chain.map((j) => legFromTrip(j, geo)));
    if (!p) return toast("Couldn't save on this device. Storage may be full or blocked.");
    toast("Journey made from your trips");
    navigate({ v: "plans", id: p.id });
  }

  function startNew() {
    if (loadPlans().length >= PLAN_MAX) return toast(`This phone keeps ${PLAN_MAX} journeys. Delete one you no longer need to start another.`);
    const p = createPlan("New journey");
    if (!p) return toast("Couldn't save on this device. Storage may be full or blocked.");
    navigate({ v: "plans", id: p.id, add: "1" });
  }

  /* ---------------- one journey ---------------- */

  async function paintPlan(id, { addNow = false } = {}) {
    const plan = planById(id);
    if (!plan) {
      root.replaceChildren(h("header", { class: "page-head" }, h("h1", { class: "display", tabindex: "-1", "data-focus": "", text: "Journey not found" })), h("p", { class: "pl-note", text: "It may have been deleted on this phone." }), h("button", { type: "button", class: "cta", on: { click: () => navigate({ v: "plans" }) } }, svg(icons.route), "All journeys"));
      return;
    }
    await loadAirportGeo();
    // Stations this phone hasn't seen on a run yet: read the run (trains are free) to place them
    placeTrains(plan);
    drawPlan(plan, { editable: true });
    refreshLegs?.(resolved(plan).map((l) => l.trip).filter(Boolean));
    if (addNow) {
      openAddLeg(plan.id);
      // The sheet is open now: take "add" out of the address, so Back or a reload doesn't reopen it
      const u = new URL(location.href);
      u.searchParams.delete("add");
      history.replaceState(history.state, "", u);
    }
  }

  async function placeTrains(plan) {
    const missing = resolved(plan).filter((l) => l.mode === "train" && l.no && l.trip && (!Number.isFinite(l.from.lat) || !Number.isFinite(l.to.lat)));
    for (const l of missing.slice(0, 3)) {
      try {
        const { sharedRun } = await import("./know.js");
        const run = await sharedRun("train", l.no, l.trip.startDate);
        if (run?.stops) rememberStations(run.stops);
      } catch {
        /* the leg is listed, just not drawn */
      }
    }
    if (missing.length && showing?.id === plan.id && !root.hidden) drawPlan(planById(plan.id) || plan, { editable: true, keepView: true });
  }

  function drawPlan(plan, { editable, keepView = false, sharedId = null } = {}) {
    const legs = editable ? resolved(plan) : plan.legs;
    const now = Date.now();
    const states = legStates(legs, now);
    const sum = planSummary({ legs }, now);
    const name = plan.name || "Journey";
    document.title = `${name} · Journeys · Track`;

    const back = h("button", { type: "button", class: "icon-btn", "aria-label": "Back to Journeys", on: { click: () => navigate({ v: "plans" }) } }, svg(icons.back));
    const title = h("h1", { class: "display pl-title", id: "plan-title", tabindex: "-1", "data-focus": "", text: name });
    const rename = editable
      ? h("button", { type: "button", class: "icon-btn pl-rename", "aria-label": "Rename this journey", on: { click: () => renameInline() } }, svg(icons.edit))
      : null;
    function renameInline() {
      const input = h("input", { class: "jn-input pl-name-input", value: name, maxlength: "60", "aria-label": "Journey name" });
      const done = () => {
        const v = input.value.trim();
        if (v && v !== name) updatePlan(plan.id, { name: v });
        else drawPlan(planById(plan.id), { editable: true, keepView: true });
      };
      input.addEventListener("keydown", (e) => e.key === "Enter" && input.blur());
      input.addEventListener("blur", done, { once: true });
      title.replaceWith(input);
      rename.hidden = true;
      input.focus();
      input.select();
    }
    const tz0 = legs[0]?.tz || IST;
    // Every time in one zone that isn't this phone's: said once here, not on each leg
    const zones = legs.filter((l) => l.dep).flatMap((l) => [l.tz || IST, l.arrTz || l.tz || IST]);
    const zoneOnce = zones.length > 0 && !sameZone(tz0, deviceZone()) && zones.every((z) => sameZone(z, tz0));
    const sub = [sum.start ? dayShort(sum.start, tz0) + (sum.end && dayKey(sum.end, tz0) !== dayKey(sum.start, tz0) ? ` to ${dayShort(sum.end, legs.at(-1)?.arrTz || tz0)}` : "") : null, `${legs.length} leg${legs.length === 1 ? "" : "s"}`, zoneOnce ? `Times in ${zoneWord(tz0)}` : null].filter(Boolean).join(" · ");
    const bar = h("div", { class: "topbar" }, back, h("div", { class: "topbar-title" }, h("strong", { text: sharedId != null ? "Shared journey" : "Journey" })), rename || h("span", { class: "tb-gap" }));
    const head = h("header", { class: "page-head pl-head" }, title, h("p", { class: "greet pl-sub", text: sub }));

    // The map: legs with both ends placed are drawn; the rest are listed below it
    // One map box per journey on screen, kept across repaints so the map (and your view of it) stays
    const reuse = keepView && map && mapBoxEl;
    const mapBox = reuse ? mapBoxEl : h("div", { class: "pl-map" });
    mapBoxEl = mapBox;
    const drawn = legs.filter((l) => [l.from.lat, l.from.lon, l.to.lat, l.to.lon].every(Number.isFinite));
    const pill = (l) => {
      const tz = l.tz || IST;
      const t = l.dep ? timeIn(l.dep, tz) : "";
      return l.mode === "train" || l.mode === "flight" ? `${l.mode === "flight" ? flightNo(l.no) : l.no || "Train"}${t ? ` · ${t}` : ""}` : `${l.line || MODE_NAME[l.mode]}${t ? ` · ${t}` : ""}`;
    };
    const mapLegs = drawn.map((l) => ({ id: l.id || l.no, mode: l.mode, from: l.from, to: l.to, label: pill(l), state: states[legs.indexOf(l)] }));
    const unplaced = legs.length - drawn.length;
    const follow = h("button", { type: "button", class: "pl-follow", "aria-pressed": String(watch != null), on: { click: () => (watch != null ? (stopFollowing(), map?.update({ me: null, follow: false }), (me = null), (follow.ariaPressed = "false"), (follow.lastChild.textContent = "Show me on the map")) : askLocation(follow)) } }, svg(icons.pin), h("span", { class: "pill-label", text: watch != null ? "Following you" : "Show me on the map" }));
    const mapNote = unplaced ? h("p", { class: "pl-note", text: `${unplaced === legs.length ? "No leg" : `${unplaced} leg${unplaced === 1 ? "" : "s"}`} ${unplaced === 1 && unplaced !== legs.length ? "isn't" : "aren't"} on the map: places typed by name can't be placed without a connection. They're listed below.` }) : null;

    // Where you are in it: the leg on now, or the next one
    const at = states.findIndex((s) => s === "now");
    const nx = at >= 0 ? at : states.indexOf("next");
    const nowCard = nx >= 0 && legs[nx].dep ? nowLine(legs[nx], states[nx], now) : null;

    // Something's late or cancelled, and it reaches the legs after it: said first
    const knock = knockCard(knockOns(legs, now));

    // The legs, with what lies between each pair
    const list = h("ol", { class: "pl-legs" });
    legs.forEach((l, i) => {
      list.append(legRow(l, states[i], plan, editable, sharedId, zoneOnce));
      if (i < legs.length - 1) {
        const b = between(l, legs[i + 1]);
        const row = b && betweenRow(b, plan, l, legs[i + 1], editable);
        if (row) list.append(row);
      }
    });

    const acts = h(
      "div",
      { class: "pl-actions" },
      editable ? h("button", { type: "button", class: "cta", on: { click: () => openAddLeg(plan.id) } }, svg(icons.plus), legs.length ? "Add a leg" : "Add the first leg") : null,
      legs.length ? h("button", { type: "button", class: `cta${editable ? " secondary" : ""}`, on: { click: () => share(plan, legs) } }, svg(icons.share), "Share journey") : null,
      sharedId != null ? h("button", { type: "button", class: "cta", on: { click: () => saveShared(plan, sharedId) } }, svg(icons.bookmark || icons.plus), "Save to my journeys") : null,
      editable ? h("button", { type: "button", class: "cta secondary danger-soft", on: { click: () => deletePlan(plan) } }, svg(icons.trash), "Delete journey") : null
    );
    const sharedBanner = sharedId != null ? h("p", { class: "pl-shared", role: "note", text: "Someone shared this journey with you. It's only on your phone if you save it." }) : null;

    root.replaceChildren(...[bar, head, sharedBanner, knock, h("div", { class: "pl-body" }, nowCard, h("div", { class: "col pl-where" }, mapBox, drawn.length ? h("div", { class: "pl-map-foot" }, follow) : null, mapNote), h("div", { class: "col pl-rest" }, list, acts))].filter(Boolean));

    if (reuse) map.update({ legs: mapLegs, me });
    else {
      map?.destroy();
      map = drawPlanMap(mapBox, {
        legs: mapLegs,
        me,
        follow: watch != null,
        onPill: (legId) => root.querySelector(`[data-leg="${CSS.escape(legId)}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" }),
        onMove: () => map?.update({ follow: false }),
      });
    }
  }

  function nowLine(l, state, now) {
    const tz = l.tz || IST;
    const dep = l.expDep || l.dep;
    const mins = Math.round((Date.parse(dep) - now) / 60000);
    const when = state === "now" ? (l.arr ? `due at ${placeName(l.to)} ${timeIn(l.expArr || l.arr, l.arrTz || tz)}` : "on now") : mins < 60 * 36 ? `in ${duration(mins * 60000)}` : `on ${dayShort(dep, tz)}`;
    return h(
      "section",
      { class: `pl-now${state === "now" ? " on" : ""}`, "aria-label": state === "now" ? "On now" : "Next" },
      h("i", { class: `pl-mode m-${l.mode}`, "aria-hidden": "true" }, svg(modeIcon(l.mode))),
      h("div", {}, h("small", { text: state === "now" ? "On now" : "Next" }), h("b", { text: `${legTitle(l)}, ${when}` }), h("span", { text: [`${placeName(l.from)} ${timeIn(dep, tz)}`.trim(), placeName(l.to)].filter(Boolean).join(" to ") })),
      l.trip ? h("button", { type: "button", class: "cta small", on: { click: () => openTrip(l.trip) } }, svg(isTrackable(l.trip) ? icons.signal : icons.next), isTrackable(l.trip) ? "Live status" : "Trip details") : null
    );
  }

  function legRow(l, state, plan, editable, sharedId, zoneOnce) {
    const tz = l.tz || IST;
    const atz = l.arrTz || tz;
    const st = l.trip ? tripStage(l.trip) : null;
    const chip = l.cancelled ? { cls: "bad", text: "Cancelled" } : st === "onway" ? { cls: "live", text: "On its way" } : st === "arrived" || st === "past" ? { cls: "ok", text: l.mode === "flight" ? "Landed" : "Arrived" } : st === "unreported" ? { cls: "info", text: "Not reported" } : state === "done" ? { cls: "info", text: "Done" } : null;
    const zone = !zoneOnce && !sameZone(tz, deviceZone()) ? ` (${zoneWord(tz)} time)` : "";
    const times = l.dep ? `${dayShort(l.dep, tz)} · ${timeIn(l.dep, tz)}${l.arr ? ` to ${dayKey(l.arr, atz) !== dayKey(l.dep, tz) ? `${dayShort(l.arr, atz)}, ` : ""}${timeIn(l.arr, atz)}` : ""}${zone}` : "No time set";
    const slip = l.arr && l.expArr && !l.cancelled ? Math.round((Date.parse(l.expArr) - Date.parse(l.arr)) / 60000) : 0;
    const now = slip >= LATE_FROM ? `${l.arrived ? "Got in" : "Now due"} ${timeIn(l.expArr, atz)}, ${fmtMin(slip)} late` : null;
    const open = () => openLeg(l, plan, editable, sharedId);
    return h(
      "li",
      { class: `pl-leg s-${state}`, "data-leg": l.id || l.no },
      h("span", { class: `pl-dot m-${l.mode}`, "aria-hidden": "true" }, svg(modeIcon(l.mode))),
      h(
        "button",
        { type: "button", class: "pl-leg-main", on: { click: open }, "aria-label": `${legTitle(l)}, ${ends(l.from, l.to)}. ${times}.${now ? ` ${now}.` : ""}${chip ? ` ${chip.text}.` : ""}` },
        h("span", { class: "pl-leg-top", "aria-hidden": "true" }, h("b", { text: legTitle(l) }), chip ? h("span", { class: `chip small ${chip.cls}`, text: chip.text }) : null),
        h("span", { class: "pl-leg-route", "aria-hidden": "true", text: ends(l.from, l.to) }),
        h("span", { class: "pl-leg-time", "aria-hidden": "true", text: times }),
        now ? h("span", { class: "pl-leg-now", "aria-hidden": "true", text: now }) : null
      )
    );
  }

  /** The time between two legs when the latest times have moved it. */
  const gapNow = (b) => `${b.minutes < 0 ? `The next leg now leaves ${fmtMin(b.minutes)} before this one gets in` : `${fmtMin(b.minutes)} between legs now`}${b.planned >= 0 ? `, planned ${fmtMin(b.planned)}` : ""}.`;

  function betweenRow(b, plan, a, next, editable) {
    if (b.kind === "gap") {
      const far = b.km != null ? ` (${b.km < 10 ? b.km.toFixed(1) : Math.round(b.km)} km)` : "";
      return h(
        "li",
        { class: "pl-between gap" },
        h("span", { text: `From ${b.from.name} to ${b.to.name}${far}: how will you get there?${b.minutes != null && b.minutes !== b.planned ? ` ${gapNow(b)}` : ""}` }),
        h("a", { class: "cta small secondary", href: mapsTo({ from: b.from, to: b.to }), target: "_blank", rel: "noopener" }, svg(icons.pin), "Google Maps"),
        editable ? h("button", { type: "button", class: "cta small secondary", on: { click: () => openLocal(plan.id, { mode: b.km != null && b.km < 1.5 ? "walk" : "car", from: b.from, to: b.to, dep: a.arr || null }) } }, svg(icons.plus), "Add it") : null
      );
    }
    if (b.kind === "stay") return h("li", { class: "pl-between stay" }, h("span", { text: `${duration(b.minutes * 60000)} in ${b.place}` }));
    // The time between them as planned; whether it's enough depends on traffic and queues
    const moved = b.minutes !== b.planned;
    if (moved) return h("li", { class: `pl-between${b.overlap ? " overlap" : ""}`, role: "note" }, h("span", { text: b.overlap ? gapNow(b) : `At ${b.place}: ${gapNow(b)}` }));
    if (b.overlap) return h("li", { class: "pl-between overlap", role: "note" }, h("span", { text: `By the times saved, the next leg leaves ${fmtMin(-b.minutes)} before this one gets in.` }));
    return h("li", { class: "pl-between" }, h("span", { text: `${fmtMin(b.minutes)} at ${b.place} between legs, as planned` }));
  }

  /* ---------------- a leg ---------------- */

  const sheet = makeSheet("plan-leg");

  function openLeg(l, plan, editable, sharedId) {
    sheet.title.textContent = legTitle(l);
    const tz = l.tz || IST;
    const row = (k, v) => (v ? h("div", { class: "jn-row" }, h("span", { text: k }), h("span", { text: v })) : null);
    const acts = [
      l.trip ? h("button", { type: "button", class: "cta", on: { click: () => (sheet.d.close(), openTrip(l.trip)) } }, svg(isTrackable(l.trip) ? icons.signal : icons.next), isTrackable(l.trip) ? "Live status and details" : "Trip details") : null,
      !l.trip && sharedId != null && (l.mode === "train" || l.mode === "flight") && l.no && l.dep
        ? h("button", { type: "button", class: "cta", on: { click: () => (sheet.d.close(), navigate(l.mode === "train" ? { m: "train", no: l.no, d: dayKey(l.dep, tz), s: l.to.code || null } : { m: "flight", no: l.no, d: dayKey(l.dep, tz) })) } }, svg(icons.signal), "Live status")
        : null,
      h("a", { class: "cta secondary", href: mapsTo(l), target: "_blank", rel: "noopener" }, svg(icons.pin), "Directions in Google Maps"),
      editable && !l.trip ? h("button", { type: "button", class: "cta secondary", on: { click: () => (sheet.d.close(), openLocal(plan.id, l)) } }, svg(icons.edit), "Edit") : null,
      editable
        ? h(
            "button",
            {
              type: "button",
              class: "cta secondary danger-soft",
              on: {
                click: () => {
                  sheet.d.close();
                  const undo = removeLeg(plan.id, l.id);
                  toast(l.trip ? "Leg removed. The trip stays in Trips." : "Leg removed", { label: "Undo", run: undo });
                },
              },
            },
            svg(icons.trash),
            "Remove from journey"
          )
        : null,
    ];
    sheet.body.replaceChildren(
      h(
        "div",
        { class: "jn-rows" },
        row("From", placeName(l.from)),
        row("To", placeName(l.to)),
        row("Leaves", l.dep ? `${dayShort(l.dep, tz)}, ${timeIn(l.dep, tz)}` : null),
        row("Arrives", l.arr ? `${dayShort(l.arr, l.arrTz || tz)}, ${timeIn(l.arr, l.arrTz || tz)}` : null),
        row("Times are", sameZone(tz, deviceZone()) ? null : `${zoneWord(tz)} time`)
      ),
      h("div", { class: "pl-sheet-acts" }, acts.filter(Boolean))
    );
    sheet.d.showModal();
  }

  /* ---------------- adding a leg ---------------- */

  function openAddLeg(planId) {
    const plan = planById(planId);
    if (!plan) return;
    sheet.title.textContent = "Add a leg";
    const inPlan = new Set(plan.legs.map((l) => l.tripId).filter(Boolean));
    const now = Date.now();
    const yours = allTrips()
      .filter((j) => !inPlan.has(j.id) && !j.noTimes && Date.parse(j.arr || j.dep) > now - 2 * 86400000)
      .sort((a, b) => Date.parse(a.dep) - Date.parse(b.dep))
      .slice(0, 8);
    const attach = async (j) => {
      await loadAirportGeo();
      addLeg(planId, legFromTrip(j, geo));
      sheet.d.close();
      toast(`${j.kind === "flight" ? "Flight" : "Train"} ${j.no} added`);
    };
    const tripBtn = (j) =>
      h(
        "button",
        { type: "button", class: "pl-pick", on: { click: () => attach(j) } },
        h("i", { class: `pl-mode m-${j.kind === "flight" ? "flight" : "train"}`, "aria-hidden": "true" }, svg(modeIcon(j.kind === "flight" ? "flight" : "train"))),
        h("span", {}, h("b", { text: `${j.kind === "flight" ? "Flight" : "Train"} ${j.no}${j.for ? ` · ${j.for}'s` : ""}` }), h("small", { text: `${ends(j.from, j.stopOverride || j.to)} · ${dayShort(j.dep, j.depTz || IST)}` }))
      );
    const modeBtn = (m) => h("button", { type: "button", class: "pl-modebtn", on: { click: () => (m === "train" || m === "flight" ? newTrip(planId, m) : openLocal(planId, { mode: m })) } }, h("i", { class: `pl-mode m-${m}`, "aria-hidden": "true" }, svg(modeIcon(m))), h("span", { text: m === "train" ? "A new train" : m === "flight" ? "A new flight" : MODE_NAME[m] }));
    sheet.body.replaceChildren(
      ...[yours.length ? h("p", { class: "sheet-label", text: "From your trips" }) : null,
      yours.length ? h("div", { class: "pl-picks" }, yours.map(tripBtn)) : null,
      h("p", { class: "sheet-label", text: "Something new" }),
      h("div", { class: "pl-modes-grid" }, MODES.map(modeBtn)),
      h("button", { type: "button", class: "cta secondary", on: { click: () => openLocal(planId, { mode: "train" }) } }, svg(modeIcon("train")), "Add a train outside India"),
      h("p", { class: "pl-note", text: "Indian trains and flights anywhere are looked up and saved in Trips too, so they get live status. Everything else keeps the times you type." })].filter(Boolean)
    );
    if (!sheet.d.open) sheet.d.showModal();
  }

  function newTrip(planId, kind) {
    sheet.d.close();
    openAddTrip(kind, async (j) => {
      if (!j) return;
      await loadAirportGeo();
      addLeg(planId, legFromTrip(j, geo));
      toast(`Added to ${planById(planId)?.name || "the journey"} too`);
    });
  }

  /** A bus, cab, metro, ferry, walk or anything else: what you type, in this phone's time. */
  function openLocal(planId, pre = {}) {
    const plan = planById(planId);
    if (!plan) return;
    const editing = pre.id && plan.legs.some((l) => l.id === pre.id) ? pre : null;
    let mode = pre.mode || "car";
    const legs = resolved(plan);
    const last = legs.filter((l) => l.arr || l.dep).at(-1);
    let tz = editing?.tz || deviceZone();
    let from = pre.from || (!editing && last ? last.to : null);
    let to = pre.to || null;
    sheet.title.textContent = editing ? `Edit ${NOUN[mode]}` : "Add a leg";
    const err = h("p", { class: "field-error", role: "alert", hidden: true });

    const seg = h("div", { class: "segmented pl-seg", role: "radiogroup", "aria-label": "How" });
    const paintSeg = () =>
      seg.replaceChildren(
        ...LOCAL_MODES.map((m) => h("button", { type: "button", role: "radio", "aria-checked": String(m === mode), on: { click: () => ((mode = m), paintSeg(), (line.placeholder = LINE_HINT[m]), (lineWrap.hidden = m === "walk")) } }, svg(modeIcon(m)), h("span", { text: MODE_NAME[m].split(" ")[0] })))
      );
    paintSeg();

    const placeField = (label, place, set, { here = false } = {}) => {
      const input = h("input", { class: "jn-input", type: "text", value: place?.name || "", placeholder: "A place, station or airport", autocomplete: "off", "aria-label": label, maxlength: "80" });
      const note = h("small", { class: "pl-place-note", text: place && Number.isFinite(place.lat) ? "On the map" : "" });
      // Suggestions from OpenStreetMap as you type (online), near where this leg already is
      const sugg = h("ul", { class: "pl-sugg", role: "listbox", "aria-label": `${label}: places`, hidden: true });
      let timer = null;
      let asked = "";
      const near = () => {
        const p = [from, to, ...resolved(plan).map((l) => l.to)].find((x) => x && x !== place && Number.isFinite(x.lat));
        return p ? `${p.lat.toFixed(2)},${p.lon.toFixed(2)}` : null;
      };
      const suggest = async (q) => {
        if (q.length < 3 || navigator.onLine === false) return void (sugg.hidden = true);
        asked = q;
        const got = await api("/api/place", { q, near: near() }, { timeout: 10000, retries: 1 }).catch(() => null);
        if (asked !== q || picked || input.value.trim() !== q) return; // typed on, or already chosen
        // Say when the search itself is down, so it doesn't read as "no such place"
        if (!got) note.textContent = "Place search isn't answering. You can still use what you typed.";
        else if (got.townsOnly) note.textContent = "Showing towns and areas only: landmark search isn't answering.";
        if (!got?.places?.length) return void (sugg.hidden = true);
        sugg.replaceChildren(
          ...got.places.map((pl) =>
            h(
              "li",
              {},
              h(
                "button",
                {
                  type: "button",
                  class: "pl-sugg-btn",
                  role: "option",
                  on: {
                    click: () => {
                      picked = pl.name;
                      input.value = pl.name;
                      set({ name: pl.name, lat: pl.lat, lon: pl.lon });
                      note.textContent = `On the map: ${pl.label}`;
                      sugg.hidden = true;
                    },
                  },
                },
                svg(icons.pin),
                h("span", { text: pl.label })
              )
            )
          )
        );
        sugg.hidden = false;
      };
      input.addEventListener("input", () => {
        picked = null;
        set({ name: input.value.trim() });
        note.textContent = "";
        clearTimeout(timer);
        timer = setTimeout(() => suggest(input.value.trim()), 350);
      });
      // Leaving the field: place what was typed (a station or airport this phone knows), unless a
      // suggestion was just picked, or the text changed again while it was looked up
      let picked = null;
      input.addEventListener("change", async () => {
        const text = input.value;
        if (picked && text === picked) return;
        const got = await placeFromText(text, note);
        if (input.value === text && !(picked && text === picked)) set(got);
      });
      const hereBtn = here
        ? h(
            "button",
            {
              type: "button",
              class: "cta small secondary",
              on: {
                click: () => {
                  note.textContent = "Finding you…";
                  locateOnce(
                    (p) => {
                      set({ name: input.value.trim() || "Where I was", lat: +p.coords.latitude.toFixed(5), lon: +p.coords.longitude.toFixed(5) });
                      if (!input.value.trim()) input.value = "Where I was";
                      note.textContent = "On the map, from this phone's location";
                    },
                    (why) => (note.textContent = why)
                  );
                },
              },
            },
            svg(icons.pin),
            "Use where I am"
          )
        : null;
      return h("label", { class: "pl-field" }, h("span", { class: "pl-field-k", text: label }), input, sugg, h("span", { class: "pl-field-foot" }, note, hereBtn));
    };
    const fromBox = placeField("From", from, (p) => (from = p), { here: true });
    const toBox = placeField("To", to, (p) => (to = p));
    const line = h("input", { class: "jn-input", type: "text", value: editing?.line || pre.line || "", placeholder: LINE_HINT[mode], maxlength: "60", "aria-label": "Details" });
    const lineWrap = h("label", { class: "pl-field", hidden: mode === "walk" }, h("span", { class: "pl-field-k", text: "Details (optional)" }), line);

    const startIso = editing?.dep || pre.dep || null;
    const lastEnd = !editing && last ? last.arr || last.dep : null;
    const dayVal = startIso ? dayKey(startIso, tz) : lastEnd ? dayKey(lastEnd, tz) : todayIn(tz);
    const hm = (iso) => (iso ? new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(iso)) : "");
    const day = h("input", { class: "jn-input", type: "date", value: dayVal, min: addDays(todayIn(tz), -365), max: addDays(todayIn(tz), 400), "aria-label": "Day" });
    const depT = h("input", { class: "jn-input", type: "time", value: hm(editing?.dep || pre.dep), "aria-label": "Leaves at" });
    const arrT = h("input", { class: "jn-input", type: "time", value: hm(editing?.arr), "aria-label": "Gets there at" });
    const whenRow = h(
      "div",
      { class: "pl-when" },
      h("label", { class: "pl-field" }, h("span", { class: "pl-field-k", text: "Day" }), day),
      h("label", { class: "pl-field" }, h("span", { class: "pl-field-k", text: "Leaves" }), depT),
      h("label", { class: "pl-field" }, h("span", { class: "pl-field-k", text: "Gets there" }), arrT)
    );
    // Times are where the leg is: the phone's zone to start with, any other to choose (a cab in
    // London planned from India)
    const zones = (() => {
      try {
        return Intl.supportedValuesOf("timeZone");
      } catch {
        return [];
      }
    })();
    const here = deviceZone();
    const zoneSel = h(
      "select",
      { class: "jn-input pl-zone", "aria-label": "Time zone for these times", on: { change: (e) => (tz = e.target.value) } },
      [...new Set([here, "Asia/Kolkata", tz, ...zones])].map((z) => h("option", { value: z, selected: z === tz || undefined, text: sameZone(z, here) ? `${zoneWord(z)} time (this phone)` : `${zoneWord(z)} time${z.includes("/") ? ` · ${z.split("/")[0]}` : ""}` }))
    );
    const tzNote = h("label", { class: "pl-field" }, h("span", { class: "pl-field-k", text: "Times in" }), zoneSel);

    // This phone's clock reads "2026-12-11T08:45" in its own zone, which is the zone we store
    // A day and a clock time in the chosen zone, as a moment (the offset found at that moment, twice
    // over, so a time near a clock change lands right)
    const iso = (d, t) => {
      if (!d || !t) return null;
      const wall = Date.parse(`${d}T${t}:00Z`);
      let at = wall - offsetMin(new Date(wall).toISOString(), tz) * 60000;
      at = wall - offsetMin(new Date(at).toISOString(), tz) * 60000;
      return new Date(at).toISOString();
    };
    const save = h(
      "button",
      {
        type: "button",
        class: "cta",
        on: {
          click: async () => {
            if (save.disabled) return;
            err.hidden = true;
            if (!from?.name) return void ((err.textContent = "Where does it start?"), (err.hidden = false));
            if (!to?.name) return void ((err.textContent = "Where does it go?"), (err.hidden = false));
            // Typed and saved straight away: place them now (a station or airport this phone knows)
            save.disabled = true; // (placing them can take a moment: a second tap mustn't add it twice)
            const quiet = { set textContent(_) {} };
            if (!Number.isFinite(from.lat)) from = (await placeFromText(from.name, quiet)) || from;
            if (!Number.isFinite(to.lat)) to = (await placeFromText(to.name, quiet)) || to;
            const dep = iso(day.value, depT.value);
            let arr = iso(day.value, arrT.value);
            if (dep && arr && Date.parse(arr) <= Date.parse(dep)) arr = new Date(Date.parse(arr) + 86400000).toISOString(); // past midnight
            const fields = { mode, line: mode === "walk" ? null : line.value.trim() || null, from, to, dep, arr, tz, arrTz: tz };
            const ok = editing ? updateLeg(planId, editing.id, fields) : addLeg(planId, fields);
            save.disabled = false;
            if (!ok) return void ((err.textContent = "Couldn't save on this device. Storage may be full or blocked."), (err.hidden = false));
            sheet.d.close();
            toast(editing ? "Leg updated" : `${MODE_NAME[mode]} added`);
          },
        },
      },
      svg(editing ? icons.check : icons.plus),
      editing ? "Save changes" : "Add to journey"
    );
    sheet.body.replaceChildren(seg, fromBox, toBox, lineWrap, whenRow, tzNote, err, h("div", { class: "pl-sheet-acts" }, save));
    if (!sheet.d.open) sheet.d.showModal();
  }

  /** A typed place: a station or airport code or name this phone can place, else just its name. */
  async function placeFromText(text, note) {
    const name = String(text || "").replace(/\s+/g, " ").trim().slice(0, 80);
    if (!name) return null;
    try {
      const [{ resolveStation, loadStations }, { resolveAirport, loadAirports }] = await Promise.all([import("./stations.js"), import("./airports.js")]);
      await Promise.all([loadStations().catch(() => null), loadAirports().catch(() => null), loadAirportGeo()]);
      const ap = resolveAirport(name);
      if (ap && geo(ap.code, true)) {
        note.textContent = `On the map: ${ap.name} airport (${ap.code})`;
        return { name, code: ap.code, ...geo(ap.code, true) };
      }
      const st = resolveStation(name);
      if (st && geo(st.code, false)) {
        note.textContent = `On the map: ${st.name} station (${st.code})`;
        return { name, code: st.code, ...geo(st.code, false) };
      }
    } catch {
      /* named only */
    }
    note.textContent = "Not on the map: listed by name";
    return { name };
  }

  /* ---------------- where you are ---------------- */

  const LOC_OK = "plans-location-ok";
  function askLocation(btn) {
    if (!("geolocation" in navigator)) return toast("This browser can't share where you are.");
    let said = false;
    try {
      said = localStorage.getItem(LOC_OK) === "1";
    } catch {
      /* ask each time */
    }
    const go = () => {
      try {
        localStorage.setItem(LOC_OK, "1");
      } catch {
        /* fine */
      }
      watch = navigator.geolocation.watchPosition(
        (p) => {
          me = { lat: p.coords.latitude, lon: p.coords.longitude, accuracy: p.coords.accuracy };
          map?.update({ me, follow: true });
        },
        (e) => {
          stopFollowing();
          btn.setAttribute("aria-pressed", "false");
          btn.lastChild.textContent = "Show me on the map";
          toast(e.code === 1 ? "Location is off for Track. You can allow it in your browser's settings." : "Couldn't find where you are just now.");
        },
        { enableHighAccuracy: true, maximumAge: 15000, timeout: 30000 }
      );
      btn.setAttribute("aria-pressed", "true");
      btn.lastChild.textContent = "Following you";
    };
    if (said) return go();
    // Before the browser asks: what it's for, and that it stays on the phone
    sheet.title.textContent = "Show where you are?";
    sheet.body.replaceChildren(
      h("p", { class: "pl-lead", text: "Track puts you on this journey's map and keeps up as you move, while this screen is open. Your location stays on this phone: it isn't sent to Track or anyone else." }),
      h("div", { class: "pl-sheet-acts" }, h("button", { type: "button", class: "cta trail", on: { click: () => (sheet.d.close(), go()) } }, "Continue", svg(icons.next)), h("button", { type: "button", class: "cta secondary", on: { click: () => sheet.d.close() } }, "Not now"))
    );
    sheet.d.showModal();
  }

  function locateOnce(ok, fail) {
    if (!("geolocation" in navigator)) return fail("This browser can't share where you are.");
    navigator.geolocation.getCurrentPosition(ok, (e) => fail(e.code === 1 ? "Location is off for Track in this browser." : "Couldn't find where you are just now."), { enableHighAccuracy: true, timeout: 20000, maximumAge: 60000 });
  }

  /* ---------------- sharing ---------------- */

  async function share(plan, legs) {
    const data = shareable(plan, legs);
    const { url, short } = await shortLink("journey", data);
    const a = legs[0];
    const z = legs.at(-1);
    const text = `${plan.name || "Journey"}: ${ends(a.from, z.to)}${a.dep ? `, from ${dayShort(a.dep, a.tz || IST)}` : ""}. ${legs.length} leg${legs.length === 1 ? "" : "s"} on Track.`;
    if (navigator.share) {
      try {
        await navigator.share({ title: plan.name, text, url });
        return;
      } catch (e) {
        if (e?.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(`${text} ${url}`);
      toast(short ? "Link copied" : "Link copied. It holds the whole journey, so it's long.");
    } catch {
      toast(url);
    }
  }

  async function openShared({ s, hash }) {
    leave();
    root.replaceChildren(h("div", { class: "pl-loading", role: "status" }, h("span", { class: "spinner", "aria-hidden": "true" }), h("p", { text: "Opening the journey…" })));
    let data = null;
    if (s) {
      const got = await fetchShort(s);
      data = got?.kind === "journey" ? fromShared(got.data) : null;
    } else if (hash) {
      const got = await unpackShare(hash);
      data = got?.kind === "journey" ? fromShared(got.data) : null;
    }
    if (showing?.shared == null) return; // left while it loaded
    if (!data) {
      root.replaceChildren(
        h("header", { class: "page-head" }, h("h1", { class: "display", tabindex: "-1", "data-focus": "", text: "This journey couldn't be opened" })),
        h("p", { class: "pl-note", text: navigator.onLine === false ? "No connection on this phone. Open the link again when you're back online." : "The link may have expired (they last about a year) or been copied only in part." }),
        h("button", { type: "button", class: "cta", on: { click: () => navigate({ v: "plans" }) } }, svg(icons.route), "My journeys")
      );
      return;
    }
    await loadAirportGeo();
    // Places a shared journey names by code but without coordinates: this phone may know them
    for (const l of data.legs)
      for (const end of ["from", "to"]) {
        const p = l[end];
        if (!Number.isFinite(p.lat) && p.code) Object.assign(p, geo(p.code, l.mode === "flight") || {});
      }
    drawPlan({ name: data.name, legs: data.legs.map((l, i) => ({ ...l, id: `s${i}` })) }, { editable: false, sharedId: s || "" });
  }

  function saveShared(plan, sharedId) {
    const p = createPlan(plan.name, plan.legs.map(({ id, trip, ...l }) => l), sharedId ? { from: sharedId } : {});
    if (!p) return toast("Couldn't save on this device. Storage may be full or blocked.");
    toast("Saved to your journeys. Trains and flights in it can be added to Trips from each leg.");
    navigate({ v: "plans", id: p.id }, { replace: true });
  }

  function deletePlan(plan) {
    const undo = removePlan(plan.id);
    navigate({ v: "plans" }, { replace: true }); // Back doesn't lead to the deleted journey
    toast(`Deleted ${plan.name}. Its trips stay in Trips.`, { label: "Undo", run: undo });
  }

  /* ---------------- entry ---------------- */

  function paint() {
    if (!showing) return;
    if (root.contains(document.activeElement) && document.activeElement.matches(".pl-name-input")) return; // you're typing its name
    if (showing.id) drawPlan(planById(showing.id) || { name: "", legs: [] }, { editable: true, keepView: true });
    else paintList();
  }

  return {
    paint,
    /** r: { id, add, s, hash } */
    open(r) {
      if (r.s != null || r.hash) {
        showing = { shared: r.s || r.hash };
        return openShared(r);
      }
      const same = showing?.id && showing.id === r.id;
      showing = { id: r.id || null };
      if (r.id) {
        if (same && map) return drawPlan(planById(r.id), { editable: true, keepView: true });
        return paintPlan(r.id, { addNow: r.add === "1" });
      }
      paintList();
    },
    leave() {
      showing = null;
      leave();
    },
  };
}

function makeSheet(id) {
  const titleId = `${id}-title`;
  const body = h("div", { class: "jn-sheet-body" });
  const title = h("h2", { class: "display", id: titleId });
  const closeBtn = h("button", { type: "button", class: "icon-btn", "aria-label": "Close" }, svg(icons.close));
  const d = h("dialog", { class: "sheet jn-sheet pl-sheet", id, "aria-labelledby": titleId }, h("div", { class: "sheet-inner" }, h("span", { class: "sheet-grab", "aria-hidden": "true" }), h("div", { class: "sheet-head" }, title, closeBtn), body));
  closeBtn.addEventListener("click", () => d.close());
  closeOnBackdrop(d);
  document.body.append(d);
  return { d, title, body };
}
