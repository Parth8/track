// One date picker for the whole app: search, adding a train, adding a flight.
//
//   ‹  Fri 11 Dec  ›        step a day either way, or tap the date for the phone's calendar
//      in 4 days
//   [Today] [Tomorrow] [Sat] [Sun] [Mon]     quick picks inside the allowed range
//
// It wraps a real <input type="date"> (laid over the date, invisible), so the native calendar
// opens on a tap, forms and tests can fill it, and screen readers know what it is.

import { h, svg, addDays, todayIn, IST } from "./util.js";
import { icons } from "./icons.js";

const long = (iso) => new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${iso}T12:00:00Z`));
const weekday = (iso) => new Intl.DateTimeFormat("en-GB", { weekday: "short", timeZone: "UTC" }).format(new Date(`${iso}T12:00:00Z`));
function relative(iso, today) {
  const n = Math.round((Date.parse(`${iso}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86400000);
  if (n === 0) return "Today";
  if (n === 1) return "Tomorrow";
  if (n === -1) return "Yesterday";
  return n > 0 ? `In ${n} days` : `${-n} days ago`;
}

export function createDateField(root, { value, min, max, onChange = () => {}, id = null, label = "Date" }) {
  let lo = min;
  let hi = max;
  const today = () => todayIn(IST);
  const clamp = (v) => (v < lo ? lo : v > hi ? hi : v);
  let current = clamp(value || today());

  const native = h("input", { type: "date", class: "df-native", id, "aria-label": label, value: current, min: lo, max: hi });
  const big = h("b", { class: "df-date" });
  const rel = h("small", { class: "df-rel" });
  const prev = h("button", { type: "button", class: "df-step", "aria-label": "Day before" }, svg(icons.back));
  const next = h("button", { type: "button", class: "df-step", "aria-label": "Day after" }, svg(icons.next));
  const face = h("div", { class: "df-face" }, svg(icons.calendar), h("span", { class: "df-text" }, big, rel), native);
  const chips = h("div", { class: "df-chips", role: "group", "aria-label": "Quick picks" });

  function paint() {
    big.textContent = long(current);
    rel.textContent = relative(current, today());
    native.value = current;
    native.min = lo;
    native.max = hi;
    prev.disabled = current <= lo;
    next.disabled = current >= hi;
    // Quick picks: today and the next few days that are allowed (and yesterday, where it is)
    const t = today();
    const picks = [addDays(t, -1), t, addDays(t, 1), addDays(t, 2), addDays(t, 3), addDays(t, 4)].filter((d) => d >= lo && d <= hi).slice(0, 5);
    chips.replaceChildren(
      ...picks.map((d) =>
        h("button", {
          type: "button",
          class: `df-chip${d === current ? " on" : ""}`,
          "aria-pressed": String(d === current),
          text: d === t ? "Today" : d === addDays(t, 1) ? "Tomorrow" : d === addDays(t, -1) ? "Yesterday" : weekday(d),
          on: { click: () => set(d, true) },
        })
      )
    );
  }
  function set(v, user = false) {
    const c = clamp(v);
    if (c === current && !user) return paint();
    current = c;
    paint();
    onChange(current);
  }
  prev.addEventListener("click", () => set(addDays(current, -1), true));
  next.addEventListener("click", () => set(addDays(current, 1), true));
  native.addEventListener("change", () => native.value && set(native.value, true));
  native.addEventListener("input", () => native.value && set(native.value, true));
  // A tap anywhere on the date opens the calendar where the browser allows it
  face.addEventListener("click", (e) => {
    if (e.target !== native && typeof native.showPicker === "function") {
      try {
        native.showPicker();
      } catch {
        /* not allowed here: the overlay input still takes the tap */
      }
    }
  });

  root.replaceChildren(h("div", { class: "df" }, h("div", { class: "df-row" }, prev, face, next), chips));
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
    input: native,
  };
}
