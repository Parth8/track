import { RIBBON } from "@/components/app/bands";
import { Passing } from "@/components/app/passing";
import { onSky, Sky } from "@/components/app/sky";
import * as React from "react";
import { BedDoubleIcon, ChevronDownIcon, ChevronUpIcon, ClockIcon, CoffeeIcon, HandIcon, MapPinIcon, MoonStarIcon, PencilIcon, SunriseIcon, SunsetIcon, CloudFogIcon, TrainFrontIcon, TrainTrackIcon, type LucideIcon } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { dayLabel, duration } from "~/util.js";
import { weatherAt } from "~/api.js";
import { trainNotes, trainRows, trainView } from "~/train-view.js";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Item, ItemContent, ItemDescription, ItemGroup, ItemMedia, ItemTitle } from "@/components/ui/item";
import { Separator } from "@/components/ui/separator";
import { Chips, Panel, SectionTitle, Time, toneInk, Words } from "@/components/app/bits";
import { RecentRuns, RunInsight } from "@/components/app/insight";
import { RunWindow } from "@/screens/trips/window";
import { RouteMap } from "@/components/app/route-map";
import { weatherLook } from "@/components/app/weather";
import { cn } from "@/lib/utils";
import { Onboard } from "./onboard";
import { Tell } from "./tell";

export type TrainActs = {
  pick: (code: string) => void;
  told: (msg: string) => void;
  untell: () => void;
};

/** A train's page: your stop first, then the run, stop by stop. */
export function Train({ run, stop, journey, acts, now, after, here, head }: { head?: React.Ref<HTMLDivElement>; run: any; stop?: string; journey?: any; acts: TrainActs; now: number; after?: React.ReactNode; here?: React.Ref<HTMLLIElement> }) {
  const v: any = React.useMemo(() => trainView(run, { stop, journey }), [run, stop, journey, now]);
  const [foldOpen, setFold] = React.useState(false);
  const [laterOpen, setLater] = React.useState(false);
  const [wx, setWx] = React.useState<any>(null);
  const list = React.useRef<HTMLDivElement>(null);
  const { mine, origin, dest } = v;
  React.useEffect(() => {
    let on = true;
    setWx(null);
    if (mine.lat != null) weatherAt(mine.lat, mine.lon).then((w: any) => on && setWx(w), () => {});
    return () => void (on = false);
  }, [mine.code]);
  const rows: any[] = React.useMemo(() => trainRows(v, { foldOpen, laterOpen }), [v, foldOpen, laterOpen]);
  const notes: any[] = React.useMemo(() => trainNotes(v, wx), [v, wx]);
  const change = () => {
    setLater(true); // every station is a choice when changing your stop
    requestAnimationFrame(() => list.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };
  const share = Math.min(100, Math.max(0, (v.kmDone / v.kmTotal) * 100));
  const ticket = journey?.to;

  return (
    <div className="grid items-start gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className="flex min-w-0 flex-col gap-4">
        {v.unreported && journey ? <Tell run={run} stop={run.stops.find((x: any) => x.code === mine.code) || mine} journey={journey} end={v.end} onSaved={acts.told} /> : null}

        <Sky ref={head} data-hero at={Date.now()} lat={mine.lat} lon={mine.lon} role="region" aria-labelledby="hero-place" className="flex flex-col gap-4 p-5 pb-28">
          <Passing of="land" moving={v.phase === "running"} />
          {v.board ? (
            <>
              <div className="flex items-center gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-train text-white"><TrainFrontIcon className="size-5" /></span>
                <div className="min-w-0 flex-1">
                  <p className="text-[0.8125rem] opacity-75">{v.who ? `${v.who} boards at` : "You board at"}</p>
                  <p className="font-semibold">{v.board.stop.name}</p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="text-lg leading-tight font-bold"><Time iso={v.board.time} approx={v.board.approx} /></p>
                  <p className="text-[0.8125rem] opacity-75">{v.board.in}</p>
                </div>
              </div>
              {v.board.stop.platform ? <Badge className={cn(onSky, "-mt-1 ml-13 text-foreground")}>{v.board.stop.platformUsual ? "Usually platform" : "Platform"} {v.board.stop.platform}</Badge> : null}
              <Separator className="bg-current/15" />
            </>
          ) : null}

          <div className="flex items-center justify-between gap-2">
            <p className="flex items-center gap-1.5 text-[0.8125rem] font-semibold opacity-75"><MapPinIcon className="size-4" />{v.who ? `${v.who}'s ${v.mineIsOrigin ? "start" : "stop"}` : v.mineIsOrigin ? "Your start" : "Your stop"}</p>
            <div className="flex gap-1.5">
              {ticket && ticket.code !== mine.code ? <Button size="sm" variant="ghost" className={onSky} aria-label={`Use your ticket's stop, ${ticket.name}`} onClick={() => acts.pick(ticket.code)}>Ticket: {ticket.code}</Button> : null}
              <Button size="sm" variant="ghost" className={onSky} aria-label="Change your stop" onClick={change}>Change</Button>
            </div>
          </div>
          <div>
            <h2 id="hero-place" className="text-2xl leading-tight font-bold tracking-tight">{mine.name}</h2>
            <div className="mt-1 flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
              <p className={cn("text-[3.25rem] leading-none font-bold tracking-tighter", v.unreported && "text-3xl opacity-80")}>
                {v.unreported ? <small className="text-base font-medium tracking-normal">Expected </small> : null}
                <Time iso={v.time} approx={v.approxTime} />
              </p>
              <div className="min-w-fit">
                <p className="tn font-semibold">{v.when}</p>
                <p className="text-[0.8125rem] opacity-75">{dayLabel(v.time)}</p>
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <Chips list={v.chips} />
            {!mine.passed && !v.past && mine.platform ? <Badge className={cn(onSky, "tn text-foreground")}>{mine.platformUsual ? "Usually platform" : "Platform"} {mine.platform}</Badge> : null}
          </div>

          <div role="img" aria-label={`${v.kmDone} of ${v.kmTotal} km covered`} className="pt-3">
            <div className="relative h-3 rounded-full bg-current/15">
              <motion.div className="absolute inset-y-0 left-0 rounded-full" style={{ background: RIBBON }} initial={{ width: 0 }} animate={{ width: `${share}%` }} transition={{ type: "spring", stiffness: 60, damping: 18 }} />
              {v.halts.map((s: any) => (
                <i key={s.code} style={{ left: `${Math.min(100, Math.max(0, (((s.km || 0) - (origin.km || 0)) / v.kmTotal) * 100))}%` }} className={cn("absolute top-1/2 size-1 -translate-1/2 rounded-full bg-white", s === mine && "size-3.5 border-[3px] border-[#0d1033]")} />
              ))}
              {v.phase === "running" ? (
                <motion.span initial={{ left: "0%" }} animate={{ left: `${Math.min(97, Math.max(3, share))}%` }} transition={{ type: "spring", stiffness: 60, damping: 18 }} className="absolute top-1/2 grid size-8 -translate-1/2 place-items-center rounded-full bg-foreground text-background shadow-lg">
                  <TrainFrontIcon className="size-4" />
                </motion.span>
              ) : null}
            </div>
            <p className="tn mt-3 flex justify-between text-[0.8125rem] opacity-75">
              <span>{origin.code}</span>
              <b className="font-semibold text-foreground">{v.kmDone} of {v.kmTotal} km</b>
              <span>{dest.code}</span>
            </p>
          </div>
          {v.ride ? (
            <p className="tn text-[0.8125rem] opacity-75">
              {[`From ${v.ride.from}`, v.ride.ms > 0 ? duration(v.ride.ms) : null, v.ride.km ? `${Math.round(v.ride.km).toLocaleString("en-US")} km` : null, v.ride.overnight ? "overnight" : null].filter(Boolean).join(" · ")}
            </p>
          ) : null}
        </Sky>
        {after}

        <Panel aria-live="polite" role="region" aria-label="Where the train is">
          <h3 className="text-lg font-bold tracking-tight">{v.now.lead}</h3>
          <p className="text-[0.9375rem] text-muted-foreground"><Words parts={v.now.text} /></p>
          {v.now.notice ? <p className="text-[0.9375rem] text-muted-foreground">{v.now.notice.by} says: <b className="font-semibold text-foreground">{v.now.notice.text}</b></p> : null}
          {v.now.fresh ? <p className="flex items-center gap-2 text-[0.8125rem] text-muted-foreground"><i className={cn("size-2 shrink-0 rounded-full", v.now.stale ? "bg-warning" : "animate-pulse bg-success")} />{v.now.fresh}</p> : null}
          {v.now.waiting ? <p className="text-[0.8125rem] text-muted-foreground">Someone on board is sharing with you. Their times show here once their phone sends one</p> : null}
          {v.byYou ? <Button variant="secondary" size="sm" className="self-start" onClick={acts.untell}><PencilIcon />Change what you told Track</Button> : null}
          {v.now.warn ? (
            <Alert className="border-0 bg-warning-soft text-warning-foreground">
              <ClockIcon />
              <AlertTitle>{v.now.warn.title}</AlertTitle>
              <AlertDescription className="text-warning-foreground">{v.now.warn.text}</AlertDescription>
            </Alert>
          ) : null}
        </Panel>
        {v.canBoard ? <Onboard trip={journey} /> : null}
        {v.map ? <RouteMap seen={run.status.lastUpdated} earth={`Train ${run.number}`} opts={v.map.opts} label={v.map.label} badge="From last report" note="Position is placed on the line from the last reported station." /> : null}
        {v.past || mine.passed ? null : <RunWindow run={v.run} from={journey?.from.code || origin.code} to={mine.code} fromName={journey?.from.name || origin.name} toName={mine.name} />}
        {v.going ? <RunInsight stops={v.run.stops} stop={mine.code} live={v.going} /> : null}
        {run.number && run.date ? <RecentRuns no={run.number} date={run.date} stop={mine.code} name={mine.name} /> : null}
      </div>

      <div className="flex min-w-0 flex-col gap-4">
        <section ref={list} aria-labelledby="stops" className="flex scroll-mt-20 flex-col gap-3">
          <div className="flex items-end justify-between gap-3">
            <SectionTitle id="stops" className="lg:pt-0">Stops</SectionTitle>
            <p className="flex items-center gap-1.5 px-1 pb-0.5 text-[0.8125rem] text-muted-foreground"><HandIcon className="size-3.5" />Tap one to make it yours</p>
          </div>
          <Panel className="p-0 py-2">
            <ol>
              <AnimatePresence initial={false}>
                {rows.map((r, i) => <Row key={r.kind === "stop" ? r.s.code : r.kind + (r.text || i)} r={r} pick={acts.pick} here={here} unfold={() => setFold(true)} later={() => setLater((o) => !o)} />)}
              </AnimatePresence>
            </ol>
          </Panel>
        </section>

        {notes.length ? (
          <section aria-labelledby="gtk" className="flex flex-col gap-3">
            <SectionTitle id="gtk">Good to know</SectionTitle>
            <Panel className="p-2">
              <ItemGroup>{notes.map((n) => <Note key={n.title} n={n} />)}</ItemGroup>
            </Panel>
          </section>
        ) : null}
      </div>
    </div>
  );
}

const grow = { initial: { height: 0, opacity: 0 }, animate: { height: "auto", opacity: 1 }, exit: { height: 0, opacity: 0 }, transition: { type: "spring", stiffness: 300, damping: 34 } } as const;

/** The line down the left, and what sits on it. */
const Rail = ({ up, down, children }: { up: string; down: string; children?: React.ReactNode }) => {
  const seg = (k: string) => (k === "done" ? "bg-train" : k === "ahead" ? "bg-border" : "bg-transparent");
  return (
    <span aria-hidden className="relative w-6 shrink-0 self-stretch">
      <i className={cn("absolute top-0 bottom-1/2 left-1/2 w-1 -translate-x-1/2", seg(up))} />
      <i className={cn("absolute top-1/2 bottom-0 left-1/2 w-1 -translate-x-1/2", seg(down))} />
      <span className="absolute top-1/2 left-1/2 -translate-1/2">{children}</span>
    </span>
  );
};

function Row({ r, pick, here, unfold, later }: { r: any; pick: (c: string) => void; here?: React.Ref<HTMLLIElement>; unfold: () => void; later: () => void }) {
  const row = "flex w-full items-center gap-3 px-4 text-left outline-none focus-visible:bg-accent";
  if (r.kind === "day")
    return <motion.li {...grow} className="overflow-hidden"><div className={cn(row, "h-11")}><Rail up={r.done ? "done" : "ahead"} down={r.done ? "done" : "ahead"} /><Badge variant="info">{r.text}</Badge></div></motion.li>;
  if (r.kind === "here")
    return (
      <motion.li ref={here} {...grow} className="overflow-hidden">
        <div className={cn(row, "min-h-12")}>
          <Rail up="done" down="ahead"><span className="relative grid size-6 place-items-center rounded-full bg-train text-white"><i className="absolute inset-0 animate-ping rounded-full bg-train/50" /><TrainFrontIcon className="relative size-3.5" /></span></Rail>
          <span className="text-sm font-semibold text-train-foreground">{r.text}</span>
        </div>
      </motion.li>
    );
  if (r.kind === "earlier" || r.kind === "later") {
    const open = r.kind === "later" && r.open;
    return (
      <motion.li {...grow} className="overflow-hidden">
        <button type="button" aria-expanded={open} onClick={r.kind === "later" ? later : unfold} className={cn(row, "min-h-14 py-2 hover:bg-accent/60")}>
          <Rail up={r.kind === "earlier" || r.done ? "done" : "ahead"} down={r.kind === "earlier" ? "done" : "none"}><i className="block size-2 rounded-full border-2 border-muted-foreground bg-card" /></Rail>
          <span className="min-w-0 flex-1">
            <span className="block text-[0.9375rem] font-semibold">{r.kind === "earlier" ? `${r.n} earlier stops` : open ? `Hide the ${r.n} stop${r.n > 1 ? "s" : ""} after yours` : `${r.n} later stop${r.n > 1 ? "s" : ""}`}</span>
            {r.worst || (!open && r.ends) ? <span className="block text-[0.8125rem] text-muted-foreground">{r.worst || r.ends}</span> : null}
          </span>
          {open ? <ChevronUpIcon className="size-5 text-muted-foreground" /> : <ChevronDownIcon className="size-5 text-muted-foreground" />}
        </button>
      </motion.li>
    );
  }
  const { s } = r;
  return (
    <motion.li ref={r.current ? here : undefined} {...grow} className="overflow-hidden">
      <button type="button" aria-pressed={r.mine} onClick={() => pick(s.code)} className={cn(row, "min-h-16 py-2.5 transition-colors hover:bg-accent/60", r.mine && "bg-(--world-soft)/60")}>
        <Rail up={r.up} down={r.down}>
          <i className={cn("block size-3 rounded-full border-[3px] border-border bg-card", s.passed && "border-train bg-train", r.current && "size-4 animate-pulse border-train bg-card", r.mine && "size-4 border-primary bg-card")} />
        </Rail>
        <span className="@container min-w-0 flex-1">
        <span className="flex items-start gap-3 @max-[14.5rem]:flex-col @max-[14.5rem]:gap-1">
        <span className="min-w-0 flex-1">
          <span className={cn("block text-[0.9375rem] leading-snug font-semibold", s.passed && !r.mine && !r.current && "text-muted-foreground")}>{s.name} <span className="text-xs font-medium text-muted-foreground">{s.code}</span></span>
          <span className="tn block text-[0.8125rem] text-muted-foreground">{r.meta.join(" · ")}</span>
          {r.chip ? <Badge variant={r.chip.cls} className="mt-1 max-w-none whitespace-nowrap">{r.chip.text}</Badge> : null}
        </span>
        <span className="flex shrink-0 gap-3 @max-[14.5rem]:gap-6">
        <Cell c={r.arr} word="Arr" />
        <Cell c={r.dep} word="Dep" />
        </span>
        </span>
        </span>
        <span className="sr-only">{r.current ? "The train is here. " : ""}{r.mine ? "Your stop." : "Set as your stop."}</span>
      </button>
    </motion.li>
  );
}

function Cell({ c, word }: { c: any; word: string }) {
  if (!c) return null;
  return (
    <span aria-label={c.label ? `${word === "Arr" ? "Arrives" : "Departs"}: ${c.label}` : undefined} className="flex w-[min(4.625rem,23vw)] shrink-0 flex-col items-end text-right leading-tight @max-[14.5rem]:w-auto @max-[14.5rem]:items-start @max-[14.5rem]:text-left whitespace-nowrap">
      <span className="text-[0.6875rem] text-muted-foreground">{word}{c.sched ? <> <Time iso={c.sched} /></> : null}</span>
      {c.due ? <b className="text-sm font-semibold text-warning-foreground">Due now</b> : <b className={cn("text-[0.9375rem] font-semibold", c.tone === "est" ? "text-muted-foreground" : toneInk[c.tone])}><Time iso={c.shown} shift={c.shift} approx={c.projected} /></b>}
      {c.range ? <span className="text-[0.6875rem] whitespace-normal text-muted-foreground">{c.range}</span> : null}
    </span>
  );
}

const NOTE: Record<string, LucideIcon> = { cup: CoffeeIcon, moon: MoonStarIcon, clock: ClockIcon, fog: CloudFogIcon, coach: TrainTrackIcon, sunrise: SunriseIcon, sunset: SunsetIcon, bed: BedDoubleIcon };
const TINT: Record<string, string> = { warm: "bg-warning-soft text-warning-foreground", good: "bg-success-soft text-success-foreground", night: "bg-flight-soft text-flight-foreground", calm: "bg-secondary text-secondary-foreground" };
function Note({ n }: { n: any }) {
  const look = n.weather ? weatherLook(n.weather.code, n.weather.isDay) : null;
  const I = look?.Icon || NOTE[n.icon] || ClockIcon;
  return (
    <Item className="flex-nowrap items-start p-3">
      <ItemMedia variant="icon" className={cn("size-10 rounded-2xl border-0", TINT[n.tone])}><I className="size-5" /></ItemMedia>
      <ItemContent className="min-w-0">
        <ItemTitle className="text-[0.9375rem]">{n.title}</ItemTitle>
        <ItemDescription className="line-clamp-none">{look ? `${n.temp}°C and ${look.label} ${n.when}` : n.sub}</ItemDescription>
        {n.coaches ? (
          <ul className="scroll-fade-x no-scrollbar mt-2 flex gap-1 overflow-x-auto" tabIndex={0} aria-label="Coaches in order">
            {n.coaches.map((c: string, i: number) => <li key={i} className="tn grid h-8 min-w-9 shrink-0 place-items-center rounded-lg bg-secondary px-2 text-xs font-semibold">{c}</li>)}
          </ul>
        ) : null}
      </ItemContent>
    </Item>
  );
}
