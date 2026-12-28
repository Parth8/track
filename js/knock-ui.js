// The card that says what a late or cancelled leg does to the rest of the journey (knock-on.js
// works it out). The same card on Today and on the journey.

import { h, svg, clock, fmtMin, ago, IST } from "./util.js";
import { icons } from "./icons.js";
import { legTitle } from "./plans.js";

const headline = (k) => {
  const { leg } = k;
  if (k.cancelled) return `${legTitle(leg)} is cancelled`;
  const verb = leg.mode === "flight" ? (k.arrived ? "landed" : "now lands") : k.arrived ? "got in" : "is now due";
  return `${legTitle(leg)} ${verb} ${clock(k.at, leg.arrTz || leg.tz || IST)}, ${fmtMin(k.late)} late`;
};
const line = (k, { leg, minutes, planned }) => {
  const at = clock(leg.expDep || leg.dep, leg.tz || IST);
  if (k.cancelled) return `${legTitle(leg)} after it leaves ${at}`;
  const was = planned >= 0 ? ` (planned ${planned ? fmtMin(planned) : "0m"})` : "";
  const gap = minutes === 0 ? "as you get in" : `${fmtMin(minutes)} ${minutes < 0 ? "before" : "after"} you get in`;
  return `${legTitle(leg)} leaves ${at}, ${gap}${was}`;
};

/** knockOns() → a card, or null. open: { href, go } makes it a link (Today). */
export function knockCard(list, open = null) {
  if (!list.length) return null;
  const body = list.map((k) =>
    h(
      "div",
      { class: "pl-knock-one" },
      h("b", { text: headline(k) }),
      // How old the news is: a silent source mustn't read as a live one
      k.arrived ? null : h("span", { class: "pl-knock-age", text: k.heard ? `Reported ${ago(new Date(k.heard).toISOString())}` : "From an earlier check" }),
      h("ul", {}, k.hits.map((x) => h("li", { class: !k.cancelled && x.minutes < 0 ? "missed" : null, text: line(k, x) })))
    )
  );
  const inner = [h("span", { class: "pl-knock-ic", "aria-hidden": "true" }, svg(icons.branch)), h("div", { class: "pl-knock-txt" }, h("small", { text: "What this changes" }), ...body)];
  return open
    ? h("a", { class: "pl-knock", href: open.href, on: { click: (e) => (e.preventDefault(), open.go()) } }, ...inner)
    : h("section", { class: "pl-knock", role: "status", "aria-label": "What this changes" }, ...inner);
}
