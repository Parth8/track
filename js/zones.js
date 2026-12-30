// Time zones, done by the browser's own zone database (Intl), so daylight saving is right for
// the actual date of every time shown, every year, with nothing of ours to keep up to date.
import { isZone } from "./util.js";

/** The short name people use for a zone at that moment ("BST" in summer, "GMT" in winter). */
export function zoneName(iso, tz) {
  const at = new Date(iso || Date.now());
  for (const locale of ["en-IN", "en-US", "en-GB", "en-AU"]) {
    try {
      const n = new Intl.DateTimeFormat(locale, { timeZone: tz, timeZoneName: "short" }).formatToParts(at).find((p) => p.type === "timeZoneName")?.value;
      if (n && !/^(GMT|UTC)[+-]/.test(n)) return n;
    } catch {
      return "";
    }
  }
  return offsetName(iso, tz);
}

/** "GMT+5:30", for the moment given. */
export function offsetName(iso, tz) {
  const m = offsetMin(iso, tz);
  if (!m) return "GMT";
  const a = Math.abs(m);
  return `GMT${m > 0 ? "+" : "−"}${Math.floor(a / 60)}${a % 60 ? `:${String(a % 60).padStart(2, "0")}` : ""}`;
}

/** Minutes ahead of UTC in a zone at a moment. */
export function offsetMin(iso, tz) {
  const at = new Date(iso || Date.now());
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })
      .formatToParts(at)
      .map((p) => [p.type, p.value])
  );
  const asUtc = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour % 24, +parts.minute);
  return Math.round((asUtc - Math.floor(at.getTime() / 60000) * 60000) / 60000);
}

/** The long name of a zone: "India Standard Time", "Gulf Standard Time". */
export function zoneLong(iso, tz) {
  try {
    return new Intl.DateTimeFormat("en-GB", { timeZone: tz, timeZoneName: "long" }).formatToParts(new Date(iso || Date.now())).find((p) => p.type === "timeZoneName")?.value || tz;
  } catch {
    return tz;
  }
}

/** A city for a zone id: "Asia/Kolkata" → "Kolkata", "America/New_York" → "New York". */
export const zoneCity = (tz) => String(tz || "").split("/").pop().replace(/_/g, " ");

// Some browsers still go by a city's old name: one name for each, the one people search by
const RENAMED = { "Asia/Calcutta": "Asia/Kolkata", "Asia/Katmandu": "Asia/Kathmandu", "Asia/Saigon": "Asia/Ho_Chi_Minh", "Asia/Rangoon": "Asia/Yangon", "Europe/Kiev": "Europe/Kyiv" };
const nowNamed = (tz) => (RENAMED[tz] && isZone(RENAMED[tz]) ? RENAMED[tz] : tz);

export const deviceZone = () => nowNamed(Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC");

/** Every time zone this browser knows, each once. */
export function allZones() {
  try {
    return [...new Set(Intl.supportedValuesOf("timeZone").map(nowNamed))];
  } catch {
    return ["Asia/Kolkata", "Asia/Dubai", "Europe/London", "America/New_York", "Asia/Singapore", "Australia/Sydney"];
  }
}
