// Know before you go: what Track can tell you about a trip you've saved, built up as the data
// arrives. Facts from the trip itself first (no network), then free live sources, one request at
// a time with a pause between them, so nobody's server sees a burst from us.
//
//   Trains:  the route (stops on your stretch, the longest halt, average speed, platforms),
//            the last few runs at your station as a chart, the on-time rating there,
//            the weather when you arrive, and whether it's light out.
//   Flights: the last two weeks of this flight number as a chart and findings, the plane it
//            usually is, the weather when you land, and whether it's light out.
//
// Flights more than two days off are read from today's run of the same number: that comes
// from the free FlightAware page and never spends the paid flight-data quota.

import { atLocal, clock, greatCircle, hm, median, dtf, h, svg, todayIn, addDays, IST, duration, LATE_FROM, flightArrival, flightDeparture, delayChip, cancelNotice } from "./util.js";
import { icons, weatherLook } from "./icons.js";
import { weatherAt } from "./api.js";
import { sunOnTrip } from "./sun.js";
import { airportGeo } from "./places.js";
import { stopOf, isFlight, recordFlight, recordRun, isPast } from "./journeys.js";
import { runEnd } from "./run-end.js";
import { flightInsights, lateText } from "./insights.js";
import { delayBars } from "./charts.js";
import { logRun, runsAt } from "./run-log.js";
import { nowDelay, projectRun } from "./projection.js";
import { get as getLive, peek, stampOf } from "./live.js";

const GAP_MS = 700; // between requests to the same service
const memo = new Map(); // per session: key → { at, value }
/** Drop what's cached (after you told Track something about a run, so Today shows it at once). */
export const forgetLive = () => memo.clear();
const KEEP_MS = 20 * 60000;

async function cached(key, fn) {
  const hit = memo.get(key);
  if (hit && (hit.pending || Date.now() - hit.at < KEEP_MS)) return hit.promise;
  // The promise is kept from the start, so two asks at once share one request
  const entry = { at: Date.now(), pending: true };
  entry.promise = Promise.resolve()
    .then(fn)
    .finally(() => ((entry.pending = false), (entry.at = Date.now())));
  memo.set(key, entry);
  return entry.promise;
}

/**
 * One request per train or flight run, shared by everything that needs it at the same moment
 * (Today's pass, the auto-pin, the trip's record), and kept as long as that run's agreed check
 * pattern says (README "Freshness and caching"): a flight two days off isn't asked again every
 * time Today redraws.
 */
export function sharedRun(kind, no, date, { force = false } = {}) {
  return getLive(kind, no, date, { maxAgeMs: force ? 0 : undefined }).catch(() => null);
}
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---------------- what the trip itself says ---------------- */

function partOfDay(iso, tz) {
  const hr = Number(dtf("en-GB", { hour: "numeric", hourCycle: "h23", timeZone: tz }).format(new Date(iso)));
  return hr < 5 ? "Night" : hr < 8 ? "Early morning" : hr < 12 ? "Morning" : hr < 17 ? "Afternoon" : hr < 20 ? "Evening" : "Night";
}
function offsetMin(iso, tz) {
  const d = new Date(iso);
  const local = new Date(d.toLocaleString("en-US", { timeZone: tz }));
  const utc = new Date(d.toLocaleString("en-US", { timeZone: "UTC" }));
  return Math.round((local - utc) / 60000);
}

export function tripNuggets(j) {
  const fl = isFlight(j);
  const tzA = j.depTz || IST;
  const tzB = j.arrTz || tzA;
  const mins = j.schedMin ?? (j.arr ? Math.round((Date.parse(j.arr) - Date.parse(j.dep)) / 60000) : null);
  const km = j.km || null;
  const out = [];
  if (km) out.push({ icon: "distance", value: `${Math.round(km).toLocaleString("en-US")} km`, label: fl ? "in a straight line" : "by rail" });
  if (mins) out.push({ icon: "timer", value: duration(mins * 60000), label: fl ? "gate to gate" : "by the timetable" });
  if (km && mins && !fl) out.push({ icon: "timer", value: `${Math.round(km / (mins / 60))} km/h`, label: "average, halts included" });
  out.push({ icon: !fl ? "trainFront" : partOfDay(j.dep, tzA) === "Night" ? "moon" : "sun", value: partOfDay(j.dep, tzA), label: "when you leave" });
  if (fl && j.arr) {
    const diff = offsetMin(j.arr, tzB) - offsetMin(j.dep, tzA);
    if (diff) out.push({ icon: "globe", value: `${diff > 0 ? "+" : "−"}${Math.floor(Math.abs(diff) / 60)}h${Math.abs(diff) % 60 ? ` ${Math.abs(diff) % 60}m` : ""}`, label: "clock change on landing" });
  }
  const dayA = dtf("en-CA", { timeZone: tzA }).format(new Date(j.dep));
  const dayB = j.arr ? dtf("en-CA", { timeZone: tzB }).format(new Date(j.arr)) : dayA;
  if (dayB > dayA) out.push({ icon: "moon", value: "Overnight", label: "you arrive the next day" });
  return out;
}

/* ---------------- train: the route and recent runs ---------------- */

/** From one run's stop list: your stretch of the route. */
export function routeFacts(run, fromCode, toCode) {
  const halts = (run?.stops || []).filter((s) => s.halts);
  const a = halts.findIndex((s) => s.code === fromCode);
  const b = halts.findIndex((s) => s.code === toCode);
  if (a < 0 || b <= a) return null;
  const mid = halts.slice(a + 1, b);
  const longest = mid.reduce((x, s) => ((s.haltMin || 0) > (x?.haltMin || 0) ? s : x), null);
  return {
    stops: mid.length,
    longest: longest && longest.haltMin >= 5 ? { name: longest.name, min: longest.haltMin } : null,
    fromPf: halts[a].platform || null,
    toPf: halts[b].platform || null,
    rating: Number.isFinite(halts[b].onTimeRating) ? halts[b].onTimeRating : null,
    to: halts[b],
  };
}

/** A run's delay at your station, or at the last station that day's run reported before it. */
export function delayOnRun(run, toCode) {
  const halts = (run?.stops || []).filter((s) => s.halts);
  const at = (s) => (s.passed ? s.delay?.arr ?? s.delay?.dep : null);
  const target = halts.find((s) => s.code === toCode);
  if (target && Number.isFinite(at(target))) return { delay: at(target), where: target.name, mine: true };
  const upTo = target ? halts.filter((s) => s.km <= target.km) : halts;
  const last = [...upTo].reverse().find((s) => Number.isFinite(at(s)) && s.km > 0);
  return last ? { delay: at(last), where: last.name, mine: false } : null;
}

/* ---------------- the section ---------------- */

const tile = (n) => h("div", { class: "kn-tile" }, h("span", { class: "kn-ic" }, svg(icons[n.icon] || icons.info)), h("b", { text: n.value }), h("small", { text: n.label }));

export function knowBefore(j) {
  const fl = isFlight(j);
  const status = h("p", { class: "kn-status", role: "status" }, h("span", { class: "dots", "aria-hidden": "true" }, h("i"), h("i"), h("i")), h("span", { text: fl ? "Reading this flight's last two weeks…" : "Reading this train's last few runs…" }));
  const more = h("div", { class: "kn-more" });
  const node = h(
    "section",
    { class: `know ${fl ? "flight" : "train"}`, "aria-label": "Know before you go" },
    h("p", { class: "in-kicker", text: "Know before you go" }),
    h("div", { class: "kn-tiles" }, tripNuggets(j).map(tile)),
    more,
    status
  );
  const add = (...kids) => node.isConnected && more.append(...kids.filter(Boolean));
  const say = (text) => (status.lastChild.textContent = text);
  const done = () => status.remove();
  // Start once the sheet has drawn; stop quietly if it closes.
  setTimeout(() => (fl ? flightPart(j, add, say) : trainPart(j, add, say)).catch(() => {}).finally(done), 250);
  return node;
}

/** The forecast at a place for an arrival time: { temp, label, icon, dark, sunrise, sunset } or null. */
export async function arrivalWeather(lat, lon, arrIso) {
  if (lat == null || lon == null || !arrIso) return null;
  const w = await weatherAt(lat, lon);
  const tz = w.tz || IST;
  const local = dtf("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" }).format(new Date(arrIso)).replace(", ", "T").replace(/T(\d{2}).*$/, "T$1:00");
  const i = w.hourly?.time?.indexOf(local);
  if (i == null || i < 0) return null;
  const di = w.daily?.date?.indexOf(local.slice(0, 10)) ?? -1;
  const sunrise = di >= 0 ? w.daily.sunrise[di] : null;
  const sunset = di >= 0 ? w.daily.sunset[di] : null;
  const at = Date.parse(arrIso);
  const dark = sunrise && sunset ? at < atLocal(w, sunrise) || at >= atLocal(w, sunset) : false;
  const look = weatherLook(w.hourly.code[i], !dark);
  return { temp: Math.round(w.hourly.temp[i]), code: w.hourly.code[i], label: look.label, icon: look.icon, dark, sunrise, sunset };
}

/** Where a saved trip arrives, from free sources: { lat, lon } or null. */
export async function arrivalPlace(j) {
  const today = todayIn(IST);
  if (isFlight(j)) {
    const near = Math.abs((Date.parse(`${j.startDate}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86400000) <= 2;
    const date = near ? j.startDate : today;
    const f = await sharedRun("flight", j.no, date);
    return f?.arrival?.lat != null ? { lat: f.arrival.lat, lon: f.arrival.lon } : null;
  }
  const run = await sharedRun("train", j.no, today);
  const s = (run?.stops || []).find((x) => x.code === stopOf(j).code);
  return s?.lat != null ? { lat: s.lat, lon: s.lon } : null;
}

async function weatherBlock(lat, lon, arrIso, placeName) {
  if (lat == null || lon == null || !arrIso) return null;
  const ahead = Date.parse(arrIso) - Date.now();
  if (ahead > 3.5 * 86400000 || ahead < -3 * 3600000)
    return h("div", { class: "kn-card kn-wx" }, h("span", { class: "kn-wx-ic" }, svg(icons.cloud)), h("div", {}, h("b", { text: `Weather in ${placeName}` }), h("small", { text: "The forecast for when you arrive opens about 3 days before." })));
  const x = await arrivalWeather(lat, lon, arrIso);
  if (!x) return null;
  const { dark, sunrise, sunset } = x;
  const wall = (t) => hm(t.slice(11)); // already the place's own time, in the clock you chose
  const look = { icon: x.icon, label: x.label };
  const temp = x.temp;
  const light = sunrise && sunset ? (dark ? `It'll be dark: sunrise ${wall(sunrise)}, sunset ${wall(sunset)}.` : `Daylight: the sun sets at ${wall(sunset)}.`) : "";
  return h(
    "div",
    { class: `kn-card kn-wx ${dark ? "night" : "day"}` },
    h("span", { class: "kn-wx-ic" }, svg(look.icon)),
    h("div", {}, h("b", {}, `${temp}°C in ${placeName}`), h("small", { text: `When you arrive: ${look.label}. ${light}` }))
  );
}

/**
 * Which side the sun is on: the sunrises and sunsets on the way, else where it sits for most of a
 * day trip. path: [{ lon, lat, t, name? }]. Null when it's dark all the way, or on neither side.
 */
export function sunWords(path, tz = IST) {
  const s = sunOnTrip(path);
  if (!s) return null;
  const events = s.events.filter((e) => e.side);
  if (events.length) {
    const title = events.map((e) => `${e.kind} on the ${e.side}`).join(", ");
    const text = events.map((e) => `about ${clock(new Date(e.t).toISOString(), tz)}${e.near ? ` near ${e.near}` : ""}`).join(", then ");
    return { kind: events[0].kind, side: events[0].side, title: title[0].toUpperCase() + title.slice(1), text: `${text[0].toUpperCase()}${text.slice(1)}.` };
  }
  const side = s.left > s.right ? "left" : "right";
  if (s.day < 60 || s[side] < s.day * 0.6) return null;
  const about = (m) => duration(Math.round(m / 5) * 5 * 60000);
  return { kind: "sun", side, title: `Sun mostly on the ${side}`, text: s[side] > s.day * 0.95 ? `For all of the ${about(s.day)} it's up.` : `For about ${about(s[side])} of the ${about(s.day)} it's up.` };
}
function sunCard(path, fl, tz) {
  const w = sunWords(path, tz);
  if (!w) return null;
  return h(
    "div",
    { class: `kn-card kn-sun ${w.side} ${w.kind}` },
    h("div", { class: "sun-art", "aria-hidden": "true" }, h("i", { class: "sun-orb" }), svg(fl ? icons.jetNarrow : icons.trainFront)),
    h("div", {}, h("b", { text: w.title }), h("small", { text: `${w.text} Facing the way the ${fl ? "plane flies, on the straight route" : "train goes, by the timetable"}.` }))
  );
}
/** A train's halts from your station to your stop, moved to your day. */
export function haltPath(run, j, to) {
  const halts = (run?.stops || []).filter((s) => s.halts);
  const [a, b] = [halts.findIndex((s) => s.code === j.from.code), halts.findIndex((s) => s.code === to)];
  const [mine, its] = [Date.parse(j.dep), Date.parse(halts[a]?.sched?.dep || "")];
  if (a < 0 || b <= a || !Number.isFinite(mine - its)) return [];
  const shift = Math.round((mine - its) / 86400000) * 86400000;
  return halts.slice(a, b + 1).flatMap((s, i, all) =>
    [i ? s.sched?.arr : null, i < all.length - 1 ? s.sched?.dep : null].filter(Boolean).map((t) => ({ lon: s.lon ?? NaN, lat: s.lat ?? NaN, t: Date.parse(t) + shift, name: s.name.replace(/\s*\(.*\)$/, "") }))
  );
}

async function trainPart(j, add, say) {
  const to = stopOf(j).code;
  const today = todayIn(IST);
  const dates = [today, addDays(today, -1), addDays(today, -2), addDays(today, -3)];
  const runs = [];
  for (const d of dates) {
    const run = await sharedRun("train", j.no, d);
    if (run) runs.push({ date: d, run });
    if (runs.length === 1 && d === today) {
      // The first one carries the timetable: show the route straight away
      const f = routeFacts(run, j.from.code, to);
      if (f) add(routeCard(f, j));
    }
    await pause(GAP_MS);
  }
  if (!runs.length) return say("No recent runs to read yet.");
  const facts = routeFacts(runs[0].run, j.from.code, to);
  if (facts && !runs.some((r) => r.date === today)) add(routeCard(facts, j));
  add(sunCard(haltPath(runs[0].run, j, to), false, IST));
  // Recent runs at your station
  const rows = runs
    .map((r) => ({ r, d: delayOnRun(r.run, to) }))
    .filter((x) => x.d && x.r.run.status?.phase !== "not_started")
    .reverse();
  if (rows.length) {
    const wd = (iso) => dtf("en-GB", { weekday: "short", timeZone: "UTC" }).format(new Date(`${iso}T12:00:00Z`));
    const usual = median(rows.map((x) => x.d.delay));
    const readout = h("p", { class: "in-readout", text: "Tap a day to see it." });
    add(
      h(
        "div",
        { class: "kn-card kn-chart" },
        h("b", { text: rows.length === 1 ? `Last run: ${lateText(usual)}` : `Recent runs: usually ${lateText(usual)}` }),
        h("small", { text: rows.every((x) => x.d.mine) ? `At ${stopOf(j).name}, the last ${rows.length} days` : `At ${stopOf(j).name} where reported, else the last station reported that day` }),
        delayBars(
          rows.map((x) => ({ label: wd(x.r.date), value: x.d.delay, spoken: `${wd(x.r.date)}: ${lateText(x.d.delay)} at ${x.d.where}` })),
          { usual, height: 96, label: `Recent runs at ${stopOf(j).name}`, onPick: (row) => (readout.textContent = row.spoken) }
        ),
        readout
      )
    );
  }
  if (facts?.rating != null) add(h("div", { class: "kn-card kn-line" }, svg(icons.check), h("span", {}, h("b", { text: `${facts.rating}/10` }), ` on-time rating at ${facts.to.name}, RailYatri's, from many more runs.`)));
  // Weather when you arrive
  if (facts?.to?.lat != null) {
    say("Checking the weather where you arrive…");
    await pause(GAP_MS);
    add(await weatherBlock(facts.to.lat, facts.to.lon, j.arr, stopOf(j).name.replace(/\s*\(.*\)$/, "")).catch(() => null));
  }
}

function routeCard(f, j) {
  const bits = [
    h("span", {}, h("b", { text: String(f.stops) }), f.stops === 1 ? " stop on your stretch" : " stops on your stretch"),
    f.longest ? h("span", {}, "Longest halt: ", h("b", { text: `${f.longest.min} min` }), ` at ${f.longest.name}`) : null,
    f.fromPf ? h("span", {}, "Usually leaves ", j.from.name.replace(/\s*\(.*\)$/, ""), " from ", h("b", { text: `platform ${f.fromPf}` })) : null,
    f.toPf ? h("span", {}, "Usually arrives on ", h("b", { text: `platform ${f.toPf}` })) : null,
  ].filter(Boolean);
  return h("div", { class: "kn-card kn-route" }, h("span", { class: "kn-route-ic" }, svg(icons.ends)), h("div", { class: "kn-route-lines" }, bits));
}

async function flightPart(j, add, say) {
  const g = await airportGeo();
  const [from, to] = [g[j.from.code], g[j.to.code]];
  const [t0, t1] = [Date.parse(j.dep), Date.parse(j.arr)];
  if (from && to && t1 > t0 && !j.noTimes) {
    const line = greatCircle([from[1], from[0]], [to[1], to[0]], 48);
    add(sunCard(line.map(([lon, lat], i) => ({ lon, lat, t: t0 + ((t1 - t0) * i) / (line.length - 1) })), true, j.depTz || IST));
  }
  const today = todayIn(IST);
  const near = Math.abs((Date.parse(`${j.startDate}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86400000) <= 2;
  const date = near ? j.startDate : today; // never a far date: that would reach the paid source
  const f = await sharedRun("flight", j.no, date);
  if (!f) return say("This flight's recent days aren't available right now.");
  const ins = flightInsights(f);
  if (ins) {
    const rows = (f.history || [])
      .filter((x) => x.cancelled || Number.isFinite(x.depDelay))
      .slice()
      .reverse()
      .map((x) => {
        const label = dtf("en-GB", { weekday: "short", day: "numeric", timeZone: "UTC" }).format(new Date(`${x.date}T12:00:00Z`));
        return { label, value: x.cancelled ? null : x.depDelay, cancelled: x.cancelled, spoken: x.cancelled ? `${label}: cancelled` : `${label}: left ${lateText(x.depDelay)}` };
      });
    const readout = h("p", { class: "in-readout", text: "Tap a day to see it." });
    add(
      h(
        "div",
        { class: "kn-card kn-chart" },
        h("b", { text: ins.forecast }),
        h("small", { text: `${ins.headline}. ${ins.basis}.` }),
        delayBars(rows, { usual: ins.typical, height: 96, label: `Departure delay over the last ${ins.days} days`, onPick: (row) => (readout.textContent = row.spoken) }),
        readout
      ),
      ins.points.length ? h("ul", { class: "in-points kn-points" }, ins.points.slice(0, 4).map((p) => h("li", { class: `t-${p.tone}` }, h("span", { class: "in-mark" }, svg(icons[p.icon] || icons.info)), h("span", { text: p.text })))) : null
    );
  }
  if (f.aircraft?.model) add(h("div", { class: "kn-card kn-line" }, svg(icons.plane), h("span", {}, "Today it's ", h("b", { text: f.aircraft.model }), ". Planes can change on the day; Track tells you if yours does.")));
  say("Checking the weather where you land…");
  await pause(GAP_MS);
  add(await weatherBlock(f.arrival?.lat, f.arrival?.lon, j.arr, j.to.name).catch(() => null));
}

/** The last runs before this one at your station: { rows: [{ date, delay, where, mine }], own }, or null. */
export async function recentRuns({ no, date, stopCode, stopName }) {
  const live = await cached(`runs|${no}|${date}|${stopCode}`, async () => {
    const out = [];
    for (const n of [1, 2, 3]) {
      const d = addDays(date, -n);
      // The live source keeps 3 days: an older day can only fail, so it isn't asked for
      if (d < addDays(todayIn(IST), -3)) continue;
      const run = await sharedRun("train", no, d);
      logRun(no, d, run);
      const x = run && run.status?.phase !== "not_started" ? delayOnRun(run, stopCode) : null;
      if (x) out.push({ date: d, ...x });
      if (n < 3) await pause(GAP_MS);
    }
    return out.reverse();
  });
  // Older runs Track has read on this phone, where they reported your station
  const kept = runsAt(no, stopCode, date).map((x) => ({ ...x, where: stopName, mine: true }));
  const days = new Set(kept.map((x) => x.date));
  // With enough of them, only real reports from your station count; else the last few days as they are
  const own = kept.length > 3;
  const rows = own ? kept : [...kept, ...live.filter((x) => !days.has(x.date))].sort((a, b) => a.date.localeCompare(b.date));
  return rows.length ? { rows, own } : null;
}

/**
 * For the train's live page: the last three runs before this one, at your station, as a chart.
 * Read once per session (the page redraws on every refresh; this doesn't refetch).
 */
export function recentRunsCard({ no, date, stopCode, stopName }) {
  const body = h("div", { class: "kn-more" }, h("p", { class: "kn-status" }, h("span", { class: "dots", "aria-hidden": "true" }, h("i"), h("i"), h("i")), h("span", { text: "Reading the last few runs" })));
  const kicker = h("p", { class: "in-kicker", text: "Recent runs" });
  const node = h("section", { class: "insight kn-runs", "aria-label": "Recent runs" }, kicker, body);
  const key = `runs|${no}|${date}|${stopCode}`;
  (async () => {
    const live = await cached(key, async () => {
      const out = [];
      for (const n of [1, 2, 3]) {
        const d = addDays(date, -n);
        // The live source keeps 3 days: an older day can only fail, so it isn't asked for
        if (d < addDays(todayIn(IST), -3)) continue;
        const run = await sharedRun("train", no, d);
        logRun(no, d, run);
        const x = run && run.status?.phase !== "not_started" ? delayOnRun(run, stopCode) : null;
        if (x) out.push({ date: d, ...x });
        if (n < 3) await pause(GAP_MS);
      }
      return out.reverse();
    });
    // Older runs Track has read on this phone, where they reported your station
    const at = String(stopName).replace(/\s*\(.*\)$/, "");
    const kept = runsAt(no, stopCode, date).map((x) => ({ ...x, where: stopName, mine: true }));
    const days = new Set(kept.map((x) => x.date));
    // With enough of them, only real reports from your station count; else the last few days as they are
    const own = kept.length > 3;
    const rows = own ? kept : [...kept, ...live.filter((x) => !days.has(x.date))].sort((a, b) => a.date.localeCompare(b.date));
    if (!rows.length) return node.remove();
    const wd = (iso) => dtf("en-GB", { weekday: "short", day: "numeric", timeZone: "UTC" }).format(new Date(`${iso}T12:00:00Z`));
    const long = (iso) => dtf("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${iso}T12:00:00Z`));
    const usual = median(rows.map((x) => x.delay));
    const shown = rows.slice(-7); // a bar each, wide enough to tap
    const readout = h("p", { class: "in-readout", text: "Tap a day to see it." });
    const sub = own
      ? `${rows.length} runs Track has read on this phone since ${long(rows[0].date)}`
      : rows.every((x) => x.mine)
        ? rows.length === 1 ? "Read from the live source" : `The last ${rows.length} runs, read from the live source`
        : "Where a day's run didn't report your station, its last reported stop is used";
    body.replaceChildren(
      h("h3", { class: "in-title", text: rows.length === 1 ? `Last run: ${lateText(usual)} at ${rows[0].where}` : `Usually ${lateText(usual)} at ${at}` }),
      h("p", { class: "in-sub", text: sub }),
      h("div", { class: "in-chart" }, delayBars(shown.map((x) => ({ label: wd(x.date), value: x.delay, spoken: `${wd(x.date)}: ${lateText(x.delay)} at ${x.where}` })), { usual, height: 96, label: `Recent runs at ${stopName}`, onPick: (row) => (readout.textContent = row.spoken) })),
      readout
    );
  })().catch(() => node.remove());
  return node;
}


/* ---------------- the boarding pass, live ---------------- */

/**
 * Live status for a saved trip within the next day: { chip: { cls, text }, gate, terminal,
 * platform, dep } or null. Feeds the change log as it goes. Worked out afresh from the shared
 * copy of the run every time (live.js), so it always says what every other screen says.
 */
/** How late the train got to a stop, from its actual time there. */
function stopDelay(run, code) {
  const s = (run?.stops || []).find((x) => x.code === code);
  if (!s?.actual?.arr || !s.sched?.arr) return null;
  return s.delay?.arr ?? Math.round((Date.parse(s.actual.arr) - Date.parse(s.sched.arr)) / 60000);
}

// Each copy of a run is saved into the trip's record once. Saving changes the trip, which repaints
// Today, which reads the status again: recording every time would go round for ever.
const recorded = new WeakSet();

/** Within a day of leaving and not over (reported in, or past its expected time, not just the timetable's). */
const inWindow = (j, now) => Date.parse(j.dep) - now <= 24 * 3600000 && !isPast(j, now) && (isFlight(j) || j.startDate <= todayIn(IST));

export async function liveStatus(j, now = Date.now()) {
  if (!inWindow(j, now)) return null;
  const run = await sharedRun(isFlight(j) ? "flight" : "train", j.no, j.startDate);
  if (run && !recorded.has(run)) {
    recorded.add(run); // once per copy: saving it repaints
    if (isFlight(j)) recordFlight(run);
    else recordRun(j.no, j.startDate, run);
  }
  return run ? statusOf(j, run, now) : null;
}

/** The same, from the copy this phone already holds, if it's from the last day. Asks nobody. */
export function heldStatus(j, now = Date.now()) {
  if (!inWindow(j, now)) return null;
  const run = peek(isFlight(j) ? "flight" : "train", j.no, j.startDate);
  return run && now - stampOf(run) < 24 * 3600000 ? statusOf(j, run, now) : null;
}

/** What a run's copy says about a trip: one reading, for Today's pass, My trips and the pass itself. */
function statusOf(j, run, now) {
  // Per trip, not per train: two people on one train get off at different stops
  let value = null;
  // "On time" means what it does everywhere (under 5 min, see util.js); later says its minutes
  // On time is under 5 min either way; early is said as early, not passed off as on time
  // The same words and colours as the island and the trip page (util.js delayChip): no chip at
  // all when no delay has been reported, never an "On time" by default
  const step = (d) => delayChip(d);
  if (isFlight(j)) {
    const f = run;
    const ph = f.status?.phase;
    const arr = f.arrival || {};
    // Still "in the air" half an hour after it was due, with no live position: landing not reported
    const due = Date.parse(arr.liveEta || arr.revised || arr.sched || "");
    const fresh = f.position?.source === "live" && now - Date.parse(f.position.at || 0) < 15 * 60000;
    const quiet = ph === "air" && !fresh && Number.isFinite(due) && now > due + 30 * 60000;
    // The same arrival time and lateness as the flight's page, island and share card
    const fa = flightArrival(f);
    const raw = f.status?.raw || "";
    const chip =
      ph === "cancelled" ? { cls: "bad", text: "Cancelled" }
      : ph === "diverted" ? { cls: "bad", text: "Diverted" }
      : quiet ? { cls: "info", text: "Not reported" }
      : ph === "air" ? (Math.abs(fa.delay ?? 0) >= LATE_FROM ? step(fa.delay) : { cls: "ok", text: "In the air" })
      : ph === "landed" ? step(fa.delay)
      // The airline's own word at the gate, as the island shows it
      : /Boarding/.test(raw) ? { cls: "accent", text: "Boarding" }
      : /GateClosed/.test(raw) ? { cls: "late", text: "Gate closed" }
      : step(flightDeparture(f).delay);
    value = {
      chip,
      stage: ph === "landed" ? "Landed" : quiet ? "Not reported" : ph === "air" ? "On its way" : ph === "cancelled" ? "Cancelled" : ph === "diverted" ? "Diverted" : null,
      gate: f.departure?.gate || null,
      terminal: f.departure?.terminal || null,
      // after landing, what you look for: the belt and the arrival terminal
      belt: arr.belt || null,
      arrTerminal: arr.terminal || null,
      // Leaving the gate, as the flight page and the trip's record count it
      dep: flightDeparture(f).time,
      // The same landing time as the flight's page and island
      arr: fa.time,
      arrSoft: fa.soft,
    };
  } else {
    const snapHalts = (run.stops || []).filter((x) => x.halts);
    const a = snapHalts.find((x) => x.code === j.from.code);
    const ph = run.status?.phase;
    // How late it is now, from the latest report: the same figure as the island and the trip page
    const delay = nowDelay(run) ?? (a && !a.passed ? (a.delay?.dep ?? run.status?.delayMin) : run.status?.delayMin);
    const end = runEnd(run, stopOf(j).code, now);
    const chip =
      ph === "cancelled"
        ? { cls: "bad", text: "Cancelled" }
        : ph === "not_started"
          ? cancelNotice(run) || { cls: "info", text: "Not started yet" }
          : ph === "arrived" || end.state === "arrived" || end.state === "you"
            ? step(stopDelay(run, stopOf(j).code)) // the pass already says "Arrived": the chip says how late
            : end.state === "unreported"
              ? { cls: "info", text: "Not reported" }
              : step(delay);
    // Times at your two stations, worked out the way the trip page does (projected from the latest report)
    const pj = projectRun(run, now);
    const pa = pj.stops.find((x) => x.code === j.from.code);
    const pb = pj.stops.find((x) => x.code === stopOf(j).code);
    const arrAt = pb ? pb.actual?.arr || (end.state === "unreported" ? end.expected : pb.expected?.arr) || pb.sched?.arr : null;
    value = {
      chip,
      stage:
        ph === "cancelled" ? "Cancelled"
        : end.state === "arrived" || end.state === "you" ? "Arrived"
        : end.state === "unreported" ? "Not reported"
        : ph === "running" && (pa?.passed || pa?.actual?.dep) ? "On its way"
        : null, // not left yet: the countdown stays
      platform: a?.platform || null,
      dep: pa ? pa.actual?.dep || pa.expected?.dep || pa.sched?.dep : a ? a.expected?.dep || a.actual?.dep || a.sched?.dep : null,
      // a projected departure (no report at your station yet) is a guess: "~" on the pass
      depSoft: !!pa && !pa.actual?.dep && !!pa.est?.dep,
      arr: arrAt,
      arrSoft: !pb?.actual?.arr,
    };
  }
  return value;
}

/** A logged change in words: "Gate 14 → 22", "Leaves 10:30 PM → 10:55 PM". */
export function describeChange(c, j) {
  const tzA = j.depTz || IST;
  const tzB = j.arrTz || tzA;
  const t = (iso, tz) => dtf("en-GB", { timeZone: tz, hour: "numeric", minute: "2-digit", hour12: true }).format(new Date(iso)).replace(/\s?am$/i, " AM").replace(/\s?pm$/i, " PM");
  switch (c.key) {
    case "dep":
      return `Leaves ${t(c.from, tzA)} → ${t(c.to, tzA)}`;
    case "arr":
      return `Arrives ${t(c.from, tzB)} → ${t(c.to, tzB)}`;
    case "gate":
      return `Gate ${c.from} → ${c.to}`;
    case "terminal":
      return `Terminal ${c.from} → ${c.to}`;
    case "belt":
      return `Bag belt ${c.from} → ${c.to}`;
    case "platform":
      return `Platform ${c.from} → ${c.to}`;
    case "toPlatform":
      return `Arrival platform ${c.from} → ${c.to}`;
    case "plane":
      return `Plane ${c.from} → ${c.to}`;
    case "cancelled":
      return "Cancelled";
    default:
      return `${c.key}: ${c.from} → ${c.to}`;
  }
}
