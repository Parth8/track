// A year of trips, added up: what the film says, what kind of year it was, and the year as a link
// a friend can put beside theirs. No drawing here (js/film.js draws it).

import { dtf, duration, fmtMin, IST } from "./util.js";
import { boardDay, calledOff, stopOf, tripKm as kmOf } from "./journeys.js";
import { placesBeen, stampTilt } from "./travel.js";
import { inYear, LIFETIME, yearOf, yearsOf } from "./places.js";
import { countryOf, flagOf, inkOf } from "./countries.js";
import { arcs, coastOf, landDots, viewOf } from "./globe.js";

const EARTH_KM = 40075; // round the equator
const n0 = (n) => Math.round(n).toLocaleString("en-US");
const minOf = (j) => (j.result?.travelMin > 0 ? j.result.travelMin : j.schedMin > 0 ? j.schedMin : 0);
const plural = (n, w) => `${n0(n)} ${w}${n === 1 ? "" : "s"}`;

/** What one year adds up to, or all of them (LIFETIME). */
export function yearFacts(trips, year) {
  const list = inYear(trips, year).filter((j) => !calledOff(j)).sort((a, b) => Date.parse(a.dep) - Date.parse(b.dep));
  const flights = list.filter((j) => j.kind === "flight");
  const seen = list.filter((j) => j.result?.arrActual && Number.isFinite(j.result.arrDelay));
  const long = [...list].sort((a, b) => kmOf(b) - kmOf(a))[0];
  const late = [...seen].sort((a, b) => b.result.arrDelay - a.result.arrDelay)[0];
  const km = list.reduce((n, j) => n + kmOf(j), 0);
  return {
    year,
    list,
    flights: flights.length,
    trains: list.length - flights.length,
    km,
    round: km / EARTH_KM,
    minutes: list.reduce((n, j) => n + minOf(j), 0),
    longest: long && kmOf(long) > 0 ? { j: long, km: kmOf(long) } : null,
    seenTrips: seen,
    seen: seen.map((j) => j.result.arrDelay),
    onTime: seen.filter((j) => j.result.arrDelay <= 15).length,
    latest: late?.result.arrDelay > 15 ? { j: late, min: late.result.arrDelay } : null,
    places: placesBeen(list),
  };
}

/** "Half way round the Earth", said as what it is. */
export const roundText = (r) => (r >= 1 ? `${r.toFixed(1)} times round the Earth` : `${Math.max(1, Math.round(r * 100))}% of the way round the Earth`);

/** The hour a trip left, on the clock of the place it left. Null when its times were never known. */
const hourOf = (j) => (j.noTimes ? null : +dtf("en-GB", { hour: "2-digit", hourCycle: "h23", timeZone: j.depTz || IST }).format(new Date(j.dep)));

/**
 * What kind of year it was: { name, why }, the first of these your trips really bear out, with the
 * count that says so. Null for fewer than three trips.
 */
export function yearKind(f) {
  const n = f.list.length;
  if (n < 3) return null;
  const hours = f.list.map(hourOf).filter((x) => x != null);
  const night = hours.filter((x) => x >= 20 || x < 5).length;
  const early = hours.filter((x) => x >= 5 && x < 8).length;
  const pairs = {};
  for (const j of f.list) {
    const k = [j.from.name, stopOf(j).name].sort().join(" and ");
    pairs[k] = (pairs[k] || 0) + 1;
  }
  const [route, times] = Object.entries(pairs).sort((a, b) => b[1] - a[1])[0];
  const of = (x) => (x === n ? `All ${n}` : `${x} of your ${n}`);
  if (night >= n / 2 && night > 1) return { name: "Night mover", why: `${of(night)} trips left between 8 PM and 5 AM` };
  if (early >= n / 2 && early > 1) return { name: "First-light leaver", why: `${of(early)} trips left between 5 and 8 AM` };
  if (times > 2 && times >= n / 2) return { name: "Route regular", why: `${of(times)} trips were between ${route}` };
  if (f.km / n >= 2500) return { name: "Long hauler", why: `Your trips averaged ${n0(f.km / n)} km` };
  if (f.flights >= n * 0.7) return { name: "Sky person", why: `${of(f.flights)} trips were flights` };
  if (f.trains >= n * 0.7) return { name: "Rail loyal", why: `${of(f.trains)} trips were by train` };
  if (f.places.length >= n * 1.5) return { name: "Place collector", why: `${f.places.length} places in ${n} trips` };
  return { name: "Rail and sky", why: `${plural(f.trains, "train")} and ${plural(f.flights, "flight")}` };
}

const signOf = (f) => ({ places: f.places.length, trips: f.list.length, km: Math.round(f.km) });

/* ---------------- a year in a link: totals and places, never a trip, a date or a booking ---------------- */

const LINK = "y1.";
export const isYear = (text) => typeof text === "string" && text.startsWith(LINK);
export function packYear(f, name = "") {
  const v = [f.year, Math.round(f.km), f.list.length, f.flights, f.minutes, f.places.map((p) => p.code).slice(-60).join(" "), String(name).slice(0, 24)];
  return LINK + btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(v)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
/** Read back, trusting nothing in it: null unless every part is what it should be. */
export function readYear(text) {
  if (!isYear(text) || text.length > 2000) return null;
  try {
    const v = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(text.slice(LINK.length).replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0))));
    const [year, km, trips, flights, minutes, codes, name] = v;
    const whole = (n, top) => Number.isInteger(n) && n >= 0 && n <= top;
    const places = String(codes).split(" ").filter((c) => /^[A-Z0-9]{1,6}$/.test(c));
    if (!/^(19|20)\d\d$/.test(year) || !whole(km, 5e6) || !whole(trips, 5000) || !trips || !whole(flights, trips) || !whole(minutes, 6e5) || places.length > 60) return null;
    return { year, km, trips, flights, minutes, places, name: String(name || "").replace(/[^\p{L}\p{M}\p{N} .'-]/gu, "").trim().slice(0, 24) };
  } catch {
    return null;
  }
}

const stampLook = (p) => {
  const { cc } = countryOf(p.kind, p.code);
  const { h, quiet } = inkOf(cc);
  return { flag: flagOf(cc), ink: `oklch(0.47 ${quiet ? 0.09 : 0.165} ${h})` };
};
/** What the film needs, in the words it will say. (Its stamps' countries need the airports' list: airports.js.) */
export function film(f, routes, world, legs = []) {
  const lines = arcs(routes);
  const all = f.year === LIFETIME;
  // A year by its months; a lifetime by its years, the last twelve of them
  const years = all ? yearsOf(f.list) : [];
  const from = all ? Math.max(Math.min(+years.at(-1), +years[0] - 1), +years[0] - 11) : 0;
  const slots = all ? Array.from({ length: +years[0] - from + 1 }, (_, i) => String(from + i)) : Array.from({ length: 12 }, (_, m) => m);
  // Your biggest year is there even when it was longer ago than that
  const per = (y) => f.list.filter((j) => yearOf(j) === y).length;
  const big = all && years.reduce((a, y) => (per(y) > per(a) ? y : a), years[0]);
  if (big && !slots.includes(big)) slots[0] = big;
  const months = slots.map((v) => f.list.filter((j) => (all ? yearOf(j) === v : +boardDay(j).slice(5, 7) === v + 1)).length);
  const top = Math.max(...months);
  const only = f.list.length > 2 && months.filter((m) => m === top).length === 1 ? months.indexOf(top) : -1;
  // The latest of the ones drawn: its label stands on its own peak
  const drawn = f.seenTrips.slice(-40);
  const latest = drawn.reduce((a, j) => (!a || j.result.arrDelay > a.result.arrDelay ? j : a), null);
  const late = latest?.result.arrDelay > 15 ? { j: latest, min: latest.result.arrDelay } : null;
  const at = (p) => p.name.replace(/\s*\([^)]*\)\s*$/, "");
  const [first, end] = [f.list[0], f.list.at(-1)];
  return {
    year: f.year,
    // The opening: the year itself, or how many trips there have been
    written: all ? String(f.list.length) : f.year,
    openText: all ? (f.list.length === 1 ? "trip" : "trips") : plural(f.list.length, "trip"),
    openSub: `${all ? `Since ${dtf("en-GB", { month: "long", year: "numeric", timeZone: first.depTz || IST }).format(new Date(first.dep))}: ` : ""}${[f.trains ? plural(f.trains, "train") : null, f.flights ? plural(f.flights, "flight") : null].filter(Boolean).join(" and ")}`,
    owner: all ? "Your travel life" : "Your year in travel",
    thatWas: all ? "That's you so far" : `That was ${f.year}`,
    endTitle: all ? "Lifetime" : f.year,
    // What a number says on its way up
    kmAt: (k) => `${n0(f.km * k)} km`,
    minutesAt: (k) => duration(Math.round(f.minutes * k) * 60000),
    placesAt: (n) => plural(n, "place"),
    ride: f.flights > f.trains ? "flight" : "train",
    tripsText: plural(f.list.length, "trip"),
    kindsText: [f.trains ? plural(f.trains, "train") : null, f.flights ? plural(f.flights, "flight") : null].filter(Boolean).join(" and "),
    km: f.km,
    round: f.round,
    kmText: `${n0(f.km)} km`,
    roundText: roundText(f.round),
    lines,
    legs,
    coast: legs.length ? coastOf(world) : null,
    view: lines.length ? viewOf(lines) : { lon: 78, lat: 20, zoom: 1 },
    land: world ? landDots(world.land) : null,
    fromTo: f.list.length > 1 ? `${at(first.from)} first, ${at(stopOf(end))} last` : `${at(first.from)} to ${at(stopOf(first))}`,
    codes: routes.map((r) => (r.ends || []).map((e) => e.code)),
    kinds: ["Night mover", "Route regular", "Long hauler", "Sky person", "Rail loyal", "Place collector", "Rail and sky", "First-light leaver"],
    places: f.places.map((p) => ({ code: p.code, kind: p.kind, ...stampLook(p), month: dtf("en-US", { month: "short", timeZone: p.tz }).format(new Date(p.at)), tilt: (parseFloat(stampTilt(p.code)) * Math.PI) / 180 })),
    placesText: plural(f.places.length, "place"),
    minutes: f.minutes,
    minutesText: duration(f.minutes * 60000),
    minutesNote: "as your trips ran, or by the timetable where that wasn't recorded",
    longest: f.longest && { kind: f.longest.j.kind === "flight" ? "flight" : "train", ends: [f.longest.j.from, stopOf(f.longest.j)], text: `${n0(f.longest.km)} km`, names: `${at(f.longest.j.from)} to ${at(stopOf(f.longest.j))}` },
    delays: drawn.map((j) => j.result.arrDelay),
    onTime: `${f.onTime} of ${f.seen.length}`,
    latest: late && `${fmtMin(late.min)} late`,
    latestAt: late && at(stopOf(late.j)),
    months,
    busiest: only < 0 ? null : { i: only, name: new Date(Date.UTC(2026, only, 15)).toLocaleDateString("en-US", { month: "long", timeZone: "UTC" }), text: `${plural(top, "trip")} set off`, ...(all ? { kicker: "Your biggest year", name: slots[only] } : { kicker: "Your busiest month" }) },
    ticks: all ? slots.map((y) => (slots.length > 7 ? `’${y.slice(2)}` : y)) : [..."JFMAMJJASOND"],
    who: yearKind(f),
    sig: signOf(f),
    sigText: `Drawn from your ${plural(f.list.length, "trip")}${f.km > 0 ? `, ${plural(f.places.length, "place")} and ${n0(f.km)} km` : ` and ${plural(f.places.length, "place")}`}`,
    endLine: yearKind(f)?.name || (all ? "of travel" : "in travel"),
    sum: summary(f),
  };
}

/** Two years for js/film.js to put side by side. friend: from readYear(). f: yourYear. */
export function duelOf(friend, f) {
  const mine = f.list.length > 0;
  const them = friend.name || "Your friend";
  const b = { name: them, sig: { places: friend.places.length, trips: friend.trips, km: friend.km } };
  const both = mine ? f.places.filter((p) => friend.places.includes(p.code)) : [];
  const mode = (flights, trips) => (flights * 2 > trips ? "flight" : "train");
  const ride = [mode(f.flights, f.list.length), mode(friend.flights, friend.trips)];
  const ahead = (x, y, more, same) => (x === y ? same : `${x > y ? "You" : them} ${more}`);
  return mine
    ? {
        year: `${friend.year} in travel`,
        title: `You and ${them}`,
        sub: "Each line is drawn from one year's trips, places and distance",
        a: { name: "You", sig: signOf(f) },
        b,
        both: both.length ? { n: plural(both.length, "place"), text: `${both.slice(-6).map((p) => p.name.replace(/\s*\([^)]*\)\s*$/, "")).join(", ")}${both.length > 6 ? " and more" : ""}` } : null,
        races: [
          { id: "km", bg: "cobalt", one: "sun", two: "sky", ink: "white", a: f.km, b: friend.km, aText: `${n0(f.km)} km`, bText: `${n0(friend.km)} km`, ride, kicker: "Distance", big: ahead(Math.round(f.km), friend.km, "went further", "Level"), sub: `${n0(Math.abs(f.km - friend.km))} km between you` },
          { id: "time", bg: "sun", line: "night", one: "cobalt", two: "coral", ink: "night", a: f.minutes, b: friend.minutes, aText: duration(f.minutes * 60000), bText: duration(friend.minutes * 60000), ride, kicker: "Time on board", big: ahead(f.minutes, friend.minutes, "sat longer", "Level"), sub: `${duration(Math.abs(f.minutes - friend.minutes) * 60000)} between you` },
          { id: "places", bg: "coral", line: "night", one: "night", two: "white", ink: "night", a: f.places.length, b: friend.places.length, aText: plural(f.places.length, "place"), bText: plural(friend.places.length, "place"), ride, kicker: "Places", big: ahead(f.places.length, friend.places.length, "saw more", "Level"), sub: `You took ${plural(f.list.length, "trip")}, ${them} ${friend.trips}` },
        ].filter((r) => r.a > 0 && r.b > 0), // (a distance nobody knows isn't 0 km)
      }
    : { year: `${friend.year} in travel`, title: them, sub: `${plural(friend.trips, "trip")}, ${friend.km ? `${n0(friend.km)} km, ` : ""}${plural(friend.places.length, "place")}. Add your ${friend.year} trips to put yours beside it`, a: b, b: null, both: null, races: [] };
}

const summary = (f) =>
  [
    ["Trips", n0(f.list.length)],
    f.km > 0 ? ["Distance", `${n0(f.km)} km`] : null,
    f.minutes > 0 ? ["On board", duration(f.minutes * 60000)] : null,
    ["Places", n0(f.places.length)],
    f.seen.length ? ["Within 15 min", `${f.onTime} of ${f.seen.length}`] : null,
    f.longest ? ["Longest", `${f.longest.j.from.code} → ${stopOf(f.longest.j).code}`] : null,
  ].filter(Boolean);

/** The words that go with a year when it's sent. */
export const yearText = (f) => `${f.year === LIFETIME ? "My travel life" : `My ${f.year} in travel`}: ${[plural(f.list.length, "trip"), f.km > 0 ? `${n0(f.km)} km` : null, plural(f.places.length, "place")].filter(Boolean).join(", ")}.`;
