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

import { h, svg, todayIn, addDays, IST, duration, LATE_FROM, fmtMin } from "./util.js";
import { icons, weatherLook } from "./icons.js";
import { api, weatherAt } from "./api.js";
import { loadAirports, airportByCode } from "./airports.js";
import { stopOf, isFlight, recordFlight, recordRun, isPast } from "./journeys.js";
import { runEnd } from "./run-end.js";
import { flightInsights, lateText } from "./insights.js";
import { delayBars } from "./charts.js";
import { nowDelay, projectRun } from "./projection.js";
import { flightCadence } from "./cadence.js";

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
const runs = new Map();
export function sharedRun(kind, no, date, { force = false } = {}) {
  const k = `${kind}|${no}|${date}`;
  const hit = runs.get(k);
  if (!force && hit && (hit.pending || Date.now() - hit.at < hit.ttl)) return hit.promise;
  const entry = { at: Date.now(), ttl: LIVE_MS, pending: true };
  entry.promise = api(`/api/${kind}`, { no, date }, { timeout: kind === "flight" ? 20000 : 15000, retries: 0 })
    .then((d) => {
      entry.ttl = kind === "flight" ? Math.max(60000, flightCadence(d).ms || LIVE_MS) : LIVE_MS;
      return d;
    })
    .catch(() => ((entry.ttl = 60000), null))
    .finally(() => ((entry.pending = false), (entry.at = Date.now())));
  runs.set(k, entry);
  return entry.promise;
}
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---------------- what the trip itself says ---------------- */

function partOfDay(iso, tz) {
  const hr = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hour12: false, timeZone: tz }).format(new Date(iso)));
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
  if (km) out.push({ icon: "route", value: `${Math.round(km).toLocaleString("en-IN")} km`, label: fl ? "in a straight line" : "by rail" });
  if (mins) out.push({ icon: "clock", value: duration(mins * 60000), label: fl ? "gate to gate" : "on the move" });
  if (km && mins && !fl) out.push({ icon: "timer", value: `${Math.round(km / (mins / 60))} km/h`, label: "average, halts included" });
  out.push({ icon: fl ? "sun" : "trainFront", value: partOfDay(j.dep, tzA), label: "when you leave" });
  if (fl && j.arr) {
    const diff = offsetMin(j.arr, tzB) - offsetMin(j.dep, tzA);
    if (diff) out.push({ icon: "globe", value: `${diff > 0 ? "+" : "−"}${Math.floor(Math.abs(diff) / 60)}h${Math.abs(diff) % 60 ? ` ${Math.abs(diff) % 60}m` : ""}`, label: "clock change on landing" });
  }
  const dayA = new Intl.DateTimeFormat("en-CA", { timeZone: tzA }).format(new Date(j.dep));
  const dayB = j.arr ? new Intl.DateTimeFormat("en-CA", { timeZone: tzB }).format(new Date(j.arr)) : dayA;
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
  const local = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hour12: false }).format(new Date(arrIso)).replace(", ", "T").replace(/T(\d{2}).*$/, "T$1:00");
  const i = w.hourly?.time?.indexOf(local);
  if (i == null || i < 0) return null;
  const di = w.daily?.date?.indexOf(local.slice(0, 10)) ?? -1;
  const sunrise = di >= 0 ? w.daily.sunrise[di] : null;
  const sunset = di >= 0 ? w.daily.sunset[di] : null;
  const dark = sunrise && sunset ? local < sunrise.slice(0, 13) + ":00" || local >= sunset.slice(0, 13) + ":00" : false;
  const look = weatherLook(w.hourly.code[i], !dark);
  return { temp: Math.round(w.hourly.temp[i]), label: look.label, icon: look.icon, dark, sunrise, sunset };
}

/** Where a saved trip arrives, from free sources: { lat, lon } or null. */
export async function arrivalPlace(j) {
  const today = todayIn(IST);
  if (isFlight(j)) {
    const near = Math.abs((Date.parse(`${j.startDate}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86400000) <= 2;
    const date = near ? j.startDate : today;
    const f = await cached(`flight|${j.no}|${date}`, () => api("/api/flight", { no: j.no, date }, { timeout: 20000, retries: 0 }).catch(() => null));
    return f?.arrival?.lat != null ? { lat: f.arrival.lat, lon: f.arrival.lon } : null;
  }
  const run = await cached(`train|${j.no}|${today}`, () => api("/api/train", { no: j.no, date: today }, { timeout: 15000, retries: 0 }).catch(() => null));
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
  const look = { icon: x.icon, label: x.label };
  const temp = x.temp;
  const light = sunrise && sunset ? (dark ? `It'll be dark: sunrise ${sunrise.slice(11)}, sunset ${sunset.slice(11)}.` : `Daylight: the sun sets at ${sunset.slice(11)}.`) : "";
  return h(
    "div",
    { class: `kn-card kn-wx ${dark ? "night" : "day"}` },
    h("span", { class: "kn-wx-ic" }, svg(look.icon)),
    h("div", {}, h("b", {}, `${temp}°C in ${placeName}`), h("small", { text: `When you arrive: ${look.label}. ${light}` }))
  );
}

async function trainPart(j, add, say) {
  const to = stopOf(j).code;
  const today = todayIn(IST);
  const dates = [today, addDays(today, -1), addDays(today, -2), addDays(today, -3)];
  const runs = [];
  for (const d of dates) {
    const run = await cached(`train|${j.no}|${d}`, () => api("/api/train", { no: j.no, date: d }, { timeout: 15000, retries: 0 }).catch(() => null));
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
  // Recent runs at your station
  const rows = runs
    .map((r) => ({ r, d: delayOnRun(r.run, to) }))
    .filter((x) => x.d && x.r.run.status?.phase !== "not_started")
    .reverse();
  if (rows.length) {
    const wd = (iso) => new Intl.DateTimeFormat("en-GB", { weekday: "short", timeZone: "UTC" }).format(new Date(`${iso}T12:00:00Z`));
    const vals = rows.map((x) => x.d.delay).sort((a, b) => a - b);
    const usual = vals[Math.floor(vals.length / 2)];
    const readout = h("p", { class: "in-readout", text: "Tap a day to see it." });
    add(
      h(
        "div",
        { class: "kn-card kn-chart" },
        h("b", { text: `Recent runs: usually ${lateText(usual)}` }),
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
  return h("div", { class: "kn-card kn-route" }, h("span", { class: "kn-route-ic" }, svg(icons.route)), h("div", { class: "kn-route-lines" }, bits));
}

async function flightPart(j, add, say) {
  const today = todayIn(IST);
  const near = Math.abs((Date.parse(`${j.startDate}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86400000) <= 2;
  const date = near ? j.startDate : today; // never a far date: that would reach the paid source
  const f = await cached(`flight|${j.no}|${date}`, () => api("/api/flight", { no: j.no, date }, { timeout: 20000, retries: 0 }).catch(() => null));
  if (!f) return say("This flight's recent days aren't available right now.");
  const ins = flightInsights(f);
  if (ins) {
    const rows = (f.history || [])
      .filter((x) => x.cancelled || Number.isFinite(x.depDelay))
      .slice()
      .reverse()
      .map((x) => {
        const label = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", timeZone: "UTC" }).format(new Date(`${x.date}T12:00:00Z`));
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

/**
 * For the train's live page: the last three runs before this one, at your station, as a chart.
 * Read once per session (the page redraws on every refresh; this doesn't refetch).
 */
export function recentRunsCard({ no, date, stopCode, stopName }) {
  const body = h("div", { class: "kn-more" }, h("p", { class: "kn-status" }, h("span", { class: "dots", "aria-hidden": "true" }, h("i"), h("i"), h("i")), h("span", { text: "Reading the last three runs…" })));
  const node = h("section", { class: "insight kn-runs", "aria-label": "Recent runs" }, h("p", { class: "in-kicker", text: "The last few days" }), body);
  const key = `runs|${no}|${date}|${stopCode}`;
  (async () => {
    const rows = await cached(key, async () => {
      const out = [];
      for (const n of [1, 2, 3]) {
        const d = addDays(date, -n);
        const run = await cached(`train|${no}|${d}`, () => api("/api/train", { no, date: d }, { timeout: 15000, retries: 0 }).catch(() => null));
        const x = run && run.status?.phase !== "not_started" ? delayOnRun(run, stopCode) : null;
        if (x) out.push({ date: d, ...x });
        if (n < 3) await pause(GAP_MS);
      }
      return out.reverse();
    });
    if (!rows.length) return node.remove();
    const wd = (iso) => new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", timeZone: "UTC" }).format(new Date(`${iso}T12:00:00Z`));
    const vals = rows.map((x) => x.delay).sort((a, b) => a - b);
    const usual = vals[Math.floor(vals.length / 2)];
    const readout = h("p", { class: "in-readout", text: "Tap a day to see it." });
    body.replaceChildren(
      h("h3", { class: "in-title", text: `Usually ${lateText(usual)} at ${String(stopName).replace(/\s*\(.*\)$/, "")}` }),
      h("p", { class: "in-sub", text: rows.every((x) => x.mine) ? `The last ${rows.length} runs, read from the live source` : "Where a day's run didn't report your station, its last reported station counts" }),
      h("div", { class: "in-chart" }, delayBars(rows.map((x) => ({ label: wd(x.date), value: x.delay, spoken: `${wd(x.date)}: ${lateText(x.delay)} at ${x.where}` })), { usual, height: 96, label: "The last three runs", onPick: (row) => (readout.textContent = row.spoken) })),
      readout
    );
  })().catch(() => node.remove());
  return node;
}


/* ---------------- the boarding pass, live ---------------- */

const LIVE_MS = 4 * 60000;

/**
 * Live status for a saved trip within the next day: { chip: { cls, text }, gate, terminal,
 * platform, dep } or null. Feeds the change log as it goes. Cached for 4 minutes.
 */
/** How late the train got to a stop, from its actual time there. */
function stopDelay(run, code) {
  const s = (run?.stops || []).find((x) => x.code === code);
  if (!s?.actual?.arr || !s.sched?.arr) return null;
  return s.delay?.arr ?? Math.round((Date.parse(s.actual.arr) - Date.parse(s.sched.arr)) / 60000);
}

export async function liveStatus(j, now = Date.now()) {
  const ahead = Date.parse(j.dep) - now;
  const ended = isPast(j, now); // reported in, or past its expected time (not just the timetable's)
  if (ahead > 24 * 3600000 || ended) return null;
  const today = todayIn(IST);
  // Per trip, not per train: two people on one train get off at different stops
  const key = `live|${j.no}|${j.startDate}|${j.from.code}|${stopOf(j).code}`;
  const hit = memo.get(key);
  if (hit && now - hit.at < LIVE_MS) return hit.value;
  let value = null;
  // "On time" means what it does everywhere (under 5 min, see util.js); later says its minutes
  // On time is under 5 min either way; early is said as early, not passed off as on time
  const step = (d, small = LATE_FROM, big = 15) =>
    d == null || Math.abs(d) < small ? { cls: "ok", text: "On time" } : d < 0 ? { cls: "ok", text: `${fmtMin(-d)} early` } : { cls: d <= big ? "late" : "bad", text: `${fmtMin(d)} late` };
  if (isFlight(j)) {
    const f = await sharedRun("flight", j.no, j.startDate);
    if (f) {
      recordFlight(f);
      const ph = f.status?.phase;
      const arr = f.arrival || {};
      // Still "in the air" half an hour after it was due, with no live position: landing not reported
      const due = Date.parse(arr.liveEta || arr.revised || arr.sched || "");
      const fresh = f.position?.source === "live" && now - Date.parse(f.position.at || 0) < 15 * 60000;
      const quiet = ph === "air" && !fresh && Number.isFinite(due) && now > due + 30 * 60000;
      const chip = ph === "cancelled" ? { cls: "bad", text: "Cancelled" } : quiet ? { cls: "info", text: "Not reported" } : ph === "air" ? { cls: "ok", text: "In the air" } : ph === "landed" ? step(f.status?.delayArr) : step(f.status?.delayDep);
      value = {
        chip,
        stage: ph === "landed" ? "Landed" : quiet ? "Not reported" : ph === "air" ? "On its way" : ph === "cancelled" ? "Cancelled" : null,
        gate: f.departure?.gate || null,
        terminal: f.departure?.terminal || null,
        // after landing, what you look for: the belt and the arrival terminal
        belt: arr.belt || null,
        arrTerminal: arr.terminal || null,
        dep: f.departure?.actual || f.departure?.revised || f.departure?.sched || null,
        // The same landing time as the flight's page and island
        arr: (ph === "landed" && (arr.actual || arr.revised)) || (ph === "air" && arr.liveEta) || arr.revised || arr.sched || null,
        arrSoft: ph !== "landed" && !!(arr.liveEta || arr.revised),
      };
    }
  } else if (j.startDate <= today) {
    const run = await sharedRun("train", j.no, j.startDate);
    if (run) {
      recordRun(j.no, j.startDate, run);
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
            ? { cls: "info", text: "Not started yet" }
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
  }
  memo.set(key, { at: now, value });
  return value;
}

/**
 * Arrive this long before: airlines suggest 2 h for domestic flights, 3 h for international;
 * 30 min for a train. Countries come from the airports table; unknown counts as domestic.
 */
export async function arriveEarlyMin(j) {
  if (!isFlight(j)) return 30;
  try {
    await loadAirports();
    const a = airportByCode(j.from.code)?.cc;
    const b = airportByCode(j.to.code)?.cc;
    return a && b && a !== b ? 180 : 120;
  } catch {
    return 120;
  }
}
/** Minutes it takes you to get to the station or airport (set in You). */
export function travelMin() {
  try {
    const v = Number(localStorage.getItem("travelMin"));
    return [15, 30, 45, 60, 90].includes(v) ? v : 45;
  } catch {
    return 45;
  }
}

/** A logged change in words: "Gate 14 → 22", "Leaves 10:30 PM → 10:55 PM". */
export function describeChange(c, j) {
  const tzA = j.depTz || IST;
  const tzB = j.arrTz || tzA;
  const t = (iso, tz) => new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "numeric", minute: "2-digit", hour12: true }).format(new Date(iso)).replace(/\s?am$/i, " AM").replace(/\s?pm$/i, " PM");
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
