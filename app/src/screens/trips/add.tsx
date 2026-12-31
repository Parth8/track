import * as React from "react";
import { ArrowRightIcon, BookmarkIcon, ChevronRightIcon, InfoIcon, PlaneIcon, ScanLineIcon, TicketIcon, TrainFrontIcon } from "lucide-react";
import { dayShift, duration, flightNo, IST } from "~/util.js";
import { ApiError } from "~/api.js";
import { addJourney, boardDay, isFlight, journeyById, savedAlready, updateJourney } from "~/journeys.js";
import { findByPnr, findFlight, findTrains, tripFromTrain } from "~/find-trip.js";
import { stationByCode, stationSource } from "~/stations.js";
import { checkDueBookings, CLASS_NAMES, pnrError, PNR_PRIVACY, shortDay, tripMin, tzFrom, tzTo, withYear } from "~/trips.js";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel, FieldSeparator } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Item, ItemContent, ItemDescription, ItemMedia, ItemTitle } from "@/components/ui/item";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Time } from "@/components/app/bits";
import { DayField, todayFor } from "@/components/app/day-field";
import { AirlineLogo } from "@/components/app/marks";
import { goToPlace, type Place, PlaceField, PlacePair } from "@/components/app/place-field";
import { ask, present } from "@/components/app/present";
import { Segments } from "@/components/app/segments";
import { toast } from "@/components/app/toast";
import { openAddPass, openDetail } from "@/lib/sheets";
import { BookingHead, Passengers } from "./booking";
import { tidy, Whose } from "./who";

type Kind = "train" | "flight";
export type AddWith = { kind?: Kind; pnr?: string; then?: (j: any) => void; pre?: { from?: string; to?: string; date?: string } };

/** Add a trip: from scratch, or a train already found. `then` gets the trip once it's saved. */
export function openAdd(train: any = null, o: AddWith = {}) {
  const touched = { current: false };
  present({ title: train ? "Your booking" : "Add a trip", dirty: () => touched.current, body: (close, change) => <Add train={train} o={o} close={close} title={(t) => change({ title: t })} touched={touched} /> });
}
export function openEdit(id: string) {
  const j: any = journeyById(id);
  if (!j) return toast("This trip was deleted on this phone.");
  const touched = { current: false };
  const done = (close: () => void) => () => (close(), toast("Trip updated"));
  present({ title: isFlight(j) ? "Edit flight" : "Edit trip", dirty: () => touched.current, body: (close) => <div onInput={() => (touched.current = true)} onClickCapture={(e) => (e.target as Element).closest("[role=radio]") && (touched.current = true)}>{isFlight(j) ? <FlightDetails base={j} editing saved={done(close)} /> : <TrainDetails base={j} editing saved={done(close)} />}</div> });
}

/** Only what changed: a booking that came in while the form was open stays. */
const onlyNew = (j: any, next: any) => Object.fromEntries(Object.entries(next).filter(([k, v]) => (v || null) !== (j[k] || null)));

function Add({ train, o, close, title, touched }: { train: any; o: AddWith; close: () => void; title: (t: string) => void; touched: { current: boolean } }) {
  const [kind, setKind] = React.useState<Kind>(o.kind || "train");
  const [chosen, choose] = React.useState<any>(train);
  const [again, setAgain] = React.useState(o.pre || {}); // the search, as it was, for "Change train"
  React.useEffect(() => title(chosen ? "Your booking" : "Add a trip"), [!!chosen]);
  const saved = (j: any) => {
    close();
    o.then ? (toast("Saved to My trips"), o.then(j)) : toast("Saved to My trips", { label: "Show", run: () => openDetail(j.id) });
    checkDueBookings(toast);
  };
  return (
    <div className="flex flex-col gap-5" onInput={() => (touched.current = true)}>
      {chosen?.halts ? <RunDetails run={chosen} saved={saved} /> : chosen ? (
        <TrainDetails base={chosen} saved={saved} back={!train && !chosen.booking ? () => (setAgain({ from: chosen.from.code, to: chosen.to.code, date: boardDay(chosen) }), choose(null)) : undefined} />
      ) : (
        <>
          <Segments<Kind> label="What are you adding?" value={kind} onChange={setKind} options={[{ value: "train", label: <><TrainFrontIcon />Train</> }, { value: "flight", label: <><PlaneIcon />Flight</> }]} />
          {kind === "train" ? <FindTrain key="t" pnr={o.pnr} pre={again} found={choose} /> : <FindFlight key="f" saved={saved} scan={() => (close(), openAddPass())} />}
        </>
      )}
    </div>
  );
}

const Wait = () => <div aria-busy="true" className="flex flex-col gap-2"><Skeleton className="h-16 rounded-2xl" /><Skeleton className="h-16 rounded-2xl" /></div>;
const Fine = ({ children }: { children: React.ReactNode }) => <p role="status" className="text-sm text-muted-foreground">{children}</p>;
const Kept = ({ children }: { children: React.ReactNode }) => <p className="flex items-start gap-2 text-[0.8125rem] text-muted-foreground"><InfoIcon aria-hidden className="mt-0.5 size-4 shrink-0" />{children}</p>;

/* ---------- train: by PNR, or by where and when ---------- */

function FindTrain({ pnr: given, pre, found }: { pnr?: string; pre: { from?: string; to?: string; date?: string }; found: (j: any) => void }) {
  const [pnr, setPnr] = React.useState((given || "").replace(/\D/g, "").slice(0, 10));
  const [doing, say] = React.useState<string | null>(null);
  const [pnrErr, setPnrErr] = React.useState<string | null>(null);
  const alive = React.useRef(true);
  const byPnr = async () => {
    if (doing) return;
    setPnrErr(null);
    if (pnr.length !== 10) return setPnrErr("A PNR has 10 digits. You'll find it at the top of your ticket or booking SMS.");
    say("Reading your booking…");
    try {
      const j = await (findByPnr as any)(pnr, (t: string) => alive.current && say(t));
      if (alive.current) found(j);
    } catch (e) {
      if (alive.current) (setPnrErr(pnrError(e)), say(null));
    }
  };
  React.useEffect(() => {
    alive.current = true;
    if (given) byPnr(); // typed elsewhere (the box on Today): read the booking straight away
    return () => void (alive.current = false);
  }, []);

  const [from, setFrom] = React.useState<Place | null>(null);
  const [to, setTo] = React.useState<Place | null>(null);
  const [day, setDay] = React.useState(pre.date || todayFor("train"));
  const [err, setErr] = React.useState<string | null>(null);
  const [got, setGot] = React.useState<any>(null); // "wait" | "changed" | { trains, note } | { fail }
  const seq = React.useRef(0);
  const out = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => void (pre.from && stationSource.load().then(() => (setFrom(stationByCode(pre.from!)), setTo(stationByCode(pre.to!))), () => {})), []);
  const changed = <T,>(set: (v: T) => void) => (v: T) => (set(v), seq.current++, setGot((g: any) => (g ? "changed" : null)));
  const search = async () => {
    const [a, b] = [from, to];
    if (!a || !b) return setErr(!a ? "Choose the station you board at." : "Choose where you get off.");
    if (a.code === b.code) return setErr("Pick two different stations.");
    setErr(null);
    const mine = ++seq.current;
    setGot("wait");
    const r = await findTrains(a.code, b.code, day).catch((e) => ({ fail: e instanceof ApiError && (e as any).code === "offline" ? "You're offline. Try again when you're connected." : "Couldn't load trains just now. Try again in a moment." }));
    if (mine !== seq.current || !alive.current) return;
    setGot(r);
    requestAnimationFrame(() => out.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }));
  };
  return (
    <>
      <form className="flex flex-col gap-3" onSubmit={(e) => (e.preventDefault(), byPnr())}>
        <Field data-invalid={!!pnrErr}>
          <FieldLabel htmlFor="pnr">Your PNR</FieldLabel>
          <Input id="pnr" inputMode="numeric" autoComplete="off" placeholder="10-digit PNR" aria-describedby="pnr-why" aria-invalid={!!pnrErr} value={pnr} onChange={(e) => setPnr(e.target.value.replace(/\D/g, "").slice(0, 10))} className="tn text-lg font-semibold" />
          {pnrErr ? <FieldError>{pnrErr}</FieldError> : null}
        </Field>
        <Button type="submit" size="lg" disabled={!!doing}>{doing ? <Spinner /> : <TicketIcon />}<span role="status">{doing || "Fill in from PNR"}</span></Button>
        <p id="pnr-why" className="text-[0.8125rem] text-muted-foreground">{PNR_PRIVACY}</p>
      </form>
      <FieldSeparator className="my-1 *:data-[slot=field-separator-content]:bg-background">or find your train</FieldSeparator>
      <form className="flex flex-col gap-3" onSubmit={(e) => (e.preventDefault(), search())}>
        <PlacePair>
          <PlaceField id="add-from" label="Board at" source={stationSource} value={from} onChange={changed(setFrom)} onPicked={() => to || goToPlace("add-to")} />
          <PlaceField id="add-to" label="Get off at" source={stationSource} value={to} onChange={changed(setTo)} />
        </PlacePair>
        <DayField mode="train" label="Day you board" value={day} onChange={changed(setDay)} adding />
        {err ? <FieldError>{err}</FieldError> : null}
        <Button type="submit" size="lg" variant="secondary" disabled={got === "wait"}>{got === "wait" ? <Spinner /> : null}Find my train<ArrowRightIcon /></Button>
      </form>
      <div ref={out} className="flex flex-col gap-3 empty:hidden">
        {got === "wait" ? <Wait /> : null}
        {got === "changed" ? <Fine>You changed the search. Tap Find my train again.</Fine> : null}
        {got?.fail ? <Fine>{got.fail}</Fine> : null}
        {got?.trains && !got.trains.length ? <Fine>No direct train between these stations that day. Check the date, or try a nearby station.</Fine> : null}
        {got?.trains?.length ? (
          <>
            {got.note ? <Fine>{got.note}</Fine> : null}
            <h3 role="status" className="font-semibold">{got.trains.length === 1 ? "One train. Is it yours?" : `${got.trains.length} trains. Which one is yours?`}</h3>
            <ol className="flex flex-col gap-2">{got.trains.map((t: any) => <li key={`${t.number}${t.dep}`}><TrainPick t={t} from={from!} to={to!} onClick={() => found(tripFromTrain(t))} /></li>)}</ol>
          </>
        ) : null}
      </div>
    </>
  );
}

function TrainPick({ t, from, to, onClick }: { t: any; from: Place; to: Place; onClick: () => void }) {
  const near = t.from.code !== from.code || t.to.code !== to.code;
  return (
    <button type="button" onClick={onClick} className="press block w-full rounded-2xl bg-secondary/70 p-4 text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
      <span className="tn flex items-baseline gap-2 text-lg font-bold tracking-tight"><Time iso={t.dep} /><ArrowRightIcon aria-label="to" className="size-4 self-center text-muted-foreground" /><Time iso={t.arr} shift={Math.max(0, dayShift(t.arr, boardDay({ dep: t.dep }), IST))} />{t.durationMin ? <small className="ml-auto text-sm font-normal text-muted-foreground">{duration(t.durationMin * 60000)}</small> : null}</span>
      <span className="block text-sm text-muted-foreground"><b className="tn font-semibold text-foreground">{t.number}</b> {t.name}</span>
      {near ? <span className="mt-1 block text-[0.8125rem] text-warning-foreground">{t.from.code} to {t.to.code}, a nearby station</span> : null}
    </button>
  );
}

/** The trip being saved, in three lines. */
function Summary({ j, children }: { j: any; children?: React.ReactNode }) {
  const fl = isFlight(j);
  const bd = boardDay(j);
  const [a, b] = [tzFrom(j), tzTo(j)];
  const mins = tripMin(j);
  return (
    <div className="rounded-2xl bg-secondary/70 p-4">
      {j.noTimes ? <p className="text-lg font-bold tracking-tight">{withYear(bd)}</p> : (
        <p className="tn flex flex-wrap items-baseline gap-x-2 text-xl font-bold tracking-tight">
          <Time iso={j.dep} tz={a} /><ArrowRightIcon aria-label="to" className="size-4 self-center text-muted-foreground" /><Time iso={j.arr} tz={b} shift={Math.max(0, dayShift(j.arr, bd, b))} />
          <small className="ml-auto text-sm font-normal text-muted-foreground">{[shortDay(bd), mins > 0 ? duration(mins * 60000) : null].filter(Boolean).join(" · ")}</small>
        </p>
      )}
      <p className="font-semibold">{j.from.name} to {j.to.name}</p>
      <p className="mt-1 flex items-center gap-2 text-sm text-muted-foreground">{fl ? <AirlineLogo no={j.no} day={j.startDate} className="size-5 rounded-md" /> : <TrainFrontIcon className="size-4 text-train" />}<span className="tn">{fl ? flightNo(j.no) : j.no} {j.name}</span></p>
      {children}
    </div>
  );
}

const Row2 = ({ children }: { children: React.ReactNode }) => <div className="grid grid-cols-2 gap-3">{children}</div>;
const whose = (who: string | null) => (who === null ? null : tidy(who));
const NAME_THEM = "Say whose trip it is, or choose Mine.";
const caps = (s: string) => s.toUpperCase();
function failed(editing: boolean | undefined, id: string) {
  return editing && !journeyById(id) ? "This trip was deleted on this phone." : "Couldn't save on this device. Storage may be full or blocked.";
}

/** Yes, unless this trip is saved with another seat: then you say whether it changes. */
async function seatMayChange(j: any) {
  const was: any = savedAlready(j);
  const [a, b] = [was, j].map((x) => [x?.coach, x?.seat].filter(Boolean).join(" "));
  return !a || !b || a === b || ask({ title: "You already have this trip", body: `It's saved with seat ${a}. Change it to ${b}? For someone travelling with you, choose whose trip it is instead.`, action: `Change to ${b}` });
}

/** A train you were already looking at: only where you board and get off is left to say. */
function RunDetails({ run, saved }: { run: any; saved: (j: any) => void }) {
  const [a, setA] = React.useState(run.from);
  const [b, setB] = React.useState(run.to);
  const h: any[] = run.halts;
  const at = (code: string) => h.findIndex((x) => x.code === code);
  const [from, to] = [h[at(a)], h[at(b)]];
  const pick = (id: string, label: string, value: string, set: (c: string) => void, list: any[]) => (
    <Field><FieldLabel htmlFor={id}>{label}</FieldLabel><NativeSelect id={id} value={value} onChange={(e) => set(e.target.value)}>{list.map((x) => <NativeSelectOption key={x.code} value={x.code}>{x.name}</NativeSelectOption>)}</NativeSelect></Field>
  );
  const base = {
    no: run.no, name: run.name, startDate: run.startDate, from: { code: from.code, name: from.name }, to: { code: to.code, name: to.name }, dep: from.dep, arr: to.arr,
    schedMin: Math.round((Date.parse(to.arr) - Date.parse(from.dep)) / 60000), km: to.km - from.km || null,
  };
  return (
    <div className="flex flex-col gap-5">
      {pick("run-from", "Board at", a, (c) => (setA(c), at(c) >= at(b) && setB(h[at(c) + 1].code)), h.slice(0, -1))}
      {pick("run-to", "Get off at", b, setB, h.slice(at(a) + 1))}
      <TrainDetails base={base} saved={saved} />
    </div>
  );
}

function TrainDetails({ base: j, editing, saved, back }: { base: any; editing?: boolean; saved: (j: any) => void; back?: () => void }) {
  const names = CLASS_NAMES as Record<string, string>;
  const classes: string[] = (j.classes?.length ? j.classes : ["SL", "3A", "2A", "1A", "CC", "2S"]).filter((c: string) => names[c]);
  const [v, setV] = React.useState({ cls: j.cls || "", coach: j.coach || "", seat: j.seat || "", pnr: j.pnr || "", notes: j.notes || "" });
  const [who, setWho] = React.useState<string | null>(j.for || null);
  const [err, setErr] = React.useState<string | null>(null);
  const put = (p: Partial<typeof v>) => setV((x) => ({ ...x, ...p }));
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (who !== null && !tidy(who)) return setErr(NAME_THEM);
    if (v.pnr && v.pnr.length !== 10) return setErr("A PNR has 10 digits. Leave it empty if you don't have it yet.");
    const details: any = { cls: v.cls || null, coach: caps(v.coach.trim()), seat: caps(v.seat.trim()), pnr: v.pnr, notes: v.notes.trim(), for: whose(who) };
    if (v.pnr !== (j.pnr || "")) Object.assign(details, { booking: null, pnrLinked: false }); // another PNR is another booking
    if (!editing && !(await seatMayChange({ ...j, ...details }))) return;
    const ok = editing ? updateJourney(j.id, onlyNew(j, details)) && journeyById(j.id) : addJourney({ ...j, ...details });
    ok ? saved(ok) : setErr(failed(editing, j.id));
  };
  return (
    <form onSubmit={save} className="flex flex-col gap-5">
      <Summary j={j}>{back ? <Button type="button" variant="secondary" size="sm" className="mt-3 bg-card" onClick={back}>Change train</Button> : null}</Summary>
      {j.booking && !editing ? <div className="flex flex-col gap-3"><BookingHead b={j.booking} /><Passengers b={j.booking} /></div> : null}
      <Field>
        <FieldLabel id="cls">Class</FieldLabel>
        <ToggleGroup type="single" spacing={2} aria-labelledby="cls" value={v.cls} onValueChange={(cls) => put({ cls })} className="flex-wrap">
          {classes.map((c) => <ToggleGroupItem key={c} value={c} title={names[c]} aria-label={names[c]} className="h-11 min-w-13 rounded-full! bg-secondary font-semibold data-[state=on]:bg-foreground data-[state=on]:text-background">{c}</ToggleGroupItem>)}
        </ToggleGroup>
        {v.cls ? <p className="text-[0.8125rem] text-muted-foreground">{names[v.cls]}</p> : null}
      </Field>
      <Row2>
        <Field><FieldLabel htmlFor="coach">Coach</FieldLabel><Input id="coach" placeholder="B2" maxLength={5} autoComplete="off" autoCapitalize="characters" value={v.coach} onChange={(e) => put({ coach: caps(e.target.value) })} /></Field>
        <Field><FieldLabel htmlFor="seat">Seat or berth</FieldLabel><Input id="seat" placeholder="34 LB" maxLength={10} autoComplete="off" autoCapitalize="characters" value={v.seat} onChange={(e) => put({ seat: caps(e.target.value) })} /></Field>
      </Row2>
      <Field><FieldLabel htmlFor="tpnr">PNR (optional)</FieldLabel><Input id="tpnr" inputMode="numeric" placeholder="10 digits" autoComplete="off" value={v.pnr} onChange={(e) => put({ pnr: e.target.value.replace(/\D/g, "").slice(0, 10) })} /></Field>
      <Whose value={who} onChange={setWho} />
      <Field><FieldLabel htmlFor="notes">Notes</FieldLabel><Textarea id="notes" rows={2} maxLength={200} placeholder="Who's picking you up, a food order, anything to remember" value={v.notes} onChange={(e) => put({ notes: e.target.value })} /></Field>
      {err ? <FieldError>{err}</FieldError> : null}
      <Button type="submit" size="lg"><BookmarkIcon />{editing ? "Save changes" : "Save trip"}</Button>
      <Kept>{j.pnrLinked ? "Kept only on this device. Track checks this PNR's status now and then until the chart is out, so changes reach you. Track's server doesn't log it, and keeps the answer for 5 minutes." : "Kept only on this device. Your PNR stays here unless you ask for its booking status."}</Kept>
    </form>
  );
}

/* ---------- flight: its number and day ---------- */

function FindFlight({ saved, scan }: { saved: (j: any) => void; scan: () => void }) {
  const [no, setNo] = React.useState("");
  const [day, setDay] = React.useState(todayFor("flight"));
  const [err, setErr] = React.useState<string | null>(null);
  const [got, setGot] = React.useState<any>(null);
  const seq = React.useRef(0);
  const out = React.useRef<HTMLDivElement>(null);
  // Another number or day: the flight found for the last one goes, so it can't be saved by mistake
  const changed = <T,>(set: (v: T) => void) => (v: T) => (set(v), seq.current++, setGot((g: any) => (g ? "changed" : null)));
  const look = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = no.toUpperCase().replace(/[\s-]+/g, "");
    if (!/^[A-Z0-9]{2}\d{1,4}[A-Z]?$/.test(raw)) return setErr("Flight numbers look like 6E 6254 or AI 101.");
    setErr(null);
    const mine = ++seq.current;
    setGot("wait");
    try {
      const r = await findFlight(raw, day);
      if (mine !== seq.current) return;
      setGot(r);
      requestAnimationFrame(() => out.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
    } catch (x: any) {
      if (mine !== seq.current) return;
      setGot(null);
      setErr(x instanceof ApiError && (x as any).code === "not_found" ? `No flight ${flightNo(raw)} on that day. Check the number and the date.` : x instanceof ApiError && x.message ? x.message : "Couldn't look the flight up just now. Try again in a moment.");
    }
  };
  return (
    <>
      <Item asChild className="press rounded-2xl border-0 bg-card p-4">
        <button type="button" onClick={scan} className="text-left">
          <ItemMedia variant="icon" className="size-11 rounded-2xl border-0 bg-flight-soft text-flight-foreground"><ScanLineIcon className="size-5" /></ItemMedia>
          <ItemContent><ItemTitle className="text-base">Add from a boarding pass</ItemTitle><ItemDescription>Scan it, or pick a PDF or photo. Old ones work too</ItemDescription></ItemContent>
          <ChevronRightIcon aria-hidden className="size-5 text-muted-foreground" />
        </button>
      </Item>
      <FieldSeparator className="my-1 *:data-[slot=field-separator-content]:bg-background">or by flight number</FieldSeparator>
      <form onSubmit={look} className="flex flex-col gap-3">
        <Field data-invalid={!!err}>
          <FieldLabel htmlFor="fno">Flight number</FieldLabel>
          <Input id="fno" autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={8} placeholder="e.g. 6E 6254" aria-invalid={!!err} value={no} onChange={(e) => changed(setNo)(e.target.value.toUpperCase())} className="tn text-lg font-semibold" />
          {err ? <FieldError>{err}</FieldError> : null}
        </Field>
        <DayField mode="flight" label="Day it leaves" value={day} onChange={changed(setDay)} adding />
        <Button type="submit" size="lg" disabled={got === "wait"}>{got === "wait" ? <Spinner /> : null}Find my flight<ArrowRightIcon /></Button>
      </form>
      <div ref={out} aria-live="polite" className="flex scroll-mt-4 flex-col gap-4 empty:hidden">
        {got === "wait" ? <Wait /> : null}
        {got === "changed" ? <Fine>You changed the search. Tap Find my flight again.</Fine> : null}
        {got?.note ? <Alert className="rounded-2xl border-0 bg-secondary"><InfoIcon /><AlertDescription>{got.note}</AlertDescription></Alert> : null}
        {got?.base ? <FlightDetails key={`${got.base.no}${got.base.startDate}`} base={got.base} saved={saved} /> : null}
      </div>
    </>
  );
}

function FlightDetails({ base: j, editing, saved }: { base: any; editing?: boolean; saved: (j: any) => void }) {
  const [v, setV] = React.useState({ code: j.bookingCode || "", seat: j.seat || "", notes: j.notes || "" });
  const [who, setWho] = React.useState<string | null>(j.for || null);
  const [err, setErr] = React.useState<string | null>(null);
  const clean = (s: string) => caps(s).replace(/[^A-Z0-9]/g, "");
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (who !== null && !tidy(who)) return setErr(NAME_THEM);
    if (v.code && !/^[A-Z0-9]{5,8}$/.test(v.code)) return setErr("Booking codes have 5 to 8 letters and numbers.");
    if (v.seat && !/^\d{1,2}[A-K]$/.test(v.seat)) return setErr("Seats look like 14C.");
    const fields = { bookingCode: v.code || null, seat: v.seat || null, notes: v.notes.trim() || null, for: whose(who) };
    if (!editing && !(await seatMayChange({ ...j, ...fields }))) return;
    const ok = editing ? updateJourney(j.id, onlyNew(j, fields)) && journeyById(j.id) : addJourney({ ...j, ...fields });
    ok ? saved(ok) : setErr(failed(editing, j.id));
  };
  return (
    <form onSubmit={save} className="flex flex-col gap-5">
      <Summary j={j} />
      <Row2>
        <Field><FieldLabel htmlFor="fcode">Booking code</FieldLabel><Input id="fcode" autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={8} placeholder="e.g. X7KQ2P" value={v.code} onChange={(e) => setV({ ...v, code: clean(e.target.value) })} /></Field>
        <Field><FieldLabel htmlFor="fseat">Seat</FieldLabel><Input id="fseat" autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={4} placeholder="e.g. 14C" value={v.seat} onChange={(e) => setV({ ...v, seat: clean(e.target.value) })} /></Field>
      </Row2>
      <Whose value={who} onChange={setWho} />
      <Field><FieldLabel htmlFor="fnotes">Notes</FieldLabel><Textarea id="fnotes" rows={2} maxLength={200} placeholder="Anything to remember" value={v.notes} onChange={(e) => setV({ ...v, notes: e.target.value })} /></Field>
      {err ? <FieldError>{err}</FieldError> : null}
      <Button type="submit" size="lg"><BookmarkIcon />{editing ? "Save changes" : "Save flight"}</Button>
      <Kept>Kept only on this device. Your booking code never leaves it.</Kept>
    </form>
  );
}
