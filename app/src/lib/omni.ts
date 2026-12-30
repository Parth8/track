import { rideIn, readTripPath } from "~/links.js";
import { todayIn, IST } from "~/util.js";

// Countries' aircraft registration prefixes (ICAO nationality marks), longest first so "A6" wins.
// Typed without a hyphen, a registration has to start with a two- or three-character one, so an
// ordinary word ("hello", "delhi") isn't taken for a plane; one-letter marks need the hyphen (G-EUUA).
const REG_PREFIXES = "A9C A4O 4X 4R 5Y 5H 5N 6Y 7T 9A 9H 9K 9M 9N 9V A2 A6 A7 AP CC CN CS CX D2 EC EI EK EP ER ES ET EW EX EY EZ HA HB HC HK HL HP HR HS HZ JA JY LN LV LX LY LZ OB OD OE OH OK OM OO OY P4 PH PK PP PR PS PT PZ RA RP S2 S5 S7 SE SP SU SX TC TF TG TS TU UK UN UR V5 V8 VH VN VP VQ VT XA XU YA YI YK YL YR YU YV ZK ZS".split(" ");

/** A plane's registration (VT-IIK, A6-EUA, N784AV, or VTIIK typed without its dash), never a flight number. */
export function isReg(v: string) {
  const r = String(v || "").toUpperCase();
  if (r.length < 4 || r.length > 8 || /^[A-Z0-9]{2}\d{1,4}[A-Z]?$/.test(r)) return false;
  if (/^[A-Z0-9]{1,3}-[A-Z0-9]{1,5}$/.test(r) || /^N\d{1,5}[A-Z]{0,2}$/.test(r)) return true;
  const p = REG_PREFIXES.find((x) => r.startsWith(x));
  return !!p && /^[A-Z0-9]{2,5}$/.test(r.slice(p.length)) && /[A-Z]/.test(r.slice(p.length));
}

type Omni = { error: string } | { kind: "pnr"; pnr: string } | { kind: "train" | "flight"; no: string } | { kind: "plane"; reg: string };

/** One box for anything: what it looks like decides where it goes. */
export function readOmni(value: string): Omni {
  const x = String(value || "").toUpperCase().trim().replace(/[\s.]/g, "");
  if (!x) return { error: "Type a train or flight number, a PNR, or a plane's registration." };
  if (/^\d{10}$/.test(x)) return { kind: "pnr", pnr: x };
  if (/^\d{5}$/.test(x)) return { kind: "train", no: x };
  if (/^\d{1,4}$|^\d{6,9}$/.test(x)) return { error: `Train numbers have 5 digits and PNRs have 10. That one has ${x.length}.` };
  if (/^[A-Z0-9]{2}\d{1,4}[A-Z]?$/.test(x)) return { kind: "flight", no: x };
  if (isReg(x)) return { kind: "plane", reg: x };
  return { error: "That doesn't look like a train (12786), flight (6E 6254), PNR (10 digits) or plane (VT-IIK)." };
}

/** A Track link pasted in the box (a short share link, or the app's own address): its trip. */
export function readTrackLink(value: string) {
  const v = String(value || "").trim();
  if (!/^(https?:\/\/)?[^\s]*\/(t|f)\/[A-Za-z0-9]+-\d|[?&]m=(train|flight)&/.test(v)) return null;
  try {
    const u = new URL(/^https?:/.test(v) ? v : `https://${v}`);
    const short = readTripPath(u.pathname, todayIn(IST));
    if (short) return { ...short, ride: rideIn(u.hash) };
    const p = u.searchParams;
    const mode = p.get("m");
    if ((mode === "train" || mode === "flight") && p.get("no") && /^\d{4}-\d{2}-\d{2}$/.test(p.get("d") || "")) return { mode, no: p.get("no")!.toUpperCase(), date: p.get("d"), stop: p.get("s") || null, ride: p.get("f") };
  } catch {
    /* not a link */
  }
  return null;
}
