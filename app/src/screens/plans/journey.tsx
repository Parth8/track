import * as React from "react";
import { BedDoubleIcon, BookmarkIcon, CalendarPlusIcon, ExpandIcon, LocateFixedIcon, LocateIcon, MapPinIcon, PencilIcon, PlusIcon, RadioIcon, ShareIcon, Trash2Icon } from "lucide-react";
import { dtf, duration, fmtMin, IST, LATE_FROM } from "~/util.js";
import { calendar } from "~/ics.js";
import { stayAwake } from "~/awake.js";
import { addJourney, isFlight, isLiveNow, tripStage } from "~/journeys.js";
import { haversine } from "~/flight-view.js";
import { knockOns } from "~/knock-on.js";
import { shortLink } from "~/links.js";
import { get } from "~/live.js";
import { between, countLegs, createPlan, isStay, legNow, legStates, legTitle, LINK_LEGS, planById, planSummary, rememberStations, removePlan, shareable, updatePlan } from "~/plans.js";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Panel, type Tone } from "@/components/app/bits";
import { hueOf } from "@/components/app/scene";
import { Knock } from "@/components/app/knock";
import { ask, present } from "@/components/app/present";
import { Pushed } from "@/components/app/screen";
import { toast } from "@/components/app/toast";
import { navigate, useRoute } from "@/lib/router";
import { saveFile } from "@/lib/share";
import { keep, lives, useNow } from "@/lib/store";
import { openTrip } from "@/lib/trip";
import { cn } from "@/lib/utils";
import { tidy, Whose } from "@/screens/trips/who";
import { openAddLeg, openLeg, openLocal } from "./leg";
import { dayShort, dayTo, ends, foreign, mapsTo, modeOf, nights, NO_ROOM, placeName, sameZone, spanOf, stayTimes, timeIn, tripAction, wayOf, zoneWord } from "./words";

const JourneyMap = React.lazy(() => import("./map"));
const placed = (l: any) => [l.from.lat, l.from.lon, l.to.lat, l.to.lon].every(Number.isFinite);

/** One journey: its map, its legs, and what lies between them. `sharedId` is set on one someone sent you. */
export function Journey({ plan, legs, sharedId }: { plan: any; legs: any[]; sharedId?: string }) {
  const mine = sharedId === undefined;
  const r = useRoute();
  lives.use();
  const now = useNow(30000);
  const states = legStates(legs, now) as string[];
  const sum = planSummary({ legs } as any, now) as any;
  const name = plan.name || "Journey";
  React.useEffect(() => void (document.title = `${name} · Journeys · Track`), [name]);
  React.useEffect(() => {
    if (!mine) return;
    // Legs under way: ask for their latest, so a late train moves what's after it
    for (const { trip: j } of legs) if (j && isLiveNow(j)) get(isFlight(j) ? "flight" : "train", j.no, j.startDate).catch(() => null);
    if (r.add) {
      // Out of the address first, so Back or a reload doesn't open the sheet again
      navigate({ v: "plans", id: plan.id }, { replace: true, instant: true });
      openAddLeg(plan.id);
    }
  }, []);
  // The trains' stations, for the map: again when a leg is added
  React.useEffect(() => void (mine && placeTrains(legs)), [mine, legs.map((l) => l.id).join()]);

  const tz0 = legs[0]?.tz || IST;
  // Every time in one zone that isn't this phone's: said once here, not on each leg
  const zones = legs.filter((l) => l.dep).flatMap((l) => [l.tz || IST, l.arrTz || l.tz || IST]);
  const zoneOnce = zones.length > 0 && foreign(tz0) && zones.every((z) => sameZone(z, tz0));
  const drawn = legs.filter(placed);
  // From space a cab across town is a dot: only the legs that go somewhere
  const far = drawn.filter((l) => !isStay(l) && haversine(l.from.lat, l.from.lon, l.to.lat, l.to.lon) > 25);
  const inSpace = () => import("@/screens/you/earth").then((m) => m.openEarth(far.map((l) => ({
    from: [l.from.lon, l.from.lat], to: [l.to.lon, l.to.lat], kind: l.mode === "flight" ? "flight" : "train", Icon: modeOf(l.mode).Icon, trips: 1,
    ends: [l.from, l.to].map((p) => ({ code: p.code || p.name, name: placeName(p) })), note: [legTitle(l), l.dep ? dayShort(l.dep, l.tz || IST) : null].filter(Boolean).join(", "),
  })), name), () => toast("The 3D earth needs a connection the first time."));
  const off = legs.filter((l) => !placed(l));
  const nx = legNow(legs, states);
  const [me, follow, locate] = useFollow();
  const card = "[&_[data-leg]]:scroll-mt-32";
  return (
    <Pushed scene="road" wide title={mine ? "Journey" : "Shared journey"} back={{ v: "plans" }} actions={legs.length ? <Button variant="ghost" size="icon" aria-label="Share journey" onClick={() => share(plan, legs)}><ShareIcon className="size-5" /></Button> : null}>
      <header className="px-1">
        <Name plan={plan} name={name} mine={mine} />
        <p className="tn text-muted-foreground">{[spanOf(sum.start, sum.end, legs), legs.length ? countLegs(legs) : null, zoneOnce ? `Times in ${zoneWord(tz0)}` : null].filter(Boolean).join(" · ")}</p>
      </header>
      {mine ? null : <Alert className="rounded-2xl border-0 bg-secondary"><AlertDescription className="text-foreground">Someone shared this journey with you. It's only on your phone if you save it.</AlertDescription></Alert>}
      <Knock list={knockOns(legs, now) as any[]} />
      <div className={cn("grid items-start gap-4 md:grid-cols-2", card)}>
        <div className="flex min-w-0 flex-col gap-4 md:sticky md:top-20">
          {nx >= 0 && legs[nx].dep ? <NowCard hue={hueOf(plan.id || sharedId || "")} l={legs[nx]} on={states[nx] === "now"} now={now} /> : null}
          {drawn.length ? (
            <Panel className="relative h-80 overflow-hidden p-0 md:h-[28rem]">
              <Lost><React.Suspense fallback={<Skeleton className="size-full rounded-none" />}><JourneyMap legs={drawn.map((l) => ({ ...l, state: states[legs.indexOf(l)] }))} me={me} follow={follow} /></React.Suspense></Lost>
              <Button variant="secondary" size="sm" aria-pressed={follow} onClick={locate} className="glass absolute top-3 left-3 z-10 rounded-full text-foreground">{follow ? <LocateFixedIcon className="text-link" /> : <LocateIcon />}{follow ? "Following you" : <>Show me<span className="max-[19rem]:hidden"> on the map</span></>}</Button>
              {far.length ? <Button size="sm" variant="secondary" aria-label="See it on the 3D earth" className="glass tap absolute top-3 right-3 z-10 rounded-full text-foreground" onClick={inSpace}><ExpandIcon />3D</Button> : null}
            </Panel>
          ) : null}
          {off.length ? <p className="px-1 text-sm text-muted-foreground">{off.length === legs.length ? "Nothing here is on the map yet" : off.length === 1 ? `${legTitle(off[0])} isn't on the map` : `${countLegs(off).replace(" · ", " and ")} aren't on the map`}: a place typed by name goes on it when you pick it from the suggestions.</p> : null}
        </div>
        <div className="flex min-w-0 flex-col gap-4">
          {legs.length ? (
            <Panel className="gap-0"><ol>
              {legs.map((l, i) => <React.Fragment key={l.id}><Leg l={l} state={states[i]} plan={plan} legs={legs} mine={mine} zoneOnce={zoneOnce} last={i === legs.length - 1} />{legs[i + 1] ? <Between a={l} b={legs[i + 1]} plan={plan} mine={mine} /> : null}</React.Fragment>)}
            </ol></Panel>
          ) : <Panel className="items-start"><p className="text-lg font-bold tracking-tight">Where does it start?</p><p className="text-muted-foreground">Add a trip you've saved, look up a train or flight, or type in a cab, bus, metro, ferry, walk or stay.</p></Panel>}
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
            {mine ? <Button size="lg" onClick={() => openAddLeg(plan.id)}><PlusIcon />{legs.length ? "Add a leg" : "Add the first leg"}</Button> : <Button size="lg" onClick={() => saveShared(plan, sharedId!)}><BookmarkIcon />Save to my journeys</Button>}
            {legs.length ? <Button size="lg" variant="secondary" onClick={() => share(plan, legs)}><ShareIcon />Share journey</Button> : null}
            {mine && unfollowed(legs).length ? <Button size="lg" variant="secondary" onClick={() => followLegs(plan, legs)}><RadioIcon />Follow live</Button> : null}
            {mine && legs.some((l) => l.dep) ? <Button size="lg" variant="secondary" onClick={() => toCalendar(plan, legs)}><CalendarPlusIcon />Add to calendar</Button> : null}
            {mine ? <Button size="lg" variant="ghost" className="text-danger-foreground hover:bg-danger-soft hover:text-danger-foreground" onClick={() => deletePlan(plan)}><Trash2Icon />Delete journey</Button> : null}
          </div>
        </div>
      </div>
    </Pushed>
  );
}

/** Stations this phone hasn't seen on a run yet: read the run (trains are free) to place them. */
const tried = new Set<string>();
async function placeTrains(legs: any[]) {
  const missing = legs.filter((l) => l.mode === "train" && l.no && l.trip && !tried.has(l.no) && !placed(l)).slice(0, 3);
  for (const l of missing) {
    tried.add(l.no);
    try {
      const run: any = await get("train", l.no, l.trip.startDate);
      if (run?.stops) rememberStations(run.stops);
    } catch {
      /* the leg is listed, just not drawn */
    }
  }
  if (missing.length) lives.bump();
}

/** The map's own code couldn't be fetched: the legs still stand. */
class Lost extends React.Component<{ children: React.ReactNode }, { lost: boolean }> {
  state = { lost: false };
  static getDerivedStateFromError = () => ({ lost: true });
  render = () => (this.state.lost ? <p className="grid h-full place-items-center p-6 text-center text-sm text-muted-foreground">The map could not load. The legs are listed all the same.</p> : this.props.children);
}

/** The name, and a tap to change it. Saved when you leave the box, put back on Escape. */
function Name({ plan, name, mine }: { plan: any; name: string; mine: boolean }) {
  const [draft, set] = React.useState<string | null>(null);
  const drop = React.useRef(false);
  const done = () => {
    const v = drop.current ? "" : draft!.trim();
    drop.current = false;
    set(null);
    if (v && v !== name && !updatePlan(plan.id, { name: v })) toast(NO_ROOM);
  };
  // Back takes the box away before it's left: what was typed is kept all the same
  const left = React.useRef(() => {});
  left.current = () => void (draft?.trim() && draft.trim() !== name && updatePlan(plan.id, { name: draft }));
  React.useEffect(() => () => left.current(), []);
  if (draft !== null)
    return <Input autoFocus value={draft} maxLength={60} aria-label="Journey name" enterKeyHint="done" onFocus={(e) => e.target.select()} onChange={(e) => set(e.target.value)} onBlur={done} onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); drop.current = true; } if (e.key === "Enter" || e.key === "Escape") e.currentTarget.blur(); }} className="h-12 text-2xl! font-bold tracking-tight" />;
  return (
    <div className="flex items-start gap-2">
      <h2 className="min-w-0 flex-1 poster text-3xl leading-tight text-balance wrap-break-word">{name}</h2>
      {mine ? <Button variant="secondary" size="icon" className="tap size-9 shrink-0 rounded-full" aria-label="Rename this journey" onClick={() => set(name)}><PencilIcon /></Button> : null}
    </div>
  );
}

function Dot({ mode, className }: { mode: string; className?: string }) {
  const { Icon, ink, on } = modeOf(mode);
  return <span aria-hidden className={cn("grid size-10 shrink-0 place-items-center rounded-full", on, className)} style={{ background: ink }}><Icon className="size-5" /></span>;
}

/** Where you are in it: the leg on now, or the next one. */
function NowCard({ hue, l, on, now }: { hue: string; l: any; on: boolean; now: number }) {
  const tz = l.tz || IST;
  const dep = l.expDep || l.dep;
  const mins = Math.round((Date.parse(dep) - now) / 60000);
  const stay = isStay(l);
  const [inAt, outAt] = stay ? stayTimes(l) : [];
  const when = on ? (l.arr ? `due at ${placeName(l.to)} ${timeIn(l.expArr || l.arr, l.arrTz || tz)}` : "on now") : mins < 60 * 36 ? `in ${duration(Math.max(0, mins) * 60000)}` : `on ${dayShort(dep, tz)}`;
  const kicker = on ? (stay ? "Staying at" : "On now") : "Next";
  return (
    <Panel role="region" aria-label={kicker} className={cn("flex-row items-center gap-4", on ? "rails bg-primary text-primary-foreground" : cn(hue, "border-0"))} data-theme={on ? undefined : "dark"}>
      <Dot mode={l.mode} className="size-12" />
      <div className="min-w-0 flex-1">
        <p className={cn("text-sm", "opacity-80")}>{kicker}</p>
        <p className="tn text-lg leading-snug font-bold tracking-tight">{stay ? legTitle(l) : `${legTitle(l)}, ${when}`}</p>
        <p className={cn("tn text-sm", "opacity-80")}>{stay ? (on ? outAt || inAt : inAt) : [`${placeName(l.from)} ${timeIn(dep, tz)}`.trim(), placeName(l.to)].filter(Boolean).join(" to ")}</p>
        {l.trip ? <Button size="sm" variant="secondary" className="mt-3" onClick={() => openTrip(l.trip)}>{tripAction(l.trip)}</Button> : null}
      </div>
    </Panel>
  );
}

function Leg({ l, state, plan, legs, mine, zoneOnce, last }: { l: any; state: string; plan: any; legs: any[]; mine: boolean; zoneOnce: boolean; last: boolean }) {
  const tz = l.tz || IST;
  const atz = l.arrTz || tz;
  const stay = isStay(l);
  const st = l.trip ? tripStage(l.trip) : null;
  const chip: { v: Tone; text: string } | null = l.cancelled ? { v: "bad", text: "Cancelled" } : st === "onway" ? { v: "accent", text: "On its way" } : st === "arrived" || st === "past" ? { v: "ok", text: l.mode === "flight" ? "Landed" : "Arrived" } : st === "unreported" ? { v: "info", text: "Not reported" } : state === "done" ? { v: "info", text: "Done" } : null;
  // Which zone: said when it isn't this phone's, or when the journey crosses zones; both, when the leg does
  const mixed = legs.some((x) => !sameZone(x.tz || IST, tz) || !sameZone(x.arrTz || x.tz || IST, tz));
  const crosses = !stay && !!l.arr && !sameZone(tz, atz);
  const zone = !zoneOnce && !crosses && (mixed || foreign(tz)) ? ` (${zoneWord(tz)} time)` : "";
  const slip = l.arr && l.expArr && !l.cancelled ? Math.round((Date.parse(l.expArr) - Date.parse(l.arr)) / 60000) : 0;
  const depSlip = l.dep && l.expDep && !l.cancelled && !l.arrived ? Math.round((Date.parse(l.expDep) - Date.parse(l.dep)) / 60000) : 0;
  const late = depSlip >= LATE_FROM && state !== "now" && state !== "done" ? `Now leaves ${timeIn(l.expDep, tz)}, ${fmtMin(depSlip)} late${slip >= LATE_FROM ? `. Due ${timeIn(l.expArr, atz)}` : ""}` : slip >= LATE_FROM ? `${l.arrived ? "Got in" : "Now due"} ${timeIn(l.expArr, atz)}, ${fmtMin(slip)} late` : null;
  const shift = l.arr && l.dep ? dayTo(l.dep, tz, l.arr, atz) : 0;
  const n = stay ? nights(l) : 0;
  const { ink } = modeOf(l.mode);
  return (
    <li data-leg={l.id} className="relative flex gap-4">
      <Dot mode={l.mode} className={cn("z-10", state === "now" && "ring-4 ring-primary/25")} />
      {last ? null : <i aria-hidden className="absolute top-10 bottom-0 left-[1.0625rem] w-1.5" style={{ background: ink }} />}
      <button type="button" onClick={() => openLeg(l, plan, mine)} className={cn("press min-w-0 flex-1 rounded-2xl text-left wrap-anywhere outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50", last ? "" : "pb-6", state === "done" && "opacity-65")}>
        <span className="flex min-h-10 flex-wrap items-center gap-x-2 gap-y-1"><b className="text-[1.0625rem] font-bold tracking-tight">{legTitle(l)}</b>{chip ? <Badge variant={chip.v}>{chip.text}</Badge> : null}</span>
        {stay ? (n > 0 ? <span className="block">{n} night{n === 1 ? "" : "s"}</span> : null) : <span className="block">{ends(l.from, l.to)}</span>}
        <span className="tn block text-sm text-muted-foreground">
          {stay ? (stayTimes(l).length ? stayTimes(l).map((t, i, all) => <span key={t} className="block">{t}{i === all.length - 1 ? zone : ""}</span>) : "No days set")
            : !l.dep ? "No time set"
            : <>{dayShort(l.dep, tz)}, <span className="whitespace-nowrap">{timeIn(l.dep, tz)}{crosses ? ` ${zoneWord(tz)}` : ""}{l.arr ? " to" : ""}</span>{l.arr ? <> <span className="whitespace-nowrap">{timeIn(l.arr, atz)}{shift > 0 ? <><sup aria-hidden>+{shift}</sup><span className="sr-only">, {shift === 1 ? "next day" : `${shift} days later`}</span></> : null}{crosses ? ` ${zoneWord(atz)}` : ""}</span></> : null}{zone}</>}
        </span>
        {late ? <span className="tn mt-1 block text-sm font-semibold text-warning-foreground">{late}</span> : null}
      </button>
    </li>
  );
}

/** The time between two legs when the latest times have moved it. */
const gapNow = (b: any) => `${b.minutes < 0 ? `The next leg now leaves ${fmtMin(b.minutes)} before this one gets in` : `${fmtMin(b.minutes)} between legs now`}${b.planned >= 0 ? `, planned ${fmtMin(b.planned)}` : ""}.`;

/** What lies between two legs. Whether it's enough depends on traffic and queues Track can't see, so it isn't judged. */
function Between({ a, b: next, plan, mine }: { a: any; b: any; plan: any; mine: boolean }) {
  const b: any = between(a, next);
  if (!b) return null;
  const { ink } = modeOf(a.mode);
  const moved = b.minutes !== b.planned;
  const small = "h-auto min-h-9 max-w-full bg-card py-1.5 whitespace-normal";
  let text = "";
  let acts: React.ReactNode = null;
  if (b.kind === "gap") {
    const far = b.km != null ? ` (${b.km < 10 ? b.km.toFixed(1) : Math.round(b.km).toLocaleString("en-US")} km)` : "";
    text = `From ${placeName(b.from)} to ${placeName(b.to)}${far}: how will you get there?${b.minutes != null && moved ? ` ${gapNow(b)}` : ""}`;
    acts = (
      <>
        <Button asChild size="sm" variant="secondary" className={small}><a href={mapsTo({ from: b.from, to: b.to })} target="_blank" rel="noopener"><MapPinIcon />Google Maps</a></Button>
        {mine ? <Button size="sm" variant="secondary" className={small} onClick={() => openLocal(plan.id, { mode: b.km != null && b.km < 1.5 ? "walk" : "car", tz: a.arrTz || a.tz, from: b.from, to: b.to, dep: a.arrDay || isStay(next) ? null : a.arr || null, day: isStay(next) ? a.arr || next.dep : null })}><PlusIcon />Add it</Button> : null}
      </>
    );
  } else if (b.kind === "stay") {
    text = `${duration(b.minutes * 60000)} in ${shortPlace(b.place)}`;
    acts = mine ? <Button size="sm" variant="secondary" className={small} onClick={() => openLocal(plan.id, { mode: "stay", inAt: a.arr, outAt: next.dep, tz: a.arrTz || a.tz || null, near: a.to })}><BedDoubleIcon />Add where you're staying</Button> : null;
  } else if (moved) text = b.overlap ? gapNow(b) : `At ${shortPlace(b.place)}: ${gapNow(b)}`;
  else text = b.overlap ? `By the times saved, the next leg leaves ${fmtMin(-b.minutes)} before this one gets in.` : `${fmtMin(b.minutes)} at ${shortPlace(b.place)} between legs, as planned`;
  return (
    <li className="relative flex gap-4 pb-6">
      <i aria-hidden className="absolute inset-y-0 left-[1.0625rem] w-1.5 opacity-35" style={{ background: ink }} />
      <span aria-hidden className="w-10 shrink-0" />
      <div role={b.overlap || moved ? "note" : undefined} className={cn("tn min-w-0 flex-1 rounded-2xl px-4 py-3 text-sm wrap-anywhere", b.overlap ? "bg-danger-soft font-semibold text-danger-foreground" : "bg-secondary/70")}>
        <p>{text}</p>
        {acts ? <div className="mt-2.5 flex flex-wrap gap-2">{acts}</div> : null}
      </div>
    </li>
  );
}
const shortPlace = (name: string) => placeName({ name });

/* ---------- where you are ---------- */

const LOC_OK = "plans-location-ok";
function useFollow(): [any, boolean, () => void] {
  const [me, setMe] = React.useState<any>(null);
  const [on, setOn] = React.useState(false);
  React.useEffect(() => {
    if (!on) return void setMe(null);
    let got = false;
    const id = navigator.geolocation.watchPosition(
      (p) => ((got = true), setMe({ lat: p.coords.latitude, lon: p.coords.longitude, accuracy: p.coords.accuracy })),
      (e) => {
        if (e.code !== 1 && got) return; // a tunnel: the next fix carries on
        setOn(false);
        toast(e.code === 1 ? "Location is off for Track. You can allow it in your browser's settings." : "Couldn't find where you are just now.");
      },
      { enableHighAccuracy: true, maximumAge: 15000, timeout: 30000 }
    );
    const sleep = stayAwake();
    return () => (navigator.geolocation.clearWatch(id), sleep());
  }, [on]);
  const press = async () => {
    if (on) return setOn(false);
    if (!("geolocation" in navigator)) return toast("This browser can't share where you are.");
    // Before the browser asks: what it's for, and that it stays on the phone
    if (keep.get(LOC_OK) !== "1" && !(await ask({ title: "Show where you are?", body: "Track puts you on this journey's map and keeps up as you move, while this screen is open. Your location stays on this phone: it isn't sent to Track or anyone else.", action: "Continue" }))) return;
    keep.set(LOC_OK, "1");
    setOn(true);
  };
  return [me, on, press];
}

/* ---------- what you can do with it ---------- */

let sharing = false;
async function share(plan: any, legs: any[]) {
  if (sharing) return; // a second tap would make a second link
  sharing = true;
  const { url, short }: any = await shortLink("journey", shareable(plan, legs)).finally(() => (sharing = false));
  if (legs.length > LINK_LEGS) toast(`A link holds ${LINK_LEGS} legs, so it has the first ${LINK_LEGS} of ${legs.length}.`);
  const a = legs[0];
  const text = `${plan.name || "Journey"}: ${wayOf(legs)}${a.dep ? `, from ${dayShort(a.dep, a.tz || IST)}` : ""}. ${countLegs(legs).replace(" · ", ", ")} on Track.`;
  try {
    if (navigator.share) return void (await navigator.share({ title: plan.name, text, url }));
  } catch (e) {
    if ((e as Error)?.name === "AbortError") return;
  }
  try {
    await navigator.clipboard.writeText(`${text} ${url}`);
    toast(short ? "Link copied" : "Link copied. It holds the whole journey, so it's long.");
  } catch {
    toast(url);
  }
}

/** One calendar event for each leg and stay with a day set. No PNR, booking code or seat goes in. */
function toCalendar(plan: any, legs: any[]) {
  const timed = legs.filter((l) => l.dep);
  const events = timed.map((l) =>
    isStay(l)
      ? // A stay is all-day by its days, with the times (when given) in the notes: a calendar isn't blocked out for two days
        { id: `${plan.id}-${l.id}`, start: l.dep, end: l.arr, days: l.tz || IST, title: legTitle(l), place: l.from.name, lines: stayTimes(l) }
      : { id: `${plan.id}-${l.id}`, start: l.dep, end: l.arr, title: `${l.trip?.for ? `For ${l.trip.for}: ` : ""}${legTitle(l)}: ${ends(l.from, l.to)}`, place: l.from.name, lines: [plan.name].filter(Boolean), ...(["train", "flight"].includes(l.mode) ? { remind: { hours: 3, text: `${legTitle(l)} from ${l.from.name} in 3 hours` } } : {}) }
  );
  saveFile(new Blob([(calendar as any)(events)], { type: "text/calendar" }), "journey.ics");
  const none = legs.length - timed.length;
  toast(`${events.length} calendar event${events.length === 1 ? "" : "s"} ready.${none ? ` ${none} leg${none === 1 ? " has" : "s have"} no time set.` : ""}`);
}

/** Trains and flights still ahead or under way that no saved trip stands behind: their times are only what the link said. */
const unfollowed = (legs: any[]) => legs.filter((l) => !l.trip && ["train", "flight"].includes(l.mode) && l.no && l.from.code && l.to.code && l.dep && Date.parse(l.arr || l.dep) > Date.now() - 6 * 3600000);

/** Saves them as trips, yours or theirs, so the journey has their live times. */
function followLegs(plan: any, legs: any[]) {
  present({ title: "Follow live", body: (close) => <FollowLegs plan={plan} list={unfollowed(legs)} close={close} /> });
}
function FollowLegs({ plan, list, close }: { plan: any; list: any[]; close: () => void }) {
  const [who, setWho] = React.useState<string | null>("");
  const save = () => {
    const made = new Map<string, string>();
    for (const l of list) {
      const fl = l.mode === "flight";
      const tz = l.tz || IST;
      const j: any = addJourney({
        ...(fl ? { kind: "flight" } : {}), no: String(l.no).replace(/\s+/g, ""), name: l.line || "", startDate: dtf("en-CA", { timeZone: tz }).format(new Date(l.dep)),
        from: { code: l.from.code, name: l.from.name }, to: { code: l.to.code, name: l.to.name }, dep: l.dep, arr: l.arr || null, depTz: tz, arrTz: l.arrTz || tz,
        schedMin: l.arr ? Math.round((Date.parse(l.arr) - Date.parse(l.dep)) / 60000) : null, for: who === null ? null : tidy(who) || "Someone else",
      } as any);
      if (j) made.set(l.id, j.id);
    }
    if (!made.size) return toast(NO_ROOM);
    updatePlan(plan.id, { legs: (planById(plan.id) as any).legs.map((l: any) => (made.has(l.id) ? { ...l, tripId: made.get(l.id) } : l)) });
    close();
    toast(`Following ${made.size} trip${made.size === 1 ? "" : "s"}`);
  };
  return (
    <div className="flex flex-col gap-5">
      <p className="text-muted-foreground">Saves {list.map((l) => l.no).join(", ")} to Trips, so this journey shows how {list.length === 1 ? "it's" : "they're"} running.</p>
      <Whose value={who} onChange={setWho} />
      <Button size="lg" onClick={save}><RadioIcon />Follow {list.length === 1 ? "it" : list.length === 2 ? "both" : `all ${list.length}`} live</Button>
    </div>
  );
}

function saveShared(plan: any, sharedId: string) {
  const p = (createPlan as any)(plan.name, plan.legs.map(({ id, trip, ...l }: any) => l), sharedId ? { from: sharedId } : {});
  if (!p) return toast(NO_ROOM);
  toast("Saved to your journeys");
  navigate({ v: "plans", id: p.id }, { replace: true });
}

function deletePlan(plan: any) {
  const undo: any = removePlan(plan.id);
  if (undo === undefined) return;
  if (!undo) return toast("Couldn't delete it: this phone's storage is full or blocked.");
  navigate({ v: "plans" }, { replace: true }); // Back doesn't lead to the deleted journey
  toast(`Deleted ${plan.name}. Its trips stay in Trips.`, { label: "Undo", run: undo });
}
