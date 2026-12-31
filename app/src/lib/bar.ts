/**
 * The phone's own bar (the clock, the notch, a camera hole) is painted by the phone, in one flat colour we
 * give it. It gets the colour at the top of what's on screen, so the sky goes on up behind it: never a strip
 * of its own. Android and older iPhones read it from theme-color, newer iPhones from the page's background.
 */
const root = document.documentElement;
const dot = Object.assign(document.createElement("canvas"), { width: 1, height: 1 }).getContext("2d", { willReadFrequently: true });
/** Any CSS colours, one over another, as #rrggbb: the bar takes nothing fancier. */
function flat(...colors: string[]) {
  if (!dot) return "";
  for (const c of colors) ((dot.fillStyle = c), dot.fillRect(0, 0, 1, 1));
  return `#${[...dot.getImageData(0, 0, 1, 1).data.slice(0, 3)].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}
const read = (el: Element, name: string) => getComputedStyle(el).getPropertyValue(name).trim();

/** How far down the page it is, in a few steps: the bar needn't follow every pixel. */
const STOPS = [16, 44, 76, 108, 136];
const zoneAt = () => STOPS.filter((s) => scrollY >= s).length;

function top() {
  const paper = read(root, "--background");
  // A screen of its own over everything: its ground
  const full = [...document.querySelectorAll('[data-full][data-state="open"]')].at(-1);
  if (full) {
    for (const el of [full.firstElementChild?.nextElementSibling, full]) {
      const c = el && getComputedStyle(el).backgroundColor;
      if (c && !/^(transparent|rgba\(0, 0, 0, 0\))$/.test(c)) return flat(paper, c);
    }
    return flat("#04060d");
  }
  const sky = document.querySelector("#root .scene-top");
  const wash = document.querySelector("#root .scene-wash");
  const page = wash ? read(wash, "--sc-page") : paper;
  const veil = document.querySelector('[data-slot$="-overlay"][data-state="open"]') ? ["rgb(0 0 0 / 50%)"] : []; // a sheet dims the page: the bar with it
  if (!sky) return flat(paper, page, ...(wash ? [`color-mix(in oklab, ${paper} 70%, transparent)`] : []), ...veil); // under a header of glass
  // The sky's own shade at that height, then the page's
  const z = zoneAt();
  if (z === STOPS.length) return flat(paper, page, ...veil);
  const k = Math.min(100, Math.round(((z ? (STOPS[z - 1] + STOPS[z]) / 2 : 0) / (sky.clientHeight * 0.85)) * 100));
  return flat(paper, `color-mix(in srgb, ${read(sky, "--sc-sky-b")} ${k}%, ${read(sky, "--sc-sky-a")})`, ...veil);
}

let was = "";
let due = 0;
function paint() {
  due = 0;
  if (document.getElementById("splash") && !("opened" in root.dataset) && !document.querySelector("#splash.out")) return; // the startup screen has its own (theme.js)
  const c = top();
  if (!c || c === was) return;
  was = c;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", c);
  root.style.backgroundColor = document.body.style.backgroundColor = c;
}
/** Look again, once, before the next frame. */
export const tint = () => void (due ||= requestAnimationFrame(paint));

let zone = 0;
addEventListener("scroll", () => {
  const z = zoneAt();
  if (z !== zone) ((zone = z), tint());
}, { passive: true });
document.addEventListener("covered", tint);
