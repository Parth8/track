import * as React from "react";
import { BookmarkCheckIcon, BookmarkIcon, ChevronRightIcon, ClockIcon, MapPinIcon } from "lucide-react";
import { api, ApiError } from "~/api.js";
import { journeysForRun } from "~/journeys.js";
import { CLASS_NAMES, nightsLater, premiumOf, runsText, seatHint, seatShort, trackable, trainRange, weekday } from "~/route-search.js";
import { stationName } from "~/stations.js";
import { addDays, ago, clock, dayLabel, duration, hm, longDate } from "~/util.js";
import { Button } from "@/components/ui/button";
import { Item, ItemActions, ItemContent, ItemDescription, ItemTitle } from "@/components/ui/item";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { type Chip, Out, Time } from "@/components/app/bits";
import { Pills, Segments } from "@/components/app/segments";
import { linkTo, navigate, today } from "@/lib/router";
import { openAdd, openDetail } from "@/lib/sheets";
import { cn } from "@/lib/utils";
import { Leg } from "./leg";
import type { Asked } from "./results";

const IRCTC = "https://www.irctc.co.in/nget/train-search";
const day = (d: string) => dayLabel(`${d}T12:00:00+05:30`);

export function TrainCard({ t, q, next, fastest, open, onSeats, off, onOff }: { t: any; q: Asked; next: boolean; fastest: boolean; open: string | null; onSeats: (cls: string | null) => void; off: boolean; onOff: () => void }) {
  const nights = nightsLater(t.dep, t.arr);
  const left = q.date === today() && Date.parse(t.dep) < Date.now();
  const live = trackable(t.startDate);
  const past = !live && t.startDate < today();
  const from = stationName(t.from.code, t.from.name);
  const to = stationName(t.to.code, t.to.name);
  const about = [premiumOf(t.name), t.special ? "Special" : null, runsText(t.runDays), t.onTimeRating != null ? `Punctuality ${t.onTimeRating}/10 on RailYatri` : null].filter(Boolean);
  // A train using a station near the one asked for says so, with how far it is
  const away = (end: any, asked: string) => (end.nearKm ? `, ${end.nearKm} km from ${stationName(asked)}` : `, not ${stationName(asked)}`);
  const near = [t.from.code !== q.from ? `Leaves from ${from}${away(t.from, q.from)}` : null, t.to.code !== q.to ? `Ends at ${to}${away(t.to, q.to)}` : null].filter(Boolean);
  const chips: (Chip | null)[] = [next ? { cls: "accent", text: "Next to leave" } : null, fastest ? { cls: "info", text: "Fastest" } : null];
  const later = live ? null : past ? "Too long ago to track live" : `Live from ${day(t.startDate)}`;
  const label = `${t.number} ${t.name}. ${near.map((n) => `${n}. `).join("")}Leaves ${from} at ${clock(t.dep)}, reaches ${to} at ${clock(t.arr)}${nights === 1 ? " the next day" : nights ? ` ${nights} days later` : ""}. ${duration(t.durationMin * 60000)}. ${chips.filter(Boolean).map((c) => `${c!.text}. `).join("")}${live ? (left ? "On its way. Track live." : "Track live.") : `${later}.`}`;
  const saved: any = journeysForRun(t.number, t.startDate).find((j: any) => j.from.code === t.from.code && j.to.code === t.to.code);
  const seatsOk = !past && !left && q.date >= today() && t.classes?.length > 0;
  return (
    <Leg label={label} chips={chips} faded={past} link={live ? linkTo({ m: "train", no: t.number, d: t.startDate, s: t.to.code }, { state: { from: "results" } }) : null} min={t.durationMin}
      dep={<Time iso={t.dep} />} arr={<Time iso={t.arr} shift={nights} />}
      from={<span className={cn(t.from.code !== q.from && "font-semibold text-warning-foreground")}>{t.from.code}</span>} to={<span className={cn(t.to.code !== q.to && "font-semibold text-warning-foreground")}>{t.to.code}</span>}>
      <div aria-hidden={live}>
        <p className="leading-snug font-semibold"><span className="tn mr-1.5 text-train-foreground">{t.number}</span>{t.name}</p>
        {about.length ? <p className="text-sm text-muted-foreground">{about.join(" · ")}</p> : null}
        {near.map((n) => <p key={n} className="mt-1 flex items-start gap-1.5 text-sm font-medium text-warning-foreground"><MapPinIcon className="mt-0.5 size-4 shrink-0" />{n}</p>)}
      </div>
      {seatsOk ? off ? (
        <p className="relative flex flex-wrap items-baseline gap-x-3 text-sm text-muted-foreground"><span><span className="sr-only">Classes: </span>{t.classes.join(" · ")}</span><Out href={IRCTC}>Seats on IRCTC</Out></p>
      ) : (
        <div className="relative flex flex-col gap-3">
          <Pills label={`Seats on ${t.number}, by class`} value={open || ""} onChange={(v) => onSeats(v || null)} options={t.classes.map((c: string) => ({ value: c, label: <span className="relative" title={CLASS_NAMES[c as keyof typeof CLASS_NAMES]}>{c}<span className="sr-only">, {CLASS_NAMES[c as keyof typeof CLASS_NAMES]}</span></span> }))} />
          {open ? <Seats key={open} t={t} date={q.date} cls={open} onOff={onOff} /> : null}
        </div>
      ) : null}
      <div className="flex min-h-9 flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t pt-3 text-sm">
        {past ? <span /> : <Button variant={saved ? "secondary" : "ghost"} size="sm" className={cn("relative", !saved && "-ml-3")} aria-label={saved ? `${t.number} is in My trips. Open it` : `Save ${t.number} to My trips`} onClick={() => (saved ? openDetail(saved.id) : openAdd({ no: t.number, name: t.name, startDate: t.startDate, from: t.from, to: t.to, dep: t.dep, arr: t.arr, schedMin: t.durationMin, km: t.distanceKm ?? null, classes: t.classes || [] }))}>{saved ? <BookmarkCheckIcon /> : <BookmarkIcon />}{saved ? "Saved" : "Save"}</Button>}
        {live ? <span aria-hidden className="flex items-center gap-1.5 text-muted-foreground">{left ? <><i className="live-dot" />Left at <Time iso={t.dep} /></> : null}<ChevronRightIcon className="size-5" /></span> : <span className="flex items-center gap-1.5 text-muted-foreground"><ClockIcon className="size-4" />{later}</span>}
      </div>
    </Leg>
  );
}

const seatMemo = new Map<string, Promise<any>>();
const INK: Record<string, string> = { available: "text-success-foreground", rac: "text-warning-foreground", waitlist: "text-warning-foreground", regret: "text-danger-foreground" };

/** One class's seats, asked for only when you tap it. */
function Seats({ t, date, cls, onOff }: { t: any; date: string; cls: string; onOff: () => void }) {
  const [quota, setQuota] = React.useState<"GN" | "TQ">("GN");
  const [n, again] = React.useReducer((x: number) => x + 1, 0);
  const [got, set] = React.useState<{ data?: any; err?: any }>({});
  React.useEffect(() => {
    let on = true;
    set({});
    const key = [t.number, t.from.code, t.to.code, date, cls, quota].join("/");
    if (!seatMemo.has(key)) seatMemo.set(key, api("/api/seats", { no: t.number, from: t.from.code, to: t.to.code, date, cls, quota }, { timeout: 26000, retries: 1 }));
    seatMemo.get(key)!.then((data) => on && set({ data }), (err) => {
      seatMemo.delete(key);
      if (!on) return;
      if (err?.code === "seats_off") return onOff(); // closed to everyone: every card stops offering it
      set({ err: err instanceof ApiError ? err : new ApiError("network", "") });
    });
    return () => void (on = false);
  }, [quota, n]);
  const { data, err }: any = got;
  const final = ["class_not_found", "not_running", "tatkal_closed", "invalid_class"].includes(err?.code);
  const now = data && (data.days.find((d: any) => d.date === date) || data.days[0]);
  const rest = data ? data.days.filter((d: any) => d !== now).slice(0, 4) : [];
  return (
    <div aria-live="polite" className="flex flex-col gap-3 rounded-2xl bg-secondary/70 p-3">
      {/* Tatkal opens the day before a train leaves */}
      {date <= addDays(today(), 1) ? <Segments label="Quota" className="bg-card" value={quota} onChange={(v) => setQuota(v as "GN" | "TQ")} options={[{ value: "GN", label: "General" }, { value: "TQ", label: "Tatkal" }]} /> : null}
      {err ? (
        <div className="flex flex-wrap items-center justify-between gap-2 px-1"><p>{final ? err.message : err.code === "offline" ? "You're offline. Seats can't be checked right now." : "Couldn't check seats just now."}</p>{final ? null : <Button size="sm" variant="secondary" className="bg-card" onClick={again}>Try again</Button>}</div>
      ) : !data ? (
        <div role="status" aria-label={`Checking ${CLASS_NAMES[cls as keyof typeof CLASS_NAMES] || cls} seats`} className="flex flex-col gap-2 p-1"><Skeleton className="h-6 w-2/5" /><Skeleton className="h-4 w-3/4" /></div>
      ) : (
        <>
          <div className="flex items-start justify-between gap-3 px-1">
            <div className="min-w-0"><b className={cn("text-xl font-bold tracking-tight", INK[now.kind])}>{now.label}</b><p className="text-sm text-muted-foreground">{data.className} · {data.quotaName} · {day(now.date)}</p></div>
            {now.fare ? <p className="shrink-0 text-right"><b className="tn text-xl font-bold tracking-tight">₹{Number(now.fare).toLocaleString("en-IN")}</b><span className="block text-sm text-muted-foreground">{now.catering ? "per adult, with meals" : "per adult"}</span></p> : null}
          </div>
          {now.chance != null ? <div className="flex flex-col gap-1.5 px-1"><span className="text-sm font-medium">{now.chance}% chance to confirm</span><Progress value={now.chance} aria-hidden className={cn("h-2", now.chance >= 70 ? "[&>*]:bg-success" : now.chance >= 35 ? "[&>*]:bg-warning" : "[&>*]:bg-destructive")} /></div> : null}
          {seatHint(now) ? <p className="px-1 text-sm">{seatHint(now)}</p> : null}
          {rest.length ? <ol aria-label="Next runs" className="grid grid-cols-4 gap-1.5">{rest.map((d: any) => <li key={d.date} className="rounded-xl bg-card px-1 py-2 text-center text-xs leading-snug"><span className="block text-muted-foreground">{day(d.date)}</span><b className={cn("font-semibold", INK[d.kind])}>{seatShort(d)}</b></li>)}</ol> : null}
          <p className="px-1 text-[0.8125rem] text-muted-foreground">{data.source}, checked {ago(data.updatedAt)}. <Out href={IRCTC}>Book on IRCTC</Out></p>
        </>
      )}
    </div>
  );
}

export function OtherTrain({ o, q }: { o: any; q: Asked }) {
  const go = o.nextDate && o.nextDate <= trainRange()[1] && o.nextDate !== q.date;
  return (
    <Item className="flex-nowrap rounded-2xl bg-card p-3 pl-4">
      <ItemContent className="min-w-0 gap-0.5">
        <ItemTitle className="w-full"><span className="min-w-0 truncate"><span className="tn mr-1.5 text-train-foreground">{o.number}</span>{o.name}</span></ItemTitle>
        <ItemDescription className="tn">{o.depTime && o.arrTime ? `${hm(o.depTime)} → ${hm(o.arrTime)}${o.arrDay > 0 ? ` +${o.arrDay}` : ""} · ` : ""}{runsText(o.runDays)}</ItemDescription>
      </ItemContent>
      {go ? <ItemActions><Button size="sm" variant="secondary" aria-label={`Show trains on ${longDate(o.nextDate)}, when ${o.number} next runs`} onClick={() => navigate({ m: "train", from: q.from, to: q.to, d: o.nextDate, t: q.time || null }, { replace: true, instant: true })}>Next {weekday(o.nextDate)}<ChevronRightIcon /></Button></ItemActions> : null}
    </Item>
  );
}
