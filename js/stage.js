// A full-screen scene (a trip's replay, your year): always on ink, in light and dark, like a room
// with the lights down. Closes with its cross, Escape, or a swipe down.

import { h, svg } from "./util.js";
import { icons } from "./icons.js";

export function openStage({ id, label, onClose = () => {} }) {
  document.getElementById(id)?.close();
  const close = h("button", { type: "button", class: "icon-btn stage-x", "aria-label": "Close" }, svg(icons.close));
  const body = h("div", { class: "stage-body" });
  const d = h("dialog", { class: "stage", id, "aria-label": label }, body, close);
  close.addEventListener("click", () => d.close());
  d.addEventListener("close", () => (onClose(), d.remove()));
  let y0 = null;
  d.addEventListener("touchstart", (e) => (y0 = e.touches.length === 1 && !e.target.closest("input, .globe") ? e.touches[0].clientY : null), { passive: true });
  d.addEventListener("touchend", (e) => y0 != null && e.changedTouches[0].clientY - y0 > 110 && d.close(), { passive: true });
  document.body.append(d);
  d.showModal();
  return { d, body };
}
