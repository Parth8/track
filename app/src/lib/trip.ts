import { useEffect, useMemo, useState } from "react";
import { describeChange, heldStatus, liveStatus } from "~/know.js";
import { isFlight, isTrackable, samePlane, stopOf, tripStage } from "~/journeys.js";
import { tripEnds } from "~/places.js";
import { ago, dtf, IST } from "~/util.js";
import { linkTo, navigate, type Params } from "./router";
import { lives, trips } from "./store";
import { openDetail } from "./sheets";

/** "Yesvantpur Jn (Bengaluru)" fits as "Yesvantpur Jn". */
export const shortName = (name?: string | null) => String(name || "").replace(/\s*\([^)]*\)\s*$/, "");
export const endOfTrip = (j: any) => (isFlight(j) ? j.to : stopOf(j));
export const flightNoOf = (no: string) => String(no || "").replace(/^([A-Z0-9]{2})(\d)/, "$1 $2");
export const kindOf = (j: any): "flight" | "train" => (isFlight(j) ? "flight" : "train");

/** Where a trip opens: its live page, or its details when there's nothing live to show. */
export const tripParams = (j: any): Params => (isFlight(j) ? { m: "flight", no: j.no, d: j.startDate } : { m: "train", no: j.no, d: j.startDate, s: stopOf(j).code });
export const openTrip = (j: any) => (isTrackable(j) ? navigate(tripParams(j)) : openDetail(j.id));
export const linkToTrip = (j: any) => {
  const l = linkTo(isTrackable(j) ? tripParams(j) : { m: kindOf(j), v: "journeys" });
  if (isTrackable(j)) return l;
  return { ...l, onClick: (e: React.MouseEvent) => (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button ? undefined : (e.preventDefault(), openDetail(j.id))) };
};

/** "in 10h 38m", "in 3 days", "Due to leave": whether it has left is for live data to say. */
export function untilText(iso: string, now = Date.now(), tz: string = IST) {
  const m = Math.round((Date.parse(iso) - now) / 60000);
  if (m <= 0) return "Due to leave";
  if (m < 60) return `In ${m}m`;
  if (m < 48 * 60) return `In ${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ""}`;
  // Days on the calendar where it leaves, as Trips counts them
  const day = (t: number) => Date.parse(dtf("en-CA", { timeZone: tz }).format(new Date(t)));
  return `In ${Math.max(2, Math.round((day(Date.parse(iso)) - day(now)) / 86400000))} days`;
}
export const stageText = (j: any, now: number) => ({ onway: "On its way", arrived: isFlight(j) ? "Landed" : "Arrived", unreported: "Not reported" } as Record<string, string>)[tripStage(j, now)];
export const dayText = (iso: string, tz?: string | null, o: Intl.DateTimeFormatOptions = { weekday: "short", day: "numeric", month: "short" }) => dtf("en-GB", { ...o, timeZone: tz || IST }).format(new Date(iso));

/** What live data says about a trip within a day of leaving: the copy this phone holds at once, then a fresh one. */
export function useTripLive(j: any): any {
  const n = lives.use() + trips.use();
  const held = useMemo(() => heldStatus(j), [j, n]);
  const [st, set] = useState<any>(null);
  const soon = Date.parse(j.dep) - Date.now() < 24 * 3600000;
  useEffect(() => {
    if (!soon) return;
    let on = true;
    liveStatus(j).then((s: any) => on && s && set(s)).catch(() => {});
    return () => void (on = false);
  }, [j.id, j.startDate, soon]);
  return held || st;
}

/** What changed in the last 6 hours: the latest of each kind, departure first, two at most; none once it's over. */
export function recentChanges(j: any, now = Date.now()): { key: string; text: string }[] {
  if (["arrived", "past", "unreported"].includes(tripStage(j, now))) return [];
  const order = ["dep", "gate", "platform", "terminal", "arr", "plane"];
  const latest = new Map<string, any>();
  // A "plane change" that's one type spelt two ways, saved before that was caught, isn't one
  for (const c of j.changes || []) if (now - Date.parse(c.at) < 6 * 3600000 && !(c.key === "plane" && samePlane(c.from, c.to))) latest.set(c.key, c);
  return [...latest.values()].sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key)).slice(0, 2).map((c) => ({ key: c.key, text: `${describeChange(c, j)} · ${ago(c.at)}` }));
}

/** Where a trip starts and ends on the map: { from: [lon, lat] | null, to } */
export function useEnds(j: any) {
  const [ends, set] = useState<{ from: number[] | null; to: number[] | null } | null>(null);
  const to = endOfTrip(j).code;
  useEffect(() => {
    let on = true;
    tripEnds(j).then((e: any) => on && set(e)).catch(() => {});
    return () => void (on = false);
  }, [j.id, to]);
  return ends;
}
