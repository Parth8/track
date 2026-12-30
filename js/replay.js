// A past trip, played back as it ran: the train through its halts at the times it was really
// there, or the plane along the path it really flew. Only recorded times and places are used; a
// trip with too few of them has no replay (null), never a made-up one.

import { h, svg, put, clock, fmtMin, dayLabel, delayTone, flightNo, prefersReducedMotion, IST } from "./util.js";
import { icons } from "./icons.js";
import { stopOf } from "./journeys.js";
import { project } from "./plan-map.js";
import { worldLines } from "./globe.js";
import { openStage } from "./stage.js";
import { replayOf, replayAt } from "./places.js";
import { postmark } from "./stats-ui.js";

export function openReplay(j, data = replayOf(j)) {
  if (!data) return;
  const { pts, stops, kind } = data;
  const fl = kind === "flight";
  const tz = fl ? j.depTz || IST : IST;
  const [t0, t1] = [pts[0].t, pts.at(-1).t];
  const RUN = Math.min(18000, 9000 + stops.length * 350); // ms on screen for the whole trip
  const still = prefersReducedMotion();
  const end = fl ? j.to : stopOf(j);

  const canvas = h("canvas", { "aria-hidden": "true" });
  const time = h("p", { class: "rp-time tn" });
  const chip = h("span", { class: "chip" });
  const where = h("p", { class: "rp-where" });
  const bar = h("input", { type: "range", class: "rp-bar", min: "0", max: "1000", value: "0", "aria-label": "Move through the trip" });
  const btn = h("button", { type: "button", class: "icon-btn rp-play" });
  const mark = h("div", { class: "rp-mark", hidden: true }, postmark({ code: end.code, kind, at: new Date(t1).toISOString() }));
  let [p, playing, frame, last, gone, land, col] = [0, !still, 0, 0, false, null, null];
  const { d, body } = openStage({
    id: "replay",
    label: `${j.from.name} to ${end.name}, played back`,
    onClose: () => ((gone = true), cancelAnimationFrame(frame), size.disconnect()),
  });
  put(
    body,
    h("header", { class: "stage-head" }, h("h2", { text: `${j.from.name} to ${end.name}` }), h("p", { text: `${fl ? "Flight" : "Train"} ${fl ? flightNo(j.no) : j.no} · ${dayLabel(j.dep, tz)}` })),
    h("div", { class: "rp-map" }, canvas, mark),
    h("div", { class: "rp-hud" }, h("div", { class: "rp-now" }, time, chip), where, h("div", { class: "rp-ctl" }, btn, bar))
  );
  const x = canvas.getContext("2d");
  const css = getComputedStyle(d);
  col = Object.fromEntries(["--chalk", "--night", "--green", "--sand", "--hair-on-ink", "--muted-on-ink"].map((k) => [k, css.getPropertyValue(k).trim()]));
  const xy = pts.map((q) => project(q.lon, q.lat));
  for (let i = 1; i < xy.length; i++) xy[i][0] += Math.round(xy[i - 1][0] - xy[i][0]); // over the date line, keep going
  const box = [0, 1].map((n) => [Math.min(...xy.map((q) => q[n])), Math.max(...xy.map((q) => q[n]))]);
  const heads = []; // which way it faces from each point on; at a halt, still the way it came in
  xy.forEach((q, i) => {
    const n = xy[i + 1];
    heads.push(n && (n[0] !== q[0] || n[1] !== q[1]) ? Math.atan2(n[0] - q[0], q[1] - n[1]) : (heads.at(-1) ?? 0));
  });

  function draw() {
    const [w, hg] = [canvas.parentElement.clientWidth, canvas.parentElement.clientHeight];
    if (!w || !hg) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(hg * dpr)) [canvas.width, canvas.height] = [Math.round(w * dpr), Math.round(hg * dpr)];
    const at = replayAt(pts, t0 + (t1 - t0) * p);
    const here = [0, 1].map((n) => xy[at.i][n] + (xy[at.i + 1][n] - xy[at.i][n]) * at.k);
    // The whole trip at each end; closer, and with it, on the way
    const near = still ? 0 : Math.sin(Math.PI * p) ** 0.6;
    const fit = Math.min((w - 72) / Math.max(1e-6, box[0][1] - box[0][0]), (hg - 96) / Math.max(1e-6, box[1][1] - box[1][0]));
    const k = fit * (1 + 0.9 * near);
    const mid = [0, 1].map((n) => ((box[n][0] + box[n][1]) / 2) * (1 - near) + here[n] * near);
    const to = (q) => [(q[0] - mid[0]) * k + w / 2, (q[1] - mid[1]) * k + hg / 2];
    x.setTransform(dpr, 0, 0, dpr, 0, 0);
    x.clearRect(0, 0, w, hg);
    if (land) {
      x.save();
      x.translate(w / 2 - mid[0] * k, hg / 2 - mid[1] * k);
      x.scale(k, k);
      x.fillStyle = col["--green"];
      x.globalAlpha = 0.45;
      x.fill(land.fill);
      x.globalAlpha = 1;
      x.strokeStyle = col["--hair-on-ink"];
      x.lineWidth = 1 / k;
      x.stroke(land.edges);
      x.restore();
    }
    const line = (list, dash) => {
      x.setLineDash(dash);
      x.beginPath();
      list.forEach((q, i) => x[i ? "lineTo" : "moveTo"](...to(q)));
      x.stroke();
      x.setLineDash([]);
    };
    x.lineCap = x.lineJoin = "round";
    x.lineWidth = 2;
    x.strokeStyle = col["--muted-on-ink"];
    line(xy.slice(at.i), [1, 6]);
    x.lineWidth = 4;
    x.strokeStyle = col["--sand"];
    line([...xy.slice(0, at.i + 1), here], []);
    x.font = "700 12px Manrope, system-ui, sans-serif";
    x.textAlign = "center";
    const said = [];
    // The two ends first, then each halt there's room to name
    const order = fl ? [[pts[0], j.from.name, 1], [pts.at(-1), end.name, 1]] : [[stops[0], stops[0].name, 1], [stops.at(-1), stops.at(-1).name, 1], ...stops.slice(1, -1).map((s) => [s, s.name, 0])];
    for (const [s, name, isEnd] of order) {
      const q = project(s.lon, s.lat);
      q[0] += Math.round(here[0] - q[0]);
      const [sx, sy] = to(q);
      if (sx < 0 || sx > w || sy < 0 || sy > hg) continue;
      x.beginPath();
      x.arc(sx, sy, isEnd ? 5 : 3, 0, 7);
      x.fillStyle = col["--chalk"];
      x.fill();
      const half = x.measureText(name).width / 2 + 6;
      const lx = Math.max(half, Math.min(w - half, sx));
      const r = [lx - half, sy - 26, lx + half, sy - 8];
      if (said.some((b) => r[0] < b[2] && r[2] > b[0] && r[1] < b[3] && r[3] > b[1])) continue;
      said.push(r);
      x.lineWidth = 4;
      x.strokeStyle = col["--night"];
      x.strokeText(name, lx, sy - 12);
      x.fillText(name, lx, sy - 12);
    }
    // The train or the plane itself
    const [mx, my] = to(here);
    x.fillStyle = col["--sand"];
    x.globalAlpha = 0.25;
    x.beginPath();
    x.arc(mx, my, 18, 0, 7);
    x.fill();
    x.globalAlpha = 1;
    x.save();
    x.translate(mx, my);
    x.rotate(heads[at.i]);
    x.beginPath();
    fl ? (x.moveTo(0, -13), x.lineTo(9, 9), x.lineTo(0, 4), x.lineTo(-9, 9)) : x.roundRect(-5, -11, 10, 22, 5);
    x.closePath();
    x.fill();
    x.lineWidth = 2;
    x.strokeStyle = col["--night"];
    x.stroke();
    x.restore();
    tell(at);
  }

  let was = "";
  function tell(at) {
    const iso = new Date(t0 + (t1 - t0) * p).toISOString();
    time.textContent = clock(iso, tz);
    bar.value = String(Math.round(p * 1000));
    bar.setAttribute("aria-valuetext", clock(iso, tz));
    bar.style.setProperty("--p", `${p * 100}%`);
    const late = at.last.d;
    const line = fl
      ? p >= 1 ? `Landed in ${end.name}` : [at.last.ft > 0 ? `${at.last.ft.toLocaleString("en-US")} ft` : null, at.last.kmh > 0 ? `${Math.round(at.last.kmh).toLocaleString("en-US")} km/h` : null].filter(Boolean).join(" · ") || "On its way"
      : p >= 1 ? `Reached ${end.name}` : at.halted ? `At ${at.last.name}` : `Left ${at.last.name}, next ${at.next.name}`;
    const tone = fl ? null : delayTone(late);
    const sig = `${line}|${late}`;
    if (sig === was) return;
    was = sig;
    where.textContent = line;
    chip.hidden = tone == null;
    chip.className = `chip ${tone || ""}`;
    chip.textContent = tone === "ok" ? "On time" : late ? `${fmtMin(Math.abs(late))} ${late > 0 ? "late" : "early"}` : "";
  }
  const face = () => (put(btn, svg(playing ? icons.pause : icons.play)), btn.setAttribute("aria-label", playing ? "Pause" : p >= 1 ? "Play again" : "Play"));
  function tick(now) {
    frame = 0;
    if (gone) return;
    if (playing) {
      p = Math.min(1, p + Math.min(50, now - (last || now)) / RUN);
      last = now;
      if (p >= 1) (playing = false), face();
    }
    mark.hidden = p < 1;
    draw();
    if (playing) frame = requestAnimationFrame(tick);
  }
  const go = () => ((last = 0), (frame ||= requestAnimationFrame(tick)));
  btn.addEventListener("click", () => {
    if (!playing && p >= 1) p = 0;
    playing = !playing;
    face();
    go();
  });
  bar.addEventListener("input", () => {
    playing = false;
    p = +bar.value / 1000;
    face();
    go();
  });
  const size = new ResizeObserver(go);
  size.observe(canvas.parentElement);
  face();
  go();
  worldLines().then((world) => {
    if (!world || gone) return;
    const path = (lines, shut) => {
      const out = new Path2D();
      for (const l of lines) (l.forEach(([lo, la], i) => out[i ? "lineTo" : "moveTo"](...project(lo, la))), shut && out.closePath());
      return out;
    };
    const edges = path(world.land, true);
    edges.addPath(path(world.borders, false));
    land = { fill: path(world.land, true), edges };
    go();
  });
}
