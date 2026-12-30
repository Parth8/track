// The moment a trip of yours is in: its pass on Today, with the place's postmark pressed onto it
// once. Only for an arrival that was reported (or that you told Track), in the last two days.

import { h, svg, clock, dayLabel, delayChip, flightNo, IST } from "./util.js";
import { icons } from "./icons.js";
import { stopOf } from "./journeys.js";
import { postmark, stampTilt } from "./stats-ui.js";

const KEY = "stamped"; // ids of the trips whose card you've put away
const DAYS = 2;
const read = () => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
};
export const putAway = (id) => {
  try {
    localStorage.setItem(KEY, JSON.stringify([id, ...read()].slice(0, 50)));
  } catch {
    /* full or blocked: the card goes by itself in two days */
  }
};

/** The trip to stamp: your newest reported arrival, unless you've put its card away. */
export function justArrived(past, now = Date.now()) {
  const away = read();
  return past.find((j) => !j.for && j.result?.arrActual && now - Date.parse(j.result.arrActual) < DAYS * 86400000 && now >= Date.parse(j.result.arrActual) && !away.includes(j.id)) || null;
}

/** played: this card has been drawn before in this visit, so the stamp is already on it. */
export function arrivedCard(j, { played, onReplay, onOpen, onClose }) {
  const fl = j.kind === "flight";
  const to = fl ? j.to : stopOf(j);
  const at = j.result.arrActual;
  const chip = delayChip(j.result.arrDelay);
  return h(
    "section",
    { class: `arrived ${fl ? "flight" : "train"}${played ? " settled" : ""}`, "aria-label": `Arrived in ${to.name}` },
    h("button", { type: "button", class: "arrived-main", on: { click: onOpen } },
      h("span", { class: "arrived-top", text: `${fl ? "Flight" : "Train"} ${fl ? flightNo(j.no) : j.no} · ${dayLabel(j.dep, j.depTz || IST)}` }),
      h("span", { class: "arrived-to", text: `Welcome to ${to.name.replace(/\s*\([^)]*\)\s*$/, "")}` }),
      h("span", { class: "arrived-at" }, `You got in at ${clock(at, j.arrTz || IST)}`, chip ? h("span", { class: `chip ${chip.cls}`, text: chip.text }) : null)
    ),
    h("span", { class: `arrived-mark stamp ${fl ? "flight" : "train"}`, vars: { "--tilt": stampTilt(to.code) } }, postmark({ code: to.code, kind: fl ? "flight" : "train", at })),
    h("div", { class: "arrived-acts" }, onReplay ? h("button", { type: "button", class: "ended-go", on: { click: onReplay } }, svg(icons.play), "Replay the trip") : null, h("button", { type: "button", class: "ended-skip", text: "Put away", on: { click: onClose } }))
  );
}
