import * as React from "react";
import { CalendarIcon, CheckIcon, ClockIcon, GlobeIcon, InfoIcon, MapPinIcon, PlaneIcon, RouteIcon, TimerIcon, TrainFrontIcon, TrendingDownIcon, TrendingUpIcon, XIcon, type LucideIcon } from "lucide-react";
import { clock, dayLabel, median } from "~/util.js";
import { flightInsights, lateText, trainInsights } from "~/insights.js";
import { recentRuns } from "~/know.js";
import { cn } from "@/lib/utils";
import { Skeleton } from "@/components/ui/skeleton";
import { DelayBars, DelayLine } from "./delay-charts";
import { Panel } from "./bits";

const ICON: Record<string, LucideIcon> = { up: TrendingUpIcon, down: TrendingDownIcon, calendar: CalendarIcon, plane: PlaneIcon, jetNarrow: PlaneIcon, check: CheckIcon, close: XIcon, clock: ClockIcon, pin: MapPinIcon, route: RouteIcon, globe: GlobeIcon, timer: TimerIcon, trainFront: TrainFrontIcon };
const TINT: Record<string, string> = { good: "bg-success-soft text-success-foreground", late: "bg-warning-soft text-warning-foreground", bad: "bg-danger-soft text-danger-foreground" };

/** What the numbers say: one line that answers, a chart, a few findings, and what it rests on. */
export function Insight({ kicker, title, sub, points = [], basis, children }: { kicker: string; title: string; sub?: string | null; points?: any[]; basis?: string; children?: React.ReactNode }) {
  return (
    <Panel role="region" aria-label={kicker}>
      <div>
        <p className="text-[0.8125rem] font-semibold text-muted-foreground">{kicker}</p>
        <h3 className="text-lg leading-snug font-bold tracking-tight">{title}</h3>
        {sub ? <p className="text-sm text-muted-foreground">{sub}</p> : null}
      </div>
      {children}
      {points.length ? <Points list={points} /> : null}
      {basis ? <p className="text-xs text-muted-foreground">{basis}. Worked out on this phone from published times.</p> : null}
    </Panel>
  );
}
export const Points = ({ list }: { list: any[] }) => (
  <ul className="flex flex-col gap-2.5">
    {list.map((p) => {
      const I = ICON[p.icon] || InfoIcon;
      return (
        <li key={p.text} className="flex items-start gap-3 text-[0.9375rem]">
          <span className={cn("mt-px grid size-6 shrink-0 place-items-center rounded-full bg-secondary", TINT[p.tone])}><I className="size-3.5" /></span>
          <span className="min-w-0">{p.text}</span>
        </li>
      );
    })}
  </ul>
);

/** How today's run is going: its delay along the route so far. */
export function RunInsight({ stops, stop, live }: { stops: any[]; stop: string; live: any }) {
  const r: any = trainInsights(stops, stop, live);
  if (!r) return null;
  const title = ({ growing: "Falling further behind", shrinking: "Catching up" } as any)[r.trend] || "Holding steady";
  return (
    <Insight kicker="How today's run is going" title={title} points={r.points} basis={r.basis}>
      <DelayLine points={r.series} label={`Delay at each station so far. ${title}.`} />
    </Insight>
  );
}

const day = (iso: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", ...o }).format(new Date(`${iso}T12:00:00Z`));

/** The last runs of this train, at your station. */
export function RecentRuns({ no, date, stop, name }: { no: string; date: string; stop: string; name: string }) {
  const [got, set] = React.useState<any>(undefined);
  React.useEffect(() => {
    let on = true;
    set(undefined);
    recentRuns({ no, date, stopCode: stop, stopName: name }).then((x: any) => on && set(x), () => on && set(null));
    return () => void (on = false);
  }, [no, date, stop, name]);
  if (got === null) return null;
  if (!got)
    return (
      <Panel aria-busy="true">
        <p className="shimmer text-[0.8125rem] font-semibold text-muted-foreground">Reading the last few runs</p>
        <Skeleton className="h-6 w-3/5" />
        <Skeleton className="h-28 w-full rounded-xl" />
      </Panel>
    );
  const { rows, own } = got;
  const usual = median(rows.map((x: any) => x.delay));
  const at = name.replace(/\s*\(.*\)$/, "");
  const label = (d: string) => day(d, { weekday: "short", day: "numeric" });
  return (
    <Insight
      kicker="Recent runs"
      title={rows.length === 1 ? `Last run: ${lateText(usual)} at ${rows[0].where}` : rows.every((x: any) => x.mine !== false) ? `Usually ${lateText(usual)} at ${at}` : new Set(rows.map((x: any) => x.where)).size === 1 ? `Usually ${lateText(usual)} at ${rows[0].where}` : `Usually ${lateText(usual)} where last reported`}
      sub={
        own
          ? `${rows.length} runs Track has read on this phone since ${day(rows[0].date, { day: "numeric", month: "short" })}`
          : rows.every((x: any) => x.mine)
            ? rows.length === 1 ? "Read from the live source" : `The last ${rows.length} runs, read from the live source`
            : "Where a day's run didn't report your station, its last reported stop is used"
      }
    >
      <DelayBars rows={rows.slice(-7).map((x: any) => ({ label: label(x.date), value: x.delay, spoken: `${label(x.date)}: ${lateText(x.delay)} at ${x.where}` }))} usual={usual} label={`Recent runs at ${name}`} />
    </Insight>
  );
}

/** A flight's recent days, with the likely range today. */
export function FlightInsight({ f, depTz, arrTz }: { f: any; depTz: string; arrTz: string }) {
  const r: any = flightInsights(f);
  if (!r) return null;
  const rows = (f.history || []).filter((x: any) => x.cancelled || Number.isFinite(x.depDelay)).slice().reverse().map((x: any) => {
    const when = dayLabel(`${x.date}T12:00:00Z`, depTz);
    return { label: when.split(",")[0], value: x.cancelled ? null : x.depDelay, cancelled: x.cancelled, spoken: x.cancelled ? `${when}: cancelled` : [`${when}: left ${lateText(x.depDelay)}`, x.out?.actual ? `left ${clock(x.out.actual, depTz)}` : null, x.in?.actual ? `in ${clock(x.in.actual, arrTz)}` : null].filter(Boolean).join(" · ") };
  });
  return (
    <Insight kicker={`The last ${r.days} days`} title={r.forecast} sub={r.headline} points={r.points} basis={r.basis}>
      <DelayBars rows={rows} usual={r.typical} label={`Departure delay over the last ${r.days} days. ${r.forecast}`} />
    </Insight>
  );
}
