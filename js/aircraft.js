// A plane: what it is, at a glance and in plain words. Type facts are the published ones for
// each model (when it first flew, its engines, how many seats airlines usually fit); the plane
// itself (registration, owner, photo, its day) comes from /api/aircraft.

import { h, clock, dayLabel } from "./util.js";
import { zoneName } from "./tz.js";

import { TYPES, makerOf, typeName, typeLine, usualType } from "./plane-facts.js";
export { TYPES, makerOf, typeName, typeLine, usualType };

/** "Airbus" as a small badge, coloured by maker so a glance is enough. */
export function makerBadge(maker) {
  if (!maker) return null;
  const k = maker.toLowerCase().replace(/[^a-z]/g, "");
  return h("span", { class: `maker maker-${k}`, text: maker });
}

/** The photo of a plane, credited to its photographer as Planespotters asks, linking to it. */
export function planePhoto(photo, reg) {
  if (!/^https:\/\//.test(photo?.src || "")) return null;
  const link = /^https:\/\/([\w-]+\.)?planespotters\.net\//.test(photo.link || "") ? photo.link : "https://www.planespotters.net/";
  return h(
    "figure",
    { class: "plane-photo" },
    h("img", { src: photo.src, alt: `${reg}, photographed`, loading: "lazy", referrerPolicy: "no-referrer" }),
    h("figcaption", {}, "Photo: ", h("a", { href: link, target: "_blank", rel: "noopener noreferrer", text: `${photo.by || "Planespotters"} / Planespotters.net` }))
  );
}

/** A plane's own page: what it is, a photo, where it is, and what it flies around today. */
export function renderPlanePage(a, { onOpenFlight } = {}) {
  const node = h(
    "div",
    { class: "status-body plane-page" },
    h("header", { class: "flight-head" }, h("p", { class: "field-hint tn", text: [a.owner, a.variant].filter(Boolean).join(" · ") || "Aircraft" }), h("h2", { class: "display hero-place", text: a.reg })),
    planePhoto(a.photo, a.reg),
    h(
      "section",
      { class: "card plane-id" },
      h("p", { class: "plane-make" }, makerBadge(a.maker || makerOf(a.icaoType)), h("strong", { text: a.model || a.icaoType || "Unknown type" })),
      typeLine(a.icaoType) ? h("p", { class: "plane-facts", text: typeLine(a.icaoType) }) : null,
      h(
        "dl",
        { class: "plane-dl" },
        [
          ["Registration", a.reg],
          ["Exact model", a.variant],
          ["Owner", a.owner],
          ["Transponder", a.hex ? a.hex.toUpperCase() : null],
        ]
          .filter(([, v]) => v)
          .map(([k, v]) => [h("dt", { text: k }), h("dd", { class: "tn", text: v })])
      ),
      a.position
        ? h("p", { class: "plane-now" }, h("i", { class: "live-dot", "aria-hidden": "true" }), `In the air now: ${Math.round(a.position.altFt || 0).toLocaleString("en-US")} ft, ${a.position.speedKmh || "--"} km/h`)
        : null
    ),
    a.flights?.length
      ? h(
          "section",
          { class: "card plane-day" },
          h("h3", { class: "card-title", text: "Its flights, yesterday to tomorrow" }),
          h(
            "ol",
            { class: "plane-flights" },
            a.flights.map((f) => {
              const out = f.times.out.actual || f.times.out.est || f.times.out.sched;
              const tz = f.from.tz || "UTC";
              const live = f.phase === "air";
              const done = f.phase === "landed";
              const no = f.number.replace(/\s+/g, "");
              return h(
                "li",
                { class: `pf-row ${f.phase}` },
                h(
                  "a",
                  {
                    href: `?m=flight&no=${no}&d=${f.date}`,
                    on: { click: (e) => onOpenFlight && (e.preventDefault(), onOpenFlight(no, f.date)) },
                  },
                  h("span", { class: "pf-when tn" }, h("b", { text: clock(out, tz) }), h("small", { text: `${dayLabel(out, tz)} · ${zoneName(out, tz)}` })),
                  h("span", { class: "pf-route" }, h("b", { text: `${f.from.code} → ${f.to.code}` }), h("small", { text: `${f.number} · ${f.from.city || ""} to ${f.to.city || ""}` })),
                  h("span", { class: `chip small ${live ? "accent live" : done ? "quiet" : "info"}`, text: live ? "In the air" : done ? "Landed" : f.phase === "cancelled" ? "Cancelled" : "Scheduled" })
                )
              );
            })
          )
        )
      : h("p", { class: "jn-fine", text: "No flights listed for this plane around today." }),
    h("p", { class: "data-credit", text: "Aircraft details from hexdb.io; its flights from FlightAware; photo from Planespotters.net. A plane's age isn't published freely, so it isn't shown." })
  );
  return node;
}
