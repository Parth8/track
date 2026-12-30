// An airline's logo, wherever a flight is named: one square tile, the same shape at every size, with
// the plane icon in it when there's no logo we're sure of. The pictures are on trackapp.dev itself
// (tools/build-airline-logos.py), so they show offline and nobody else learns which flight it is.

import { h, svg } from "./util.js";
import { icons } from "./icons.js";
import codes from "./airline-codes.js";

const known = new Set(codes.match(/../g));
/** "6E 2131", "6E2131" or "6E" → "6E". */
export const carrierOf = (no) => String(no || "").replace(/\s+/g, "").slice(0, 2).toUpperCase();

let names = null;
let load = null;
/** Airline names by code, for a flight too old to look up. */
export const loadAirlines = () =>
  (load ||= fetch(new URL("../data/airlines.json", import.meta.url))
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`airlines ${r.status}`))))
    .then((d) => (names = d))
    .catch(() => ((load = null), {})));
export const airlineName = (code, day = "") => formerly(code, day) || names?.[code] || "";

// Codes that have changed hands: who had them up to the day given (old boarding passes). No logo for these.
const FORMER = {
  IT: ["2012-12-31", "Kingfisher Airlines"], IC: ["2011-02-26", "Indian Airlines"], DN: ["2008-08-28", "Air Deccan"], S2: ["2007-04-15", "Air Sahara"], CD: ["2011-12-31", "Alliance Air"], "2T": ["2022-12-31", "TruJet"],
  CO: ["2012-03-02", "Continental Airlines"], US: ["2015-10-16", "US Airways"], AB: ["2017-10-27", "Air Berlin"], AZ: ["2021-10-14", "Alitalia"], TZ: ["2017-07-24", "Scoot"], TR: ["2017-07-24", "Tigerair"], KA: ["2020-10-20", "Cathay Dragon"],
  FL: ["2014-12-28", "AirTran Airways"], DJ: ["2011-12-07", "Virgin Blue"], IG: ["2018-02-28", "Meridiana"],
};
const formerly = (code, day) => (day && FORMER[code] && day <= FORMER[code][0] ? FORMER[code][1] : "");

/** Its logo on our own site, or null when there's none we're sure of (or the code belonged to someone else that day). */
export const airlineLogo = (no, day = "") => ((code) => (known.has(code) && !formerly(code, day) ? `icons/airlines/${code}.webp` : null))(carrierOf(no));

/** The tile. size: "s" (20px, in a line of text), "m" (28px) or "l" (40px, on a pass). Always beside the airline's name. day: when it flew, as codes change hands. */
export function airlineMark(no, size = "s", day = "") {
  const code = carrierOf(no);
  const plane = () => svg(icons.plane);
  const tile = h("span", { class: `al-mark al-${size}`, "aria-hidden": "true" });
  if (!known.has(code) || formerly(code, day)) return tile.classList.add("none"), tile.append(plane()), tile;
  const img = h("img", { src: `icons/airlines/${code}.webp`, alt: "", width: "132", height: "132", decoding: "async" });
  img.addEventListener("error", () => (tile.classList.add("none"), img.replaceWith(plane())), { once: true });
  tile.append(img);
  return tile;
}
