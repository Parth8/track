"""Airline logos and names: icons/airlines/<code>.webp, data/airlines.json and js/airline-codes.js.

  python3 tools/build-airline-logos.py <folder with l/<code>.png and ok.json>

The pictures are Travelpayouts' square airline set (pics.avs.io/al_square). ok.json is code -> name for
codes where two independent airline lists agree who the airline is (Travelpayouts, Kiwi, Wikidata,
OpenFlights). Every logo was then checked by eye against its name, December 2026. 2R, 5K, DI and S5 are from the airlines'
own sites. The logos are
their airlines' trademarks, used only to say which airline a flight is.
"""
import json, os, re, sys
from PIL import Image

SRC = sys.argv[1]
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
# The picture is another company's, or it isn't an airline (booking systems): the plane icon shows
WRONG = "CS C8 DN ZU GI ST KK KF CD H3 YS UW ZV ZT 1A 1L 1R 1S 1U A1 X1 9X 4J MZ NE TZ AL I3 7Z 9A LF I9 QD RT".split()
SAME = {"9W": "QJ", "I5": "AK"}  # Jet Airways' own mark; AirAsia India flew under AirAsia's
NAMES = {"6E": "IndiGo", "AI": "Air India", "IX": "Air India Express", "UK": "Vistara", "SG": "SpiceJet", "QP": "Akasa Air", "G8": "Go First", "I5": "AirAsia India", "9W": "Jet Airways", "S5": "Star Air", "9I": "Alliance Air", "I7": "IndiaOne Air", "S2": "JetLite", "EY": "Etihad", "FZ": "flydubai", "SV": "Saudia", "GF": "Gulf Air", "TG": "Thai Airways", "SK": "SAS", "KL": "KLM", "LO": "LOT", "LX": "SWISS", "OS": "Austrian", "TP": "TAP Air Portugal", "UA": "United", "AA": "American Airlines", "DL": "Delta", "WN": "Southwest", "B6": "JetBlue", "VA": "Virgin Australia", "VS": "Virgin Atlantic", "NH": "ANA", "PK": "PIA", "PS": "Ukraine International", "SU": "Aeroflot", "IB": "Iberia", "BI": "Royal Brunei", "CU": "Cubana", "LA": "LATAM", "AM": "Aeromexico", "MS": "EgyptAir", "LY": "El Al", "G3": "GOL", "BG": "Biman Bangladesh", "2R": "Sunlight Air", "DI": "Marabu", "5K": "Hi Fly", "5H": "Fly540", "5U": "TAG Airlines", "BM": "flybmi", "DC": "Braathens Regional", "HE": "LGW", "IG": "Air Italy", "IS": "Sepehran Airlines", "JN": "Joon", "N7": "Norra", "NA": "Nesma Airlines", "U7": "Tashkent Air", "UH": "Silk Avia", "0S": "Sunday Airlines", "0H": "Uzbekistan Express", "ZX": "Air Canada Express"}

names = {**json.load(open(f"{SRC}/ok.json")), **NAMES}
names = {c: n for c, n in sorted(names.items()) if c not in {"1A", "1L", "1R", "1S", "1U", "A1", "X1"}}
out = f"{ROOT}/app/public/icons/airlines"
os.makedirs(out, exist_ok=True)
have = []
for c in names:
    f = f"{SRC}/l/{SAME.get(c, c)}.png"
    if c in WRONG or not os.path.exists(f):
        continue
    im = Image.open(f).convert("RGBA")
    flat = Image.new("RGBA", im.size, (255, 255, 255, 255))
    flat.alpha_composite(im)
    flat.convert("RGB").resize((132, 132), Image.LANCZOS).save(f"{out}/{c}.webp", quality=86, method=6)
    have.append(c)
json.dump(names, open(f"{ROOT}/data/airlines.json", "w"), ensure_ascii=False, separators=(",", ":"))
open(f"{ROOT}/js/airline-codes.js", "w").write("// Built by tools/build-airline-logos.py: the airlines with a logo in icons/airlines, two letters each.\nexport default \"" + "".join(have) + "\";\n")
print(len(names), "names,", len(have), "logos,", sum(os.path.getsize(f"{out}/{f}") for f in os.listdir(out)) // 1024, "KB")
