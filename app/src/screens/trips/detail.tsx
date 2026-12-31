import * as React from "react";
import { ArmchairIcon, CalendarPlusIcon, ChevronRightIcon, ClockIcon, CopyIcon, ExternalLinkIcon, GlobeIcon, PencilIcon, PlaneIcon, ShareIcon, TicketIcon, TrainFrontIcon, Trash2Icon } from "lucide-react";
import { ago, clock, dateKey, dayShift, duration, flightNo, fmtMin, LATE_FROM, delayChip, delayTone, tzOffset } from "~/util.js";
import { catchUpFlight } from "~/catch-up.js";
import { boardDay, bookingDue, calledOff, isFlight, isLiveNow, isPast, isTrackable, journeyById, journeyIcs, removeJourney, stopOf, tripStage } from "~/journeys.js";
import { describeChange, heldStatus } from "~/know.js";
import { passesFor } from "~/passes.js";
import { checkBooking, CLASS_NAMES, daysToGo, endOf, planArr, latest, realChanges, recordOf, resultChip, shortDay, timesNote, tripMin, tripNumber, tripTitle, tzFrom, tzTo, withYear } from "~/trips.js";
import { zoneLong, zoneName } from "~/zones.js";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Item, ItemContent, ItemDescription, ItemMedia, ItemTitle } from "@/components/ui/item";
import { Skeleton } from "@/components/ui/skeleton";
import { Face, Panel, SectionTitle, Time, toneInk } from "@/components/app/bits";
import { AirlineLogo } from "@/components/app/marks";
import { present } from "@/components/app/present";
import { toast } from "@/components/app/toast";
import { saveFile, shareTrip } from "@/lib/share";
import { openAddPass, openEdit, openWallet, openZones } from "@/lib/sheets";
import { lives, passes as passList, trips, useNow } from "@/lib/store";
import { cn } from "@/lib/utils";
import { BookingStatus } from "./booking";
import { badge } from "./index";
import { Know } from "./know";
import { TripWindow } from "./window";
import { Platform } from "./platform";
import { Story } from "./story";

const Live = React.lazy(() => import("../status").then((m) => ({ default: m.LiveInside })));
const checking = new Set<string>();

/** A saved trip: is it on time, where and when, the booking, and what to know before you go. */
export function openDetail(id: string) {
  const j: any = journeyById(id);
  if (!j) return;
  present({ title: tripTitle(j), wide: true, body: (close) => <Detail id={id} close={close} /> });
}

function Detail({ id, close }: { id: string; close: () => void }) {
  trips.use();
  lives.use();
  useNow(60000);
  const kept = React.useRef<any>(null);
  const j: any = journeyById(id) || kept.current;
  kept.current = j;
  const fl = isFlight(j);
  const past = isPast(j);
  React.useEffect(() => {
    if (fl && past) catchUpFlight(j); // not open when it landed? How it went is fetched now
    if (fl || !bookingDue(j) || checking.has(id)) return;
    checking.add(id); // a linked booking that's due a look is checked quietly while you read
    checkBooking(j).then((news: any) => news && toast(news)).catch(() => {}).finally(() => checking.delete(id));
  }, [id]);
  const d = daysToGo(j);
  const held: any = past ? null : heldStatus(j)?.chip;
  const gone = calledOff(j) || held?.text === "Cancelled";
  const result: any = gone ? { cls: "bad", text: "Cancelled" } : past ? resultChip(j.result) : null;
  const when = [withYear(boardDay(j)), past || d <= 0 ? null : d === 1 ? "tomorrow" : `in ${d} days`].filter(Boolean).join(", ");
  const changes: any[] = realChanges(j).reverse().slice(0, 8);
  return (
    <div className="-mx-1 flex flex-col gap-4 px-1 pt-1">
      <header className="flex flex-wrap items-center gap-x-3 gap-y-2">
        {fl ? <AirlineLogo no={j.no} day={j.startDate} className="size-10" /> : <span className="grid size-10 place-items-center rounded-xl bg-train-soft text-train-foreground"><TrainFrontIcon className="size-5" /></span>}
        <div className="min-w-0 flex-1 leading-snug"><b className="tn block truncate font-semibold">{tripNumber(j)}</b><span className="tn text-sm text-muted-foreground">{when}</span></div>
        {result ? <Badge variant={badge(result.cls)}>{result.text}</Badge> : null}
      </header>
      {j.for ? <p className="flex items-center gap-2 text-sm"><Face name={j.for} className="size-7" />{j.for}'s trip</p> : null}
      {past ? null : isTrackable(j) ? <LiveFold j={j} /> : <p className="flex items-center gap-2 text-sm text-muted-foreground"><ClockIcon className="size-4" />{opens(j)}</p>}
      <Ends j={j} />
      {timesNote(j) ? <p className="px-1 text-sm text-muted-foreground">{timesNote(j)}</p> : null}
      {past ? <Story j={j} /> : null}
      {fl ? <Passes j={j} past={past} /> : past ? null : <Platform j={j} />}
      <Booking j={j} past={past} close={close} />
      {fl && !past ? <Manage j={j} /> : null}
      {changes.length ? (
        <section aria-label="What changed" className="flex flex-col gap-3">
          <SectionTitle>What changed</SectionTitle>
          <Panel><ol className="flex flex-col gap-3">{changes.map((c, i) => <li key={i} className="flex items-baseline gap-3 text-[0.9375rem]"><i aria-hidden className="size-2 shrink-0 rounded-full bg-primary" /><span className="flex-1">{describeChange(c, j)}</span><small className="text-[0.8125rem] text-muted-foreground">{ago(c.at)}</small></li>)}</ol></Panel>
        </section>
      ) : null}
      {past ? null : <TripWindow j={j} />}
      {past ? null : <Know j={j} />}
      <Actions j={j} past={past} close={close} />
    </div>
  );
}

/** When live status starts, for a trip it hasn't opened for yet. */
const opens = (j: any) => (tripStage(j) === "onway" ? "On its way now." : isFlight(j) ? "Live status opens a week before." : `Live status opens ${j.startDate === boardDay(j) ? "on the day" : `on ${shortDay(j.startDate)}, when its run starts`}.`);

const open = new Set<string>(); // trips whose live status you've opened: still open next time
function LiveFold({ j }: { j: any }) {
  const [on, set] = React.useState(open.has(j.id));
  const fl = isFlight(j);
  const onway = tripStage(j) === "onway";
  const whose = j.for ? `${j.for}'s` : onway ? "your" : "Your";
  const sub = calledOff(j) ? "What the live page says about it now" : fl ? (daysToGo(j) > 2 ? "Schedule only for now. Gates and delays show from two days before." : onway ? "On its way now · gate, delays and your plane" : "Gate, delays and your plane") : `${onway ? "On its way now · " : ""}${whose} stop: ${stopOf(j).name}`;
  const I = fl ? PlaneIcon : TrainFrontIcon;
  return (
    <Collapsible open={on} onOpenChange={(o) => (set(o), o ? open.add(j.id) : open.delete(j.id))}>
      <CollapsibleTrigger className="group/l press flex w-full items-center gap-3 rounded-3xl rails bg-primary p-4 pb-5 text-left text-primary-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
        <span className="relative grid size-11 shrink-0 place-items-center rounded-2xl bg-primary-foreground/15"><I className="size-5" />{isLiveNow(j) ? <i aria-hidden className="absolute -top-0.5 -right-0.5 size-3 animate-pulse rounded-full bg-success ring-2 ring-primary" /> : null}</span>
        <span className="min-w-0 flex-1 leading-snug"><b className="block font-semibold">Live status</b><span className="block text-sm opacity-90">{sub}</span></span>
        <ChevronRightIcon aria-hidden className="size-5 shrink-0 transition-transform duration-300 group-data-[state=open]/l:rotate-90" />
      </CollapsibleTrigger>
      <CollapsibleContent className="overflow-hidden data-[state=closed]:animate-collapsible-up data-[state=open]:animate-collapsible-down">
        <div className="pt-3"><React.Suspense fallback={<Skeleton className="h-60 rounded-3xl" />}><Live j={j} /></React.Suspense></div>
      </CollapsibleContent>
    </Collapsible>
  );
}

/** Where and when it leaves and gets in: the latest times, or for a past trip what really happened. */
function Ends({ j }: { j: any }) {
  const fl = isFlight(j);
  const bd = boardDay(j);
  const r: any = recordOf(j);
  const held: any = latest(j); // first, as on the card: a trip's own record is only final once it's complete
  const [a, b] = [tzFrom(j), tzTo(j)];
  const arrives = new Date(held?.arr || (planArr(j) || j.dep));
  const oneZone = tzOffset(a, arrives) === tzOffset(b, arrives);
  const places = [{ tz: a, city: j.from.name, role: "Departure" }, { tz: b, city: endOf(j).name, role: "Arrival" }];
  const zone = (iso: string, tz: string, city: string) => <button type="button" aria-label={`${zoneName(iso, tz)}, ${zoneLong(iso, tz)}. See this time in other places`} onClick={() => openZones({ iso, tz, city, places })} className="tap press inline-flex items-center gap-1 rounded-full bg-secondary px-2 py-0.5 text-xs font-semibold"><GlobeIcon className="size-3" />{zoneName(iso, tz)}</button>;
  const end = (from: boolean) => {
    const place = from ? j.from : endOf(j);
    const tz = from ? a : b;
    const plan = from ? j.dep : planArr(j) || "";
    const now = (from ? held?.dep : held?.arr) || null;
    const actual = now ? null : (from ? r?.depActual : r?.arrActual) || null;
    const late: number | null = actual ? (from ? r.depDelay : r.arrDelay) : now && Number.isFinite(Date.parse(plan)) ? Math.round((Date.parse(now) - Date.parse(plan)) / 60000) : null;
    const soft = !!now && (from ? held.depSoft : held.arrSoft) && Math.abs(late ?? 0) >= 1;
    const at = j.noTimes && !actual ? null : actual || now || (Number.isFinite(Date.parse(plan)) ? plan : null);
    const pf = r ? (from ? r.fromPf : r.toPf) : from && j.booking?.platform ? `${j.booking.platform} (tentative)` : null;
    const did = fl ? (from ? "Leaves the gate" : "Reaches the gate") : from ? "Board" : stopOf(j) !== j.to ? `Get off · your ticket is to ${j.to.name}` : "Get off";
    const sub = at || pf ? [r ? null : did, pf ? `PF ${pf}` : null].filter(Boolean).join(" · ") : "";
    const off = Number.isFinite(late) && Math.abs(late!) >= LATE_FROM;
    return (
      <div className="relative flex items-start gap-3 pl-7">
        <i aria-hidden className={cn("absolute top-1.5 left-0 z-10 size-3.5 rounded-full border-[3px] bg-card", fl ? "border-flight" : "border-train")} />
        <div className="min-w-0 flex-1 leading-snug">
          <p className="font-semibold">{place.name} {place.code && place.code !== place.name ? <span className="tn text-sm font-medium text-muted-foreground">{place.code}</span> : null}</p>
          {sub ? <p className="text-[0.8125rem] text-muted-foreground">{sub}</p> : null}
          {from && !actual && !late && j.fromArr && j.fromArr !== j.dep ? <p className="tn text-[0.8125rem] text-muted-foreground">Arrives {clock(j.fromArr)}, {Math.round((Date.parse(j.dep) - Date.parse(j.fromArr)) / 60000)} min halt</p> : null}
          {at && fl && !oneZone ? <p className="mt-1">{zone(at, tz, place.name)}</p> : null}
        </div>
        {at ? (
          <div className="shrink-0 text-right leading-snug">
            <Time iso={at} tz={tz} approx={soft} shift={dayShift(at, bd, tz)} className="block text-xl leading-tight font-bold tracking-tight" />
            <small className="block text-[0.8125rem] text-muted-foreground">{shortDay(dateKey(at, tz))}</small>
            {off ? <small className="tn block text-[0.8125rem]"><s aria-label={`Planned ${clock(plan, tz)}`} className="text-muted-foreground">{clock(plan, tz)}</s> <span className={toneInk[delayTone(late) || ""]}>{(delayChip(late) as any)?.text}</span></small> : null}
          </div>
        ) : null}
      </div>
    );
  };
  const span = Date.parse(held?.arr || r?.arrActual || j.arr) - Date.parse(held?.dep || r?.depActual || j.dep);
  const ms = !j.noTimes && span > 0 ? span : tripMin(j) > 0 ? tripMin(j) * 60000 : null;
  const facts = r?.travelMin > 0 ? "" : [ms ? duration(ms) : null, fl && j.km ? `${Math.round(j.km).toLocaleString("en-US")} km` : null].filter(Boolean).join(" · ");
  return (
    <Panel className="gap-0">
      <div className="relative before:absolute before:top-3 before:bottom-0 before:left-[6px] before:w-0.5 before:bg-border">{end(true)}<div className="tn flex min-h-9 items-center gap-2 py-2 pl-7 text-[0.8125rem] text-muted-foreground">{facts}{fl && oneZone && !j.noTimes ? zone(held?.dep || j.dep, a, j.from.name) : null}</div></div>
      <div className="relative before:absolute before:top-0 before:left-[6px] before:h-2 before:w-0.5 before:bg-border">{end(false)}</div>
    </Panel>
  );
}

/** Boarding passes for this flight, or a way to add one. A past trip with none says nothing. */
function Passes({ j, past }: { j: any; past: boolean }) {
  passList.use();
  const n = passList.use();
  const [list, set] = React.useState<any[] | null>(null);
  React.useEffect(() => void passesFor(j.no, j.startDate).then(set as any), [j.no, j.startDate, n]);
  if (!list || (past && !list.length)) return null;
  return (
    <section aria-label="Boarding pass" className="flex flex-col gap-3">
      <SectionTitle>Boarding pass</SectionTitle>
      {list.map((p) => (
        <button key={p.id} type="button" onClick={() => openWallet({ flight: j.no, date: j.startDate, startId: p.id })} className="press flex items-center gap-4 rounded-3xl bg-card p-4 text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
          {p.img ? <img src={p.img} alt="" className="size-14 rounded-xl bg-white object-contain p-1.5" /> : <span className="grid size-14 place-items-center rounded-xl bg-flight-soft text-flight-foreground"><TicketIcon className="size-6" /></span>}
          <span className="min-w-0 flex-1 leading-snug"><b className="block truncate font-semibold">{p.name}</b><span className="tn block text-sm text-muted-foreground">{[p.seat ? `Seat ${p.seat}` : null, p.seq ? `Seq ${p.seq}` : null, p.from && p.to ? `${p.from} to ${p.to}` : null].filter(Boolean).join(" · ")}</span></span>
          <ChevronRightIcon aria-hidden className="size-5 text-muted-foreground" />
        </button>
      ))}
      <Button variant="secondary" size="lg" className="bg-card" onClick={() => openAddPass({ trip: j })}><TicketIcon />{list.length ? "Add another passenger's pass" : "Add boarding pass"}</Button>
    </section>
  );
}

const Line = ({ label, children, note }: { label: string; children: React.ReactNode; note?: React.ReactNode }) => (children ? <div className="flex items-start justify-between gap-4 py-2.5 first:pt-0 last:pb-0"><dt className="shrink-0 text-muted-foreground">{label}</dt><dd className="tn min-w-0 text-right font-medium">{children}{note ? <small className="block text-[0.8125rem] font-normal text-muted-foreground">{note}</small> : null}</dd></div> : null);

/** A PNR or a booking code, a tap to copy. */
function Copy({ text, what, shown = text }: { text: string; what: string; shown?: string }) {
  const copy = () => navigator.clipboard.writeText(text).then(() => toast(`${what} copied`), () => toast(`Couldn't copy the ${what === "PNR" ? what : what.toLowerCase()}`));
  return <button type="button" onClick={copy} aria-label={`Copy ${what} ${text.split("").join(" ")}`} className="tap press inline-flex items-center gap-1.5 rounded-full bg-secondary px-3 py-1 font-semibold">{shown}<CopyIcon className="size-3.5" /></button>;
}

/** What's saved of the booking. Only what's there; nothing at all is one button to add it. */
function Booking({ j, past, close }: { j: any; past: boolean; close: () => void }) {
  const fl = isFlight(j);
  const r = j.result;
  const ran = past && !!(r?.depActual || r?.arrActual);
  const guide = !fl && !past && !!(j.coach || j.booking?.platform || j.booking?.passengers?.some((p: any) => p.coach && p.berth)); // the platform tiles say coach and berth
  const diff = ran && r.travelMin != null && r.schedMin != null ? r.travelMin - r.schedMin : null;
  const far = ran ? r.km || j.km : null;
  const hasRows = fl ? j.bookingCode || j.seat || (!past && j.aircraft) || j.notes : j.cls || (!guide && (j.coach || j.seat)) || j.pnr || j.notes;
  const hasFacts = ran && (r.travelMin > 0 || far);
  const status = !fl && (j.booking || (j.pnr && !past));
  if (!hasRows && !status && !hasFacts) return past || guide ? null : <Button variant="secondary" size="lg" className="bg-card" onClick={() => (close(), openEdit(j.id))}><ArmchairIcon />Add seat and booking</Button>;
  return (
    <section className="flex flex-col gap-3">
      <SectionTitle>{past ? "Trip details" : j.for ? `${j.for}'s booking` : "Your booking"}</SectionTitle>
      {status ? <Panel><BookingStatus j={j} /></Panel> : null}
      {hasRows || hasFacts ? (
        <Panel>
          <dl className="divide-y text-[0.9375rem]">
            {hasFacts && r.travelMin > 0 ? <Line label={fl ? "Gate to gate" : "On board"} note={diff == null ? null : Math.abs(diff) < LATE_FROM ? "as planned" : `${fmtMin(diff)} ${diff > 0 ? "longer" : "shorter"} than the ${duration(r.schedMin * 60000)} planned`}>{duration(r.travelMin * 60000)}</Line> : null}
            {far ? <Line label="Distance" note={!fl && r.km && r.travelMin ? `${Math.round((r.km / r.travelMin) * 60)} km/h on average` : null}>{Math.round(far).toLocaleString("en-US")} km</Line> : null}
            {fl && j.bookingCode ? <Line label="Booking code"><Copy text={j.bookingCode} what="Booking code" /></Line> : null}
            {fl ? <Line label="Seat">{j.seat}</Line> : <Line label="Class" note={(CLASS_NAMES as any)[j.cls]}>{j.cls}</Line>}
            {fl && !past ? <Line label="Aircraft">{j.aircraft}</Line> : null}
            {!fl && !guide ? <Line label="Coach and seat">{[j.coach, j.seat].filter(Boolean).join(" · ")}</Line> : null}
            {!fl && j.pnr ? <Line label="PNR"><Copy text={j.pnr} what="PNR" shown={j.pnr.replace(/(\d{3})(\d{3})(\d{4})/, "$1 $2 $3")} /></Line> : null}
            <Line label="Notes">{j.notes}</Line>
          </dl>
        </Panel>
      ) : null}
    </section>
  );
}

/**
 * Airlines don't publish booking status anywhere free: each shows it on its own site, behind your
 * booking code and surname. So this copies your code and opens that page: directly for the airlines
 * whose page we've checked, else a search that lands on it.
 */
const MANAGE: Record<string, string> = { QP: "https://www.akasaair.com/manage-booking", IX: "https://www.airindiaexpress.com/manage-booking", BA: "https://www.britishairways.com/travel/managebooking/public/en_gb" };
function Manage({ j }: { j: any }) {
  const airline = j.name || "";
  const site = airline || "the airline";
  const [said, say] = React.useState<string | null>(null);
  const copy = () => j.bookingCode && (navigator.clipboard?.writeText(j.bookingCode) || Promise.reject()).then(() => say(`Copied ${j.bookingCode}. Paste it on ${site}'s page.`), () => say(`Couldn't copy. The booking code is ${j.bookingCode}.`));
  return (
    <Item asChild className="press rounded-3xl bg-card p-4">
      <a href={MANAGE[j.no.slice(0, 2)] || `https://www.google.com/search?q=${encodeURIComponent(`${airline || flightNo(j.no)} manage booking`)}`} target="_blank" rel="noopener noreferrer" onClick={copy}>
        <ItemMedia variant="icon" className="size-11 rounded-2xl border-0 bg-flight-soft text-flight-foreground"><TicketIcon className="size-5" /></ItemMedia>
        <ItemContent><ItemTitle className="text-base">{j.for ? `${j.for}'s` : "Your"} booking on {site}'s site</ItemTitle><ItemDescription className="line-clamp-none">{said || (j.bookingCode ? `Copies ${j.bookingCode} to paste in. Seats, bags and check-in are there; airlines don't share booking status anywhere else.` : "Check-in, seats and bags. Add your booking code to have it ready to paste.")}</ItemDescription></ItemContent>
        <ExternalLinkIcon aria-hidden className="size-4 text-muted-foreground" />
      </a>
    </Item>
  );
}

function Actions({ j, past, close }: { j: any; past: boolean; close: () => void }) {
  const fl = isFlight(j);
  const ics = () => {
    const link = new URL(fl ? `?m=flight&no=${j.no}&d=${j.startDate}` : `?m=train&no=${j.no}&d=${j.startDate}&s=${stopOf(j).code}`, location.href).href;
    saveFile(new Blob([journeyIcs(j, link)], { type: "text/calendar" }), `${fl ? "flight" : "train"}-${j.no}-${boardDay(j)}.ics`);
    toast("Calendar event ready, with a reminder 3 hours before");
  };
  const remove = () => {
    const undo = removeJourney(j.id) as (() => void) | null | undefined;
    if (undo === undefined) return; // gone already: a second press
    if (!undo) return toast("Couldn't delete it: this phone's storage refused the change.");
    close();
    toast(`Deleted ${flightNo(j.no)} on ${shortDay(boardDay(j))}`, { label: "Undo", run: undo });
  };
  const act = (I: any, text: string, run: () => void) => <Button variant="secondary" size="lg" className="bg-card px-3! max-[23.5rem]:text-[0.9375rem]" onClick={run}><I />{text}</Button>;
  return (
    <div className="grid grid-cols-2 gap-2 pt-2">
      {act(ShareIcon, "Share trip", () => void shareTrip(j))}
      {past ? null : act(CalendarPlusIcon, "Add to calendar", ics)}
      {act(PencilIcon, "Edit details", () => (close(), openEdit(j.id)))}
      <Button variant="ghost" size="lg" className={cn("text-destructive", past && "col-span-2")} onClick={remove}><Trash2Icon />Delete trip</Button>
    </div>
  );
}
