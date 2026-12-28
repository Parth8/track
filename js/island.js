// The live island: a capsule at the top of the screen, like the Dynamic Island.
//
// Two ways it shows:
//  - "scroll": on a journey's own status screen, once the big status card scrolls away.
//  - "pinned": on every screen, for the journey you pinned, even after closing and reopening.
// It grows out of a small pill when it appears, resizes smoothly as its content changes, and
// updates its parts in place so changes crossfade instead of flickering.
//
// Content is plain data (so a pinned journey can be saved on the device):
//   { mode: "train" | "flight", top, main: [segment], chip: { cls, text }, detail: [text],
//     progress, live, spoken, updatedAt }
// where a segment is { text } | { strong } | { left: when, long } (counts down by itself) | { soft } | { time, tz, shift, soft }.

import { h, svg, ago, leftText, timeNode, prefersReducedMotion } from "./util.js";
import { icons } from "./icons.js";

const EASE = "cubic-bezier(0.32, 0.72, 0, 1)"; // the curve iOS uses for its own sheets and islands
const RING = 2 * Math.PI * 20; // circumference of the progress ring (r = 20)
const NS = "http://www.w3.org/2000/svg";

export function createIsland({ onOpen, onPin } = {}) {
  // Built once; later updates change these parts in place.
  const ringTrack = document.createElementNS(NS, "circle");
  const ringBar = document.createElementNS(NS, "circle");
  for (const c of [ringTrack, ringBar]) {
    c.setAttribute("cx", "22");
    c.setAttribute("cy", "22");
    c.setAttribute("r", "20");
  }
  ringTrack.setAttribute("class", "isl-ring-track");
  ringBar.setAttribute("class", "isl-ring-bar");
  ringBar.style.strokeDasharray = `${RING}`;
  ringBar.style.strokeDashoffset = `${RING}`;
  const ring = document.createElementNS(NS, "svg");
  ring.setAttribute("class", "isl-ring");
  ring.setAttribute("viewBox", "0 0 44 44");
  ring.setAttribute("aria-hidden", "true");
  ring.append(ringTrack, ringBar);

  const glyph = h("span", { class: "isl-glyph" });
  // The live dot rides the ring: it sits at the end of the progress arc, where the trip is now
  const orbit = h("span", { class: "isl-orbit", "aria-hidden": "true" }, h("i", { class: "isl-live" }));
  const icon = h("span", { class: "isl-icon" }, ring, glyph, orbit);
  const top = h("span", { class: "isl-top" });
  const mainLine = h("span", { class: "isl-main" });
  const chip = h("span", { class: "isl-chip" });
  const detail = h("span", { class: "isl-detail" });
  const main = h("button", { type: "button", class: "isl-open" }, h("span", { class: "isl-row" }, icon, h("span", { class: "isl-text" }, top, mainLine), chip), detail);
  const pin = h("button", { type: "button", class: "isl-pin", "aria-pressed": "false", "aria-label": "Pin to the top" }, svg(icons.pushpin));
  const el = h("div", { class: "island", "aria-hidden": "true" }, main, pin);
  el.inert = true; // hidden: nothing in it can be reached by Tab or a screen reader until it shows
  let mode = "off"; // off | scroll | pinned
  // One rule on every screen: the island is a compact pill; a tap opens it over the page (the
  // page underneath doesn't move, as with the iPhone's own island); any scroll, swipe or tap
  // elsewhere tucks it away again. On the island itself, a swipe up tucks, a swipe down opens.
  let mini = true;
  let compactH = 0; // the pill's height: the room pages keep for it, open or not
  let quietUntil = 0; // just opened by a tap: the scroll that's still settling doesn't count
  const applyMini = () => el.classList.toggle("mini", mini);
  applyMini();
  function setMini(on, animate = true) {
    if (on === mini) return;
    const from = el.getBoundingClientRect();
    mini = on;
    applyMini();
    const to = el.getBoundingClientRect();
    measure();
    if (animate && visible && !prefersReducedMotion())
      el.animate([{ width: `${from.width}px`, height: `${from.height}px` }, { width: `${to.width}px`, height: `${to.height}px` }], { duration: 420, easing: EASE });
    main.setAttribute("aria-expanded", String(!on));
    if (!on) quietUntil = Date.now() + 700;
  }
  const tuckAway = () => visible && !mini && Date.now() > quietUntil && setMini(true);
  // A tap anywhere else tucks it away too
  document.addEventListener("click", (e) => !el.contains(e.target) && visible && !mini && setMini(true), true);
  // Scrolling the page, or a swipe anywhere else (a pass flipping, a list, a sheet)
  let lastY = window.scrollY;
  window.addEventListener(
    "scroll",
    () => {
      if (Math.abs(window.scrollY - lastY) > 12) tuckAway();
      lastY = window.scrollY;
    },
    { passive: true }
  );
  // A list or panel that scrolls on its own (Ask's answers, a sheet) counts too
  document.addEventListener("scroll", (e) => e.target !== document && !el.contains(e.target) && tuckAway(), { passive: true, capture: true });
  // A mouse wheel or trackpad, even where nothing moves
  document.addEventListener("wheel", (e) => !el.contains(e.target) && Math.abs(e.deltaY) > 12 && tuckAway(), { passive: true });
  let ty = null;
  document.addEventListener("touchstart", (e) => (ty = el.contains(e.target) ? null : [e.touches[0].clientX, e.touches[0].clientY]), { passive: true });
  document.addEventListener(
    "touchmove",
    (e) => {
      if (!ty) return;
      if (Math.hypot(e.touches[0].clientX - ty[0], e.touches[0].clientY - ty[1]) > 10) (tuckAway(), (ty = null));
    },
    { passive: true, capture: true }
  );
  // On the island itself: up tucks it away, down opens it
  let sy = null;
  let swiped = false;
  el.addEventListener("touchstart", (e) => ((sy = e.touches[0].clientY), (swiped = false)), { passive: true });
  el.addEventListener(
    "touchmove",
    (e) => {
      if (sy == null) return;
      const dy = e.touches[0].clientY - sy;
      if (Math.abs(dy) > 6) e.preventDefault(); // the swipe is the island's, not the page's
      if (dy < -22 && !mini) (setMini(true), (swiped = true), (sy = null));
      else if (dy > 22 && mini) (setMini(false), (swiped = true), (sy = null));
    },
    { passive: false }
  );
  el.addEventListener("touchend", () => (sy = null), { passive: true });
  main.addEventListener("click", (e) => {
    if (swiped) return void (swiped = false);
    if (mini) return setMini(false); // small: a tap brings it back
    onOpen?.(mode);
  });
  pin.addEventListener("click", () => onPin?.(mode));
  document.body.append(el);

  let visible = false;
  let io = null;
  let last = "";
  let data = null;
  let glyphMode = "";

  const segment = (s) => {
    if (s.time) {
      const t = timeNode(s.time, s.tz, { shift: s.shift || 0 });
      if (s.approx) t.prepend(h("span", { class: "t-approx", "aria-label": "around", text: "~" })); // an expected time
      return s.soft ? h("span", { class: "isl-when" }, t) : t;
    }
    if (s.left) return h("b", { "data-left": "", text: leftText(s) });
    if (s.strong != null) return h("b", { text: s.strong });
    if (s.soft != null) return h("span", { class: "isl-when", text: s.soft });
    return s.text ?? "";
  };

  /** Swap a part's content, fading the new content in when it actually changed. */
  function swap(part, nodes, animate) {
    const before = part.textContent;
    part.replaceChildren(...nodes);
    if (animate && part.textContent !== before && !prefersReducedMotion())
      part.animate([{ opacity: 0, transform: "translateY(3px)" }, { opacity: 1, transform: "none" }], { duration: 300, easing: EASE });
  }

  function fill(d, animate) {
    // A saved copy says how old it is, so a reopened app never passes off old news as live.
    // How old it is matters while the trip moves; for a flight two days off, checked every 12
    // hours as agreed, "8h 30m ago" is expected and only crowds the top line
    const old = !!d.live && d.updatedAt && Date.now() - Date.parse(d.updatedAt) > 3 * 60000;
    el.dataset.mode = d.mode;
    el.classList.toggle("live", !!d.live && !old);
    el.classList.toggle("ask", !!d.ask); // waiting for you to say how the trip ended
    if (glyphMode !== d.mode) {
      glyph.replaceChildren(svg(d.mode === "flight" ? icons.plane : icons.trainFront));
      glyphMode = d.mode;
    }
    const p = d.progress == null ? null : Math.min(1, Math.max(0, d.progress));
    ring.classList.toggle("on", p != null);
    ringBar.style.strokeDashoffset = `${RING * (1 - (p ?? 0))}`;
    orbit.style.setProperty("--a", `${p == null ? 45 : p * 360}deg`);
    main.setAttribute("aria-label", `${d.spoken}${old ? ` Updated ${ago(d.updatedAt)}.` : ""} ${mode === "pinned" ? "Open this journey." : "Back to the top."}`);
    el.classList.toggle("stale", !!old && Date.now() - Date.parse(d.updatedAt) > 20 * 60000);
    // The name shortens first; how old it is always shows
    swap(top, [h("span", { class: "isl-top-text", text: d.top }), old ? h("span", { class: "isl-age", text: `· ${ago(d.updatedAt)}` }) : null].filter(Boolean), animate);
    swap(mainLine, d.main.map(segment), animate);
    chip.hidden = !d.chip;
    chip.className = `isl-chip ${d.chip?.cls || ""}`;
    swap(chip, d.chip ? [h("i", { "aria-hidden": "true" }), d.chip.text] : [], animate);
    detail.hidden = !d.detail?.length;
    swap(detail, (d.detail || []).map((t) => h("span", { text: t })), animate);
  }

  /** New content: the capsule resizes smoothly from its old size to the new one. */
  function update(d) {
    if (!d) return;
    data = d;
    const key = JSON.stringify(d) + mode;
    if (key === last) return;
    last = key;
    if (!visible || prefersReducedMotion()) {
      fill(d, false);
      return measure();
    }
    const from = el.getBoundingClientRect();
    fill(d, true);
    const to = el.getBoundingClientRect();
    measure();
    if (Math.abs(from.width - to.width) < 1 && Math.abs(from.height - to.height) < 1) return;
    el.animate([{ width: `${from.width}px`, height: `${from.height}px` }, { width: `${to.width}px`, height: `${to.height}px` }], { duration: 480, easing: EASE });
  }

  function show(on) {
    if (on === visible) return measure();
    if (on) setMini(true, false); // it always arrives as the pill
    visible = on;
    el.classList.toggle("show", on);
    el.setAttribute("aria-hidden", String(!on));
    el.inert = !on;
    for (const b of [main, pin]) b.tabIndex = on ? 0 : -1;
    measure();
  }

  // When it grows or shrinks (a "Next:" or platform line comes or goes), the room follows
  if ("ResizeObserver" in window) new ResizeObserver(() => mode === "pinned" && visible && measure()).observe(el);

  // While pinned, pages keep room for the pill at the top, so opening it (which floats over the
  // page) and tucking it away never move what's underneath.
  function measure() {
    // On a journey's own screen the page keeps its bar (back, pin, share, refresh): the island
    // sits just under it, never on top of its buttons
    if (mode === "scroll") {
      const bar = document.querySelector(".view:not([hidden]) > .topbar");
      el.style.top = bar ? `${Math.round(bar.getBoundingClientRect().height + 6)}px` : "";
    } else el.style.top = "";
    const onTop = mode === "pinned" && visible;
    document.body.classList.toggle("island-pinned", onTop);
    if (!onTop) return;
    if (mini) compactH = el.offsetHeight;
    // (offsetTop is where it rests, not where its slide-in animation has it this frame)
    document.body.style.setProperty("--island-space", `${Math.ceil(el.offsetTop + (compactH || 44)) + 14}px`);
  }


  // The countdown follows the clock, not the next refresh: it can't disagree with the page under it
  setInterval(() => {
    if (!visible || document.hidden || !data) return;
    const s = data.main.find((x) => x.left);
    const b = s && mainLine.querySelector("[data-left]");
    if (b && b.textContent !== leftText(s)) b.textContent = leftText(s);
  }, 1000);

  return {
    update,
    setPinned(on) {
      pin.setAttribute("aria-pressed", String(on));
      pin.setAttribute("aria-label", on ? "Unpin from the top" : "Pin to the top, even after closing the app");
      el.classList.toggle("pinned", on);
    },
    /** On a journey's own screen: show once `anchor` (the big status card) has scrolled away. */
    watch(anchor) {
      io?.disconnect();
      mode = "scroll";
      applyMini();
      last = "";
      if (data) fill(data, false);
      measure();
      if (!anchor || !("IntersectionObserver" in window)) return show(false);
      io = new IntersectionObserver(([e]) => show(!e.isIntersecting && e.boundingClientRect.top < 0), { threshold: 0 });
      io.observe(anchor);
    },
    /** Anywhere else: the pinned journey stays on top. */
    pinOnTop(d) {
      io?.disconnect();
      io = null;
      mode = "pinned";
      applyMini();
      last = "";
      if (d) update(d);
      show(true);
    },
    hide() {
      io?.disconnect();
      io = null;
      mode = "off";
      applyMini();
      show(false);
    },
  };
}
