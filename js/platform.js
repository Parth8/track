// What each platform's design does beyond its look (see platforms.css).
//   Android: a ripple spreads from where a finger lands on anything tappable.
//   iOS: the floating tab bar tucks in while you scroll down, and comes back when you scroll up.
import { prefersReducedMotion } from "./util.js";

const platform = document.documentElement.dataset.platform;

const RIPPLED = ".cta, .tab-ic, .x-row, .hu-row, .ms-tab, .omni-go, .x-go, .mode-card, .icon-btn, .jn-entry, .jn-entry-add, .home-jn, .look-pick button, .segmented button";

if (platform === "android") {
  document.addEventListener(
    "pointerdown",
    (e) => {
      if (prefersReducedMotion() || e.button) return;
      const el = e.target.closest(RIPPLED);
      if (!el) return;
      el.classList.add("rippled");
      const r = el.getBoundingClientRect();
      const size = Math.hypot(Math.max(e.clientX - r.left, r.right - e.clientX), Math.max(e.clientY - r.top, r.bottom - e.clientY)) * 2;
      const dot = document.createElement("span");
      dot.className = "ripple";
      dot.style.cssText = `width:${size}px;height:${size}px;left:${e.clientX - r.left - size / 2}px;top:${e.clientY - r.top - size / 2}px`;
      el.append(dot);
      dot.addEventListener("animationend", () => dot.remove(), { once: true });
    },
    { passive: true }
  );
}

if (platform === "ios") {
  let last = window.scrollY;
  let ticking = false;
  window.addEventListener(
    "scroll",
    () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        const y = window.scrollY;
        // Down past the first screenful: tuck in. Up, or back near the top: full size again.
        if (y > 120 && y > last + 6) document.body.classList.add("bar-min");
        else if (y < last - 6 || y < 60) document.body.classList.remove("bar-min");
        last = y;
        ticking = false;
      });
    },
    { passive: true }
  );
  document.getElementById("tabbar")?.addEventListener("pointerdown", () => document.body.classList.remove("bar-min"));
}
