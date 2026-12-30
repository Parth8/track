import { prefersReducedMotion } from "~/util.js";
import { strip } from "./looks";

/** Takes the startup screen away (index.html, js/mark.js) once its word is written and the first screen is there behind it. A tap skips it. */
export function splash() {
  const el = document.getElementById("splash");
  if (!el || "opened" in document.documentElement.dataset) return el?.remove();
  try {
    sessionStorage.setItem("opened", "1");
  } catch {
    /* it shows again on a reload */
  }
  let done = false;
  const away = () => {
    if (done) return;
    done = true;
    el.classList.add("out");
    strip();
    setTimeout(() => el.remove(), 420);
  };
  el.addEventListener("pointerdown", away);
  // (performance.now is since the page was asked for: a slow start isn't made slower)
  const wait = Math.max(0, (prefersReducedMotion() ? 600 : 1450) - performance.now());
  setTimeout(() => requestAnimationFrame(() => requestAnimationFrame(away)), wait);
}
