// A past trip, told with everything Track kept of it: where it went on the map, the plane and its
// photo, how high and fast it flew, the gates and terminals, the fastest stretch of a train, and
// how the day compared with the days before. Every line comes from a saved fact (trip-record.js,
// the trip's own result); anything not recorded is simply left out, never estimated.

import { h, svg, clock, duration, fmtMin, tzOffset } from "./util.js";
import { icons } from "./icons.js";
import { makerBadge, makerOf, typeLine, typeName, planePhoto } from "./aircraft.js";
import { planeInfo } from "./api.js";
import { runRecord, keepRunRecord, stretches } from "./trip-record.js";
import { heightChart } from "./charts.js";
import { stationGeo } from "./plans.js";
import { airportGeo as loadAirports, replayOf } from "./places.js";

const fmtN = (n) => Math.round(n).toLocaleString("en-US");
/** The same tile as Know before you go and the You screen: the number first, what it is under it. */
const tile = (value, label, icon) => h("div", { class: "kn-tile" }, h("span", { class: "kn-ic" }, svg(icons[icon] || icons.info)), h("b", { text: value }), h("small", { text: label }));
const tiles = (list) => {
  const kept = list.filter(Boolean);
  return kept.length ? h("div", { class: "kn-tiles st-tiles" }, kept) : null;
};
const label = (text) => h("p", { class: "sheet-label", text });

/* ---------------- the map ---------------- */

/** A way to watch it happen again, when enough of the trip was recorded. */
const replayBtn = (j) => replayOf(j) && h("button", { type: "button", class: "cta secondary rp-open", on: { click: () => import("./replay.js").then((m) => m.openReplay(j)).catch(() => {}) } }, svg(icons.play), "Replay the trip");

/**
 * The trip on the journey map: a flight's real path when it was recorded, else the line between
 * its airports; a train through each halt it made. Still (no drag), so the sheet scrolls as usual.
 */
function mapCard(build) {
  const box = h("div", { class: "pl-map st-map", role: "img" });
  const card = h("section", { class: "st-map-card" }, box);
  let ctl = null;
  Promise.all([build(), import("./plan-map.js")])
    .then(([leg, mod]) => {
      if (!leg || !card.isConnected) return card.remove();
      box.setAttribute("aria-label", leg.aria);
      ctl = mod.drawPlanMap(box, { legs: [leg], still: true });
    })
    .catch(() => card.remove());
  card.destroy = () => ctl?.destroy?.();
  return card;
}

/* ---------------- flights ---------------- */

/** Everything a past flight can show beyond its times. tzFrom/tzTo: the two airports' zones. */
export function flightStory(j, { tzFrom, tzTo }) {
  const rec = runRecord("flight", j.no, j.startDate) || {};
  const r = j.result || {};
  const step = (k) => (r.steps || []).find((s) => s.k === k)?.a || null;
  const off = step("off");
  const on = step("on");
  const airMin = off && on ? Math.round((Date.parse(on) - Date.parse(off)) / 60000) : null;
  const model = j.aircraft || j.lastSeen?.plane;
  const plane = rec.plane || (model ? { model } : null);
  const out = [];

  // Where it went
  out.push(
    mapCard(async () => {
      const g = await loadAirports();
      const a = g?.[j.from.code];
      const b = g?.[j.to.code];
      if (!a || !b) return null;
      const path = (rec.track || []).filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1])).map((p) => [p[0], p[1]]);
      return {
        id: j.id,
        mode: "flight",
        state: "done",
        from: { name: j.from.name, code: j.from.code, lat: a[0], lon: a[1] },
        to: { name: j.to.name, code: j.to.code, lat: b[0], lon: b[1] },
        path: path.length > 4 ? [[a[1], a[0]], ...path, [b[1], b[0]]] : null,
        label: `${j.from.code} → ${j.to.code}`,
        aria: path.length > 4 ? `The path it flew, ${j.from.name} to ${j.to.name}` : `${j.from.name} to ${j.to.name} on the map`,
      };
    })
  );

  out.push(replayBtn(j));

  // The flight in numbers (what the live page last showed fills in for a record that lacks it)
  const seen = j.lastSeen || {};
  const [gOut, gIn] = [rec.dep?.gate || seen.gate, rec.arr?.gate];
  const [tOut, tIn] = [rec.dep?.terminal || seen.terminal, rec.arr?.terminal];
  const both = (a, b, t = "") => (a && b ? `${t}${a} → ${t}${b}` : `${t}${a || b}`);
  const where = (a, b, what) => (a && b ? `${what} at each end` : `${what} in ${a ? j.from.name : j.to.name}`);
  const gates = gOut || gIn ? both(gOut, gIn) : null;
  const terms = tOut || tIn ? both(tOut, tIn, "T") : null;
  const belt = rec.arr?.belt || r.belt || seen.belt;
  const seats = Object.values(rec.seats || {}).reduce((n, x) => n + x, 0);
  const landed = new Date(r.arrActual || j.arr || j.dep);
  const shift = j.noTimes ? 0 : tzOffset(tzTo, landed) - tzOffset(tzFrom, landed);
  const nums = tiles([
    airMin > 0 ? tile(duration(airMin * 60000), rec.plan?.eteMin ? `in the air, planned ${duration(rec.plan.eteMin * 60000)}` : "in the air", "plane") : null,
    rec.flown?.peakFt ? tile(`${fmtN(rec.flown.peakFt)} ft`, "highest it flew", "up") : null,
    rec.flown?.topKmh ? tile(`${fmtN(rec.flown.topKmh)} km/h`, "fastest over the ground", "timer") : null,
    gates ? tile(gates, where(gOut, gIn, "gate"), "gate") : null,
    terms ? tile(terms, where(tOut, tIn, "terminal"), "terminal") : null,
    belt ? tile(`Belt ${belt}`, "for your bags", "belt") : null,
    !(airMin > 0) && rec.plan?.eteMin ? tile(duration(rec.plan.eteMin * 60000), "planned in the air", "plane") : null,
    seats ? tile(fmtN(seats), ["first", "business", "economy"].filter((k) => rec.seats[k]).map((k) => `${rec.seats[k]} ${k}`).join(", "), "seat") : null,
    shift ? tile(`${shift > 0 ? "+" : "-"}${duration(Math.abs(shift) * 60000)}`, `time change in ${j.to.name}`, "globe") : null,
    rec.codeshares?.length ? tile(rec.codeshares.join(", "), "also sold as", "ticket") : null,
  ]);
  // (the distance is already above, between the two airports)
  if (nums?.children.length) out.push(label("The flight in numbers"), nums);

  // Height through the flight, from the recorded path
  const pts = (rec.track || []).filter((p) => Number.isFinite(p[2]) && Number.isFinite(p[4]));
  if (pts.length >= 5 && off) {
    const t0 = Date.parse(off);
    const hp = pts.map((p) => ({ at: t0 + p[4] * 60000, ft: p[2], kmh: p[3] }));
    const top = Math.max(...hp.map((p) => p.ft));
    out.push(
      label("Height along the way"),
      h(
        "div",
        { class: "card st-card" },
        heightChart(hp, {
          read: (p) => [clock(new Date(p.at).toISOString(), tzFrom), `${fmtN(p.ft)} ft`, p.kmh ? `${fmtN(p.kmh)} km/h` : null].filter(Boolean).join(" · "),
          idle: `Cruised at ${fmtN(top)} ft`,
          aria: `Height through the flight, up to ${fmtN(top)} feet`,
        })
      )
    );
  }

  // The plane
  if (plane?.model || plane?.code || plane?.reg) {
    const maker = plane.maker || makerOf(plane.code || plane.model);
    const name = plane.model ? plane.model.replace(new RegExp(`^${maker} `), "") : typeName(plane.code) || "Plane";
    const photoSlot = h("div", { class: "st-photo" }, planePhoto(rec.photo, plane.reg));
    out.push(
      label("Your plane"),
      h(
        "section",
        { class: "card plane-sec st-card" },
        h("p", { class: "plane-make" }, makerBadge(maker), h("strong", { text: name })),
        typeLine(plane.code) ? h("p", { class: "plane-facts", text: typeLine(plane.code) }) : null,
        photoSlot,
        plane.reg
          ? h("p", { class: "plane-facts" }, "It was ", h("strong", { class: "tn", text: plane.reg }), ". ", h("a", { class: "plane-link", href: `?m=flight&reg=${encodeURIComponent(plane.reg)}`, text: `See ${plane.reg} today ›` }))
          : h("p", { class: "plane-facts", text: "Its registration wasn't reported, so there's no photo of this very plane." }),
        plane.regFrom === "position" ? h("p", { class: "plane-facts", text: "Found from its transponder: the one plane of this airline at FlightAware's position for the flight, flying this route." }) : null
      )
    );
    // The photo, once, from Planespotters (free); kept with the record so it shows offline next time
    if (plane.reg && !rec.photo)
      planeInfo(plane.reg)
        .then((a) => {
          if (!a?.photo?.src) return;
          keepRunRecord("flight", j.no, j.startDate, { photo: { src: a.photo.src, link: a.photo.link, by: a.photo.by || null } });
          if (photoSlot.isConnected) photoSlot.replaceChildren(planePhoto(a.photo, plane.reg) || "");
        })
        .catch(() => {});
  }

  // The same places on every past flight: what nobody reported is said, not silently missing
  const missing = j.noTimes ? [] : [gates ? null : "gates", terms ? null : "terminals", plane?.model || plane?.code || plane?.reg ? null : "the plane", (rec.track || []).length > 4 ? null : "the path it flew"].filter(Boolean);
  if (missing.length) out.push(h("p", { class: "jn-fine", text: `Not recorded for this flight: ${missing.join(", ")}.` }));

  // How the flight ran in the days before yours (as it was when Track looked)
  const u = rec.usual;
  if (u?.n >= 3)
    out.push(
      label("The days before"),
      h("p", { class: "st-usual" }, `In the ${u.n} days before, this flight reached the gate within 15 minutes on ${u.within15} of them, usually ${u.median >= 5 ? `${fmtMin(u.median)} late` : u.median <= -5 ? `${fmtMin(-u.median)} early` : "on time"}${u.cancelled ? `; cancelled on ${u.cancelled}` : ""}.`)
    );
  return out.filter(Boolean);
}

/* ---------------- trains ---------------- */

/** Everything a past train trip can show beyond its times. */
export function trainStory(j) {
  const r = j.result || {};
  const st = r.stations || [];
  const out = [];
  if (st.length >= 2)
    out.push(
      mapCard(async () => {
        const g = stationGeo();
        const at = (s) => g[s.c] && { name: s.n, code: s.c, lat: g[s.c][0], lon: g[s.c][1] };
        const a = at(st[0]);
        const b = at(st.at(-1));
        if (!a || !b) return null;
        const path = st.map((s) => g[s.c]).filter(Boolean).map((p) => [p[1], p[0]]);
        return { id: j.id, mode: "train", state: "done", from: a, to: b, path: path.length > 2 ? path : null, label: `${st[0].c} → ${st.at(-1).c}`, aria: `${a.name} to ${b.name}, through ${st.length - 2} halts` };
      })
    );
  out.push(replayBtn(j));
  const legs = stretches(st);
  const fastest = legs.filter((x) => x.km >= 20).sort((a, b) => b.kmh - a.kmh)[0];
  const lost = legs.filter((x) => Number.isFinite(x.lost)).sort((a, b) => b.lost - a.lost)[0];
  const gained = legs.filter((x) => Number.isFinite(x.lost)).sort((a, b) => a.lost - b.lost)[0];
  const worst = st.map((s) => s.d).filter(Number.isFinite);
  const nums = tiles([
    st.length > 2 ? tile(String(st.length - 2), st.length - 2 === 1 ? "halt on the way" : "halts on the way", "pin") : null,
    fastest ? tile(`${fmtN(fastest.kmh)} km/h`, `fastest stretch, ${fastest.from} to ${fastest.to}`, "timer") : null,
    worst.length && Math.max(...worst) >= 5 ? tile(`${fmtMin(Math.max(...worst))} late`, "the most it was behind", "clock") : null,
    lost && lost.lost >= 5 ? tile(`${fmtMin(lost.lost)} lost`, `${lost.from} to ${lost.to}`, "clock") : null,
    gained && gained.lost <= -5 ? tile(`${fmtMin(-gained.lost)} made up`, `${gained.from} to ${gained.to}`, "clock") : null,
    r.fromPf || r.toPf ? tile(`${r.fromPf || "?"} → ${r.toPf || "?"}`, "platforms", "trainFront") : null,
  ]);
  if (nums) out.push(label("The run in numbers"), nums);
  return out.filter(Boolean);
}
