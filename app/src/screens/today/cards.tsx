import * as React from "react";
import { ArrowRightIcon, CalendarIcon, ChevronRightIcon, PlaneIcon, PlayIcon, RouteIcon, SparklesIcon, TicketIcon, TrainFrontIcon } from "lucide-react";
import { clock, dayLabel, delayChip, IST } from "~/util.js";
import { isFlight, isPast, journeyById, stopOf, updateJourney } from "~/journeys.js";
import { knockOns, withExpected } from "~/knock-on.js";
import { passesFor } from "~/passes.js";
import { isStay, legNow, legTitle, planSummary, resolveLeg } from "~/plans.js";
import { replayOf } from "~/places.js";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Item, ItemContent, ItemDescription, ItemMedia, ItemTitle } from "@/components/ui/item";
import { Panel, SectionTitle } from "@/components/app/bits";
import { TrackMark } from "@/components/app/bands";
import { Knock } from "@/components/app/knock";
import { Poster } from "@/components/app/poster";
import { Postmark } from "@/components/app/postmark";
import { hrefOf, linkTo, navigate } from "@/lib/router";
import { openAdd, openAddPass, openDetail, openReplay, openWallet } from "@/lib/sheets";
import { justArrived, putAway } from "@/lib/stamped";
import { passes, useNow, usePlans, useTrips } from "@/lib/store";
import { cn } from "@/lib/utils";
import { endOfTrip, flightNoOf, kindOf, shortName } from "@/lib/trip";

/** One line that takes you somewhere: icon, what, and a little about it. */
export const Row = ({ Icon, title, sub, over, tint = "bg-accent text-accent-foreground", ...p }: { Icon: typeof RouteIcon; title: React.ReactNode; sub?: React.ReactNode; over?: string; tint?: string } & (React.ComponentProps<"a"> | React.ComponentProps<"button">)) => {
  const inner = (
    <>
      <ItemMedia variant="icon" className={`size-11 rounded-2xl border-0 ${tint}`}><Icon className="size-5" /></ItemMedia>
      <ItemContent className="min-w-0 gap-0.5">
        {over ? <p className="text-[0.8125rem] font-medium text-muted-foreground">{over}</p> : null}
        <ItemTitle className="w-full text-base font-semibold"><span className="min-w-0 truncate">{title}</span></ItemTitle>
        {sub ? <ItemDescription className="tn line-clamp-2">{sub}</ItemDescription> : null}
      </ItemContent>
      <ChevronRightIcon aria-hidden className="size-5 shrink-0 text-muted-foreground" />
    </>
  );
  const look = "press w-full flex-nowrap rounded-3xl border-transparent bg-card p-4 text-left shadow-[0_1px_2px_oklch(0.3_0.04_262/6%),0_10px_28px_-6px_oklch(0.3_0.06_262/12%)] dark:shadow-none";
  return <Item asChild className={look}>{"href" in p ? <a {...(p as React.ComponentProps<"a">)}>{inner}</a> : <button type="button" {...(p as React.ComponentProps<"button">)}>{inner}</button>}</Item>;
};

export const FirstTrip = () => (
  <Panel className="items-start gap-5 p-6" aria-labelledby="first-trip">
    <TrackMark draw className="size-20" />
    <div>
      <h2 id="first-trip" className="poster text-3xl">Save your first trip</h2>
      <p className="mt-1 text-muted-foreground">Today then shows it as a pass: live times, the platform or gate, and for flights, your boarding pass.</p>
    </div>
    <div className="grid w-full grid-cols-2 gap-2">
      <Button size="lg" className="px-3!" onClick={() => openAdd(null, { kind: "train" })}><TrainFrontIcon />Add a train</Button>
      <Button size="lg" variant="secondary" className="px-3!" onClick={() => openAdd(null, { kind: "flight" })}><PlaneIcon />Add a flight</Button>
    </div>
  </Panel>
);

/** Nothing in the next 30 days: the next one after that if there is one, and somewhere to go. */
export function Later() {
  const next: any = useTrips("upcoming").find((x: any) => !isPast(x));
  return (
    <>
      <Poster of="coast" title="Where to next?" text="Add it, and its times, platform or gate show here.">
        <div className="flex flex-wrap gap-2">
          <Button size="lg" className="px-4!" onClick={() => openAdd(null, { kind: "train" })}><TrainFrontIcon />Add a train</Button>
          <Button size="lg" className="bg-white px-4! text-[#0d1033] hover:bg-white/90" onClick={() => openAdd(null, { kind: "flight" })}><PlaneIcon />Add a flight</Button>
        </div>
      </Poster>
      {next ? <Row Icon={CalendarIcon} title={`Next: ${[next.from.name, endOfTrip(next).name].map(shortName).filter(Boolean).join(" to ")}`} sub={`${dayLabel(next.dep, next.depTz || IST)} · ${isFlight(next) ? "Flight" : "Train"} ${flightNoOf(next.no)}`} onClick={() => openDetail(next.id)} /> : null}
    </>
  );
}

/** The ways you've been, as stubs to go again: tap one to look it up. */
export function Again() {
  const past: any[] = useTrips("past").filter((j: any) => !j.for);
  const ways = new Map<string, { j: any; n: number }>();
  for (const j of past) {
    const k = `${kindOf(j)}${j.from.code}${j.to.code}`;
    ways.set(k, { j: ways.get(k)?.j || j, n: (ways.get(k)?.n || 0) + 1 });
  }
  const list = [...ways.values()].slice(0, 8);
  if (!list.length) return null;
  return (
    <section aria-labelledby="again">
      <SectionTitle id="again">Go again</SectionTitle>
      <ul className="scrollbar-none -mx-4 mt-3 flex snap-x scroll-px-4 gap-3 overflow-x-auto overscroll-x-contain px-4 pb-3">
        {list.map(({ j, n }) => (
          <li key={kindOf(j) + j.from.code + j.to.code} className="snap-start">
            <a {...linkTo({ m: kindOf(j), by: "route", from: j.from.code, to: j.to.code })} aria-label={`${shortName(j.from.name)} to ${shortName(j.to.name)}, ${n} trip${n === 1 ? "" : "s"}. Look it up again`} className={cn("press flex h-40 w-42 flex-col justify-between rounded-3xl p-4 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/60", isFlight(j) ? "hue-flight" : "hue-train")}>
              <span className="flex items-center justify-between"><span aria-hidden className="sticker">{isFlight(j) ? <PlaneIcon className="fill-current" /> : <TrainFrontIcon />}</span><small className="tn rounded-full bg-white/20 px-2 py-0.5 backdrop-blur-md text-xs font-semibold">{n} trip{n === 1 ? "" : "s"}</small></span>
              <span><b className="flex items-center gap-1 text-xl leading-none font-bold tracking-tight">{j.from.code}<ArrowRightIcon className="size-4" />{j.to.code}</b><span className="mt-1.5 block truncate text-[0.8125rem] font-medium opacity-80">{shortName(j.from.name)} to {shortName(j.to.name)}</span></span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

const SAY = ["When's my next trip?", "Is 6E 6254 usually late?", "How much have I travelled?"];
/** Ask Track, with a few things to say. */
export const AskCard = () => (
  <section aria-labelledby="ask-card" className="hue-ask relative overflow-hidden rounded-3xl p-5">
    <a {...linkTo({ v: "ask" })} className="press flex items-center justify-between outline-none focus-visible:underline">
      <h2 id="ask-card" className="poster text-4xl">Ask Track</h2>
      <span aria-hidden className="sticker"><SparklesIcon /></span>
    </a>
    <ul className="mt-4 flex flex-col items-start gap-2">
      {SAY.map((q, i) => <li key={q} style={{ marginLeft: i * 22 }}><a {...linkTo({ v: "ask", q })} className="press inline-flex min-h-11 items-center rounded-3xl rounded-bl-md bg-white/18 px-4 backdrop-blur-md text-[0.9375rem] font-semibold">{q}</a></li>)}
    </ul>
  </section>
);

/** A flight's boarding pass, a tap away; or a way to add it in the last 3 days. */
export function PassButton({ j }: { j: any }) {
  const n = passes.use();
  const [count, set] = React.useState<number | null>(null);
  React.useEffect(() => {
    let on = true;
    passesFor(j.no, j.startDate).then((l: any[]) => on && set(l.length)).catch(() => {});
    return () => void (on = false);
  }, [j.id, j.no, j.startDate, n]);
  if (count == null || (!count && (Date.parse(j.dep) - Date.now() > 3 * 86400000 || isPast(j)))) return null;
  return count ? (
    <Button className="rounded-full" onClick={() => openWallet({ flight: j.no, date: j.startDate })}><TicketIcon />{count > 1 ? `${count} boarding passes` : "Boarding pass"}</Button>
  ) : (
    <Button variant="outline" className="rounded-full" onClick={() => openAddPass({ trip: j })}><TicketIcon />Add boarding pass</Button>
  );
}

let pressed: string | null = null; // the trip whose stamp has come down in this visit

/** You're in: the place's postmark, pressed on once. */
export function Arrived() {
  const now = useNow(60000);
  const past = useTrips("past");
  const [, redraw] = React.useReducer((n: number) => n + 1, 0);
  const j: any = justArrived(past, now);
  const fresh = j && pressed !== j.id;
  React.useEffect(() => void (j && (pressed = j.id)), [j?.id]);
  const [press] = React.useState(fresh);
  if (!j) return null;
  const to = endOfTrip(j);
  const chip: any = delayChip(j.result.arrDelay);
  return (
    <Panel role="region" aria-label={`Arrived in ${to.name}`}>
      <button type="button" onClick={() => openDetail(j.id)} className="flex items-center gap-4 rounded-2xl text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
        <span className="min-w-0 flex-1">
          <span className="tn block text-[0.8125rem] font-medium text-muted-foreground">{isFlight(j) ? "Flight" : "Train"} {flightNoOf(j.no)} · {dayLabel(j.dep, j.depTz || IST)}</span>
          <b className="mt-0.5 block text-xl leading-snug font-bold tracking-tight text-balance">Welcome to {shortName(to.name)}</b>
          <span className="tn mt-1.5 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">You got in at {clock(j.result.arrActual, j.arrTz || IST)}{chip ? <Badge variant={chip.cls}>{chip.text}</Badge> : null}</span>
        </span>
        <Postmark code={to.code} kind={kindOf(j)} at={j.result.arrActual} press={!!press} />
      </button>
      <div className="flex flex-wrap gap-2">
        {replayOf(j) ? <Button size="sm" onClick={() => openReplay(j)}><PlayIcon />Replay the trip</Button> : null}
        <Button size="sm" variant="secondary" onClick={() => (putAway(j.id), redraw())}>Put away</Button>
      </div>
    </Panel>
  );
}

/** Trips that ran but were never reported at your stop: say how they ended, or don't, for three days. */
export function Unreported() {
  const now = useNow(60000);
  const list = useTrips("past").filter((j: any) => !isFlight(j) && j.result?.depActual && !j.result?.arrActual && !j.told?.arr && !j.tellSkip && now - Date.parse(j.arr) < 3 * 86400000).slice(0, 2);
  return list.map((j: any) => {
    const stop: any = stopOf(j);
    return (
      <Panel key={j.id} role="region" aria-label={`Train ${j.no}: arrival not reported`}>
        <div>
          <p className="tn text-[0.8125rem] font-medium text-muted-foreground">{j.no} · {j.from.code} to {stop.code} · {dayLabel(j.dep)}</p>
          <h2 className="mt-0.5 text-xl font-bold tracking-tight">Did {j.for || "you"} reach {stop.name}?</h2>
          <p className="mt-1 text-sm text-muted-foreground">The railway never reported it getting in. Your answer completes the trip{j.for ? " and its history" : ", your stats and its history"}.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={() => navigate({ m: "train", no: j.no, d: j.startDate, s: stop.code })}>Tell Track<ArrowRightIcon /></Button>
          <Button size="sm" variant="secondary" onClick={() => updateJourney(j.id, { tellSkip: true })}>Don't ask again</Button>
        </div>
      </Panel>
    );
  });
}

/** A journey you're on, or one that starts within a day and a half: where the next leg fits, and what a late one changes. */
export function OnJourney() {
  const now = useNow(60000);
  useTrips("all"); // a leg's trip may have moved
  const live: any = usePlans()
    .map((p: any) => {
      const legs = p.legs.map((l: any) => withExpected(resolveLeg(l, journeyById)));
      return { p, legs, sum: planSummary({ legs } as any, now) as any };
    })
    .filter(({ sum }) => sum.stage === "on" || (sum.stage === "planned" && sum.start && sum.start - now < 36 * 3600000))
    .sort((a, b) => (a.sum.start ?? 0) - (b.sum.start ?? 0))[0];
  if (!live) return null;
  const to = { v: "plans", id: live.p.id };
  const link = { ...linkTo(to), href: hrefOf(to) };
  const at = legNow(live.legs, live.sum.states);
  const l = at >= 0 ? live.legs[at] : null;
  const ways = live.legs.filter((x: any) => !isStay(x)); // "leg 2 of 3" counts the ways there, not the nights
  const on = l && live.sum.states[at] === "now";
  const what = l ? `${on ? "Now" : "Next"}: ${legTitle(l)}${isStay(l) ? "" : ` to ${l.to.name}`}${l.dep && !l.depDay && !(isStay(l) && on) ? `, ${clock(l.expDep || l.dep, l.tz || IST)}` : ""}` : null;
  return (
    <>
      <Knock list={knockOns(live.legs, now) as any[]} link={link} />
      {live.legs.length > 1 ? <Row {...link} Icon={RouteIcon} tint="bg-journey-soft text-journey-foreground" over={l && !isStay(l) ? `Journey · leg ${ways.indexOf(l) + 1} of ${ways.length}` : "Journey"} title={live.p.name} sub={what} /> : null}
    </>
  );
}
