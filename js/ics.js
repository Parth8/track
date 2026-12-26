// Calendar files (.ics) that any calendar app opens: one event, or one for each part of a journey.

const time = (iso) => new Date(iso).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
const text = (s) => String(s || "").replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
// The day there, then days counted on the calendar (24 hours more can be the day after next when clocks change)
const day = (iso, tz, plus = 0) => new Date(Date.parse(`${new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date(iso))}T00:00:00Z`) + plus * 86400000).toISOString().slice(0, 10).replace(/-/g, "");

/** Calendar lines longer than 75 bytes go on as continuation lines (a space first), as the format asks. */
function fold(line) {
  const enc = new TextEncoder();
  if (enc.encode(line).length <= 75) return line;
  const out = [];
  let cur = "";
  for (const ch of line) {
    if (enc.encode(cur + ch).length > (out.length ? 74 : 75)) {
      out.push(cur);
      cur = "";
    }
    cur += ch;
  }
  out.push(cur);
  return out.join("\r\n ");
}

/**
 * events: [{ id, start, end?, title, place?, lines?, remind?: { hours, text }, days?: tz }]
 * days: only the days are known, so it's an all-day event, by the days in that zone.
 */
export function calendar(events, name = "My journeys") {
  const stamp = time(new Date().toISOString());
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    `PRODID:-//Track//${name}//EN`,
    ...events.flatMap((e) => [
      "BEGIN:VEVENT",
      `UID:${e.id}@track`,
      `DTSTAMP:${stamp}`,
      e.days ? `DTSTART;VALUE=DATE:${day(e.start, e.days)}` : `DTSTART:${time(e.start)}`,
      // (an all-day event ends on the day after its last)
      e.days ? `DTEND;VALUE=DATE:${day(e.end || e.start, e.days, 1)}` : e.end ? `DTEND:${time(e.end)}` : null,
      `SUMMARY:${text(e.title)}`,
      e.place ? `LOCATION:${text(e.place)}` : null,
      e.lines?.length ? `DESCRIPTION:${text(e.lines.join("\n"))}` : null,
      ...(e.remind ? ["BEGIN:VALARM", `TRIGGER:-PT${e.remind.hours}H`, "ACTION:DISPLAY", `DESCRIPTION:${text(e.remind.text)}`, "END:VALARM"] : []),
      "END:VEVENT",
    ]),
    "END:VCALENDAR",
  ]
    .filter(Boolean)
    .map(fold)
    .join("\r\n");
}
