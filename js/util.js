/**
 * DOM builder. All text goes through textContent, so data from the API
 * can never become HTML. Static, trusted SVG comes only from icons.js.
 */
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props || {})) {
    if (value == null || value === false) continue;
    if (key === "class") el.className = value;
    else if (key === "text") el.textContent = value;
    else if (key === "vars") for (const [k, v] of Object.entries(value)) el.style.setProperty(k, v);
    else if (key === "on") for (const [evt, fn] of Object.entries(value)) el.addEventListener(evt, fn);
    else if (key === "svg") el.append(svg(value));
    else if (key in el && !key.startsWith("aria") && !key.startsWith("data")) el[key] = value;
    else el.setAttribute(key, value === true ? "" : String(value));
  }
  append(el, children);
  return el;
}

function append(el, children) {
  for (const child of children.flat(Infinity)) {
    if (child == null || child === false) continue;
    el.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
}

const tpl = typeof document !== "undefined" ? document.createElement("template") : null; // none in tests run outside a browser
/** Parse a trusted, static SVG string from icons.js. */
export function svg(markup) {
  tpl.innerHTML = markup.trim();
  return tpl.content.firstElementChild.cloneNode(true);
}

export const $ = (sel, root = document) => root.querySelector(sel);

/** Replace an element's children, skipping empty ones. (The browser's own replaceChildren prints null as "null".) */
export const put = (el, ...kids) => el.replaceChildren(...kids.flat(Infinity).filter((k) => k != null && k !== false && k !== ""));

/* ---------------- time ---------------- */

export const IST = "Asia/Kolkata";

// Making a date formatter is slow (a list of 200 trips made over a thousand): one of each kind, kept
const formatters = new Map();
export function dtf(locale, opts) {
  if (!opts?.timeZone) return new Intl.DateTimeFormat(locale, opts); // the phone's own zone changes as you travel
  const key = `${locale}|${JSON.stringify(opts)}`;
  if (!formatters.has(key)) formatters.set(key, new Intl.DateTimeFormat(locale, opts));
  return formatters.get(key);
}

export function todayIn(tz = IST) {
  return dtf("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

/**
 * Today where the phone is. A flight's date is the local date where it leaves; before we know the
 * airport, the phone's own date is the best guess. Trains use todayIn(IST).
 */
export const phoneToday = () => dtf("en-CA").format(new Date());

export function addDays(iso, n) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** True unless the person chose a 24-hour clock (set on <html> by theme.js). */
export const twelveHour = () => typeof document === "undefined" || document.documentElement.dataset.clock !== "24";

/** A weather table's own local time ("2026-12-29T06:51") as an instant. */
export const atLocal = (w, local) => Date.parse(`${local}:00Z`) - (w.offsetSec || 0) * 1000;

/** The middle value ("usually"), rounded: halfway between the middle two when there's an even number. */
export function median(xs) {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return !s.length ? null : s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2);
}

export function clock(iso, tz = IST, twelve = twelveHour()) {
  if (!iso) return "";
  return dtf("en-GB", {
    timeZone: tz,
    hour: twelve ? "numeric" : "2-digit",
    minute: "2-digit",
    hour12: twelve,
  })
    .format(new Date(iso))
    .replace(/\s?am$/i, " AM")
    .replace(/\s?pm$/i, " PM");
}

/** A plain "HH:MM" (like a chosen search time) in the person's clock. */
export function hm(hhmm, twelve = twelveHour()) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm || "");
  if (!m) return hhmm || "";
  const H = +m[1];
  if (!twelve) return `${String(H).padStart(2, "0")}:${m[2]}`;
  return `${H % 12 || 12}:${m[2]} ${H < 12 ? "AM" : "PM"}`;
}

/** Whole days from baseDate (YYYY-MM-DD) to the local date of iso in tz: the "+1" in timetables. */
export function dayShift(iso, baseDate, tz = IST) {
  if (!iso || !baseDate) return 0;
  return Math.round((Date.parse(`${dateKey(iso, tz)}T00:00:00Z`) - Date.parse(`${baseDate}T00:00:00Z`)) / 86400000);
}

/**
 * A time for display: AM/PM set small, and "+1" when it falls on a later day.
 * Screen readers hear "4:30 PM, next day".
 */
export function timeNode(iso, tz = IST, { shift = 0, cls = "", text = null } = {}) {
  const label = text ?? clock(iso, tz);
  const m = /^(.*) (AM|PM)$/.exec(label);
  return h(
    "span",
    { class: `tm${cls ? ` ${cls}` : ""}` },
    m ? [m[1], h("small", { class: "ampm", text: ` ${m[2]}` })] : label,
    shift > 0 ? [h("sup", { class: "plus", "aria-hidden": "true", text: `+${shift}` }), h("span", { class: "sr-only", text: shift === 1 ? ", next day" : `, ${shift} days later` })] : null
  );
}

export function dayLabel(iso, tz = IST) {
  if (!iso) return "";
  return dtf("en-GB", { timeZone: tz, weekday: "short", day: "numeric", month: "short" }).format(new Date(iso));
}

export function longDate(isoDate) {
  return dtf("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(
    new Date(`${isoDate}T00:00:00Z`)
  );
}

/** "1:43 PM", "1:43 PM yesterday" or "1:43 PM on Fri 11 Dec": a time, with its day when it isn't today. */
export function clockDay(iso, tz = IST, now = Date.now()) {
  if (!iso) return "";
  const t = clock(iso, tz);
  const d = dateKey(iso, tz);
  const today = dateKey(new Date(now).toISOString(), tz);
  if (d === today) return t;
  const y = new Date(Date.parse(`${today}T12:00:00Z`) - 86400000).toISOString().slice(0, 10);
  return d === y ? `${t} yesterday` : `${t} on ${dayLabel(iso, tz)}`;
}

export function dateKey(iso, tz = IST) {
  return iso ? dtf("en-CA", { timeZone: tz }).format(new Date(iso)) : "";
}

export function duration(ms) {
  const mins = Math.max(0, Math.round(ms / 60000));
  const hrs = Math.floor(mins / 60);
  const rest = mins % 60;
  if (hrs === 0) return `${rest} min`;
  // Days away reads better as days: "20d 2h", not "482h 19m".
  if (hrs >= 48) return `${Math.floor(hrs / 24)}d ${hrs % 24}h`;
  return `${hrs}h ${String(rest).padStart(2, "0")}m`;
}

/** A countdown a screen keeps by itself: { left: when, long } → "1h 49m", "3d 4h". */
export const countdown = (ms) => (ms >= 86400000 ? `${Math.floor(ms / 86400000)}d ${Math.floor((ms % 86400000) / 3600000)}h` : duration(ms));
export function leftText({ left, long }) {
  const ms = Math.max(0, Date.parse(left) - Date.now());
  return ms < 60000 ? "under a minute" : long ? countdown(ms) : duration(ms);
}

export function ago(iso) {
  if (!iso) return "";
  const mins = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.floor(mins / 60);
  const days = Math.floor(hrs / 24);
  return hrs < 24 ? `${hrs}h ${mins % 60}m ago` : days === 1 ? "a day ago" : `${days} days ago`;
}

export function relativeDay(isoDate, today) {
  const diff = Math.round((Date.parse(`${isoDate}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86400000);
  if (diff === 0) return "Today";
  if (diff === 1) return "Tomorrow";
  if (diff === -1) return "Yesterday";
  return diff > 0 ? `In ${diff} days` : `${-diff} days ago`;
}

/**
 * One meaning of "on time" across Track, for a single trip or stop: less than 5 minutes either
 * side of the timetable. Anything else is said in minutes ("5 min late", "6m early").
 * Percentages over many trips are different and always say so: "within 15 min" (ON_TIME_STAT,
 * the airlines' and railways' own line for punctuality).
 */
export const LATE_FROM = 5;
export const ON_TIME_STAT = 15;
export const isOnTime = (min) => Number.isFinite(min) && Math.abs(min) < LATE_FROM;

/** From this many minutes late, a delay is shown in the stronger colour, on every screen. */
export const LATE_BAD = 30;
/** One colour rule for a delay everywhere: "ok" on time, "early", "late", "bad" from 30 min. */
export const delayTone = (min) => (!Number.isFinite(min) ? null : min >= LATE_BAD ? "bad" : min >= LATE_FROM ? "late" : min <= -LATE_FROM ? "early" : "ok");
export const isLateTone = (cls) => cls === "late" || cls === "bad";

/** A train not yet started whose notice from the railway speaks of a cancellation (all or part of the run: the notice says which). */
export const cancelNotice = (run) => (run?.status?.phase === "not_started" && /cancel/i.test(run.status.message || "") ? { cls: "bad", text: "Cancellation notice" } : null);

/** A delay in words and its colour, or null when there's no delay to speak of (never "On time" by default). */
export function delayChip(min) {
  if (!Number.isFinite(min)) return null;
  const cls = delayTone(min);
  if (isLateTone(cls)) return { cls, text: `${fmtMin(min)} late` };
  if (cls === "early") return { cls, text: `${fmtMin(-min)} early` };
  return { cls: "ok", text: "On time" };
}

export function fmtMin(m) {
  m = Math.abs(Math.round(m));
  return m >= 60 ? `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ""}` : `${m}m`;
}

/** Offset in minutes of a time zone at a given instant. */
export function tzOffset(tz, at = new Date()) {
  const parts = dtf("en-US", {
    timeZone: tz,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).formatToParts(at);
  const get = (t) => +parts.find((p) => p.type === t).value;
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"));
  return Math.round((asUtc - (at.getTime() - at.getSeconds() * 1000 - at.getMilliseconds())) / 60000);
}

/* ---------------- geometry ---------------- */

const rad = (d) => (d * Math.PI) / 180;
const deg = (r) => (r * 180) / Math.PI;

/** Points along the great circle from a to b, as [lon, lat]. */
export function greatCircle(a, b, n = 64) {
  const [lon1, lat1, lon2, lat2] = [rad(a[0]), rad(a[1]), rad(b[0]), rad(b[1])];
  const d = 2 * Math.asin(Math.sqrt(Math.sin((lat2 - lat1) / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin((lon2 - lon1) / 2) ** 2));
  if (d === 0) return [a, b];
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const f = i / n;
    const A = Math.sin((1 - f) * d) / Math.sin(d);
    const B = Math.sin(f * d) / Math.sin(d);
    const x = A * Math.cos(lat1) * Math.cos(lon1) + B * Math.cos(lat2) * Math.cos(lon2);
    const y = A * Math.cos(lat1) * Math.sin(lon1) + B * Math.cos(lat2) * Math.sin(lon2);
    const z = A * Math.sin(lat1) + B * Math.sin(lat2);
    pts.push([deg(Math.atan2(y, x)), deg(Math.atan2(z, Math.sqrt(x * x + y * y)))]);
  }
  return pts;
}

/** Split a polyline at fraction f (0..1) of its length. Returns [done, ahead, point]. */
export function splitLine(points, f) {
  if (points.length < 2) return [points, points, points[0]];
  const segs = [];
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    const len = Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
    segs.push(len);
    total += len;
  }
  let target = Math.min(Math.max(f, 0), 1) * total;
  for (let i = 0; i < segs.length; i++) {
    if (target <= segs[i] || i === segs.length - 1) {
      const t = segs[i] ? Math.min(target / segs[i], 1) : 0;
      const p = [points[i][0] + (points[i + 1][0] - points[i][0]) * t, points[i][1] + (points[i + 1][1] - points[i][1]) * t];
      return [[...points.slice(0, i + 1), p], [p, ...points.slice(i + 1)], p];
    }
    target -= segs[i];
  }
  return [points, [points.at(-1)], points.at(-1)];
}

/** Interpolate a train's position by km along stations that have coordinates. */
export function pointAtKm(stations, km) {
  const pts = stations.filter((s) => s.lat != null && s.lon != null).sort((a, b) => a.km - b.km);
  if (!pts.length) return null;
  if (km <= pts[0].km) return [pts[0].lon, pts[0].lat];
  for (let i = 1; i < pts.length; i++) {
    if (km <= pts[i].km) {
      const a = pts[i - 1];
      const b = pts[i];
      const t = b.km === a.km ? 0 : (km - a.km) / (b.km - a.km);
      return [a.lon + (b.lon - a.lon) * t, a.lat + (b.lat - a.lat) * t];
    }
  }
  const last = pts.at(-1);
  return [last.lon, last.lat];
}

export const prefersReducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** True when the page is showing its dark palette (chosen, or the device's: see theme.js). */
export function isDarkTheme() {
  return document.documentElement.dataset.theme === "dark";
}

/** Initial compass bearing in degrees from a to b ([lon, lat]). */
export function bearing(a, b) {
  const [l1, p1, l2, p2] = [rad(a[0]), rad(a[1]), rad(b[0]), rad(b[1])];
  const y = Math.sin(l2 - l1) * Math.cos(p2);
  const x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(l2 - l1);
  return (deg(Math.atan2(y, x)) + 360) % 360;
}

/** Touchdown to gate, by the source's own estimates or timetable, in ms. Null when it gives none. */
export function taxiIn(times) {
  for (const k of ["est", "sched"]) {
    const ms = Date.parse(times?.in?.[k] || "") - Date.parse(times?.on?.[k] || "");
    if (ms >= 0 && ms < 3600000) return ms;
  }
  return null;
}

/**
 * A flight's arrival as every screen shows it. Touching down and reaching the gate are two times,
 * and the timetable is for the gate, so:
 *   time   at the gate wherever that's known (at: "gate"), else touchdown (at: "runway")
 *   lands  touchdown on its own, when it's known
 *   delay  how late `time` is. A touchdown can only be called late: before the timetable's gate
 *          time it isn't "early", as nobody has said how long the taxi in is
 *   due    landed, and not yet reported at the gate, so `time` is an estimate (soft)
 * In the air the plane's live speed comes first, then the airline's estimate, then the timetable.
 */
export function flightArrival(f) {
  const ph = f?.status?.phase;
  const a = f?.arrival || {};
  const t = f?.times || {};
  const soft = ph !== "landed" && !!(a.liveEta || a.revised);
  const runway = (lands) => {
    const r = reportedTime(f, a.sched, lands, null);
    return { ...r, delay: r.delay > 0 ? r.delay : null, soft, at: "runway", lands };
  };
  if (ph === "air" && a.liveEta) {
    const taxi = taxiIn(t);
    if (taxi == null) return runway(a.liveEta);
    return { ...reportedTime(f, a.sched, new Date(Date.parse(a.liveEta) + taxi).toISOString(), null), soft, at: "gate", lands: a.liveEta };
  }
  if (ph === "landed") {
    const down = a.runway || t.on?.actual || null;
    const gate = t.in?.actual || t.in?.est || (a.revised && a.revised !== down ? a.revised : null) || (a.actual && a.actual !== down ? a.actual : null);
    if (!gate && down) return runway(down);
    // Down but still taxiing: its gate time is only what's expected
    const due = !!t.in?.est && !t.in.actual;
    return { ...reportedTime(f, a.sched, gate, f?.status?.delayArr), soft: due, due, at: "gate", lands: down };
  }
  return { ...reportedTime(f, a.sched, a.revised || null, f?.status?.delayArr), soft, at: "gate", lands: ph === "air" ? t.on?.est || null : null };
}

/** The same for the departure: its time, how late that is, and whether anyone has said so. */
export function flightDeparture(f) {
  const d = f?.departure || {};
  return reportedTime(f, d.sched, d.revised || (f?.status?.phase !== "pre" && d.actual) || null, f?.status?.delayDep);
}

/** known: someone has reported on this time. Without that it's the timetable, and never "on time". */
function reportedTime(f, sched, moved, said) {
  const time = moved || sched || null;
  const known = f?.status?.reported !== false && !!time && (!!moved || Number.isFinite(said));
  const delay = !known ? null : moved && sched ? Math.round((Date.parse(moved) - Date.parse(sched)) / 60000) : Number.isFinite(said) ? said : null;
  return { time, delay, known };
}

/** A flight number as people write it: "6E 6254", "AI 2621". One format everywhere. */
export const flightNo = (no) => String(no || "").replace(/^([A-Z0-9]{2})(\d)/, "$1 $2");

/** A tap outside a sheet closes it, except the second tap of a double tap on the button that opened it. */
export function closeOnBackdrop(d, { ask = false } = {}) {
  let openedAt = 0;
  // ask: a form you've typed in isn't thrown away by a stray tap beside it
  let typed = false;
  if (ask) d.addEventListener("input", () => (typed = true));
  const sure = () => !typed || confirm("Close without saving what you typed?");
  new MutationObserver(() => ((typed = false), d.open && (openedAt = performance.now()))).observe(d, { attributes: true, attributeFilter: ["open"] });
  d.addEventListener("click", (e) => e.target === d && performance.now() - openedAt > 400 && sure() && d.close());
}

/** A time zone this phone knows: one it doesn't stops a clock from being drawn at all. */
export function isZone(z) {
  if (typeof z !== "string" || !z) return false;
  try {
    return !!new Intl.DateTimeFormat("en", { timeZone: z });
  } catch {
    return false;
  }
}
