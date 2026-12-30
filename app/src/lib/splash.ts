import { prefersReducedMotion } from "~/util.js";
import { strip } from "./looks";

/** From its first move to the sweep that takes it away: a second for the tracks and the name, a beat to read it. */
const UP = 1350;

/** Plays the startup screen (index.html, js/mark.js) once the first screen is ready behind it, then takes it away. A tap skips it. */
export function splash() {
  const root = document.documentElement;
  const el = document.getElementById("splash");
  if (!el || "opened" in root.dataset) return el?.remove();
  try {
    sessionStorage.setItem("opened", "1");
  } catch {
    /* it shows again on a reload */
  }
  const tell = () => document.dispatchEvent(new Event("covered"));
  let done = false;
  const away = () => {
    if (done) return;
    done = true;
    delete root.dataset.covered;
    tell();
    strip();
    el.classList.add("out");
    setTimeout(() => el.remove(), 660);
  };
  el.addEventListener("pointerdown", away);
  // Timed from when it starts, not from when Track was opened: loading never eats into it
  const go = () => requestAnimationFrame(() => {
    if (done) return;
    root.dataset.covered = ""; // what's behind it rests, so this runs smoothly
    tell();
    el.classList.add("go");
    setTimeout(away, prefersReducedMotion() ? 1200 : UP);
  });
  "requestIdleCallback" in window ? requestIdleCallback(go, { timeout: 600 }) : setTimeout(go, 250);
}
