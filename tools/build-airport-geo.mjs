// Builds data/airport-geo.json: where each airport in data/airports.json is, for the journey
// planner's map (which has to work with no signal). From OurAirports (public domain):
//   curl -O https://davidmegginson.github.io/ourairports-data/airports.csv
//   node tools/build-airport-geo.mjs airports.csv > data/airport-geo.json
// Each entry: "CODE": [latitude, longitude], to 3 decimals (about 100 m).

import { readFileSync } from "node:fs";

const csv = readFileSync(process.argv[2], "utf8");
const lines = csv.split("\n");
const head = lines[0].split(",").map((s) => s.replace(/"/g, ""));
const col = (n) => head.indexOf(n);
const [iLat, iLon, iIata] = [col("latitude_deg"), col("longitude_deg"), col("iata_code")];
const known = new Set(JSON.parse(readFileSync(new URL("../data/airports.json", import.meta.url), "utf8")).airports.map((a) => a[0]));
const out = {};
for (const line of lines.slice(1)) {
  // simple fields only up to iata_code; names with commas are quoted, so split carefully
  const f = [];
  let cur = "";
  let q = false;
  for (const ch of line) {
    if (ch === '"') q = !q;
    else if (ch === "," && !q) (f.push(cur), (cur = ""));
    else cur += ch;
  }
  f.push(cur);
  const code = f[iIata];
  if (!code || !known.has(code) || out[code]) continue;
  const lat = Number(f[iLat]);
  const lon = Number(f[iLon]);
  if (Number.isFinite(lat) && Number.isFinite(lon)) out[code] = [Math.round(lat * 1000) / 1000, Math.round(lon * 1000) / 1000];
}
process.stdout.write(JSON.stringify(out));
