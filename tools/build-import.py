#!/usr/bin/env python3
"""Builds data/import.json, what reading another app's trips needs (js/import-trips.js):
tz: each airport's time zone, "Zone": "AAABBB…" (timezonefinder, from OpenStreetMap's borders, ODbL)
airlines: three-letter airline codes to the two-letter ones Track uses; airports: four-letter codes to three
  (Wikidata, CC0: properties P229/P230 and P238/P239 as CSV, saved as al.csv and ap.csv)
  pip install timezonefinder; python3 tools/build-import.py al.csv ap.csv > data/import.json"""
import collections, csv, json, os, sys
from timezonefinder import TimezoneFinder

root = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "data")
geo = json.load(open(os.path.join(root, "airport-geo.json")))
finder, zones = TimezoneFinder(), collections.defaultdict(list)
for code, (lat, lon) in sorted(geo.items()):
    z = finder.timezone_at(lng=lon, lat=lat)
    if z:
        zones[z].append(code)
airlines = {}
for over in ("false", "true"):  # one that still flies first; the code of one that doesn't fills a gap
    for r in csv.DictReader(open(sys.argv[1])):
        if r["over"] == over and len(r["icao"]) == 3 and len(r["iata"]) == 2 and "argo" not in r["l"]:
            airlines.setdefault(r["icao"], r["iata"])
# Checked by hand: Wikidata lists an older holder of the code first, or none
airlines.update(THY="TK", TGW="TR", SDG="S5")
# Flights in Xinjiang are timed in Beijing time
zones["Asia/Shanghai"] += zones.pop("Asia/Urumqi", [])
airports = {}
for r in csv.DictReader(open(sys.argv[2])):
    if len(r["icao"]) == 4 and r["iata"] in geo:
        airports.setdefault(r["icao"], r["iata"])
# Codes that point to another continent there
for k in "BISU EGUD KGOV KNZC KODO KSPX MYEC WADE WAFN WAFS WAKL WAOU WIMO".split():
    airports.pop(k, None)
json.dump({"tz": {z: "".join(c) for z, c in sorted(zones.items())}, "airlines": dict(sorted(airlines.items())), "airports": dict(sorted(airports.items()))}, sys.stdout, separators=(",", ":"))
print(len(geo), sum(map(len, zones.values())), len(airlines), len(airports), file=sys.stderr)
