#!/usr/bin/env python3
"""Builds data/window.json: what passes outside a train's or a plane's window. From Natural Earth 1:10m
(public domain): populated places, river centre lines, lakes and named peaks.
  for f in cultural/ne_10m_populated_places_simple physical/ne_10m_rivers_lake_centerlines \
           physical/ne_10m_geography_regions_elevation_points physical/ne_10m_lakes; do
    curl -O https://naciscdn.org/naturalearth/10m/$f.zip; done; unzip each into a folder of its own name
  pip install pyshp; python3 tools/build-window.py FOLDER > data/window.json
cities [name, lat, lon, thousands of people], peaks [name, lat, lon, metres], lakes [name, lat, lon],
rivers [name, [lon, lat, then steps, in hundredths of a degree]]."""
import json, sys
import shapefile

D = sys.argv[1]
read = lambda n: shapefile.Reader(f"{D}/{n}/{n}.shp", encoding="utf-8").iterShapeRecords()
r2 = lambda v: round(v, 2)

def thin(pts, tol):
    """Douglas-Peucker, without recursion."""
    keep, todo = {0, len(pts) - 1}, [(0, len(pts) - 1)]
    while todo:
        a, b = todo.pop()
        (x1, y1), (x2, y2) = pts[a], pts[b]
        dx, dy = x2 - x1, y2 - y1
        n = dx * dx + dy * dy
        best, at = tol, None
        for i in range(a + 1, b):
            x, y = pts[i]
            t = max(0, min(1, ((x - x1) * dx + (y - y1) * dy) / n)) if n else 0
            d = ((x - x1 - t * dx) ** 2 + (y - y1 - t * dy) ** 2) ** 0.5
            if d > best:
                best, at = d, i
        if at is not None:
            keep.add(at)
            todo += [(a, at), (at, b)]
    return [pts[i] for i in sorted(keep)]

cities = []
for s in read("ne_10m_populated_places_simple"):
    r = s.record.as_dict()
    if r["name"] and r["pop_max"] >= 20000 and "research" not in r["featurecla"].lower():
        cities.append([r["name"], r2(r["latitude"]), r2(r["longitude"]), round(r["pop_max"] / 1000)])
# Indian cities by today's names; Amaravati's figure there is its whole region's, not the town's
NOW = {"Allahabad": "Prayagraj", "Sholapur": "Solapur", "Haora": "Howrah", "Jullundur": "Jalandhar", "Nasik": "Nashik", "Simla": "Shimla", "Gurgaon": "Gurugram", "Faizabad": "Ayodhya", "Ahmednagar": "Ahilyanagar", "Vishakhapatnam": "Visakhapatnam"}
for c in cities:
    if 6 < c[1] < 36 and 68 < c[2] < 98:
        c[0] = NOW.get(c[0], c[0])
    if c[0] == "Amaravati" and c[3] > 1000:
        c[3] = 100
peaks = []
for s in read("ne_10m_geography_regions_elevation_points"):
    r = s.record.as_dict()
    if (r["name_en"] or r["name"]) and r["featurecla"] == "mountain" and r["elevation"] > 0:
        peaks.append([r["name_en"] or r["name"], r2(r["lat_y"]), r2(r["long_x"]), round(r["elevation"])])
for p in peaks:
    if p[0] == "Mount Everest":
        p[3] = 8849  # the survey of 2020
lakes = []
for s in read("ne_10m_lakes"):
    r = s.record.as_dict()
    if (r["name_en"] or r["name"]) and r["scalerank"] <= 7:
        b = s.shape.bbox
        lakes.append([r["name_en"] or r["name"], r2((b[1] + b[3]) / 2), r2((b[0] + b[2]) / 2)])
rivers = []
for s in read("ne_10m_rivers_lake_centerlines"):
    r = s.record.as_dict()
    name = r["name_en"] or r["name"]
    if not name or r["scalerank"] > 9:
        continue
    parts = list(s.shape.parts) + [len(s.shape.points)]
    for a, b in zip(parts, parts[1:]):
        pts = [(round(x * 100), round(y * 100)) for x, y in thin(s.shape.points[a:b], 0.012)]
        if len(pts) < 2:
            continue
        out = [*pts[0]]
        for (x1, y1), (x2, y2) in zip(pts, pts[1:]):
            if (x1, y1) != (x2, y2):
                out += [x2 - x1, y2 - y1]
        if len(out) > 2:
            rivers.append([name, out])
json.dump({"cities": cities, "peaks": peaks, "lakes": lakes, "rivers": rivers}, sys.stdout, ensure_ascii=False, separators=(",", ":"))
print(len(cities), len(peaks), len(lakes), len(rivers), file=sys.stderr)
