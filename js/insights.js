import { delayTone, isOnTime, IST, ON_TIME_STAT, todayIn } from "./util.js";
import { boardDay, calledOff, isPast, stopOf, tripKm } from "./journeys.js";
// What the numbers say, in plain words. Rules stated here, no model, nothing leaves the phone.
// Every insight names the data it rests on ("the last 12 days"), so it can be checked.
//
//   flightInsights(f)        from the flight's recent days: a forecast range, a trend, the same
//                            day last week, time made up in the air, how steady the plane is
//   trainInsights(run, stop) from today's run so far: is the delay growing or shrinking, and
//                            the worst it has been
//   travelInsights(trips)    from your saved trips: by month, on time, routes, distance

const ON_TIME = ON_TIME_STAT; // for percentages only: "within 15 min" (one trip's "on time" is isOnTime)

const sorted = (xs) => [...xs].sort((a, b) => a - b);
export function quantile(xs, q) {
  const s = sorted(xs);
  if (!s.length) return null;
  const i = (s.length - 1) * q;
  const lo = Math.floor(i);
  const hi = Math.ceil(i);
  return Math.round(s[lo] + (s[hi] - s[lo]) * (i - lo));
}
const median = (xs) => quantile(xs, 0.5);

/** "on time", "12 min late", "1h 5m late", "8 min early" */
export function lateText(min) {
  if (min == null) return "";
  if (isOnTime(min)) return "on time";
  const a = Math.abs(min);
  const t = a >= 60 ? `${Math.floor(a / 60)}h${a % 60 ? ` ${a % 60}m` : ""}` : `${a} min`;
  return `${t} ${min > 0 ? "late" : "early"}`;
}

const WEEKDAY = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const weekday = (iso) => new Date(`${iso}T12:00:00Z`).getUTCDay();

/**
 * The flight's recent days, read. f.history is newest first: [{ date, depDelay, arrDelay,
 * cancelled, type }]. Returns null when there are fewer than 4 days to go on.
 */
export function flightInsights(f) {
  const rows = (f?.history || []).filter((r) => r.cancelled || Number.isFinite(r.depDelay));
  if (rows.length < 4) return null;
  const flown = rows.filter((r) => !r.cancelled && Number.isFinite(r.depDelay));
  const dep = flown.map((r) => r.depDelay);
  const cancelled = rows.length - flown.length;
  const within = dep.filter((d) => d <= ON_TIME).length;
  const lo = quantile(dep, 0.25);
  const hi = quantile(dep, 0.75);
  const typical = median(dep);
  const points = [];

  // The likely range: the middle half of recent days
  const range =
    within >= rows.length * 0.9 && dep.filter(isOnTime).length >= rows.length * 0.9
      ? "It almost always leaves on time."
      : isOnTime(lo)
        ? isOnTime(hi)
          ? `It left on time on ${dep.filter(isOnTime).length} of the last ${rows.length} days.`
          : `Half the days it left between on time and ${lateText(hi)}.`
        : `Half the days it left between ${lateText(lo)} and ${lateText(hi)}.`;

  // Trend: the last three flown days against the ones before
  const recent = flown.slice(0, 3).map((r) => r.depDelay);
  const before = flown.slice(3).map((r) => r.depDelay);
  if (recent.length === 3 && before.length >= 3) {
    const a = median(recent);
    const b = median(before);
    if (a - b >= 10) points.push({ tone: "late", icon: "up", text: `Running later lately: ${lateText(a)} over its last 3 flights, against ${lateText(b)} before.` });
    else if (b - a >= 10) points.push({ tone: "good", icon: "down", text: `Getting better: ${lateText(a)} over its last 3 flights, against ${lateText(b)} before.` });
  }

  // The same day last week
  if (f.date) {
    const wd = weekday(f.date);
    const week = new Date(Date.parse(`${f.date}T00:00:00Z`) - 7 * 86400000).toISOString().slice(0, 10);
    const same = rows.find((r) => r.date === week);
    if (same) points.push({ tone: same.cancelled ? "bad" : delayToneOf(same.depDelay), icon: "calendar", text: same.cancelled ? `Last ${WEEKDAY[wd]} it was cancelled.` : `Last ${WEEKDAY[wd]} it left ${lateText(same.depDelay)}.` });
  }

  // Made up (or lost) in the air: departure delay minus arrival delay
  const gains = flown.filter((r) => Number.isFinite(r.arrDelay)).map((r) => r.depDelay - r.arrDelay);
  if (gains.length >= 4) {
    const g = median(gains);
    if (g >= 5) points.push({ tone: "good", icon: "plane", text: `Usually makes up about ${g} min in the air, so it lands closer to time than it leaves.` });
    else if (g <= -5) points.push({ tone: "late", icon: "plane", text: `Usually loses about ${-g} more min by landing: busy skies or a long taxi in.` });
    const landed = flown.filter((r) => Number.isFinite(r.arrDelay));
    const onArr = landed.filter((r) => r.arrDelay <= ON_TIME).length;
    points.push({ tone: onArr / landed.length >= 0.7 ? "good" : "fair", icon: "check", text: `Landed within 15 min on ${onArr} of ${landed.length} days.` });
  }

  if (cancelled) points.push({ tone: "bad", icon: "close", text: `Cancelled ${cancelled} of the last ${rows.length} days.` });

  return {
    days: rows.length,
    typical,
    low: lo,
    high: hi,
    forecast: range,
    headline: `Left within 15 min on ${within} of ${flown.length} days flown`,
    points,
    basis: `From the last ${rows.length} days of this flight`,
  };
}

const delayToneOf = (min) => ({ ok: "good", early: "good", late: "late", bad: "bad" })[delayTone(min)] || "none";

/** Least squares slope of y on x. */
function slope(pts) {
  const n = pts.length;
  if (n < 2) return 0;
  const mx = pts.reduce((s, p) => s + p.x, 0) / n;
  const my = pts.reduce((s, p) => s + p.y, 0) / n;
  const num = pts.reduce((s, p) => s + (p.x - mx) * (p.y - my), 0);
  const den = pts.reduce((s, p) => s + (p.x - mx) ** 2, 0);
  return den ? num / den : 0;
}

/**
 * Today's run so far. stops: [{ code, name, km, halts, passed, delay: { arr, dep } }].
 * live: the newest report, { km, delay, place }, from the train's live position: often further
 * along than the last station it halted at, and the truest "now". Without it a train that lost
 * time and then made it back would still look like it was falling behind.
 * Returns null until the train has reported from at least three stations.
 */
export function trainInsights(stops, stopCode = null, live = null) {
  const halts = (stops || []).filter((s) => s.halts);
  const seen = halts
    .map((s, index) => ({ s, index, value: s.passed ? (s.delay?.dep ?? s.delay?.arr) : null }))
    .filter((p) => p.s.passed && Number.isFinite(p.value));
  if (seen.length < 3) return null;
  const lastKm = seen.at(-1).s.km;
  if (live && Number.isFinite(live.delay) && Number.isFinite(live.km) && live.km > lastKm + 5)
    seen.push({ s: { name: live.place || `km ${Math.round(live.km)}`, km: live.km }, index: seen.at(-1).index, value: live.delay, live: true });
  const now = seen.at(-1);
  const recent = seen.slice(-6);
  const per100 = slope(recent.map((p) => ({ x: p.s.km, y: p.value }))) * 100;
  const span = recent.some((p) => p.live) ? `${recent.length} reports` : `${recent.length} stations`;
  const peak = seen.reduce((a, p) => (p.value > a.value ? p : a), seen[0]);
  const points = [];
  let trend;
  if (per100 >= 3) {
    trend = "growing";
    points.push({ tone: "late", icon: "up", text: `The delay is growing: about ${Math.round(per100)} min more every 100 km over the last ${span}.` });
  } else if (per100 <= -3) {
    trend = "shrinking";
    points.push({ tone: "good", icon: "down", text: `Making up time: about ${Math.round(-per100)} min back every 100 km over the last ${span}.` });
  } else {
    trend = "steady";
    points.push({ tone: "info", icon: "check", text: `The delay is holding steady over the last ${span}.` });
  }
  if (peak.value >= 10 && peak !== now) points.push({ tone: peak.value > now.value ? "good" : "late", icon: "clock", text: `Worst so far: ${lateText(peak.value)} at ${peak.s.name}.` });
  // No "if it keeps this pace" guess at your stop: the page's expected time is the one estimate
  return {
    trend,
    now: now.value,
    per100: Math.round(per100 * 10) / 10,
    points,
    series: halts.map((s, index) => ({ index, label: s.code, km: s.km, value: s.passed ? (s.delay?.dep ?? s.delay?.arr ?? null) : null })),
    nowIndex: now.index,
    basis: `From today's run: ${seen.filter((p) => !p.live).length} stations so far${seen.at(-1).live ? ", and its latest live report" : ""}`,
  };
}

/**
 * Your saved trips, added up. trips: journeys (past and upcoming). now: a Date.
 * Months are the last 12, oldest first.
 */
export function travelInsights(trips, now = new Date()) {
  const months = [];
  const [y, m] = todayIn(IST, now).split("-").map(Number); // (it's the 1st in India before it is in UTC)
  for (let k = 11; k >= 0; k--) {
    const d = new Date(Date.UTC(y, m - 1 - k, 1));
    months.push({ key: d.toISOString().slice(0, 7), label: d.toLocaleString("en-GB", { month: "narrow", timeZone: "UTC" }), train: 0, flight: 0 });
  }
  // "Your last 12 months" means exactly that: every total below counts trips in those months only
  const from = `${months[0].key}-01`;
  const past = trips.filter((j) => isPast(j, now.getTime()) && !calledOff(j) && boardDay(j) >= from);
  const ends = (j) => `${j.from.name} to ${(j.kind === "flight" ? j.to : stopOf(j)).name}`;
  for (const j of past) {
    const m = months.find((x) => x.key === boardDay(j).slice(0, 7));
    if (m) m[j.kind === "flight" ? "flight" : "train"]++;
  }
  const delays = past.map((j) => j.result?.arrDelay).filter(Number.isFinite);
  const onTime = delays.filter((d) => d <= ON_TIME).length;
  const routes = {};
  for (const j of past) {
    const k = ends(j);
    (routes[k] ||= { name: k, n: 0, delays: [] }).n++;
    if (Number.isFinite(j.result?.arrDelay)) routes[k].delays.push(j.result.arrDelay);
  }
  const top = Object.values(routes).sort((a, b) => b.n - a.n)[0] || null;
  const km = tripKm;
  const longest = past.reduce((a, j) => (km(j) > km(a || {}) ? j : a), null);
  const busiest = months.reduce((a, m) => (m.train + m.flight > a.train + a.flight ? m : a), months[0]);
  const points = [];
  if (top && top.n > 1) points.push({ tone: "info", icon: "route", text: `Your most travelled route: ${top.name}, ${top.n} times${top.delays.length >= 3 ? `, usually ${lateText(median(top.delays))}` : ""}.` });
  if (longest && km(longest) > 0) points.push({ tone: "info", icon: "globe", text: `Longest trip: ${ends(longest)}, ${Math.round(km(longest)).toLocaleString("en-US")} km.` });
  if (busiest.train + busiest.flight > 1) points.push({ tone: "info", icon: "calendar", text: `Busiest month: ${new Date(`${busiest.key}-15T00:00:00Z`).toLocaleString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" })}, ${busiest.train + busiest.flight} trips.` });
  if (delays.length >= 3) {
    const worst = past.filter((j) => Number.isFinite(j.result?.arrDelay)).sort((a, b) => b.result.arrDelay - a.result.arrDelay)[0];
    if (worst.result.arrDelay > ON_TIME) points.push({ tone: "late", icon: "clock", text: `Latest arrival: ${ends(worst)}, ${lateText(worst.result.arrDelay)}.` });
  }
  return {
    months,
    past: past.length,
    recorded: delays.length,
    onTime,
    onTimePct: delays.length ? Math.round((100 * onTime) / delays.length) : null,
    kmTrain: Math.round(past.filter((j) => j.kind !== "flight").reduce((n, j) => n + km(j), 0)),
    kmAir: Math.round(past.filter((j) => j.kind === "flight").reduce((n, j) => n + km(j), 0)),
    points,
  };
}
