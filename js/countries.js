// Each country's flag and the ink its stamps are in. An ink is a hue, near the flag's own colour where that's
// free, and no two of the countries people go to most share one.

import { airportByCode } from "./airports.js";

/** Hues in degrees (OKLCH). */
export const INKS = {
  CH: 4, AT: 9, JP: 14, CA: 19, DK: 24, SG: 29, PL: 34, TR: 39, ES: 44, IN: 52, VN: 58, LK: 64, NL: 70, DE: 78, UG: 84, BE: 90, MY: 97, CO: 104, AU: 111, PT: 118, BR: 125, IT: 132, IE: 138, MX: 143, PK: 148, BD: 153,
  AE: 158, SA: 163, KE: 168, ZA: 174, OM: 180, MU: 186, NZ: 192, MO: 197, AR: 202, KW: 207, SE: 213, IL: 219, GR: 225, FI: 231, KZ: 236, KR: 241, IS: 246, FR: 252, GB: 259, US: 266, RU: 272, NO: 278, EE: 284, PH: 290, TH: 296, KH: 302,
  MV: 308, HK: 314, TW: 320, NP: 327, BT: 333, QA: 339, BH: 345, ID: 350, CN: 355, EG: 359,
};
/** → { h, quiet }. A country not above gets a hue of its own by its letters, in a quieter ink. */
export function inkOf(cc) {
  if (INKS[cc] != null) return { h: INKS[cc], quiet: false };
  const n = [...String(cc || "")].reduce((s, c) => s * 26 + c.charCodeAt(0) - 65, 0);
  return { h: Math.round((n * 137.508) % 360), quiet: true };
}
/** "IN" → 🇮🇳 */
export const flagOf = (cc) => (/^[A-Z]{2}$/.test(cc || "") ? String.fromCodePoint(...[...cc].map((c) => 0x1f1a5 + c.charCodeAt(0))) : "");

/** Where a place is: { cc, country }. Every station Track knows is India's; an airport's needs the list loaded (airports.js). */
export function countryOf(kind, code) {
  if (kind === "train") return { cc: "IN", country: "India" };
  const a = airportByCode(code);
  return a ? { cc: a.cc, country: a.country } : { cc: "", country: "Elsewhere" };
}
/** Places by country, the most stamped first, then by name: [{ cc, country, places }], each its newest place first. */
export function byCountry(places) {
  const all = new Map();
  for (const p of places) {
    const c = countryOf(p.kind, p.code);
    const k = c.cc || c.country;
    if (!all.has(k)) all.set(k, { ...c, places: [] });
    all.get(k).places.push(p);
  }
  for (const c of all.values()) c.places.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  return [...all.values()].sort((a, b) => b.places.length - a.places.length || a.country.localeCompare(b.country));
}
