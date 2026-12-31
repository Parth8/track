// Builds data/station-geo.json: where each station in data/stations.json is, so a train trip is on the
// map from the day it's saved. From Wikidata (CC0), "Indian Railways station code" and its coordinates:
//   curl -H "Accept: text/csv" --data-urlencode 'query=SELECT ?c ?p ?l WHERE { ?i wdt:P5696 ?c; wdt:P625 ?p.
//     OPTIONAL { ?i rdfs:label ?l FILTER(lang(?l)="en") } }' https://query.wikidata.org/sparql > stations.csv
//   node tools/build-station-geo.mjs stations.csv > data/station-geo.json
// Each entry: "CODE": [latitude, longitude], to 3 decimals (about 100 m). A code whose name there is
// another place's is left out: no dot is better than one in the wrong town.

import { readFileSync } from "node:fs";

const rows = [...readFileSync(process.argv[2], "utf8").matchAll(/^([^,]+),Point\(([-\d.]+) ([-\d.]+)\),"?(.*?)"?\r?$/gm)].map(([, code, lon, lat, name]) => ({ code: code.trim().toUpperCase(), lat: +lat, lon: +lon, name }));
const flat = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/\([^)]*\)|railway|station|junction|\bjn\b|\bhalt\b|\bph\b|\bh\b|terminus|terminal|central|cantt?\.?|cantonment|\broad\b|\brd\b|\bcity\b/g, " ").replace(/[^a-z]/g, "").replace(/(.)\1+/g, "$1");
/** Two spellings of one name: the same letters in much the same order. */
export const alike = (a, b) => {
  [a, b] = [flat(a), flat(b)];
  if (!a || !b) return false;
  if (a.includes(b) || b.includes(a)) return true;
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let was = row[0];
    row[0] = i;
    for (let k = 1; k <= b.length; k++) [was, row[k]] = [row[k], Math.min(row[k] + 1, row[k - 1] + 1, was + (a[i - 1] === b[k - 1] ? 0 : 1))];
  }
  return row[b.length] / Math.max(a.length, b.length) <= 0.45;
};
/** Renamed, or written another way there: looked at by hand, and the same place. */
const SAME = new Set("GGN MSC CBDH SMVB NACC KOP SBBJ AWB SVM SSPN MASS HBD AYVN UMD ETK IDG BEPR TN BBDB GDBR UBL SPBK".split(" "));
/** New codes for old stations: the code each had before. */
const WAS = { VGLJ: "JHS", CPSN: "AWB", ASSH: "ASH", BRY: "BE", BNRS: "BSBS", TVCN: "KCVL", TVCS: "NEM", NDPM: "HBD", DRSV: "UMD", MCTM: "UHP", NITR: "ITR", SWDK: "SWDV", SION: "SIN" };
/** Checked by hand against a second list (DataMeet) and the stations next to them: Wikidata's was a namesake's, or none. */
const FIX = { HMPR: [25.722, 83.352], LMN: [26.05, 81.257], KZPR: [23.91, 88.188], KRBP: [25.906, 85.673], RGB: [28.298, 79.375], SRP: [22.754, 88.339], KGM: [29.267, 79.546] };
/** A namesake far away, and no right place known: better none than a wrong one. */
const NONE = ["CKNA", "GPLG", "KRTL"];
const inside = (r) => r.lat > 6 && r.lat < 37.5 && r.lon > 60 && r.lon < 98;
const by = new Map();
for (const r of rows.filter(inside)) by.set(r.code, [...(by.get(r.code) || []), r]);
const ours = new Set(JSON.parse(readFileSync(new URL("../data/stations.json", import.meta.url), "utf8")).map((r) => r[0]));
const out = {};
const odd = [];
const byName = [];
for (const [code, ...names] of JSON.parse(readFileSync(new URL("../data/stations.json", import.meta.url), "utf8"))) {
  const found = by.get(code) || by.get(WAS[code]);
  if (!found) {
    // No such code there: a station of exactly this name whose code we don't have either, if there's just one
    const one = names[0].length > 4 ? rows.filter((r) => inside(r) && !ours.has(r.code) && names.some((n) => flat(n).length > 3 && flat(n) === flat(r.name))) : [];
    if (one.length === 1) (out[code] = [Math.round(one[0].lat * 1000) / 1000, Math.round(one[0].lon * 1000) / 1000]), byName.push(`${code} ${names[0]} = ${one[0].code} ${one[0].name}`);
    continue;
  }
  const same = found.find((r) => !r.name || SAME.has(code) || WAS[code] || names.some((n) => alike(n, r.name)));
  same ? (out[code] = [Math.round(same.lat * 1000) / 1000, Math.round(same.lon * 1000) / 1000]) : odd.push(`${code} ${names[0]} ≠ ${found[0].name}`);
}
Object.assign(out, FIX);
for (const c of NONE) delete out[c];
console.error(`${Object.keys(out).length} placed; left out for their name: ${odd.length}\n${odd.join("\n")}\nby name: ${byName.length}\n${byName.join("\n")}`);
process.stdout.write(JSON.stringify(out));
