import * as React from "react";
import { FileSpreadsheetIcon, ArmchairIcon, LinkIcon, PlaneIcon, PlusIcon, ScanLineIcon, TrainFrontIcon, Trash2Icon } from "lucide-react";
import { AnimatePresence, animate, motion, useMotionValue, useTransform } from "motion/react";
import { clock, dayShift, dtf, duration, longDate } from "~/util.js";
import { bookingChip, boardDay, calledOff, connection, isFlight, isPast, pastStats, removeJourney, tripStage } from "~/journeys.js";
import { checkDueBookings, endOf, latest, recordOf, resultChip, seatText, shortDay, planArr, tripMin, tripNumber, tripTitle, tzFrom, tzTo, whenChip } from "~/trips.js";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Face, Panel, Time } from "@/components/app/bits";
import { AirlineLogo } from "@/components/app/marks";
import { Blank } from "@/components/app/blank";
import { Page } from "@/components/app/screen";
import { Pills, Segments } from "@/components/app/segments";
import { toast } from "@/components/app/toast";
import { openAdd, openAddPass, openDetail } from "@/lib/sheets";
import { lives, useNow, useTrips } from "@/lib/store";
import { cn } from "@/lib/utils";
import { Row } from "../today/cards";
import { chooseTrips } from "./bring";

type Filter = "upcoming" | "past" | "all";
let was: { filter: Filter; whose: string; most?: number } = { filter: "upcoming", whose: "*" }; // as you left it, for this visit

const NONE: Record<Filter, [string, string]> = {
  upcoming: ["No upcoming trips", "Add your next train or flight to keep its date, seat and booking in one place, a tap away from live status."],
  past: ["No past trips yet", "Once a trip is over it moves here, with how it actually went: when you left, when you arrived, and the delay."],
  all: ["No trips yet", "Add a train or a flight to keep its date, seat and booking in one place."],
};
/** The chip colours the engine names, as this app's badges. */
export const badge = (cls?: string) => (({ quiet: "info", "accent live": "accent", warn: "late" }) as Record<string, any>)[cls || ""] || cls || "info";

export function Trips() {
  const [filter, setFilter] = React.useState<Filter>(was.filter);
  const [whose, setWhose] = React.useState(was.whose); // "*" everyone, "" yours, or a name
  Object.assign(was, { filter, whose });
  const all: any[] = useTrips("all");
  lives.use(); // a new copy of a trip's run, wherever it was asked for: the list says the same at once
  const now = useNow(60000);
  React.useEffect(() => void checkDueBookings(toast), []);

  const names = [...new Map(all.filter((j) => j.for).map((j) => [j.for.toLowerCase(), j.for as string])).values()];
  const who = whose === "*" || whose === "" || names.some((n) => n.toLowerCase() === whose.toLowerCase()) ? whose : "*";
  const theirs = (j: any) => who === "*" || (who === "" ? !j.for : (j.for || "").toLowerCase() === who.toLowerCase());
  // Read and sorted once for the three lists, not once for each number on the page
  const by = React.useMemo(() => {
    const [upcoming, past] = [[] as any[], [] as any[]];
    for (const j of all) if (theirs(j)) (isPast(j, now) ? past : upcoming).push(j);
    return { upcoming: upcoming.reverse(), past, all: all.filter(theirs) };
  }, [all, who, now]);
  const list: any[] = by[filter];
  const count = (f: Filter) => by[f].length;
  // A long diary is drawn as you scroll down it
  const [most, more] = React.useReducer((n: number) => n + 60, was.most || 60);
  was.most = most;
  const end = React.useRef<HTMLDivElement>(null);
  const cut = list.length > most;
  React.useEffect(() => {
    if (!cut || !end.current) return;
    const o = new IntersectionObserver((e) => e.some((x) => x.isIntersecting) && more(), { rootMargin: "1200px" });
    o.observe(end.current);
    return () => o.disconnect();
  }, [cut, most, filter]);

  // By month, the way a diary reads
  const months = new Map<string, any[]>();
  for (const j of list.slice(0, most)) {
    const k = dtf("en-GB", { month: "long", year: "numeric", timeZone: tzFrom(j) }).format(new Date(j.dep));
    months.set(k, [...(months.get(k) || []), j]);
  }
  const tab = (value: Filter, label: string) => ({ value, label: <>{label}{count(value) ? <small className="tn text-xs font-medium">{count(value)}</small> : null}</> });
  return (
    <Page scene="coast" className={list.length > 1 ? "lg:max-w-5xl" : ""} title="My trips" lead={count("upcoming") ? `${count("upcoming")} coming up` : "Every train and flight"} action={<Button size="icon" className="rounded-full" aria-label="Add a trip" onClick={() => openAdd()}><PlusIcon className="size-5" /></Button>}>
      <Segments<Filter> label="Show trips" value={filter} onChange={setFilter} options={[tab("upcoming", "Upcoming"), tab("past", "Past"), tab("all", "All")]} />
      {names.length ? (
        <Pills label="Whose trips" value={who === "" ? "mine" : who} onChange={(v) => setWhose(v === "mine" ? "" : v || "*")} options={[{ value: "*", label: "Everyone" }, { value: "mine", label: <><Face className="-ml-1.5 size-6" />Mine</> }, ...names.map((n) => ({ value: n, label: <><Face name={n} className="-ml-1.5 size-6" />{n}</> }))]} />
      ) : null}
      {list.length ? null : (
        <Blank scene={filter === "past" ? "peaks" : "hills"} title={NONE[filter][0]} text={NONE[filter][1]}>
          {filter !== "past" ? <Button size="lg" onClick={() => openAdd()}><PlusIcon />Add a trip</Button> : null}
          {filter !== "past" && !all.length ? <Button size="lg" variant="ghost" onClick={chooseTrips}><FileSpreadsheetIcon />Bring them from another app</Button> : null}
        </Blank>
      )}
      {[...months].map(([month, items]) => (
        <section key={month} aria-label={month} className="flex flex-col gap-3">
          <h2 className="poster px-1 pt-2 text-2xl">{month}</h2>
          <ol className={cn("flex flex-col", two(items) && "lg:grid lg:grid-cols-2 lg:gap-4")}>
            <AnimatePresence initial={false}>
              {items.map((j, i) => {
                const prev = items[i - 1];
                const c: any = prev && !isPast(j) && (connection(prev, j) || connection(j, prev));
                return (
                  <motion.li key={j.id} layout="position" exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.32, ease: [0.32, 0.72, 0, 1] }} className={cn("overflow-hidden rounded-3xl not-first:mt-3", two(items) && "lg:not-first:mt-0")}>
                    {c ? <Between c={c} /> : null}
                    <TripRow j={j} />
                  </motion.li>
                );
              })}
            </AnimatePresence>
          </ol>
        </section>
      ))}
      {cut ? <div ref={end} className="h-10" /> : null}
      {filter === "past" && count("past") ? <Sums title={who === "*" ? (names.length ? "Everyone's past trips" : "Your past trips") : who === "" ? "Your past trips" : `${who}'s past trips`} keep={theirs} /> : null}
      {filter === "past" && (who === "*" || who === "") ? <Row Icon={ScanLineIcon} title="Add old boarding passes" sub="Scan a card and it becomes a trip" onClick={() => openAddPass({ old: true })} /> : null}
      {filter === "past" && (who === "*" || who === "") ? <Row Icon={FileSpreadsheetIcon} title="Bring trips from another app" sub="Flighty, myFlightradar24 or your own spreadsheet: any CSV" onClick={chooseTrips} /> : null}
    </Page>
  );
}

/** Side by side on a wide screen, but for trips that join up: those read one under the other. */
const two = (items: any[]) => items.length > 1 && !items.some((j, i) => i && !isPast(j) && (connection(items[i - 1], j) || connection(j, items[i - 1])));

/** The numbers for whoever the list shows, in one line; the full count is on You. */
function Sums({ title, keep }: { title: string; keep: (j: any) => boolean }) {
  const st: any = pastStats(keep as any);
  const n = (x: number) => x.toLocaleString("en-US");
  const parts = [`${n(st.count)} trip${st.count === 1 ? "" : "s"} taken`, st.count - st.flights && st.km ? `${n(st.km)} km by train` : null, st.flights && st.kmAir ? `${n(st.kmAir)} km flown` : null, st.minutes > 0 ? `${duration(st.minutes * 60000)} on board` : null, st.recorded ? `${st.onTime} of ${st.recorded} arrived within 15 min` : null].filter(Boolean);
  return (
    <Panel role="region" aria-label={title} className="gap-1">
      <h2 className="font-semibold">{title}</h2>
      <p className="tn text-sm text-muted-foreground">{parts.join(" · ")}</p>
    </Panel>
  );
}

/** The time between two legs, by the timetables. Whether it's enough is for you to judge. */
function Between({ c }: { c: any }) {
  const what = ({ "train>train": "the trains", "flight>flight": "the flights", "flight>train": "landing and the train leaving", "train>flight": "the train getting in and the flight leaving" } as any)[c.kinds];
  return (
    <p role="note" className="mb-3 flex items-center gap-3 px-4 text-sm">
      <LinkIcon aria-hidden className="size-4 shrink-0 text-journey-foreground" />
      <span><b className="tn font-semibold">{duration(c.minutes * 60000)} in {c.place}</b><span className="block text-[0.8125rem] text-muted-foreground">Between {what}, by the timetables. Delays on the day change it.</span></span>
    </p>
  );
}

function remove(j: any) {
  const undo = removeJourney(j.id) as (() => void) | null | undefined;
  if (undo === undefined) return; // gone already: a second press
  if (!undo) return toast("Couldn't delete it: this phone's storage refused the change.");
  toast(`Deleted ${tripNumber(j)} on ${shortDay(boardDay(j))}`, { label: "Undo", run: undo });
}

const OPEN = 96;
/** A trip. Swipe it left for Delete, or all the way to delete at once; the Delete key does it too. */
function TripRow({ j }: { j: any }) {
  const x = useMotionValue(0);
  const shown = useTransform(x, (v) => (v < -1 ? "visible" : "hidden")); // nothing red peeks out from behind a card at rest
  const [open, setOpen] = React.useState(false);
  const box = React.useRef<HTMLDivElement>(null);
  const moved = React.useRef(false);
  const settle = (to: number) => (setOpen(to !== 0), animate(x, to, { type: "spring", stiffness: 420, damping: 38 }));
  React.useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !box.current?.contains(e.target as Node) && settle(0);
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);

  // Got in, or past: how it really went
  const past = isPast(j) || tripStage(j) === "arrived";
  const r = j.result;
  const held: any = latest(j);
  const rec: any = recordOf(j);
  const said = held?.chip && held.chip.cls !== "ok" ? held.chip : null; // on time, or just flying: the plain words do
  const chip: any = said || (calledOff(j) ? { cls: "bad", text: "Cancelled" } : null) || (past || rec ? resultChip(r) || (r?.depActual && !r.arrActual ? { cls: "info", text: "Arrival not reported" } : null) : whenChip(j));
  const dep = held?.dep || rec?.depActual || j.dep;
  const arr = held?.arr || rec?.arrActual || planArr(j) || "";
  const bd = boardDay(j);
  const day = (o: Intl.DateTimeFormatOptions) => dtf("en-GB", { ...o, timeZone: tzFrom(j) }).format(new Date(j.dep));
  const bk: any = !past ? bookingChip(j.booking) : null;
  const waiting = bk && bk.cls !== "ok" ? bk : null;
  const pax = j.booking?.passengers?.length || 0;
  const seat = [seatText(j), pax > 1 ? `${pax} travellers` : null].filter(Boolean).join(" · ");
  const fl = isFlight(j);
  const arrives = Number.isFinite(Date.parse(arr));
  // The length of the times shown beside it
  const mins = !j.noTimes && arrives ? (Date.parse(arr) - Date.parse(dep)) / 60000 : tripMin(j);
  const facts = [j.noTimes && j.km ? `${Math.round(j.km).toLocaleString("en-US")} km` : null, mins > 0 ? duration(mins * 60000) : null].filter(Boolean).join(" · ");
  const ends = [j.noTimes ? j.from.name : `${j.from.name} at ${clock(dep, tzFrom(j))}`, arrives && !j.noTimes ? `${endOf(j).name} at ${clock(arr, tzTo(j))}` : endOf(j).name].filter(Boolean).join(" to ");
  const spoken = `${fl ? "Flight " : ""}${tripNumber(j)}, ${longDate(bd)}. ${ends}.${chip ? ` ${chip.text}.` : ""}${waiting ? ` Booking ${waiting.text}.` : ""}${seat ? ` ${seat}.` : ""} Opens details. Press Delete to remove it.`;
  const off = (now: string, plan: string) => Math.abs(Date.parse(now) - Date.parse(plan)) >= 60000;
  return (
    <div ref={box} className="relative">
      <motion.button type="button" tabIndex={open ? 0 : -1} aria-hidden={!open} style={{ visibility: shown }} aria-label={`Delete ${j.no} on ${longDate(bd)}`} onClick={() => remove(j)} className="absolute inset-0 flex items-center justify-end rounded-3xl bg-destructive text-white">
        <span className="flex w-24 flex-col items-center gap-1 text-xs font-semibold"><Trash2Icon className="size-5" />Delete</span>
      </motion.button>
      <motion.button
        type="button" style={{ x }} drag="x" dragDirectionLock dragConstraints={{ left: -OPEN, right: 0 }} dragElastic={{ left: 0.6, right: 0 }} dragMomentum={false}
        onDragStart={() => void (moved.current = true)}
        onDragEnd={(_, i) => {
          if (x.get() < -(box.current?.offsetWidth || 300) * 0.5) return remove(j);
          settle(x.get() < -OPEN * 0.55 || i.velocity.x < -500 ? -OPEN : 0);
          setTimeout(() => (moved.current = false), 50);
        }}
        onClick={() => (moved.current ? void (moved.current = false) : open ? settle(0) : openDetail(j.id))}
        onKeyDown={(e) => e.key === "Delete" && !document.querySelector('[role="dialog"]') && (e.preventDefault(), remove(j))}
        aria-label={spoken}
        className="group relative flex w-full touch-pan-y items-stretch text-left outline-none"
      >
        {/* The stub you tear off: the day, in the colour of its way of going */}
        <span aria-hidden className={cn("hue-low tn notch-r flex w-20 shrink-0 flex-col items-center justify-center rounded-l-3xl leading-none", fl ? "hue-flight" : "hue-train", past && "saturate-50")}>
          <small className="text-sm font-semibold">{day({ weekday: "short" })}</small>
          <b className="my-1 text-[2.5rem] leading-none font-bold tracking-tighter">{day({ day: "numeric" })}</b>
          <small className="text-sm font-semibold">{day({ month: "short" })}</small>
          {fl ? <PlaneIcon className="mt-3 size-5 rotate-45 fill-current" /> : <TrainFrontIcon className="mt-3 size-5" />}
        </span>
        <span aria-hidden className="notch-l flex min-w-0 flex-1 flex-col gap-1.5 rounded-r-3xl bg-card p-4 group-focus-visible:ring-[3px] group-focus-visible:ring-ring/60 group-focus-visible:ring-inset">
          <span className="flex min-h-6 flex-wrap items-center gap-x-2 gap-y-1.5 text-[0.8125rem] text-muted-foreground">
            <Face name={j.for || null} className="size-6 text-sm" />
            <span className="min-w-20 flex-1 truncate">{j.for ? `${j.for}'s trip` : "Your trip"}</span>
            {chip ? <Badge variant={badge(chip.cls)}>{chip.text}</Badge> : null}
          </span>
          <b className="text-xl leading-tight font-bold tracking-tight text-balance">{tripTitle(j)}</b>
          {j.noTimes ? null : (
            <span className="tn flex flex-wrap items-baseline gap-x-2 text-[0.9375rem] font-semibold">
              {arrives ? null : "Leaves "}<Time iso={dep} tz={tzFrom(j)} shift={dayShift(dep, bd, tzFrom(j))} approx={held?.depSoft && off(dep, j.dep)} />
              {arrives ? <><i className="font-normal text-muted-foreground not-italic">to</i><Time iso={arr} tz={tzTo(j)} shift={dayShift(arr, bd, tzTo(j))} approx={held?.arrSoft && off(arr, j.arr)} /></> : null}
              {facts ? <small className="text-[0.8125rem] font-normal text-muted-foreground">{facts}</small> : null}
            </span>
          )}
          <span className="flex items-center gap-2 text-[0.8125rem] text-muted-foreground">
            {fl ? <AirlineLogo no={j.no} day={j.startDate} className="size-5 rounded-md" /> : <TrainFrontIcon className="size-4 shrink-0 text-train" />}
            <span className="tn min-w-0 truncate">{tripNumber(j)}</span>
          </span>
          {waiting || seat ? <span className="flex flex-wrap items-center gap-2 text-[0.8125rem] text-muted-foreground">{waiting ? <Badge variant={badge(waiting.cls)}>{waiting.text}</Badge> : null}{seat ? <span className="tn flex items-center gap-1.5"><ArmchairIcon className="size-4" />{seat}</span> : null}</span> : null}
        </span>
      </motion.button>
    </div>
  );
}
