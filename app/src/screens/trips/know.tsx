import * as React from "react";
import { ClockIcon, CloudIcon, GlobeIcon, MoonIcon, PlaneIcon, RouteIcon, RulerIcon, StarIcon, SunIcon, SunriseIcon, SunsetIcon, TimerIcon, TrainFrontIcon, type LucideIcon } from "lucide-react";
import { addDays, dtf, greatCircle, hm, IST, median, todayIn } from "~/util.js";
import { flightInsights, lateText } from "~/insights.js";
import { arrivalWeather, delayOnRun, haltPath, routeFacts, sharedRun, sunWords, tripNuggets } from "~/know.js";
import { airportGeo } from "~/places.js";
import { isFlight, stopOf } from "~/journeys.js";
import { shortPlace } from "~/trips.js";
import { Item, ItemContent, ItemDescription, ItemMedia, ItemTitle } from "@/components/ui/item";
import { DelayBars } from "@/components/app/delay-charts";
import { Panel, SectionTitle } from "@/components/app/bits";
import { Points } from "@/components/app/insight";
import { Tiles } from "@/components/app/tiles";
import { weatherLook } from "@/components/app/weather";
import { cn } from "@/lib/utils";

const ICONS: Record<string, LucideIcon> = { distance: RulerIcon, timer: TimerIcon, sun: SunIcon, trainFront: TrainFrontIcon, globe: GlobeIcon, moon: MoonIcon };
const pause = () => new Promise((r) => setTimeout(r, 700)); // between requests to one service

type Fact = { Icon: LucideIcon; tint?: string; title: React.ReactNode; sub?: React.ReactNode };
type Found = { route?: any; sun?: any; runs?: { title: string; sub: string; rows: any[]; usual: number; label: string }; points?: any[]; line?: Fact; weather?: Fact };

/** What Track can tell you about a trip before you go: saved facts at once, then free live sources, one at a time. */
export function Know({ j }: { j: any }) {
  const fl = isFlight(j);
  const [x, set] = React.useState<Found>({});
  const [doing, say] = React.useState<string | null>(fl ? "Reading this flight's last two weeks" : "Reading this train's last few runs");
  React.useEffect(() => {
    let on = true;
    const add = (f: Found) => on && set((was) => ({ ...was, ...f }));
    const t = setTimeout(() => (fl ? flight(j, add, say, () => on) : train(j, add, say, () => on)).then((left) => on && say(left || null), () => on && say(null)), 250);
    return () => ((on = false), clearTimeout(t));
  }, [j.id, j.dep, stopOf(j).code]);
  const facts: Fact[] = [
    ...(x.sun ? [{ Icon: ({ sunrise: SunriseIcon, sunset: SunsetIcon } as any)[x.sun.kind] || SunIcon, tint: "bg-warning-soft text-warning-foreground", title: x.sun.title, sub: `${x.sun.text} Facing the way the ${fl ? "plane flies, on the straight route" : "train goes, by the timetable"}.` }] : []),
    ...(x.line ? [x.line] : []),
    ...(x.weather ? [x.weather] : []),
  ];
  return (
    <section aria-label="Know before you go" className="flex flex-col gap-3">
      <SectionTitle>Know before you go</SectionTitle>
      <Panel className="gap-4">
        <Tiles list={(tripNuggets(j) as any[]).map((n) => ({ Icon: ICONS[n.icon] || ClockIcon, value: n.value, label: n.label }))} />
        {x.route ? <Route f={x.route} j={j} /> : null}
        {facts.map((f, i) => (
          <Item key={i} className="p-0 animate-in fade-in">
            <ItemMedia variant="icon" className={cn("size-10 rounded-2xl border-0 bg-accent text-accent-foreground", f.tint)}><f.Icon className="size-5" /></ItemMedia>
            <ItemContent><ItemTitle className="text-base">{f.title}</ItemTitle>{f.sub ? <ItemDescription className="line-clamp-none">{f.sub}</ItemDescription> : null}</ItemContent>
          </Item>
        ))}
        {doing ? <p role="status" className="shimmer text-sm text-muted-foreground">{doing}</p> : null}
      </Panel>
      {x.runs ? (
        <Panel className="animate-in fade-in">
          <div><h3 className="text-lg leading-snug font-bold tracking-tight">{x.runs.title}</h3><p className="text-sm text-muted-foreground">{x.runs.sub}</p></div>
          <DelayBars rows={x.runs.rows} usual={x.runs.usual} label={x.runs.label} />
          {x.points?.length ? <Points list={x.points} /> : null}
        </Panel>
      ) : null}
    </section>
  );
}

function Route({ f, j }: { f: any; j: any }) {
  const b = (t: React.ReactNode) => <b className="tn font-semibold">{t}</b>;
  return (
    <Item className="items-start p-0">
      <ItemMedia variant="icon" className="size-10 rounded-2xl border-0 bg-train-soft text-train-foreground"><RouteIcon className="size-5" /></ItemMedia>
      <ItemContent className="gap-0.5 text-[0.9375rem]">
        <p>{b(f.stops)} {f.stops === 1 ? "stop" : "stops"} on your stretch</p>
        {f.longest ? <p>Longest halt: {b(`${f.longest.min} min`)} at {f.longest.name}</p> : null}
        {f.fromPf ? <p>Usually leaves {shortPlace(j.from.name)} from {b(`platform ${f.fromPf}`)}</p> : null}
        {f.toPf ? <p>Usually arrives on {b(`platform ${f.toPf}`)}</p> : null}
      </ItemContent>
    </Item>
  );
}

async function forecast(lat: any, lon: any, arr: string | null, place: string): Promise<Fact | undefined> {
  if (lat == null || lon == null || !arr) return;
  const ahead = Date.parse(arr) - Date.now();
  if (ahead > 3.5 * 86400000 || ahead < -3 * 3600000) return { Icon: CloudIcon, title: `Weather in ${place}`, sub: "The forecast for when you arrive opens about 3 days before." };
  const x: any = await arrivalWeather(lat, lon, arr).catch(() => null);
  if (!x) return;
  const wall = (t: string) => hm(t.slice(11)); // already the place's own time, in the clock you chose
  const look = weatherLook(x.code, !x.dark);
  const light = x.sunrise && x.sunset ? (x.dark ? ` It'll be dark: sunrise ${wall(x.sunrise)}, sunset ${wall(x.sunset)}.` : ` Daylight: the sun sets at ${wall(x.sunset)}.`) : "";
  return { Icon: look.Icon, tint: "bg-flight-soft text-flight-foreground", title: `${x.temp}°C in ${place}`, sub: `When you arrive: ${look.label}.${light}` };
}

type Add = (f: Found) => void;
async function train(j: any, add: Add, say: (s: string) => void, on: () => boolean): Promise<string | void> {
  const stop: any = stopOf(j);
  const today = todayIn(IST);
  const runs: { date: string; run: any }[] = [];
  for (const n of [0, 1, 2, 3]) {
    if (!on()) return;
    const date = addDays(today, -n);
    const run: any = await sharedRun("train", j.no, date);
    if (run) runs.push({ date, run });
    if (run && runs.length === 1) add({ route: routeFacts(run, j.from.code, stop.code), sun: sunWords(haltPath(run, j, stop.code), IST) }); // the first one carries the timetable
    await pause();
  }
  if (!runs.length) return "No recent runs to read yet.";
  const facts: any = routeFacts(runs[0].run, j.from.code, stop.code);
  const rows = runs.map((r) => ({ r, d: delayOnRun(r.run, stop.code) as any })).filter((x) => x.d && x.r.run.status?.phase !== "not_started").reverse();
  if (rows.length) {
    const wd = (d: string) => dtf("en-GB", { weekday: "short", timeZone: "UTC" }).format(new Date(`${d}T12:00:00Z`));
    const usual = median(rows.map((x) => x.d.delay)) as number;
    add({
      runs: {
        title: rows.length === 1 ? `Last run: ${lateText(usual)}` : `Recent runs: usually ${lateText(usual)}`,
        sub: rows.every((x) => x.d.mine) ? `At ${stop.name}, the last ${rows.length} days` : `At ${stop.name} where reported, else the last station reported that day`,
        rows: rows.map((x) => ({ label: wd(x.r.date), value: x.d.delay, spoken: `${wd(x.r.date)}: ${lateText(x.d.delay)} at ${x.d.where}` })),
        usual, label: `Recent runs at ${stop.name}`,
      },
    });
  }
  if (facts?.rating != null) add({ line: { Icon: StarIcon, title: `${facts.rating}/10 on-time rating`, sub: `At ${facts.to.name}, RailYatri's, from many more runs.` } });
  if (facts?.to?.lat != null) {
    say("Checking the weather where you arrive");
    await pause();
    if (on()) add({ weather: await forecast(facts.to.lat, facts.to.lon, j.arr, shortPlace(stop.name)) });
  }
}

async function flight(j: any, add: Add, say: (s: string) => void, on: () => boolean): Promise<string | void> {
  const g: any = await airportGeo();
  const [a, b] = [g[j.from.code], g[j.to.code]];
  const [t0, t1] = [Date.parse(j.dep), Date.parse(j.arr)];
  if (a && b && t1 > t0 && !j.noTimes) {
    const line: any[] = greatCircle([a[1], a[0]], [b[1], b[0]], 48);
    add({ sun: sunWords(line.map(([lon, lat], i) => ({ lon, lat, t: t0 + ((t1 - t0) * i) / (line.length - 1) })), j.depTz || IST, true) });
  }
  const today = todayIn(IST);
  const near = Math.abs((Date.parse(`${j.startDate}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86400000) <= 2;
  const f: any = await sharedRun("flight", j.no, near ? j.startDate : today); // never a far date: that would reach the paid source
  if (!f) return "This flight's recent days aren't available right now.";
  if (!on()) return;
  const ins: any = flightInsights(f);
  if (ins) {
    const rows = (f.history || []).filter((x: any) => x.cancelled || Number.isFinite(x.depDelay)).slice().reverse().map((x: any) => {
      const label = dtf("en-GB", { weekday: "short", day: "numeric", timeZone: "UTC" }).format(new Date(`${x.date}T12:00:00Z`));
      return { label, value: x.cancelled ? null : x.depDelay, cancelled: x.cancelled, spoken: x.cancelled ? `${label}: cancelled` : `${label}: left ${lateText(x.depDelay)}` };
    });
    add({ runs: { title: ins.forecast, sub: `${ins.headline}. ${ins.basis}.`, rows, usual: ins.typical, label: `Departure delay over the last ${ins.days} days` }, points: ins.points.slice(0, 4) });
  }
  if (f.aircraft?.model) add({ line: { Icon: PlaneIcon, title: `Today it's ${f.aircraft.model}`, sub: "Planes can change on the day; Track tells you if yours does." } });
  say("Checking the weather where you land");
  await pause();
  if (on()) add({ weather: await forecast(f.arrival?.lat, f.arrival?.lon, j.arr, j.to.name) });
}
