// Small charts, drawn as SVG by hand: no library, readable at a glance, and described in words
// for screen readers. Colours come from the chart tokens in styles.css (--c-*), so every chart
// follows the theme and the platform look.
//
//   delayBars(rows, opts)   a bar per day, up for late and down for early, with the usual line
//   delayLine(points, opts) how a delay grows or shrinks along a route
//   ring(pct, opts)         one share, like "on time 9 of 14 days"
//   monthBars(rows, opts)   a count per month, stacked by kind
//   splitBar(parts, opts)   parts of a whole in one bar

import { h } from "./util.js";

const NS = "http://www.w3.org/2000/svg";
const el = (tag, attrs = {}, ...kids) => {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null) n.setAttribute(k, v);
  for (const k of kids.flat()) if (k != null) n.append(k);
  return n;
};
const text = (s, attrs) => el("text", attrs, String(s));

/** The colour for a delay: early and on time, a little late, late, very late. */
export const delayTone = (min, cancelled = false) => (cancelled ? "bad" : min == null ? "none" : min < 5 ? "good" : min <= 15 ? "fair" : min <= 45 ? "late" : "bad");

/**
 * A bar per day. rows: [{ label, value (minutes, + late), cancelled, key }], oldest first.
 * The dashed line is the usual delay (the median). onPick(row) runs when a bar is tapped.
 */
export function delayBars(rows, { usual = null, height = 120, onPick = null, unit = "min", label = "Delay by day" } = {}) {
  const W = 320;
  const H = height;
  const pad = { t: 14, b: 22, l: 4, r: 30 };
  const vals = rows.map((r) => (r.cancelled ? null : r.value));
  const top = Math.max(15, ...vals.filter((v) => v != null).map((v) => Math.max(v, 0)));
  const bottom = Math.min(0, ...vals.filter((v) => v != null).map((v) => Math.min(v, 0)));
  const span = top - bottom || 1;
  const y = (v) => pad.t + ((top - v) / span) * (H - pad.t - pad.b);
  const bw = (W - pad.l - pad.r) / Math.max(rows.length, 1);
  const svgNode = el("svg", { viewBox: `0 0 ${W} ${H}`, class: "chart chart-bars", role: "img", "aria-label": label, preserveAspectRatio: "none" });
  // Gridlines: zero, and the top value
  svgNode.append(
    el("line", { x1: pad.l, x2: W - pad.r, y1: y(0), y2: y(0), class: "ch-zero" }),
    text(`${Math.round(top)}`, { x: W - pad.r + 4, y: y(top) + 4, class: "ch-tick" }),
    text("0", { x: W - pad.r + 4, y: y(0) + 4, class: "ch-tick" })
  );
  rows.forEach((r, i) => {
    const x = pad.l + i * bw + bw * 0.16;
    const w = bw * 0.68;
    const tone = delayTone(r.value, r.cancelled);
    let bar;
    if (r.cancelled) bar = el("rect", { x, y: pad.t, width: w, height: y(0) - pad.t, rx: Math.min(4, w / 2), class: "ch-bar t-bad hatched" });
    else if (r.value == null) bar = el("rect", { x, y: y(0) - 1, width: w, height: 2, rx: 1, class: "ch-bar t-none" });
    else {
      const y0 = y(Math.max(r.value, 0));
      const y1 = y(Math.min(r.value, 0));
      bar = el("rect", { x, y: y0, width: w, height: Math.max(2, y1 - y0), rx: Math.min(4, w / 2), class: `ch-bar t-${tone}` });
    }
    bar.style.setProperty("--i", String(i));
    const hit = el("rect", { x: pad.l + i * bw, y: 0, width: bw, height: H, class: "ch-hit", tabindex: onPick ? "0" : null, role: onPick ? "button" : null, "aria-label": r.spoken || null });
    const g = el("g", { class: "ch-col" }, bar, hit);
    if (onPick) {
      const pick = () => {
        svgNode.querySelectorAll(".ch-col.on").forEach((c) => c.classList.remove("on"));
        g.classList.add("on");
        onPick(r);
      };
      hit.addEventListener("click", pick);
      hit.addEventListener("keydown", (e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), pick()));
    }
    svgNode.append(g);
    if (i === 0 || i === rows.length - 1) svgNode.append(text(r.label, { x: pad.l + i * bw + bw / 2, y: H - 6, class: "ch-tick", "text-anchor": i === 0 ? "start" : "end" }));
  });
  if (usual != null) {
    svgNode.append(el("line", { x1: pad.l, x2: W - pad.r, y1: y(usual), y2: y(usual), class: "ch-usual" }));
    // Its label only where it doesn't sit on the 0 or top tick
    if (Math.abs(y(usual) - y(0)) > 11 && Math.abs(y(usual) - y(top)) > 11) svgNode.append(text("usual", { x: W - pad.r + 4, y: y(usual) + 4, class: "ch-tick ch-usual-t" }));
  }
  return svgNode;
}

/**
 * A delay along a route. points: [{ label, km, value }] in route order; projected points
 * (ahead of the train) are drawn dashed.
 */
export function delayLine(points, { height = 130, label = "Delay along the route", nowIndex = null } = {}) {
  const W = 320;
  const H = height;
  const pad = { t: 14, b: 24, l: 6, r: 32 };
  const vals = points.map((p) => p.value).filter((v) => v != null);
  const top = Math.max(15, ...vals);
  const bottom = Math.min(0, ...vals);
  const span = top - bottom || 1;
  const k0 = points[0]?.km ?? 0;
  const k1 = points.at(-1)?.km ?? 1;
  const x = (km) => pad.l + ((km - k0) / (k1 - k0 || 1)) * (W - pad.l - pad.r);
  const y = (v) => pad.t + ((top - v) / span) * (H - pad.t - pad.b);
  const svgNode = el("svg", { viewBox: `0 0 ${W} ${H}`, class: "chart chart-line", role: "img", "aria-label": label });
  svgNode.append(
    el("line", { x1: pad.l, x2: W - pad.r, y1: y(0), y2: y(0), class: "ch-zero" }),
    text(`${Math.round(top)}`, { x: W - pad.r + 4, y: y(top) + 4, class: "ch-tick" }),
    text("0", { x: W - pad.r + 4, y: y(0) + 4, class: "ch-tick" })
  );
  const known = points.filter((p) => p.value != null);
  const cut = nowIndex == null ? known.length : known.findIndex((p) => p.index > nowIndex);
  const past = cut < 0 ? known : known.slice(0, cut);
  const ahead = cut < 0 ? [] : known.slice(Math.max(0, cut - 1));
  const path = (pts) => pts.map((p, i) => `${i ? "L" : "M"}${x(p.km).toFixed(1)} ${y(p.value).toFixed(1)}`).join(" ");
  if (past.length > 1) {
    svgNode.append(el("path", { d: `${path(past)} L${x(past.at(-1).km).toFixed(1)} ${y(0).toFixed(1)} L${x(past[0].km).toFixed(1)} ${y(0).toFixed(1)} Z`, class: "ch-area" }));
    svgNode.append(el("path", { d: path(past), class: "ch-line" }));
  }
  if (ahead.length > 1) svgNode.append(el("path", { d: path(ahead), class: "ch-line ahead" }));
  for (const p of known) svgNode.append(el("circle", { cx: x(p.km), cy: y(p.value), r: p === past.at(-1) ? 4.5 : 2.4, class: `ch-dot t-${delayTone(p.value)}${p === past.at(-1) ? " now" : ""}` }));
  svgNode.append(
    text(points[0]?.label || "", { x: pad.l, y: H - 6, class: "ch-tick", "text-anchor": "start" }),
    text(points.at(-1)?.label || "", { x: W - pad.r, y: H - 6, class: "ch-tick", "text-anchor": "end" })
  );
  return svgNode;
}

/** One share as a ring, with the figure in its middle. */
export function ring(pct, { size = 84, tone = "good", label = "", sub = "" } = {}) {
  const r = 34;
  const c = 2 * Math.PI * r;
  const p = Math.max(0, Math.min(100, pct));
  return h(
    "div",
    { class: "ring-wrap", role: "img", "aria-label": `${Math.round(p)}%${label ? ` ${label}` : ""}` },
    el(
      "svg",
      { viewBox: "0 0 84 84", width: size, height: size, class: "chart ring" },
      el("circle", { cx: 42, cy: 42, r, class: "ring-track" }),
      el("circle", { cx: 42, cy: 42, r, class: `ring-fill t-${tone}`, "stroke-dasharray": `${((p / 100) * c).toFixed(1)} ${c.toFixed(1)}`, transform: "rotate(-90 42 42)" })
    ),
    h("span", { class: "ring-val tn", text: `${Math.round(p)}%` }),
    sub ? h("small", { class: "ring-sub", text: sub }) : null
  );
}

/** A column per month, stacked by kind. rows: [{ label, train, flight }], oldest first. */
export function monthBars(rows, { height = 110, label = "Trips by month" } = {}) {
  const W = 320;
  const H = height;
  const pad = { t: 10, b: 20, l: 2, r: 2 };
  const top = Math.max(2, ...rows.map((r) => r.train + r.flight));
  const bw = (W - pad.l - pad.r) / rows.length;
  const y = (v) => pad.t + ((top - v) / top) * (H - pad.t - pad.b);
  const svgNode = el("svg", { viewBox: `0 0 ${W} ${H}`, class: "chart chart-months", role: "img", "aria-label": label });
  rows.forEach((r, i) => {
    const x = pad.l + i * bw + bw * 0.2;
    const w = bw * 0.6;
    const tr = el("rect", { x, y: y(r.train), width: w, height: Math.max(0, y(0) - y(r.train)), rx: 3, class: "ch-bar k-train" });
    const fl = el("rect", { x, y: y(r.train + r.flight), width: w, height: Math.max(0, y(r.train) - y(r.train + r.flight)), rx: 3, class: "ch-bar k-flight" });
    tr.style.setProperty("--i", String(i));
    fl.style.setProperty("--i", String(i));
    if (!r.train && !r.flight) svgNode.append(el("rect", { x, y: y(0) - 2, width: w, height: 2, rx: 1, class: "ch-bar t-none" }));
    svgNode.append(tr, fl, text(r.label, { x: x + w / 2, y: H - 5, class: "ch-tick", "text-anchor": "middle" }));
  });
  return svgNode;
}

/** Parts of a whole in one rounded bar, with a key underneath. parts: [{ label, value, kind }] */
export function splitBar(parts, { unit = "" } = {}) {
  const total = parts.reduce((n, p) => n + p.value, 0) || 1;
  return h(
    "div",
    { class: "split" },
    h(
      "div",
      { class: "split-bar", role: "img", "aria-label": parts.map((p) => `${p.label} ${p.value}${unit}`).join(", ") },
      parts.filter((p) => p.value > 0).map((p) => h("i", { class: `k-${p.kind}`, vars: { "--w": `${(p.value / total) * 100}%` } }))
    ),
    h(
      "div",
      { class: "split-key" },
      parts.map((p) => h("span", {}, h("i", { class: `k-${p.kind}` }), h("b", { class: "tn", text: `${p.value.toLocaleString("en-IN")}${unit}` }), ` ${p.label}`))
    )
  );
}

/**
 * Height through a flight: climb, cruise and descent, with a finger (or mouse) reading any point.
 * pts: [{ at: ms, ft, kmh }]. until: the right edge in ms (later than the last point while it
 * flies). read(p): the words for a point. idle: the words when nothing is touched. The live page
 * and a past trip draw the same chart.
 */
export function heightChart(pts, { until = null, read = () => "", idle = "", aria = "Height through the flight" } = {}) {
  if (!Array.isArray(pts) || pts.length < 2) return null;
  const t0 = pts[0].at;
  const t1 = Math.max(pts.at(-1).at, until || 0);
  const top = Math.max(...pts.map((p) => p.ft), 10000);
  const W = 300;
  const H = 72;
  const x = (at) => ((at - t0) / Math.max(1, t1 - t0)) * W;
  const y = (ft) => H - 4 - (ft / top) * (H - 12);
  const line = pts.map((p, i) => `${i ? "L" : "M"}${x(p.at).toFixed(1)} ${y(p.ft).toFixed(1)}`).join(" ");
  const last = pts.at(-1);
  const NS = "http://www.w3.org/2000/svg";
  const el = (tag, attrs) => {
    const n = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    return n;
  };
  const chart = el("svg", { viewBox: `0 0 ${W} ${H}`, class: "prof-svg", preserveAspectRatio: "none", "aria-hidden": "true" });
  chart.append(
    el("path", { d: `${line} L${x(last.at).toFixed(1)} ${H} L0 ${H} Z`, class: "prof-area" }),
    el("path", { d: line, class: "prof-line" }),
    el("line", { x1: 0, x2: W, y1: H - 0.5, y2: H - 0.5, class: "prof-base" })
  );
  const cursor = el("line", { x1: 0, x2: 0, y1: 0, y2: H, class: "prof-cursor" });
  chart.append(cursor);
  // An HTML dot, so it stays round however wide the chart is drawn
  const dot = h("i", { class: "prof-dot" });
  const place = (p) => {
    dot.style.left = `${(x(p.at) / W) * 100}%`;
    dot.style.top = `${(y(p.ft) / H) * 100}%`;
  };
  place(last);
  const said = h("p", { class: "prof-read tn", text: idle });
  const box = h("div", { class: "prof", role: "img", "aria-label": aria }, h("div", { class: "prof-plot" }, chart, dot), said);
  const show = (clientX) => {
    const r = chart.getBoundingClientRect();
    const t = t0 + ((clientX - r.left) / r.width) * (t1 - t0);
    let best = pts[0];
    for (const p of pts) if (Math.abs(p.at - t) < Math.abs(best.at - t)) best = p;
    cursor.setAttribute("x1", x(best.at));
    cursor.setAttribute("x2", x(best.at));
    cursor.classList.add("on");
    place(best);
    said.textContent = read(best);
  };
  box.addEventListener("pointermove", (e) => show(e.clientX));
  box.addEventListener("pointerdown", (e) => show(e.clientX));
  box.addEventListener("pointerleave", () => {
    cursor.classList.remove("on");
    place(last);
    said.textContent = idle;
  });
  return box;
}
