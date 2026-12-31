// Ask Track: questions in everyday words, answered from your saved trips and live data.
// It recognises what a question is about with stated patterns (no model, nothing sent anywhere
// beyond the same live lookups the app already makes), and remembers what you were just talking
// about, so "is it usually late?" after "where's 6E 6254?" means that flight.
//
//   answer(question, deps) → { text, points?, action?, chips?, about? }
//     deps: { journeys, now, memory, train(no, date), flight(no, date), pnr(pnr), plane(reg), today }
//     text     the reply, a sentence or three
//     points   [{ tone, icon, text }] findings, drawn like the insight card
//     action   { label, params } a button that opens a screen
//     chips    follow-up questions to tap
//     about    what this answer was about, kept for the next question

import { flightInsights, lateText, travelInsights } from "./insights.js";
import { cancelNotice, clock, median, flightArrival, flightDeparture, isOnTime, flightNo, LATE_FROM } from "./util.js";
import { projectRun } from "./projection.js";
import { runEnd } from "./run-end.js";
import { stopOf } from "./journeys.js";

const IST = "Asia/Kolkata";
const clockIn = (iso, tz = IST) => clock(iso, tz).replace(/\u202f|\u00a0/g, " "); // in the clock you chose, like every screen
const dayIn = (iso, tz = IST) => new Intl.DateTimeFormat("en-GB", { timeZone: tz, weekday: "long", day: "numeric", month: "long" }).format(new Date(iso));
/** Days on the calendar from now to then, as Trips counts them. */
const daysOn = (iso, now, tz = IST) => {
  const day = (t) => Date.parse(new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date(t)));
  return Math.round((day(iso) - day(now)) / 86400000);
};
function untilWords(iso, now) {
  const m = Math.round((Date.parse(iso) - now) / 60000);
  if (m <= 0) return "now";
  const n = (x, unit) => `${x} ${unit}${x === 1 ? "" : "s"}`;
  if (m < 60) return `in ${n(m, "minute")}`;
  if (m < 36 * 60) return `in ${n(Math.floor(m / 60), "hour")}${m % 60 ? ` ${n(m % 60, "minute")}` : ""}`;
  return `in ${Math.max(2, daysOn(iso, now))} days`;
}
const fmtFlight = flightNo;
// "When does Mum's train arrive / get in / land": the question is about the end of the trip
const ARRIVING = /\b(arriv\w*|reach\w*|land\w*|due|get(?:s|ting)? (?:in|there)|com(?:e|es|ing) in|pick (?:up|them up|her up|him up))\b/;
const WEATHER = /\b(weather|temperature|forecast|rain\w*|cold|hot|sunny|umbrella|jacket)\b/;
const LIVE_WORDS = /\b(where|late|delay|delays|on time|status|gate|platform|running|left|landed|reach|usual|usually|history|historical)\b/;

/* ---------------- what the question is about ---------------- */

const NOT_AIRLINES = new Set(["IS", "IT", "AT", "TO", "ON", "IN", "OF", "MY", "ME", "DO", "GO", "NO", "SO", "UP", "BE", "AN", "AM", "OR", "BY", "IF", "US", "WE", "HE", "OK", "PM"]);

// The words questions turn on. A word one letter off (two for long words) is read as the word:
// "nxt trian", "histroy", "platfrom" still work.
const VOCAB = ["next", "trip", "trips", "train", "trains", "flight", "flights", "seat", "coach", "berth", "booking", "ticket", "late", "delay", "delays", "usually", "history", "historical", "platform", "gate", "weather", "temperature", "where", "running", "upcoming", "journey", "travelled", "kilometres", "reliable", "average", "typical", "status", "landed", "arrive", "reach", "leaving", "previous", "recent", "punctual", "forecast", "rain", "raining", "distance", "duration"];
function lev(a, b) {
  if (Math.abs(a.length - b.length) > 2) return 9;
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1); // swapped letters
    }
  return d[a.length][b.length];
}
// Words that are already right, though one letter from a word above ("there" isn't "where")
const REAL = new Set("there here were what then than they them their when whom whose who why how that this these those the date dates data gave game came cave wait fate hate rate plate plan plane planes slate lane last least lost list best rest test text trap trim trail trains tree tea team seats sent set sea heat meat beat feat get got let lets leave left like live love have had has has not now new need near year ear early hour hours our out one once only two ten tell time times take taken talk brain gain main pain again grain strain drain bus cab car day days days ride road rail read real really weather whether tracked track station stations status arrival arrives long far fast show home work good great thanks thank please".split(" "));
export function fixTypos(text, names = []) {
  const right = new Set(names.flatMap((n) => String(n || "").toLowerCase().split(/[^a-z]+/)));
  return text.replace(/[a-z]{3,}/g, (w) => {
    if (VOCAB.includes(w) || REAL.has(w) || right.has(w)) return w;
    const limit = w.length >= 7 ? 2 : 1;
    let best = null;
    for (const v of VOCAB) {
      const dist = lev(w, v);
      if (dist <= limit && (!best || dist < best.dist)) best = { v, dist };
    }
    return best ? best.v : w;
  });
}

/** The things a question names: a train or flight number, a PNR, a plane, a kind of trip. */
export function read(q, names = []) {
  const raw = String(q || "");
  const up = raw.toUpperCase();
  const words = fixTypos(raw.toLowerCase().replace(/[’']/g, "'"), names);
  const pnr = (up.match(/\b(\d{3})[\s-]?(\d{3})[\s-]?(\d{4})\b/) || []).slice(1).join("") || null;
  const train = pnr ? null : (up.match(/\b(\d{5})\b/) || [])[1] || null;
  // A flight number: an airline code ("6E", "AI", "UA") and 1 to 4 digits, with or without a space.
  // Two-letter English words ("is 6", "at 9") aren't airline codes.
  let flight = null;
  const toks = up.split(/[^A-Z0-9]+/).filter(Boolean);
  const code = (t) => /^[A-Z0-9]{2}$/.test(t) && /[A-Z]/.test(t) && !NOT_AIRLINES.has(t);
  for (let i = 0; i < toks.length && !flight; i++) {
    const t = toks[i];
    if (/^[A-Z0-9]{2}\d{1,4}[A-Z]?$/.test(t) && code(t.slice(0, 2))) flight = t;
    else if (code(t) && /^\d{1,4}[A-Z]?$/.test(toks[i + 1] || "")) flight = t + toks[i + 1];
  }
  const reg = (up.match(/\b([A-Z0-9]{1,2}-[A-Z0-9]{3,5}|N\d{1,5}[A-Z]{0,2})\b/) || [])[1] || null;
  const kind = /\bflights?\b|\bfly\b|\bplane\b|\bairport\b/.test(words) ? "flight" : /\btrains?\b|\brail\b|\bstation\b|\bplatform\b/.test(words) ? "train" : null;
  return { raw, words, pnr, train, flight: flight && !/^\d+$/.test(flight) && !reg ? flight : null, reg, kind };
}

const has = (words, re) => re.test(words);

const SUGGEST = {
  start: ["When's my next trip?", "What's my seat?", "Is 6E 6254 usually late?", "Where's train 12723?", "How much have I travelled?"],
};

/* ---------------- answers ---------------- */

export async function answer(question, deps) {
  const now = deps.now ?? Date.now();
  const mem = deps.memory || {};
  const journeys = deps.journeys || [];
  const r = read(question, journeys.flatMap((j) => [j.for, j.from?.name, j.to?.name]));
  const w = r.words;
  // Over when it's over, not when the timetable says: a late train is still the one you're on
  const over = (j) => (deps.isPast ? deps.isPast(j, now) : Date.parse(j.arr || j.dep) <= now);
  const upcoming = journeys.filter((j) => !over(j)).sort((a, b) => Date.parse(a.dep) - Date.parse(b.dep));
  const past = journeys.filter(over).sort((a, b) => Date.parse(b.dep) - Date.parse(a.dep));
  // Whose trips: a name you follow ("Mum's flight") picks theirs; "my" picks yours; else any
  const people = [...new Set(journeys.map((j) => j.for).filter(Boolean))];
  const who = people.find((n) => new RegExp(`\\b${n.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?:'s)?\\b`).test(w)) || null;
  const ofWho = (list) => (who ? list.filter((j) => j.for === who) : has(w, /\b(my|me|i)\b/) ? list.filter((j) => !j.for) : list);
  const ofKind = (list) => ofWho(r.kind ? list.filter((j) => (j.kind === "flight") === (r.kind === "flight")) : list);

  // Hello and help
  if (!w.trim() || has(w, /^\s*(hi|hello|hey|namaste|help|what can you|how does this work|who are you)\b/)) {
    return {
      text: "I can tell you about your trips and look up any train or flight. Try asking about your next trip, your seat, whether a flight is usually late, where a train is right now, or how much you've travelled.",
      chips: SUGGEST.start,
    };
  }

  // A PNR: read the booking
  if (r.pnr) {
    if (!deps.pnr) return { text: "I can't read bookings from here." };
    try {
      const b = await deps.pnr(r.pnr);
      const people = b.passengers || [];
      const seats = people.map((p) => (p.coach ? `${p.coach}/${p.berth}` : p.current)).join(", ");
      const sure = people.filter((p) => p.kind === "confirmed").length;
      const part = sure > 0 && sure < people.length ? `${sure} of ${people.length} confirmed` : null; // never "Waitlisted" over someone's seat
      return {
        text: `PNR ${r.pnr}: train ${b.no} ${b.name}, ${b.from.name} to ${b.to.name} on ${dayIn(`${b.boardDate}T12:00:00+05:30`)}. ${part ? part : b.overall === "confirmed" ? "Confirmed" : b.overall === "waitlist" ? "Waitlisted" : b.overall === "rac" ? "RAC" : "Status"}: ${seats}. Chart ${b.chart === "prepared" ? "prepared" : "not prepared yet"}.`,
        action: { label: "Save to My trips", pnr: r.pnr },
        chips: [`Where's train ${b.no}?`, "When's my next trip?"],
        about: { kind: "train", no: b.no, date: b.boardDate },
      };
    } catch (e) {
      return { text: e?.message || "Couldn't read that booking just now. Try again in a minute." };
    }
  }

  // A plane, by its registration
  if (r.reg && deps.plane) {
    try {
      const a = await deps.plane(r.reg);
      return {
        text: `${a.reg} is ${a.model ? `${/^[AEIOU]/.test(a.model) ? "an" : "a"} ${a.maker && !a.model.startsWith(a.maker) ? `${a.maker} ` : ""}${a.model}` : "a plane"}${a.owner ? `, owned by ${a.owner}` : ""}.${a.flights?.length ? ` Its flights: ${[...new Set(a.flights.map((x) => x.number))].slice(0, 4).join(", ")}.` : ""}`,
        action: { label: `See ${a.reg}`, params: { m: "flight", reg: a.reg } },
        about: { kind: "plane", reg: a.reg },
      };
    } catch {
      return { text: `I couldn't find ${r.reg}. Registrations look like VT-IIK or N784AV.` };
    }
  }

  // Which train or flight the question is about: named in it, else the one we were just discussing,
  // else your next trip when the question is about "my" train or flight.
  const theOne = r.flight ? { kind: "flight", no: r.flight } : r.train ? { kind: "train", no: r.train } : null;
  // One you've saved means the day you're on it, not today's (unless you say today)
  const savedOne = theOne && !has(w, /\b(today|now|right now|currently)\b/) ? upcoming.find((j) => j.no === theOne.no && (j.kind === "flight") === (theOne.kind === "flight")) : null;
  const named = savedOne ? { ...theOne, date: savedOne.startDate, journey: savedOne } : theOne;
  const mine = ofKind(upcoming)[0] || null;
  const underway = mine && Date.parse(mine.dep) <= now; // on it now: its live times, not the timetable's
  // "it", "that one": what we were just talking about. "the train" only means it if it was a train.
  const kindNamed = r.kind && mem.about?.kind && r.kind !== mem.about.kind;
  // (a few words with nobody and nothing named, "what gate", go on from what was just said)
  const goesOn = !theOne && !who && !has(w, /\bmy\b/) && w.trim().split(/\s+/).length <= 4 && has(w, LIVE_WORDS);
  const refersBack = !kindNamed && (goesOn || has(w, /\b(it|its|that|this (?:one|train|flight)|the flight|the train|same)\b/));
  const seatQuestion = !named && has(w, /\b(seat|coach|berth|booking|pnr|ticket|confirmed|waitlist|rac|chart)\b/);
  const theirs = who ? ofKind(upcoming)[0] || null : null;
  const aboutTheirs = theirs && (has(w, LIVE_WORDS) || (has(w, ARRIVING) && !has(w, WEATHER))) ? { kind: theirs.kind === "flight" ? "flight" : "train", no: theirs.no, date: theirs.startDate, journey: theirs } : null;
  const subject = seatQuestion ? null : named || aboutTheirs || (refersBack && (mem.about?.kind === "flight" || mem.about?.kind === "train") ? mem.about : null) || ((has(w, /\bmy\b/) || (underway && has(w, /\b(i|we|me)\b/))) && mine && (has(w, LIVE_WORDS) || has(w, /\brecord\b/) || (has(w, ARRIVING) && !has(w, WEATHER))) ? { kind: mine.kind === "flight" ? "flight" : "train", no: mine.no, date: mine.startDate, journey: mine } : null);

  const aboutHistory = has(w, /\b(usual|usually|normally|often|reliable|history|historical|historic|track record|past|average|typical|typically|punctual|always|record|trend)\b/) && !has(w, /\b(now|today|right now|currently)\b/);

  // A train's track record: its last few runs, read at your station, and your own trips on it
  if (subject?.kind === "train" && aboutHistory) {
    const base = deps.today;
    const days = [1, 2, 3].map((n) => new Date(Date.parse(`${base}T00:00:00Z`) - n * 864e5).toISOString().slice(0, 10));
    const runs = await Promise.all(days.map((d) => deps.train(subject.no, d).catch(() => null)));
    const stopCode = subject.journey ? subject.journey.stopOverride?.code || subject.journey.to.code : null;
    const rows = [];
    let name = null;
    let stopName = null;
    let rating = null;
    runs.forEach((t, i) => {
      if (!t?.stops?.length) return;
      name ||= `${t.number} ${t.name}`;
      const halts = t.stops.filter((x) => x.halts);
      const target = halts.find((x) => x.code === stopCode) || halts.at(-1);
      stopName ||= target.name;
      if (rating == null && Number.isFinite(target.onTimeRating)) rating = target.onTimeRating;
      const delayAt = (x) => (x.passed ? x.delay?.arr ?? x.delay?.dep : null);
      // Your station when that day's run reported it; else the last station it did report from
      const at = Number.isFinite(delayAt(target)) ? target : [...halts].reverse().find((x) => Number.isFinite(delayAt(x)) && x.km > 0);
      if (at) rows.push({ date: days[i], delay: delayAt(at), where: at.name, mine: at === target });
    });
    const mineBefore = journeys.filter((j) => !j.for && j.no === subject.no && Number.isFinite(j.result?.arrDelay));
    if (!rows.length && !mineBefore.length) return { text: `I couldn't find recent runs of train ${subject.no} to go on. Ask again once it has run a day or two.`, about: subject };
    const wd = (iso) => new Intl.DateTimeFormat("en-GB", { weekday: "long", timeZone: "UTC" }).format(new Date(`${iso}T12:00:00Z`));
    const points = rows.map((x) => ({ tone: x.delay < 5 ? "good" : x.delay <= 15 ? "fair" : x.delay <= 45 ? "late" : "bad", icon: "calendar", text: x.mine ? `${wd(x.date)}: reached ${x.where} ${lateText(x.delay)}.` : `${wd(x.date)}: ${lateText(x.delay)} at ${x.where}, the last station reported that day.` }));
    if (mineBefore.length) {
      const sorted = mineBefore.map((j) => j.result.arrDelay).sort((a, b) => a - b);
      points.push({ tone: "info", icon: "route", text: `Your own ${mineBefore.length === 1 ? "trip" : `${mineBefore.length} trips`} on it: ${mineBefore.length === 1 ? lateText(sorted[0]) : `usually ${lateText(median(sorted))}`}.` });
    }
    if (rating != null) points.push({ tone: rating >= 7 ? "good" : rating >= 4 ? "fair" : "late", icon: "check", text: `Its on-time rating at ${stopName} is ${rating} out of 10 (RailYatri's, from many more runs).` });
    const ds = rows.map((x) => x.delay).sort((a, b) => a - b);
    const typical = median(ds);
    const spread = ds.length >= 2 ? ds.at(-1) - ds[0] : 0;
    const text = rows.length === 1
      ? `${name}: on its last run it was ${lateText(rows[0].delay)} at ${rows[0].where}.`
      : rows.length
      ? rows.every((x) => x.mine)
        ? `${name}: over the last ${rows.length} days it reached ${stopName} ${isOnTime(typical) ? "on time, usually" : `about ${lateText(typical)}, usually`}${spread > 30 ? `, but it swings a lot (${lateText(ds[0])} to ${lateText(ds.at(-1))})` : ""}.`
        : `${name}: over the last ${rows.length} days it ran ${isOnTime(typical) ? "on time, mostly" : `about ${lateText(typical)}, usually`}${spread > 30 ? `, swinging from ${lateText(ds[0])} to ${lateText(ds.at(-1))}` : ""}. The source doesn't have every day's arrival at ${stopName}, so some days are from the last station reported.`
      : `Train ${subject.no}: no runs in the last few days that I can read, but here's what I have.`;
    return {
      text,
      points,
      action: { label: `Open train ${subject.no}`, params: { m: "train", no: subject.no, d: subject.date || deps.today, s: stopCode } },
      chips: ["Where is it now?", "What's my seat?"],
      about: subject,
    };
  }

  // Is it usually late? (a flight's recent days)
  if (subject?.kind === "flight" && has(w, /\b(usual|usually|normally|often|reliable|history|track record|punctual|always)\b/) && !has(w, /\b(now|today|right now|currently)\b/)) {
    const f = await deps.flight(subject.no, subject.date);
    const ins = flightInsights(f);
    if (!ins) return { text: `I don't have enough recent days of ${fmtFlight(subject.no)} to say.`, about: subject };
    return {
      text: `${fmtFlight(subject.no)}: ${ins.headline.charAt(0).toLowerCase()}${ins.headline.slice(1)}. ${ins.forecast}`,
      points: ins.points,
      action: { label: `Open ${fmtFlight(subject.no)}`, params: { m: "flight", no: subject.no, d: f.date } },
      chips: [`Where's ${fmtFlight(subject.no)} now?`, "What's the gate?"],
      about: { kind: "flight", no: subject.no, date: f.date },
    };
  }

  // Live: where is it, is it late, the gate or platform. With no live data, a saved trip still
  // answers from its timetable, and says so.
  const fromSaved = (j, e) => {
    const fl = j.kind === "flight";
    const tz = j.depTz || IST;
    const atz = j.arrTz || tz;
    const why = e?.message && /connection|offline|network|fetch/i.test(e.message) ? "No connection on this phone, so no live status." : "I couldn't get live status just now.";
    return {
      text: `${why} By the timetable, ${j.for ? `${j.for}'s` : "your"} ${fl ? "flight" : "train"} ${fl ? fmtFlight(j.no) : j.no} leaves ${j.from.name} at ${clockIn(j.dep, tz)} and is due in ${stopOf(j).name} at ${clockIn(j.arr, atz)}, ${dayIn(j.arr, atz)}.`,
      chips: [`Is ${j.for ? `${j.for}'s` : "my"} ${fl ? "flight" : "train"} late?`],
      about: { kind: fl ? "flight" : "train", no: j.no, date: j.startDate, journey: j },
    };
  };
  const live = (get) => get().then((x) => ({ x }), (e) => ({ e }));
  if (subject) {
    if (subject.kind === "flight") {
      const got = await live(() => deps.flight(subject.no, subject.date));
      if (got.e) {
        if (subject.journey?.arr) return fromSaved(subject.journey, got.e);
        throw got.e;
      }
      const f = got.x;
      const d = f.departure;
      const a = f.arrival;
      const ph = f.status.phase;
      const { time: out, delay: outLate } = flightDeparture(f);
      const { time: inn, delay: inLate, at: inAt, due: inDue } = flightArrival(f);
      let text;
      if (ph === "pre") text = `${fmtFlight(f.number)} ${f.airline?.name || ""} leaves ${d.city || d.code} at ${clockIn(out, d.tz)}${Number.isFinite(outLate) ? `, ${lateText(outLate)}` : " by the timetable"}, ${untilWords(out, now)}. ${inAt === "gate" ? "It arrives in" : "It lands in"} ${a.city || a.code} at ${clockIn(inn, a.tz)}.`;
      else if (ph === "air") text = `${fmtFlight(f.number)} is in the air to ${a.city || a.code}, ${inAt === "gate" ? "at the gate" : "landing"} about ${clockIn(inn, a.tz)}${Math.abs(inLate) >= LATE_FROM ? `, ${lateText(inLate)}` : ""}.`;
      else if (ph === "landed") text = inDue ? `${fmtFlight(f.number)} has landed in ${a.city || a.code} and is due at the gate about ${clockIn(inn, a.tz)}${a.belt ? `. Bags on belt ${a.belt}` : ""}.` : `${fmtFlight(f.number)} ${inAt === "gate" ? "reached the gate" : "landed"} in ${a.city || a.code} at ${clockIn(inn, a.tz)}${a.belt ? `. Bags on belt ${a.belt}` : ""}.`;
      else if (ph === "cancelled") text = `${fmtFlight(f.number)} is cancelled.`;
      else text = `${fmtFlight(f.number)}: ${f.status.raw || ph}.`;
      const gate = d.gate ? ` Gate ${d.gate}${d.terminal ? `, terminal ${d.terminal}` : ""}.` : has(w, /\bgate\b/) ? " The gate isn't out yet; airlines usually give it 30 to 60 minutes before boarding." : "";
      return {
        text: text.replace(/\s+/g, " ") + gate,
        action: { label: `Open ${fmtFlight(f.number)}`, params: { m: "flight", no: f.number, d: f.date } },
        chips: [`Is ${fmtFlight(f.number)} usually late?`, "Where's the plane coming from?"].slice(0, ph === "pre" ? 2 : 1),
        about: { kind: "flight", no: f.number, date: f.date },
      };
    }
    // a train
    const date = subject.date || deps.today;
    const got = await live(() => deps.train(subject.no, date));
    if (got.e) {
      if (subject.journey?.arr) return fromSaved(subject.journey, got.e);
      throw got.e;
    }
    const t = projectRun(got.x, now); // the times ahead as the train's page works them out
    const halts = (t.stops || []).filter((s) => s.halts);
    const stopCode = subject.journey ? (subject.journey.stopOverride?.code || subject.journey.to.code) : null;
    const yours = halts.find((s) => s.code === stopCode);
    const ph = t.status.phase;
    let text;
    const said = lateText(t.status.delayMin); // nothing reported is never "on time"
    const boards = subject.journey && halts.find((s) => s.code === subject.journey.from.code);
    const owner = subject.journey?.for ? `${subject.journey.for} boards` : subject.journey ? "You board" : "It leaves";
    if (ph === "not_started") text = `${t.number} ${t.name} hasn't started yet. ${boards ? `${owner} at ${boards.name} at ${clockIn(boards.sched?.dep)}` : `It leaves ${halts[0]?.name} at ${clockIn(halts[0]?.sched?.dep)}`}.${cancelNotice(t) ? ` The railway's notice speaks of a cancellation: "${t.status.message}"` : ""}`;
    else if (ph === "arrived") text = `${t.number} ${t.name} reached ${halts.at(-1)?.name}${said ? `, ${said}` : ""}.`;
    else {
      const pos = t.position || {};
      text = `${t.number} ${t.name} is running${said ? ` ${said}` : ""}, ${pos.state === "at" ? "at" : "past"} ${pos.stationName}, ${pos.kmDone} of ${pos.kmTotal} km done.`;
    }
    if (yours && !yours.passed) {
      const at = yours.expected?.arr || yours.sched?.arr;
      if (ph === "running" && (runEnd(t, stopCode, now).state === "unreported" || Date.parse(at) <= now)) text += ` It's due at ${yours.name} now, and nobody has reported it there yet.`;
      else if (at) text += ` ${yours.expected?.arr ? "It should reach" : "The timetable has it reaching"} ${yours.name} ${yours.expected?.arr ? "about " : "at "}${clockIn(at)}${yours.platform ? `, platform ${yours.platform}` : ""}.`;
    } else if (!yours && subject.journey?.arr && has(w, ARRIVING)) text += ` The timetable has it reaching ${stopOf(subject.journey).name} at ${clockIn(subject.journey.arr)}.`;
    else if (has(w, /\bplatform\b/) && halts[0]?.platform) text += ` It leaves ${halts[0].name} from platform ${halts[0].platform}.`;
    return {
      text,
      action: { label: `Open train ${t.number}`, params: { m: "train", no: t.number, d: t.date, s: stopCode } },
      chips: [`Is it on time?`, subject.journey?.for ? `When's ${subject.journey.for}'s next trip?` : "When's my next trip?"],
      about: { kind: "train", no: t.number, date: t.date, journey: subject.journey },
    };
  }

  // The weather where you arrive
  if (!named && has(w, /\b(weather|temperature|rain|raining|forecast|hot|cold|umbrella)\b/)) {
    // A place named: the trip that goes there, never the weather somewhere else
    const place = (r.raw.toLowerCase().match(/\b(?:in|at)\s+([a-z][a-z .'-]*?)(?:\s+(?:today|tomorrow|tonight|now|when|on|this|next|right)\b.*)?[?.! ]*$/) || [])[1]?.trim();
    const there = place && !/^(the |my |celsius|fahrenheit|general)/.test(place) ? place : null;
    const goes = (x) => [x.to?.name, x.stopOverride?.name, x.to?.code].some((n) => n && (n.toLowerCase().includes(there) || there.includes(n.toLowerCase())));
    const j = there ? upcoming.find(goes) : ofKind(upcoming)[0];
    if (!j && there) return { text: `I read the weather where your saved trips arrive, and none coming up goes to ${there.replace(/(^|\s)[a-z]/g, (c) => c.toUpperCase())}.` };
    if (!j) return { text: "Save a trip and I'll tell you the weather where you arrive." };
    if (!deps.weather) return { text: "I can't read the weather from here." };
    const ahead = Date.parse(j.arr || j.dep) - now;
    if (ahead > 3.5 * 86400000) return { text: `You reach ${stopOf(j).name} ${untilWords(j.arr || j.dep, now)}. The forecast for that time opens about 3 days before; ask me again then.`, about: { kind: j.kind === "flight" ? "flight" : "train", no: j.no, date: j.startDate, journey: j } };
    const w2 = await deps.weather(j);
    if (!w2) return { text: `I couldn't read the weather for ${stopOf(j).name} just now.` };
    return { text: `When you arrive in ${stopOf(j).name}: about ${w2.temp}°C, ${w2.label}.${w2.dark ? " It'll be dark." : ""}`, about: { kind: j.kind === "flight" ? "flight" : "train", no: j.no, date: j.startDate, journey: j } };
  }

  // How long, how far
  if (!named && has(w, /\b(how long|how far|distance|duration|km|hours)\b/) && !has(w, /\b(travelled|traveled|this year|total|so far)\b/)) {
    const j = ofKind(upcoming)[0];
    if (!j) return { text: "No upcoming trip saved to measure." };
    const mins = j.schedMin ?? (j.arr ? Math.round((Date.parse(j.arr) - Date.parse(j.dep)) / 60000) : null);
    const hm = mins ? `${Math.floor(mins / 60)}h ${String(mins % 60).padStart(2, "0")}m` : null;
    return { text: `${j.from.name} to ${stopOf(j).name}: ${[hm ? `${hm} ${j.kind === "flight" ? "gate to gate" : "on the train"}` : null, j.km ? `${Math.round(j.km).toLocaleString("en-US")} km` : null].filter(Boolean).join(", ") || "I don't have its times yet"}.` };
  }

  // Which platform
  if (!named && has(w, /\bplatform\b/)) {
    const j = upcoming.find((x) => x.kind !== "flight");
    if (!j) return { text: "No train trip coming up." };
    const pf = j.booking?.platform;
    return { text: pf ? `Train ${j.no} usually leaves ${j.from.name} from platform ${pf}. Platforms can change on the day: Track's live page shows the latest.` : `I don't have a platform for train ${j.no} yet. It shows on the live page once the station announces it.`, action: { label: "Open live status", params: { m: "train", no: j.no, d: j.startDate, s: stopOf(j).code } } };
  }

  // My seat, coach, booking
  if (has(w, /\b(seat|coach|berth|booking|pnr|ticket|confirmed|waitlist|rac|chart)\b/)) {
    const j = ofKind(upcoming)[0];
    if (!j) return { text: "You don't have an upcoming trip saved. Add one in Trips, or type a PNR here and I'll read it.", chips: ["When's my next trip?"] };
    const fl = j.kind === "flight";
    const seat = fl ? (j.seat ? `seat ${j.seat}` : null) : [j.cls, j.coach, j.seat ? `seat ${j.seat}` : null].filter(Boolean).join(", ");
    const b = j.booking;
    const status = b ? ` Booking: ${b.overall === "confirmed" ? "confirmed" : b.overall === "waitlist" ? "waitlisted" : b.overall}${b.chart === "prepared" ? ", chart prepared" : ""}.` : "";
    return {
      text: `${fl ? `Flight ${fmtFlight(j.no)}` : `Train ${j.no}`} on ${dayIn(j.dep, j.depTz || IST)}: ${seat || "no seat saved yet"}.${status}`,
      action: { label: "Open in My trips", params: { m: fl ? "flight" : "train", v: "journeys" } },
      about: { kind: fl ? "flight" : "train", no: j.no, date: j.startDate, journey: j },
    };
  }

  // My next trip
  if (has(w, /\b(next|upcoming|coming up|when do i|when am i|when's my|whens my|my trip|leave|leaving|travel(l)?ing)\b/) || (who && has(w, /\b(when|trip|flight|train)\b/))) {
    const j = ofKind(upcoming)[0];
    if (!j) return { text: `You don't have ${r.kind ? `a ${r.kind}` : "a trip"} coming up. Add one in Trips and I'll keep an eye on it.` };
    const fl = j.kind === "flight";
    const tz = j.depTz || IST;
    // Its latest times when this phone has them, the timetable's beside them when they differ
    const at = deps.latest?.(j) || {};
    const [dep, arr] = [at.dep || j.dep, at.arr || j.arr];
    const plan = (now_, was, z) => (Math.abs(Date.parse(now_) - Date.parse(was)) >= 60000 ? ` (planned ${clockIn(was, z)})` : "");
    const others = ofKind(upcoming).length - 1;
    const whose = j.for ? `${j.for}'s` : "Your";
    const mineOrTheirs = j.for ? `${j.for}'s` : "my";
    const atz = j.arrTz || tz;
    if (has(w, ARRIVING) && !has(w, WEATHER) && j.arr) {
      return {
        text: `${whose} ${fl ? "flight" : "train"} ${fl ? fmtFlight(j.no) : j.no}${j.name ? ` ${j.name}` : ""} is due in ${stopOf(j).name} at ${clockIn(arr, atz)}${plan(arr, j.arr, atz)} on ${dayIn(arr, atz)}${at.arr ? "" : " by the timetable"}: ${untilWords(arr, now)}. It leaves ${j.from.name} at ${clockIn(dep, tz)}${plan(dep, j.dep, tz)}.`,
        action: { label: "Open live status", params: fl ? { m: "flight", no: j.no, d: j.startDate } : { m: "train", no: j.no, d: j.startDate, s: j.stopOverride?.code || j.to.code } },
        chips: [`Is ${mineOrTheirs} ${fl ? "flight" : "train"} late?`],
        about: { kind: fl ? "flight" : "train", no: j.no, date: j.startDate, journey: j },
      };
    }
    if (Date.parse(j.dep) <= now) {
      const then = ofKind(upcoming).find((x) => Date.parse(x.dep) > now);
      const nm = (x) => `${x.kind === "flight" ? fmtFlight(x.no) : x.no}${x.name ? ` ${x.name}` : ""}, ${x.from.name} to ${stopOf(x).name}`;
      return {
        text: `${whose} ${fl ? "flight" : "train"} now is ${nm(j)}, due out at ${clockIn(dep, tz)}${plan(dep, j.dep, tz)} on ${dayIn(dep, tz)}. ${then ? `Next is ${nm(then)}, on ${dayIn(then.dep, then.depTz || IST)} at ${clockIn(then.dep, then.depTz || IST)}: ${untilWords(then.dep, now)}.` : "Nothing else is coming up."}`,
        action: { label: "Open live status", params: fl ? { m: "flight", no: j.no, d: j.startDate } : { m: "train", no: j.no, d: j.startDate, s: j.stopOverride?.code || j.to.code } },
        chips: [`Is ${mineOrTheirs} ${fl ? "flight" : "train"} late?`],
        about: { kind: fl ? "flight" : "train", no: j.no, date: j.startDate, journey: j },
      };
    }
    return {
      text: `${whose} next ${fl ? "flight" : "train"} is ${fl ? fmtFlight(j.no) : j.no}${j.name ? ` ${j.name}` : ""}, ${j.from.name} to ${stopOf(j).name}, on ${dayIn(dep, tz)} at ${clockIn(dep, tz)}${plan(dep, j.dep, tz)}${at.dep ? "" : " by the timetable"}: ${untilWords(dep, now)}.${others > 0 ? ` After that you have ${others} more.` : ""}`,
      action: { label: "Open live status", params: fl ? { m: "flight", no: j.no, d: j.startDate } : { m: "train", no: j.no, d: j.startDate, s: stopOf(j).code } },
      chips: [`What's ${mineOrTheirs} seat?`, `Is ${mineOrTheirs} ${fl ? "flight" : "train"} late?`],
      about: { kind: fl ? "flight" : "train", no: j.no, date: j.startDate, journey: j },
    };
  }

  // My last trip
  if (has(w, /\b(last|previous|recent)\b.*\b(trip|train|flight|journey)\b/)) {
    const j = ofKind(past)[0];
    if (!j) return { text: "No past trips saved yet." };
    const d = j.result?.arrDelay;
    return { text: `Your last ${j.kind === "flight" ? "flight" : "train"} was ${j.no}, ${j.from.name} to ${stopOf(j).name}, on ${dayIn(j.dep, j.depTz || IST)}${Number.isFinite(d) ? `. It arrived ${lateText(d)}` : ""}.` };
  }

  // Totals and patterns
  if (has(w, /\b(how (many|much|often)|km|kilomet|distance|stats|travelled|traveled|this year|on time|late (usually|often)|total|summary|so far)\b/)) {
    // Your travel, as the You screen counts it: trips you follow for someone else aren't yours
    const yours = journeys.filter((j) => !j.for);
    const t = travelInsights(yours, new Date(now));
    const year = t.months.reduce((n, m) => n + m.train + m.flight, 0);
    const far = [t.kmTrain && `${t.kmTrain.toLocaleString("en-US")} km by train`, t.kmAir && `${t.kmAir.toLocaleString("en-US")} km flown`].filter(Boolean).join(" and ");
    if (!yours.length) return { text: journeys.length ? "The trips saved here are all for other people. Trips of your own count here." : "Nothing saved yet. Trips you add in Trips count here." };
    return {
      text: `In the last 12 months: ${year} trip${year === 1 ? "" : "s"}${far ? `, ${far}` : ""}.${t.recorded ? ` ${t.onTime} of ${t.recorded} arrived no more than 15 min late.` : ""}`,
      points: t.points,
      action: { label: "See it all in You", params: { v: "profile" } },
    };
  }

  // Time somewhere
  const where = (w.match(/\btime (?:is it )?in ([a-z .'-]+?)\??$/) || [])[1];
  if (where && deps.zones) {
    const tz = deps.zones(where);
    if (tz) return { text: `It's ${clockIn(new Date(now).toISOString(), tz)} in ${where.replace(/\b\w/g, (c) => c.toUpperCase())}, ${dayIn(new Date(now).toISOString(), tz)}.` };
  }

  return {
    text: "I didn't catch that. I can answer questions about your trips, and about any train (5 digits), flight (like 6E 6254), PNR or plane.",
    chips: SUGGEST.start.slice(0, 4),
  };
}
