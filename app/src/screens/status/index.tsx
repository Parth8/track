import * as React from "react";
import { ArmchairIcon, CalendarIcon, ClockIcon, LocateIcon, PinIcon, RefreshCwIcon, ShareIcon, WifiOffIcon } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { ago, flightArrival, flightNo, longDate } from "~/util.js";
import { flightCadence } from "~/cadence.js";
import { isFlight, stopOf, journeyById, journeysForRun, recordRun, rightLeg, tripOnRun, updateJourney } from "~/journeys.js";
import { put } from "~/live.js";
import { forgetLive } from "~/know.js";
import { untellArrival, withTravellerReports } from "~/run-end.js";
import { flightShare, flightView } from "~/flight-view.js";
import { tripLink } from "~/links.js";
import { savedAs, withTrip } from "~/shared-trip.js";
import { trainCadence, trainView } from "~/train-view.js";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { OwnIsland } from "@/components/app/island";
import { Pushed } from "@/components/app/screen";
import { toast } from "@/components/app/toast";
import { navigate, today, useRoute } from "@/lib/router";
import { islandOf, pinFrom, samePin, togglePin, usePin } from "@/lib/pin";
import { send } from "@/lib/share";
import { openDetail, openSources } from "@/lib/sheets";
import { trips, useNow } from "@/lib/store";
import { Row } from "@/screens/today/cards";
import { cn } from "@/lib/utils";
import { Loading } from "./loader";
import { Problem } from "./problem";
import { Flight } from "./flight";
import { guideTrip, SaveRun, SharedTrip } from "./shared";
import { Train } from "./train";
import { useSession } from "./use-session";

/** A run, live: on its own page, or opened inside a saved trip's sheet (`inside`). */
function useStatus({ mode, no, date, stop, board, inside, shared, onStop }: { board?: string; shared?: boolean; mode: "train" | "flight"; no: string; date: string; stop?: string; inside?: any; onStop?: (code: string) => void }) {
  const s = useSession(mode, no, date, stop);
  const now = useNow(30000);
  trips.use();
  const here = React.useRef<HTMLLIElement>(null);
  const head = React.useRef<any>(null);
  const train = mode === "train";
  const trip = inside ? journeyById(inside.id) || inside : tripOnRun(mode, no, date, stop);
  const d = s.data;
  const top = () => inside || window.scrollTo({ top: 0, behavior: "smooth" });
  const pick = (code: string) => {
    const at = (c?: string) => d.stops.findIndex((x: any) => x.code === c);
    const name = d.stops[at(code)]?.name;
    if (trip && at(trip.from?.code) >= 0 && at(code) <= at(trip.from.code)) return void toast(`You board at ${trip.from.name}, so your stop comes after it.`);
    const was = trip ? stopOf(trip).code : stop;
    // A run you've saved: the pick is kept on that trip too, so it's there next time
    if (trip) updateJourney(trip.id, { stopOverride: code === trip.to.code ? null : { code, name: name || code } });
    onStop?.(code);
    toast(name ? `${name} is now your stop` : "Your stop is updated", was && was !== code ? { label: "Undo", run: () => pick(was) } : null);
    top();
  };
  const retold = (msg: string) => {
    const next = withTravellerReports(d, no, date);
    put("train", no, date, next);
    recordRun(no, date, next);
    forgetLive();
    s.reread();
    toast(msg);
    top();
  };
  const run = { mode, no, date, stop, board };
  const guide = d && train && !inside ? guideTrip(journeysForRun(no, date)) : null;
  const note = d ? (
    <>
      {guide ? <Row Icon={ArmchairIcon} tint="bg-train-soft text-train-foreground" title="Your coach, berth and platform" sub={[guide.coach, guide.seat, `boarding at ${guide.from.name}`].filter(Boolean).join(" · ")} onClick={() => openDetail(guide.id)} /> : null}
      <Fresh mode={mode} d={d} stop={stop} />
      {inside || shared ? null : <SaveRun run={run} d={d} />}
    </>
  ) : null;
  const view = (
    <>
      {d && shared && !inside ? <SharedTrip run={run} d={d} /> : null}
      {d ? <Day d={d} mode={mode} date={date} /> : null}
      {d && s.err ? <Stale err={s.err} again={s.retry} at={s.at} /> : null}
      {!d && s.err ? <Problem err={s.err} mode={mode} no={no} date={date} again={s.retry} timetable={s.timetable} /> : null}
      {!d && !s.err ? <Loading mode={mode} label={train ? no : flightNo(no)} /> : null}
      {d && train ? (
        <Train
          run={d}
          stop={stop}
          journey={trip}
          now={now}
          here={here}
          head={head}
          acts={{ pick, told: retold, untell: () => trip && (untellArrival(journeyById(trip.id) || trip), retold("Taken back. Waiting for the railway's report again.")) }}
          after={note}
        />
      ) : null}
      {d && !train ? <Flight f={d} journey={trip} now={now} head={head} after={note} /> : null}
      {d && train && !inside ? <p className="px-1 text-xs leading-relaxed text-muted-foreground">Small grey times are scheduled. Bold times are actual, or expected for stops ahead. Running data is crowd-sourced and can shift.</p> : null}
      {d && !inside ? <Button variant="link" className="self-center text-muted-foreground" onClick={openSources}>Sources and credits</Button> : null}
    </>
  );
  return { s, d, view, here, head, trip, run, now };
}

export function LiveInside({ j }: { j: any }) {
  const fl = isFlight(j);
  const { view, d } = useStatus({ mode: fl ? "flight" : "train", no: j.no, date: j.startDate, stop: fl ? undefined : stopOf(j).code, inside: j });
  if (d && !rightLeg(d, j)) return <p className="px-1 text-muted-foreground">{d.number} flies more than once that day. The live page is on {d.departure?.code} to {d.arrival?.code} now, so there's nothing to say about your leg yet.</p>;
  return <div className="flex flex-col gap-3">{view}</div>;
}

export function Status() {
  const r = useRoute();
  const mode = r.mode!;
  const no = r.no;
  const train = mode === "train";
  const { s, d, view, here, head, trip, run, now } = useStatus({ mode, no, date: r.date || today(), stop: r.stop, board: r.board, shared: r.shared, onStop: (code) => navigate({ m: mode, no, d: r.date, s: code, b: r.board || null, shared: r.shared ? "1" : null }, { replace: true, keepScroll: true }) });
  const jump = useAway(here, !!d);
  React.useEffect(() => {
    document.title = d ? `${(train ? `${no} ${d.name || ""}` : `${d.number} ${d.departure?.code}-${d.arrival?.code}`).trim()} · Track` : "Track";
  }, [d, train, no]);
  const pin = usePin();
  const pinned = samePin(pin, run);
  const island = React.useMemo(() => (d ? islandOf(run, d, trip) : null), [d, trip, run.stop, now]);
  React.useEffect(() => void (island && pinFrom(run, island)), [island]);
  const share = () => {
    const sh = withTrip(train ? (trainView(d, { stop: run.stop, journey: trip }) as any).share : flightShare(flightView(d, { journey: trip } as any)), run, trip);
    void send({
      picture: () => import("~/share-card.js").then((m: any) => m.renderShareImage(sh)),
      name: `${mode}-${no}`,
      title: document.title,
      text: sh.text,
      url: tripLink({ mode, no, date: run.date, stop: train ? run.stop || null : null, board: train ? run.board || (savedAs(run) as any)?.from?.code || null : null } as any),
      copied: "Link copied",
    });
  };
  const refresh = async () => (await s.refresh()) && toast("Updated just now");
  return (
    <Pushed
      wide
      title={train ? `Train ${no}` : flightNo(no)}
      sub={d ? (train ? d.name : `${d.departure.code} to ${d.arrival.code}`) : null}
      back={{ m: mode }}
      actions={
        <>
          {island ? <Button variant="ghost" size="icon" aria-pressed={pinned} aria-label={pinned ? "Unpin from the top" : "Pin to the top, even after closing the app"} onClick={() => togglePin(run, island)}><PinIcon className={cn("size-5", pinned && "fill-current text-link")} /></Button> : null}
          {d ? <Button variant="ghost" size="icon" aria-label="Share" onClick={share}><ShareIcon className="size-5" /></Button> : null}
          <Button variant="ghost" size="icon" aria-label="Refresh" aria-busy={s.busy} onClick={refresh}>
          <RefreshCwIcon className={cn("size-5", s.busy && "animate-spin")} />
          </Button>
        </>
      }
    >
      {view}
      {island ? <OwnIsland run={run} island={island} anchor={head} /> : null}
      <AnimatePresence>
        {jump ? (
          <motion.div initial={{ y: 24, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 24, opacity: 0 }} className="pointer-events-none fixed inset-x-0 bottom-[calc(var(--tabbar)+1.5rem+env(safe-area-inset-bottom))] z-30 flex justify-center lg:bottom-6">
            <Button className="pointer-events-auto shadow-lg" onClick={() => here.current?.scrollIntoView({ behavior: "smooth", block: "center" })}><LocateIcon />Jump to the train</Button>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </Pushed>
  );
}

/** Is it off the screen, once you've scrolled? */
function useAway(ref: React.RefObject<HTMLElement | null>, on: boolean) {
  const [away, set] = React.useState(false);
  React.useEffect(() => {
    if (!on) return set(false);
    const look = () => {
      const b = ref.current?.getBoundingClientRect();
      set(!!b && window.scrollY > 300 && (b.bottom < 60 || b.top > innerHeight - 80));
    };
    look();
    window.addEventListener("scroll", look, { passive: true });
    return () => window.removeEventListener("scroll", look);
  }, [on]);
  return away;
}

/** A day the live source doesn't cover: say this is the timetable, and when live starts. */
function Day({ d, mode, date }: { d: any; mode: string; date: string }) {
  const st = d.status || {};
  if (!st.past && !st.planned) return null;
  const train = mode === "train";
  return (
    <Alert className="rounded-2xl border-0 bg-secondary">
      <CalendarIcon />
      <AlertTitle className="line-clamp-none">{st.past ? longDate(date) : `Planned for ${longDate(date)}`}</AlertTitle>
      <AlertDescription>
        {st.record
          ? "From the flight's record: when it really left and arrived, with whatever else was reported that day."
          : st.past
            ? train ? "Live records go back 4 days, so this is the timetable for that day, not how it ran." : "No record of how it went, so this is the schedule for that day."
            : `This is the current timetable; live status, delays and ${train ? "platforms" : "gates"} start ${train ? "when the run starts" : "two days before the flight"}.`}
      </AlertDescription>
    </Alert>
  );
}

function Stale({ err, again, at }: { err: any; again: () => void; at: number }) {
  return (
    <Alert className="flex items-center gap-3 rounded-2xl border-0 bg-warning-soft text-warning-foreground">
      <WifiOffIcon className="size-5 shrink-0" />
      <div className="min-w-0 flex-1">
        <AlertTitle className="line-clamp-none">{err.code === "offline" ? "No connection on this phone" : "Couldn't refresh"}</AlertTitle>
        <AlertDescription className="text-warning-foreground">Showing the update from {ago(new Date(at).toISOString())}.</AlertDescription>
      </div>
      <Button size="sm" variant="outline" onClick={again}>Try again</Button>
    </Alert>
  );
}

/** How often this screen checks, and, behind "Why?", why it isn't every few seconds. */
function Fresh({ mode, d, stop }: { mode: string; d: any; stop?: string }) {
  if (d.status?.planned || d.status?.past) return null;
  let line: string | null = null;
  if (mode === "train") {
    const c: any = trainCadence(d, stop);
    line = c.ms ? `Checking ${c.text}` : null;
  } else if (d.status.phase === "air") {
    // Overdue and nothing heard: say that, not that the plane is being followed
    const due = Date.parse(d.arrival?.liveEta || d.arrival?.revised || d.arrival?.sched || "");
    const fresh = d.position?.source === "live" && Date.now() - Date.parse(d.position.at || 0) < 15 * 60000;
    line = !fresh && Number.isFinite(due) && Date.now() > due + 30 * 60000 ? "Checking every 5 min for a landing report" : "Following the plane. Its position and times update every 5 minutes";
  } else if (d.status.phase === "pre") {
    const c: any = flightCadence(d); // the same rule the screen refreshes by
    if (c.ms) line = `Flight details checked ${d.status.checkedAt ? ago(d.status.checkedAt) : "recently"}, ${c.text}`;
  } else if (d.status.phase === "landed") line = (flightArrival(d) as any).due ? "Landed. Its gate time is still an estimate" : "Landed. These details are final";
  if (!line) return null;
  return (
    <Collapsible className="px-1 text-[0.8125rem] text-muted-foreground">
      <CollapsibleTrigger className="tap flex items-start gap-1.5 text-left">
        <ClockIcon className="mt-0.5 size-3.5 shrink-0" />
        <span>{line}. <span className="font-semibold text-foreground underline decoration-border underline-offset-4">Why?</span></span>
      </CollapsibleTrigger>
      <CollapsibleContent className="overflow-hidden pt-2 data-[state=closed]:animate-collapsible-up data-[state=open]:animate-collapsible-down">
        {mode === "train"
          ? "Trains report in from stations every few minutes, so we check at a calm pace and more often as your stop gets close. Every check costs us a little, and keeping it gentle is how Track stays free, with no ads. Tap refresh at the top whenever you like."
          : "Each check of flight details costs us a little. So we look more often as departure nears, follow the plane for free while it flies, and check once more after landing for the belt. That's how Track stays free, with no ads, for everyone. Thank you for understanding."}
      </CollapsibleContent>
    </Collapsible>
  );
}
