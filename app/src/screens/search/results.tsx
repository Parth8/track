import * as React from "react";
import { ArrowDownUpIcon, ChevronLeftIcon, ChevronRightIcon, ChevronUpIcon, InfoIcon, MapPinIcon, PlaneIcon, RouteOffIcon, SignalIcon, TimerIcon, TrainFrontIcon, WifiOffIcon } from "lucide-react";
import { motion } from "motion/react";
import { airportByCode, airportSource } from "~/airports.js";
import { api, ApiError } from "~/api.js";
import { atText, flightList, flightRange, flightTimes, minutesOf, trainList, trainRange, weekday } from "~/route-search.js";
import { stationName, stationSource } from "~/stations.js";
import { addDays, ago, dayLabel, longDate } from "~/util.js";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Out, Panel, SectionTitle } from "@/components/app/bits";
import { todayFor } from "@/components/app/day-field";
import { Pushed } from "@/components/app/screen";
import { Segments } from "@/components/app/segments";
import { toast } from "@/components/app/toast";
import { type Act, Trouble } from "@/components/app/trouble";
import { type Mode, navigate, type Params, useRoute } from "@/lib/router";
import { keep, trips } from "@/lib/store";
import { shortName } from "@/lib/trip";
import { FlightCard } from "./flight-card";
import { OtherTrain, TrainCard } from "./train-card";

export type Asked = { from: string; to: string; date: string; time: string };
type Got = { data?: any; err?: ApiError };
/** Answers and what you'd opened, kept so Back lands where you left. Timetables hold all day, flights 5 minutes. */
const memo = new Map<string, { data: any; at: number; expanded?: boolean; others?: boolean }>();
const day = (d: string) => dayLabel(`${d}T12:00:00+05:30`);

function useSearch(mode: Mode, q: Asked) {
  const fl = mode === "flight";
  const key = [mode, q.from, q.to, q.date, fl && (minutesOf(q.time) ?? 0) >= 720 ? "pm" : ""].join("|");
  const kept = () => {
    const m = memo.get(key);
    return m && (!fl || Date.now() - m.at < 5 * 60000) ? m : null;
  };
  const [got, set] = React.useState<Got>(() => ({ data: kept()?.data }));
  const [n, again] = React.useReducer((x: number) => x + 1, 0);
  React.useEffect(() => {
    if (!n && kept()) return set({ data: kept()!.data });
    let on = true;
    set({});
    const names = (fl ? airportSource : stationSource).load().catch(() => null); // names read better than codes, if they're ready in time
    const ask = !navigator.onLine
      ? Promise.reject(new ApiError("offline", "You're offline."))
      : fl ? api("/api/flights", { from: q.from, to: q.to, date: q.date, after: q.time && q.time !== "now" ? q.time : null }, { timeout: 25000, retries: 1 })
      : api("/api/between", { from: q.from, to: q.to, date: q.date }, { timeout: 18000, retries: 1 });
    Promise.all([ask, names]).then(
      ([data]) => (memo.set(key, { data, at: Date.now() }), on && set({ data })),
      (e) => on && set({ err: e instanceof ApiError ? e : new ApiError("network", "Could not reach live data.") }),
    );
    return () => void (on = false);
  }, [key, n]);
  React.useEffect(() => {
    if (!got.err) return;
    addEventListener("online", again);
    return () => removeEventListener("online", again);
  }, [got.err]);
  return { ...got, again, held: memo.get(key) };
}

export function Results() {
  const r = useRoute();
  const mode = r.mode as Mode;
  const fl = mode === "flight";
  const [lo, hi] = (fl ? flightRange() : trainRange()) as [string, string];
  const today = todayFor(mode);
  const q: Asked = { from: r.from, to: r.to, date: r.date || today, time: r.time };
  const s = useSearch(mode, q);
  trips.use(); // Save turns to Saved
  const place = (code: string, side: "from" | "to") => shortName(fl ? airportByCode(code)?.name || s.data?.[side]?.name || code : stationName(code, s.data?.[side]?.code === code ? s.data[side].name : null));
  const go = (p: Params) => navigate({ m: mode, from: q.from, to: q.to, d: q.date, t: q.time || null, ...p }, { replace: true, instant: true, keepScroll: true });
  const edit = { m: mode, by: "route", from: q.from, to: q.to, d: q.date, t: q.time || null };
  const change = { label: "Change search", run: () => navigate(edit) };
  const step = (n: number) => {
    const d = addDays(q.date, n);
    return (
      <Button variant="ghost" size="sm" className="shrink-0 px-2 text-[min(0.875rem,4vw)] text-current hover:bg-foreground/8" disabled={d < lo || d > hi} aria-label={`${n < 0 ? "Previous" : "Next"} day, ${longDate(d)}`} onClick={() => go({ d })}>
        {n < 0 ? <ChevronLeftIcon /> : null}{weekday(d)}{n > 0 ? <ChevronRightIcon /> : null}
      </Button>
    );
  };
  const Kind = fl ? PlaneIcon : TrainFrontIcon;
  const names = { from: place(q.from, "from"), to: place(q.to, "to") };
  React.useEffect(() => void (document.title = `${fl ? "Flights" : "Trains"} ${names.from} to ${names.to}`), [names.from, names.to]);
  return (
    <Pushed scene={fl ? "hills" : "coast"} title={`${q.from} to ${q.to}`} sub={longDate(q.date)} back={edit}
      actions={<Button variant="ghost" size="icon" aria-label="Show the return journey" onClick={() => (go({ from: q.to, to: q.from }), toast("Showing the return journey"))}><ArrowDownUpIcon className="size-5 rotate-90" /></Button>}>
      <Panel role="region" aria-label={`${names.from} to ${names.to}`} className={`gap-4 border-0 p-4 shadow-none ${fl ? "bg-flight-soft text-flight-foreground" : "bg-train-soft text-train-foreground"}`}>
        <div className="grid grid-cols-2 items-start gap-x-4 px-1">
          <div className="col-span-2 flex items-center gap-4 text-[min(2rem,10vw)] leading-none font-bold tracking-tight">
          <b>{q.from}</b>
          <span aria-hidden className="relative flex h-5 min-w-8 flex-1 items-center">
            <i className="w-full border-t-2 border-dashed border-current opacity-40" />
            <motion.span className="absolute grid size-8 -translate-x-1/2 place-items-center rounded-full bg-card" initial={{ left: "10%" }} animate={{ left: s.data || s.err ? "50%" : ["10%", "90%"] }} transition={s.data || s.err ? { type: "spring", stiffness: 90, damping: 16 } : { duration: 1.4, repeat: Infinity, repeatType: "mirror", ease: "easeInOut" }}><Kind className={fl ? "size-4 rotate-45 fill-current" : "size-4"} /></motion.span>
          </span>
          <b>{q.to}</b>
          </div>
          {[names.from, names.to].map((name, i) => <span key={i} className={`mt-1.5 text-sm leading-snug font-medium text-balance wrap-break-word text-foreground ${i ? "text-right" : ""}`}>{name}</span>)}
        </div>
        <div className="flex items-center justify-between rounded-2xl bg-card/70 p-1 text-center text-foreground">
          {step(-1)}
          <p className="min-w-0 leading-tight"><b className="block text-[min(0.9375rem,4.2vw)] font-semibold">{q.date === today ? `Today · ${day(q.date)}` : day(q.date)}</b><span className="text-[min(0.8125rem,3.8vw)] text-muted-foreground">{q.time === "now" ? "Leaving from now" : q.time ? `Leaving after ${atText(q.time)}` : "Any time of day"}</span></p>
          {step(1)}
        </div>
      </Panel>
      {s.err ? <SearchTrouble err={s.err} mode={mode} again={s.again} change={change} />
        : !s.data ? <Waiting />
        : fl ? <Flights data={s.data} q={q} held={s.held} names={names} change={change} />
        : <Trains data={s.data} q={q} held={s.held} names={names} change={change} />}
    </Pushed>
  );
}

const Waiting = () => (
  <div role="status" aria-label="Looking" className="flex flex-col gap-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-36 rounded-3xl bg-card" style={{ animationDelay: `${i * 120}ms` }} />)}</div>
);
const Note = ({ Icon = InfoIcon, children }: { Icon?: typeof InfoIcon; children: React.ReactNode }) => <Alert className="rounded-2xl border-0 bg-card"><Icon /><AlertDescription className="text-foreground">{children}</AlertDescription></Alert>;
const Earlier = ({ n, noun, time, open }: { n: number; noun: string; time: string; open: () => void }) => (n ? <Button variant="secondary" className="w-full" aria-expanded={false} onClick={open}><ChevronUpIcon />{n} earlier {noun}{n > 1 ? "s" : ""}, before {atText(time)}</Button> : null);
const Count = ({ n, noun, after, time, side }: { n: number; noun: string; after: number; time: string; side?: string | null }) => (
  <p className="flex flex-wrap items-baseline justify-between gap-x-3 px-1 text-muted-foreground"><span><b className="tn font-semibold text-foreground">{n} {noun}{n === 1 ? "" : "s"}</b>{after ? ` · ${after} after ${atText(time)}` : ""}</span>{side ? <span className="text-sm">{side}</span> : null}</p>
);
/** Cards arrive one after another, the first few only. */
const List = ({ label, children }: { label: string; children: React.ReactNode[] }) => (
  <ol aria-label={label} className="flex flex-col gap-3">
    {children.map((c: any, i) => <motion.li key={c.key} initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ type: "spring", stiffness: 320, damping: 30, delay: Math.min(i, 6) * 0.045 }}>{c}</motion.li>)}
  </ol>
);
const Foot = ({ children }: { children: React.ReactNode }) => <p className="px-1 pt-2 text-[0.8125rem] text-muted-foreground">{children}</p>;

type Shown = { data: any; q: Asked; held: any; names: { from: string; to: string }; change: Act };

function Trains({ data, q, held, names, change }: Shown) {
  const [expanded, expand] = React.useState(!!held?.expanded);
  const [all, showAll] = React.useState(!!held?.others);
  const [seats, setSeats] = React.useState<{ no: string; cls: string } | null>(null); // one train's seats open at a time
  const [off, setOff] = React.useState(data.seats === false);
  const l = trainList(data, q, expanded);
  const others: any[] = data.others || [];
  const shown = all || others.length <= 4 ? others : others.slice(0, 3);
  const card = (t: any) => (
    <TrainCard key={t.number} t={t} q={q} next={l.next === t.number} fastest={l.fastest === t.number} off={off} open={seats?.no === t.number ? seats.cls : null}
      onSeats={(cls) => setSeats(cls ? { no: t.number, cls } : null)}
      onOff={() => (setOff(true), (data.seats = false), toast("Seat look-ups are closed right now. IRCTC has them."))} />
  );
  return (
    <>
      {!l.count ? (
        <Trouble alert={false} Icon={RouteOffIcon} title={others.length ? `No trains on ${day(q.date)}` : "No direct trains here"} acts={others.length ? [] : [{ ...change, label: "Change stations" }]}
          body={others.length ? "These trains run on this route on other days. Pick one to jump to its next run." : `We couldn't find a direct train from ${names.from} to ${names.to}. Try a bigger station nearby.`} />
      ) : (
        <>
          <Count n={l.count} noun="train" after={l.after} time={q.time} />
          {l.onlyNearby ? <Note Icon={MapPinIcon}>No train runs exactly from {names.from} to {names.to}. These use a station nearby.</Note> : null}
          {l.noneLater ? <Note>Nothing leaves after {atText(q.time)} that day. Here's what leaves earlier.</Note> : null}
          <Earlier n={l.hidden} noun="train" time={q.time} open={() => (expand(true), held && (held.expanded = true))} />
          <List label="Trains">{l.main.map(card)}</List>
          {l.extra.length ? (
            <>
              <SectionTitle>Using nearby stations</SectionTitle>
              <p className="-mt-2 px-1 text-muted-foreground">These leave from or arrive at a station close to the one you picked. Check it suits you before you book.</p>
              <List label="Trains using nearby stations">{l.extra.map(card)}</List>
            </>
          ) : null}
        </>
      )}
      {others.length ? (
        <>
          <SectionTitle>Not running {weekday(q.date)}</SectionTitle>
          <ol aria-label={`Trains on this route that don't run on ${longDate(q.date)}`} className="flex flex-col gap-2">{shown.map((o) => <li key={o.number}><OtherTrain o={o} q={q} /></li>)}</ol>
          {shown.length < others.length ? <Button variant="secondary" aria-expanded={false} onClick={() => (showAll(true), held && (held.others = true))}>{others.length - shown.length} more not running {weekday(q.date)}</Button> : null}
        </>
      ) : null}
      <Foot>Scheduled times from the published timetable. Tap a train to see where it is right now.</Foot>
    </>
  );
}

function Flights({ data, q, held, names, change }: Shown) {
  const [expanded, expand] = React.useState(!!held?.expanded);
  const [maker, setMaker] = React.useState<string | null>(() => keep.get("planeMaker"));
  const l = flightList(data, q, { expanded, maker });
  // A long day reads in parts, each by the time on the card
  const parts: [string, any[]][] = [];
  for (const f of l.main) {
    const h = Number(String((flightTimes(f, q) as any).dep || "").slice(0, 2));
    const part = l.main.length < 6 || !Number.isFinite(h) ? "All day" : h < 5 ? "Night" : h < 12 ? "Morning" : h < 17 ? "Afternoon" : "Evening";
    parts.at(-1)?.[0] === part ? parts.at(-1)![1].push(f) : parts.push([part, [f]]);
  }
  const pick = (m: string) => (setMaker(m === "any" ? null : m), keep.set("planeMaker", m === "any" ? null : m));
  return (
    <>
      {data.partial && data.partialNote ? <Note>Some flights may be missing. {data.partialNote}</Note> : null}
      {!l.total ? (
        <Trouble alert={false} Icon={PlaneIcon} title="No direct flights here" acts={[change]} body={`We couldn't find a direct flight from ${names.from} to ${names.to} on ${day(q.date)}${q.time ? ` after ${atText(q.time)}` : ""}. Try another day or a nearby airport.`} />
      ) : (
        <>
          {l.makers.length ? <Segments label="Planes made by" className="bg-card" value={l.maker || "any"} onChange={pick} options={[{ value: "any", label: "Any plane" }, ...l.makers.map((m: string) => ({ value: m, label: m }))]} /> : null}
          {l.maker ? <Foot>{`${l.count} of ${l.total} flights use ${l.maker} planes, going by the type each one is planned with. Airlines can swap planes; the flight's own page says if they do.`}</Foot> : null}
          <Count n={l.count} noun="flight" after={l.after} time={q.time} side={q.date === todayFor("flight") && data.asOf ? `Checked ${ago(data.asOf)}` : null} />
          {l.noneLater ? <Note>Nothing leaves after {atText(q.time)} that day. Here's what leaves earlier.</Note> : null}
          <Earlier n={l.hidden} noun="flight" time={q.time} open={() => (expand(true), held && (held.expanded = true))} />
          {parts.map(([part, list]) => (
            <React.Fragment key={part}>
              {parts.length > 1 ? <SectionTitle>{part}</SectionTitle> : null}
              <List label={parts.length > 1 ? `Flights, ${part.toLowerCase()}` : "Flights"}>{list.map((f: any) => <FlightCard key={f.no} f={f} q={q} names={names} next={l.next === f.no} shortest={l.shortest === f.no} />)}</List>
            </React.Fragment>
          ))}
        </>
      )}
      <Foot>Local times at each airport. Codeshares are left out, so each flight shows once under the airline that flies it. Flight data by <Out href="https://aerodatabox.com">AeroDataBox</Out>.</Foot>
    </>
  );
}

/** Every way a search can fail, in plain words. */
function SearchTrouble({ err, mode, again, change }: { err: ApiError & { code: string }; mode: Mode; again: () => void; change: Act }) {
  const fl = mode === "flight";
  const retry = { label: "Try again", run: again };
  const number = { label: fl ? "Track by flight number" : "Search by train number", run: () => navigate({ m: mode }) };
  const soon = [TimerIcon, fl ? "Flight search is almost ready" : "Train search is almost ready", `Finding ${fl ? "flights by airport" : "trains by station"} is still being switched on. ${fl ? "Track by flight" : "Search by train"} number for now.`, [number]] as const;
  const shut = [InfoIcon, "This page can't reach live data", "The site isn't connected to its data service yet.", []] as const;
  const wrong = (title: string, body = err.message) => [InfoIcon, title, body, [change]] as const;
  const map: Record<string, readonly [typeof InfoIcon, string, string, readonly Act[]]> = {
    offline: [WifiOffIcon, "You're offline", "Check your connection. This page tries again by itself the moment you're back.", [retry]],
    network: [WifiOffIcon, "Couldn't reach live data", "Check this phone's connection, then try again.", [retry, change]],
    invalid_station: wrong("We couldn't use those stations"),
    invalid_airport: wrong("We couldn't use those airports"),
    same_station: wrong("From and To are the same", "Pick two different stations."),
    same_airport: wrong("From and To are the same", "Pick two different airports."),
    invalid_date: wrong("That date doesn't look right"),
    date_out_of_range: wrong("That date is out of range"),
    rate_limited: [TimerIcon, "That's a lot of searching", "Give it a minute, then try again.", [retry, change]],
    search_paused: [TimerIcon, "Flight search is resting", err.message, [number]],
    visitor_limit: [TimerIcon, "That's plenty of searching for today", err.message, [number]],
    flights_resting: [TimerIcon, "Flight data is resting for today", err.message, [number]],
    quota_exhausted: [TimerIcon, "Flight data is resting", "This month's free flight lookups are used up. Trains still work.", []],
    flights_not_configured: [TimerIcon, "Flights aren't switched on yet", "The site's flight data isn't connected yet. Trains work.", []],
    not_found: soon, search_not_configured: soon, forbidden: shut, not_configured: shut,
  };
  const [Icon, title, body, acts] = map[err.code] || [SignalIcon, fl ? "Schedules are taking a moment" : "Timetables are taking a moment", `The ${fl ? "flight schedule" : "timetable"} service didn't answer in time. It usually clears within a minute.`, [retry, change]];
  return <Trouble Icon={Icon} title={title} body={body} acts={[...acts]} />;
}
