// Demo for js/plan-map.js (tools/ isn't deployed). ?theme=light|dark|auto picks the palette.
import { drawPlanMap } from "../js/plan-map.js";

const theme = new URLSearchParams(location.search).get("theme");
if (theme === "light" || theme === "dark" || theme === "auto") document.documentElement.dataset.theme = theme;

const log = document.getElementById("log");
const said = (text) => (log.textContent = text);

const place = (name, lat, lon, approx = false) => ({ name, lat, lon, approx });

const journeys = {
  city: {
    legs: [
      { id: "c1", mode: "car", from: place("Home, Whitefield", 12.9698, 77.75, true), to: place("Baiyappanahalli", 12.9907, 77.6525), label: "Cab · 8:10 AM", state: "done" },
      { id: "c2", mode: "metro", from: place("Baiyappanahalli", 12.9907, 77.6525), to: place("Vidhana Soudha", 12.9797, 77.5913), label: "Purple line · 8:42 AM", state: "now" },
    ],
    me: { lat: 12.9862, lon: 77.6275, accuracy: 120 },
  },
  india: {
    legs: [
      { id: "t1", mode: "train", from: place("Kacheguda", 17.3893, 78.5005), to: place("Yesvantpur", 13.0237, 77.5502), label: "20703 · 5:45 AM", state: "next" },
      { id: "f1", mode: "flight", from: place("Bengaluru BLR", 13.1986, 77.7066), to: place("Delhi DEL", 28.5562, 77.1), label: "6E 2131 · 4:30 PM", state: "later" },
    ],
  },
  world: {
    legs: [
      { id: "f2", mode: "flight", from: place("Delhi DEL", 28.5562, 77.1), to: place("Dubai DXB", 25.2532, 55.3657), label: "EK 511 · 10:25 AM", state: "done" },
      { id: "f3", mode: "flight", from: place("Dubai DXB", 25.2532, 55.3657), to: place("London LHR", 51.47, -0.4543), label: "EK 1 · 2:40 PM", state: "now" },
    ],
  },
};

window.maps = {};
window.events = [];
for (const [id, j] of Object.entries(journeys)) {
  const map = drawPlanMap(document.getElementById(id), {
    legs: j.legs,
    me: j.me || null,
    follow: false,
    onPill: (legId) => {
      window.events.push(["pill", id, legId]);
      const leg = j.legs.find((l) => l.id === legId);
      said(`Tapped ${leg.label}`);
    },
    onMove: () => window.events.push(["move", id]),
  });
  window.maps[id] = map;
}
