// One date picker for the whole app: search, adding a train, adding a flight.
//
//   ┌──────────────────────────────────────────┐
//   │ Fri 11 December                    [cal] │  tap the calendar for any day
//   │ In 4 days                                │
//   │  ‹  M   T   W   T   F   S   S  ›         │  the week around it, a tap to pick
//   │     7   8   9  10 (11) 12  13            │
//   │ ● Coming up. The timetable now; ...      │  what Track can show for that day
//   └──────────────────────────────────────────┘
//
// The calendar button holds a real <input type="date"> (invisible, on top), so the phone's own
// calendar opens on a tap, forms and tests can fill it, and screen readers know what it is.

import { h, svg, addDays, todayIn, IST } from "./util.js";
import { icons } from "./icons.js";

const fmt = (iso, o) => new Intl.DateTimeFormat("en-GB", { ...o, timeZone: "UTC" }).format(new Date(`${iso}T12:00:00Z`));
const longDay = (iso, today) => fmt(iso, { weekday: "short", day: "numeric", month: "long", ...(iso.slice(0, 4) !== today.slice(0, 4) ? { year: "numeric" } : {}) });
function relative(iso, today) {
  const n = Math.round((Date.parse(`${iso}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86400000);
  if (n === 0) return "Today";
  if (n === 1) return "Tomorrow";
  if (n === -1) return "Yesterday";
  const a = Math.abs(n);
  const words = a < 14 ? `${a} days` : a < 60 ? `${Math.round(a / 7)} weeks` : a < 730 ? `${Math.round(a / 30.4)} months` : `${Math.round(a / 365)} years`;
  return n > 0 ? `In ${words}` : `${words} ago`;
}
// Monday of the week holding this day
const monday = (iso) => addDays(iso, -((new Date(`${iso}T12:00:00Z`).getUTCDay() + 6) % 7));

/**
 * hint(date) -> { text, tone: "live" | "ahead" | "old" }: the line that says what Track can
 * show for the picked day (see dates.js). Optional.
 * today(): whose today "Today" means. India's for trains (the default); the phone's for flights.
 */
export function createDateField(root, { value, min, max, onChange = () => {}, id = null, label = "Date", hint = null, today = () => todayIn(IST) }) {
  let lo = min;
  let hi = max;
  const clamp = (v) => (v < lo ? lo : v > hi ? hi : v);
  let current = clamp(value || today());

  const native = h("input", { type: "date", class: "df-native", id, "aria-label": label, value: current, min: lo, max: hi });
  const big = h("b", { class: "df-date", "aria-live": "polite" });
  const rel = h("span", { class: "df-rel" });
  const cal = h("span", { class: "df-cal", title: "Pick any day" }, svg(icons.calendar), native);
  const prev = h("button", { type: "button", class: "df-wk", "aria-label": "Week before" }, svg(icons.back));
  const next = h("button", { type: "button", class: "df-wk", "aria-label": "Week after" }, svg(icons.next));
  const days = h("div", { class: "df-days", role: "group", "aria-label": "This week" });
  const note = h("p", { class: "df-hint", hidden: !hint });

  function paint() {
    const t = today();
    big.textContent = longDay(current, t);
    rel.textContent = relative(current, t);
    rel.className = `df-rel${current === t ? " now" : ""}`;
    native.value = current;
    native.min = lo;
    native.max = hi;
    const m = monday(current);
    prev.disabled = addDays(m, -1) < lo;
    next.disabled = addDays(m, 7) > hi;
    days.replaceChildren(
      ...Array.from({ length: 7 }, (_, i) => {
        const d = addDays(m, i);
        const off = d < lo || d > hi;
        return h(
          "button",
          {
            type: "button",
            class: `df-day${d === current ? " on" : ""}${d === t ? " today" : ""}`,
            disabled: off,
            "aria-pressed": String(d === current),
            "aria-label": `${fmt(d, { weekday: "long", day: "numeric", month: "long" })}${d === t ? ", today" : ""}`,
            on: { click: () => set(d, true) },
          },
          h("small", { text: fmt(d, { weekday: "narrow" }) }),
          h("b", { text: fmt(d, { day: "numeric" }) })
        );
      })
    );
    if (hint) {
      const x = hint(current);
      note.className = `df-hint ${x.tone || "live"}`;
      note.replaceChildren(h("i", { "aria-hidden": "true" }), h("span", { text: x.text }));
    }
  }
  function set(v, user = false) {
    const c = clamp(v);
    if (c === current && !user) return paint();
    current = c;
    paint();
    onChange(current);
  }
  // The arrows move a week; the picked weekday moves with it
  prev.addEventListener("click", () => set(addDays(current, -7), true));
  next.addEventListener("click", () => set(addDays(current, 7), true));
  native.addEventListener("change", () => native.value && set(native.value, true));
  native.addEventListener("input", () => native.value && set(native.value, true));
  cal.addEventListener("click", (e) => {
    if (e.target !== native && typeof native.showPicker === "function") {
      try {
        native.showPicker();
      } catch {
        /* not allowed here: the overlay input still takes the tap */
      }
    }
  });
  // Swipe the week strip sideways for the week before or after
  let x0 = null;
  days.addEventListener("touchstart", (e) => (x0 = e.touches[0].clientX), { passive: true });
  days.addEventListener(
    "touchend",
    (e) => {
      if (x0 == null) return;
      const dx = e.changedTouches[0].clientX - x0;
      x0 = null;
      if (Math.abs(dx) > 50) set(addDays(current, dx < 0 ? 7 : -7), true);
    },
    { passive: true }
  );

  root.replaceChildren(
    h(
      "div",
      { class: "df" },
      h("div", { class: "df-top" }, h("span", { class: "df-text" }, big, rel), cal),
      h("div", { class: "df-week" }, prev, days, next),
      note
    )
  );
  paint();
  return {
    get value() {
      return current;
    },
    set: (v) => set(v),
    setRange(newMin, newMax) {
      lo = newMin;
      hi = newMax;
      set(current);
    },
    refresh: () => paint(),
    input: native,
  };
}
