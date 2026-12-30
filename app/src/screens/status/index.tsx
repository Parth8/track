import * as React from "react";
import { CalendarIcon, ClockIcon, LocateIcon, RefreshCwIcon, WifiOffIcon } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { ago, flightArrival, flightNo, longDate } from "~/util.js";
import { flightCadence } from "~/cadence.js";
import { flightTrips, isFlight, isPast, stopOf, journeyById, journeysForRun, recordRun, updateJourney } from "~/journeys.js";
import { put } from "~/live.js";
import { forgetLive } from "~/know.js";
import { untellArrival, withTravellerReports } from "~/run-end.js";
import { trainCadence } from "~/train-view.js";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Pushed } from "@/components/app/screen";
import { toast } from "@/components/app/toast";
import { navigate, today, useRoute } from "@/lib/router";
import { trips, useNow } from "@/lib/store";
import { cn } from "@/lib/utils";
import { Loading } from "./loader";
import { Problem } from "./problem";
import { Flight } from "./flight";
import { Train } from "./train";
import { useSession } from "./use-session";

/** The trip you saved on this train, if any. One that has just ended still counts: it may be waiting for you to say how it went. */
const savedOn = (no: string, date: string): any => {
  const list = journeysForRun(no, date);
  return list.find((x: any) => !isPast(x)) || list[0] || null;
};

/** A run, live: on its own page, or opened inside a saved trip's sheet (`inside`). */
function useStatus({ mode, no, date, stop, inside, onStop }: { mode: "train" | "flight"; no: string; date: string; stop?: string; inside?: any; onStop?: (code: string) => void }) {
  const s = useSession(mode, no, date, stop);
  const now = useNow(30000);
  trips.use();
  const here = React.useRef<HTMLLIElement>(null);
  const train = mode === "train";
  const trip = inside ? journeyById(inside.id) || inside : train ? savedOn(no, date) : flightTrips(no, date)[0] || null;
  const d = s.data;
  const top = () => inside || window.scrollTo({ top: 0, behavior: "smooth" });
  const pick = (code: string) => {
    const name = d.stops.find((x: any) => x.code === code)?.name;
    // A run you've saved: the pick is kept on that trip too, so it's there next time
    if (trip) updateJourney(trip.id, { stopOverride: code === trip.to.code ? null : { code, name: name || code } });
    onStop?.(code);
    toast(name ? `${name} is now your stop` : "Your stop is updated");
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
  const note = d ? <Fresh mode={mode} d={d} stop={stop} /> : null;
  const view = (
    <>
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
          acts={{ pick, told: retold, untell: () => trip && (untellArrival(journeyById(trip.id) || trip), retold("Taken back. Waiting for the railway's report again.")) }}
          after={note}
        />
      ) : null}
      {d && !train ? <Flight f={d} journey={trip} now={now} after={note} /> : null}
    </>
  );
  return { s, d, view, here };
}

export function LiveInside({ j }: { j: any }) {
  const fl = isFlight(j);
  const { view } = useStatus({ mode: fl ? "flight" : "train", no: j.no, date: j.startDate, stop: fl ? undefined : stopOf(j).code, inside: j });
  return <div className="flex flex-col gap-3">{view}</div>;
}

export function Status() {
  const r = useRoute();
  const mode = r.mode!;
  const no = r.no;
  const train = mode === "train";
  const { s, d, view, here } = useStatus({ mode, no, date: r.date || today(), stop: r.stop, onStop: (code) => navigate({ m: mode, no, d: r.date, s: code, b: r.board || null }, { replace: true, keepScroll: true }) });
  const jump = useAway(here, !!d);
  React.useEffect(() => {
    document.title = d ? `${(train ? `${no} ${d.name || ""}` : `${d.number} ${d.departure?.code}-${d.arrival?.code}`).trim()} · Track` : "Track";
  }, [d, train, no]);
  const refresh = async () => (await s.refresh()) && toast("Updated just now");
  return (
    <Pushed
      wide
      title={train ? `Train ${no}` : flightNo(no)}
      sub={d ? (train ? d.name : `${d.departure.code} to ${d.arrival.code}`) : null}
      back={{ m: mode }}
      actions={
        <Button variant="ghost" size="icon" aria-label="Refresh" aria-busy={s.busy} onClick={refresh}>
          <RefreshCwIcon className={cn("size-5", s.busy && "animate-spin")} />
        </Button>
      }
    >
      {view}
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
            ? train ? "Live records go back 3 days, so this is the timetable for that day, not how it ran." : "No record of how it went, so this is the schedule for that day."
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
