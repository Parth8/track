// Route finder: pick From and To stations, a day and a time, and see every train between them.
// Tapping a train opens its live status for the right run, with your stop already set.

import { dtf, h, svg, clock, hm, timeNode, dayLabel, duration, addDays, todayIn, IST, longDate, ago } from "./util.js";
import { icons, art, actionIcon } from "./icons.js";
import { api, ApiError } from "./api.js";
import { loadStations, stationName, stationSource } from "./stations.js";
import { airportSource } from "./airports.js";
import { journeysForRun } from "./journeys.js";

const today = () => todayIn(IST);
const noonOf = (d) => `${d}T12:00:00+05:30`;
export const shortDay = (d) => dayLabel(noonOf(d)); // "Fri 2 Oct"
export const weekday = (d) => dtf("en-GB", { weekday: "short", timeZone: "UTC" }).format(new Date(`${d}T00:00:00Z`));
const minutesOf = (hhmm) => (/^\d{2}:\d{2}$/.test(hhmm || "") ? +hhmm.slice(0, 2) * 60 + +hhmm.slice(3) : null);
// Internal comparisons always use 24-hour "HH:MM"; only what's shown follows the clock choice.
const hhmm24 = (iso) => clock(iso, IST, false);
const nowHHMM = () => hhmm24(new Date().toISOString());
/** The chosen time in words: "now" when the Now chip was picked, else the clock time. */
export const atText = (t) => (t === "now" ? "now" : hm(t));
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const CLASS_NAMES = {
  "1A": "AC First Class",
  "2A": "AC 2 Tier",
  "3A": "AC 3 Tier",
  "3E": "AC 3 Economy",
  EA: "AC Executive Anubhuti",
  EC: "Executive Chair Car",
  EV: "Vistadome AC",
  CC: "AC Chair Car",
  FC: "First Class",
  SL: "Sleeper",
  "2S": "Second Sitting",
};
const rupees = (n) => `₹${Number(n).toLocaleString("en-IN")}`;
// Seat states in a few characters, for the strip of next runs.
const seatShort = (d) =>
  d.kind === "available" ? (d.count ? `Avl ${d.count}` : "Avl") : d.kind === "rac" ? d.label : d.kind === "waitlist" ? (d.count ? `WL ${d.count}` : "WL") : d.kind === "regret" ? "Regret" : d.kind === "closed" ? "Closed" : "–";
// Long names (or one long word) step both ends down a size together, so they wrap between
// words rather than inside one, and the two ends still match.
export const nameSize = (...names) => {
  const longest = Math.max(...names.map((n) => n.length));
  const word = Math.max(...names.flatMap((n) => n.split(/\s+/).map((w) => w.length)));
  if (longest > 22 || word > 11) return " xlong";
  if (longest > 15 || word > 9) return " long";
  return "";
};

/** An error picture that fits the problem: offline, not switched on yet, or a slow source. */
export function errIcon(code) {
  if (code === "offline") return icons.offline;
  if (["not_found", "search_not_configured", "flights_not_configured", "not_configured", "forbidden", "search_paused", "quota_exhausted"].includes(code)) return icons.timer;
  if (["upstream_unavailable", "timeout", "network", "http_error", "internal_error"].includes(code)) return icons.signal;
  return icons.info;
}

/** How far ahead (and back) a route search can go. */
export const routeRange = () => [addDays(today(), -3), addDays(today(), 120)];

/* ================================================================== */
/* Station field: an accessible combobox                               */
/* ================================================================== */

let uid = 0;

export function stationField({ input, list, codeEl, status, onPick, source }) {
  const src = () => source(); // stations or airports, whichever the form is searching
  const field = input.closest(".jf");
  let picked = null; // { code, name }
  let items = [];
  let active = -1;
  let query = "";

  const isOpen = () => !list.hidden;
  function open() {
    if (isOpen()) return;
    list.hidden = false;
    input.setAttribute("aria-expanded", "true");
    field.classList.add("open");
  }
  function close() {
    list.hidden = true;
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
    field.classList.remove("open");
    active = -1;
  }

  function setActive(i) {
    const opts = [...list.querySelectorAll('[role="option"]')];
    opts.forEach((o) => o.setAttribute("aria-selected", "false"));
    active = opts.length ? (i + opts.length) % opts.length : -1;
    if (active < 0) return input.removeAttribute("aria-activedescendant");
    const el = opts[active];
    el.setAttribute("aria-selected", "true");
    input.setAttribute("aria-activedescendant", el.id);
    el.scrollIntoView({ block: "nearest" });
  }

  function highlight(name, q) {
    const words = q.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
    const lower = name.toLowerCase();
    for (const w of words) {
      const re = new RegExp(`(^|[^a-z0-9])${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`);
      const m = re.exec(lower);
      if (m) {
        const at = m.index + m[1].length;
        return [name.slice(0, at), h("mark", { text: name.slice(at, at + w.length) }), name.slice(at + w.length)];
      }
    }
    return [name];
  }

  function render(rows, { heading, empty } = {}) {
    items = rows;
    list.replaceChildren();
    if (heading) list.append(h("li", { class: "st-head", role: "presentation", text: heading }));
    rows.forEach(({ station, via }, i) => {
      const opt = h(
        "li",
        {
          class: "st-opt",
          role: "option",
          id: `${input.id}-opt-${++uid}`,
          "aria-selected": "false",
          vars: { "--i": String(i) },
          on: {
            // Keep focus in the field so the list stays open until the tap lands. mousedown (not
            // pointerdown) doesn't fire when a finger drags to scroll, so scrolling never picks.
            mousedown: (e) => e.preventDefault(),
            click: () => choose(station),
          },
        },
        h(
          "span",
          { class: "st-main" },
          h("span", { class: "st-name" }, via === "popular" ? station.name : highlight(station.name, query)),
          src().sub(station, via) ? h("span", { class: "st-sub", text: src().sub(station, via) }) : null
        ),
        h("span", { class: "st-code", text: station.code })
      );
      list.append(opt);
    });
    if (!rows.length && empty) list.append(h("li", { class: "st-empty", role: "presentation", text: empty }));
    open();
    if (rows.length && query) setActive(0);
    status.textContent = rows.length ? `${rows.length} ${src().noun}${rows.length > 1 ? "s" : ""} found. Use the arrow keys to choose.` : empty || "";
  }

  function refresh() {
    query = input.value.trim();
    const S = src();
    if (!S.ready()) {
      list.replaceChildren(h("li", { class: "st-empty", role: "presentation" }, h("span", { class: "st-spin", "aria-hidden": "true" }), S.loadingText));
      open();
      S.load()
        .then(() => document.activeElement === input && src() === S && refresh())
        .catch(() => {
          list.replaceChildren(h("li", { class: "st-empty", role: "presentation", text: S.loadFail }));
        });
      return;
    }
    if (!query) return render(S.popular().map((station) => ({ station, via: "popular" })), { heading: S.popularHeading });
    render(S.search(query), { empty: S.empty(query) });
  }

  function choose(station, { silent = false } = {}) {
    picked = { code: station.code, name: station.name };
    input.value = station.name;
    codeEl.textContent = station.code;
    codeEl.hidden = false;
    codeEl.classList.remove("pop");
    void codeEl.offsetWidth;
    codeEl.classList.add("pop");
    input.removeAttribute("aria-invalid");
    field.classList.add("picked");
    close();
    if (!silent) onPick?.(picked);
  }

  function unpick() {
    picked = null;
    codeEl.hidden = true;
    field.classList.remove("picked");
  }

  input.addEventListener("input", () => {
    unpick();
    input.removeAttribute("aria-invalid");
    onPick?.(null);
    refresh();
  });
  input.addEventListener("focus", () => {
    // Selecting the text makes retyping a picked station one gesture.
    if (picked) input.select();
    refresh();
    // On a phone the keyboard takes half the screen: lift the field so its suggestions stay in view.
    if (window.matchMedia("(pointer: coarse) and (max-height: 900px)").matches)
      setTimeout(() => field.scrollIntoView({ block: "start", behavior: "smooth" }), 250);
  });
  input.addEventListener("blur", () => {
    close();
    if (!picked && input.value.trim()) {
      const exact = src().resolve(input.value);
      if (exact) choose(exact, { silent: true });
    }
  });
  input.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!isOpen()) refresh();
      setActive(active + (e.key === "ArrowDown" ? 1 : -1));
    } else if (e.key === "Enter" && isOpen() && active >= 0 && items[active]) {
      e.preventDefault();
      choose(items[active].station);
    } else if (e.key === "Escape" && isOpen()) {
      e.preventDefault();
      close();
    } else if (e.key === "Tab" && isOpen() && active >= 0 && items[active] && query) {
      choose(items[active].station);
    }
  });

  return {
    get value() {
      return picked;
    },
    get text() {
      return input.value.trim();
    },
    input,
    /** Set from a code, e.g. from the address bar. Works before the list has loaded. */
    setCode(code) {
      if (!code) {
        input.value = "";
        return unpick();
      }
      const S = src();
      const st = S.byCode(code);
      if (st) return choose(st, { silent: true });
      picked = { code, name: code };
      input.value = code;
      codeEl.textContent = code;
      codeEl.hidden = false;
      field.classList.add("picked");
      S.load()
        .then(() => {
          const s = S.byCode(code);
          if (s && picked?.code === code && src() === S) choose(s, { silent: true });
        })
        .catch(() => {});
    },
    set(p) {
      if (p) {
        picked = { ...p };
        input.value = p.name;
        codeEl.textContent = p.code;
        codeEl.hidden = false;
        field.classList.add("picked");
      } else {
        input.value = "";
        unpick();
      }
    },
    /** For the swap animation: what's shown, picked or not. */
    snapshot: () => ({ picked: picked && { ...picked }, text: input.value }),
    restore(snap) {
      if (snap.picked) this.set(snap.picked);
      else {
        unpick();
        input.value = snap.text;
      }
    },
    resolve() {
      if (picked) return picked;
      const exact = input.value.trim() && src().resolve(input.value);
      if (exact) choose(exact, { silent: true });
      return picked;
    },
    invalid(on) {
      if (on) input.setAttribute("aria-invalid", "true");
      else input.removeAttribute("aria-invalid");
    },
    close,
  };
}

/* ================================================================== */
/* The route panel on the search screen                                */
/* ================================================================== */

const QUICK_TIMES = [
  { key: "", label: "Any time" },
  { key: "now", label: "Now" },
  { key: "05:00", label: "Morning" },
  { key: "12:00", label: "Afternoon" },
  { key: "17:00", label: "Evening" },
  { key: "21:00", label: "Night" },
  { key: "custom", label: "Pick a time" },
];

export function createRoutePanel() {
  const $ = (id) => document.getElementById(id);
  let source = stationSource;
  const errorEl = $("route-error");
  const status = $("st-status");
  const timeInput = $("t-after");
  const chipsEl = $("time-chips");
  const swapBtn = $("jf-swap");
  let date = today();
  let chipKey = "";
  let spins = 0;

  const showError = (msg, field) => {
    errorEl.textContent = msg;
    errorEl.hidden = !msg;
    from.invalid(field === from);
    to.invalid(field === to);
    if (field) field.input.focus();
  };

  const from = stationField({
    input: $("st-from"),
    list: $("st-from-list"),
    codeEl: $("st-from-code"),
    status,
    source: () => source,
    onPick: (p) => {
      errorEl.hidden = true;
      // From picked: carry on to To, unless it's already filled in.
      if (p && !to.value) requestAnimationFrame(() => to.input.focus());
    },
  });
  const to = stationField({
    input: $("st-to"),
    list: $("st-to-list"),
    codeEl: $("st-to-code"),
    status,
    source: () => source,
    onPick: (p) => {
      errorEl.hidden = true;
      if (p) {
        // Both ends known: put the keyboard away so the date and button are in view.
        to.input.blur();
        requestAnimationFrame(() => $("search-form").querySelector(".cta")?.scrollIntoView({ block: "nearest", behavior: "smooth" }));
      }
    },
  });

  swapBtn.addEventListener("click", () => {
    const a = from.snapshot();
    const b = to.snapshot();
    from.restore(b);
    to.restore(a);
    spins += 1;
    swapBtn.style.setProperty("--spin", `${spins * 180}deg`);
    const journey = swapBtn.closest(".journey");
    journey.classList.remove("swapping");
    void journey.offsetWidth;
    journey.classList.add("swapping");
    errorEl.hidden = true;
    status.textContent = `Swapped. From ${from.text || "empty"}, to ${to.text || "empty"}.`;
  });

  /* ---------- leaving after ---------- */
  function paintChips() {
    chipsEl.replaceChildren(
      ...QUICK_TIMES.filter((c) => c.key !== "now" || date === today()).map((c) =>
        h("button", {
          type: "button",
          class: "time-chip",
          "aria-pressed": String(chipKey === c.key),
          on: { click: () => setTime(c.key) },
        }, h("span", { class: "pill-label", text: c.label }))
      )
    );
    timeInput.hidden = chipKey !== "custom";
  }
  function setTime(key) {
    chipKey = key;
    if (key !== "custom") timeInput.value = key === "now" ? nowHHMM() : key;
    paintChips();
    if (key === "custom") timeInput.focus();
  }
  timeInput.addEventListener("input", () => {
    chipKey = "custom";
    paintChips();
  });

  return {
    /** Fill in from the address bar or a previous search. kind: "train" (stations) or "flight" (airports). */
    reset({ from: f, to: t, time, kind = "train" } = {}) {
      errorEl.hidden = true;
      source = kind === "flight" ? airportSource : stationSource;
      for (const [input, list, side] of [[from.input, $("st-from-list"), "leave from"], [to.input, $("st-to-list"), "go to"]]) {
        input.placeholder = source.placeholder;
        list.setAttribute("aria-label", `${source.noun[0].toUpperCase()}${source.noun.slice(1)}s to ${side}`);
        list.hidden = true;
      }
      from.setCode(f || null);
      to.setCode(t || null);
      // "now" stays now: shown as the time it is, searched as the moment (see flight-finder.js)
      const valid = time === "now" ? nowHHMM() : /^\d{2}:\d{2}$/.test(time || "") ? time : "";
      timeInput.value = valid;
      chipKey = time === "now" ? "now" : !valid ? "" : QUICK_TIMES.some((c) => c.key === valid) ? valid : "custom";
      paintChips();
      source.load().catch(() => {});
    },
    onDate(d) {
      date = d;
      if (chipKey === "now" && d !== today()) chipKey = "custom";
      paintChips();
    },
    values: () => ({ from: from.value?.code || null, to: to.value?.code || null, time: chipKey === "now" ? "now" : timeInput.value || null }),
    focus() {
      (from.value ? (to.value ? null : to) : from)?.input.focus();
    },
    /** Checks the form; shows what's wrong and returns null, or returns the search. */
    validate() {
      const f = from.resolve();
      const t = to.resolve();
      const noun = source.noun;
      if (!f) return showError(from.text ? `Pick “${from.text}” from the list, or type its code.` : `Choose the ${noun} you're leaving from.`, from), null;
      if (!t) return showError(to.text ? `Pick “${to.text}” from the list, or type its code.` : "Choose where you're going.", to), null;
      if (f.code === t.code) return showError(`From and To are the same ${noun}. Pick a different one.`, to), null;
      showError("");
      return { from: f.code, to: t.code, time: chipKey === "now" ? "now" : timeInput.value || null };
    },
  };
}

/* ================================================================== */
/* Results                                                             */
/* ================================================================== */

const PREMIUM = /(Vande Bharat|Rajdhani|Shatabdi|Duronto|Tejas|Humsafar|Garib Rath|Amrit Bharat|Gatimaan|Antyodaya|Sampark Kranti|Double Decker|Uday)/i;

/** True when the live tracker can show this run (it covers runs from the last four days). */
const trackable = (startDate) => startDate >= addDays(today(), -3) && startDate <= today();

export function createResults({ root, title, sub, navigate, toast, footer, onSave, onOpenSaved }) {
  const memo = new Map(); // search key => data, for instant back navigation
  let current = null; // { key, r, data, expanded, scrollY, seat }
  const seatMemo = new Map(); // "no/from/to/date/cls/quota" => { data } | { err } | { pending: Promise }
  const cards = new Map(); // train number => () => fresh card, to redraw one card in place
  let token = 0;
  let focusStep = null; // keeps keyboard focus on the day arrow after the page redraws

  const keyOf = (r) => `${r.from}|${r.to}|${r.date}`;
  const nameOf = (code, data, side) => stationName(code, data?.[side]?.code === code ? data[side].name : null);

  function head(r, data, { loading = false } = {}) {
    const fromName = nameOf(r.from, data, "from");
    const toName = nameOf(r.to, data, "to");
    title.textContent = `${r.from} to ${r.to}`;
    sub.textContent = longDate(r.date);
    document.title = `Trains ${fromName} to ${toName}`;

    const [min, max] = routeRange();
    const step = (n) => {
      const d = addDays(r.date, n);
      return h(
        "button",
        {
          type: "button",
          class: `day-step ${n < 0 ? "prev" : "next"}`,
          disabled: d < min || d > max,
          "aria-label": `${n < 0 ? "Previous" : "Next"} day, ${longDate(d)}`,
          on: {
            click: () => {
              focusStep = n < 0 ? "prev" : "next";
              navigate({ m: "train", from: r.from, to: r.to, d, t: r.time }, { replace: true, instant: true, keepFocus: true });
            },
          },
        },
        n < 0 ? svg(icons.back) : null,
        h("span", { text: weekday(d) }),
        n > 0 ? svg(icons.next) : null
      );
    };

    return h(
      "section",
      { class: `card route-card${loading ? " loading" : ""}`, "aria-label": `${fromName} to ${toName}` },
      h(
        "div",
        { class: `rc-ends${nameSize(fromName, toName)}` },
        h("div", { class: "rc-end" }, h("span", { class: "rc-code", text: r.from }), h("strong", { class: "display", text: fromName })),
        h("div", { class: "rc-mid", "aria-hidden": "true" }, h("i"), h("b")),
        h("div", { class: "rc-end to" }, h("span", { class: "rc-code", text: r.to }), h("strong", { class: "display", text: toName }))
      ),
      h(
        "div",
        { class: "rc-meta" },
        step(-1),
        h(
          "div",
          { class: "rc-when" },
          h("strong", { text: r.date === today() ? `Today · ${shortDay(r.date)}` : shortDay(r.date) }),
          h("span", { text: r.time === "now" ? "Leaving from now" : r.time ? `Leaving after ${atText(r.time)}` : "Any time of day" })
        ),
        step(1)
      )
    );
  }

  function skeleton() {
    const bar = (w, ht) => h("span", { class: "skel", vars: { width: w, height: ht } });
    return h(
      "div",
      { class: "train-list", "aria-hidden": "true" },
      [0, 1, 2].map((i) =>
        h("div", { class: "tcard skel-card", vars: { "--i": String(i) } }, bar("70%", "28px"), bar("55%", "14px"), bar("40%", "14px"))
      )
    );
  }

  /** "Runs daily", "Runs daily except Fri", "Runs Mon, Wed, Sat". */
  function runsText(runDays) {
    const off = DAYS.filter((d) => !runDays.includes(d));
    if (!runDays.length) return null;
    return !off.length ? "Runs daily" : off.length <= 2 ? `Runs daily except ${off.join(", ")}` : `Runs ${DAYS.filter((d) => runDays.includes(d)).join(", ")}`;
  }

  function trainCard(t, r, i, flags, settled = false) {
    const nextDay = Math.round((Date.parse(`${t.arr.slice(0, 10)}T00:00:00Z`) - Date.parse(`${t.dep.slice(0, 10)}T00:00:00Z`)) / 86400000);
    const left = r.date === today() && Date.parse(t.dep) < Date.now();
    const canTrack = trackable(t.startDate);
    const past = !canTrack && t.startDate < today();
    const fromName = stationName(t.from.code, t.from.name);
    const toName = stationName(t.to.code, t.to.name);
    const premium = (t.name.match(PREMIUM) || [])[1];

    const about = [premium, t.special ? "Special" : null, runsText(t.runDays), t.onTimeRating != null ? `RailYatri rates it ${t.onTimeRating} out of 10 for punctuality` : null].filter(Boolean);
    // A train using a station near the one asked for says so plainly, with how far it is.
    const near = [];
    const away = (end, asked) => (end.nearKm ? `, ${end.nearKm} km from ${stationName(asked)}` : `, not ${stationName(asked)}`);
    if (t.from.code !== r.from) near.push(`Leaves from ${fromName}${away(t.from, r.from)}`);
    if (t.to.code !== r.to) near.push(`Ends at ${toName}${away(t.to, r.to)}`);

    let foot;
    let spoken;
    if (canTrack) {
      spoken = left ? "On its way. Track live." : "Track live.";
      foot = h(
        "span",
        { class: "tc-go" },
        left ? h("i", { class: "live-dot", "aria-hidden": "true" }) : null,
        h("span", {}, left ? ["Left at ", timeNode(t.dep), ". Track live"] : "Track live"),
        svg(icons.next)
      );
    } else if (t.startDate > today()) {
      spoken = `Live tracking opens ${longDate(t.startDate)}, the day its run starts.`;
      foot = h("span", { class: "tc-later" }, svg(icons.clock), `Live from ${shortDay(t.startDate)}`);
    } else {
      spoken = "Too long ago to track live.";
      foot = h("span", { class: "tc-later" }, svg(icons.clock), "Too long ago to track live");
    }

    const label =
      `${t.number} ${t.name}. ${near.length ? `${near.join(". ")}. ` : ""}Leaves ${fromName} at ${clock(t.dep)}, reaches ${toName} at ${clock(t.arr)}` +
      `${nextDay === 1 ? " the next day" : nextDay > 1 ? ` ${nextDay} days later` : ""}. ${duration(t.durationMin * 60000)}. ` +
      `${flags.map((f) => f.text).join(". ")}${flags.length ? ". " : ""}${spoken}`;

    // The whole card opens live status (a link stretched over it); the seat buttons sit above that layer.
    const link = canTrack
      ? h("a", {
          class: "tc-link",
          href: `?m=train&no=${t.number}&d=${t.startDate}&s=${t.to.code}`,
          "aria-label": label,
          on: {
            click: (e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey) return;
              e.preventDefault();
              navigate({ m: "train", no: t.number, d: t.startDate, s: t.to.code }, { state: { from: "results" } });
            },
          },
        })
      : null;

    const seatsOk = !past && !left && r.date >= today() && (t.classes || []).length > 0;
    const card = h(
      canTrack ? "article" : "div",
      {
        class: `tcard${canTrack ? " linked" : ""}${past ? " muted" : ""}${settled ? " settled" : ""}`,
        vars: { "--i": String(i) },
        ...(canTrack ? {} : { role: "group", "aria-label": label }),
      },
      link,
      h(
        "div",
        { class: "tc-body", "aria-hidden": canTrack ? "true" : null },
        flags.length ? h("span", { class: "tc-flags" }, flags.map((f) => h("span", { class: `chip ${f.cls}`, text: f.text }))) : null,
        h(
          "span",
          { class: "tc-times" },
          h("span", { class: "tc-t" }, timeNode(t.dep)),
          h("span", { class: "tc-line" }, h("i")),
          h("span", { class: "tc-t" }, timeNode(t.arr, IST, { shift: nextDay })),
          // The codes and the time it takes sit under the times, in the same columns: the
          // duration centred under the line, where it always has room
          h(
            "span",
            { class: "tc-codes" },
            h("span", { class: t.from.code !== r.from ? "near" : null, text: t.from.code }),
            h("b", { class: "tc-dur", text: duration(t.durationMin * 60000) }),
            h("span", { class: t.to.code !== r.to ? "near" : null, text: t.to.code })
          )
        ),
        near.length ? h("span", { class: "tc-near" }, near.map((n) => h("span", {}, svg(icons.pin), n))) : null,
        h("span", { class: "tc-name" }, h("span", { class: "tc-no tn", text: t.number }), h("span", { text: t.name })),
        about.length ? h("span", { class: "tc-about", text: about.join(" · ") }) : null
      ),
      seatsOk ? seatSection(t, r) : null,
      h("span", { class: "tc-foot" }, !past && onSave ? saveButton(t) : null, h("span", { "aria-hidden": canTrack ? "true" : null }, foot))
    );
    const li = h("li", { "data-no": t.number }, card);
    cards.set(t.number, () => trainCard(t, r, i, flags, true));
    return li;
  }

  /** Keep this train in My journeys (or open it, if it's already there). */
  function saveButton(t) {
    const saved = journeysForRun(t.number, t.startDate).find((j) => j.from.code === t.from.code && j.to.code === t.to.code);
    return h(
      "button",
      {
        type: "button",
        class: `tc-save${saved ? " on" : ""}`,
        "aria-label": saved ? `${t.number} is in My trips. Open it` : `Save ${t.number} to My trips`,
        on: {
          click: () =>
            saved
              ? onOpenSaved?.(saved.id)
              : onSave({ no: t.number, name: t.name, startDate: t.startDate, from: t.from, to: t.to, dep: t.dep, arr: t.arr, schedMin: t.durationMin, km: t.distanceKm ?? null, classes: t.classes || [] }),
        },
      },
      svg(icons.bookmark),
      saved ? "Saved" : "Save"
    );
  }

  /* ---------------- seats ---------------- */

  const seatKey = (t, r, s) => `${t.number}/${t.from.code}/${t.to.code}/${r.date}/${s.cls}/${s.quota}`;
  // Tatkal opens the day before a train leaves, so it's only worth offering for today and tomorrow.
  const tatkalOk = (r) => r.date <= addDays(today(), 1);

  const irctc = (text) => h("a", { class: "tc-irctc", href: "https://www.irctc.co.in/nget/train-search", target: "_blank", rel: "noopener noreferrer", text });

  function seatSection(t, r) {
    // Nobody will tell Track the seats just now: the classes as facts, not as buttons that only fail
    if (current.data?.seats === false)
      return h("p", { class: "tc-classes" }, h("span", { class: "sr-only", text: "Classes: " }), h("span", { text: t.classes.join(" · ") }), irctc("Seats on IRCTC"));
    const open = current.seat?.no === t.number ? current.seat : null;
    const panelId = `seats-${t.number}`;
    return h(
      "div",
      { class: "tc-seats" },
      h(
        "div",
        { class: "seat-row" },
        h("span", { class: "seat-label", id: `${panelId}-label`, text: "Seats" }),
        h(
          "div",
          { class: "seat-classes", role: "group", "aria-labelledby": `${panelId}-label` },
          t.classes.map((c) =>
            h("button", {
              type: "button",
              class: `seat-cls${open?.cls === c ? " on" : ""}`,
              "data-cls": c,
              "aria-expanded": String(open?.cls === c),
              "aria-controls": panelId,
              "aria-label": `${CLASS_NAMES[c] || c} seats on ${t.number}`,
              title: CLASS_NAMES[c] || c,
              text: c,
              on: { click: () => toggleSeats(t, r, c) },
            })
          )
        )
      ),
      h("div", { class: "seat-panel", id: panelId, "aria-live": "polite", hidden: !open }, open ? seatPanel(t, r, open) : null)
    );
  }

  /** Open a class (or close it if it's already open). One train's seats are open at a time. */
  function toggleSeats(t, r, cls) {
    const was = current.seat;
    current.seat = was && was.no === t.number && was.cls === cls ? null : { no: t.number, cls, quota: "GN" };
    if (was && was.no !== t.number) redrawCard(was.no);
    redrawCard(t.number, `[data-cls="${cls}"]`);
  }

  function setQuota(t, quota) {
    if (!current.seat || current.seat.quota === quota) return;
    current.seat = { ...current.seat, quota };
    redrawCard(t.number, `.seat-quota [data-q="${quota}"]`);
  }

  function redrawCard(no, focusSel) {
    const li = root.querySelector(`li[data-no="${no}"]`);
    const make = cards.get(no);
    if (!li || !make) return;
    // Keep keyboard focus on the same control across the redraw (e.g. when seats arrive).
    const had = li.contains(document.activeElement) ? document.activeElement : null;
    const sel =
      focusSel ||
      (had?.dataset.cls ? `[data-cls="${had.dataset.cls}"]` : had?.dataset.q ? `.seat-quota [data-q="${had.dataset.q}"]` : had?.classList.contains("tc-link") ? ".tc-link" : null);
    const fresh = make();
    li.replaceWith(fresh);
    if (sel) fresh.querySelector(sel)?.focus({ preventScroll: true });
  }

  function seatPanel(t, r, s) {
    const key = seatKey(t, r, s);
    const got = seatMemo.get(key);
    if (!got || got.pending) {
      if (!got) {
        const pending = api(
          "/api/seats",
          { no: t.number, from: t.from.code, to: t.to.code, date: r.date, cls: s.cls, quota: s.quota },
          { timeout: 20000, retries: 1 }
        )
          .then((data) => seatMemo.set(key, { data }))
          .catch((err) => seatMemo.set(key, { err: err instanceof ApiError ? err : new ApiError("network", "Could not reach live data.") }))
          .then(() => {
            // Closed to everyone, not just this train: every card stops offering it
            if (seatMemo.get(key).err?.code === "seats_off" && current.data) {
              current.data.seats = false;
              current.seat = null;
              seatMemo.delete(key);
              for (const no of cards.keys()) redrawCard(no);
              return toast("Seat look-ups are closed right now. IRCTC has them.");
            }
            if (current.seat?.no === t.number && current.seat.cls === s.cls && current.seat.quota === s.quota) redrawCard(t.number);
          });
        seatMemo.set(key, { pending });
      }
      return h(
        "div",
        { class: "seat-loading", role: "status" },
        h("span", { class: "skel", vars: { width: "46%", height: "22px" } }),
        h("span", { class: "skel", vars: { width: "70%", height: "13px" } }),
        h("span", { class: "sr-only", text: `Checking ${CLASS_NAMES[s.cls] || s.cls} seats` })
      );
    }
    const quotaSwitch = tatkalOk(r)
      ? h(
          "div",
          { class: "segmented seat-quota", role: "radiogroup", "aria-label": "Quota" },
          [["GN", "General"], ["TQ", "Tatkal"]].map(([q, name]) =>
            h("button", {
              type: "button",
              role: "radio",
              "aria-checked": String(s.quota === q),
              "data-q": q,
              text: name,
              on: { click: () => setQuota(t, q) },
            })
          )
        )
      : null;

    if (got.err) {
      const final = ["class_not_found", "not_running", "tatkal_closed", "invalid_class"].includes(got.err.code);
      return h(
        "div",
        { class: "seat-error" },
        quotaSwitch,
        h("p", { text: final ? got.err.message : got.err.code === "offline" ? "You're offline. Seats can't be checked right now." : "Couldn't check seats just now." }),
        final
          ? null
          : h("button", {
              type: "button",
              class: "pill-btn",
              text: "Try again",
              on: {
                click: () => {
                  seatMemo.delete(key);
                  redrawCard(t.number, `[data-cls="${s.cls}"]`);
                },
              },
            })
      );
    }

    const data = got.data;
    const day = data.days.find((d) => d.date === r.date) || data.days[0];
    const rest = data.days.filter((d) => d !== day).slice(0, 4);
    const hint = {
      available: "Seats are open to book.",
      rac: "RAC lets you board and share a berth until one frees up.",
      waitlist: day.chance == null ? "Waitlisted tickets confirm only if others cancel." : null,
      regret: "The waitlist is full. Try another class or day.",
      closed: null,
      unknown: null,
    }[day.kind];
    return h(
      "div",
      { class: "seat-body" },
      quotaSwitch,
      h(
        "div",
        { class: `seat-now ${day.kind}` },
        h("span", { class: "seat-dot", "aria-hidden": "true" }),
        h("div", { class: "seat-what" }, h("strong", { text: day.label }), h("span", { text: `${data.className} · ${data.quotaName} · ${shortDay(day.date)}` })),
        day.fare ? h("div", { class: "seat-fare" }, h("strong", { class: "tn", text: rupees(day.fare) }), h("span", { text: day.catering ? "per adult, with meals" : "per adult" })) : null
      ),
      day.chance != null
        ? h(
            "div",
            { class: `seat-chance ${day.chance >= 70 ? "high" : day.chance >= 35 ? "mid" : "low"}` },
            h("span", { text: `${day.chance}% chance to confirm` }),
            h("i", { role: "img", "aria-label": `${day.chance} percent`, vars: { "--p": `${day.chance}%` } })
          )
        : null,
      hint ? h("p", { class: "seat-hint", text: hint }) : null,
      rest.length
        ? h(
            "div",
            { class: "seat-next" },
            h("span", { class: "seat-next-label", text: "Next runs" }),
            h("ol", {}, rest.map((d) => h("li", { class: d.kind }, h("b", { text: shortDay(d.date) }), h("span", { text: seatShort(d) }))))
          )
        : null,
      h(
        "p",
        { class: "seat-src" },
        `${data.source}, checked ${ago(data.updatedAt)}. `,
        irctc("Book on IRCTC")
      )
    );
  }

  function otherCard(o, r, i) {
    const [, max] = routeRange();
    const go = o.nextDate && o.nextDate <= max && o.nextDate !== r.date;
    return h(
      "li",
      { class: "ocard", vars: { "--i": String(i) } },
      h(
        "div",
        { class: "oc-main" },
        h("span", { class: "tc-name" }, h("span", { class: "tc-no tn", text: o.number }), h("span", { text: o.name })),
        h(
          "span",
          { class: "oc-meta" },
          o.depTime && o.arrTime ? h("span", { class: "tn" }, `${hm(o.depTime)} → ${hm(o.arrTime)}`, o.arrDay > 0 ? h("sup", { class: "plus", text: `+${o.arrDay}` }) : null) : null,
          runsText(o.runDays) ? h("span", { text: runsText(o.runDays) }) : null
        )
      ),
      go
        ? h(
            "button",
            {
              type: "button",
              class: "oc-next",
              "aria-label": `Show trains on ${longDate(o.nextDate)}, when ${o.number} next runs`,
              on: { click: () => navigate({ m: "train", from: r.from, to: r.to, d: o.nextDate, t: r.time }, { replace: true, instant: true }) },
            },
            h("span", { text: `Next ${weekday(o.nextDate)}` }),
            svg(icons.next)
          )
        : null
    );
  }

  function paint() {
    const { r, data } = current;
    const nodes = [head(r, data)];
    const trains = data.trains || [];
    const others = data.others || [];
    // "Now" for trains is now in India, where every train runs
    const tMin = minutesOf(r.time === "now" ? nowHHMM() : r.time);
    const isToday = r.date === today();

    if (!trains.length) {
      nodes.push(
        h(
          "div",
          { class: "empty compact" },
          svg(art.empty),
          h("h2", { class: "display", text: others.length ? `No trains on ${shortDay(r.date)}` : "No direct trains here" }),
          h("p", {
            text: others.length
              ? "These trains run on this route on other days. Pick one to jump to its next run."
              : `We couldn't find a direct train from ${nameOf(r.from, data, "from")} to ${nameOf(r.to, data, "to")}. Try a bigger station nearby.`,
          }),
          others.length ? null : h("button", { type: "button", class: "cta secondary", on: { click: () => editSearch() } }, svg(icons.edit), "Change stations")
        )
      );
    } else {
      // Trains between exactly the two stations asked for come first. Ones the timetable adds
      // because they use a station nearby (Yesvantpur for KSR Bengaluru) get their own section,
      // unless nothing goes exactly between the two, when they're the answer.
      const exact = trains.filter((t) => t.from.code === r.from && t.to.code === r.to);
      const nearby = trains.filter((t) => !exact.includes(t));
      const main = exact.length ? exact : nearby;
      const extra = exact.length ? nearby : [];
      const isLater = (t) => tMin == null || minutesOf(hhmm24(t.dep)) >= tMin;

      // Badges that help pick: the next one out, and the fastest.
      const flags = new Map();
      const add = (t, f) => t && flags.set(t.number, [...(flags.get(t.number) || []), f]);
      if (isToday) add(main.find((t) => Date.parse(t.dep) > Date.now() && isLater(t)), { cls: "accent", text: "Next to leave" });
      if (main.length >= 3) {
        const fastest = main.reduce((a, b) => (b.durationMin < a.durationMin ? b : a));
        if (main.filter((t) => t.durationMin === fastest.durationMin).length === 1) add(fastest, { cls: "info", text: "Fastest" });
      }

      const earlier = main.filter((t) => !isLater(t));
      const later = main.filter(isLater);
      const showEarlier = current.expanded || !later.length;
      const hiddenEarlier = showEarlier ? 0 : earlier.length + extra.filter((t) => !isLater(t)).length;
      const noneLater = !later.length && earlier.length;

      nodes.push(
        h(
          "p",
          { class: "rc-count" },
          h("strong", { text: `${main.length} train${main.length > 1 ? "s" : ""}` }),
          later.length && earlier.length ? ` · ${later.length} after ${atText(r.time)}` : "",
        )
      );
      if (!exact.length)
        nodes.push(
          h(
            "div",
            { class: "banner info", role: "note" },
            svg(icons.pin),
            h("span", { text: `No train runs exactly from ${nameOf(r.from, data, "from")} to ${nameOf(r.to, data, "to")}. These use a station nearby.` })
          )
        );
      if (noneLater)
        nodes.push(
          h("div", { class: "banner info", role: "note" }, svg(icons.info), h("span", { text: `Nothing leaves after ${atText(r.time)} that day. Here's what leaves earlier.` }))
        );

      const list = h("ol", { class: "train-list", "aria-label": "Trains" });
      let i = 0;
      if (hiddenEarlier) {
        list.append(
          h(
            "li",
            {},
            h(
              "button",
              {
                type: "button",
                class: "fold-btn",
                "aria-expanded": "false",
                on: {
                  click: () => {
                    current.expanded = true;
                    const y = window.scrollY;
                    paint();
                    window.scrollTo({ top: y, behavior: "instant" });
                    root.querySelector(".tc-link, .tcard")?.focus({ preventScroll: true });
                  },
                },
              },
              svg(icons.up),
              `${hiddenEarlier} earlier train${hiddenEarlier > 1 ? "s" : ""}, before ${atText(r.time)}`
            )
          )
        );
      }
      for (const t of showEarlier ? main : later) list.append(trainCard(t, r, i++, flags.get(t.number) || []));
      nodes.push(list);

      const extraShown = showEarlier ? extra : extra.filter(isLater);
      if (extraShown.length) {
        nodes.push(
          h("h2", { class: "section-title display", text: "Using nearby stations" }),
          h("p", { class: "section-sub", text: "These leave from or arrive at a station close to the one you picked. Check it suits you before you book." }),
          h("ol", { class: "train-list", "aria-label": "Trains using nearby stations" }, extraShown.map((t) => trainCard(t, r, i++, [])))
        );
      }
    }

    if (others.length) {
      // A short list is enough to show the route has other trains; the rest is a tap away.
      const showAll = current.othersOpen || others.length <= 4;
      const shown = showAll ? others : others.slice(0, 3);
      nodes.push(
        h("h2", { class: "section-title display", text: `Not running ${weekday(r.date)}` }),
        h("ol", { class: "other-list", "aria-label": `Trains on this route that don't run on ${longDate(r.date)}` }, shown.map((o, k) => otherCard(o, r, k)))
      );
      if (!showAll)
        nodes.push(
          h(
            "button",
            {
              type: "button",
              class: "fold-btn quiet",
              "aria-expanded": "false",
              on: {
                click: () => {
                  current.othersOpen = true;
                  const y = window.scrollY;
                  paint();
                  window.scrollTo({ top: y, behavior: "instant" });
                },
              },
            },
            svg(icons.down),
            `${others.length - 3} more not running ${weekday(r.date)}`
          )
        );
    }

    nodes.push(
      h(
        "footer",
        { class: "status-foot" },
        h("p", { class: "legend-note", text: "Scheduled times from the published timetable. Tap a train to see where it is right now." }),
        footer()
      )
    );
    root.replaceChildren(...nodes);
    root.setAttribute("aria-busy", "false");
    restoreStepFocus(true);
  }

  function restoreStepFocus(done) {
    if (!focusStep) return;
    const btn = root.querySelector(`.day-step.${focusStep}`);
    (btn && !btn.disabled ? btn : root.querySelector(".day-step:not(:disabled)"))?.focus({ preventScroll: true });
    if (done) focusStep = null;
  }

  function paintError(err) {
    const { r } = current;
    const tryAgain = { label: "Try again", run: () => load(true) };
    const edit = { label: "Change search", secondary: true, run: editSearch };
    const map = {
      offline: ["You're offline", "Check your connection. This page tries again by itself the moment you're back.", [tryAgain]],
      network: ["Couldn't reach live data", "Check this phone's connection, then try again.", [tryAgain, edit]],
      invalid_station: ["We couldn't use those stations", err.message, [edit]],
      same_station: ["From and To are the same", "Pick two different stations.", [edit]],
      invalid_date: ["That date doesn't look right", err.message, [edit]],
      date_out_of_range: ["That date is out of range", err.message, [edit]],
      rate_limited: ["That's a lot of searching", "Give it a minute, then try again.", [tryAgain, edit]],
      // The page is newer than its data service: route search goes live once the Worker is updated.
      not_found: ["Train search is almost ready", "Finding trains by station is still being switched on. Search by train number for now.", [
        { label: "Search by train number", run: () => navigate({ m: "train" }) },
      ]],
      forbidden: ["This page can't reach live data", "The site isn't connected to its data service yet.", []],
      not_configured: ["This page can't reach live data", "The site isn't connected to its data service yet.", []],
    };
    const [t, b, actions] = map[err.code] || [
      "Timetables are taking a moment",
      "The timetable service didn't answer in time. It usually clears within a minute.",
      [tryAgain, edit],
    ];
    root.replaceChildren(
      head(r, null),
      h("div", { class: "empty compact", role: "alert" }, h("span", { class: "err-icon" }, svg(errIcon(err.code))), h("h2", { class: "display", text: t }), h("p", { text: b })),
      h(
        "div",
        { class: "actions" },
        actions.map((a) => h("button", { type: "button", class: `cta${a.secondary ? " secondary" : ""}`, on: { click: a.run } }, actionIcon(a.label) ? svg(actionIcon(a.label)) : null, a.label))
      )
    );
    root.setAttribute("aria-busy", "false");
  }

  function editSearch() {
    const { r } = current;
    navigate({ m: "train", by: "route", from: r.from, to: r.to, d: r.date, t: r.time });
  }

  async function load(force = false) {
    const mine = ++token;
    const { r, key } = current;
    if (!force && memo.has(key)) {
      current.data = memo.get(key);
      return paint();
    }
    root.setAttribute("aria-busy", "true");
    root.replaceChildren(head(r, null, { loading: true }), skeleton());
    restoreStepFocus(false);
    try {
      if (!navigator.onLine) throw new ApiError("offline", "You're offline.");
      const [data] = await Promise.all([
        api("/api/between", { from: r.from, to: r.to, date: r.date }, { timeout: 15000, retries: 1 }),
        loadStations().catch(() => null), // names read better than codes, if they're ready in time
      ]);
      if (mine !== token) return;
      memo.set(key, data);
      current.data = data;
      paint();
    } catch (err) {
      if (mine !== token) return;
      paintError(err instanceof ApiError ? err : new ApiError("network", "Could not reach live data."));
    }
  }

  const showing = () => !!current && !root.closest("[hidden]") && document.body.dataset.mode === "train";
  window.addEventListener("online", () => {
    if (showing() && !current.data) load(true);
  });

  return {
    /** Show a search. Returns the scroll position to restore, if coming back to it. */
    open(r, { pop = false } = {}) {
      const key = keyOf(r);
      const same = current && current.key === key;
      const keepScroll = pop && same ? current.scrollY : 0;
      current = { key, r, data: null, expanded: same ? current.expanded : false, othersOpen: same ? current.othersOpen : false, scrollY: 0, seat: same ? current.seat : null };
      load();
      return keepScroll;
    },
    leave(scrollY) {
      if (current) current.scrollY = scrollY;
    },
    /** Draw the open list again in place (e.g. after the clock setting changes). */
    /** Another search took over the shared list: drop any answer still on its way. */
    pause() {
      token++;
    },
    redraw() {
      if (!showing() || !current.data) return;
      const y = window.scrollY;
      paint();
      window.scrollTo({ top: y, behavior: "instant" });
    },
    swap() {
      if (!current) return;
      const { r } = current;
      navigate({ m: "train", from: r.to, to: r.from, d: r.date, t: r.time }, { instant: true });
      toast("Showing the return journey");
    },
  };
}
