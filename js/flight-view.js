// A flight, worked out for the screen: what to say, in which tone, and what the numbers are. No DOM
// here, so the page, the island, the share picture and the tests all read the same facts.

import { ago, bearing, clock, countdown, dateKey, dayLabel, dayShift, delayChip, delayTone, duration, flightArrival, flightDeparture, fmtMin, greatCircle, isLateTone, LATE_FROM, leftText, tzOffset } from "./util.js";
import { deviceZone, offsetMin, zoneName } from "./zones.js";
import { conditions, forecastAt, rough, skyWords, wxWords } from "./airwx.js";
import { makerOf, TYPES, typeLine, usualType } from "./plane-facts.js";
import { inboundAtGate, turnaround } from "./flight-insights.js";
import { flightTrips } from "./journeys.js";

const MIN = 60000;
const ms = (iso) => Date.parse(iso || "");
const geo = (...n) => n.every(Number.isFinite);
const num = (n) => Math.round(n).toLocaleString("en-US");
const km = (n) => `${num(n)} km`;

/** Kilometres between two points on the Earth. */
export function haversine(lat1, lon1, lat2, lon2) {
  const r = Math.PI / 180;
  return 6371 * 2 * Math.asin(Math.sqrt(Math.sin(((lat2 - lat1) * r) / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(((lon2 - lon1) * r) / 2) ** 2));
}

/** Everything the page says about a flight right now. */
export function flightView(f, { journey = null, now = Date.now() } = {}) {
  const dep = f.departure;
  const arr = f.arrival;
  const depTz = dep.tz || "UTC";
  const arrTz = arr.tz || "UTC";
  // Still "in the air" half an hour after it was due to land, with no recent fix: nobody has
  // reported the landing (a departure board never does). Shown as having reached the end of its
  // flight, in words that say the landing wasn't reported, not as flying on for hours.
  const dueAt = ms(arr.liveEta || arr.revised || arr.sched);
  const fresh = ["live", "reported"].includes(f.position?.source) && now - ms(f.position.at) < 15 * MIN;
  const unreported = f.status.phase === "air" && !fresh && Number.isFinite(dueAt) && now > dueAt + 30 * MIN;
  const phase = unreported ? "landed" : f.status.phase;
  const { time: depTime, delay: depDelay } = flightDeparture(f);
  // In the air, the arrival comes from the plane's live speed and distance left. dueIn: down, not yet at its gate
  const { time: arrTime, delay: arrDelay, at: arrAt, lands, due: dueIn } = flightArrival(f);
  const tookOff = dep.runway || dep.actual || null; // never the timetable passed off as a take-off
  const v = {
    f, dep, arr, depTz, arrTz, phase, unreported, depTime, depDelay, arrTime, arrDelay, lands, dueIn, tookOff, now, journey,
    atGate: arrAt === "gate",
    baseDate: dateKey(dep.sched, depTz), // "+1" is counted from the local date it was due to leave
    depCity: dep.city || dep.code,
    arrCity: arr.city || arr.code,
    zonesDiffer: offsetMin(dep.sched, depTz) !== offsetMin(dep.sched, arrTz),
    located: !!f.position && Number.isFinite(f.position.lat),
    known: f.status.reported !== false, // has anyone said anything about it? Older data without the flag counts as yes
    turn: turnaround(f, now),
  };
  v.shift = (iso, tz) => dayShift(iso, v.baseDate, tz);
  /** When the two ends keep different clocks, every time in a sentence says whose clock it is. */
  v.at = (iso, tz) => (v.zonesDiffer ? `${clock(iso, tz)} ${zoneName(iso, tz)}` : clock(iso, tz));

  // From the plane's real position, the share of the way follows the distance, so the percentage,
  // the kilometres and the map always agree; without one, all three follow the clock.
  v.totalKm = f.distanceKm || (geo(dep.lat, dep.lon, arr.lat, arr.lon) ? Math.round(haversine(dep.lat, dep.lon, arr.lat, arr.lon)) : null);
  v.fraction = phase === "landed" ? 1 : 0;
  const within = (x) => Math.min(0.99, Math.max(0.01, x));
  const takeoff = ms(tookOff || depTime);
  if (phase === "air" && takeoff && arrTime) v.fraction = within((now - takeoff) / (ms(lands || arrTime) - takeoff));
  if (phase === "air" && v.totalKm) {
    const here = v.located && Number.isFinite(arr.lat) ? Math.min(v.totalKm, haversine(f.position.lat, f.position.lon, arr.lat, arr.lon)) : null;
    if (here != null) v.fraction = within(1 - here / v.totalKm);
    v.kmLeft = here ?? v.totalKm * (1 - v.fraction);
    v.kmFlown = Math.max(0, v.totalKm - v.kmLeft);
  }
  v.blockMs = depTime && arrTime ? ms(arrTime) - ms(depTime) : null;
  v.overnight = !!arrTime && dateKey(arrTime, arrTz) !== v.baseDate;
  v.banner = banner(v);
  v.map = routeMap(v);
  v.stats = stats(v);
  v.ends = { dep: end(v, true), arr: end(v, false) };
  v.waiting = [...v.ends.dep.waiting, ...v.ends.arr.waiting];
  v.times = gateToGate(v);
  v.inbound = inbound(v);
  v.plane = plane(v);
  v.facts = facts(v);
  return v;
}

/* ---------- the headline ---------- */

function banner(v) {
  const { f, dep, arr, phase, now, turn, depTime, depTz, arrTime, arrTz, depDelay, arrDelay } = v;
  const tone = (d) => ({ ok: "good", early: "good", late: "late", bad: "bad" })[delayTone(d)] || "plain";
  const time = (iso, tz) => ({ time: iso, tz, shift: v.shift(iso, tz) });
  if (phase === "cancelled") return { tone: "bad", lead: "Flight status", big: { text: "Cancelled" }, subs: [`Check with ${f.airline.name} about rebooking or a refund.`] };
  if (phase === "diverted") return { tone: "bad", lead: "Flight status", big: { text: "Diverted" }, subs: [`${f.airline.name} will share the new plan. We'll keep checking.`] };
  if (phase === "pre") {
    const until = ms(depTime) - now;
    const dc = delayChip(depDelay);
    const word = f.status.leftGate ? "Left the gate" : /Boarding/.test(f.status.raw) ? "Boarding now" : /GateClosed/.test(f.status.raw) ? "Gate closed" : null;
    const when = v.at(depTime, depTz);
    // No report from anyone isn't "on time": say it's the schedule
    const timing = f.status.past
      ? `Scheduled ${when}. No record is kept for this day`
      : !v.known
        ? `No live update yet. Scheduled ${when}`
        : !dc
          ? `Scheduled ${when}`
          : isLateTone(dc.cls)
            ? `Delayed ${fmtMin(depDelay)}, now ${when}`
            : dc.cls === "early"
              ? `Early, now ${when}`
              : `On time at ${when}`;
    const subs = [[word, timing].filter(Boolean).join(". ")];
    // The one thing that most affects this departure, in a sentence
    const at = clock(depTime, depTz);
    const ib = f.inbound;
    const from = ib ? ib.from.city || ib.from.code : "";
    const where = ib ? (ib.landed ? `has landed in ${dep.code}` : ib.phase === "air" ? `is in the air from ${from}` : `hasn't left ${from} yet`) : "";
    const gate = turn && clock(turn.gate?.at, depTz);
    const context = !turn
      ? null
      : turn.verdict === "after"
        ? `Your plane ${where} and is due at the gate ${gate}, after the ${at} departure time.`
        : turn.verdict === "close"
          ? `Your plane ${where} and reaches the gate ${gate}, ${turn.gapMin} min before ${at}.`
          : turn.verdict === "here"
            ? "Your plane is already here."
            : `Your plane ${where} and reaches the gate ${gate}.`;
    // Past its time and nobody has said it left: say exactly that, not a countdown at zero
    if (until <= -10 * MIN && !f.status.leftGate) subs.push(`It's past ${at} and there's no report of it leaving the gate yet.`);
    if (dep.delays?.minutes >= 15) subs.push(`Delays at ${dep.code}: about ${fmtMin(dep.delays.minutes)}${dep.delays.reasons[0] ? `, ${dep.delays.reasons[0].toLowerCase()}` : ""}.`);
    return { tone: turn?.verdict === "after" && tone(depDelay) !== "bad" ? "late" : tone(depDelay), lead: until > 0 ? "Departs in" : "Departure", big: until > 0 ? { until: depTime, fmt: "countdown" } : time(depTime, depTz), subs, context };
  }
  if (phase === "air") {
    const dc = delayChip(arrDelay);
    const subs = [`${v.at(arrTime, arrTz)} ${v.atGate ? "at the gate in" : "in"} ${v.arrCity}${dc ? `, ${dc.text.toLowerCase()}` : ""}`];
    if (v.atGate && v.lands) subs.push(`Touches down about ${v.at(v.lands, arrTz)}`);
    if (f.status.inferred) subs.push("Spotted in the air before the airline updated its status.");
    if (arr.delays?.minutes >= 15) subs.push(`Delays at ${arr.code}: about ${fmtMin(arr.delays.minutes)}, so it may wait for a gate.`);
    return {
      tone: tone(arrDelay), lead: v.atGate ? "Arrives in" : "Lands in", big: { until: arrTime, fmt: "left" }, subs,
      legend: [
        { text: v.tookOff ? `${duration(now - ms(v.tookOff))} flown` : v.kmFlown != null ? `${km(v.kmFlown)} flown` : "Take-off time not reported", sub: v.tookOff && v.kmFlown != null ? `${km(v.kmFlown)} flown` : null },
        { text: `${Math.round(v.fraction * 100)}% of the way`, sub: v.kmLeft != null ? `${km(v.kmLeft)} to go` : null },
      ],
    };
  }
  const big = time(arrTime, arrTz);
  if (v.unreported) return { tone: "plain", lead: `Due in ${v.arrCity}`, big, subs: [`Its landing wasn't reported. It was due ${ago(arrTime)}.`] };
  const ahead = ms(arrTime) - now;
  return {
    tone: tone(arrDelay),
    lead: !v.atGate ? `Landed in ${v.arrCity}` : v.dueIn ? `Landed. Due at the gate in ${v.arrCity}` : `Reached the gate in ${v.arrCity}`,
    big,
    subs: [`${[delayChip(arrDelay)?.text, !v.dueIn ? ago(arrTime) : ahead >= MIN ? `in ${duration(ahead)}` : "about now"].filter(Boolean).join(", ")}.`],
  };
}
/** A countdown's text. In the air it's never "0 min". */
export const ticking = (big, now) => {
  const left = ms(big.until) - now;
  return big.fmt === "left" ? (left < MIN ? "any minute" : duration(left)) : countdown(Math.max(0, left));
};

/* ---------- the map ---------- */

function routeMap(v) {
  const { f, dep, arr, phase } = v;
  if (!geo(dep.lat, dep.lon, arr.lat, arr.lon)) return null;
  const line = greatCircle([dep.lon, dep.lat], [arr.lon, arr.lat], 96);
  const start = bearing(line[0], line[1]);
  const here = v.located ? [f.position.lon, f.position.lat] : null;
  const flown = (f.track || []).map((p) => [p[0], p[1]]);
  const opts = { mode: "flight", line, fraction: v.fraction, position: null, trackDeg: start, stops: [dep, arr].map((x) => ({ name: x.city || x.code, at: [x.lon, x.lat] })) };
  const out = { opts, badge: "Route", live: false, note: null, tall: phase === "air", label: `Map of the route from ${v.depCity} to ${v.arrCity}` };
  if (phase === "pre") {
    opts.position = line[0];
    out.badge = `Waiting at ${dep.code}`;
    out.note = "Your route. The plane moves along it once it takes off.";
    // The plane flying in, live, with a faint line to your airport
    const ip = f.inbound?.position;
    if (ip && Number.isFinite(ip.lat) && f.inbound.phase === "air") {
      opts.inbound = { position: [ip.lon, ip.lat], trackDeg: ip.trackDeg, line: greatCircle([ip.lon, ip.lat], [dep.lon, dep.lat], 32) };
      Object.assign(out, { badge: "Your plane, flying in", live: true, note: `${f.inbound.number || "The inbound flight"} on its way to ${dep.code}. It flies your route once it has turned round.` });
    }
  } else if (phase === "air") {
    // The path it has really flown, then the great circle on from where it is
    if (flown.length > 1) Object.assign(opts, { done: [...flown, here || flown.at(-1)], ahead: greatCircle(here || flown.at(-1), [arr.lon, arr.lat], 48), position: here || flown.at(-1) });
    if (here) {
      Object.assign(opts, { position: here, trackDeg: Number.isFinite(f.position.trackDeg) ? f.position.trackDeg : start });
      Object.assign(out, { badge: f.position.source === "live" ? "Live position" : "Reported position", live: true });
    } else Object.assign(out, { badge: "Estimated position", note: "No receiver has picked up this plane in the last 10 minutes, so its position is estimated from the schedule." });
  } else if (phase === "landed") {
    Object.assign(opts, { position: line.at(-1), trackDeg: bearing(line.at(-2), line.at(-1)) });
    out.badge = v.unreported ? `Due at ${arr.code}, landing not reported` : `Landed at ${arr.code}`;
    if (flown.length > 1) {
      Object.assign(opts, { done: flown, ahead: [flown.at(-1), flown.at(-1)] });
      out.note = "The path it really flew.";
    }
  } else {
    out.badge = phase === "cancelled" ? "Cancelled" : "Diverted";
    Object.assign(opts, { hideMarker: !here, position: here });
  }
  return out;
}

function stats(v) {
  const { f } = v;
  if (v.phase !== "air") return [];
  const p = f.position;
  return (
    v.located
      ? [
          p.altFt && ["Altitude", `${num(p.altFt)} ft`],
          p.speedKmh && ["Speed", `${p.speedKmh} km/h`],
          ["Signal", p.ageSec != null && p.ageSec < 60 ? "Live now" : ago(p.at)],
        ]
      : [["In the air", v.tookOff ? duration(v.now - ms(v.tookOff)) : "Not reported"], v.kmLeft != null && ["Distance left", km(v.kmLeft)], ["Live signal", "None received"]]
  ).filter(Boolean);
}

/* ---------- each end: its time, what that time is, and its gate ---------- */

function end(v, isDep) {
  const { f, phase } = v;
  const m = isDep ? v.dep : v.arr;
  const tz = isDep ? v.depTz : v.arrTz;
  const time = isDep ? v.depTime : v.arrTime;
  const delay = isDep ? v.depDelay : v.arrDelay;
  const chip = delayChip(delay);
  const known = delay != null;
  const lateNow = isLateTone(chip?.cls);
  const off = lateNow ? `, ${fmtMin(delay)} late` : chip?.cls === "early" ? `, ${fmtMin(-delay)} early` : known ? ", on time" : "";
  const waiting = [];
  const say = (iso) => clock(iso, tz);
  // Say exactly what the big time is: the gate, the runway, or just the plan
  let note;
  if (phase === "cancelled") note = isDep ? "Was due to leave" : "Was due";
  else if (isDep) {
    if (phase === "pre") note = !v.known ? "Scheduled, no update yet" : known ? `Leaves the gate${off}` : "Scheduled";
    else if (f.status.inferred) note = "It's flying. The airline hasn't reported when it left";
    else note = `Left the gate${off}${m.runway ? ` · took off ${say(m.runway)}` : ""}`;
  } else if (phase === "landed") note = v.unreported ? "Due, landing not reported" : `${v.atGate ? (v.dueIn ? "Due at the gate" : "Reached the gate") : "Landed"}${off}${v.atGate && v.lands ? ` · landed ${say(v.lands)}` : ""}`;
  else if (phase === "diverted") note = "Was due";
  else if (!v.atGate && phase === "air") note = `Lands, going by its live speed${off}`;
  else note = !v.known ? (m.predicted ? `Scheduled. A model estimates ${say(m.predicted)}` : "Scheduled") : known ? `Due at the gate${off}` : "Scheduled";
  const chips = [];
  if (m.gate) chips.push({ kind: "gate", value: m.gate, label: "Gate" });
  else if (isDep && phase !== "cancelled")
    waiting.push(["departure gate", phase === "pre" ? `The departure gate isn't announced yet. It shows here as soon as ${f.airline.name} or the airport posts it.` : `${f.airline.name} and the airport didn't publish this flight's departure gate.`]);
  else if (!isDep && ["pre", "air", "landed"].includes(phase)) waiting.push(["arrival gate", "Airports usually assign the arrival gate shortly before landing."]);
  if (m.terminal) chips.push({ kind: "terminal", value: m.terminal, label: "Terminal" });
  if (!isDep && phase !== "landed") {
    if (m.belt) chips.push({ kind: "belt", value: m.belt, label: "Belt" });
    else if (phase !== "cancelled") waiting.push(["belt", "Airports post the baggage belt around landing."]);
  }
  // Your own clock, when your phone keeps a different one from this airport
  const mine = deviceZone();
  const yours = time && offsetMin(time, mine) !== offsetMin(time, tz) ? `${clock(time, mine)} your time (${zoneName(time, mine)})${dateKey(time, mine) !== dateKey(time, tz) ? `, ${dayLabel(time, mine)}` : ""}` : null;
  return {
    isDep, code: m.code, name: m.name, city: m.city || m.code, tz, time, shift: time ? v.shift(time, tz) : 0, chips, waiting, yours, note,
    was: m.sched && time && Math.abs(ms(time) - ms(m.sched)) >= MIN ? m.sched : null,
    tone: !known ? "plain" : lateNow ? chip.cls : "early",
    noteTone: !known || chip?.cls === "ok" ? "plain" : lateNow ? chip.cls : "early",
  };
}

/* ---------- gate to gate: the four times ---------- */

function gateToGate(v) {
  const { f, phase, depTz, arrTz } = v;
  // None of them for a flight that was called off; only the leaving for one sent elsewhere
  if (!f.times || phase === "cancelled") return null;
  const t = f.times;
  const list = [["out", "Leaves the gate", depTz], ["off", "Takes off", depTz], ["on", "Lands", arrTz], ["in", "At the gate", arrTz]].slice(0, phase === "diverted" ? 2 : 4);
  const rows = list.flatMap(([k, label, tz]) => {
    // In the air, touchdown and gate are the same live times as the top of the page
    const live = phase === "air" && f.arrival.liveEta ? (k === "on" ? v.lands : k === "in" && v.atGate ? v.arrTime : null) : null;
    const x = live ? { ...t[k], est: live } : t[k] || {};
    const at = x.actual || x.est || x.sched;
    if (!at) return [];
    const by = x.sched ? Math.round((ms(at) - ms(x.sched)) / MIN) : 0;
    const moved = !!x.sched && Math.abs(ms(at) - ms(x.sched)) >= MIN;
    return [{ k, label, tz, at, shift: v.shift(at, tz), was: moved ? x.sched : null, done: !!x.actual, tone: moved ? (by > 0 ? delayTone(by) || "late" : "early") : "plain", word: x.actual ? "Actual" : x.est ? (moved ? `${fmtMin(by)} ${by > 0 ? "late" : "early"}` : "Expected") : "Scheduled" }];
  });
  if (!rows.length) return null;
  const pick = (x) => x?.actual || x?.est;
  const onLive = phase === "air" && v.lands;
  const between = (a, b) => (a && b ? ms(b) - ms(a) : null);
  const air = between(pick(t.off), t.on?.actual || (pick(t.on) && (onLive || pick(t.on))));
  const out = between(t.out?.actual, t.off?.actual);
  const back = between(t.on?.actual, t.in?.actual);
  const offT = pick(t.off) || t.off?.sched;
  const onT = t.on?.actual || onLive || t.on?.est || t.on?.sched;
  return {
    rows,
    note: [air && `${duration(air)} in the air`, out && `${duration(out)} taxiing out`, back && `${duration(back)} taxiing in`].filter(Boolean).join(" · ") || null,
    preview: phase === "diverted" ? (t.off?.actual ? `Took off ${clock(offT, depTz)}` : null) : offT && onT ? `${t.off?.actual ? "Took off" : "Takes off"} ${clock(offT, depTz)} · ${t.on?.actual ? "landed" : "lands"} ${clock(onT, arrTz)}` : null,
  };
}

/** Height over time, from the flown path: climb, cruise, descent. Null with too little of it. */
export function heights(v) {
  const pts = (v.f.track || []).filter((p) => Number.isFinite(p[2]) && p[4]).map((p) => ({ at: ms(p[4]), ft: p[2], kmh: p[3] }));
  if (pts.length < 5 || !["air", "landed"].includes(v.phase)) return null;
  const top = Math.max(...pts.map((p) => p.ft));
  const read = (p) => [clock(new Date(p.at).toISOString(), v.depTz), `${num(p.ft)} ft`, p.kmh ? `${p.kmh.toLocaleString("en-US")} km/h` : null].filter(Boolean).join(" · ");
  return { pts, top, read, until: v.phase === "air" ? ms(v.lands || v.arrTime) || null : null, title: v.phase === "air" ? "Height so far" : "Climb, cruise and descent", idle: v.phase === "air" ? `Now ${read(pts.at(-1))}` : `Cruised at ${num(top)} ft` };
}

/* ---------- where's your plane: the flight flying in ---------- */

function inbound(v) {
  const { f, dep, arr, depTz, turn } = v;
  const ib = f.inbound;
  if (!ib || v.phase !== "pre") return null;
  const from = ib.from.city || ib.from.code;
  const t = (iso) => clock(iso, depTz);
  const gate = inboundAtGate(ib);
  const late = (d) => (d >= LATE_FROM ? `, ${fmtMin(d)} late` : "");
  let now;
  if (ib.phase === "cancelled" || ib.phase === "diverted") now = `That flight ${ib.phase === "cancelled" ? "is cancelled" : "has diverted"}; the airline will bring another plane.`;
  else if (ib.landed) now = gate?.how === "actual" ? `At the gate in ${dep.code} since ${t(gate.at)}.` : `Landed in ${dep.code}, taxiing to the gate.`;
  else if (ib.phase === "air") now = `In the air from ${from}. Lands ${t(ib.liveEta || ib.times.on.est || ib.times.on.sched)}${ib.liveEta ? " going by its live speed" : ""}.`;
  else now = `Still in ${from}. Due to leave ${t(ib.times.out.est || ib.times.out.sched)}${late(ib.delayDep)}.`;
  const verdict = turn && {
    here: ["ok", "Your plane is here"],
    ok: ["ok", `At the gate ${fmtMin(turn.gapMin || 0)} before your departure`],
    close: ["late", `At the gate ${turn.gapMin} min before your departure`],
    after: ["bad", "Due at the gate after your departure time"],
  }[turn.verdict];
  // Its own earlier leg, when the plane hasn't even left yet
  const pv = ib.prev;
  const no = (ib.number || "").replace(/\s+/g, "");
  return {
    number: ib.number, from, now, verdict: verdict ? { cls: verdict[0], text: verdict[1] } : null, fromCode: ib.from.code,
    share: ib.landed ? 1 : Number.isFinite(ib.progress) ? ib.progress / 100 : ib.phase === "air" ? 0.5 : 0,
    before: pv && pv.phase !== "landed" ? `Before that, it flies ${pv.number || "another flight"} from ${pv.from.city || pv.from.code}, ${pv.phase === "air" ? `landing ${t(pv.times.in.est || pv.times.in.sched)}` : `due to leave ${t(pv.times.out.est || pv.times.out.sched)}`}${late(pv.delayDep)}.` : null,
    chain: [pv && { code: pv.from.code, sub: pv.number || "", done: true }, { code: ib.from.code, sub: ib.number || "", done: ib.landed || ib.phase === "air" }, { code: dep.code, sub: f.number, done: !!ib.landed, you: true }, { code: arr.code, sub: "You land", done: false, you: true }].filter(Boolean),
    link: /^[A-Z0-9]{2}\d+$/.test(no) ? { no, date: ib.times.out.sched ? dateKey(ib.times.out.sched, depTz) : v.baseDate } : null,
  };
}

/* ---------- your plane: what it is, and which one usually flies this ---------- */

function plane(v) {
  const { f, dep, arr } = v;
  const code = (f.aircraft?.code || "").toUpperCase();
  const name = (c) => (TYPES[c] ? `${TYPES[c].maker} ${TYPES[c].name}` : null);
  const model = name(code) || f.aircraft?.model || null;
  const reg = f.aircraft?.reg || null;
  if (!model && !reg) return null;
  const maker = f.aircraft?.maker || makerOf(code) || makerOf(f.aircraft?.model);
  const usual = usualType(f.history, name);
  // Same maker and model counts as the same plane, however precisely each source names it (A320 / A320neo)
  const family = (n) => String(n || "").toLowerCase().replace(/^(airbus|boeing|atr|embraer)\s+/, "").replace(/\s*(neo|ceo)$/, "").trim();
  const saved = flightTrips(f.number, f.date)[0]?.aircraft;
  const swapped = !!(saved && model && makerOf(saved) && (makerOf(saved) !== maker || family(saved) !== family(model)));
  const short = model ? model.replace(new RegExp(`^${maker} `), "") : null;
  return {
    maker, model, short, reg, line: typeLine(code) || null, preview: [maker, short, reg].filter(Boolean).join(" · "),
    usual: usual ? `This flight lately: ${usual.text}.${usual.makers.length > 1 ? " The airline doesn't always use the same maker on it." : ""}` : null,
    swapped: swapped ? `The plane has changed since you saved this trip: it was ${saved}, it's now ${model}.` : null,
    found: f.aircraft?.regFrom === "position" ? `Found from its transponder: the one ${f.airline?.name || "airline"} plane at FlightAware's position for this flight that flies ${dep.code} to ${arr.code}.` : null,
  };
}

/* ---------- good to know ---------- */

/** Only what the cards above don't already say. */
function facts(v) {
  const { f, dep, arr, phase, depTz, arrTz, arrTime, now } = v;
  const out = [];
  const add = (icon, title, value, sub = null, tone = "calm") => out.push({ icon, title, value, sub, tone });
  for (const [m, when] of [[dep, "departures"], [arr, "arrivals"]])
    if (m.delays && (phase === "pre" || (phase === "air" && m === arr))) add("clock", `Delays at ${m.code}`, m.delays.minutes ? `About ${fmtMin(m.delays.minutes)} on ${when}` : `Some ${when} delayed`, m.delays.reasons.join(". ") || null, "warm");
  if (phase === "pre" && dep.checkIn) add("desk", "Check-in", `Desks ${dep.checkIn}`, `At ${dep.code}`);
  const [up, down] = [f.times?.off?.actual || dep.runway, f.times?.on?.actual || arr.runway];
  const flew = phase === "landed" && up && down && ms(down) > ms(up);
  if (flew) add("timer", "Time in the air", duration(ms(down) - ms(up)), "Runway to runway");
  else if (f.plan?.eteMin) add("timer", "Planned air time", duration(f.plan.eteMin * MIN), [f.plan.speedKmh && `Cruise ${f.plan.speedKmh.toLocaleString("en-US")} km/h`, f.plan.altitudeFt && `${f.plan.altitudeFt.toLocaleString("en-US")} ft`].filter(Boolean).join(", ") || null);
  const seats = ["first", "business", "economy"].filter((k) => f.seats?.[k]).map((k) => `${f.seats[k]} ${k}`);
  if (seats.length) add("seat", "Seats", seats.join(", "));
  if (f.codeshares?.length) add("ticket", "Also sold as", f.codeshares.join(", "), "The same plane under partner airlines' numbers");
  const ref = new Date(arrTime || now);
  const diff = tzOffset(arrTz, ref) - tzOffset(depTz, ref);
  if (diff && arrTime) {
    const [hh, mm] = [Math.floor(Math.abs(diff) / 60), Math.abs(diff) % 60];
    add("globe", "Time change", `${diff > 0 ? "+" : "-"}${[hh && `${hh} h`, mm && `${mm} min`].filter(Boolean).join(" ")} in ${v.arrCity}`, `${clock(arrTime, arrTz)} arrival is ${clock(arrTime, depTz)} ${v.depCity} time.`);
    if (phase === "landed") add("clock", "Local time now", `${clock(new Date(now).toISOString(), arrTz)} in ${v.arrCity}`);
  }
  return out;
}

/** The airport's own report (METAR) and forecast (TAF) as one fact, for the time you're there. */
export function airportWeather(v, w, isDep) {
  if (!w?.now && !w?.forecast) return null;
  const headline = (p) => (p ? wxWords(p.wx) || skyWords(p.clouds, p.cover) : null);
  const time = isDep ? v.depTime : v.arrTime;
  const ahead = v.phase !== "landed" && ms(time) - v.now > (isDep ? 60 : 45) * MIN;
  const fc = ahead ? forecastAt(w.forecast, time) : null;
  const then = fc ? conditions(fc.main) : null;
  const spells = fc?.spells || [];
  const spell = isDep ? null : spells.map((p) => conditions(p)).find(Boolean);
  const worry = rough(fc?.main) || spells.map(rough).find(Boolean) || (isDep || !ahead ? rough(w.now) : null);
  const temp = w.now?.tempC != null ? `${Math.round(w.now.tempC)}°C` : null;
  return {
    icon: "airport", tone: worry ? "warm" : "calm", title: `Weather at ${isDep ? v.depCity : v.arrCity} airport`,
    value: [temp, ((!isDep && fc ? headline(fc.main) : headline(w.now)) || "").toLowerCase()].filter(Boolean).join(" · ") || "Reported",
    sub: [
      then ? `At ${isDep ? "take-off" : "landing"}: ${then}.` : conditions(w.now) ? `${conditions(w.now)}.` : null,
      spell ? `At times: ${spell.charAt(0).toLowerCase()}${spell.slice(1)}.` : null,
      worry ? (isDep ? `${worry} expected: it can slow departures.` : `${worry} ${ahead ? "forecast: arrivals can be slowed or held." : "at the airport."}`) : null,
      w.now?.at ? `Airport report ${ago(w.now.at)}.` : isDep ? "Airport forecast." : null,
    ].filter(Boolean).join(" "),
  };
}

/* ---------- the island and the share picture ---------- */

/** Landed, and how late when it was: the same words and colours as every other delay chip. */
export const landedChip = (d) => ((c) => (c && c.cls !== "ok" ? { ...c, text: `Landed ${c.text}` } : { cls: "ok", text: "Landed" }))(delayChip(d));

/** What matters for this phase in one or two lines, growing only when there's more to say. */
export function flightIsland(v) {
  const { f, dep, arr, phase, now, depTime, depTz, arrTime, arrTz, turn } = v;
  const at = (iso, tz, soft = false) => ({ time: iso, tz, shift: v.shift(iso, tz), soft });
  const p = f.position;
  const out = { mode: "flight", live: phase === "air", progress: null, detail: [], top: `${v.journey?.for ? `${v.journey.for} · ` : ""}${f.number} · ${dep.code} → ${arr.code}` };
  if (phase === "pre") {
    out.main = ms(depTime) > now ? [{ text: "Departs in " }, { left: depTime, long: true }] : [{ text: "Departs " }, at(depTime, depTz)];
    out.chip = /Boarding/.test(f.status.raw) ? { cls: "accent", text: "Boarding" } : /GateClosed/.test(f.status.raw) ? { cls: "late", text: "Gate closed" } : delayChip(v.depDelay);
    out.detail = [dep.gate && `Gate ${dep.gate}`, dep.terminal && `Terminal ${dep.terminal}`, dep.checkIn && !dep.gate && `Check-in ${dep.checkIn}`, turn?.verdict === "after" ? `Plane due at gate ${clock(turn.gate.at, depTz)}` : turn?.verdict === "close" ? `Plane at gate ${clock(turn.gate.at, depTz)}` : null, !v.known && "No live update yet"];
  } else if (phase === "air") {
    const soon = ms(arrTime) - now < MIN;
    out.main = [{ text: soon ? (v.atGate ? "Arriving now" : "Landing now") : v.atGate ? "Arrives in " : "Lands in " }, ...(soon ? [] : [{ left: arrTime }]), { soft: " · " }, at(arrTime, arrTz, true)];
    out.chip = delayChip(v.arrDelay);
    out.detail = [v.located && p.altFt && `${num(p.altFt)} ft`, v.located && p.speedKmh && `${p.speedKmh} km/h`, v.kmLeft != null && `${km(v.kmLeft)} to go`];
    out.progress = v.fraction;
  } else if (phase === "landed") {
    out.main = [{ text: v.unreported ? "Due " : v.dueIn ? "Due at the gate " : v.atGate ? "At the gate " : "Landed " }, at(arrTime, arrTz)];
    out.chip = v.unreported ? { cls: "info", text: "Not reported" } : landedChip(v.arrDelay);
    out.detail = [arr.belt && `Belt ${arr.belt}`, arr.terminal && `Terminal ${arr.terminal}`];
    out.progress = 1;
  } else {
    const text = phase === "cancelled" ? "Cancelled" : "Diverted";
    Object.assign(out, { main: [{ text }], chip: { cls: "bad", text } });
  }
  out.detail = out.detail.filter(Boolean);
  // When it lets this flight go: half an hour after it lands (or is cancelled or diverted), else
  // six hours past its latest arrival time if nothing more is ever heard
  const landAt = ms(arrTime || arr.sched);
  const H = 3600000;
  const until = phase === "landed" && landAt ? landAt + H / 2 : phase === "cancelled" || phase === "diverted" ? (ms(depTime || dep.sched) || now) + H / 2 : landAt ? landAt + 6 * H : null;
  out.until = until ? new Date(until).toISOString() : null;
  const words = out.main.map((x) => (x.time ? clock(x.time, x.tz) : x.left ? leftText(x) : x.text ?? x.soft ?? "")).join("");
  out.spoken = `Flight ${f.number} from ${v.depCity} to ${v.arrCity}. ${words}.${out.chip ? ` ${out.chip.text}.` : ""} ${out.detail.join(". ")}`;
  if (out.chip && words === out.chip.text) out.chip = null;
  out.updatedAt = f.status.checkedAt || f.status.lastUpdated || new Date(now).toISOString();
  return out;
}

/** The picture and message you send: tiles say only what its big line doesn't. */
export function flightShare(v) {
  const { f, dep, arr, phase, depTime, depTz, arrTime, arrTz, banner: b } = v;
  const p = f.position;
  const t = (label, value) => value && { label, value: String(value) };
  let tiles = [];
  if (phase === "pre") tiles = [t("Gate", dep.gate), t("Terminal", dep.terminal), t("Check-in", dep.checkIn)].filter(Boolean);
  if (phase === "pre" && !tiles.length && v.blockMs) tiles = [t("Flight time", duration(v.blockMs))];
  if (phase === "air") tiles = [v.located && p.altFt && t("Altitude", `${Math.round(p.altFt / 1000)}k ft`), v.located && p.speedKmh && t("Speed", `${p.speedKmh} km/h`), v.kmLeft != null && t("To go", km(v.kmLeft))].filter(Boolean);
  if (phase === "landed") tiles = [t("Belt", arr.belt), t("Terminal", arr.terminal), dep.actual && arr.actual && t("In the air", duration(ms(arr.actual) - ms(dep.actual)))].filter(Boolean);
  const day = dayLabel(dep.sched, depTz);
  const text = v.unreported
    ? `${f.number} was due in ${v.arrCity} at ${clock(arrTime, arrTz)}; its landing wasn't reported. The details:`
    : phase === "landed"
      ? `${f.number} has landed in ${v.arrCity}, ${clock(v.lands || arrTime, arrTz)}${arr.belt ? `. Bags on belt ${arr.belt}` : ""}. The details:`
      : phase === "air"
        ? `${f.number} is in the air, ${v.atGate ? "arriving" : "landing"} in ${v.arrCity} around ${clock(arrTime, arrTz)}. Follow it live:`
        : phase === "cancelled"
          ? `${f.number} from ${v.depCity} to ${v.arrCity} is cancelled. The details:`
          : `${f.number}, ${v.depCity} to ${v.arrCity}: leaves at ${clock(depTime, depTz)}${v.depDelay >= LATE_FROM ? `, ${fmtMin(v.depDelay)} late` : ""}. Follow it live:`;
  return {
    mode: "flight", kicker: f.number, subtitle: `${f.airline.name}, ${day}`, from: dep.code, to: arr.code, fromCity: v.depCity, toCity: v.arrCity, fraction: v.fraction, tone: b.tone, tiles, day,
    lead: b.lead, big: b.big.text || (b.big.time ? clock(b.big.time, b.big.tz) : ticking(b.big, v.now)), sub: b.subs[0], now: b.subs[0],
    fromCode: dep.code, toCode: arr.code, fromName: v.depCity, toName: v.arrCity, fromTime: clock(depTime, depTz), toTime: clock(arrTime, arrTz),
    status: phase === "cancelled" ? { cls: "bad", text: "Cancelled" } : v.unreported ? { cls: "info", text: "Landing not reported" } : phase === "landed" ? landedChip(v.arrDelay) : phase === "air" ? ((v.arrDelay ?? 0) >= LATE_FROM ? delayChip(v.arrDelay) : { cls: "ok", text: "In the air" }) : delayChip(v.depDelay) || { cls: "info", text: "Scheduled" },
    fields: [phase !== "landed" && { label: "Gate", value: dep.gate || null }, ...tiles.filter((x) => x.label !== "Gate")].filter(Boolean),
    updated: `Updated ${clock(new Date(v.now).toISOString(), depTz)}`,
    text: `✈️ ${text}`,
  };
}
