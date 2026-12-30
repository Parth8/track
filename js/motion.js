// Movement that belongs to every screen, in one place, so no screen has to ask for it:
// - the highlight under a choice slides to the one you pick
// - a time, count or delay that changes while you look rolls to its new value
// - a card that scrolls up into view settles into place, and its chart draws itself then
// Nothing is ever hidden while it waits, and with reduced motion none of this runs.

import { prefersReducedMotion } from "./util.js";

const OUT = "cubic-bezier(0.32, 0.72, 0, 1)"; // --ease-out
const CHOICE = ".segmented, .by-toggle, #mode-switch, .tabbar";
const VALUE = ".tn, .hj-count, .chip";
const CARD = ".card, .insight, .kn-card, .st-card, .st-map-card, .x-card, .jcard, .stamps";

/** The part of a choice that carries the fill: the button, or its icon's pill. */
function filled(el) {
  for (const x of [el, el.querySelector(".tab-ic")]) {
    if (!x) continue;
    x.getAnimations().forEach((a) => a.constructor.name === "CSSTransition" && a.finish()); // what it will look like, not half way
    const s = getComputedStyle(x);
    if (!/^(transparent|rgba\(.*, 0\))$/.test(s.backgroundColor)) return { x, s };
  }
  return null;
}

function slide(from, to) {
  const box = to.closest(CHOICE);
  const on = filled(to);
  if (!box || !on || from.closest(CHOICE) !== box) return;
  const was = (on.x === to ? from : from.querySelector(".tab-ic"))?.getBoundingClientRect();
  const now = on.x.getBoundingClientRect();
  const host = box.getBoundingClientRect();
  if (!was?.width || !now.width) return;
  const g = document.createElement("i");
  g.setAttribute("aria-hidden", "true");
  Object.assign(g.style, { position: "absolute", zIndex: "-1", margin: "0", pointerEvents: "none", left: `${now.left - host.left - box.clientLeft + box.scrollLeft}px`, top: `${now.top - host.top - box.clientTop}px`, width: `${now.width}px`, height: `${now.height}px`, background: on.s.backgroundColor, borderRadius: on.s.borderRadius, boxShadow: on.s.boxShadow });
  const place = getComputedStyle(box).position;
  if (place === "static") box.style.position = "relative";
  box.style.isolation = "isolate";
  box.append(g);
  const t = { duration: 280, easing: OUT };
  on.x.animate([{ backgroundColor: "transparent", boxShadow: "none" }, { backgroundColor: "transparent", boxShadow: "none" }], t);
  const end = () => (g.remove(), (box.style.isolation = ""), place === "static" && (box.style.position = ""));
  g.animate([{ transform: `translate(${was.left - now.left}px, ${was.top - now.top}px) scaleX(${was.width / now.width})` }, { transform: "none" }], t).finished.then(end, end);
}

export function installMotion() {
  if (prefersReducedMotion() || !Element.prototype.animate) return;
  let scrolled = 0;
  addEventListener("scroll", () => (scrolled = performance.now()), { passive: true, capture: true });
  const met = new WeakSet();
  const eye = new IntersectionObserver((list) => {
    for (const e of list) {
      if (!e.isIntersecting || met.has(e.target)) continue;
      met.add(e.target);
      eye.unobserve(e.target);
      if (performance.now() - scrolled > 400 || e.boundingClientRect.top < innerHeight / 2) continue; // it was simply there
      e.target.animate([{ transform: "translateY(28px) scale(0.98)" }, { transform: "none" }], { duration: 440, easing: OUT });
      for (const a of e.target.getAnimations({ subtree: true })) if (a.constructor.name === "CSSAnimation" && a.playState === "finished") a.play();
    }
  });
  const meet = (el) => el.matches(CARD) && !met.has(el) && eye.observe(el);
  document.querySelectorAll(CARD).forEach(meet);
  new MutationObserver((list) => {
    const lost = [];
    const won = [];
    const rolled = new Set();
    for (const m of list) {
      const el = m.target;
      if (m.type === "attributes") {
        const [was, is] = [m.oldValue, el.getAttribute(m.attributeName)].map((v) => v != null && v !== "false");
        if (was !== is && el.closest(CHOICE)) (is ? won : lost).push(el);
        continue;
      }
      for (const n of m.addedNodes) {
        if (n.nodeType !== 1) continue;
        meet(n);
        if (n.firstElementChild) n.querySelectorAll(CARD).forEach(meet);
      }
      if (m.removedNodes.length && m.addedNodes.length && el.matches(VALUE)) rolled.add(el);
    }
    for (const to of won) {
      const from = lost.find((x) => x.isConnected && x !== to && x.closest(CHOICE) === to.closest(CHOICE));
      if (from) slide(from, to);
    }
    for (const el of rolled) {
      // Counting up, playing back or typing has a movement of its own
      if (!el.isConnected || el.closest(".stage, [data-count], [data-flipping], .changed, [contenteditable]") || !el.offsetWidth) continue;
      el.animate([{ transform: "translateY(0.45em)", opacity: 0.2 }, { transform: "none", opacity: 1 }], { duration: 280, easing: OUT });
    }
  }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeOldValue: true, attributeFilter: ["aria-checked", "aria-current", "aria-selected"] });
}
