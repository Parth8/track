import * as React from "react";
import { ArmchairIcon, CalendarClockIcon, PlaneIcon, ClockCheckIcon, TicketCheckIcon, TrainFrontIcon } from "lucide-react";
import { Bar, BarChart, XAxis } from "recharts";
import { travelInsights } from "~/insights.js";
import { calledOff, pastStats } from "~/journeys.js";
import { inYear, LIFETIME, yearOf, yearsOf } from "~/places.js";
import { travelFacts } from "~/travel.js";
import { dtf, duration, fmtMin, LATE_FROM } from "~/util.js";
import { ChartContainer } from "@/components/ui/chart";
import { Film } from "@/components/app/film-card";
import { Panel } from "@/components/app/bits";
import { Insight } from "@/components/app/insight";
import { Page } from "@/components/app/screen";
import { Tiles } from "@/components/app/tiles";
import { Years } from "@/components/app/years";
import { useTrips } from "@/lib/store";
import { Globe } from "./globe";
import { Me, People } from "./people";
import { Passport } from "./passport";
import { Settings } from "./settings";
import { openFriendsYear } from "./open-year";

const n0 = (n: number) => new Intl.NumberFormat("en-US").format(n);

/** A distance, or just how many when no distance was ever recorded: never "0 km". */
const far = (km: number, n: number, how: string, one: string, known = n) => (km ? { value: `${n0(km)} km`, label: `${how}, ${known < n ? `${known} of ` : ""}${n} ${one}${n === 1 ? "" : "s"}` } : { value: n0(n), label: one === "trip" ? `trip${n === 1 ? "" : "s"} by train` : `flight${n === 1 ? "" : "s"}` });

/** You: who you are here, what your trips add up to, the people you follow, and your data. */
export function You() {
  // Your travel only: trips you follow for someone else don't count as yours
  const all = useTrips("all");
  const mine = React.useMemo(() => all.filter((j: any) => !j.for), [all]);
  const over = useTrips("past");
  const past = React.useMemo(() => over.filter((j: any) => !j.for && !calledOff(j)), [over]);
  // One choice of year for the totals, the film, the globe and the passport
  const years = yearsOf(past) as string[];
  const [picked, pick] = React.useState<string>(LIFETIME);
  const year = years.length < 2 ? years[0] || LIFETIME : years.includes(picked) ? picked : LIFETIME;
  const shown = React.useMemo(() => inYear(past, year), [past, year]);
  const soon = inYear(useTrips("upcoming").filter((j: any) => !j.for), years.length < 2 ? LIFETIME : year).length;
  // A friend's year, from their link
  React.useEffect(() => {
    const look = () => /^#y1\./.test(location.hash) && openFriendsYear();
    look();
    addEventListener("hashchange", look);
    return () => removeEventListener("hashchange", look);
  }, []);
  return (
    <Page scene="peaks" className="lg:max-w-5xl" title="You" lead="Everywhere you've been">
      {/* Your travel on the left and what's behind it on the right, where there's room for two */}
      <div className="flex flex-col gap-4 lg:grid lg:grid-cols-2 lg:items-start lg:gap-6">
      <div className="flex min-w-0 flex-col gap-4">
      <Me all={all} />
      <Years past={past} year={year} onChange={pick} />
      <Totals soon={soon} keep={(j) => year === LIFETIME || yearOf(j) === year} />
      <Film past={past} year={year} />
      <Globe past={past} year={year} pick={pick} />
      <Passport past={shown} />
      </div>
      <div className="flex min-w-0 flex-col gap-4">
      <Year trips={mine} />
      <Facts past={shown} />
      <People />
      <Settings />
      </div>
      </div>
    </Page>
  );
}

function Totals({ soon, keep }: { soon: number; keep: (j: any) => boolean }) {
  const st: any = (pastStats as any)((j: any) => !j.for && keep(j));
  const trains = st.count - st.flights;
  if (!st.count && !soon) return <Panel><h2 className="text-lg font-bold tracking-tight">Your travel, added up</h2><p className="text-muted-foreground">Save trips in Trips and they'll count here: kilometres, flights, and how often you arrived within 15 minutes.</p></Panel>;
  // The middle arrival, from 3 or more followed trips: said as what it is, the typical arrival
  const usual = st.medianDelay != null && st.recorded >= 3 ? `Typical arrival: ${Math.abs(st.medianDelay) < LATE_FROM ? "on time" : `${fmtMin(Math.abs(st.medianDelay))} ${st.medianDelay > 0 ? "late" : "early"}`}, from ${st.recorded} trips Track followed.` : null;
  return (
    <section aria-label="Your travel, added up" className="flex flex-col gap-4">
      <Tiles list={[
        { Icon: TicketCheckIcon, value: n0(st.count), label: st.count === 1 ? "trip taken" : "trips taken", tone: "track", big: true },
        soon || !st.count ? { Icon: CalendarClockIcon, value: n0(soon), label: "coming up", tone: "journey" } : null,
        trains ? { Icon: TrainFrontIcon, tone: "train", ...far(st.km, trains, "by train", "trip", st.kmTrips) } : null,
        st.flights ? { Icon: PlaneIcon, tone: "flight", ...far(st.kmAir, st.flights, "flown", "flight", st.kmAirTrips) } : null,
        st.minutes > 0 ? { Icon: ArmchairIcon, value: duration(st.minutes * 60000), label: "on board", tone: "you" } : null,
        st.recorded ? { Icon: ClockCheckIcon, value: `${st.onTime} of ${st.recorded}`, label: "arrived no more than 15 min late", tone: "good" } : null,
      ]} />
      {usual ? <p className="px-1 text-sm font-medium text-foreground/75">{usual}</p> : null}
    </section>
  );
}

const config = { train: { label: "Trains", color: "var(--chart-1)" }, flight: { label: "Flights", color: "var(--chart-2)" } };
function Year({ trips }: { trips: any[] }) {
  const t: any = travelInsights(trips);
  const n = t.months.reduce((a: number, m: any) => a + m.train + m.flight, 0);
  if (!n) return null;
  const km = t.kmTrain + t.kmAir;
  const parts = [["by train", t.kmTrain, "bg-chart-1"], ["flown", t.kmAir, "bg-chart-2"]].filter(([, v]) => (v as number) > 0) as [string, number, string][];
  const both = t.months.some((m: any) => m.train) && t.months.some((m: any) => m.flight);
  return (
    <Insight kicker="Your last 12 months" title={`${n} trip${n === 1 ? "" : "s"}`} sub={t.recorded ? `${t.onTime} of ${t.recorded} arrived no more than 15 min late` : null} points={t.points} basis="From the trips saved on this phone">
      <ChartContainer config={config} className="aspect-auto h-36 w-full" role="img" aria-label={`Trips by month: ${t.months.map((m: any) => `${m.label} ${m.train + m.flight}`).join(", ")}`}>
        <BarChart data={t.months} margin={{ top: 4, left: 0, right: 0, bottom: 0 }}>
          <XAxis dataKey="key" tickFormatter={(k: string) => dtf("en-GB", { month: "narrow", timeZone: "UTC" }).format(new Date(`${k}-15T00:00:00Z`))} tickLine={false} axisLine={false} interval={0} />
          <Bar dataKey="train" stackId="a" fill="var(--color-train)" radius={6} maxBarSize={22} />
          <Bar dataKey="flight" stackId="a" fill="var(--color-flight)" radius={6} maxBarSize={22} />
        </BarChart>
      </ChartContainer>
      {km ? (
        <div>
          <div aria-hidden className="flex h-3 gap-1">{parts.map(([k, v, c]) => <i key={k} className={`rounded-full ${c}`} style={{ flexGrow: v, minWidth: 12 }} />)}</div>
          <p className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm">{parts.map(([k, v, c]) => <span key={k} className="flex items-center gap-2"><i aria-hidden className={`size-2.5 rounded-full ${c}`} /><b className="tn font-semibold">{n0(v)} km</b><span className="text-muted-foreground">{k}</span></span>)}</p>
        </div>
      ) : both ? <p className="flex gap-x-5 text-sm">{[["Trains", "bg-chart-1"], ["Flights", "bg-chart-2"]].map(([k, c]) => <span key={k} className="flex items-center gap-2 text-muted-foreground"><i aria-hidden className={`size-2.5 rounded-full ${c}`} />{k}</span>)}</p> : null}
    </Insight>
  );
}

function Facts({ past }: { past: any[] }) {
  const list: any[] = travelFacts(past);
  return list.length ? <Insight kicker="Your travel" title="Planes, trains and records" points={list} basis="From your past trips, as Track recorded them" /> : null;
}
