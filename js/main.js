import { dtf, closeOnBackdrop, h, svg, $, put, todayIn, addDays, longDate, dayLabel, relativeDay, prefersReducedMotion, isDarkTheme, ago, IST, timeNode, clock, dayShift, flightNo, flightArrival } from "./util.js";
import { icons, art, buddy, actionIcon } from "./icons.js";
import { api, weatherAt, airportWeather, planeInfo, ApiError } from "./api.js";
import { tripLink, readTripPath, rideIn, linksMade, deleteLinks } from "./links.js";
import { installSheetDrag } from "./sheet-drag.js";
import { VERSION } from "./version.js";
import { HOME, movedAway, packAll, unpack, applyParcel, parcelTrips, isParcel } from "./move.js";
import { avatar, myPhoto, setMyPhoto, setPerson, personPhoto, photoInput, canPickContact, pickContacts, peopleBook, realPeople, removePerson, importContactFiles } from "./people.js";
import { pickRange, dayHint, dayKind, EARLIEST, LATEST_DAYS } from "./dates.js";
import { createDateField } from "./datefield.js";
import { createLoader } from "./loader.js";
import { renderShareImage } from "./share-card.js";
import { renderTrain, trainCadence } from "./train.js";
import { renderFlight } from "./flight.js";
import { renderPlanePage } from "./aircraft.js";
import { openConverter, deviceZone, zoneCity, allZones } from "./tz.js";
import "./platform.js";
import { insightCard } from "./insight-ui.js";
import { travelInsights } from "./insights.js";
import { answer } from "./ask.js";
import { arrivalPlace, arrivalWeather, liveStatus, describeChange, forgetLive, sharedRun } from "./know.js";
import { get as getLive, forgetErrors, peek as peekLive, put as putLive, watch as watchLive, watchAll as watchAllLive, liveKey, resetLive } from "./live.js";
import { stampStrip, statsCard, travelFacts } from "./stats-ui.js";
import { justArrived, arrivedCard, putAway } from "./arrive.js";
import { paintSky, bindFoil } from "./sky.js";
import { latestYear, replayOf, tripRoutes } from "./places.js";
import { installMotion } from "./motion.js";
import { planAhead, flightFromRecord } from "./plan-day.js";
import { monthBars, splitBar } from "./charts.js";
import { installWay, installPlace, appleGuide, canOpenSafari, onInstallChange, promptInstall } from "./install.js";
import { guideArt } from "./guide.js";
import { createRoutePanel, createResults, routeRange } from "./finder.js";
import { createFlightResults, flightRouteRange } from "./flight-finder.js";
import { createIsland } from "./island.js";
import { withTravellerReports, untellArrival } from "./run-end.js";
import { flightCadence } from "./cadence.js";
import { resumeOnboard } from "./onboard.js";
import { followRide, followedFor, checkRides } from "./ride.js";
import { openAddPass, openWallet } from "./wallet.js";
import { airlineMark } from "./airline.js";
import { allRecords, clearRecords, importRecords } from "./trip-record.js";
import { catchUpFlights, pastFlight } from "./catch-up.js";
import { passesFor, onPassesChange, passesForBackup, clearPasses, restorePasses, savePasses } from "./passes.js";
import { createJourneysView, createJourneySheets, checkDueBookings, copyLater } from "./journeys-ui.js";
import { withExpected, knockOns } from "./knock-on.js";
import { knockCard } from "./knock-ui.js";
import { loadPlans, resolveLeg, planSummary, onPlansChange, legTitle, legNow, isStay } from "./plans.js";
import { allRuns, importRuns } from "./run-log.js";
import { addJourney, flightJourney, flightTrips, sortedJourneys, nextJourney, isTrackable, isLiveNow, isTravelDay, bookingChip, recordRun, recordFlight, needsRecord, onJourneysChange, pastStats, exportJourneys, importJourneys, clearJourneys, snapshotJourneys, restoreJourneys, journeysForRun, isPast, stopOf, updateJourney, journeyById, isFlight, tripStage, samePlane, boardDay, departsFrom, journeysSize } from "./journeys.js";

const today = () => todayIn(IST);
// Journeys (plan-ui.js), loaded the first time the tab opens; declared here because route() runs early
let plansView = null;
let plansLoading = null;
// A flight's date is the local date where it leaves. Before we know the airport, the phone's own
// date is the best guess (the same as India's for anyone there; London's for someone in London).
const phoneToday = () => dtf("en-CA").format(new Date());
let badDateSaid = ""; // the link whose bad date route() has already explained
const THEME_ICON = { light: "themeLight", dark: "themeDark", auto: "themeAuto" };
const CHAI_URL = "https://buymeacoffee.com/parth8"; // swap for your UPI link later
const INSTALL_NOTE = { home: "add the app to your home screen", dock: "add the app to your Dock", desktop: "install the app" };
const fmtFlight = flightNo;

const MODES = {
  train: {
    title: "Which train?",
    label: "Train number",
    placeholder: "12786",
    hint: "5 digits, like 12786.",
    inputmode: "numeric",
    maxlength: 5,
    clean: (v) => v.replace(/\D/g, "").slice(0, 5),
    check: (v) => {
      const d = v.replace(/\D/g, "");
      if (!d) return "Enter your train's 5-digit number, like 12786.";
      if (d.length !== 5) return `Train numbers have exactly 5 digits. That one has ${d.length}.`;
      return null;
    },
    dateQ: "When did it leave its first station?",
    cta: "Check live status",
    range: () => pickRange(today()), // any day; dates.js says what each one can show
    // Calm checks, quicker as the train nears your stop (see trainCadence).
    refreshMs: (data, stop) => trainCadence(data, stop).ms,
    // Finding a train by its stations instead of its number
    route: {
      dateQ: "Day you board",
      cta: "Find trains",
      range: routeRange,
    },
  },
  flight: {
    title: "Which flight?",
    label: "Flight number or plane",
    placeholder: "6E 6252 or VT-IIK",
    hint: "A flight number like 6E 6252, or a plane's registration like VT-IIK to see that plane.",
    inputmode: "text",
    maxlength: 8,
    // "6e6252" becomes "6E 6252" as you type
    clean: (v) => {
      const raw = v.toUpperCase().replace(/[^A-Z0-9-]/g, "");
      const x = raw.replace(/-/g, "").slice(0, 7);
      // A plane's registration (VT-IIK, N784AV) stays as typed; a flight number gets its space
      if (raw.includes("-") || (x.length > 2 && !/^[A-Z0-9]{2}\d/.test(x))) return raw.slice(0, 8);
      return x.length > 2 ? `${x.slice(0, 2)} ${x.slice(2)}` : x;
    },
    check: (v) => {
      const x = v.replace(/\s/g, "");
      if (isReg(x)) return null;
      if (!x) return "Enter a flight number, like 6E 6252.";
      if (/^\d+$/.test(x)) return "Add the airline's 2-character code first. For example 6E 6252 or AI 101.";
      if (!/^[A-Z0-9]{2}\d{1,4}[A-Z]?$/.test(x)) return "That doesn't look like a flight number. Try something like 6E 6252 or AI 101.";
      return null;
    },
    dateQ: "Day it leaves",
    cta: "Track flight",
    range: () => pickRange(today()), // any day; dates.js says what each one can show
    // How often to check: the agreed pattern (README, "Freshness and caching"), see flightCadence.
    refreshMs: (data) => flightCadence(data).ms,
    route: {
      dateQ: "Day it leaves",
      cta: "Find flights",
      range: flightRouteRange,
    },
  },
};

const BY_LABEL = { train: ["Train number", "Find your train by"], flight: ["Flight number", "Find your flight by"] };

/* ------------------------------------------------------------------ */
/* Elements                                                            */
/* ------------------------------------------------------------------ */

const views = { ask: $("#view-ask"), home: $("#view-home"), search: $("#view-search"), status: $("#view-status"), results: $("#view-results"), journeys: $("#view-journeys"), plans: $("#view-plans"), profile: $("#view-profile") };
const form = $("#search-form");
const qInput = $("#q");
const qError = $("#q-error");
const statusRoot = $("#status-root");
const toastEl = $("#toast");
const jumpBtn = $("#jump");
const sources = $("#sources");
// Tabs are the top level; a train, flight or list of results opens on top of one.
const TABS = ["home", "journeys", "plans", "search", "profile"];
const DEPTH = { home: 0, journeys: 0, plans: 0, search: 0, profile: 0, ask: 1, results: 1, status: 2 };
let lastTarget = null;
let activeTab = "home";
let lastMode = null; // the one you last used; until then, trains where Indian Railways is yours
let flip = null;
let session = null;
let prefill = null; // number and date carried back from the status screen
let routePanel = null; // created the first time the route finder opens
const byToggle = $("#by-toggle");
// The live capsule at the top: on a journey's own screen once you scroll, or everywhere when pinned.
const island = createIsland({
  onOpen: (mode) => {
    if (mode === "pinned" && pinned) navigate({ m: pinned.mode, no: pinned.no, d: pinned.date, s: pinned.stop || null });
    else window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? "auto" : "smooth" });
  },
  onPin: (mode) => togglePin(mode),
});

/* ------------------------------------------------------------------ */
/* Boot                                                                */
/* ------------------------------------------------------------------ */

// Countries' aircraft registration prefixes (ICAO nationality marks), longest first so "A6"
// wins. Typed without a hyphen, a registration has to start with a two- or three-character one, so
// an ordinary word ("hello", "delhi") isn't taken for a plane; one-letter marks need the hyphen (G-EUUA).
const REG_PREFIXES = "A9C A4O 4X 4R 5Y 5H 5N 6Y 7T 9A 9H 9K 9M 9N 9V A2 A6 A7 AP CC CN CS CX D2 EC EI EK EP ER ES ET EW EX EY EZ HA HB HC HK HL HP HR HS HZ JA JY LN LV LX LY LZ OB OD OE OH OK OM OO OY P4 PH PK PP PR PS PT PZ RA RP S2 S5 S7 SE SP SU SX TC TF TG TS TU UK UN UR V5 V8 VH VN VP VQ VT XA XU YA YI YK YL YR YU YV ZK ZS".split(" ");
installSheetDrag();
installMotion();
// An app, not a page: no pinch or double-tap zoom (Safari's own gesture events)
for (const t of ["gesturestart", "gesturechange", "gestureend"]) document.addEventListener(t, (e) => e.preventDefault(), { passive: false });
let parcel = "";
try {
  parcel = decodeURIComponent(location.hash.slice(1));
} catch {
  parcel = location.hash.slice(1); // a "%" on its own: a broken link still gets told so
}
if (isParcel(parcel)) {
  history.replaceState(history.state, "", location.pathname + location.search);
  queueMicrotask(() => takeParcel(parcel, { ask: true }));
} else if (parcel.startsWith("y1.")) {
  history.replaceState(history.state, "", location.pathname + location.search);
  setTimeout(() => playFriendsYear(parcel)); // once the app is up
}
addEventListener("hashchange", () => {
  const p = location.hash.slice(1);
  if (!p.startsWith("y1.")) return;
  history.replaceState(history.state, "", location.pathname + location.search);
  playFriendsYear(p);
});
// Explore was folded into Search: old links and shortcuts land there
if (new URLSearchParams(location.search).get("v") === "explore") history.replaceState(history.state, "", "?m=train");
for (const el of document.querySelectorAll("[data-icon]")) el.prepend(svg(icons[el.dataset.icon]));
for (const el of document.querySelectorAll(".buddy")) el.append(svg(buddy()));
// The selected tab shows its filled icon, as each platform does
for (const el of document.querySelectorAll(".tab-ic")) {
  const on = icons[`${el.dataset.icon}Fill`];
  if (!on) continue;
  const node = svg(on);
  node.classList.add("on");
  el.append(node);
}

// Today's sky follows the time of day: dawn, day, dusk or night (flavour.css paints it)
const setSky = () => {
  const hr = new Date().getHours();
  document.documentElement.dataset.sky = hr >= 5 && hr < 8 ? "dawn" : hr >= 8 && hr < 17 ? "day" : hr >= 17 && hr < 20 ? "dusk" : "night";
};
setSky();
setInterval(setSky, 10 * 60000);
const hour = new Date().getHours();
$("#home-title").textContent = hour < 5 ? "Hello, night owl" : hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";

/* ------------------------------------------------------------------ */
/* Tabs, the box on Today, Explore and You                             */
/* ------------------------------------------------------------------ */

const plainClick = (e) => !(e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button);
const paramsOf = (href) => Object.fromEntries(new URL(href, location.href).searchParams);

for (const a of document.querySelectorAll("#tabbar .tab, a.x-row[href^='?'], #ask-entry")) {
  a.addEventListener("click", (e) => {
    if (!plainClick(e)) return;
    e.preventDefault();
    // Tapping the tab you're already on takes you back to its top
    if (a.getAttribute("aria-current") === "page" && TABS.includes(lastTarget)) return window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? "auto" : "smooth" });
    navigate(paramsOf(a.href));
  });
}

/** One box for anything: what it looks like decides where it goes. */
function readOmni(value) {
  const raw = String(value || "").toUpperCase().trim();
  const x = raw.replace(/[\s.]/g, "");
  if (!x) return { error: "Type a train or flight number, a PNR, or a plane's registration." };
  if (/^\d{10}$/.test(x)) return { kind: "pnr", pnr: x };
  if (/^\d{5}$/.test(x)) return { kind: "train", no: x };
  if (/^\d{1,4}$|^\d{6,9}$/.test(x)) return { error: `Train numbers have 5 digits and PNRs have 10. That one has ${x.length}.` };
  if (/^[A-Z0-9]{2}\d{1,4}[A-Z]?$/.test(x) && !isReg(x.replace(/-/g, ""))) return { kind: "flight", no: x };
  if (isReg(x)) return { kind: "plane", reg: x };
  return { error: "That doesn't look like a train (12786), flight (6E 6254), PNR (10 digits) or plane (VT-IIK)." };
}

const omni = $("#omni");
const omniIn = $("#omni-q");
const omniErr = $("#omni-error");
omniIn.addEventListener("input", () => (omniErr.hidden = true));
/** A Track link pasted in the box (a short share link, or the app's own address): its trip. */
function readTrackLink(value) {
  const v = String(value || "").trim();
  if (!/^(https?:\/\/)?[^\s]*\/(t|f)\/[A-Za-z0-9]+-\d|[?&]m=(train|flight)&/.test(v)) return null;
  try {
    const u = new URL(/^https?:/.test(v) ? v : `https://${v}`);
    const short = readTripPath(u.pathname, today());
    if (short) return { ...short, ride: rideIn(u.hash) };
    const p = u.searchParams;
    const mode = p.get("m");
    if ((mode === "train" || mode === "flight") && p.get("no") && /^\d{4}-\d{2}-\d{2}$/.test(p.get("d") || "")) return { mode, no: p.get("no").toUpperCase(), date: p.get("d"), stop: p.get("s") || null, ride: p.get("f") };
  } catch {
    /* not a link */
  }
  return null;
}
const openShared = (t) => navigate({ m: t.mode, no: t.no, d: t.date, s: t.stop || null, f: t.ride || null, shared: "1" });
// Pasting a shared link is enough: no need to press Go
omniIn.addEventListener("paste", () =>
  setTimeout(() => {
    if (isParcel(omniIn.value)) return void takeParcel(omniIn.value).then(() => ((omniIn.value = ""), omniIn.blur()));
    const t = readTrackLink(omniIn.value);
    if (t) (omniIn.value = ""), omniIn.blur(), openShared(t);
  })
);
omni.addEventListener("submit", (e) => {
  e.preventDefault();
  if (isParcel(omniIn.value)) return void takeParcel(omniIn.value).then(() => (omniIn.value = ""));
  const link = readTrackLink(omniIn.value);
  if (link) {
    omniIn.value = "";
    omniIn.blur();
    return openShared(link);
  }
  const q = readOmni(omniIn.value);
  // A question in words goes to Ask Track
  if (q.error && /[a-z]{3,}.*\s.*[a-z]{2,}/i.test(omniIn.value)) {
    const text = omniIn.value.trim();
    omniIn.value = "";
    return navigate({ v: "ask", q: text });
  }
  if (q.error) {
    omniErr.textContent = q.error;
    omniErr.hidden = false;
    omni.classList.remove("shake");
    void omni.offsetWidth;
    omni.classList.add("shake");
    return omniIn.focus();
  }
  omniIn.blur();
  if (q.kind === "pnr") return journeySheets.openAdd(null, { kind: "train", pnr: q.pnr });
  if (q.kind === "train") return navigate({ m: "train", no: q.no, d: today() });
  if (q.kind === "flight") return navigate({ m: "flight", no: q.no, d: phoneToday() });
  navigate({ m: "flight", reg: q.reg });
});
// Indian Railways first when it's yours: a phone on India's time, or a saved train. Everyone else
// starts from flights; trains and PNRs still work when typed.
const railFirst = () => /^Asia\/(Kolkata|Calcutta)$/.test(deviceZone()) || sortedJourneys("all").some((j) => !isFlight(j));
const omniHint = () => (railFirst() ? "Train, flight or PNR" : "Flight number");
function paintRailFirst() {
  const rail = railFirst();
  omniIn.placeholder = omniHint();
  for (const s of document.querySelectorAll("#omni-hint [data-rail]")) s.hidden = !rail;
}
paintRailFirst();
onJourneysChange(paintRailFirst);
// The examples under the box fill it in
for (const ex of document.querySelectorAll("#omni-hint span")) {
  ex.setAttribute("role", "button");
  ex.tabIndex = 0;
  const fill = () => {
    omniIn.value = ex.textContent === "PNR" ? "" : ex.textContent;
    omniIn.placeholder = ex.textContent === "PNR" ? "Your 10-digit PNR" : omniHint();
    omniIn.focus();
  };
  ex.addEventListener("click", fill);
  ex.addEventListener("keydown", (e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), fill()));
}

// Search > More: look up a plane, and the time zone converter
const xReg = $("#x-reg");
const xErr = $("#x-reg-error");
xReg.addEventListener("input", () => (xErr.hidden = true));
$("#x-plane").addEventListener("submit", (e) => {
  e.preventDefault();
  const r = xReg.value.toUpperCase().replace(/\s/g, "");
  if (!isReg(r)) {
    xErr.textContent = "A registration looks like VT-IIK, A6-EUA or N784AV. It's painted near the tail.";
    xErr.hidden = false;
    return xReg.focus();
  }
  navigate({ m: "flight", reg: r });
});
$("#x-tz").addEventListener("click", () => {
  const tz = deviceZone();
  openConverter({ iso: new Date().toISOString(), from: { tz, city: zoneCity(tz) } });
});


/* Ask Track: a conversation, kept on this phone */
const askView = (() => {
  const log = $("#ask-log");
  const form = $("#ask-form");
  const input = $("#ask-q");
  const KEY = "ask-log";
  let memory = {};
  let busy = false;
  const zones = (name) => {
    const want = name.trim().toLowerCase().replace(/\s+/g, "_");
    try {
      return allZones().find((z) => z.toLowerCase().split("/").pop() === want) || null;
    } catch {
      return null;
    }
  };
  const deps = () => ({
    journeys: sortedJourneys("all"),
    isPast,
    now: Date.now(),
    today: today(),
    memory,
    zones,
    flight: (no, date) => getLive("flight", no, date || today()),
    train: (no, date) => getLive("train", no, date || today()),
    pnr: (pnr) => api("/api/pnr", { pnr }, { timeout: 45000, retries: 0 }),
    plane: (reg) => planeInfo(reg),
    weather: async (j) => {
      const at = await arrivalPlace(j);
      return at ? arrivalWeather(at.lat, at.lon, j.arr || j.dep).catch(() => null) : null;
    },
  });
  const saved = () => {
    try {
      return JSON.parse(localStorage.getItem(KEY) || "[]");
    } catch {
      return [];
    }
  };
  const save = (list) => {
    try {
      localStorage.setItem(KEY, JSON.stringify(list.slice(-40)));
    } catch {
      /* private mode: the conversation lasts until the page closes */
    }
  };
  const chip = (label) => h("button", { type: "button", class: "ask-chip", on: { click: () => ask(label) } }, h("span", { class: "pill-label", text: label }));
  function bubble(m) {
    if (m.who === "you") return h("li", { class: "ask-msg you" }, h("p", { text: m.text }));
    return h(
      "li",
      { class: "ask-msg bot" },
      h("span", { class: "ask-avatar buddy", "aria-hidden": "true" }, svg(buddy())),
      h(
        "div",
        { class: "ask-body" },
        h("p", { text: m.text }),
        m.points?.length ? h("ul", { class: "in-points" }, m.points.map((p) => h("li", { class: `t-${p.tone}` }, h("span", { class: "in-mark" }, svg(icons[p.icon] || icons.info)), h("span", { text: p.text })))) : null,
        m.action
          ? h("button", {
              type: "button",
              class: "ask-act",
              on: { click: () => (m.action.pnr ? journeySheets.openAdd(null, { kind: "train", pnr: m.action.pnr }) : navigate(m.action.params)) },
            }, m.action.label, svg(icons.next))
          : null,
        m.chips?.length ? h("div", { class: "ask-chips" }, m.chips.map(chip)) : null
      )
    );
  }
  function paint(list) {
    log.replaceChildren(...list.map(bubble));
    $("#ask-clear").hidden = !list.length;
    if (!list.length)
      log.append(
        bubble({
          who: "bot",
          text: "Hey, I'm Track. Ask me about your trips, or about any train, flight, PNR or plane, the way you'd ask a friend. I'm not an AI: I read your saved trips and the same live data Track shows, with simple rules, right here on your phone.",
          chips: ["When's my next trip?", "What's my seat?", "How much have I travelled?", "Is 6E 6254 usually late?"],
        })
      );
  }
  const toEnd = () => requestAnimationFrame(() => window.scrollTo({ top: document.body.scrollHeight, behavior: prefersReducedMotion() ? "auto" : "smooth" }));
  let lastAsk = 0;
  let askNo = 0; // goes up when the conversation is cleared, so a late answer isn't added back
  async function ask(text) {
    // Guardrails: one question at a time, short ones, and not faster than one every 1.5 s, so
    // nobody can turn the chat into a way to hammer the live sources.
    const q = String(text || "").trim().slice(0, 300);
    if (!q || busy) return;
    const wait = 1500 - (Date.now() - lastAsk);
    if (wait > 0) {
      busy = true;
      await new Promise((r) => setTimeout(r, wait));
      busy = false;
    }
    lastAsk = Date.now();
    busy = true;
    input.value = "";
    const list = saved();
    list.push({ who: "you", text: q });
    save(list);
    paint(list);
    const typing = h("li", { class: "ask-msg bot typing", "aria-label": "Working it out" }, h("span", { class: "ask-avatar buddy", "aria-hidden": "true" }, svg(buddy())), h("div", { class: "ask-body" }, h("span", { class: "dots" }, h("i"), h("i"), h("i"))));
    log.append(typing);
    toEnd();
    const started = Date.now();
    const asked = askNo;
    let a;
    try {
      a = await answer(q, deps());
    } catch (e) {
      a = { text: e instanceof ApiError ? `${e.message}` : "Something went wrong looking that up. Try again in a minute." };
    }
    if (asked !== askNo) return void (busy = false); // cleared while it was working
    if (a.about) memory = { about: a.about };
    // A short pause so the reply reads as a reply, not a flash
    await new Promise((r) => setTimeout(r, Math.max(0, 450 - (Date.now() - started))));
    if (asked !== askNo) return void (busy = false);
    list.push({ who: "bot", text: a.text, points: a.points, action: a.action, chips: a.chips });
    save(list);
    paint(list);
    toEnd();
    busy = false;
  }
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    ask(input.value);
  });
  $("#ask-clear").addEventListener("click", () => {
    askNo++;
    save([]);
    memory = {};
    paint([]);
    toast("Conversation cleared");
  });
  $("#ask-back").addEventListener("click", (e) => {
    if (!plainClick(e)) return;
    e.preventDefault();
    if (history.state && history.length > 1) history.back(); // a Track page put that entry there
    else navigate({});
  });
  return {
    open(q) {
      paint(saved());
      toEnd();
      if (q) {
        history.replaceState(null, "", "?v=ask");
        ask(q);
      }
    },
  };
})();

/* You: your name, the people you follow, and your data */
const myName = () => {
  try {
    return (localStorage.getItem("myName") || "").slice(0, 24);
  } catch {
    return "";
  }
};
function paintMe() {
  const all = sortedJourneys("all");
  const name = myName();
  const since = all.map((j) => j.createdAt || j.dep).filter(Boolean).sort()[0];
  const countMine = all.filter((j) => !j.for).length;
  const countTheirs = all.length - countMine;
  const field = h("input", { class: "me-input", maxLength: 24, value: name, placeholder: "Your name", "aria-label": "Your name", autocomplete: "given-name" });
  const saveName = () => {
    try {
      localStorage.setItem("myName", field.value.trim());
    } catch {
      /* private mode */
    }
    paintMe();
  };
  field.addEventListener("change", saveName);
  field.addEventListener("keydown", (e) => e.key === "Enter" && field.blur());
  // Your photo: on your passes and trips. Shrunk and kept on this phone only.
  const has = !!myPhoto();
  const pick = photoInput(
    (url) => (setMyPhoto(url) ? (toast("Photo added. It shows on your passes."), paintMe(), paintHomeJourney(), syncYouTab()) : toast("Couldn't save the photo on this phone.")),
    () => toast("That file isn't a photo we can read.")
  );
  put(
    $("#me-card"),
    h(
      "span",
      { class: "me-photo" },
      h("label", { class: "me-avatar-btn", "aria-label": has ? "Change your photo" : "Add your photo" }, pick, avatar(null, { size: "l", label: false }), h("span", { class: "me-cam", "aria-hidden": "true" }, svg(icons.plus))),
      has ? h("button", { type: "button", class: "me-photo-x", text: "Remove", on: { click: () => (setMyPhoto(null), paintMe(), paintHomeJourney(), syncYouTab()) } }) : null
    ),
    h("span", { class: "me-text" }, field, h("small", { text: since ? `Tracking since ${dtf("en-GB", { month: "long", year: "numeric" }).format(new Date(since))} · ${countMine} trip${countMine === 1 ? "" : "s"} of yours${countTheirs ? `, ${countTheirs} you follow` : ""}` : "Add a trip and it'll count here" }))
  );
  // People: everyone you track trips for, with their face and next trip. Add them from your
  // phone's contacts (a contact card on iPhone, the contact picker on Android) or just by name.
  const people = new Map();
  for (const p of Object.values(peopleBook())) people.set(p.name.toLowerCase(), { name: p.name, trips: [] });
  for (const j of all) if (j.for) (people.get(j.for.toLowerCase()) || people.set(j.for.toLowerCase(), { name: j.for, trips: [] }).get(j.for.toLowerCase())).trips.push(j);
  const rows = [...people.values()]
    .sort((a, b) => (b.trips.length ? 1 : 0) - (a.trips.length ? 1 : 0) || a.name.localeCompare(b.name))
    .map(({ name: who, trips }) => {
      const next = trips.filter((j) => !isPast(j)).sort((a, b) => Date.parse(a.dep) - Date.parse(b.dep))[0];
      const fl = next && isFlight(next);
      const pickTheirs = photoInput((url) => (setPerson(who, { photo: url }), paintMe(), paintHomeJourney()), () => toast("That file isn't a photo we can read."));
      const sub = next
        ? `Next: ${fl ? "flight" : "train"} ${next.no}, ${next.from.code} to ${next.to.code}, ${dtf("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: next.depTz || IST }).format(new Date(next.dep))}`
        : trips.length
          ? `${trips.length} past trip${trips.length === 1 ? "" : "s"}`
          : "No trips yet. Pick them when you add one.";
      return h(
        "div",
        { class: "x-row person-row" },
        h("label", { class: "person-face", "aria-label": personPhoto(who) ? `Change ${who}'s photo` : `Add a photo of ${who}` }, pickTheirs, avatar(who, { size: "m", label: false })),
        trips.length
          ? h(
              "button",
              { type: "button", class: "person-go", on: { click: () => (next ? openTrip(next) : navigate({ m: "train", v: "journeys" })) } },
              h("span", { class: "x-text" }, h("strong", { text: who }), h("small", { text: sub })),
              h("span", { class: "x-chev" }, svg(icons.next))
            )
          : h(
              "span",
              { class: "person-go" },
              h("span", { class: "x-text" }, h("strong", { text: who }), h("small", { text: sub })),
              h("button", { type: "button", class: "person-x", "aria-label": `Remove ${who}`, on: { click: () => (removePerson(who), paintMe(), toast(`Removed ${who}`)) } }, svg(icons.close))
            )
      );
    });

  const vcf = h("input", { type: "file", accept: ".vcf,text/vcard,text/x-vcard,text/directory", multiple: true, class: "sr-only", id: "people-vcf" });
  vcf.addEventListener("change", async () => {
    const files = [...(vcf.files || [])];
    vcf.value = "";
    if (!files.length) return;
    const n = await importContactFiles(files).catch(() => 0);
    paintMe();
    toast(n ? `Added ${n} ${n === 1 ? "person" : "people"} from your contacts` : "No names in that file. Is it a contact card (.vcf)?");
  });
  const addByName = h("input", { class: "me-input people-name", maxLength: 24, placeholder: "Type a name", "aria-label": "Add someone by name", autocapitalize: "words", enterkeyhint: "done" });
  addByName.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" || !addByName.value.trim()) return;
    setPerson(addByName.value.trim().replace(/\s+/g, " "), {});
    paintMe();
  });
  put(
    $("#profile-people"),
    h("p", { class: "section-label", text: "People" }),
    rows.length ? h("div", { class: "x-list" }, rows) : null,
    h(
      "details",
      { class: "people-add", open: !rows.length },
      h("summary", {}, svg(icons.plus), "Add someone"),
      h("div", { class: "people-name-row" }, addByName),
      canPickContact()
        ? h(
            "button",
            {
              type: "button",
              class: "cta secondary people-cta",
              on: {
                click: async () => {
                  const list = await pickContacts().catch(() => []);
                  for (const c of list) setPerson(c.name, c.photo ? { photo: c.photo } : {});
                  paintMe();
                  if (list.length) toast(`Added ${list.length} ${list.length === 1 ? "person" : "people"}`);
                },
              },
            },
            svg(icons.user),
            "Pick from contacts"
          )
        : null,
      h("label", { class: "cta secondary people-cta", for: "people-vcf" }, vcf, svg(icons.plus), "Import from Contacts"),
      h(
        "details",
        { class: "people-how more" },
        h("summary", { text: "How to import on iPhone" }),
        h(
          "ol",
          {},
          h("li", { text: "Open Contacts and tap Lists. Make a list, say \"Track\", and add the people you travel with." }),
          h("li", { text: "Touch and hold the list, tap Export, and save it to Files. (For one person: open them, tap Share Contact, Save to Files.)" }),
          h("li", { text: "Come back here, tap Import from Contacts, and pick that file." })
        ),
        h("p", { text: "Only names and photos are read. Numbers, emails and the rest are skipped, and nothing leaves this phone." })
      )
    )
  );
}

$("#data-export").addEventListener("click", async () => {
  // Trips, and boarding passes (their barcodes' text: the pictures are drawn again on import)
  const { loadPlans } = await import("./plans.js");
  // Everything that's yours on this phone: trips, passes, journeys, people (with photos), your
  // name and photo, and how Track looks
  const keep = {};
  for (const k of ["people", "myName", "myPhoto", "theme", "clock"]) {
    try {
      const v = localStorage.getItem(k);
      if (v != null) keep[k] = v;
    } catch {
      /* skip what can't be read */
    }
  }
  const text = exportJourneys({ passes: await passesForBackup().catch(() => []), plans: loadPlans(), records: allRecords(), runs: allRuns(), settings: keep });
  const name = `track-trips-${today()}.json`;
  const file = new File([text], name, { type: "application/json" });
  try {
    if (navigator.canShare?.({ files: [file] })) return void (await navigator.share({ files: [file], title: "Track trips" }));
  } catch (e) {
    if (e?.name === "AbortError") return; // you closed the share sheet
    /* fall back to a download */
  }
  const url = URL.createObjectURL(file);
  const a = h("a", { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  toast("Exported your trips");
});
$("#data-import-file").addEventListener("change", async (e) => {
  const f = e.target.files?.[0];
  e.target.value = "";
  if (!f) return;
  if (f.size > 12_000_000) return toast("That file is too big to be a Track export.");
  try {
    const text = await f.text();
    const r = importJourneys(text);
    const { n: passes, missed } = await importPasses(text).catch(() => ({ n: 0, missed: 0 }));
    let plans = 0;
    let people = 0;
    const data = JSON.parse(text);
    const store = (k, v) => {
      try {
        localStorage.setItem(k, v);
        return true;
      } catch {
        r.full = true; // no room: said below, never dropped quietly
        return false;
      }
    };
    if (!importRecords(data?.records)) r.full = true;
    if (!importRuns(data?.runs)) r.full = true;
    plans = (await import("./plans.js")).importPlans(data?.plans, r.ids);
    if (plans === null) r.full = true;
    // People merged by name (the ones on this phone win); name, photo and looks only if unset here
    const st = data?.settings && typeof data.settings === "object" ? data.settings : {};
    if (typeof st.people === "string") {
      let came = {};
      try {
        came = realPeople(JSON.parse(st.people));
      } catch {
        /* not people */
      }
      const here = peopleBook();
      const fresh = Object.keys(came).filter((k) => !(k in here)).length;
      if (fresh && store("people", JSON.stringify({ ...came, ...here }))) people = fresh;
    }
    for (const k of ["myName", "myPhoto", "theme", "clock"]) if (typeof st[k] === "string" && localStorage.getItem(k) == null) store(k, st[k]);
    // What arrived shows at once: the look, your name and photo, the people on passes
    if (["light", "dark", "auto"].includes(localStorage.getItem("theme"))) setTheme(localStorage.getItem("theme"));
    const what = [r.added ? `${r.added} trip${r.added === 1 ? "" : "s"}` : null, plans ? `${plans} journey${plans === 1 ? "" : "s"}` : null, people ? `${people} ${people === 1 ? "person" : "people"}` : null, passes ? `${passes} boarding pass${passes === 1 ? "" : "es"}` : null].filter(Boolean).join(", ").replace(/, ([^,]*)$/, " and $1");
    paintMe();
    syncYouTab();
    if (!views.home.hidden) paintHomeJourney();
    const left = r.full ? ". This phone's storage is full, so not everything could be saved" : missed ? `. ${missed} boarding pass${missed === 1 ? "" : "es"} couldn't be read` : r.skipped ? `, skipped ${r.skipped}` : "";
    toast(what ? `Imported ${what}${left}` : r.full ? "Nothing imported: this phone's storage is full" : "No trips found in that file");
  } catch (err) {
    toast(err.message);
  }
});
$("#data-clear").addEventListener("click", () => {
  const n = sortedJourneys("all").length;
  if (!n) return toast("No trips to delete");
  if (!confirm(`Delete all ${n} trip${n === 1 ? "" : "s"} from this phone?`)) return;
  // Undo puts back exactly what was stored: every field, the same ids (journeys point to them)
  const backup = snapshotJourneys();
  clearJourneys();
  const recordsBack = clearRecords();
  // "No copy anywhere else": nor here. Ask's answers about bookings and the live copies go too
  try {
    localStorage.removeItem("ask-log");
  } catch {
    /* storage blocked: nothing was kept */
  }
  resetLive(); // memory as well as storage, or the next save writes them back
  // Their boarding passes go too (nothing personal left behind); Undo brings both back
  clearPasses()
    .catch(() => [])
    .then((passes) => toast(`Deleted ${n} trip${n === 1 ? "" : "s"}`, { label: "Undo", run: () => (recordsBack(), restoreJourneys(backup), restorePasses(passes)) }));
});

// Everything Track keeps here, gone: the stores, the boarding passes, the offline copies. Nothing
// is kept anywhere else (privacy.html), so this is the whole of "delete my data".
/** Journeys you shared by a short link: how many are still up, and a way to take them back. */
function paintLinks() {
  const n = linksMade().length;
  $("#data-links").hidden = !n;
  $("#data-links-n").textContent = `${n} journey link${n === 1 ? "" : "s"} made on this phone. ${n === 1 ? "It stops" : "They stop"} opening for everyone.`;
}
$("#data-links").addEventListener("click", async (e) => {
  const btn = e.currentTarget;
  if (btn.disabled || !confirm("Delete the journey links you've shared from this phone? They stop opening for anyone who has them.")) return;
  btn.disabled = true;
  const left = await deleteLinks();
  btn.disabled = false;
  paintLinks();
  toast(left ? `${left} link${left === 1 ? "" : "s"} couldn't be deleted. Check your connection and try again.` : "Shared links deleted");
});
$("#data-wipe").addEventListener("click", async () => {
  if (!confirm("Delete everything Track keeps on this phone: trips, journeys, boarding passes, people, photos and settings? This can't be undone.")) return;
  // The key to take a shared link back is on this phone too, so the links go first
  if (linksMade().length && (await deleteLinks()) && !confirm("Some journey links you shared couldn't be deleted: Track's server didn't answer. If you go on, they stay up until they expire, 400 days after you made them. Delete everything anyway?")) return;
  await clearPasses().catch(() => {});
  try {
    localStorage.clear();
    sessionStorage.clear();
  } catch {
    /* storage blocked: nothing was kept there */
  }
  try {
    indexedDB.deleteDatabase("track-passes");
    for (const k of (await caches?.keys?.()) || []) await caches.delete(k);
  } catch {
    /* no such store on this browser */
  }
  location.replace(location.pathname);
});

/**
 * Works with no signal (sw.js): register the service worker, then tell it every file this page
 * loaded, so one visit is enough to open offline next time. Told again when the app is put away,
 * to include anything loaded since (the wallet's files, a map).
 */
function keepForOffline() {
  if (!("serviceWorker" in navigator) || location.protocol !== "https:") return;
  const tell = async () => {
    const reg = await navigator.serviceWorker.ready.catch(() => null);
    // Plus what Journeys loads only when its tab opens: a journey link must open with no signal
    // on a phone that has never opened the tab
    const later = ["./film.js", "./globe.js", "./replay.js", "./stage.js", "./year.js", "./plan-ui.js", "./plan-map.js", "./plans.js", "./links.js", "./tz.js", "../data/world.json", "../data/airport-geo.json", "../data/airlines.json", "../plan.css"].map((u) => new URL(u, import.meta.url).href);
    const keep = [location.href.split("#")[0], ...performance.getEntriesByType("resource").map((e) => e.name), ...later].filter((u) => u.startsWith(location.origin) && !/\/api\//.test(u));
    reg?.active?.postMessage({ keep: [...new Set(keep)] });
  };
  navigator.serviceWorker
    .register(new URL("../sw.js", import.meta.url), { scope: new URL("../", import.meta.url).pathname })
    .then(tell)
    .catch(() => {});
  document.addEventListener("visibilitychange", () => document.visibilityState === "hidden" && tell());
}

/** Boarding passes from a backup file: each barcode read again and its picture redrawn. */
async function importPasses(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return { n: 0, missed: 0 };
  }
  const list = Array.isArray(data?.passes) ? data.passes.filter((p) => p && typeof p.raw === "string") : [];
  if (!list.length) return { n: 0, missed: 0 };
  const { parseBcbp, dateLegs, dayOfYear } = await import("./bcbp.js");
  const { drawBarcode } = await import("./pass-scan.js");
  let n = 0;
  for (const p of list.slice(0, 500)) {
    // Read as of when it was first added, so an older pass keeps its year
    const then = Date.parse(p.addedAt || "");
    const parsed = parseBcbp(p.raw, Number.isFinite(then) && then <= Date.now() ? then : Date.now());
    if (!parsed) continue;
    // Newer backups say the day itself (an old pass, whose year you picked)
    if (/^\d{4}-\d\d-\d\d$/.test(p.date || "") && dayOfYear(Number(p.date.slice(0, 4)), parsed.legs[0].day) === p.date) dateLegs(parsed, p.date);
    const img = await drawBarcode(parsed.raw, p.format).catch(() => null);
    // (one that can't be stored doesn't stop the rest)
    const kept = await savePasses(parsed, { format: p.format || "qr_code", img, who: typeof p.who === "string" ? p.who : null, addedAt: Number.isFinite(then) && then <= Date.now() ? new Date(then).toISOString() : null }).catch(() => null);
    if (kept) n++;
  }
  return { n, missed: list.length - n };
}

/** The globe on You: drawn again only when the places on it change. */
let globeNow = null;
async function paintGlobe(past) {
  const box = $("#profile-globe");
  const { routes, missing } = await tripRoutes(past);
  const key = JSON.stringify(routes) + missing;
  if (globeNow?.key === key) return;
  globeNow?.g?.destroy();
  globeNow = { key };
  if (!routes.length) return put(box, null);
  const { globe } = await import("./globe.js").catch(() => ({}));
  if (!globe || globeNow.key !== key) return void (globeNow.key === key && (globeNow = null));
  const n = routes.length;
  const g = globe(routes, { label: `A globe with your ${n} route${n === 1 ? "" : "s"} drawn on it`, ink: { sea: "--well", land: "--control", train: "--coffee", flight: "--accent" } });
  globeNow.g = g;
  const kinds = new Set(routes.map((r) => r.kind));
  put(
    box,
    h(
      "section",
      { class: "card globe-card", "aria-labelledby": "globe-title" },
      h("div", { class: "globe-head" }, h("h2", { id: "globe-title", text: "Your travel globe" }), h("p", { text: `${n} route${n === 1 ? "" : "s"}. Drag to spin.` })),
      g.el,
      kinds.size > 1 ? h("p", { class: "globe-key" }, h("span", { class: "train" }, h("i"), "Trains"), h("span", { class: "flight" }, h("i"), "Flights")) : null,
      missing ? h("p", { class: "globe-note", text: `${missing} trip${missing === 1 ? " isn't" : "s aren't"} drawn: Track hasn't read where ${missing === 1 ? "its stations are" : "their stations are"} yet.` }) : null
    )
  );
}

/** A picture on its way out: the phone's share sheet, or a preview with copy and save. */
async function sharePicture(blob, name, text) {
  const file = new File([blob], name, { type: blob.type });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      return await navigator.share({ files: [file], text });
    } catch (e) {
      if (e.name === "AbortError") return;
    }
  }
  if (blob.type.startsWith("image/")) return openSharePreview(blob, name, HOME, text);
  const a = h("a", { href: URL.createObjectURL(blob), download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  toast("Video saved");
}
/** Your year as a link: everything in it sits after the #, which a browser never sends anywhere. */
async function sendYear(text, packed) {
  const url = `${HOME}?v=profile#${packed}`;
  try {
    if (navigator.share) return await navigator.share({ text: `${text} ${url}` });
    await navigator.clipboard.writeText(`${text} ${url}`);
    toast("Link copied. It holds your totals and places, no trips or dates.");
  } catch (e) {
    if (e.name !== "AbortError") toast("Couldn't share that here.");
  }
}
const yearActs = () => ({ share: sharePicture, sendLink: sendYear, name: myName(), onAdd: () => journeySheets.openAdd() });
const playYear = (year) =>
  import("./year.js")
    .then((m) => m.openYear(sortedJourneys("past").filter((j) => !j.for), year, yearActs()))
    .catch(() => toast("That needs a connection the first time."));
/** A friend's year, from their link: played beside yours. */
async function playFriendsYear(packed) {
  const m = await import("./year.js").catch(() => null);
  if (!m) return toast("That needs a connection the first time.");
  const friend = m.readYear(packed);
  if (!friend) return toast("That year's link is broken or cut short. Ask for it again.");
  m.openDuel(friend, sortedJourneys("past").filter((j) => !j.for), yearActs());
}

/** You: what your saved trips add up to. */
/** Is someone typing in there? A redraw would take the words with it. */
const typingIn = (el) => el.contains(document.activeElement) && document.activeElement.matches("input, textarea, select");

function paintProfile() {
  paintLinks();
  paintMe();
  // Your travel only: trips you follow for someone else don't count as yours
  const mine = (j) => !j.for;
  const st = pastStats(mine);
  const up = sortedJourneys("upcoming").filter(mine).length;
  const all = sortedJourneys("all").filter(mine);
  const t = travelInsights(all);
  put($("#profile-stats"),
    st.count || up
      ? statsCard(st, { upcoming: up, brief: !!st.count && t.past === st.count })
      : h("div", { class: "p-empty" }, h("strong", { text: "Your travel, added up" }), h("span", { text: "Save trips in Trips and they'll count here: kilometres, flights, and how often you arrived within 15 minutes." }))
  );
  const past = sortedJourneys("past").filter(mine);
  put($("#profile-stamps"), stampStrip(past));
  paintGlobe(past);
  const last = latestYear(past);
  put(
    $("#profile-story"),
    last
      ? h(
          "button",
          { type: "button", class: "year-open", on: { click: () => playYear(last) } },
          h("span", { class: "yo-ic", "aria-hidden": "true" }, svg(icons.play)),
          h("span", { class: "yo-txt" }, h("b", { text: `Your ${last} in travel` }), h("span", { text: "A film of your trips, to watch and to share" })),
          h("span", { class: "x-chev", "aria-hidden": "true" }, svg(icons.next))
        )
      : null
  );
  // The year at a glance: trips by month, distance by train and air, and what stands out
  const year = t.months.reduce((n, m) => n + m.train + m.flight, 0);
  put($("#profile-year"),
    year
      ? insightCard({
          kicker: "Your last 12 months",
          title: `${year} trip${year === 1 ? "" : "s"}`,
          sub: t.recorded ? `${t.onTime} of ${t.recorded} arrived within 15 min of plan` : null,
          chart: h("div", { class: "p-year" }, monthBars(t.months, { label: `Trips by month: ${t.months.map((m) => `${m.label} ${m.train + m.flight}`).join(", ")}` }), t.kmTrain + t.kmAir ? splitBar([{ label: "by train", value: t.kmTrain, kind: "train" }, { label: "flown", value: t.kmAir, kind: "flight" }].filter((x) => x.value > 0), { unit: " km" }) : null),
          points: t.points,
          basis: "From the trips saved on this phone",
        })
      : null
  );
  // Planes, heights, airlines, trains: what your trips add up to, from what Track saved of them
  const facts = travelFacts(sortedJourneys("past").filter(mine));
  $(".me-year").hidden = !year && !facts.length;
  $("#p-size").textContent = all.length ? ` (${Math.max(1, Math.round(journeysSize() / 1024))} KB)` : "";
  put($("#profile-facts"), facts.length ? insightCard({ kicker: "Your travel", title: "Planes, trains and records", points: facts, basis: "From your past trips, as Track recorded them" }) : null);
}

/** The Trips tab shows how many are coming up. */
function syncTripsBadge() {
  const n = sortedJourneys("upcoming").length;
  const b = $("#tab-trips-badge");
  b.hidden = !n;
  b.textContent = n > 9 ? "9+" : String(n);
}

// Search: switch between trains and flights, keeping how you search (number, or from and to)
for (const t of document.querySelectorAll("#mode-switch .ms-tab")) {
  t.addEventListener("click", (e) => {
    if (!plainClick(e)) return;
    e.preventDefault();
    const r = current();
    if (t.dataset.mode === r.mode) return;
    navigate({ m: t.dataset.mode, by: r.by === "route" ? "route" : null }, { replace: true, instant: true });
  });
}
function syncModeSwitch(mode) {
  for (const t of document.querySelectorAll("#mode-switch .ms-tab")) t.setAttribute("aria-selected", String(t.dataset.mode === mode));
  $("#mode-switch").dataset.on = mode;
}

$("#search-back").addEventListener("click", (e) => {
  e.preventDefault();
  navigate({}, { back: true });
});

// Train number, or From and To. Switching keeps whatever was already filled in.
for (const btn of byToggle.querySelectorAll("button")) {
  btn.addEventListener("click", () => {
    const r = current();
    const by = btn.dataset.by;
    if (by === r.by) return;
    prefill = { mode: r.mode, no: qInput.value.replace(/\s/g, ""), date: flip?.value, ...(routePanel ? routePanel.values() : {}) };
    navigate({ m: r.mode, by: by === "route" ? "route" : null }, { replace: true, instant: true, keepFocus: true });
  });
}

/* ------------------------------------------------------------------ */
/* My trips (trains and flights): saved on this device                 */
/* ------------------------------------------------------------------ */

const journeySheets = createJourneySheets({
  navigate,
  toast: (m, a) => toast(m, a),
  mountLive: (el, j) => mountLive(el, j),
  onSaved: () => {
    if (!views.journeys.hidden) journeysView.paint();
    if (!views.status.hidden && session?.data) paint(); // "Save to My trips" on a train page: now saved
    if (!views.results.hidden) resultsBy.train.redraw();
    paintHomeJourney();
  },
});
const journeysView = createJourneysView({ root: $("#journeys-root"), navigate, toast: (m, a) => toast(m, a), sheets: journeySheets });
$("#journeys-add").addEventListener("click", () => journeySheets.openAdd(null, { kind: current().mode === "flight" ? "flight" : "train" }));
// A pass added or removed anywhere: Today's Boarding pass button follows
onPassesChange(() => !views.home.hidden && paintHomeJourney());
onJourneysChange(() => {
  paintHomeJourney();
  syncTripsBadge();
  if (!views.profile.hidden && !typingIn(views.profile)) paintProfile(); // never under a form you're filling in
  setTimeout(autoPinToday, 0); // a trip saved for today pins itself
});

/** How to open a saved trip: its live status when it can be tracked, else its own details. */
function openTrip(j) {
  const fl = isFlight(j);
  if (!isTrackable(j)) journeySheets.openDetail(j.id);
  else if (fl) navigate({ m: "flight", no: j.no, d: j.startDate });
  else navigate({ m: "train", no: j.no, d: j.startDate, s: stopOf(j).code });
}
const tripHref = (j) => {
  const fl = isFlight(j);
  return !isTrackable(j) ? `?m=${fl ? "flight" : "train"}&v=journeys` : fl ? `?m=flight&no=${j.no}&d=${j.startDate}` : `?m=train&no=${j.no}&d=${j.startDate}&s=${stopOf(j).code}`;
};
/** "in 10h 38m", "in 3 days", "now" */
function untilText(iso, now = Date.now()) {
  const m = Math.round((Date.parse(iso) - now) / 60000);
  if (m <= 0) return "Due to leave"; // its time has come; whether it has left is for live data to say
  if (m < 60) return `in ${m} min`;
  if (m < 48 * 60) return `in ${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ""}`;
  return `in ${Math.round(m / 1440)} days`;
}

/**
 * Today leads with your next trip this week: where from and to, when, and how long until it
 * leaves; then the couple after it. One tap opens live status.
 */
let homeTick = null;
/** "Yesvantpur Jn (Bengaluru)" fits as "Yesvantpur Jn". */
const shortName = (name) => String(name || "").replace(/\s*\([^)]*\)\s*$/, "");
// Today's passes are a deck: swipe the front one sideways and it flips, like a split-flap
// board, to the next trip. homeFront is which trip is in front.
let homeFront = null;
let activeFlap = null; // the flip under way, if any
let endFlapGesture = null; // lets the page end a finger's flip if the pass it began on is gone
document.addEventListener("touchend", () => endFlapGesture?.(), { passive: true });
document.addEventListener("touchcancel", () => endFlapGesture?.(), { passive: true });
/** Today's passes, front first. With { into, front }: a copy for the flip to borrow, nothing live. */
/**
 * Trips that ran but were never reported at your stop: one card each on Today, so you can say how
 * they ended. They go once you answer, or say "Don't ask again", or after three days.
 */
let stampPlayed = null; // the trip whose stamp has come down in this visit
function paintEnded(now = Date.now()) {
  const slot = $("#home-ended");
  if (!slot) return;
  const list = sortedJourneys("past")
    .filter((j) => !isFlight(j) && j.result?.depActual && !j.result?.arrActual && !j.told?.arr && !j.tellSkip && now - Date.parse(j.arr) < 3 * 86400000)
    .slice(0, 2);
  const inNow = justArrived(sortedJourneys("past"), now);
  // The stamp comes down when the card is first on the screen, not on every redraw
  const mark = inNow
    ? arrivedCard(inNow, {
        played: stampPlayed === inNow.id,
        onReplay: replayOf(inNow) ? () => import("./replay.js").then((m) => m.openReplay(inNow)).catch(() => toast("That needs a connection the first time.")) : null,
        onOpen: () => journeySheets.openDetail(inNow.id),
        onClose: () => (putAway(inNow.id), paintEnded()),
      })
    : null;
  if (inNow && !views.home.hidden && !document.hidden) stampPlayed = inNow.id;
  slot.replaceChildren(
    ...(mark ? [mark] : []),
    ...list.map((j) => {
      const stop = stopOf(j);
      return h(
        "section",
        { class: "ended-card", "aria-label": `Train ${j.no}: arrival not reported` },
        h("span", { class: "ended-ic", "aria-hidden": "true" }, svg(icons.trainFront)),
        h(
          "div",
          { class: "ended-text" },
          h("p", { class: "ended-top tn", text: `${j.no} · ${j.from.code} → ${stop.code} · ${dayLabel(j.dep)}` }),
          h("p", { class: "ended-q", text: j.for ? `Did ${j.for} reach ${stop.name}?` : `Did you reach ${stop.name}?` }),
          h("p", { class: "ended-sub", text: j.for ? "The railway never reported it getting in. Your answer completes the trip and its history." : "The railway never reported it getting in. Your answer completes the trip, your stats and its history." }),
          h(
            "div",
            { class: "ended-actions" },
            h("button", { type: "button", class: "ended-go", on: { click: () => navigate({ m: "train", no: j.no, d: j.startDate, s: stop.code }) } }, "Tell Track", svg(icons.next)),
            h("button", { type: "button", class: "ended-skip", text: "Don't ask again", on: { click: () => (updateJourney(j.id, { tellSkip: true }), paintEnded()) } })
          )
        )
      );
    })
  );
}

/**
 * Today: a journey you're on, or one that starts within a day and a half, and its next leg. The
 * pass above is the trip; this says where it fits (the cab after the train, the flight after that).
 */
function paintHomePlan() {
  const box = $("#home-plan");
  if (!box) return;
  const now = Date.now();
  const tripById = (id) => journeyById(id);
  const live = loadPlans()
    .map((p) => {
      const legs = p.legs.map((l) => withExpected(resolveLeg(l, tripById)));
      return { p, legs, sum: planSummary({ legs }, now) };
    })
    .filter(({ sum }) => sum.stage === "on" || (sum.stage === "planned" && sum.start && sum.start - now < 36 * 3600000))
    .sort((a, b) => (a.sum.start ?? 0) - (b.sum.start ?? 0))[0];
  const open = live && { href: `?v=plans&id=${live.p.id}`, go: () => navigate({ v: "plans", id: live.p.id }) };
  put($("#home-knock"), live && knockCard(knockOns(live.legs, now), open));
  if (!live || live.legs.length < 2) return put(box, null);
  const at = legNow(live.legs, live.sum.states);
  const l = at >= 0 ? live.legs[at] : null;
  const legs = live.legs.filter((x) => !isStay(x)); // "leg 2 of 3" counts the ways there, not the nights
  const tz = l?.tz || IST;
  const what = l ? `${live.sum.states[at] === "now" ? "Now" : "Next"}: ${legTitle(l)}${isStay(l) ? "" : ` to ${l.to.name}`}${l.dep && !l.depDay && !(isStay(l) && live.sum.states[at] === "now") ? `, ${clock(l.expDep || l.dep, tz)}` : ""}` : "";
  put(
    box,
    h(
      "a",
      { class: "home-plan", href: open.href, on: { click: (e) => (e.preventDefault(), open.go()) } },
      h("span", { class: "home-plan-ic", "aria-hidden": "true" }, svg(icons.route)),
      h("span", { class: "home-plan-txt" }, h("small", { text: l && !isStay(l) ? `Journey · leg ${legs.indexOf(l) + 1} of ${legs.length}` : "Journey" }), h("b", { text: live.p.name }), what ? h("span", { text: what }) : null),
      h("span", { class: "x-chev", "aria-hidden": "true" }, svg(icons.next))
    )
  );
}

onPlansChange(() => !views.home.hidden && paintHomePlan());

function paintHomeJourney(opts = {}) {
  paintHomePlan();
  const preview = !!opts.into;
  if (!preview) paintEnded();
  // Mid-flip, a redraw would tear the flap's layers out from under it: do it once it lands
  if (!preview && activeFlap) return void (activeFlap.repaint = true);
  const slot = opts.into || $("#home-journey");
  if (!preview) clearInterval(homeTick);
  const first = nextJourney(30);
  // Nothing saved yet: Today's first job is to get a trip on it
  if (!first && !preview && !sortedJourneys("all").length)
    return slot.replaceChildren(
      h(
        "section",
        { class: "first-trip", "aria-labelledby": "first-trip-title" },
        h("h2", { id: "first-trip-title", text: "Save your first trip" }),
        h("p", { text: "Today then shows it as a pass: live times, the platform or gate, and for flights, your boarding pass." }),
        h(
          "div",
          { class: "first-trip-acts" },
          h("button", { type: "button", class: "cta", on: { click: () => journeySheets.openAdd(null, { kind: "train" }) } }, svg(icons.trainFront), "Add a train"),
          h("button", { type: "button", class: "cta secondary", on: { click: () => journeySheets.openAdd(null, { kind: "flight" }) } }, svg(icons.plane), "Add a flight")
        )
      )
    );
  // Nothing in the next 30 days: the next one after that, or a way to add one. Never blank
  if (!first) {
    const next = sortedJourneys("upcoming").find((x) => !isPast(x));
    const [name, sub, run] = next
      ? [`Next: ${[next.from.name, stopOf(next).name].map((n) => shortName(n)).filter(Boolean).join(" to ")}`, `${dayLabel(next.dep, next.depTz || IST)} · ${isFlight(next) ? "Flight" : "Train"} ${fmtFlight(next.no)}`, () => journeySheets.openDetail(next.id)]
      : ["Add your next trip", "Its times, platform or gate then show here", () => journeySheets.openAdd()];
    return slot.replaceChildren(h("button", { type: "button", class: "home-plan", on: { click: run } }, h("span", { class: "home-plan-ic", "aria-hidden": "true" }, svg(next ? icons.calendar : icons.plus)), h("span", { class: "home-plan-txt" }, h("b", { text: name }), h("span", { text: sub })), h("span", { class: "x-chev", "aria-hidden": "true" }, svg(icons.next))));
  }
  const deck = [first, ...sortedJourneys("upcoming").filter((x) => x.id !== first.id && Date.parse(x.dep) - Date.now() < 30 * 86400000)].slice(0, 6);
  const at = Math.max(0, deck.findIndex((x) => x.id === (opts.front ?? homeFront)));
  const j = deck[at];
  const live = isLiveNow(j);
  const fl = isFlight(j);
  // The countdown pill says how long; the label says which day, so they don't repeat each other
  const when = dtf("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: j.depTz || IST }).format(new Date(j.dep));
  const bk = bookingChip(j.booking);
  const seat = fl ? (j.seat ? `Seat ${j.seat}` : null) : [j.cls, j.coach && j.seat ? `${j.coach} ${j.seat}` : j.coach, bk && bk.cls !== "ok" ? bk.text : null].filter(Boolean).join(" · ");
  const to = fl ? j.to : stopOf(j);
  const mins = j.schedMin ?? (Number.isFinite(Date.parse(j.arr)) ? Math.round((Date.parse(j.arr) - Date.parse(j.dep)) / 60000) : null);
  // Before it leaves: the countdown. Then what's true: on its way, arrived (live data sharpens it below)
  const stageText = () => ({ onway: "On its way", arrived: fl ? "Landed" : "Arrived", unreported: "Not reported" })[tripStage(j)] || untilText(depFor);
  let depFor = j.dep; // the departure the countdown is to: the plan, until live data says otherwise
  const count = h("span", { class: "hj-count tn", text: stageText() });
  let liveStage = null;
  const click = (x) => (e) => {
    if (!plainClick(e)) return;
    e.preventDefault();
    openTrip(x);
  };
  const place = shortName;
  // Boarding-pass fields: what you'd look for at the station or the gate
  const pf = j.booking?.platform || j.platform || null;
  const fields = fl
    ? [["Flight", fmtFlight(j.no)], ["Seat", j.seat], ["Gate", departsFrom(j).gate], ["Terminal", departsFrom(j).terminal]]
    : [["Coach", j.coach], ["Seat", j.seat], ["Class", j.cls], ["Platform", pf]];
  const shown = fields.filter(([, v]) => v);
  // Something moved in the last 6 hours: say what, on the pass itself
  // (a "plane change" that's one type spelt two ways, saved before that was caught, isn't one)
  // What changed in the last 6 hours: the latest of each kind (a later departure isn't hidden
  // behind a gate change), departure first, two at most; none once the trip is over
  const ORDER = ["dep", "gate", "platform", "terminal", "arr", "plane"];
  const latest = new Map();
  for (const c of j.changes || []) if (Date.now() - Date.parse(c.at) < 6 * 3600000 && !(c.key === "plane" && samePlane(c.from, c.to))) latest.set(c.key, c);
  const recents = ["arrived", "past", "unreported"].includes(tripStage(j)) ? [] : [...latest.values()].sort((a, b) => ORDER.indexOf(a.key) - ORDER.indexOf(b.key)).slice(0, 2);
  const liveChip = h("span", { class: "chip hj-live", hidden: true });
  // "+1" on a time that falls on a later day than you board, as the island and trip page show it
  const shiftOf = (iso, tz) => Math.max(0, dayShift(iso, boardDay(j), tz || IST));
  const end = (code, name, iso, tz, side) => h("span", { class: "hj-end", "data-side": side }, h("b", { class: "hj-code", text: code }), h("span", { class: "hj-city", text: place(name) }), iso ? timeNode(iso, tz || IST, { cls: "hj-time", shift: shiftOf(iso, tz) }) : null);
  // Tucked under the front pass: the trips after it, round the deck
  const later = deck.length > 1 ? [1, 2].map((k) => deck[(at + k) % deck.length]).filter((x, k, a) => x.id !== j.id && a.findIndex((y) => y.id === x.id) === k) : [];
  // "Wed 16": the weekday and date a later trip leaves, in its own clock
  const dayText = (x) => {
    const d = new Date(x.dep);
    const tz = x.depTz || IST;
    return `${dtf("en-GB", { weekday: "short", timeZone: tz }).format(d)} ${dtf("en-GB", { day: "numeric", timeZone: tz }).format(d)}`;
  };
  put(
    slot,
    h(
      "a",
      { class: `home-jn hero ${fl ? "flight" : "train"}${live ? " live" : ""}`, href: tripHref(j), on: { click: click(j) } },
      h(
        "span",
        { class: "hj-pass" },
      h(
        "span",
        { class: "hj-top" },
        h("span", { class: "home-jn-icon" }, fl ? airlineMark(j.no, "l", j.startDate) : svg(icons.trainFront), live ? h("i", { class: "live-dot", "aria-hidden": "true" }) : null),
        avatar(j.for || null, { size: "s" }),
        // The date stays on one line ("Wed 16 Dec", never "Wed 16 / Dec")
        h("small", { class: "hj-label" }, h("span", {}, `${j.for ? `${j.for}'s` : at === 0 && tripStage(j) === "ahead" ? "Your next" : "Your"} ${fl ? "flight" : "train"}`), " ", h("span", { class: "nobr", text: when })),
        count
      ),
      h(
        "span",
        { class: "hj-route" },
        end(j.from.code, j.from.name, j.dep, j.depTz, "from"),
        h("span", { class: "hj-mid", "aria-hidden": "true" }, h("i", {}, h("b", { class: "hj-runner" }, svg(fl ? icons.plane : icons.trainFront))), mins ? h("small", { class: "tn hj-dur", text: `${Math.floor(mins / 60)}h ${String(mins % 60).padStart(2, "0")}m` }) : null),
        end(to.code, to.name, fl || to.code === j.to.code ? j.arr : null, j.arrTz, "to")
      )
      ),
      h(
        "span",
        { class: "hj-foot" },
        shown.length > 1 ? h("span", { class: `hj-fields${shown.length === 4 ? " four" : ""}` }, shown.map(([k, v]) => h("span", { class: "hj-field", "data-k": k }, h("small", { text: k }), h("b", { class: "tn", text: v })))) : null,
        h("span", { class: "hj-air", hidden: true }),
        recents.map((c) => h("span", { class: "hj-changed" }, svg(icons.info), `${describeChange(c, j)} · ${ago(c.at)}`)),
        h(
          "span",
          { class: "hj-foot-row" },
          h("span", { class: "hj-name", text: [fl ? (shown.length > 1 ? j.name : `${fmtFlight(j.no)} ${j.name}`.trim()) || fmtFlight(j.no) : `${j.no} ${j.name}`.trim(), shown.length > 1 ? (bk && bk.cls !== "ok" ? bk.text : null) : seat].filter(Boolean).join(" · ") }),
          liveChip,
          h("span", { class: "hj-go" }, isTrackable(j) ? "Live status" : "Trip details", svg(icons.next))
        )
      )
    ),
    later.length
      ? h(
          "div",
          { class: "home-up pass-stack", "aria-label": "Coming up next" },
          // The trips after it, tucked under the pass like a wallet: each one's stub
          later.map((x, k) =>
            h(
              "a",
              { class: `hu-row pass-mini ${isFlight(x) ? "flight" : "train"}`, href: tripHref(x), vars: { "--k": String(k) }, "aria-label": `Bring ${x.for ? `${x.for}'s` : "your"} ${isFlight(x) ? "flight" : "train"} ${x.no} to the front`, on: { click: (e) => plainClick(e) && (e.preventDefault(), flipHomeTo(x.id, 1)) } },
              avatar(x.for || null, { size: "s", label: false }),
              h("span", { class: "pm-route" }, h("b", { text: x.from.code }), h("i", { "aria-hidden": "true" }), h("b", { text: (isFlight(x) ? x.to : stopOf(x)).code })),
              h("span", { class: "hu-text pm-when" }, h("strong", {}, x.for ? h("span", { class: "pm-who", text: `${x.for.replace(/^(dr|mr|mrs|ms|prof)\.?\s+/i, "").split(/\s+/)[0]} ·` }) : null, h("span", { class: "pm-day", text: dayText(x) })), h("small", {}, timeNode(x.dep, x.depTz || IST))),
              h("span", { class: "sr-only", text: `${place(x.from.name)} to ${place(x.to.name)}, ${isFlight(x) ? "flight" : "train"} ${x.no}` })
            )
          )
        )
      : null,
    deck.length > 1 ? h("div", { class: "deck-dots", "aria-hidden": "true" }, deck.map((x) => h("i", { class: x.id === j.id ? "on" : "" }))) : null,
    h("a", { class: "home-jn-all", href: `?m=${fl ? "flight" : "train"}&v=journeys`, on: { click: (e) => plainClick(e) && (e.preventDefault(), navigate({ m: fl ? "flight" : "train", v: "journeys" })) } }, h("span", { class: "pill-label", text: "All my trips" }))
  );
  if (preview) return;
  // A flight's boarding pass, a tap away beside "All my trips"; or a way to add it in the last 3 days
  if (fl) {
    const all = slot.querySelector(".home-jn-all");
    const row = h("div", { class: "home-pass-row" });
    all?.before(row);
    if (all) row.append(all);
    passesFor(j.no, j.startDate).then((list) => {
      if (!row.isConnected) return;
      if (list.length)
        row.prepend(h("button", { type: "button", class: "home-pass-btn", on: { click: () => openWallet({ flight: j.no, date: j.startDate, toast, onChange: () => paintHomeJourney() }) } }, svg(icons.ticket), h("span", { class: "pill-label", text: list.length > 1 ? `${list.length} boarding passes` : "Boarding pass" })));
      else if (Date.parse(j.dep) - Date.now() < 3 * 86400000 && !isPast(j))
        row.prepend(h("button", { type: "button", class: "home-pass-btn add", on: { click: () => openAddPass({ trip: j, toast, onSaved: () => paintHomeJourney() }) } }, svg(icons.ticket), h("span", { class: "pill-label", text: "Add boarding pass" })));
    });
  }
  // Swipe the front pass up (or down), or use the arrow keys, to flip through the deck
  const hero = slot.querySelector(".home-jn.hero");
  if (deck.length > 1 && hero) bindFlap(hero, deck, at);
  if (hero) {
    bindFoil(hero);
    paintSky(hero.querySelector(".hj-pass"), hero.querySelector(".hj-air"), j, place(to.name)).catch(() => {});
  }
  // Within a day: live status, real gate or platform
  if (Date.parse(j.dep) - Date.now() < 24 * 3600000) {
    (async () => {
      const st = await liveStatus(j).catch(() => null);
      if (!liveChip.isConnected) return;
      if (st?.chip) {
        liveChip.className = `chip hj-live ${st.chip.cls}`;
        liveChip.textContent = st.chip.text;
        liveChip.hidden = false;
      }
      // What's actually happening beats the clock: not left yet, on its way, arrived, not reported.
      // Before it leaves, the countdown is to the time it will really leave (as the island's is).
      if (st) {
        liveStage = st.stage || null;
        if (st.dep) depFor = st.dep;
        count.textContent = liveStage || untilText(depFor);
        if (liveStage && liveChip.textContent === liveStage) liveChip.hidden = true; // said once is enough
      }
      // The pass shows the times that will really happen, as the island and the trip page do:
      // the real or expected time as soon as it's a minute off the plan, the plan beside it
      const moveTime = (side, iso, soft, tz) => {
        const box = iso && slot.querySelector(`.hj-end[data-side="${side}"]`);
        const plan = side === "from" ? j.dep : j.arr;
        if (!box || !plan || Math.abs(Date.parse(iso) - Date.parse(plan)) < 60000) return false;
        const node = timeNode(iso, tz || IST, { cls: "hj-time moved", shift: shiftOf(iso, tz) });
        if (soft) node.prepend(h("span", { class: "t-approx", "aria-label": "around", text: "~" }));
        box.querySelector(".hj-time")?.replaceWith(node);
        box.querySelector(".hj-plan")?.remove();
        box.append(h("s", { class: "hj-plan tn", "aria-label": `planned ${clock(plan, tz || IST)}`, text: clock(plan, tz || IST) }));
        return true;
      };
      if (st) {
        const a = moveTime("from", st.dep, !!st.depSoft, j.depTz);
        const b = (fl || to.code === j.to.code) && moveTime("to", st.arr, st.arrSoft, j.arrTz);
        const dur = slot.querySelector(".hj-dur");
        if ((a || b) && dur && st.dep && st.arr) {
          const m = Math.round((Date.parse(st.arr) - Date.parse(st.dep)) / 60000);
          if (m > 0) dur.textContent = `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m`;
        }
      }
      // Live details on the pass: updated where shown, added when there's room (the platform, the
      // terminal). After landing: the belt and arrival terminal take the gate's place.
      const fieldsBox = slot.querySelector(".hj-fields");
      const setField = (k, v, label = k) => {
        if (!v) return;
        let box = slot.querySelector(`.hj-field[data-k="${k}"]`);
        if (!box && fieldsBox && fieldsBox.children.length < 4) fieldsBox.append((box = h("span", { class: "hj-field", "data-k": k }, h("small", { text: label }), h("b", { class: "tn" }))));
        fieldsBox?.classList.toggle("four", fieldsBox.children.length === 4);
        const b = box?.querySelector("b");
        if (!b) return;
        box.querySelector("small").textContent = label;
        if (b.textContent !== String(v)) {
          b.textContent = v;
          box.classList.add("changed");
        }
      };
      if (st?.stage === "Landed") (setField("Gate", st.belt || "Later", "Belt"), st.arrTerminal ? setField("Terminal", st.arrTerminal) : slot.querySelector('.hj-field[data-k="Terminal"]')?.remove()); // the one you left from is no use now
      else if (st) (setField("Gate", st.gate), setField("Terminal", st.terminal), setField("Platform", st.platform));
    })();
  }
  // The countdown keeps itself current while Today is open
  homeTick = setInterval(() => {
    if (views.home.hidden || !count.isConnected) return clearInterval(homeTick);
    count.textContent = liveStage || stageText();
  }, 30000);
}

/**
 * A trip saved ahead of time starts from the schedule (or the timetable). As its day comes into
 * the live window, its real details replace that: the flight's times, time zones, plane and
 * terminal from two days before. Quietly, when the app opens, a few at a time, at most every
 * six hours per trip. Trains keep their timetable until the run starts; then the live tracker
 * and the trip's record take over.
 */
let filling = false;
async function fillUpcoming() {
  if (filling) return;
  filling = true;
  try {
    const now = Date.now();
    const due = sortedJourneys("upcoming")
      .filter((j) => isFlight(j) && j.startDate <= addDays(today(), 2) && !isPast(j))
      .filter((j) => !j.filledAt || now - Date.parse(j.filledAt) > 6 * 3600e3)
      .slice(0, 3);
    for (const j of due) {
      const f = await sharedRun("flight", j.no, j.startDate);
      if (!f) continue; // no answer (no signal, or not listed yet): asked again next time
      // The same number can fly two legs a day: only your airports' times are yours
      const yours = (a, b) => !a?.code || !b?.code || a.code === b.code;
      if (f.departure?.sched && yours(f.departure, j.from) && yours(f.arrival, j.to)) {
        recordFlight(f);
        updateJourney(j.id, {
          dep: f.departure.sched,
          arr: f.arrival.sched || j.arr,
          depTz: f.departure.tz || j.depTz || null,
          arrTz: f.arrival.tz || j.arrTz || null,
          schedMin: f.departure.sched && f.arrival.sched ? Math.round((Date.parse(f.arrival.sched) - Date.parse(f.departure.sched)) / 60000) : j.schedMin,
          // the plane you saved stays, so a swap still shows as a change
          aircraft: j.aircraft || f.aircraft?.model || null,
          planned: false,
          filledAt: new Date().toISOString(),
        });
      } else updateJourney(j.id, { filledAt: new Date().toISOString() });
      await new Promise((ok) => setTimeout(ok, 1500)); // gentle on the free sources
    }
  } finally {
    filling = false;
  }
}

/* ------------------------------------------------------------------ */
/* The split-flap: Today's pass flips at its perforation               */
/* ------------------------------------------------------------------ */
//
// Swipe up on the pass and its stub lifts, hinged at the perforation, and folds up over it;
// past halfway the next trip's upper half comes down onto the top and lands with a little
// bounce, the way a split-flap board turns. Swipe down for the trip before, the other way:
// the top falls over the perforation and the earlier trip's stub lands. The flap follows your
// finger; let go early and it falls back.

const FLIP_PX = 240; // finger travel for a whole flip
const tween = (from, to, ms, ease, step) =>
  new Promise((done) => {
    if (document.hidden) return step(to), done(); // no frames come while hidden: land now
    const t0 = performance.now();
    const tick = (t) => {
      const k = Math.min(1, (t - t0) / ms);
      step(from + (to - from) * ease(k));
      k < 1 ? requestAnimationFrame(tick) : done();
    };
    requestAnimationFrame(tick);
  });
const easeIn = (k) => k * k;
const easeOut = (k) => 1 - (1 - k) * (1 - k);
const smooth = (k) => k * k * (3 - 2 * k);

/** One side of a pass's perforation, as a window, lined up on the perforation at `hinge`. */
function flapHalf(src, part, hinge, srcHinge, srcH) {
  const pad = 28; // room for the pass's shadow at the sides
  const win = h("div", { class: `flap-half ${part}` });
  const copy = src.cloneNode(true);
  copy.classList.add("flap-copy");
  copy.removeAttribute("href");
  copy.style.left = `${pad}px`;
  copy.style.width = `${src.offsetWidth}px`;
  if (part === "top") {
    win.style.cssText = `top:${-pad}px;height:${hinge + pad}px;transform-origin:50% 100%`;
    copy.style.top = `${hinge - srcHinge + pad}px`;
  } else {
    win.style.cssText = `top:${hinge}px;height:${srcH - srcHinge + pad}px;transform-origin:50% 0`;
    copy.style.top = `${-srcHinge}px`;
  }
  win.style.left = `${-pad}px`;
  win.style.right = `${-pad}px`;
  win.append(copy);
  return win;
}

/** Build the flip from the pass in front to trip `id`; dir 1 is up (next), -1 down (previous). */
function makeFlap(hero, id, dir) {
  const slot = hero.parentElement;
  const W = hero.offsetWidth;
  const H = hero.offsetHeight;
  const hingeOf = (el) => el.querySelector(".hj-foot").getBoundingClientRect().top - el.getBoundingClientRect().top;
  const hingeA = hingeOf(hero);
  // The other trip's pass, drawn out of sight at the same width, to borrow its halves
  const box = h("div", { class: "flap-measure", "aria-hidden": "true" });
  box.style.width = `${slot.clientWidth}px`;
  slot.append(box);
  paintHomeJourney({ into: box, front: id });
  const other = box.querySelector(".home-jn.hero");
  const hingeB = hingeOf(other);
  const HB = other.offsetHeight;
  const stage = h("div", { class: "flap-stage", "aria-hidden": "true" });
  stage.style.cssText = `top:${hero.offsetTop}px;left:${hero.offsetLeft}px;width:${W}px;height:${Math.max(H, HB)}px;perspective-origin:50% ${hingeA}px`;
  const up = dir > 0;
  const baseTop = up ? flapHalf(hero, "top", hingeA, hingeA, H) : flapHalf(other, "top", hingeA, hingeB, HB);
  const baseBottom = up ? flapHalf(other, "bottom", hingeA, hingeB, HB) : flapHalf(hero, "bottom", hingeA, hingeA, H);
  const front = up ? flapHalf(hero, "bottom", hingeA, hingeA, H) : flapHalf(hero, "top", hingeA, hingeA, H);
  const back = up ? flapHalf(other, "top", hingeA, hingeB, HB) : flapHalf(other, "bottom", hingeA, hingeB, HB);
  front.classList.add("flap");
  back.classList.add("flap");
  stage.append(baseTop, baseBottom, front, back);
  box.remove();
  slot.append(stage);
  hero.style.visibility = "hidden";
  // Passes aren't all the same height: the room the pass takes follows the flip from one height to
  // the other, so what's below moves with it (no gap, no overlap), and the stub and dots, which
  // belong to the pass in front, fade while it turns
  slot.classList.add("flipping");
  const room = (v) => (hero.style.height = `${Math.round(H + (HB - H) * Math.min(1, Math.max(0, v)))}px`);
  const dim = (el, k) => (el.firstChild.style.filter = k > 0.01 ? `brightness(${(1 - k).toFixed(3)})` : "");
  const sgn = up ? 1 : -1;
  let p = 0;
  const set = (v) => {
    p = v;
    room(v);
    const a = Math.min(1, Math.max(0, v * 2)); // the first half of the turn: the front flap rises
    const b = Math.min(1.2, Math.max(0, v * 2 - 1)); // the second: the other trip's half comes down
    // Both halves turn away from you, into the screen, so neither ever looks bigger than the pass
    front.style.transform = `rotateX(${-sgn * a * 90}deg)`;
    back.style.transform = `rotateX(${sgn * (1 - b) * 90}deg)`;
    front.style.visibility = a >= 1 ? "hidden" : "";
    back.style.visibility = b <= 0 ? "hidden" : "";
    // light: the flap darkens as it turns away, the half it uncovers starts in its shadow
    dim(front, a * 0.32);
    dim(back, Math.max(0, 1 - b) * 0.4);
    dim(up ? baseBottom : baseTop, (1 - a) * 0.3);
    dim(up ? baseTop : baseBottom, Math.min(1, b) * 0.12);
  };
  set(0);
  const flap = {
    repaint: false,
    set,
    get p() {
      return p;
    },
    async finish(commit) {
      if (flap.done) return;
      flap.done = true;
      try {
        if (commit) {
          await tween(p, 1, 150 + (1 - p) * 360, p < 0.5 ? smooth : easeIn, set);
          // the flap lands and settles: a small bounce off the board
          await tween(1, 0.955, 90, easeOut, set);
          await tween(0.955, 1, 140, easeIn, set);
          navigator.vibrate?.(8);
          homeFront = id;
        } else await tween(p, 0, 160 + p * 260, easeOut, set);
      } finally {
        stage.remove();
        hero.style.visibility = "";
        hero.style.height = "";
        slot.classList.remove("flipping");
        delete hero.dataset.flipping;
        const again = flap.repaint;
        activeFlap = null;
        if (commit || again) paintHomeJourney(); // the real pass, where the picture already is
      }
    },
  };
  activeFlap = flap;
  return flap;
}

// Leaving the app mid-flip finishes it straight away, so nothing is left half-turned
document.addEventListener("visibilitychange", () => document.hidden && activeFlap?.finish(activeFlap.p >= 0.5));

/** The pass follows the finger: up for the next trip, down for the one before. */
function bindFlap(hero, deck, at) {
  hero.classList.add("deck");
  const idAt = (step) => deck[(at + step + deck.length) % deck.length].id;
  let g = null;
  hero.addEventListener(
    "touchstart",
    (e) => {
      if (e.touches.length !== 1 || hero.dataset.flipping) return (g = null);
      // The flip is at the perforation: a swipe from there down flips the pass; one on its top
      // half scrolls the page as anywhere else does
      const r = hero.getBoundingClientRect();
      const perf = hero.querySelector(".hj-foot")?.getBoundingClientRect().top ?? r.top + r.height / 2;
      if (e.touches[0].clientY < perf - 24) return (g = null);
      g = { x0: e.touches[0].clientX, y0: e.touches[0].clientY, flap: null, dir: 0, hist: [] };
    },
    { passive: true }
  );
  hero.addEventListener(
    "touchmove",
    (e) => {
      if (!g) return;
      const dx = e.touches[0].clientX - g.x0;
      const dy = e.touches[0].clientY - g.y0;
      if (!g.flap) {
        if (Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy)) return (g = null);
        if (Math.abs(dy) < 6) return;
        if (prefersReducedMotion()) {
          g = null;
          homeFront = idAt(dy < 0 ? 1 : -1);
          return paintHomeJourney();
        }
        g.dir = dy < 0 ? 1 : -1;
        hero.dataset.flipping = "1";
        g.flap = makeFlap(hero, idAt(g.dir), g.dir);
      }
      e.preventDefault();
      clearTimeout(g.quiet);
      g.quiet = setTimeout(() => g?.flap && end(), 1000); // a finger that's gone quiet: settle
      const v = Math.max(0, Math.min(1, (-dy * g.dir) / FLIP_PX));
      g.hist.push([performance.now(), v]);
      if (g.hist.length > 5) g.hist.shift();
      g.flap.set(v);
    },
    { passive: false }
  );
  const end = () => {
    if (!g?.flap) return (g = null);
    const { flap, hist } = g;
    clearTimeout(g.quiet);
    g = null;
    hero.dataset.swiped = "1";
    const [t1, p1] = hist[0] || [0, 0];
    const [t2, p2] = hist.at(-1) || [1, flap.p];
    const speed = ((p2 - p1) / Math.max(1, t2 - t1)) * 1000; // flips per second
    flap.finish(flap.p > 0.42 || speed > 1.8);
  };
  hero.addEventListener("touchend", end, { passive: true });
  hero.addEventListener("touchcancel", end, { passive: true });
  // If the pass was swapped out under the finger, its own touchend never comes: the page hears it
  endFlapGesture = () => g?.flap && end();
  hero.addEventListener("click", (e) => hero.dataset.swiped && (e.preventDefault(), e.stopImmediatePropagation(), delete hero.dataset.swiped), { capture: true });
  hero.addEventListener("keydown", (e) => {
    const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    // keyboard: focus follows the pass that comes to the front
    Promise.resolve(flipHomeTo(idAt(step), step)).then(() => $("#home-journey .home-jn.hero")?.focus({ preventScroll: true }));
  });
  hero.setAttribute("aria-roledescription", "trip pass, one of several");
  hero.setAttribute("aria-description", `${at + 1} of ${deck.length}. Swipe up for the next trip, or use the arrow keys.`);
}

/* ------------------------------------------------------------------ */
/* Updates: the faint button in You, and a check on launch             */
/* ------------------------------------------------------------------ */
//
// A home-screen app can keep running old files from the phone's cache. The button fetches every
// file this page uses again, past the cache, then reloads: your trips and settings stay, as they
// live in this phone's storage, not in the files.

async function updateApp() {
  const btn = $("#app-refresh");
  btn.classList.add("spinning");
  btn.disabled = true;
  try {
    const here = location.origin;
    const files = new Set([location.pathname, `${location.pathname.replace(/[^/]*$/, "")}manifest.webmanifest`]);
    for (const e of performance.getEntriesByType("resource")) if (e.name.startsWith(here) && !/\/api\//.test(e.name)) files.add(e.name);
    // No signal: keep the offline copy, or the next launch has nothing to open. Asked past the
    // service worker (?__net), which would otherwise answer from the copy it keeps
    const reach = navigator.onLine !== false && (await fetch(`${location.pathname}?__net=${Date.now()}`, { cache: "no-store" }).then((r) => r.ok, () => false));
    const got = reach ? await Promise.all([...files].map((u) => fetch(u, { cache: "reload" }).then((r) => r.ok, () => false))) : [false];
    if (!got[0]) {
      btn.classList.remove("spinning");
      btn.disabled = false;
      toast("No connection on this phone. Update when you're back online.");
      return;
    }
    if ("caches" in window) for (const k of await caches.keys()) await caches.delete(k);
    for (const r of (await navigator.serviceWorker?.getRegistrations?.()) || []) await r.unregister();
  } catch {
    /* reload anyway */
  }
  location.reload();
}
$("#app-refresh").addEventListener("click", updateApp);

// The page from one release and its code from another (a file kept offline answered when the
// network didn't): reload once, fresh, rather than run a mix. updateApp keeps the offline copy if
// it can't reach the site.
{
  const pageVersion = document.querySelector('meta[name="app-version"]')?.content;
  let tried = false;
  try {
    tried = sessionStorage.getItem("version-mix") === pageVersion;
    if (pageVersion && pageVersion !== VERSION && !tried) sessionStorage.setItem("version-mix", pageVersion);
  } catch {
    tried = true; // no session storage: never risk a reload loop
  }
  if (pageVersion && pageVersion !== VERSION && !tried) updateApp();
}
$("#p-version").textContent = `Track ${VERSION}`;

/** Is there a newer Track on the site than the one running here? Then say so, once. */
let updateSaid = null;
let updateLooked = 0;
async function checkForUpdate() {
  updateLooked = Date.now();
  try {
    const text = await fetch(new URL(`./js/version.js?__net=${Date.now()}`, location.href), { cache: "no-store" }).then((r) => (r.ok ? r.text() : ""));
    const latest = /VERSION\s*=\s*"([^"]+)"/.exec(text)?.[1];
    if (!latest || latest === VERSION) return;
    $("#app-refresh").classList.add("has-update");
    $("#p-version").textContent = `Track ${VERSION} · ${latest} is ready`;
    if (updateSaid === latest) return;
    updateSaid = latest;
    toast("A newer Track is ready.", { label: "Update", run: updateApp }, { later: true });
  } catch {
    /* offline: check next time */
  }
}

/** The You tab wears your photo, once you've added one. */
function syncYouTab() {
  const ic = $('#tabbar [data-tab="profile"] .tab-ic');
  if (!ic) return;
  const photo = myPhoto();
  ic.querySelector(".tab-photo")?.remove();
  ic.classList.toggle("has-photo", !!photo);
  if (photo) ic.append(h("img", { class: "tab-photo", src: photo, alt: "", decoding: "async" }));
}
syncYouTab();

/* ------------------------------------------------------------------ */
/* Moving to Track's own address (move.js)                             */
/* ------------------------------------------------------------------ */

/** Your trips and settings, arriving from the old address: in the link, or pasted. */
async function takeParcel(text, { ask = false } = {}) {
  const parcel = await unpack(text);
  if (!parcel) return toast("That doesn't look like your trips from Track. Copy them again from the old Track.");
  // Anyone can make a link, so one that carries trips is opened only if you say so
  const bring = parcelTrips(parcel);
  if (ask && !confirm(`This link adds ${bring ? `${bring} trip${bring === 1 ? "" : "s"}, ` : ""}people and settings to Track on this phone. Add them only if you're moving from your old Track.`)) return;
  let n;
  try {
    n = applyParcel(parcel);
  } catch {
    return toast("This phone has no room for them, so nothing was added.");
  }
  paintHomeJourney();
  syncYouTab();
  if (!views.journeys.hidden) journeysView.paint?.();
  if (!views.profile.hidden) paintProfile();
  toast(n ? `Your ${n} trip${n === 1 ? "" : "s"} moved with you, with your people and settings.` : "Your people and settings are here. Your trips were here already.");
}

/** At the old address: hand everything over to the new one. */
async function moveHome() {
  const parcel = await packAll().catch(() => null);
  const to = new URL(`${location.search}`, HOME);
  if (onIPhone() && inHomeScreenApp()) return showMoveCard(parcel);
  // A browser tab, or Android (where the new app shares Chrome's storage): carry it in the link
  // Too much to carry in a link (lots of photos): the card with a copy and paste, not a silent loss
  if (!parcel || parcel.length >= 1_500_000) return showMoveCard(parcel);
  location.replace(`${to.href}#${parcel}`);
}

/** The old iPhone home-screen app: three steps, one copy. */
function showMoveCard(parcel) {
  const host = new URL(HOME).host;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(parcel);
      btn.replaceChildren(svg(icons.check || icons.ticket), "Copied");
    } catch {
      toast("Couldn't copy. Use You, Export your data, then Import from a file in the new Track.");
    }
  };
  const btn = h("button", { type: "button", class: "cta", on: { click: copy } }, svg(icons.ticket), "Copy my trips");
  const card = h(
    "div",
    { class: "shared-card move-card", role: "region", "aria-label": "Track has a new address" },
    h("p", { class: "shared-kicker" }, svg(icons.share), "Track has a new address"),
    h("p", { class: "shared-text" }, "Track now lives at ", h("b", { text: host }), ". Bring everything with you in three steps:"),
    parcel ? btn : null,
    h(
      "ol",
      { class: "shared-steps" },
      h("li", { text: parcel ? "Tap Copy my trips." : "In You, tap Export your data." }),
      onIPhone() ? h("li", {}, "Open ", h("b", { text: host }), " in Safari, then Share, Add to Home Screen.") : h("li", {}, "Open ", h("b", { text: host }), " in this browser."),
      h("li", { text: parcel ? "Open the new Track, tap the search box on Today and paste." : "In the new Track, open You and tap Import from a file." })
    ),
    h("p", { class: "shared-small", text: parcel ? "Then you can delete this old icon. Trips, journeys, people, photos and settings come along. Boarding passes don't: bring those with You, Export your data." : "Then you can delete this old icon. The file brings your trips, boarding passes and journeys." })
  );
  $("#view-home").prepend(card);
}

/* ------------------------------------------------------------------ */
/* A trip someone shared with you                                      */
/* ------------------------------------------------------------------ */
//
// A shared link opens the trip's live page with a card: keep it in your trips, as someone's
// trip you follow or as yours. On an iPhone the link opens in Safari, which keeps its own
// storage apart from the Track on your Home Screen, and iOS won't let a link open a home-screen
// app. So there, the card's first button copies the trip, for pasting into Track's search box.

const onIPhone = () => /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const inHomeScreenApp = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;

function sharedSaved(s) {
  const no = String(s.no).replace(/\s+/g, "");
  // The same trip: same train, day and stop (you on the train and Mum getting off elsewhere are two)
  return s.mode === "flight" ? flightTrips(no, s.date)[0] : sortedJourneys("all").find((j) => !isFlight(j) && j.no === no && j.startDate === s.date && (!s.stop || stopOf(j).code === s.stop));
}

/** The trip on this page, as a saved trip: whose it is, from the live data. */
function tripFromPage(s, who) {
  const d = s.data;
  if (s.mode === "flight") return flightJourney(d, { for: who || null });
  const halts = d.stops.filter((x) => x.halts);
  // Where they board, when the link says (it was shared from a trip boarding along the way)
  const origin = halts.find((x) => x.code === s.board) || halts[0];
  const stop = halts.find((x) => x.code === s.stop) || halts.at(-1);
  return {
    no: d.number,
    name: d.name || "",
    startDate: s.date,
    from: { code: origin.code, name: origin.name },
    to: { code: stop.code, name: stop.name },
    dep: origin.sched.dep || origin.sched.arr,
    arr: stop.sched.arr || stop.sched.dep,
    km: Number.isFinite(stop.km) && Number.isFinite(origin.km) ? Math.round(stop.km - origin.km) : null,
    for: who || null,
  };
}

function sharedCard(s) {
  const card = h("div", { class: "shared-card", role: "region", "aria-label": "Shared with you" });
  const have = sharedSaved(s);
  const kicker = h("p", { class: "shared-kicker" }, svg(icons.share), "Shared with you");
  const safari = onIPhone() && !inHomeScreenApp();
  const hasTrips = sortedJourneys("all").length > 0;
  const save = (who) => {
    if (!addJourney(tripFromPage(s, who))) return toast("Couldn't save on this phone. Storage may be full or blocked.");
    navigator.vibrate?.(8);
    toast(who ? `Added to your trips as ${who}'s trip` : "Added to your trips");
    card.replaceWith(sharedCard(s));
    paintHomeJourney();
  };
  const ask = () => {
    // Whose trip: you, someone you follow already, or someone new
    const known = [...new Map(sortedJourneys("all").filter((j) => j.for).map((j) => [j.for.toLowerCase(), j.for])).values()].slice(0, 6);
    const input = h("input", { class: "me-input people-name", maxLength: 24, placeholder: "Or type their name", "aria-label": "Whose trip is it?", autocapitalize: "words", enterkeyhint: "done" });
    input.addEventListener("keydown", (e) => e.key === "Enter" && input.value.trim() && save(input.value.trim().replace(/\s+/g, " ")));
    put(
      card,
      kicker,
      h("p", { class: "shared-text" }, h("b", { text: "Whose trip is it?" })),
      h(
        "div",
        { class: "who-chips in-form" },
        h("button", { type: "button", class: "who-chip", on: { click: () => save(null) } }, avatar(null, { size: "xs", label: false }), h("span", { text: "Mine" })),
        known.map((n) => h("button", { type: "button", class: "who-chip", on: { click: () => save(n) } }, avatar(n, { size: "xs", label: false }), h("span", { text: n })))
      ),
      h("div", { class: "people-name-row" }, input),
      h("button", { type: "button", class: "cta", on: { click: () => (input.value.trim() ? save(input.value.trim().replace(/\s+/g, " ")) : input.focus()) } }, svg(icons.plus), "Add to my trips")
    );
    if (!known.length) input.focus({ preventScroll: true });
  };
  if (have) {
    put(
      card,
      kicker,
      h("p", { class: "shared-text" }, h("b", { text: have.for ? `In your trips, as ${have.for}'s trip.` : "In your trips." }), " It fills in live, on its own."),
      h(
        "div",
        { class: "shared-actions" },
        h("button", { type: "button", class: "cta secondary", on: { click: () => navigate({ m: s.mode, v: "journeys" }) } }, svg(icons.ticket), "See my trips"),
        // Two of you on the same train to the same stop: theirs is a trip of its own
        h("button", { type: "button", class: "cta secondary", on: { click: () => ask() } }, svg(icons.user), "Add it for someone else")
      )
    );
    return card;
  }
  const copyForApp = async () => {
    const link = tripLink({ mode: s.mode, no: s.no, date: s.date, stop: s.mode === "train" ? s.stop || null : null, board: s.mode === "train" ? s.board || null : null, ride: s.mode === "train" ? followedFor(s.no, s.date)?.id : null });
    let ok = false;
    try {
      await navigator.clipboard.writeText(link);
      ok = true;
    } catch {
      /* shown below to copy by hand */
    }
    put(
      card,
      kicker,
      h("p", { class: "shared-text" }, h("b", { text: ok ? "Copied. Now:" : "Copy this link, then:" })),
      ok ? null : h("p", { class: "shared-link", text: link }),
      h(
        "ol",
        { class: "shared-steps" },
        h("li", { text: "Open Track from your Home Screen." }),
        h("li", { text: "Tap the search box on Today and paste. The trip opens, ready to add." })
      ),
      h("p", { class: "shared-small", text: "No Track on your Home Screen yet? In Safari, tap Share, then Add to Home Screen. Or keep it here in Safari:" }),
      h("button", { type: "button", class: "cta secondary", on: { click: ask } }, svg(icons.plus), "Add it here instead")
    );
  };
  put(
    card,
    kicker,
    h("p", { class: "shared-text", text: safari ? "Keep it in your Track app and follow it from your Home Screen." : "Keep it in your trips. It fills in live as the day comes, on its own." }),
    h(
      "div",
      { class: "shared-actions" },
      // It copies (an iPhone can't open the home-screen app from a page), so it says so; with no
      // trips in this browser yet, keeping it here comes first
      safari ? h("button", { type: "button", class: hasTrips ? "cta" : "cta secondary", on: { click: copyForApp } }, svg(icons.ticket), "Copy for my Track app") : null,
      h("button", { type: "button", class: safari && hasTrips ? "cta secondary" : "cta", on: { click: ask } }, svg(icons.plus), safari ? `Add it here in ${/CriOS|FxiOS|EdgiOS/.test(navigator.userAgent) ? "this browser" : "Safari"}` : "Add to my trips")
    )
  );
  return card;
}

/** Flip to a trip without a finger: a tapped stub, or the arrow keys. */
function flipHomeTo(id, dir = 1) {
  const hero = $("#home-journey .home-jn.hero");
  if (!hero || prefersReducedMotion() || hero.dataset.flipping) {
    homeFront = id;
    return paintHomeJourney();
  }
  hero.dataset.flipping = "1";
  return makeFlap(hero, id, dir).finish(true);
}

/**
 * A saved trip's record (when you really left and arrived) comes from the live tracker, which only
 * sees runs from the last 4 days. So when the app opens, quietly read any trip that has ended or is
 * under way and isn't recorded yet. Train data is free; this is a handful of requests at most.
 */
let recording = false;
async function recordFinished() {
  if (recording) return;
  recording = true;
  try {
    const seen = new Set();
    for (const j of needsRecord().slice(0, 4)) {
      const k = `${j.no}/${j.startDate}`;
      if (seen.has(k)) continue;
      seen.add(k);
      const data = await sharedRun("train", j.no, j.startDate);
      if (data) recordRun(j.no, j.startDate, data);
    }
  } finally {
    recording = false;
  }
  if (!views.journeys.hidden) journeysView.paint();
}

/* ------------------------------------------------------------------ */
/* Pinned journey: the island stays on top, even after closing the app */
/* ------------------------------------------------------------------ */

const PIN_KEY = "pinned";
/**
 * Is this pinned trip over? Each journey says when it lets go (island.until: half an hour after
 * you got in, or four hours after it was expected if it was never reported). A copy saved before
 * that existed goes once its day is behind us.
 */
function pinOver(p, now = Date.now()) {
  if (!p) return false;
  if (p.island?.until) return now > Date.parse(p.island.until);
  return p.date < addDays(today(), -1) || (p.date < today() && now - Date.parse(p.island?.updatedAt || 0) > 12 * 3600000);
}
function readPin() {
  try {
    const p = JSON.parse(localStorage.getItem(PIN_KEY) || "null");
    // A trip that's over lets go of the top, whether or not the app refreshed it since
    if (p && (p.mode === "train" || p.mode === "flight") && p.no && p.island && !pinOver(p)) return p;
    if (p) localStorage.removeItem(PIN_KEY);
  } catch {
    /* private mode or a bad copy: nothing pinned */
  }
  return null;
}
let pinned = readPin();
let pinTimer = null;
let pinFetchedAt = 0;
let lastPinData = null;
const samePin = (s) => !!(pinned && s && s.mode === pinned.mode && s.no === pinned.no && (s.date || today()) === pinned.date);
const onOwnStatus = () => !views.status.hidden && !!session?.data;

function savePin(p) {
  pinned = p;
  try {
    if (p) localStorage.setItem(PIN_KEY, JSON.stringify(p));
    else localStorage.removeItem(PIN_KEY);
  } catch {
    /* private mode: the pin lasts for this visit */
  }
}

/**
 * Pin or unpin. The status screen's pin button, and the island on that journey's own screen,
 * toggle that journey. The island pinned on any other screen only unpins.
 */
function togglePin(source) {
  const here = onOwnStatus() ? session : null;
  if (source === "pinned" || !here || samePin(here)) {
    if (!pinned) return;
    if (pinned.auto) dismissAutoPin(pinned.auto); // you took it down: it stays down for that trip
    savePin(null);
    toast("Unpinned");
  } else {
    if (!here.island) return;
    savePin({ mode: here.mode, no: here.no, date: here.date || today(), stop: here.stop || null, island: here.island });
    toast("Pinned. It stays on top, even after you close the app.");
  }
  syncIsland();
  refreshPinned();
}

/** The pinned trip is over: take it down, and don't pin it again by itself. */
function letPinGo() {
  if (pinned?.auto) dismissAutoPin(pinned.auto);
  savePin(null);
}
let pinEndTimer = null;

/** Decide what the island shows on the current screen. */
function syncIsland() {
  if (pinned && pinOver(pinned)) letPinGo();
  // Leave on time even if nothing else happens on this screen
  clearTimeout(pinEndTimer);
  const ends = pinned?.island?.until ? Date.parse(pinned.island.until) - Date.now() : null;
  if (ends != null && ends > 0 && ends < 6 * 3600000) pinEndTimer = setTimeout(syncIsland, ends + 1000);
  const pinBtn = $("#status-pin");
  const here = onOwnStatus() ? session : null;
  pinBtn.setAttribute("aria-pressed", String(samePin(here)));
  pinBtn.setAttribute("aria-label", samePin(here) ? "Unpin from the top" : "Pin to the top, even after closing the app");
  if (here && (!pinned || samePin(here))) {
    // This journey's own screen: the island appears once the big status card scrolls away.
    island.setPinned(samePin(here));
    if (here.island) island.update(here.island);
    island.watch(here.anchor);
  } else if (pinned) {
    island.setPinned(true);
    island.pinOnTop(pinned.island);
  } else island.hide();
}

/**
 * Whose trip the island is: the one pinned (its id), else the saved trip on that run getting off
 * at the pinned stop. With two people on one train, a refresh never swaps whose name and stop show.
 */
function pinJourney(p) {
  const byId = p.auto ? journeyById(p.auto) : null;
  if (byId) return byId;
  if (p.mode === "train") {
    const runs = journeysForRun(p.no, p.date);
    return runs.find((j) => stopOf(j).code === p.stop) || runs[0] || null;
  }
  return flightTrips(p.no, p.date)[0] || null;
}
/** The island for a pinned trip, drawn the way its own page draws it. */
function pinView(p, data) {
  const journey = pinJourney(p);
  return p.mode === "train" ? renderTrain(data, { stop: p.stop, journey, foldOpen: false, onPickStop() {}, onToggleFold() {}, onChangeStop() {} }) : renderFlight(data, { journey });
}

/**
 * Keep a pinned journey fresh while you're elsewhere in the app: at most every 45 seconds,
 * however much you move around, and paused while the app is hidden.
 */
async function refreshPinned(force = false) {
  clearTimeout(pinTimer);
  if (!pinned || document.hidden || samePin(onOwnStatus() ? session : null)) return;
  const wait = 45000 - (Date.now() - pinFetchedAt);
  if (!force && wait > 0) {
    pinTimer = setTimeout(() => refreshPinned(true), wait);
    return;
  }
  pinFetchedAt = Date.now();
  const p = pinned;
  // The same trip still pinned? (Saving a fresh copy replaces the object, so compare the trip.)
  const still = () => !!pinned && pinned.mode === p.mode && pinned.no === p.no && pinned.date === p.date;
  let done = false;
  try {
    const data = await getLive(p.mode, p.no, p.date, { maxAgeMs: 15000 });
    const seen = lastPinData === data; // watchAllLive already built and saved the island from this copy
    lastPinData = data;
    const view = seen ? null : pinView(p, data);
    if (!still()) return;
    if (!seen) savePin({ ...pinned, island: view.island });
    done = p.mode === "train" ? data.status?.phase === "arrived" || pinOver(pinned) : !MODES.flight.refreshMs(data) || pinOver(pinned);
    if (!seen) syncIsland();
  } catch {
    /* keep the saved copy: the island shows how old it is */
  }
  // The same pace as the journey's own screen.
  const every = p.mode === "train" ? lastPinData && trainCadence(lastPinData, p.stop).ms : lastPinData && MODES.flight.refreshMs(lastPinData);
  if (still() && !done && every) pinTimer = setTimeout(() => refreshPinned(true), every);
}
/**
 * One copy of each run feeds every screen (live.js). When any screen brings a newer copy, the
 * others showing that run repaint from it: Today, the island, the full page, the trip list.
 */
watchAllLive((data, { kind, key }) => {
  const [, no, date] = key.split("|");
  if (kind === "flight") recordFlight(data);
  else recordRun(no, date, data);
  // The full status page, for a live day (not a planned or past one built from another day)
  const s = session;
  if (s && s.mode === kind && !s.loader && !s.fetching && s.data && s.data !== data && !s.data.status?.planned && !s.data.status?.past && liveKey(s.mode, s.no, s.date || today()) === key) {
    s.data = data;
    s.loadedAt = Date.now();
    s.error = null;
    paint();
  }
  // The island, unless the page it pins is the one open (that page drives it)
  if (pinned && liveKey(pinned.mode, pinned.no, pinned.date) === key && !samePin(onOwnStatus() ? session : null)) {
    lastPinData = data;
    pinFetchedAt = Date.now();
    const view = pinView(pinned, data);
    if (view.island) savePin({ ...pinned, island: view.island });
    syncIsland();
  }
  // Today and the trip list, when a saved trip runs on it
  const mine = sortedJourneys("all").some((j) => liveKey(isFlight(j) ? "flight" : "train", j.no, j.startDate) === key);
  if (mine && !views.home.hidden) paintHomeJourney();
  if (mine && !views.journeys.hidden) journeysView.paint();
  if (mine && !views.plans.hidden) plansView?.paint();
});
resumeOnboard();
/** Runs followed from a phone on board: looked at every 5 minutes while Track is open. */
function lookForRides() {
  if (document.hidden) return;
  checkRides((no, date) => {
    const run = peekLive("train", no, date);
    if (run) putLive("train", no, date, withTravellerReports(run, no, date)); // every screen follows
  });
}
setInterval(lookForRides, 5 * 60000);
lookForRides();
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState !== "visible") return;
  refreshPinned();
  autoPinToday();
  lookForRides();
  // A home-screen app can sit open for days: look for a newer Track now and then
  if (Date.now() - updateLooked > 6 * 3600000) checkForUpdate();
});

/**
 * Travel day: a saved trip pins itself to the top, so the island is there when you open the app
 * on the platform. Never over a pin you chose, and once you unpin it, not again for that trip.
 */
const AUTO_OFF_KEY = "autopin-off";
function autoPinOff() {
  try {
    return JSON.parse(localStorage.getItem(AUTO_OFF_KEY) || "[]");
  } catch {
    return [];
  }
}
function dismissAutoPin(id) {
  try {
    localStorage.setItem(AUTO_OFF_KEY, JSON.stringify([...autoPinOff().filter((x) => x !== id), id].slice(-30)));
  } catch {
    /* private mode: it may pin again next visit */
  }
}
let autoPinning = false;
let autoPinTried = 0;
async function autoPinToday() {
  if (pinned || autoPinning || document.hidden || Date.now() - autoPinTried < 120000) return;
  const off = autoPinOff();
  // (not a trip that's waiting for you to say how it ended: that's asked, not pinned)
  const j = sortedJourneys("upcoming").find((x) => isTravelDay(x) && !off.includes(x.id) && tripStage(x) !== "unreported");
  if (!j) return;
  autoPinning = true;
  autoPinTried = Date.now();
  try {
    const fl = isFlight(j);
    const data = fl
      ? await sharedRun("flight", j.no, j.startDate)
      : await sharedRun("train", j.no, j.startDate);
    if (!data) return; // no live data yet: try again next time the app comes up
    const view = fl ? renderFlight(data, { journey: j }) : renderTrain(data, { stop: stopOf(j).code, journey: j, foldOpen: false, onPickStop() {}, onToggleFold() {}, onChangeStop() {} });
    if (pinned || !view.island) return;
    if (view.island.until && Date.now() > Date.parse(view.island.until)) return void dismissAutoPin(j.id); // already over
    lastPinData = data;
    pinFetchedAt = Date.now();
    savePin(fl ? { mode: "flight", no: j.no, date: j.startDate, island: view.island, auto: j.id } : { mode: "train", no: j.no, date: j.startDate, stop: stopOf(j).code, island: view.island, auto: j.id });
    syncIsland();
    refreshPinned();
  } catch {
    /* no live data yet: try again next time the app comes up */
  } finally {
    autoPinning = false;
  }
}
byToggle.addEventListener("keydown", (e) => {
  if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) return;
  e.preventDefault();
  const other = byToggle.querySelector('[aria-checked="false"]');
  other.click();
  other.focus();
});

const resultsOpts = {
  root: $("#results-root"),
  title: $("#results-title"),
  sub: $("#results-sub"),
  navigate,
  toast: (m) => toast(m),
  footer: () => h("div", { class: "foot-stack" }, h("button", { type: "button", class: "link-quiet", "data-open": "sources", text: "Sources and credits" }), credit()),
};
// Trains and flights share the results screen; each mode has its own list behind it.
const resultsBy = { train: createResults({ ...resultsOpts, onSave: (t) => journeySheets.openAdd(t), onOpenSaved: (id) => journeySheets.openDetail(id) }), flight: createFlightResults(resultsOpts) };
const results = { redraw: () => Object.values(resultsBy).forEach((x) => x.redraw()) };
$("#results-back").addEventListener("click", (e) => {
  e.preventDefault();
  const r = current();
  navigate({ m: r.mode, by: "route", from: r.from, to: r.to, d: r.date, t: r.time });
});
$("#results-swap").addEventListener("click", () => resultsBy[current().mode]?.swap());

qInput.addEventListener("input", () => {
  const mode = MODES[current().mode];
  const cleaned = mode.clean(qInput.value);
  if (cleaned !== qInput.value) qInput.value = cleaned;
  qInput.removeAttribute("aria-invalid");
  qError.hidden = true;
});

form.addEventListener("submit", (e) => {
  e.preventDefault();
  const { mode, by } = current();
  if (by === "route") {
    const v = routePanel.validate();
    if (v) navigate({ m: mode, from: v.from, to: v.to, d: flip.value, t: v.time });
    return;
  }
  const problem = MODES[mode].check(qInput.value.trim());
  if (problem) {
    qInput.setAttribute("aria-invalid", "true");
    qError.textContent = problem;
    qError.hidden = false;
    qInput.focus();
    return;
  }
  const typed = qInput.value.replace(/\s/g, "");
  if (mode === "flight" && isReg(typed)) return navigate({ m: "flight", reg: typed });
  navigate({ m: mode, no: typed, d: flip.value });
});

document.addEventListener("click", (e) => {
  const opener = e.target.closest("[data-open='sources']");
  if (opener) {
    e.preventDefault();
    sources.showModal();
  }
});

$("#sources-close").addEventListener("click", () => sources.close());
closeOnBackdrop(sources);

// Back closes a sheet, the way it does in every phone app, instead of leaving the page under it.
// Each sheet adds a history entry as it opens; closing it any other way (swipe, Escape, a button)
// takes that entry back off, but only while it's still the current one: a button in a sheet that
// opens another screen leaves history as that screen made it.
const sheetStack = [];
let ownBack = 0;
const showModal = HTMLDialogElement.prototype.showModal;
const watched = new WeakSet();
HTMLDialogElement.prototype.showModal = function () {
  showModal.call(this);
  // A sheet starts on its heading, not on a close button that's hidden on touch screens
  if (document.activeElement?.matches?.('.sheet-head .icon-btn[aria-label="Close"]')) {
    const title = this.querySelector(".sheet-head h2, h2");
    if (title) {
      title.tabIndex = -1;
      title.focus({ preventScroll: true });
    }
  }
  // Closed and opened again in one tap (Edit in a sheet): it keeps its entry
  if (sheetStack.some((x) => x.d === this)) return;
  const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  // Another sheet just closed in the same tap (Edit details opens a new one): take over its
  // entry instead of stacking a second, so one Back is always one step
  const top = sheetStack.at(-1);
  if (top && !top.d.open && history.state?.sheet === top.id) {
    sheetStack.pop();
    sheetStack.push({ d: this, id });
    history.replaceState({ ...(history.state || {}), sheet: id }, "", location.href);
  } else {
    sheetStack.push({ d: this, id });
    history.pushState({ ...(history.state || {}), sheet: id }, "", location.href);
  }
  if (watched.has(this)) return;
  watched.add(this);
  this.addEventListener("close", () => {
    if (this.open) return; // opened again before this ran
    const at = sheetStack.findIndex((x) => x.d === this);
    if (at < 0) return; // closed by Back, or its entry went to the next sheet
    const [{ id: mine }] = sheetStack.splice(at, 1);
    if (history.state?.sheet === mine) {
      ownBack++;
      history.back();
    }
  });
};
let navAfterBack = null; // a navigation that came while a sheet's own Back was still on its way
window.addEventListener("popstate", () => {
  if (ownBack) {
    ownBack--;
    if (!ownBack && navAfterBack) {
      const [params, opts] = navAfterBack;
      navAfterBack = null;
      navigate(params, opts);
    }
    return;
  }
  const top = sheetStack.pop();
  if (top?.d.open) return top.d.close();
  // An entry left by a sheet that closed as it opened another screen: step over it
  const left = history.state?.sheet;
  if (left && !sheetStack.some((x) => x.id === left)) return history.back();
  route({ pop: true });
});
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && session?.data && Date.now() - session.loadedAt > (MODES[session.mode].refreshMs(session.data, session.stop) || Infinity)) load({ silent: true });
});
window.addEventListener("online", () => {
  if (session?.error) retryNow();
});

$("#home-credit").append(credit());

// The add-to-home-screen button shows only where this browser can actually add it.
const syncInstall = (way) => {
  const was = document.documentElement.dataset.install;
  if (way) document.documentElement.dataset.install = way;
  else delete document.documentElement.dataset.install;
  if (way === was) return;
  // An open panel keeps up: written steps become the one-tap button the moment the browser allows it.
  const open = [...document.querySelectorAll(".install.open")];
  if (!open.length) return;
  if (!way) {
    open.forEach((b) => b.set(false));
    toast(installPlace === "home" ? "Track is on your home screen" : "Track is installed");
    return;
  }
  for (const b of open) {
    const hadFocus = b.contains(document.activeElement);
    b.refill();
    if (way === "prompt" && hadFocus) b.querySelector(".support-btn")?.focus();
  }
  if (way === "prompt") toast("One-tap install is ready");
};
syncInstall(installWay());
onInstallChange(syncInstall);

// Floating chai and install buttons (desktop only; phones get inline ones above the signature)
const chaiFloat = chai("float");
const installFloat = install("float");
const floats = [chaiFloat, installFloat];
document.body.append(chaiFloat, installFloat);
document.addEventListener("click", (e) => {
  for (const f of floats) if (f.classList.contains("open") && !f.contains(e.target)) f.set(false);
});
/* Folding, unfolding or turning the phone moves everything: what was at the top of the screen is
   put back there. Noted whenever scrolling settles, since by the time the size changes it's gone. */
{
  let at = null;
  let settled = 0;
  const note = () => {
    const el = scrollY > 40 ? document.elementFromPoint(innerWidth * 0.3, 120)?.closest("main li, main button, main .card, main section, main p") : null;
    at = el ? { el, top: el.getBoundingClientRect().top } : null;
  };
  addEventListener("scroll", () => (clearTimeout(settled), (settled = setTimeout(note, 150))), { passive: true });
  for (const q of ["(min-width: 680px)", "(min-width: 840px)", "(max-height: 479.98px)"])
    matchMedia(q).addEventListener("change", () => {
      const was = at;
      clearTimeout(settled);
      if (was?.el.isConnected && was.el.offsetHeight) requestAnimationFrame(() => scrollBy({ top: was.el.getBoundingClientRect().top - was.top, behavior: "instant" }));
    });
}

if (window.matchMedia("(hover: hover) and (pointer: fine) and (min-width: 1200px)").matches) {
  // Each one says hello once, chai first, and only if nobody has touched either yet.
  const peek = (f, delay) =>
    setTimeout(() => {
      if (document.hidden || document.querySelector('[role="alert"].empty') || getComputedStyle(f).display === "none" || floats.some((o) => o.dataset.touched || o.classList.contains("open"))) return;
      f.set(true);
      setTimeout(() => !f.dataset.touched && f.set(false, { slow: true }), 6000);
    }, delay);
  peek(chaiFloat, 3500);
  peek(installFloat, 12000);
}
setupTheme();
setupClock();
syncTripsBadge();
route();
// Once the page has settled: record how any saved trip went, pin today's trip, and look at any
// booking that's due (a waitlist moving, a chart coming out).
(window.requestIdleCallback || ((fn) => setTimeout(fn, 1500)))(() => {
  recordFinished();
  fillUpcoming().then(catchUpFlights);
  checkForUpdate();
  // Works with no signal: boarding passes and saved trips open at the gate (see sw.js)
  keepForOffline();
  if (movedAway()) moveHome();
  autoPinToday();
  checkDueBookings((m) => toast(m)).then((n) => n && (paintHomeJourney(), !views.journeys.hidden && journeysView.paint()));
});

/* ------------------------------------------------------------------ */
/* Appearance                                                          */
/* ------------------------------------------------------------------ */

function setupTheme() {
  for (const b of document.querySelectorAll(".theme-seg button")) {
    b.prepend(svg(icons[THEME_ICON[b.dataset.theme]]));
    b.addEventListener("click", () => setTheme(b.dataset.theme));
  }
  window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
    if (document.documentElement.dataset.themeChoice === "auto") themeChanged();
  });
  syncThemeUI();
}

/** 12- or 24-hour times. Stored like the theme; theme.js applies it before first paint. */
function setupClock() {
  const sync = () => {
    for (const b of document.querySelectorAll(".clock-seg button")) b.setAttribute("aria-checked", String(b.dataset.clock === document.documentElement.dataset.clock));
  };
  for (const b of document.querySelectorAll(".clock-seg button")) {
    b.addEventListener("click", () => {
      if (document.documentElement.dataset.clock === b.dataset.clock) return;
      document.documentElement.dataset.clock = b.dataset.clock;
      try {
        localStorage.setItem("clock", b.dataset.clock);
      } catch {
        /* private mode: the choice lasts for this visit */
      }
      sync();
      // Redraw whatever is showing times right now.
      if (session?.data && !statusRoot.closest("[hidden]")) paint();
      results?.redraw();
    });
  }
  sync();
}

function setTheme(choice) {
  document.documentElement.dataset.themeChoice = choice;
  try {
    localStorage.setItem("theme", choice);
  } catch {
    /* private mode: the choice lasts for this visit */
  }
  themeChanged();
}

function themeChanged() {
  const root = document.documentElement.dataset;
  root.theme = root.themeChoice === "dark" || (root.themeChoice === "auto" && window.matchMedia("(prefers-color-scheme: dark)").matches) ? "dark" : "light";
  syncThemeUI();
  // Map colours are baked in when it loads, so redraw an open map.
  if (session?.data && session.mapCtl) {
    session.mapCtl.destroy();
    session.mapCtl = null;
    session.mapEl = null;
    paint();
  }
}

function syncThemeUI() {
  const c = document.documentElement.dataset.themeChoice;
  for (const b of document.querySelectorAll(".theme-seg button")) b.setAttribute("aria-checked", String(b.dataset.theme === c));
  $('meta[name="theme-color"]').setAttribute("content", isDarkTheme() ? "#302e2d" : "#eee8dc");
}

/* ------------------------------------------------------------------ */
/* Routing: the URL is the only state                                  */
/* ------------------------------------------------------------------ */

/** A plane's registration (VT-IIK, A6-EUA, N784AV, or VTIIK typed without its dash), never a flight number. */
function isReg(v) {
  const r = String(v || "").toUpperCase();
  if (r.length < 4 || r.length > 8 || /^[A-Z0-9]{2}\d{1,4}[A-Z]?$/.test(r)) return false;
  if (/^[A-Z0-9]{1,3}-[A-Z0-9]{1,5}$/.test(r) || /^N\d{1,5}[A-Z]{0,2}$/.test(r)) return true;
  const p = REG_PREFIXES.find((x) => r.startsWith(x));
  return !!p && /^[A-Z0-9]{2,5}$/.test(r.slice(p.length)) && /[A-Z]/.test(r.slice(p.length));
}

function okDate(d) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d || "")) return "";
  const t = Date.parse(`${d}T00:00:00Z`);
  if (!Number.isFinite(t) || new Date(t).toISOString().slice(0, 10) !== d) return ""; // 2026-02-31
  return d >= EARLIEST && d <= addDays(today(), LATEST_DAYS) ? d : "";
}

function current() {
  const p = new URLSearchParams(location.search);
  const m = p.get("m");
  const code = (k) => ((p.get(k) || "").toUpperCase().match(/^[A-Z]{1,5}$/) || [""])[0];
  return {
    mode: m === "train" || m === "flight" ? m : null,
    no: (p.get("no") || "").toUpperCase(),
    // A day the app can show (a real date, from 1990 to a year ahead); anything else (a mangled
    // or hand-edited link) falls back to today, and route() says so
    date: okDate(p.get("d")),
    badDate: !!p.get("d") && !okDate(p.get("d")),
    stop: (p.get("s") || "").toUpperCase(),
    board: /^[A-Za-z]{1,5}$/.test(p.get("b") || "") ? p.get("b").toUpperCase() : "",
    by: p.get("by") === "route" ? "route" : "number",
    from: code("from"),
    to: code("to"),
    time: /^\d{2}:\d{2}$/.test(p.get("t") || "") ? p.get("t") : "",
    view: (m === "train" || m === "flight") && p.get("v") === "journeys" ? "journeys" : null,
    reg: m === "flight" && isReg(p.get("reg") || "") ? (p.get("reg") || "").toUpperCase() : "",
    // Journeys: the list, one of yours (id), or one someone shared (?v=journey&s=<short id>, or the
    // whole journey after #)
    page: !m && ["profile", "ask", "plans"].includes(p.get("v")) ? p.get("v") : !m && p.get("v") === "journey" ? "plans" : null,
    id: /^[a-z0-9]{4,24}$/i.test(p.get("id") || "") ? p.get("id") : null,
    add: p.get("add") === "1" ? "1" : null,
    s: !m && p.get("v") === "journey" ? (/^[0-9A-Za-z]{7}$/.test(p.get("s") || "") ? p.get("s") : null) : null,
    hash: !m && p.get("v") === "journey" && /^#?trackj1\./.test(location.hash) ? location.hash.slice(1) : null,
    q: p.get("q") || "",
    shared: p.get("shared") === "1",
  };
}

function navigate(params, opts = {}) {
  // A sheet just closed and its history entry is still being taken off: go once that's done,
  // or the Back would undo this navigation
  if (ownBack) return void (navAfterBack = [params, opts]);
  const clean = Object.fromEntries(Object.entries(params).filter(([, v]) => v));
  const qs = new URLSearchParams(clean).toString();
  if (!views.results.hidden) resultsBy[document.body.dataset.mode]?.leave(window.scrollY); // so Back lands where you were
  history[opts.replace ? "replaceState" : "pushState"](opts.state || null, "", qs ? `?${qs}` : location.pathname);
  route(opts);
}

function backToSearch() {
  const r = current();
  prefill = { mode: r.mode, no: r.no, date: r.date };
  navigate({ m: r.mode });
}


function route(opts = {}) {
  // A link from someone on board: follow their phone's times, and keep the code out of the address
  const at = new URL(location.href);
  if (at.searchParams.has("f")) {
    if (followRide(at.searchParams.get("no") || "", at.searchParams.get("d") || "", at.searchParams.get("f"))) lookForRides();
    at.searchParams.delete("f");
    history.replaceState(history.state, "", at);
  }
  const r = current();
  if (r.badDate && badDateSaid !== location.search) {
    badDateSaid = location.search;
    setTimeout(() => toast("That link's date didn't look right, so this is today."), 300);
  }
  const isResults = !!(r.mode && r.from && r.to && r.by !== "route");
  const target = !r.mode ? r.page || "home" : r.no || r.reg ? "status" : r.view === "journeys" ? "journeys" : isResults ? "results" : "search";
  const from = lastTarget;
  lastTarget = target;
  if (TABS.includes(target)) activeTab = target;
  else if (target === "results") activeTab = "search";
  else if (target === "ask") activeTab = from && TABS.includes(from) ? activeTab : "home"; // from a tab: that tab stays lit
  else if (!from) activeTab = "search"; // a shared link straight to a train or flight
  const apply = () => {
    for (const [name, el] of Object.entries(views)) el.hidden = name !== target;
    document.body.dataset.mode = r.mode || "home";
    document.body.dataset.view = target;
    syncTabs(r);
    if (target !== "status") stopSession();
    if (target !== "plans") plansView?.leave();
    let scrollTo = 0;
    if (target === "search") setupSearch(r);
    if (target === "status") openStatus(r);
    if (target === "results") {
      const other = r.mode === "train" ? "flight" : "train";
      resultsBy[other].pause();
      scrollTo = resultsBy[r.mode].open({ ...r, date: validRouteDate(r.date, r.mode) }, { pop: opts.pop });
    }
    if (target === "home") {
      document.title = "Track · Today";
      paintHomeJourney();
    }
    if (target === "journeys") {
      document.title = "Trips · Track";
      journeysView.open();
      recordFinished();
    }
    if (target === "ask") {
      document.title = "Ask · Track";
      askView.open(r.q);
    }
    if (target === "profile") {
      document.title = "You · Track";
      paintProfile();
    }
    if (target === "plans") openPlans(r);
    if (!opts.keepFocus) views[target].querySelector("[data-focus]")?.focus({ preventScroll: true });
    window.scrollTo({ top: scrollTo, behavior: "instant" });
    syncIsland();
    refreshPinned();
  };

  // No page animation while a pop-up is open (it sits in the top layer and would be caught
  // half-way), or when the screen doesn't change.
  if (!document.startViewTransition || prefersReducedMotion() || opts.instant || !from || from === target || document.querySelector("dialog[open]")) return apply();

  // Which way the screen moves: deeper slides in from the right, back slides away to the right,
  // and tabs slide toward the tab you picked.
  let nav = "fade";
  if (DEPTH[target] > DEPTH[from]) nav = "push";
  else if (DEPTH[target] < DEPTH[from] || opts.back) nav = "pop";
  else if (TABS.includes(from) && TABS.includes(target)) nav = TABS.indexOf(target) > TABS.indexOf(from) ? "tab-right" : "tab-left";
  document.documentElement.dataset.nav = nav;
  const t = document.startViewTransition(apply);
  // A transition can be cancelled (the keyboard opening resizes the screen): the page has
  // already changed by then, so there's nothing to do but tidy up.
  t.ready.catch(() => {});
  t.finished.catch(() => {}).finally(() => delete document.documentElement.dataset.nav);
}

/** Journeys: loaded the first time you open the tab (the map and planner aren't needed on Today). */
async function openPlans(r) {
  if (!plansView) {
    plansLoading ||= import("./plan-ui.js").then(({ createPlansView }) =>
      createPlansView({
        root: views.plans,
        navigate,
        toast: (m, a) => toast(m, a),
        tripById: journeyById,
        allTrips: () => sortedJourneys("all"),
        tripStage,
        openTrip: (j) => journeySheets.openDetail(j.id),
        // On the day, the trips in a journey are looked up as it opens (live.js keeps to each run's pace)
        refreshLegs: (trips) => trips.filter((j) => isLiveNow(j)).forEach((j) => getLive(isFlight(j) ? "flight" : "train", j.no, j.startDate).catch(() => null)),
        openAddTrip: (kind, then) => journeySheets.openAdd(null, { kind, then }),
      })
    );
    try {
      plansView = await plansLoading;
    } catch {
      plansLoading = null;
      const again = () => (window.removeEventListener("online", again), activeTab === "plans" && openPlans(r));
      window.addEventListener("online", again, { once: true });
      views.plans.replaceChildren(
        h("div", { class: "pl-fail" }, h("p", { class: "pl-note", text: navigator.onLine === false ? "Journeys couldn't load: you're offline." : "Journeys couldn't load. Reload Track to try again." }), h("button", { type: "button", class: "cta secondary", on: { click: () => location.reload() } }, svg(icons.refresh), "Reload"))
      );
      return;
    }
  }
  if (lastTarget === "plans") plansView.open(r);
}

/** The tab bar: which tab you're in, and where Search and Trips take you. */
function syncTabs(r) {
  for (const a of document.querySelectorAll("#tabbar .tab")) {
    const on = a.dataset.tab === activeTab;
    if (on) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  }
  const mode = r.mode || lastMode || (railFirst() ? "train" : "flight");
  if (r.mode) lastMode = r.mode;
  $('#tabbar [data-tab="search"]').href = `?m=${mode}`;
  $('#tabbar [data-tab="journeys"]').href = `?m=${mode}&v=journeys`;
}

/* ------------------------------------------------------------------ */
/* Search                                                              */
/* ------------------------------------------------------------------ */

/** A route search date inside the allowed window, or today. */
function validRouteDate(d, mode = "train") {
  const [min, max] = mode === "flight" ? flightRouteRange() : routeRange();
  return /^\d{4}-\d{2}-\d{2}$/.test(d || "") && d >= min && d <= max ? d : today();
}

function setupSearch(r) {
  syncModeSwitch(r.mode);
  const byRoute = r.by === "route" && !!MODES[r.mode]?.route;
  const cfg = byRoute ? { ...MODES[r.mode], ...MODES[r.mode].route } : MODES[r.mode];
  $("#search-title").textContent = cfg.title;
  $("#q-label").textContent = cfg.label;
  $("#q-hint").textContent = cfg.hint;
  $("#date-q").textContent = cfg.dateQ;
  $("#cta-text").textContent = cfg.cta;

  document.title = `${byRoute ? (r.mode === "flight" ? "Flights between airports" : "Trains between stations") : r.mode === "flight" ? "Find a flight" : "Find a train"} · Track`;
  byToggle.hidden = !MODES[r.mode]?.route;
  const [numberLabel, groupLabel] = BY_LABEL[r.mode] || BY_LABEL.train;
  $("#by-number-label").textContent = numberLabel;
  byToggle.setAttribute("aria-label", groupLabel);
  byToggle.dataset.by = byRoute ? "route" : "number";
  for (const b of byToggle.querySelectorAll("button")) {
    const on = b.dataset.by === byToggle.dataset.by;
    b.setAttribute("aria-checked", String(on));
    b.tabIndex = on ? 0 : -1;
  }
  const show = (el, on) => {
    if (on && el.hidden) {
      el.classList.remove("panel-in");
      void el.offsetWidth;
      el.classList.add("panel-in");
    }
    el.hidden = !on;
  };
  show($("#panel-number"), !byRoute);
  show($("#panel-route"), byRoute);
  show($("#time-set"), byRoute);
  qInput.placeholder = cfg.placeholder;
  qInput.inputMode = cfg.inputmode;
  qInput.maxLength = cfg.maxlength;
  qInput.autocapitalize = r.mode === "flight" ? "characters" : "off";
  const carry = prefill && prefill.mode === r.mode ? prefill : null;
  prefill = null;
  qInput.value = carry?.no ? cfg.clean(carry.no) : "";
  qInput.removeAttribute("aria-invalid");
  qError.hidden = true;

  if (byRoute) {
    routePanel ||= createRoutePanel();
    routePanel.reset({ from: carry?.from || r.from, to: carry?.to || r.to, time: carry?.time || r.time, kind: r.mode });
  }

  const [min, max] = cfg.range();
  const wanted = carry?.date || r.date;
  const here = r.mode === "flight" ? phoneToday() : today();
  const start = wanted && wanted >= min && wanted <= max ? wanted : here > max ? max : here < min ? min : here;
  const readout = (v) => {
    $("#date-long").textContent = longDate(v);
    $("#date-rel").textContent = relativeDay(v, today());
    if (byRoute) routePanel.onDate(v);
  };
  // One line under the date says what Track can show for it
  const hint = byRoute
    ? () => ({ tone: "live", text: r.mode === "flight" ? "Flights between airports: from yesterday to a week ahead, from the airports' boards." : "Trains between stations: from 3 days ago to 4 months ahead, from the timetable." })
    : (v) => dayHint(r.mode, v, today());
  flip = createDateField($("#flip"), { value: start, min, max, onChange: readout, id: "search-date", label: cfg.dateQ, hint });
  readout(start);
}

/* ------------------------------------------------------------------ */
/* Status                                                              */
/* ------------------------------------------------------------------ */

function stopSession() {
  if (!session) return;
  clearTimeout(session.timer);
  clearInterval(session.retryTick);
  session.loader?.destroy();
  session.io?.disconnect();
  session.mapCtl?.destroy();
  jumpBtn.classList.remove("show");
  session = null;
}

/** A plane's own page, by registration: what it is, its photo, where it is, its day. */
async function openPlane(r) {
  stopSession();
  session = null;
  // Pin and share are a flight's; on a plane's page, Refresh looks the plane up again
  $("#status-pin").hidden = true;
  $("#status-share").hidden = true;
  $("#status-title").textContent = r.reg;
  $("#status-sub").textContent = "Aircraft";
  document.title = `Plane ${r.reg} · Track`;
  statusRoot.setAttribute("aria-busy", "true");
  statusRoot.replaceChildren(h("div", { class: "jn-live-skel", "aria-hidden": "true" }, h("span", { class: "skel", vars: { width: "100%", height: "220px" } }), h("span", { class: "skel", vars: { width: "70%", height: "26px" } }), h("span", { class: "skel", vars: { width: "100%", height: "160px" } })));
  try {
    const a = await api("/api/aircraft", { reg: r.reg }, { timeout: 25000, retries: 1 });
    if (current().reg !== r.reg) return;
    $("#status-title").textContent = a.reg;
    $("#status-sub").textContent = [a.maker, a.model?.replace(new RegExp(`^${a.maker} `), "")].filter(Boolean).join(" ") || "Aircraft";
    statusRoot.replaceChildren(renderPlanePage(a, { onOpenFlight: (no, d) => navigate({ m: "flight", no, d }) }), h("footer", { class: "status-foot" }, h("button", { type: "button", class: "link-quiet", "data-open": "sources", text: "Sources and credits" })));
  } catch (e) {
    if (current().reg !== r.reg) return; // you've moved on: leave the page you're on alone
    statusRoot.replaceChildren(h("div", { class: "empty compact" }, h("h2", { class: "display", text: e instanceof ApiError && e.code === "not_found" ? `No plane found as ${r.reg}` : "Couldn't look this plane up" }), h("p", { text: e instanceof ApiError && e.code === "not_found" ? "Check the registration: it's painted near the tail, like VT-IIK or N784AV." : "Check your connection and try again." }), e instanceof ApiError && e.code === "not_found" ? null : h("button", { type: "button", class: "cta", on: { click: () => openPlane(r) } }, svg(icons.refresh), "Try again")));
  } finally {
    if (current().reg === r.reg) statusRoot.setAttribute("aria-busy", "false");
  }
}

function openStatus(r) {
  if (r.reg) return openPlane(r);
  $("#status-pin").hidden = false;
  $("#status-share").hidden = false;
  const same = session && session.mode === r.mode && session.no === r.no && session.date === r.date;
  if (same) {
    session.stop = r.stop;
    if (session.data) paint();
    return;
  }
  stopSession();
  document.title = `${r.mode === "flight" ? fmtFlight(r.no) : r.no} · Track`; // its own name while it loads
  session = { ...r, data: null, error: null, loadedAt: 0, foldOpen: false, mapCtl: null, mapEl: null, loader: null };
  $("#status-title").textContent = r.mode === "train" ? `Train ${r.no}` : fmtFlight(r.no);
  $("#status-sub").textContent = longDate(r.date || today());
  load();
}

$("#status-back").addEventListener("click", (e) => {
  e.preventDefault();
  // Opened from a route search: go back to that list, where you were.
  if (history.state?.from === "results" || history.state?.from === "journeys") history.back();
  else backToSearch();
});
$("#status-refresh").addEventListener("click", () => (current().reg ? openPlane(current()) : session?.data ? load({ manual: true }) : retryNow()));
$("#status-pin").addEventListener("click", () => togglePin("topbar"));
$("#status-share").addEventListener("click", share);
jumpBtn.addEventListener("click", () => session?.currentRow?.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "center" }));

function showLoader(s) {
  s.loader?.destroy();
  s.loader = createLoader(s.mode, s.mode === "train" ? s.no : fmtFlight(s.no));
  const bar = (w, hgt) => {
    const el = h("span", { class: "skel" });
    el.style.width = w;
    el.style.height = hgt;
    return el;
  };
  statusRoot.setAttribute("aria-busy", "true");
  statusRoot.replaceChildren(
    s.loader.el,
    h("div", { class: "card skel-card", "aria-hidden": "true" }, bar("40%", "12px"), bar("65%", "26px"), bar("45%", "54px")),
    h("div", { class: "card skel-card", "aria-hidden": "true" }, [80, 60, 72].map((w) => bar(`${w}%`, "14px")))
  );
}

async function load({ silent = false, manual = false } = {}) {
  const s = session;
  if (!s) return;
  // Newest wins: an older check that answers late (an auto refresh while you tapped Refresh)
  // neither paints over the newer data nor schedules a second timer.
  const seq = (s.seq = (s.seq || 0) + 1);
  const current = () => session === s && s.seq === seq;
  clearTimeout(s.timer);
  clearInterval(s.retryTick);
  const btn = $("#status-refresh");
  btn.classList.add("spinning");
  btn.setAttribute("aria-busy", "true");
  if (!s.data) showLoader(s);

  try {
    if (!navigator.onLine) throw new ApiError("offline", "You're offline.");
    // A tap on Refresh asks the source again (trains and flights), not just our shared copy
    const params = { no: s.no, date: s.date || today(), fresh: manual ? "1" : null };
    s.fetching = true;
    const data = await fetchStatus(s, params).finally(() => (s.fetching = false));
    if (!current()) return;
    if (s.loader) {
      await s.loader.finish();
      if (!current()) return;
      s.loader.destroy();
      s.loader = null;
    }
    s.data = data;
    s.loadedAt = Date.now();
    s.error = null;
    paint();
    if (manual) toast("Updated just now");
  } catch (err) {
    if (!current()) return;
    s.loader?.destroy();
    s.loader = null;
    s.error = err;
    if (s.data) showRefreshProblem(err, manual || !silent);
    else paintError(err);
  } finally {
    if (current()) {
      btn.classList.remove("spinning");
      btn.removeAttribute("aria-busy");
      const phase = s.data?.status?.phase;
      // Landed isn't finished: the agreed pattern has one more check 15 min later, for the belt
      const finished = (s.mode === "train" && phase === "arrived") || (s.mode === "flight" && phase === "cancelled");
      const every = s.data ? MODES[s.mode].refreshMs(s.data, s.stop) : 0;
      if (s.data && !finished && every && !s.data.status?.planned && !s.data.status?.past) s.timer = setTimeout(() => load({ silent: true }), every);
      // A planned day (a train's run hasn't started, a flight more than two days off) isn't checked,
      // but a page left open overnight shouldn't stay on the timetable when the day comes: look
      // again just after live status opens for it (midnight in India on the day for a train, two
      // days before for a flight), never sooner than an hour from now.
      else if (s.data?.status?.planned && !s.data.status.past) {
        const opens = Date.parse(`${s.mode === "train" ? s.date || today() : addDays(s.date || today(), -2)}T00:01:00+05:30`);
        const wait = Math.max(60 * 60000, opens - Date.now());
        if (wait < 3 * 86400000) s.timer = setTimeout(() => load({ silent: true }), Math.min(wait, 2 ** 31 - 1));
      }
    }
  }
}

/**
 * Live status, or for a day the live source doesn't cover yet (a train before its run starts, a
 * flight more than two days off) the timetable from the latest run or a nearby day, moved to
 * that date and marked planned. Far flight dates never reach the paid source this way.
 */
async function fetchStatus(s, params) {
  const want = s.date || today();
  const opts = { timeout: s.mode === "train" ? 25000 : 20000, retries: 1 };
  const ahead = s.mode === "train" ? want > today() : want > addDays(today(), 2);
  const before = s.mode === "train" ? want < addDays(today(), -3) : want < addDays(today(), -2);
  if (!ahead && !before) return getLive(s.mode, s.no, params.date, { fresh: !!params.fresh, maxAgeMs: 15000 });
  if (before) return pastDay(s, want, opts);
  const tries = s.mode === "train" ? [today(), addDays(today(), -1), addDays(today(), -2)] : [today(), addDays(today(), 1), addDays(today(), -1), addDays(today(), 2)];
  for (const d of tries) {
    const x = await getLive(s.mode, s.no, d, { free: true }).catch((e) => (e instanceof ApiError && (e.code === "not_found" || e.status === 404) ? null : Promise.reject(e)));
    if (x?.stops?.length || x?.departure) return planAhead(x, d, want, s.mode);
  }
  throw new ApiError("not_found", s.mode === "train" ? `Train ${s.no} wasn't found running recently, so its timetable isn't available.` : `Flight ${fmtFlight(s.no)}'s schedule couldn't be read from a free source just now. It shows within two days of the flight, or try again later.`, 404);
}

/** That day's own record, looked up once and kept by the server: gates, belt, plane and real times. */
async function dayRecord(s, want) {
  const f = await pastFlight(s.no, want);
  if (!["landed", "cancelled", "diverted"].includes(f?.status?.phase)) return null;
  return { ...f, status: { ...f.status, past: true, record: true, reported: true, leftGate: true, planned: false } };
}

/**
 * A day older than the live sources keep. Flights: today's flight carries about two weeks of
 * records (when it really left and arrived); up to a year back, one lookup has that day. Older, and
 * for trains past 3 days, the timetable for that day, marked as such.
 */
async function pastDay(s, want, opts) {
  // Too old to fetch: say so plainly (the error screen offers the usual timetable instead)
  if (dayKind(s.mode, want, today()) === "old" && !s.timetableOk) throw new ApiError("too_old", "too old", 400);
  const tries = s.mode === "train" ? [today(), addDays(today(), -1), addDays(today(), -2)] : [today(), addDays(today(), -1), addDays(today(), 1)];
  for (const d of tries) {
    const x = await getLive(s.mode, s.no, d, { free: true }).catch((e) => (e instanceof ApiError && (e.code === "not_found" || e.status === 404) ? null : Promise.reject(e)));
    if (!(x?.stops?.length || x?.departure)) continue;
    const p = planAhead(x, d, want, s.mode);
    p.status.past = true;
    const rec = s.mode === "flight" ? (x.history || []).find((r) => r.date === want) : null;
    if (rec) Object.assign(p, flightFromRecord(p, rec));
    else if (s.mode === "flight") return (await dayRecord(s, want)) || p;
    return p;
  }
  if (s.mode === "flight") {
    const f = await dayRecord(s, want);
    if (f) return f;
  }
  throw new ApiError("not_found", s.mode === "train" ? `Train ${s.no} wasn't found running recently, so its timetable isn't available.` : `Flight ${fmtFlight(s.no)} wasn't found around today, so its record isn't available.`, 404);
}


function retryNow() {
  const s = session;
  if (!s) return;
  clearInterval(s.retryTick);
  forgetErrors(); // asking again means asking, not repeating the last error
  load();
}

function paint() {
  const s = session;
  const before = new Map([...statusRoot.querySelectorAll("[data-k]")].map((el) => [el.dataset.k, el.textContent]));
  const scrollY = window.scrollY;

  const view =
    s.mode === "train"
      ? renderTrain(s.data, {
          stop: s.stop,
          foldOpen: s.foldOpen,
          journey: savedHere(s),
          onboard: true,
          // You told Track how it ended (or where the train is): fold it in and show it everywhere
          onTold: (msg) => {
            s.data = withTravellerReports(s.data, s.no, s.date || today());
            paint();
            afterTold(s.no, s.date || today(), msg);
            window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? "auto" : "smooth" }); // see it land
          },
          onUntell: () => {
            const mj = savedHere(s);
            if (!mj) return;
            untellArrival(mj);
            s.data = withTravellerReports(s.data, s.no, s.date || today());
            paint();
            afterTold(s.no, s.date || today(), "Taken back. Waiting for the railway's report again.");
          },
          ticketStop: savedHere(s)?.to || null,
          onResetStop: () => {
            const mj = savedHere(s);
            if (mj) navigate({ m: "train", no: s.no, d: current().date, s: mj.to.code }, { replace: true });
          },
          onPickStop: (code) => {
            const r = current();
            // A run you've saved: the pick is kept on that journey too, so it's there next time.
            const mj = savedHere(s);
            if (mj) updateJourney(mj.id, { stopOverride: code === mj.to.code ? null : { code, name: s.data.stops.find((x) => x.code === code)?.name || code } });
            navigate({ m: r.mode, no: r.no, d: r.date, s: code }, { replace: true });
            const name = s.data.stops.find((x) => x.code === code)?.name;
            toast(name ? `${name} is now your stop` : "Your stop is updated");
            window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? "auto" : "smooth" });
          },
          onChangeStop: () => {
            if (!s.laterOpen) {
              s.laterOpen = true; // every station is a choice when changing your stop
              paint();
            }
            const card = $("#timeline-card");
            if (!card) return;
            card.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "start" });
            card.classList.add("picking");
            setTimeout(() => card.classList.remove("picking"), 2600);
          },
          onToggleFold: () => {
            s.foldOpen = true;
            paint();
          },
          laterOpen: s.laterOpen,
          onToggleLater: () => {
            s.laterOpen = !s.laterOpen;
            paint();
          },
        })
      : renderFlight(s.data, { journey: flightTrips(s.no, s.date || today())[0] || null });

  // Keep one live map across refreshes so it never flickers.
  if (view.map) {
    if (s.mapEl) {
      view.map.el.replaceWith(s.mapEl);
      s.mapCtl?.update(view.map.opts);
    } else {
      s.mapEl = view.map.el;
      mountWhenVisible(s, view.map);
    }
  }

  const footer = h(
    "footer",
    { class: "status-foot" },
    s.mode === "train"
      ? h("p", { class: "legend-note", text: "Small grey times are scheduled. Bold times are actual, or expected for stops ahead. Running data is crowd-sourced and can shift." })
      : null,
    h("button", { type: "button", class: "link-quiet", "data-open": "sources", text: "Sources and credits" }),
    credit()
  );
  // The rows draw themselves in on the first paint only: a refresh, a fold or a stop picked
  // updates in place, without replaying the entrance (30 stops at 45 ms each)
  statusRoot.classList.toggle("settled", s.paintedOnce === `${s.mode}|${s.no}|${s.date}`);
  s.paintedOnce = `${s.mode}|${s.no}|${s.date}`;
  statusRoot.replaceChildren(view.node, footer);
  // A day the live source doesn't cover yet: say this is the timetable, and when live starts
  if (s.data.status?.past) {
    const words = s.data.status.record
      ? "From the flight's record: when it really left and arrived, with whatever else was reported that day."
      : s.mode === "train"
        ? "Live records go back 3 days, so this is the timetable for that day, not how it ran."
        : "No record of how it went, so this is the schedule for that day.";
    view.node.prepend(h("div", { class: "banner info planned", role: "note" }, svg(icons.calendar), h("span", {}, h("strong", { text: `${longDate(s.date)}. ` }), words)));
  } else if (s.data.status?.planned) {
    const when = s.mode === "train" ? "when the run starts" : "two days before the flight";
    view.node.prepend(h("div", { class: "banner info planned", role: "note" }, svg(icons.calendar), h("span", {}, h("strong", { text: `Planned for ${longDate(s.date)}. ` }), `This is the current timetable; live status, delays and ${s.mode === "train" ? "platforms" : "gates"} start ${when}.`)));
  }
  // Opened from a shared link: offer to keep it in your trips
  if (current().shared && !s.reg) view.node.prepend(sharedCard(s));
  // A train looked up by number, not saved: one tap to save it, with where you board and get off
  else if (s.mode === "train" && !s.data.status?.past && !sharedSaved(s)) {
    const halts = (s.data.stops || []).filter((x) => x.halts);
    view.anchor?.after(
      h(
        "div",
        { class: "save-run" },
        h("span", { text: "Travelling on this train?" }),
        h(
          "button",
          { type: "button", class: "pill-btn", on: { click: () => journeySheets.openAdd(null, { kind: "train", pre: { from: s.board || halts[0]?.code, to: s.stop || halts.at(-1)?.code, date: s.date || today() } }) } },
          svg(icons.bookmark),
          "Save to My trips"
        )
      )
    );
  }
  statusRoot.setAttribute("aria-busy", "false");

  for (const el of statusRoot.querySelectorAll("[data-k]")) {
    const old = before.get(el.dataset.k);
    if (old != null && old !== el.textContent && !prefersReducedMotion()) el.classList.add("tick");
  }
  if (before.size) window.scrollTo({ top: scrollY, behavior: "instant" });

  $("#status-sub").textContent = s.mode === "train" ? s.data.name : `${s.data.departure.code} to ${s.data.arrival.code}`;
  document.title = `${(s.mode === "train" ? `${s.no} ${s.data.name || ""}` : `${s.data.number} ${s.data.departure?.code}-${s.data.arrival?.code}`).trim()} · Track`;

  for (const w of view.weather || []) weatherAt(w.lat, w.lon).then(w.apply).catch(() => {});
    for (const w of view.airwx || []) airportWeather(w.icao).then(w.apply).catch(() => {});
    if (view.plane) planeInfo(view.plane.reg).then(view.plane.apply).catch(() => {});

  // Draw the share card in the background so tapping Share is instant.
  s.share = view.share;
  s.shareImage = null;
  const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 300));
  idle(() => {
    if (session !== s || s.share !== view.share) return;
    s.shareImage = renderShareImage(withTrip(view.share, s)).catch(() => null);
  });

  s.island = view.island;
  s.anchor = view.anchor;
  if (s.mode === "train") recordRun(s.no, s.date || today(), s.data);
  else recordFlight(s.data);
  view.anchor?.after(freshNote(s));
  // A trip you saved on this run: its coach, berth and platform guide is one tap from here.
  const mineHere = s.mode === "train" ? journeysForRun(s.no, s.date || today()).find((x) => !isPast(x) && (x.coach || x.booking)) : null;
  if (mineHere) view.anchor?.after(tripGuideLink(mineHere));
  if (samePin(s)) savePin({ ...pinned, stop: s.stop || null, island: view.island });
  syncIsland();

  s.currentRow = view.currentRow;
  s.io?.disconnect();
  if (view.currentRow && "IntersectionObserver" in window) {
    s.io = new IntersectionObserver(([entry]) => jumpBtn.classList.toggle("show", !entry.isIntersecting && window.scrollY > 300), { threshold: 0 });
    s.io.observe(view.currentRow);
  } else jumpBtn.classList.remove("show");
}

/** "Your trip · B3 · 59 UB · from KSR Bengaluru": opens the trip's platform guide. */
function tripGuideLink(j) {
  const seat = [j.coach, j.seat].filter(Boolean).join(" · ");
  return h(
    "button",
    { type: "button", class: "trip-guide", on: { click: () => journeySheets.openDetail(j.id, { focus: "platform" }) } },
    svg(icons.seat),
    h("span", {}, h("b", { text: "Your coach, berth and platform" }), h("small", { text: [seat, `boarding at ${j.from.name}`].filter(Boolean).join(" · ") })),
    svg(icons.next)
  );
}

/**
 * A quiet line under the status card: how often this screen checks, and, behind "Why?",
 * a kind word on why it isn't every few seconds.
 */
function freshNote(s) {
  const d = s.data;
  let line = null;
  // A planned day doesn't refresh on its own; the banner above already says when live data starts.
  if (d.status?.planned || d.status?.past) return document.createDocumentFragment();
  if (s.mode === "train") {
    const c = trainCadence(d, s.stop);
    line = c.ms ? `Checking ${c.text}` : null;
  } else if (d.status.phase === "air") {
    // Overdue and nothing heard: say that, not that the plane is being followed
    const due = Date.parse(d.arrival?.liveEta || d.arrival?.revised || d.arrival?.sched || "");
    const fresh = d.position?.source === "live" && Date.now() - Date.parse(d.position.at || 0) < 15 * 60000;
    line = !fresh && Number.isFinite(due) && Date.now() > due + 30 * 60000 ? "Checking every 5 min for a landing report" : "Following the plane. Its position and times update every 5 minutes";
  }
  else if (d.status.phase === "pre") {
    // The same rule the screen refreshes by, so the words match what happens
    const c = flightCadence(d);
    if (c.ms) line = `Flight details checked ${d.status.checkedAt ? ago(d.status.checkedAt) : "recently"}, ${c.text}`;
  } else if (d.status.phase === "landed") line = flightArrival(d).due ? "Landed. Its gate time is still an estimate" : "Landed. These details are final";
  if (!line) return document.createDocumentFragment();

  const more = h("p", {
    class: "fresh-more",
    id: "fresh-more",
    hidden: !s.whyOpen,
    text:
      s.mode === "train"
        ? "Trains report in from stations every few minutes, so we check at a calm pace and more often as your stop gets close. Every check costs us a little, and keeping it gentle is how Track stays free, with no ads. Tap refresh at the top whenever you like."
        : "Each check of flight details costs us a little. So we look more often as departure nears, follow the plane for free while it flies, and check once more after landing for the belt. That's how Track stays free, with no ads, for everyone. Thank you for understanding.",
  });
  const why = h("button", {
    type: "button",
    class: "fresh-why",
    "aria-expanded": String(!!s.whyOpen),
    "aria-controls": "fresh-more",
    text: "Why?",
    on: {
      click: () => {
        s.whyOpen = !s.whyOpen;
        more.hidden = !s.whyOpen;
        why.setAttribute("aria-expanded", String(s.whyOpen));
      },
    },
  });
  return h("div", { class: "fresh" }, h("p", { class: "fresh-note" }, svg(icons.clock), h("span", {}, `${line}. `, why)), more);
}

/**
 * Live status inside a booking: the same tracker, drawn into `el` for this trip's run and stop,
 * refreshing at the same calm pace as its own screen, until stopped (the section is collapsed or
 * the sheet closes). Returns { stop, refresh }.
 */
function mountLive(el, j) {
  if (isFlight(j)) return mountFlightLive(el, j);
  const s = { mode: "train", no: j.no, date: j.startDate, stop: stopOf(j).code, inSheet: true, stopped: false, timer: null, data: null, foldOpen: false, mapEl: null, mapCtl: null, loadedAt: 0, nextAt: 0, busy: false };
  /** Your stop for this trip, kept on the journey: picked here, it stays until you pick again. */
  const pickStop = (code) => {
    const name = s.data?.stops.find((x) => x.code === code)?.name || code;
    const mine = journeyById(j.id) || j;
    const override = code === mine.to.code ? null : { code, name };
    updateJourney(j.id, { stopOverride: override });
    s.stop = code;
    if (pinned && pinned.mode === "train" && pinned.no === j.no && pinned.date === j.startDate) savePin({ ...pinned, stop: code });
    draw();
    syncIsland();
    toast(override ? `${name} is now your stop for this trip` : `Back to ${mine.to.name}, as on your ticket`);
  };
  const draw = () => {
    if (!s.data) return;
    if (s.drew) el.classList.add("settled"); // only the first draw plays the entrance
    s.drew = true;
    const mine = journeyById(j.id) || j;
    const view = renderTrain(s.data, {
      stop: s.stop,
      foldOpen: s.foldOpen,
      journey: mine,
      onboard: true,
      onTold: (msg) => {
        s.data = withTravellerReports(s.data, j.no, j.startDate);
        draw();
        afterTold(j.no, j.startDate, msg);
      },
      onUntell: () => {
        untellArrival(journeyById(j.id) || j);
        s.data = withTravellerReports(s.data, j.no, j.startDate);
        draw();
        afterTold(j.no, j.startDate, "Taken back. Waiting for the railway's report again.");
      },
      onPickStop: pickStop,
      onChangeStop: null, // tap a station in the list instead
      ticketStop: mine.to,
      onResetStop: () => pickStop(mine.to.code),
      onToggleFold: () => ((s.foldOpen = true), draw()),
      laterOpen: s.laterOpen,
      onToggleLater: () => ((s.laterOpen = !s.laterOpen), draw()),
    });
    if (view.map) {
      if (s.mapEl) {
        view.map.el.replaceWith(s.mapEl);
        s.mapCtl?.update(view.map.opts);
      } else {
        s.mapEl = view.map.el;
        mountWhenVisible(s, view.map);
      }
    }
    const full = h("a", { class: "jn-live-full", href: `?m=train&no=${j.no}&d=${j.startDate}&s=${s.stop}`, on: { click: (e) => (e.preventDefault(), navigate({ m: "train", no: j.no, d: j.startDate, s: s.stop })) } }, "Open full screen", svg(icons.next));
    el.replaceChildren(freshBar(), view.node, h("div", { class: "jn-live-foot" }, full));
    for (const w of view.weather || []) weatherAt(w.lat, w.lon).then(w.apply).catch(() => {});
    for (const w of view.airwx || []) airportWeather(w.icao).then(w.apply).catch(() => {});
    if (view.plane) planeInfo(view.plane.reg).then(view.plane.apply).catch(() => {});
  };
  /** When this was last checked, when it checks next, and a way to check now. */
  function freshBar() {
    const next = s.nextAt ? Math.max(1, Math.round((s.nextAt - Date.now()) / 60000)) : null;
    const btn = h("button", { type: "button", class: `jn-live-refresh${s.busy ? " spinning" : ""}`, "aria-label": "Check now", disabled: s.busy }, svg(icons.refresh), h("span", { text: s.busy ? "Checking…" : "Refresh" }));
    btn.addEventListener("click", () => {
      if (Date.now() - s.loadedAt < 60000) {
        btn.lastChild.textContent = "Just checked";
        setTimeout(() => btn.isConnected && (btn.lastChild.textContent = "Refresh"), 2000);
        return;
      }
      load(true);
    });
    return h(
      "div",
      { class: "jn-live-fresh" },
      h("p", {}, h("b", { text: `Checked ${clockLocal(s.loadedAt)}` }), h("span", { text: next ? ` · next check in ${next} min` : s.data?.status?.phase === "arrived" ? " · trip complete" : " · no more checks" })),
      btn
    );
  }
  async function load(force = false) {
    clearTimeout(s.timer);
    if (s.stopped) return;
    s.busy = true;
    if (s.data) draw();
    try {
      const data = await getLive("train", j.no, j.startDate, { fresh: force, maxAgeMs: 15000 });
      if (s.stopped) return;
      s.data = data;
      s.loadedAt = Date.now();
      recordRun(j.no, j.startDate, data);
      const every = trainCadence(data, s.stop).ms;
      s.nextAt = every ? Date.now() + every : 0;
      if (every) s.timer = setTimeout(load, every);
    } catch (e) {
      if (s.stopped) return;
      if (!s.data) el.replaceChildren(h("p", { class: "jn-fine", text: e instanceof ApiError && e.code === "not_found" ? "This run hasn't started reporting yet. It shows here once it does." : "Couldn't load live status just now. Trying again in a minute." }));
      else toast("Couldn't refresh just now. Showing the last check.");
      s.nextAt = Date.now() + 60000;
      s.timer = setTimeout(load, 60000);
    } finally {
      s.busy = false;
    }
    if (!s.stopped && s.data) draw();
  }
  el.replaceChildren(h("div", { class: "jn-live-skel", "aria-hidden": "true" }, h("span", { class: "skel", vars: { width: "55%", height: "26px" } }), h("span", { class: "skel", vars: { width: "100%", height: "90px" } }), h("span", { class: "skel", vars: { width: "80%", height: "18px" } })));
  load();
  // Another screen brought a newer copy of this run: show it here too
  const unwatch = watchLive("train", j.no, j.startDate, (d) => {
    if (s.stopped || s.busy || d === s.data) return;
    s.data = d;
    s.loadedAt = Date.now();
    draw();
  });
  return {
    stop() {
      s.stopped = true;
      clearTimeout(s.timer);
      s.mapCtl?.destroy?.();
      unwatch();
    },
    refresh: () => load(true),
  };
}

/** A saved flight's live status inside its trip: the same screen as the full one, checked as it goes. */
function mountFlightLive(el, j) {
  const s = { inSheet: true, stopped: false, timer: null, data: null, mapEl: null, mapCtl: null, loadedAt: 0, nextAt: 0, busy: false };
  const draw = () => {
    if (!s.data) return;
    if (s.drew) el.classList.add("settled"); // only the first draw plays the entrance
    s.drew = true;
    const view = renderFlight(s.data, { journey: j });
    if (view.map) {
      if (s.mapEl) {
        view.map.el.replaceWith(s.mapEl);
        s.mapCtl?.update(view.map.opts);
      } else {
        s.mapEl = view.map.el;
        mountWhenVisible(s, view.map);
      }
    }
    const full = h("a", { class: "jn-live-full", href: `?m=flight&no=${j.no}&d=${j.startDate}`, on: { click: (e) => (e.preventDefault(), navigate({ m: "flight", no: j.no, d: j.startDate })) } }, "Open full screen", svg(icons.next));
    el.replaceChildren(freshBar(), view.node, h("div", { class: "jn-live-foot" }, full));
    for (const w of view.weather || []) weatherAt(w.lat, w.lon).then(w.apply).catch(() => {});
    for (const w of view.airwx || []) airportWeather(w.icao).then(w.apply).catch(() => {});
    if (view.plane) planeInfo(view.plane.reg).then(view.plane.apply).catch(() => {});
  };
  function freshBar() {
    const next = s.nextAt ? Math.max(1, Math.round((s.nextAt - Date.now()) / 60000)) : null;
    const btn = h("button", { type: "button", class: `jn-live-refresh${s.busy ? " spinning" : ""}`, "aria-label": "Check now", disabled: s.busy }, svg(icons.refresh), h("span", { text: s.busy ? "Checking…" : "Refresh" }));
    btn.addEventListener("click", () => {
      if (Date.now() - s.loadedAt < 60000) {
        btn.lastChild.textContent = "Just checked";
        setTimeout(() => btn.isConnected && (btn.lastChild.textContent = "Refresh"), 2000);
        return;
      }
      load(true);
    });
    const phase = s.data?.status?.phase;
    return h(
      "div",
      { class: "jn-live-fresh" },
      h("p", {}, h("b", { text: `Checked ${clockLocal(s.loadedAt)}` }), h("span", { text: next ? ` · next check in ${next} min` : phase === "landed" ? " · landed" : " · no more checks" })),
      btn
    );
  }
  async function load(force = false) {
    clearTimeout(s.timer);
    if (s.stopped) return;
    s.busy = true;
    if (s.data) draw();
    try {
      const data = await getLive("flight", j.no, j.startDate, { fresh: force, maxAgeMs: 15000 });
      if (s.stopped) return;
      s.data = data;
      s.loadedAt = Date.now();
      recordFlight(data);
      // In the air the position moves every half minute; before, the details change slowly.
      // The same pace as the full screen: a minute in the last hour, 5 in the air, 5 for half an hour after landing
      const every = MODES.flight.refreshMs(data);
      s.nextAt = every ? Date.now() + every : 0;
      if (every) s.timer = setTimeout(load, every);
    } catch (e) {
      if (s.stopped) return;
      if (!s.data) el.replaceChildren(h("p", { class: "jn-fine", text: e instanceof ApiError && e.code === "not_found" ? "This flight isn't listed yet. It shows here once it is." : "Couldn't load live status just now. Trying again in a minute." }));
      else toast("Couldn't refresh just now. Showing the last check.");
      s.nextAt = Date.now() + 60000;
      s.timer = setTimeout(load, 60000);
    } finally {
      s.busy = false;
    }
    if (!s.stopped && s.data) draw();
  }
  el.replaceChildren(h("div", { class: "jn-live-skel", "aria-hidden": "true" }, h("span", { class: "skel", vars: { width: "55%", height: "26px" } }), h("span", { class: "skel", vars: { width: "100%", height: "90px" } }), h("span", { class: "skel", vars: { width: "80%", height: "18px" } })));
  load();
  const unwatch = watchLive("flight", j.no, j.startDate, (d) => {
    if (s.stopped || s.busy || d === s.data) return;
    s.data = d;
    s.loadedAt = Date.now();
    draw();
  });
  return {
    stop() {
      s.stopped = true;
      clearTimeout(s.timer);
      s.mapCtl?.destroy?.();
      unwatch();
    },
    refresh: () => load(true),
  };
}

/** The saved, not-yet-finished journey this run belongs to, if any. */
/**
 * After you told Track something about a run: the island, Today and the trip's record follow at
 * once (the next refresh merges it into fresh railway data too).
 */
function afterTold(no, date, msg) {
  if (pinned && pinned.mode === "train" && pinned.no === no && pinned.date === date && lastPinData) {
    const data = withTravellerReports(lastPinData, no, date);
    lastPinData = data;
    const view = pinView(pinned, data);
    savePin({ ...pinned, island: view.island });
  }
  if (session?.data && session.mode === "train" && session.no === no && (session.date || today()) === date) {
    session.data = withTravellerReports(session.data, no, date);
    session.island = renderTrain(session.data, { stop: session.stop, journey: savedHere(session), foldOpen: false, onPickStop() {}, onToggleFold() {}, onChangeStop() {} }).island;
  }
  recordRun(no, date, withTravellerReports(session?.data && session.no === no ? session.data : lastPinData || { stops: [] }, no, date));
  forgetLive();
  syncIsland();
  if (msg) toast(msg);
}

function savedHere(s) {
  if (s.mode !== "train") return null;
  // A trip that has just ended still counts: it may be waiting for you to say how it went
  const list = journeysForRun(s.no, s.date || today());
  return list.find((x) => !isPast(x)) || list[0] || null;
}

/** "5:49 AM" in the person's clock setting, from a timestamp. */
const clockLocal = (ms) => (ms ? clock(new Date(ms).toISOString()) : "just now");

function mountWhenVisible(s, spec) {
  const start = async () => {
    try {
      const { mountMap } = await import("./map.js");
      const gone = () => (s.inSheet ? s.stopped : session !== s);
      if (gone()) return;
      const ctl = await mountMap(s.mapEl, spec.opts);
      // Left while the map was loading: don't leave a live map behind
      if (gone()) return ctl?.destroy?.();
      s.mapCtl = ctl;
    } catch (e) {
      console.warn("map failed", e);
      s.mapEl.replaceChildren(h("p", { class: "map-note", text: "The map could not load. Everything else is up to date." }));
    }
  };
  if (!("IntersectionObserver" in window)) return start();
  const io = new IntersectionObserver(
    ([entry]) => {
      if (entry.isIntersecting) {
        io.disconnect();
        start();
      }
    },
    { rootMargin: "200px" }
  );
  io.observe(s.mapEl);
}

/* ------------------------------------------------------------------ */
/* Errors people can act on                                            */
/* ------------------------------------------------------------------ */

function describe(err, s) {
  const r = current();
  const [min, max] = MODES[s.mode].range();
  const date = r.date || today();
  const when = longDate(date);
  const short = (d) => dayLabel(`${d}T12:00:00+05:30`);
  const edit = { label: "Edit number or date", secondary: true, run: backToSearch };
  const tryNow = { label: "Try again now", run: retryNow };
  const goDate = (d) => ({ label: s.mode === "train" ? `Try the run that started ${short(d)}` : `Try ${short(d)}`, run: () => navigate({ m: r.mode, no: r.no, d }) });
  const isTrain = s.mode === "train";
  // With no live data, a trip you saved on this run still knows its timetable: say it
  const saved = (isTrain ? journeysForRun(s.no, date) : flightTrips(s.no, date))[0];
  const fromSaved = saved ? ` ${saved.for ? `${saved.for}'s` : "Your"} saved trip: ${saved.from.name} ${clock(saved.dep, (isFlight(saved) && saved.depTz) || IST)} to ${saved.to.name} ${clock(saved.arr, (isFlight(saved) && saved.arrTz) || IST)}, by the timetable.` : "";

  switch (err.code) {
    case "too_old":
      return {
        icon: icons.calendar,
        title: `${when}${date.slice(0, 4) !== today().slice(0, 4) ? ` ${date.slice(0, 4)}` : ""} is too old to fetch`,
        body: isTrain
          ? "Trains are kept for 3 days after they run, so how this one ran isn't available any more."
          : "Flights are kept for about a year, so how this one went isn't available any more.",
        actions: [{ label: isTrain ? "Show its usual timetable" : "Show its usual schedule", run: () => ((s.timetableOk = true), load()) }, edit],
      };
    case "offline":
      return {
        icon: icons.offline,
        title: "No connection on this phone",
        body: `This page loads by itself the moment you're back online.${fromSaved}`,
        actions: [tryNow],
      };
    case "not_found": {
      if (isTrain) {
        const prev = addDays(date, -1);
        return {
          art: art.empty,
          title: `No run of train ${s.no} on ${when}`,
          body: "It may not run that day, or the number has a typo. Long-distance trains often start the day before you board.",
          actions: [prev >= min ? goDate(prev) : null, edit],
        };
      }
      const prev = addDays(date, -1);
      const next = addDays(date, 1);
      return {
        icon: icons.plane2,
        title: `No ${fmtFlight(s.no)} on ${when}`,
        body: "Check the date. It's the departure date, in local time at the airport the flight leaves from.",
        actions: [prev >= min ? goDate(prev) : null, next <= max ? { ...goDate(next), secondary: true } : null, edit],
      };
    }
    case "invalid_train":
    case "invalid_flight":
    case "invalid_date":
    case "date_out_of_range":
      return { icon: icons.info, title: "That doesn't look quite right", body: err.message, actions: [edit] };
    case "rate_limited":
      return {
        icon: icons.timer,
        title: "That's a lot of checking",
        body: "You've refreshed quite a bit in the last minute. Take a breath, we'll try again by ourselves.",
        retryIn: 60,
        actions: [edit],
      };
    case "quota_exhausted":
      return {
        icon: icons.plane2,
        title: "Flight lookups are out for this month",
        body: "Flights run on a free data plan with a monthly limit, and it's used up. It resets at the start of next month. Trains aren't affected.",
        actions: [{ label: "Track a train instead", run: () => navigate({ m: "train" }) }],
      };
    case "flights_resting":
      return {
        icon: icons.timer,
        title: "Flight lookups are resting for today",
        body: "Flights run on a small free data plan, shared out day by day. Flights someone already checked still show, and new ones are back tomorrow. Trains aren't affected.",
        actions: [{ label: "Track a train instead", run: () => navigate({ m: "train" }) }, edit],
      };
    case "visitor_limit":
      return {
        icon: icons.timer,
        title: "That's plenty of new flights for today",
        body: err.message,
        actions: [edit],
      };
    case "flights_not_configured":
      return {
        icon: icons.plane2,
        title: "Flights are almost ready",
        body: "Flight tracking isn't switched on for this site yet. Train tracking works right now.",
        actions: [{ label: "Track a train instead", run: () => navigate({ m: "train" }) }],
      };
    case "forbidden":
    case "not_configured":
      return {
        icon: icons.info,
        title: "This page can't reach live data",
        body: "The site isn't connected to its data service yet. If this is your site, check ALLOWED_ORIGINS in the Worker settings.",
        actions: [],
      };
    // The phone couldn't reach Track at all: not the railway's fault, so don't say it is
    case "network":
      return {
        icon: icons.offline,
        title: navigator.onLine === false ? "No connection on this phone" : "Couldn't reach live data",
        body: `Track's live data couldn't be reached from this phone. Trying again by itself.${fromSaved}`,
        retryIn: 60,
        actions: [tryNow, edit],
      };
    case "timeout":
      return {
        icon: icons.signal,
        title: "The connection is too slow right now",
        body: `Live status didn't arrive in time on this connection. Trying again by itself.${fromSaved}`,
        retryIn: 60,
        actions: [tryNow, edit],
      };
    case "bad_reply":
      return {
        icon: icons.signal,
        title: "Live data came back incomplete",
        body: `The reply was cut short or missing parts, so there's nothing reliable to show yet. Trying again by itself.${fromSaved}`,
        retryIn: 60,
        actions: [tryNow, edit],
      };
    case "upstream_unavailable":
      return {
        icon: icons.signal,
        title: "Live data is taking a moment",
        body: isTrain
          ? "The railway feeds didn't answer in time. It happens at busy hours and usually clears within a minute."
          : "The flight data service didn't answer in time. It usually clears within a minute.",
        retryIn: 60,
        actions: [tryNow, edit],
      };
    default:
      return {
        icon: icons.info,
        title: "Something went sideways",
        body: "We hit an unexpected snag on our side. Trying again usually fixes it.",
        retryIn: 60,
        actions: [tryNow, edit],
      };
  }
}

function paintError(err) {
  const s = session;
  const d = describe(err, s);
  const visual = d.art ? svg(d.art) : h("span", { class: "err-icon" }, svg(d.icon));
  const empty = h("div", { class: "empty", role: "alert" }, visual, h("h2", { class: "display", text: d.title }), h("p", { text: d.body }));

  if (d.retryIn) {
    const ring = h("span", { class: "retry-ring", "aria-hidden": "true" });
    const label = h("span", { text: `Trying again in ${d.retryIn}s` });
    empty.append(h("p", { class: "retry-note" }, ring, label));
    let left = d.retryIn;
    s.retryTick = setInterval(() => {
      left -= 1;
      ring.style.setProperty("--k", String(left / d.retryIn));
      label.textContent = left > 0 ? `Trying again in ${left}s` : "Trying again now";
      if (left <= 0) retryNow();
    }, 1000);
  }

  const actions = d.actions
    .filter(Boolean)
    .map((a) => h("button", { type: "button", class: `cta${a.secondary ? " secondary" : ""}`, on: { click: a.run } }, actionIcon(a.label) ? svg(actionIcon(a.label)) : null, a.label));
  statusRoot.setAttribute("aria-busy", "false");
  statusRoot.replaceChildren(empty, h("div", { class: "actions" }, actions));
}

function showRefreshProblem(err, loud) {
  statusRoot.querySelector(".refresh-banner")?.remove();
  const when = ago(new Date(session.loadedAt).toISOString());
  const text =
    err.code === "offline" || err.code === "network"
      ? `No connection on this phone. Showing the update from ${when}. It refreshes when you're back online.`
      : `Couldn't refresh just now. Showing the update from ${when}. Trying again shortly.`;
  statusRoot.prepend(h("div", { class: "banner refresh-banner", role: "status" }, svg(icons.info), h("span", { text })));
  if (loud) toast("Couldn't refresh. Showing the last update.");
  clearTimeout(session.timer);
  session.timer = setTimeout(() => load({ silent: true }), err.code === "rate_limited" ? 60000 : 30000);
}

/* ------------------------------------------------------------------ */
/* Small things                                                        */
/* ------------------------------------------------------------------ */

/**
 * A round button that opens a small panel (chai, add to home screen).
 * kind: "float" (desktop corner) or "inline" (above the signature on phones).
 * fill() builds the panel's content each time it opens.
 */
function bubble(name, kind, { label, region, icon, fill, note }) {
  const btn = h("button", { type: "button", class: "bubble-btn", "aria-expanded": "false", "aria-controls": `${name}-${kind}`, "aria-label": label }, svg(icon));
  const close = h("button", { type: "button", class: "bubble-close", "aria-label": "Close" }, svg(icons.close));
  const panel = h("div", { class: "bubble-panel", id: `${name}-${kind}`, role: "region", "aria-label": region }, close);
  // A pencil note pointing at the button. Decorative: the button has its own label.
  const scribble = h("span", { class: "bubble-note", "aria-hidden": "true" }, svg(icons.scribbleArrow), svg(icons.scribbleDown), h("span", { text: note }));
  const root = h("div", { class: `bubble bubble-${kind} ${name}` }, panel, btn, scribble);
  root.refill = () => panel.replaceChildren(close, ...fill(root));
  root.set = (open, { slow = false } = {}) => {
    if (open) {
      root.refill();
      // inline bubbles share one row, so only one panel is open at a time
      for (const other of root.parentElement?.querySelectorAll(":scope > .bubble.open") || []) if (other !== root) other.set(false);
    }
    root.classList.toggle("fading", slow && !open);
    root.classList.toggle("open", open);
    btn.setAttribute("aria-expanded", String(open));
  };
  const touch = () => (root.dataset.touched = "1");
  btn.addEventListener("click", () => (touch(), root.set(!root.classList.contains("open"))));
  close.addEventListener("click", () => (touch(), root.set(false), btn.focus()));
  root.addEventListener("pointerenter", touch);
  root.addEventListener("keydown", (e) => e.key === "Escape" && root.set(false));
  return root;
}

function chai(kind) {
  return bubble("chai", kind, {
    label: "Support Track: chip in for a chai",
    region: "Support Track",
    icon: icons.cup,
    note: "chip in?",
    fill: () => [
      h("strong", { text: "Like it this way?" }),
      h(
        "p",
        {},
        "Track is free, has no ads, and stays that way. If it saved you a call to the enquiry counter, you can chip in for a chai.",
        h("br"),
        h("em", { text: "(min $1 equivalent in your local supported currency)" })
      ),
      h("a", { class: "support-btn", href: CHAI_URL, target: "_blank", rel: "noopener noreferrer" }, svg(icons.cup), "Chip in for a chai"),
    ],
  });
}

function install(kind) {
  const onHome = installPlace === "home";
  return bubble("install", kind, {
    label: onHome ? "Add Track to your home screen" : "Install Track as an app",
    region: onHome ? "Add Track to your home screen" : "Install Track",
    icon: icons.addHome,
    note: INSTALL_NOTE[installPlace],
    fill: installSteps,
  });
}

function installSteps(root) {
  const way = installWay();
  const onHome = installPlace === "home";
  const b = (text) => h("b", { text });
  const steps = (...items) => h("ol", { class: "install-steps" }, items.map((parts) => h("li", {}, h("span", {}, parts))));
  let how = null;
  if (way === "prompt")
    how = h(
      "button",
      {
        type: "button",
        class: "support-btn",
        on: {
          click: async () => {
            root.set(false);
            if (await promptInstall()) toast(onHome ? "Track is on your home screen" : "Track is installed");
          },
        },
      },
      svg(icons.addHome),
      onHome ? "Add to home screen" : "Install Track"
    );
  else if ((way === "ios" || way === "mac") && appleGuide) how = appleSteps(appleGuide);
  else if (way === "ios") how = steps(["Open your browser's ", b("Share"), " menu ", svg(icons.share), "."], ["Choose ", b("Add to Home Screen"), "."]);
  else if (way === "android") how = steps(["Open your browser's menu ", b("⋮"), "."], ["Choose ", b("Add to Home screen"), " or ", b("Install app"), "."]);
  else if (way === "chrome") how = steps(["Open Chrome's menu ", b("⋮"), " and choose ", b("Cast, save, and share"), "."], ["Choose ", b("Install page as app"), "."]);
  else if (way === "edge") how = steps(["Open Edge's menu ", b("…"), " and choose ", b("Apps"), "."], ["Choose ", b("Install this site as an app"), "."]);
  return [
    h("strong", { text: onHome ? "Keep Track one tap away" : "Keep Track one click away" }),
    h("p", {
      text: onHome
        ? "It opens full-screen from your home screen, just like an app. No app store, it updates itself, and still no ads."
        : "It opens in its own window, just like an app. No app store, it updates itself, and still no ads.",
    }),
    how,
    // An iPhone keeps the home-screen app's storage apart from Safari's: say so before it surprises anyone
    way === "ios" && sortedJourneys("all").length
      ? h("p", { class: "install-note", text: "On iPhone the home-screen Track keeps its own storage: trips saved here stay here. To bring them, use Export your data in You, then Import from a file in the new app." })
      : null,
  ].filter(Boolean);
}

/** Two pictures with numbered captions for Apple devices; the captions carry the meaning. */
function appleSteps(kind) {
  const b = (text) => h("b", { text });
  const addHome = ["Scroll down and choose ", b("Add to Home Screen"), "."];
  const here = location.origin + location.pathname;
  // From iOS 17, a link can open this very page in Safari, where Add to Home Screen lives.
  const openSafari = (primary) =>
    canOpenSafari
      ? h("a", { class: `support-btn${primary ? "" : " quiet"}`, href: `x-safari-${here}`, rel: "noopener" }, svg(icons.globe), "Open in Safari")
      : null;
  const copyLink = () =>
    h(
      "button",
      {
        type: "button",
        class: "support-btn quiet",
        on: {
          click: async () => {
            try {
              await navigator.clipboard.writeText(here);
              toast("Link copied. Now open Safari and paste it in.");
            } catch {
              toast("Couldn't copy. Long-press the address bar instead.");
            }
          },
        },
      },
      svg(icons.share),
      "Copy link"
    );
  if (kind === "open-safari") {
    return h(
      "div",
      { class: "install-safari" },
      h("p", {
        text: canOpenSafari
          ? "Apps' built-in browsers can't add to the home screen. Open Track in Safari, then add it from there in two taps."
          : "Only Safari can add Track to your home screen from here. Copy the link, open Safari, and paste it in.",
      }),
      h("div", { class: "install-actions" }, openSafari(true), copyLink())
    );
  }
  // Other iPhone browsers can add from their own Share menu (iOS 16.4 and later).
  const textSteps = {
    firefox: [["Tap the menu ", b("☰"), " at the bottom right."], ["Tap ", b("Share"), ", then ", b("Add to Home Screen"), "."]],
    edge: [["Tap ", b("•••"), " at the bottom of the screen."], ["Tap ", b("Share"), ", then ", b("Add to Home Screen"), "."]],
    other: [["Open your browser's ", b("Share"), " menu."], ["Choose ", b("Add to Home Screen"), "."]],
  }[kind];
  if (textSteps) {
    return h(
      "div",
      { class: "install-safari" },
      h("ol", { class: "install-steps" }, textSteps.map((t) => h("li", {}, h("span", {}, t)))),
      canOpenSafari ? h("p", { class: "install-alt", text: "Don't see it? Safari always can:" }) : null,
      canOpenSafari ? h("div", { class: "install-actions" }, openSafari(false)) : null
    );
  }
  const captions = {
    safari: [["Tap ", b("Share"), " in the toolbar."], addHome],
    safari26: [["Tap ", b("•••"), ", then ", b("Share"), "."], addHome],
    ipad: [["Tap ", b("Share"), " at the top right."], addHome],
    chrome: [["Tap ", b("Share"), " in the address bar."], addHome],
    mac: [["In the menu bar, open ", b("File"), "."], ["Choose ", b("Add to Dock"), "."]],
  }[kind];
  return h(
    "ol",
    { class: "guide" },
    guideArt[kind].map((art, i) => h("li", {}, h("span", { class: "guide-art" }, svg(art)), h("span", { class: "guide-cap" }, captions[i])))
  );
}

function credit() {
  const a = (href, text) => h("a", { href, target: "_blank", rel: "noopener noreferrer", text });
  return h(
    "div",
    { class: "credit" },
    h("div", { class: "bubbles" }, chai("inline"), install("inline")),
    h("p", { class: "credit-meta", text: "No ads · No tracking · No sign-ups" }),
    h(
      "p",
      { class: "credit-by" },
      "Built with ",
      svg(icons.heart),
      " (and coffee and Claude) by ",
      a("https://parth8.github.io/portfolio/", "Parth"),
      ", because life's too short for websites that fire 269 requests to show you one output."
    ),
    h("p", { class: "credit-links" }, a("https://linkedin.com/in/aggarwalparth", "LinkedIn ↗"), a("https://parth8.github.io/portfolio/", "Portfolio ↗"))
  );
}

/**
 * The share picture, with what your saved trip knows: whose trip it is and their photo, your
 * coach and seat, where you board. Nothing leaves the phone that isn't already on the picture.
 */
function withTrip(sh, s) {
  if (!sh) return sh;
  const no = String(s.no || "").replace(/\s+/g, "");
  const j = sortedJourneys("all").find((x) => x.no === no && x.startDate === (s.date || today()) && isFlight(x) === (s.mode === "flight"));
  if (!j) return sh;
  const extra = { who: j.for || null, mine: !j.for, photo: j.for ? personPhoto(j.for) : myPhoto() };
  if (s.mode === "train") {
    // Someone else's coach and seat stay off the picture, as they stay out of the message
    const fields = [j.coach && !j.for ? { label: "Coach", value: j.coach } : null, j.seat && !j.for ? { label: j.cls === "CC" || j.cls === "2S" || j.cls === "EC" ? "Seat" : "Berth", value: j.seat } : null, ...(sh.fields || [])].filter((x) => x?.value);
    const board = j.from?.code && j.from.code !== sh.fromCode ? { fromCode: j.from.code, fromName: j.from.name.replace(/\s*\(.*\)$/, ""), fromTime: clock(j.dep) } : {};
    return { ...sh, ...extra, ...board, fields };
  }
  const fields = [...(sh.fields || []).filter((x) => x?.value), j.seat && !j.for ? { label: "Seat", value: j.seat } : null].filter(Boolean);
  return { ...sh, ...extra, fields };
}

let sharing = false;
/** One share at a time: a second tap while the picture is being made does nothing. */
async function share() {
  if (sharing) return;
  sharing = true;
  try {
    await shareNow();
  } finally {
    sharing = false;
  }
}

async function shareNow() {
  const s = session;
  const r = current();
  const urlP = Promise.resolve(r.no && !r.reg ? tripLink({ mode: r.mode, no: r.no, date: r.date || today(), stop: r.mode === "train" ? r.stop || null : null, board: r.mode === "train" ? r.board || sharedSaved(r)?.from?.code || null : null }) : location.href);
  // The words go on the clipboard as well, started while the tap still counts: some apps keep
  // only the picture when a share has one.
  const copied = s?.share?.text ? copyLater(urlP.then((u) => `${s.share.text} ${u}`)) : Promise.resolve(false);
  const url = await urlP;
  const title = document.title;
  const text = s?.share?.text ? `${s.share.text} ${url}` : url;
  const blob = s?.share ? await (s.shareImage || (s.shareImage = renderShareImage(withTrip(s.share, s)).catch(() => null))) : null;
  const file = blob ? new File([blob], `${s.mode}-${s.no}.png`, { type: "image/png" }) : null;

  // Phones: native share sheet with the picture and the link together.
  if (file && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title, text });
      if (await copied) toast("Sent. The message is on your clipboard too, if the app only took the picture.");
      return;
    } catch (e) {
      if (e.name === "AbortError") return;
    }
  }
  // Desktop and older phones: preview the picture with copy and save buttons.
  if (blob) return openSharePreview(blob, file.name, url, text);
  try {
    if (navigator.share) await navigator.share({ title, text: s?.share?.text || title, url });
    else {
      await navigator.clipboard.writeText(url);
      toast("Link copied");
    }
  } catch {
    /* share sheet closed */
  }
}

const shareSheet = $("#share-sheet");
let previewUrl = null;
function openSharePreview(blob, name, url, text) {
  if (previewUrl) URL.revokeObjectURL(previewUrl);
  previewUrl = URL.createObjectURL(blob);
  $("#share-img").src = previewUrl;
  $("#share-img").alt = s_alt(text);
  const copyImg = $("#share-copy-img");
  copyImg.hidden = !(window.ClipboardItem && navigator.clipboard?.write);
  copyImg.onclick = async () => {
    try {
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      toast("Picture copied");
    } catch {
      toast("Couldn't copy the picture here. Try Save instead.");
    }
  };
  $("#share-download").onclick = () => {
    const a = h("a", { href: previewUrl, download: name });
    document.body.append(a);
    a.click();
    a.remove();
  };
  $("#share-copy-link").onclick = async () => {
    try {
      await navigator.clipboard.writeText(url);
      toast("Link copied");
    } catch {
      toast("Couldn't copy. Long-press the address bar instead.");
    }
  };
  shareSheet.showModal();
}
const s_alt = (text) => `Share card: ${text.replace(/ Live:.*$/, "")}`;
$("#share-close").addEventListener("click", () => shareSheet.close());
closeOnBackdrop(shareSheet);

let toastTimer;
/** A short message at the top. With an action (like Undo), it stays a little longer and can be tapped. */
let toastAt = 0;
function toast(message, action = null, { later = false } = {}) {
  // An answer to what you just did shows at once. A message of Track's own (pinned for today, a
  // newer version) waits until the one on screen has been up long enough to read
  const wait = later && toastEl.classList.contains("show") ? toastAt + 2600 - Date.now() : 0;
  if (wait > 0) return void setTimeout(() => toast(message, action, { later }), wait);
  toastAt = Date.now();
  // An open sheet sits in the browser's top layer, above the page: show the toast inside it,
  // or it would be hidden behind the sheet.
  const host = [...document.querySelectorAll("dialog[open]")].at(-1) || document.body;
  if (toastEl.parentElement !== host) host.append(toastEl);
  toastEl.replaceChildren(
    h("span", { text: message }),
    ...(action
      ? [
          h("button", {
            type: "button",
            class: "toast-act",
            text: action.label,
            on: {
              click: () => {
                action.run();
                toastEl.classList.remove("show");
              },
            },
          }),
        ]
      : [])
  );
  toastEl.classList.toggle("has-act", !!action);
  toastEl.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove("show"), action ? 5500 : 2400);
}
