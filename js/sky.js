// The sky on your pass: what it's like now where you're going. Day, dusk or night from the sun's
// real position there; cloud, rain, snow or fog from the weather service. Drawn in the palette,
// faint, behind the words; the line under the pass says it in words.

import { h, svg } from "./util.js";
import { icons } from "./icons.js";
import { sunAt } from "./sun.js";
import { arrivalWeather } from "./know.js";
import { tripEnds } from "./places.js";

/** "day", "dusk" (the sun within 6 degrees of the horizon) or "night". */
export const lightAt = (ms, lat, lon) => ((alt) => (alt > 6 ? "day" : alt > -6 ? "dusk" : "night"))(sunAt(ms, lat, lon).alt);
/** Which of the drawn skies a weather label belongs to, or null for a clear one. */
export const airOf = (label = "") => (/snow/i.test(label) ? "snow" : /rain|drizzle|shower|thunder|storm/i.test(label) ? "rain" : /fog|mist|haze/i.test(label) ? "fog" : /cloud|overcast/i.test(label) ? "cloud" : null);

/** Paint it on a drawn pass, and say it under it. Quietly nothing when the place isn't known. */
export async function paintSky(pass, line, j, name) {
  const { to } = await tripEnds(j);
  if (!to || !pass?.isConnected) return;
  const now = Date.now();
  const light = lightAt(now, to[1], to[0]);
  const sky = h("span", { class: `hj-sky ${light}`, "aria-hidden": "true" }, h("i", { class: "sk-orb" }), h("i", { class: "sk-far" }), h("i", { class: "sk-near" }));
  pass.prepend(sky);
  const w = await arrivalWeather(to[1], to[0], new Date(now).toISOString()).catch(() => null);
  if (!w || !sky.isConnected) return;
  const air = airOf(w.label);
  if (air) sky.classList.add(air);
  line.replaceChildren(svg(w.icon || icons.cloud), h("span", { text: `${name} now: ${w.temp}°C, ${w.label}` }));
  line.hidden = false;
}

/** The foil on a pass: a mouse tips the pass towards it; a tilted phone (where it says so freely) moves the shine. */
let foil = null;
export function bindFoil(hero) {
  foil = hero;
  hero.querySelector(".hj-pass")?.append(h("span", { class: "hj-foil", "aria-hidden": "true" }));
  hero.addEventListener("pointermove", (e) => {
    if (e.pointerType !== "mouse") return;
    const r = hero.getBoundingClientRect();
    shine(hero, (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height, true);
  });
  hero.addEventListener("pointerleave", () => ["--x", "--y", "--a", "--b"].forEach((k) => hero.style.removeProperty(k)));
}
function shine(el, x, y, tip = false) {
  const c = (v) => Math.max(0, Math.min(1, v));
  el.style.setProperty("--x", `${c(x) * 100}%`);
  el.style.setProperty("--y", `${c(y) * 100}%`);
  if (tip) (el.style.setProperty("--a", `${(0.5 - c(y)) * 5}deg`), el.style.setProperty("--b", `${(c(x) - 0.5) * 6}deg`));
}
// iPhones ask permission for this with a dialog of their own: not worth one, so there the shine
// passes once when the pass appears
if (typeof window !== "undefined" && window.DeviceOrientationEvent && typeof window.DeviceOrientationEvent.requestPermission !== "function")
  addEventListener("deviceorientation", (e) => foil?.isConnected && !document.hidden && Number.isFinite(e.gamma) && e.gamma !== null && shine(foil, 0.5 + e.gamma / 60, 0.5 + ((e.beta ?? 45) - 45) / 60));
