/**
 * Every bottom sheet closes with a swipe down, the way sheets do on a phone:
 * from its handle or header at any time, or from anywhere in it once its content
 * is scrolled to the top. A short pull springs back; a long or quick one closes it.
 *
 * Touch events (not pointer events) because the pull has to win over scrolling,
 * and only a non-passive touchmove can say so on iOS.
 */
const CLOSE_AT = 110; // px pulled
const FLICK = 0.6; // px per ms

export function installSheetDrag() {
  let s = null;

  document.addEventListener(
    "touchstart",
    (e) => {
      if (e.touches.length !== 1) return (s = null);
      const t = e.touches[0];
      const d = e.target.closest?.("dialog.sheet[open]");
      // Fields and controls that move sideways keep their own gestures
      if (!d || e.target.closest("input, textarea, select, [contenteditable], .df-chips, .jcard-face, .tz-rows")) return (s = null);
      s = { d, x0: t.clientX, y0: t.clientY, t0: performance.now(), handle: !!e.target.closest(".sheet-grab, .sheet-head"), dy: 0, on: false, last: [] };
    },
    { passive: true }
  );

  document.addEventListener(
    "touchmove",
    (e) => {
      if (!s) return;
      const t = e.touches[0];
      const dx = t.clientX - s.x0;
      const dy = t.clientY - s.y0;
      if (!s.on) {
        if (Math.abs(dx) > Math.abs(dy) || dy < 6) {
          if (Math.abs(dx) > 10 || dy < -6) s = null; // a sideways swipe or a scroll up: not ours
          return;
        }
        if (!s.handle && s.d.scrollTop > 0) return (s = null); // scrolled down inside: let it scroll back up
        s.on = true;
        s.d.style.transition = "none";
        s.d.style.animation = "none";
      }
      e.preventDefault();
      s.dy = Math.max(0, dy);
      s.last.push([performance.now(), s.dy]);
      if (s.last.length > 5) s.last.shift();
      s.d.style.transform = `translateY(${s.dy}px)`;
    },
    { passive: false }
  );

  const end = () => {
    if (!s?.on) return (s = null);
    const { d, dy, last } = s;
    s = null;
    const [t1, y1] = last[0] || [0, 0];
    const [t2, y2] = last[last.length - 1] || [1, 0];
    const v = (y2 - y1) / Math.max(1, t2 - t1);
    if (dy > CLOSE_AT || v > FLICK) {
      d.style.transition = "transform 0.24s cubic-bezier(0.3, 0, 0.8, 0.15)";
      d.style.transform = "translateY(100%)";
      setTimeout(() => {
        d.close();
        reset(d);
      }, 230);
    } else {
      d.style.transition = "transform 0.35s cubic-bezier(0.2, 0.9, 0.3, 1.2)";
      d.style.transform = "";
      setTimeout(() => reset(d), 360);
    }
  };
  document.addEventListener("touchend", end, { passive: true });
  document.addEventListener("touchcancel", end, { passive: true });
}

function reset(d) {
  d.style.transition = "";
  d.style.transform = "";
  d.style.animation = "";
}
