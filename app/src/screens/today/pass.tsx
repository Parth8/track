import * as React from "react";
import { ArrowRightIcon, InfoIcon, PlaneIcon, TrainFrontIcon } from "lucide-react";
import { clock, dayShift, IST } from "~/util.js";
import { arrivalWeather } from "~/know.js";
import { boardDay, bookingChip, departsFrom, isFlight, isLiveNow, isTrackable, tripStage } from "~/journeys.js";
import { Badge } from "@/components/ui/badge";
import { Face, Time } from "@/components/app/bits";
import { Way } from "@/components/app/bands";
import { AirlineLogo } from "@/components/app/marks";
import { Sky } from "@/components/app/sky";
import { weatherLook } from "@/components/app/weather";
import { dayText, endOfTrip, flightNoOf, recentChanges, shortName, stageText, untilText, useEnds, useTripLive } from "@/lib/trip";
import { useNow } from "@/lib/store";
import { cn } from "@/lib/utils";

/** Everything a pass says, from the saved trip and what live data adds within a day of it. */
export function usePass(j: any, front: boolean) {
  const now = useNow(30000);
  const st = useTripLive(j);
  const ends = useEnds(j);
  const fl = isFlight(j);
  const to = endOfTrip(j);
  const [air, setAir] = React.useState<{ temp: number; code: number; dark: boolean } | null>(null);
  const at = ends?.to;
  React.useEffect(() => {
    let on = true;
    if (at) arrivalWeather(at[1], at[0], new Date().toISOString()).then((w: any) => on && setAir(w)).catch(() => {});
    return () => void (on = false);
  }, [at?.[0], at?.[1]]);

  const depAt = st?.dep || j.dep;
  const arrAt = (fl || to.code === j.to.code ? st?.arr || j.arr : st?.arr) || null;
  const min = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 60000);
  const mins = st?.dep && st?.arr ? min(st.dep, st.arr) : (j.schedMin ?? (Number.isFinite(Date.parse(j.arr)) ? min(j.dep, j.arr) : null));
  // The real or expected time as soon as it's a minute off the plan, with the plan beside it
  const end = (code: string, name: string, plan: string | null, real: string | null, soft: boolean, tz?: string | null) => {
    const moved = !!(real && plan && Math.abs(Date.parse(real) - Date.parse(plan)) >= 60000);
    const iso = moved ? real : plan;
    return { code, name: shortName(name), iso, tz: tz || IST, soft: moved && soft, plan: moved ? clock(plan!, tz || IST) : null, shift: iso ? Math.max(0, dayShift(iso, boardDay(j), tz || IST)) : 0 };
  };
  const landed = st?.stage === "Landed";
  const from = departsFrom(j);
  const fields = (
    fl
      ? landed
        ? [["Flight", flightNoOf(j.no)], ["Seat", j.seat], ["Belt", st.belt || "Later"], ["Terminal", st.arrTerminal]]
        : [["Flight", flightNoOf(j.no)], ["Seat", j.seat], ["Gate", st?.gate || from.gate], ["Terminal", st?.terminal || from.terminal]]
      : [["Coach", j.coach], ["Seat", j.seat], ["Class", j.cls], ["Platform", st?.platform || j.booking?.platform || j.platform]]
  ).filter(([, v]) => v) as [string, string][];
  const stage = tripStage(j, now);
  const big = st?.stage || stageText(j, now) || untilText(depAt, now);
  const bk = bookingChip(j.booking);
  const booking = bk && bk.cls !== "ok" ? bk.text : null;
  const seat = fl ? (j.seat ? `Seat ${j.seat}` : null) : [j.cls, j.coach && j.seat ? `${j.coach} ${j.seat}` : j.coach, booking].filter(Boolean).join(" · ");
  const grid = fields.length > 1;
  const label = fl ? (grid ? j.name : `${flightNoOf(j.no)} ${j.name || ""}`.trim()) || flightNoOf(j.no) : `${j.no} ${j.name || ""}`.trim();
  const left = stage === "ahead" && !st?.stage;
  const over = ["Landed", "Arrived"].includes(big);
  const span = arrAt ? Date.parse(arrAt) - Date.parse(depAt) : 0;
  return {
    j, fl, now, big, air, over,
    whose: `${j.for ? `${j.for}'s` : front && stage === "ahead" ? "Your next" : "Your"} ${fl ? "flight" : "train"}`,
    when: dayText(j.dep, j.depTz),
    live: isLiveNow(j, now),
    ends: [end(j.from.code, j.from.name, j.dep, st?.dep, !!st?.depSoft, j.depTz), end(to.code, to.name, fl || to.code === j.to.code ? j.arr : null, st?.arr, !!st?.arrSoft, j.arrTz)],
    length: mins && mins > 0 ? `${Math.floor(mins / 60)}h ${String(mins % 60).padStart(2, "0")}m` : null,
    done: over ? 1 : left || !span ? 0 : Math.min(0.97, Math.max(0, (now - Date.parse(depAt)) / span)),
    fields: grid ? fields : [],
    name: [label, grid ? booking : seat].filter(Boolean).join(" · "),
    chip: st?.chip && st.chip.text !== big ? st.chip : null, // said once is enough
    changes: recentChanges(j, now),
    place: at, to: shortName(to.name),
  };
}
export type Pass = ReturnType<typeof usePass>;

/** The upper half: the sky over where you're going, right now, and how long until you go. */
export function PassTop({ p, still, hero, className }: { p: Pass; still?: boolean; /** Grows into its live page */ hero?: boolean; className?: string }) {
  const { j, fl, ends: [a, b], air } = p;
  const look = air ? weatherLook(air.code, !air.dark) : null;
  return (
    <Sky data-morph={hero ? `${j.no}|${j.startDate}` : undefined} at={p.now} lat={p.place?.[1]} lon={p.place?.[0]} still={still} className={cn("notch-b flex h-full flex-col gap-5 rounded-b-none p-5 pb-6 shadow-none", className)}>
      <span className="flex items-center gap-3">
        {fl ? <AirlineLogo no={j.no} day={j.startDate} /> : <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-train text-white"><TrainFrontIcon className="size-5" /></span>}
        <span className="min-w-0 flex-1 leading-tight">
          <b className="block truncate font-semibold">{p.whose}</b>
          <span className="block truncate text-[0.8125rem] opacity-75">{p.when}</span>
        </span>
        <Face name={j.for || null} className="size-9 ring-2 ring-white/60" />
      </span>
      <span className="tn block text-[min(12.5vw,3.5rem)] leading-none font-bold tracking-tighter">{p.big}</span>
      <span className="grid grid-cols-[auto_1fr_auto] items-start gap-x-3">
        <End e={a} />
        <span className="flex flex-col items-center gap-1 pt-0.5">
          <Way done={p.done} className="w-full flex-none">{fl ? <PlaneIcon className="size-4 rotate-45 fill-current" /> : <TrainFrontIcon className="size-4" />}</Way>
          {p.length ? <small className="tn text-xs font-semibold opacity-75">{p.length}</small> : null}
        </span>
        <End e={b} right />
      </span>
      {look && air ? <span className="flex items-center gap-1.5 text-[0.8125rem] font-medium"><look.Icon className="size-4" />{p.to} now: {air.temp}°C, {look.label}</span> : null}
    </Sky>
  );
}

const End = ({ e, right }: { e: Pass["ends"][number]; right?: boolean }) => (
  <span className={cn("block max-w-[7.5rem] leading-tight", right && "text-right")}>
    <b className="block text-[min(1.875rem,8.4vw)] leading-tight font-bold tracking-tight">{e.code}</b>
    <span className="block truncate text-[0.8125rem] opacity-75">{e.name}</span>
    {e.iso ? <Time iso={e.iso} tz={e.tz} shift={e.shift} approx={e.soft} className="mt-1 block text-[min(1.125rem,5vw)] font-semibold whitespace-nowrap" /> : null}
    {e.plan ? <s aria-label={`planned ${e.plan}`} className="tn block text-xs font-medium opacity-70">{e.plan}</s> : null}
  </span>
);

/** The stub: what you look for at the station or the gate, and what just changed. */
export function PassStub({ p, className }: { p: Pass; className?: string }) {
  return (
    <span data-stub className={cn("notch-t flex h-full flex-col gap-4 rounded-b-3xl bg-card p-5 pt-5 text-card-foreground", className)}>
      <i aria-hidden className="absolute inset-x-6 top-0 border-t-2 border-dashed border-border" />
      {p.fields.length ? (
        <span className={cn("grid gap-3", p.fields.length === 4 ? "grid-cols-[1.3fr_1fr_1fr_1fr]" : p.fields.length === 3 ? "grid-cols-3" : "grid-cols-2")}>
          {p.fields.map(([k, v]) => (
            <span key={k} className="min-w-0 leading-tight">
              <small className="block text-xs font-medium text-muted-foreground">{k}</small>
              <b key={v} className="tn mt-0.5 block truncate text-lg font-bold tracking-tight animate-in fade-in slide-in-from-bottom-1">{v}</b>
            </span>
          ))}
        </span>
      ) : null}
      {p.changes.map((c) => (
        <span key={c.key} className="tn flex items-start gap-2 rounded-xl bg-warning-soft px-3 py-2 text-[0.8125rem] font-semibold text-warning-foreground"><InfoIcon className="mt-px size-4 shrink-0" />{c.text}</span>
      ))}
      <span className="mt-auto flex items-center gap-3">
        <span className="min-w-0 flex-1 truncate text-sm text-muted-foreground">{p.name}</span>
        {p.chip ? <Badge variant={p.chip.cls}>{p.chip.text}</Badge> : null}
        <span className="flex shrink-0 items-center gap-1 text-sm font-semibold text-link">{isTrackable(p.j) ? "Live status" : "Trip details"}<ArrowRightIcon className="size-4" /></span>
      </span>
    </span>
  );
}
