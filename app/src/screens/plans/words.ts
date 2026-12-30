import { BedDoubleIcon, BusIcon, CarIcon, FootprintsIcon, PlaneIcon, RouteIcon, ShipIcon, TrainFrontIcon, TrainFrontTunnelIcon, type LucideIcon } from "lucide-react";
import { clock, dtf, flightNo, IST } from "~/util.js";
import { isTrackable, journeyById } from "~/journeys.js";
import { withExpected } from "~/knock-on.js";
import { airportGeo } from "~/places.js";
import { endsOf, isStay, legFromTrip, legTitle, loadStationGeo, MODE_NAME, resolveLeg, stationGeo } from "~/plans.js";
import { deviceZone, offsetMin, zoneCity } from "~/zones.js";
import { shortName } from "@/lib/trip";

/** Each way of travelling, in one of Track's six colours. */
export const MODE: Record<string, { Icon: LucideIcon; ink: string; on: string }> = {
  train: { Icon: TrainFrontIcon, ink: "var(--band-5)", on: "text-black/80" },
  flight: { Icon: PlaneIcon, ink: "var(--band-2)", on: "text-black/80" },
  bus: { Icon: BusIcon, ink: "var(--band-4)", on: "text-black/80" },
  car: { Icon: CarIcon, ink: "var(--band-4)", on: "text-black/80" },
  metro: { Icon: TrainFrontTunnelIcon, ink: "var(--band-6)", on: "text-white" },
  ferry: { Icon: ShipIcon, ink: "var(--band-1)", on: "text-white" },
  walk: { Icon: FootprintsIcon, ink: "var(--band-3)", on: "text-black/80" },
  other: { Icon: RouteIcon, ink: "var(--muted-foreground)", on: "text-background" },
  stay: { Icon: BedDoubleIcon, ink: "var(--band-3)", on: "text-black/80" },
};
export const modeOf = (m: string) => MODE[m] || MODE.other;

export const NO_ROOM = "Couldn't save on this device. Storage may be full or blocked.";

/* ---- where places are ---- */
let airports: any = null;
/** Airports' places, needed before a journey is drawn. */
export const loadGeo = () => Promise.all([airportGeo(), loadStationGeo()]).then(([g]: any) => void (airports = g));
export function geo(code?: string | null, flight?: boolean) {
  const g = code ? (flight ? airports?.[code] : (stationGeo() as any)[code]) : null;
  return g ? { lat: g[0], lon: g[1] } : null;
}
export const legOf = (j: any) => (legFromTrip as any)(j, geo);
/** A journey's legs with their trips' latest times. */
export const resolved = (plan: any): any[] => plan.legs.map((l: any) => withExpected((resolveLeg as any)(l, journeyById, geo)));

/* ---- words ---- */
export const dayShort = (iso: string | number, tz = IST) => dtf("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: tz }).format(new Date(iso));
export const dayKey = (iso: string | number, tz = IST) => dtf("en-CA", { timeZone: tz }).format(new Date(iso));
export const dayTo = (a: string | number, atz: string, b: string | number, btz: string) => Math.round((Date.parse(dayKey(b, btz)) - Date.parse(dayKey(a, atz))) / 86400000);
export const placeName = (x: any): string => shortName(x?.name) || x?.code || "";
export const ends = (a: any, b: any) => [placeName(a), placeName(b)].filter(Boolean).join(" to ");
export const wayOf = (legs: any[]) => {
  const way: any = endsOf(legs);
  return !way ? "No legs yet" : legs.every(isStay) ? placeName(way.from) : ends(way.from, way.to);
};
/** A time inside a sentence: "1:00 AM" never splits over two lines. */
export const timeIn = (iso?: string | null, tz?: string | null) => (iso ? clock(iso, tz || IST).replace(" ", "\u00a0") : "");
export const zoneWord = (tz: string) => (tz === "Asia/Kolkata" || tz === "Asia/Calcutta" ? "India" : (zoneCity as any)(tz));
// Phones name India's zone either way (Kolkata or the older Calcutta)
export const sameZone = (a: string, b: string) => a === b || zoneWord(a) === zoneWord(b);
export const foreign = (tz: string) => !sameZone(tz, deviceZone());

/** ["Check-in Sat 26 Dec, 2:00 PM", "Check-out Mon 28 Dec"]: a time only where one was given. */
export function stayTimes(l: any): string[] {
  const tz = l.tz || IST;
  const at = (iso: string, dayOnly: boolean) => `${dayShort(iso, tz)}${dayOnly ? "" : `, ${timeIn(iso, tz)}`}`;
  return [l.dep ? `Check-in ${at(l.dep, l.depDay)}` : null, l.arr ? `Check-out ${at(l.arr, l.arrDay)}` : null].filter(Boolean) as string[];
}
export const nights = (l: any) => (l.dep && l.arr ? dayTo(l.dep, l.tz || IST, l.arr, l.tz || IST) : 0);
export const spanOf = (start: number | null, end: number | null, legs: any[]) => {
  const tz = legs[0]?.tz || IST;
  return start ? dayShort(start, tz) + (end && dayKey(end, tz) !== dayKey(start, tz) ? ` to ${dayShort(end, legs[legs.length - 1]?.arrTz || tz)}` : "") : null;
};
/** What a leg says on the map. */
export function pill(l: any) {
  const t = l.dep ? `\u00a0· ${timeIn(l.dep, l.tz)}` : "";
  if (isStay(l)) return legTitle(l);
  return l.mode === "train" || l.mode === "flight" ? `${l.mode === "flight" ? flightNo(l.no) || "Flight" : l.no || "Train"}${t}` : `${l.line || (MODE_NAME as any)[l.mode]}${t}`;
}
export const mapsTo = (leg: { from?: any; to: any; mode?: string }) => {
  const q = (p: any) => (Number.isFinite(p.lat) ? `${p.lat},${p.lon}` : encodeURIComponent(p.name));
  const how = leg.mode === "walk" ? "walking" : leg.mode === "car" ? "driving" : "transit";
  // (no "from": directions start where you are)
  return `https://www.google.com/maps/dir/?api=1${leg.from ? `&origin=${q(leg.from)}` : ""}&destination=${q(leg.to)}${leg.mode ? `&travelmode=${how}` : ""}`;
};
export const tripAction = (j: any) => (isTrackable(j) ? "Live status" : "Trip details");

/** A day and a clock time in a zone, as a moment. The offset is found at that moment, twice over, so a time near a clock change lands right. */
export function isoIn(d: string, t: string, zone: string) {
  if (!d || !t) return null;
  const wall = Date.parse(`${d}T${t}:00Z`);
  let at = wall - offsetMin(new Date(wall).toISOString(), zone) * 60000;
  at = wall - offsetMin(new Date(at).toISOString(), zone) * 60000;
  return new Date(at).toISOString();
}

/** A typed place: a station or airport code or name this phone can place, else just its name. */
export async function placeFromText(text: string): Promise<{ place: any; note: string } | null> {
  const name = String(text || "").replace(/\s+/g, " ").trim().slice(0, 80);
  if (!name) return null;
  try {
    const [{ resolveStation, loadStations }, { resolveAirport, loadAirports }] = await Promise.all([import("~/stations.js"), import("~/airports.js")]);
    await Promise.all([loadStations().catch(() => null), loadAirports().catch(() => null), loadGeo()]);
    const ap: any = resolveAirport(name);
    if (ap && geo(ap.code, true)) return { place: { name, code: ap.code, ...geo(ap.code, true) }, note: `On the map: ${ap.name} airport (${ap.code})` };
    const st: any = resolveStation(name);
    if (st && geo(st.code)) return { place: { name, code: st.code, ...geo(st.code) }, note: `On the map: ${st.name} station (${st.code})` };
  } catch {
    /* named only */
  }
  return { place: { name }, note: "Not on the map: listed by name" };
}
