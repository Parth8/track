import * as React from "react";
import { CalendarXIcon, InfoIcon, PlaneIcon, SignalIcon, TimerIcon, TrainFrontIcon, WifiOffIcon, type LucideIcon } from "lucide-react";
import { addDays, clock, dayLabel, flightNo, IST, longDate } from "~/util.js";
import { flightTrips, isFlight, journeysForRun } from "~/journeys.js";
import { pickRange } from "~/dates.js";
import { Button } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { navigate, today, type Mode } from "@/lib/router";

type Act = { label: string; run: () => void };
type Told = { Icon: LucideIcon; title: string; body: string; acts?: (Act | null)[]; retry?: boolean };

/** Every way a lookup can fail, in plain words, with what to do next. */
function tell(err: any, mode: Mode, no: string, date: string, again: () => void, timetable: () => void): Told {
  const train = mode === "train";
  const [min, max] = pickRange(today()) as [string, string];
  const when = longDate(date);
  const edit = { label: "Edit number or date", run: () => navigate({ m: mode }) };
  const now = { label: "Try again now", run: again };
  const trains = { label: "Track a train instead", run: () => navigate({ m: "train" }) };
  const go = (d: string) => ({ label: train ? `Try the run that started ${dayLabel(`${d}T12:00:00+05:30`)}` : `Try ${dayLabel(`${d}T12:00:00+05:30`)}`, run: () => navigate({ m: mode, no, d }) });
  // With no live data, a trip you saved on this run still knows its timetable: say it
  const t: any = (train ? journeysForRun(no, date) : flightTrips(no, date))[0];
  const saved = t ? ` ${t.for ? `${t.for}'s` : "Your"} saved trip: ${t.from.name} ${clock(t.dep, (isFlight(t) && t.depTz) || IST)} to ${t.to.name} ${clock(t.arr, (isFlight(t) && t.arrTz) || IST)}, by the timetable.` : "";
  const prev = addDays(date, -1);
  const next = addDays(date, 1);
  switch (err?.code) {
    case "too_old":
      return { Icon: CalendarXIcon, title: `${when}${date.slice(0, 4) !== today().slice(0, 4) ? ` ${date.slice(0, 4)}` : ""} is too old to fetch`, body: train ? "Trains are kept for 3 days after they run, so how this one ran isn't available any more." : "Flights are kept for about a year, so how this one went isn't available any more.", acts: [{ label: train ? "Show its usual timetable" : "Show its usual schedule", run: timetable }, edit] };
    case "offline":
      return { Icon: WifiOffIcon, title: "No connection on this phone", body: `This page loads by itself the moment you're back online.${saved}`, acts: [now] };
    case "not_found":
      return train
        ? { Icon: TrainFrontIcon, title: `No run of train ${no} on ${when}`, body: "It may not run that day, or the number has a typo. Long-distance trains often start the day before you board.", acts: [prev >= min ? go(prev) : null, edit] }
        : { Icon: PlaneIcon, title: `No ${flightNo(no)} on ${when}`, body: "Check the date. It's the departure date, in local time at the airport the flight leaves from.", acts: [prev >= min ? go(prev) : null, next <= max ? go(next) : null, edit] };
    case "invalid_train":
    case "invalid_flight":
    case "invalid_date":
    case "date_out_of_range":
      return { Icon: InfoIcon, title: "That doesn't look quite right", body: err.message, acts: [edit] };
    case "rate_limited":
      return { Icon: TimerIcon, title: "That's a lot of checking", body: "You've refreshed quite a bit in the last minute. Track tries again by itself.", retry: true, acts: [edit] };
    case "quota_exhausted":
      return { Icon: PlaneIcon, title: "Flight lookups are out for this month", body: "Flights run on a free data plan with a monthly limit, and it's used up. It resets at the start of next month. Trains aren't affected.", acts: [trains] };
    case "flights_resting":
      return { Icon: TimerIcon, title: "Flight lookups are resting for today", body: "Flights run on a small free data plan, shared out day by day. Flights someone already checked still show, and new ones are back tomorrow. Trains aren't affected.", acts: [trains, edit] };
    case "visitor_limit":
      return { Icon: TimerIcon, title: "That's plenty of new flights for today", body: err.message, acts: [edit] };
    case "flights_not_configured":
      return { Icon: PlaneIcon, title: "Flights are almost ready", body: "Flight tracking isn't switched on for this site yet. Train tracking works right now.", acts: [trains] };
    case "forbidden":
    case "not_configured":
      return { Icon: InfoIcon, title: "This page can't reach live data", body: "The site isn't connected to its data service yet. If this is your site, check ALLOWED_ORIGINS in the Worker settings." };
    // The phone couldn't reach Track at all: not the railway's fault, so don't say it is
    case "network":
      return { Icon: WifiOffIcon, title: navigator.onLine === false ? "No connection on this phone" : "Couldn't reach live data", body: `Track's live data couldn't be reached from this phone.${saved}`, retry: true, acts: [now, edit] };
    case "timeout":
      return { Icon: SignalIcon, title: "The connection is too slow right now", body: `Live status didn't arrive in time on this connection.${saved}`, retry: true, acts: [now, edit] };
    case "bad_reply":
      return { Icon: SignalIcon, title: "Live data came back incomplete", body: `The reply was cut short or missing parts, so there's nothing reliable to show yet.${saved}`, retry: true, acts: [now, edit] };
    case "upstream_unavailable":
      return { Icon: SignalIcon, title: "Live data is taking a moment", body: train ? "The railway feeds didn't answer in time. It happens at busy hours and usually clears within a minute." : "The flight data service didn't answer in time. It usually clears within a minute.", retry: true, acts: [now, edit] };
    default:
      return { Icon: InfoIcon, title: "Something went wrong", body: "There was an unexpected problem on Track's side. Trying again usually fixes it.", retry: true, acts: [now, edit] };
  }
}

export function Problem({ err, mode, no, date, again, timetable }: { err: any; mode: Mode; no: string; date: string; again: () => void; timetable: () => void }) {
  const t = tell(err, mode, no, date, again, timetable);
  const [left, set] = React.useState(60);
  React.useEffect(() => {
    if (!t.retry) return;
    const end = Date.now() + 60000;
    const tick = setInterval(() => {
      const s = Math.ceil((end - Date.now()) / 1000);
      if (s > 0) return set(s);
      clearInterval(tick);
      again();
    }, 1000);
    return () => clearInterval(tick);
  }, [err]);
  const acts = (t.acts || []).filter(Boolean) as Act[];
  return (
    <Empty role="alert" className="rounded-3xl bg-card py-12">
      <EmptyHeader>
        <EmptyMedia variant="icon" className="size-16 rounded-3xl bg-primary/10 text-primary [&_svg:not([class*='size-'])]:size-8"><t.Icon /></EmptyMedia>
        <EmptyTitle className="text-xl font-bold">{t.title}</EmptyTitle>
        <EmptyDescription className="text-base">{t.body}</EmptyDescription>
        {t.retry ? <p className="tn text-sm text-muted-foreground" aria-live="off">Trying again in {left}s</p> : null}
      </EmptyHeader>
      <EmptyContent>{acts.map((a, i) => <Button key={a.label} variant={i ? "secondary" : "default"} className="w-full" onClick={a.run}>{a.label}</Button>)}</EmptyContent>
    </Empty>
  );
}
