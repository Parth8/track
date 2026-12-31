import * as React from "react";
import { CameraIcon, CheckIcon, InfoIcon, PencilIcon, PlusIcon, RefreshCwIcon, TicketIcon } from "lucide-react";
import { motion } from "motion/react";
import { dayLabel, flightNo, IST, longDate, todayIn } from "~/util.js";
import { airportByCode, loadAirports } from "~/airports.js";
import { dateLegs, pastDates } from "~/bcbp.js";
import { catchUpFlight } from "~/catch-up.js";
import { addJourney, flightJourney, updateJourney } from "~/journeys.js";
import { get as getLive } from "~/live.js";
import { isOld, oldTrip, tripFor } from "~/old-trip.js";
import { drawBarcode, readFile, readText, scanCamera } from "~/pass-scan.js";
import { savePasses } from "~/passes.js";
import { myName, peopleBook } from "~/people.js";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { FieldError } from "@/components/ui/field";
import { Item, ItemContent, ItemDescription, ItemMedia, ItemTitle } from "@/components/ui/item";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { present } from "@/components/app/present";
import { Pills } from "@/components/app/segments";
import { toast } from "@/components/app/toast";
import { openWallet } from "@/lib/sheets";
import { cn } from "@/lib/utils";
import { Field, Ticket } from "./ticket";

type Step = { at: "start" } | { at: "camera" } | { at: "reading"; text: string } | { at: "review"; pass: any; img: string | null } | { at: "done"; p: any; trips: any[]; unsaved: boolean };

/** Add a boarding pass. old: opened to add past flights. trip: the flight it's for, if it's for one. */
export function openAddPass({ trip = null, old = false }: { trip?: any; old?: boolean } = {}) {
  present({ title: old ? "Add old boarding passes" : "Add a boarding pass", body: (close, change) => <AddPass trip={trip} old={old} close={close} title={(t) => change({ title: t })} /> });
}

function AddPass({ trip, old, close, title }: { trip: any; old: boolean; close: () => void; title: (t: string) => void }) {
  const [step, go] = React.useState<Step>({ at: "start" });
  const [err, setErr] = React.useState<string | null>(null);
  const file = React.useRef<HTMLInputElement>(null);
  const last = React.useRef<"file" | "camera" | null>(null); // how the last pass came in, for "the next one"
  const added = React.useRef<any[]>([]); // old passes made into trips in this sitting
  const alive = React.useRef(true);
  React.useEffect(() => ((alive.current = true), () => void (alive.current = false)), []);
  const start = () => (setErr(null), go({ at: "start" }));
  React.useEffect(() => {
    title(step.at === "camera" ? "Scan a boarding pass" : step.at === "review" ? (step.pass.parsed.legs.length > 1 ? `${step.pass.parsed.legs.length} flights on this pass` : "Is this right?") : step.at === "done" ? (added.current.length > 1 ? `${added.current.length} trips added` : "Trip added") : old ? "Add old boarding passes" : "Add a boarding pass");
  }, [step]);

  const found = async (codes: any[], typed = false) => {
    const pass = codes.find((c) => c.parsed);
    if (!pass) {
      go({ at: "start" });
      return setErr(typed ? "That isn't a boarding pass code. It starts with M1 or M2, then the passenger's name. Copy all of it." : codes.length ? "That code isn't a boarding pass. Boarding pass codes start with the passenger's name." : "No boarding pass code found. Try the PDF from the airline's email, or a screenshot where the whole code shows.");
    }
    setErr(null);
    go({ at: "reading", text: "Getting it ready…" });
    const img = await drawBarcode(pass.text, pass.format).catch(() => null); // else shown from its text when it can be drawn later
    if (alive.current) go({ at: "review", pass, img });
  };
  const read = async (f?: File) => {
    if (!f) return;
    last.current = "file";
    setErr(null);
    go({ at: "reading", text: `Reading ${f.name || "the pass"}…` });
    try {
      const codes = await readFile(f);
      if (alive.current) found(codes);
    } catch {
      if (!alive.current) return;
      go({ at: "start" });
      setErr(/pdf/i.test(f.type || f.name) ? "Couldn't open that PDF here. A screenshot of the pass works too." : "Couldn't read that file. A screenshot of the pass works too.");
    }
  };
  const again = () => (last.current === "camera" ? go({ at: "camera" }) : last.current === "file" ? file.current?.click() : start());
  return (
    <>
      <input ref={file} hidden type="file" accept="image/*,application/pdf,.pdf,.pkpass,application/vnd.apple.pkpass" onChange={(e) => (read(e.target.files?.[0]), (e.target.value = ""))} />
      {step.at === "start" ? <Start old={old} err={err} pick={() => file.current?.click()} scan={() => (setErr(null), go({ at: "camera" }))} paste={(t) => found(readText(t), true)} /> : null}
      {step.at === "reading" ? <p role="status" className="flex flex-col items-center gap-4 py-16 text-muted-foreground"><Spinner className="size-7 text-link" />{step.text}</p> : null}
      {step.at === "camera" ? <Camera found={(c) => ((last.current = "camera"), found([c]))} cancel={start} lost={() => (go({ at: "start" }), setErr("The camera isn't available. Allow it in your browser's settings, or choose a screenshot instead."))} /> : null}
      {step.at === "review" ? <Review key={step.pass.text} pass={step.pass} img={step.img} trip={trip} retry={start} close={close} done={(p, trips, unsaved) => (added.current.push(...trips), alive.current && go({ at: "done", p, trips, unsaved }))} /> : null}
      {step.at === "done" ? <Done step={step} all={added.current} camera={last.current === "camera"} next={again} close={close} /> : null}
    </>
  );
}

function Start({ old, err, pick, scan, paste }: { old: boolean; err: string | null; pick: () => void; scan: () => void; paste: (t: string) => void }) {
  const [text, setText] = React.useState("");
  const way = (I: any, title: string, sub: string, run: () => void, main: boolean) => (
    <Item key={title} asChild className={cn("press flex-1 basis-40 rounded-3xl p-5", main ? "rails bg-primary text-primary-foreground" : "bg-card")}>
      <button type="button" onClick={run} className="flex-col items-start text-left">
        <ItemMedia variant="icon" className={cn("size-12 rounded-2xl border-0", main ? "bg-primary-foreground/15" : "bg-flight-soft text-flight-foreground")}><I className="size-6" /></ItemMedia>
        <ItemContent className="basis-auto"><ItemTitle className="text-lg font-bold tracking-tight">{title}</ItemTitle><ItemDescription className={main ? "text-primary-foreground/90" : ""}>{sub}</ItemDescription></ItemContent>
      </button>
    </Item>
  );
  const ways = [way(TicketIcon, "Choose a pass", "Screenshot, photo, PDF or .pkpass", pick, !old), typeof navigator.mediaDevices?.getUserMedia === "function" ? way(CameraIcon, "Scan it", "Point the camera at the code", scan, old) : null];
  return (
    <div className="flex flex-col gap-4">
      <p className="text-muted-foreground">{old ? "Scan the code on each card, however old. Track makes the trip: no flight numbers to type." : "Any airline, any format: the PDF from the email, a screenshot, a photo of a printout, or a Wallet pass. Track reads the code on it. Old ones work too."}</p>
      <div className="flex flex-wrap gap-3">{old ? ways.reverse() : ways}</div>
      {err ? <FieldError>{err}</FieldError> : null}
      <Collapsible>
        <CollapsibleTrigger asChild><Button variant="ghost" className="-ml-3 text-muted-foreground">Paste the code's text instead</Button></CollapsibleTrigger>
        <CollapsibleContent className="overflow-hidden data-[state=closed]:animate-collapsible-up data-[state=open]:animate-collapsible-down">
          <div className="flex flex-col gap-3 p-1">
            <Textarea aria-label="The code's text" rows={3} spellCheck={false} autoCapitalize="characters" placeholder="M1SHARMA/ANANYA MS EQ7XK2P JAIBLR6E 0839 049Y026E0009 100" value={text} onChange={(e) => setText(e.target.value)} />
            <Button variant="secondary" onClick={() => paste(text)}><CheckIcon />Read it</Button>
          </div>
        </CollapsibleContent>
      </Collapsible>
      <p className="flex items-center gap-2 text-[0.8125rem] text-muted-foreground"><InfoIcon aria-hidden className="size-4 shrink-0" />Your pass stays on this phone. It isn't uploaded anywhere.</p>
    </div>
  );
}

function Camera({ found, cancel, lost }: { found: (c: any) => void; cancel: () => void; lost: () => void }) {
  const video = React.useRef<HTMLVideoElement>(null);
  React.useEffect(() => {
    let stop: (() => void) | null = null;
    let gone = false;
    scanCamera(video.current, (c: any) => ((stop = null), navigator.vibrate?.(30), found(c))).then((s: any) => (gone ? s?.() : (stop = s)), () => gone || lost()); // closed while it was still starting: off at once
    return () => ((gone = true), stop?.());
  }, []);
  return (
    <div className="flex flex-col gap-4">
      <div className="relative aspect-square overflow-hidden rounded-3xl bg-black">
        <video ref={video} playsInline muted aria-label="Camera" className="size-full object-cover" />
        <span aria-hidden className="absolute inset-10 rounded-3xl border-2 border-white/85 shadow-[0_0_0_100vmax_oklch(0_0_0/45%)]"><motion.i className="absolute inset-x-4 h-0.5 rounded-full bg-white shadow-[0_0_14px_3px_white]" animate={{ top: ["8%", "92%"] }} transition={{ duration: 1.8, repeat: Infinity, repeatType: "reverse", ease: "easeInOut" }} /></span>
      </div>
      <p className="text-center text-muted-foreground">Hold the code inside the frame. It reads on its own.</p>
      <Button size="lg" variant="secondary" onClick={cancel}>Cancel</Button>
    </div>
  );
}

/** The cities come from the airport list on this phone, a moment later the first time. */
function useCities() {
  const [, set] = React.useState(0);
  React.useEffect(() => void loadAirports().then(() => set(1), () => {}), []);
  return (code: string) => (airportByCode(code) as any)?.city || "";
}
const weekday = (d: string) => new Intl.DateTimeFormat("en-GB", { weekday: "long", timeZone: "UTC" }).format(new Date(`${d}T12:00:00Z`));

/** One flight of a pass, read back like the card it came from. */
function Leg({ p, l, img, format, unsure, stamped }: { p: any; l: any; img?: string | null; format?: string; unsure?: boolean; stamped?: boolean }) {
  const city = useCities();
  const mine = unsure ? null : tripFor(l.flight, l.date);
  const day = !l.date ? "Date unknown" : unsure ? longDate(l.date).replace(/^\S+ /, "") : `${dayLabel(`${l.date}T12:00:00Z`, "UTC")}${l.date.slice(0, 4) === todayIn(IST).slice(0, 4) ? "" : ` ${l.date.slice(0, 4)}`}`;
  return (
    <Ticket no={l.flight} date={l.date} day={day} from={{ code: l.from, city: city(l.from) }} to={{ code: l.to, city: city(l.to) }}>
      <dl className="grid grid-cols-[1fr_auto] gap-x-6 gap-y-3"><Field label="Passenger" value={p.name.full} /><Field label="Seat" value={l.seat} big={!stamped} className="text-right" /></dl>
      {stamped ? (
        <motion.span aria-hidden initial={{ scale: 2, opacity: 0, rotate: -24 }} animate={{ scale: 1, opacity: 1, rotate: -12 }} transition={{ type: "spring", stiffness: 420, damping: 20, delay: 0.25 }} className="absolute bottom-5 left-[52%] rounded-xl border-[3px] border-success-foreground px-3 py-1 text-center leading-tight text-success-foreground"><b className="block text-xl font-bold tracking-tight">Flown</b><small className="tn text-xs">{l.date}</small></motion.span>
      ) : (
        <>
          <dl className="mt-3 flex gap-8"><Field label="Booking" value={l.pnr} /><Field label="Seq" value={l.seq} /><Field label="Cabin" value={l.cabin} /></dl>
          {img ? <img src={img} alt="" className={cn("mx-auto mt-5 max-h-36", format === "pdf417" ? "w-full" : "w-36")} /> : null}
          {unsure ? null : <p className="mt-4 text-center"><Badge variant={mine ? "ok" : "info"}>{mine ? "Goes with your saved flight" : isOld(l.date) ? "Goes in your past trips" : "Not in My trips yet: Track adds it"}</Badge></p>}
        </>
      )}
    </Ticket>
  );
}

function Review({ pass, img, trip, retry, close, done }: { pass: any; img: string | null; trip: any; retry: () => void; close: () => void; done: (p: any, trips: any[], unsaved: boolean) => void }) {
  const p = pass.parsed;
  const leg = p.legs[0];
  const people = Object.values(peopleBook() as any).map((x: any) => x.name as string);
  const mine = myName();
  // Whose pass: yours, one of your people, or a new name from the pass itself
  const [who, setWho] = React.useState<string | null>(() => (trip ? trip.for || null : mine && p.name.full.toLowerCase().includes(mine.toLowerCase().split(" ")[0]) ? null : people.find((n) => p.name.first.toLowerCase() === n.toLowerCase()) || null));
  const names = [...new Set([...people, ...(p.name.first && !people.some((n) => n.toLowerCase() === p.name.first.toLowerCase()) ? [p.name.first] : [])])];
  // The year: on the pass, or close enough to today to be sure, else yours to say
  const [years] = React.useState<string[]>(() => pastDates(leg.day));
  // An issue date gives only the year's last digit: on an old pass, ten years earlier fits as well
  const [same] = React.useState<string[]>(() => (p.year === "pass" && isOld(leg.date) ? years.filter((d) => d <= leg.date && (+leg.date.slice(0, 4) - +d.slice(0, 4)) % 10 === 0) : []));
  const [asking, setAsking] = React.useState<boolean>(() => !!leg.date && (p.year ? same.length > 1 : years.length > 0));
  const [changing, setChanging] = React.useState(false);
  const [all, setAll] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);
  const choose = (d: string) => (dateLegs(p, d), (p.year = "you"), setAsking(false), setChanging(false));
  const old = asking || isOld(leg.date);
  const twoDigits = asking && same.length > 1;
  const shown = twoDigits ? same : all ? years : years.slice(0, 8);
  if (!asking && !shown.includes(leg.date) && years.includes(leg.date)) shown.push(leg.date);
  const yearShown = years.length && (asking || p.year === "you" || isOld(leg.date));

  const save = async () => {
    setBusy(true);
    setErr(null);
    try {
      let unsaved = false; // a trip storage wouldn't take
      const recs = await savePasses(p, { format: pass.format, img, who });
      // The flights, in My trips: found, or added from the live flight data (one lookup each)
      const past: any[] = [];
      for (const l of p.legs) {
        const t: any = tripFor(l.flight, l.date, who);
        const extra = { seat: l.seat || null, bookingCode: l.pnr || null, for: who };
        if (t) {
          const patch: any = {};
          if (!t.seat && l.seat) patch.seat = l.seat;
          if (!t.bookingCode && l.pnr) patch.bookingCode = l.pnr;
          if (Object.keys(patch).length) updateJourney(t.id, patch);
        } else if (isOld(l.date)) {
          const j = addJourney(await oldTrip(l, extra));
          if (j) catchUpFlight(j).catch(() => {}); // its times, gates and plane, looked up once
          j ? past.push(j) : (unsaved = true);
        } else if (!l.date) {
          // A pass whose date couldn't be read: no lookup (it would be for the wrong day), said plainly
          toast(`Saved. The pass doesn't say which day ${flightNo(l.flight)} flies, so no trip was added. Add the flight and the pass joins it.`);
        } else {
          try {
            const f: any = await getLive("flight", l.flight, l.date);
            if (!f?.departure?.sched) toast(`Saved. ${flightNo(l.flight)} on that day has no schedule yet, so no trip was added. Add the flight later and the pass joins it.`);
            else if (!addJourney(flightJourney(f, extra))) unsaved = true;
          } catch {
            toast(`Saved. ${flightNo(l.flight)} couldn't be looked up just now; add the flight and the pass will be with it.`);
          }
        }
      }
      if (past.length) return done(p, past, unsaved);
      close();
      toast(unsaved ? "Pass saved, but the trip couldn't be. Storage may be full or blocked." : recs.length > 1 ? "Boarding passes saved" : "Boarding pass saved", { label: "Show", run: () => openWallet({ flight: recs[0].flight, date: recs[0].date }) });
    } catch {
      setBusy(false);
      setErr("Couldn't save the pass on this phone.");
    }
  };
  const day = longDate(years[0] || leg.date || "2000-01-01").replace(/^\S+ /, "").replace(",", "");
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-4 pt-2">{p.legs.map((l: any, i: number) => <Leg key={i} p={p} l={l} img={i ? null : img} format={pass.format} unsure={asking} />)}</div>
      {!yearShown ? null : !asking && !changing ? (
        <div className="flex items-center justify-between gap-3"><p className="text-sm text-muted-foreground">{p.year === "pass" ? "Year worked out from the pass" : "Year picked by you"}</p><Button variant="secondary" size="sm" onClick={() => (setChanging(true), setAll(true))}><PencilIcon />Change year</Button></div>
      ) : (
        <div className="flex flex-col gap-2">
          <h3 id="year-q" className="font-semibold">{asking ? `Which year was ${day}?` : "Year"}</h3>
          {asking ? <p className="text-sm text-muted-foreground">{same.length > 1 ? `The code says the year ends in ${leg.date[3]}.` : "The code on a pass has the day but not the year."}</p> : null}
          <ToggleGroup type="single" spacing={2} aria-labelledby="year-q" value={asking ? "" : leg.date} onValueChange={(v) => v && choose(v)} className="grid w-full grid-cols-4">
            {shown.map((d) => <ToggleGroupItem key={d} value={d} aria-label={`${d.slice(0, 4)}, a ${weekday(d)}`} className="tn h-14 flex-col gap-0 rounded-2xl! bg-secondary data-[state=on]:bg-foreground data-[state=on]:text-background"><b className="text-base font-bold">{d.slice(0, 4)}</b><small className="text-xs opacity-75">{weekday(d).slice(0, 3)}</small></ToggleGroupItem>)}
            {all || years.length <= 8 || twoDigits ? null : <Button variant="ghost" className="h-14" onClick={() => setAll(true)}>Earlier</Button>}
          </ToggleGroup>
        </div>
      )}
      {trip && !p.legs.some((l: any) => l.flight === trip.no && l.date === trip.startDate) ? <Alert className="rounded-2xl border-0 bg-warning-soft text-warning-foreground"><InfoIcon /><AlertDescription className="text-warning-foreground">This pass is for {flightNo(leg.flight)}, not {flightNo(trip.no)}. It'll be saved with its own flight.</AlertDescription></Alert> : null}
      <div className="flex flex-col gap-2"><h3 className="font-semibold">Whose pass?</h3><Pills label="Whose pass?" value={who === null ? "*" : who} onChange={(v) => v && setWho(v === "*" ? null : v)} options={[{ value: "*", label: "Mine" }, ...names.map((n) => ({ value: n, label: `${n}'s` }))]} /></div>
      {err ? <FieldError>{err}</FieldError> : null}
      <div className="grid grid-cols-2 gap-2">
        <Button size="lg" variant="secondary" onClick={retry}><RefreshCwIcon />Try another</Button>
        <Button size="lg" disabled={asking || busy} onClick={save}>{busy ? <Spinner /> : old ? <PlusIcon /> : <CheckIcon />}{busy ? "Adding…" : old ? (p.legs.length > 1 ? "Add trips" : "Add trip") : p.legs.length > 1 ? "Save both" : "Save pass"}</Button>
      </div>
    </div>
  );
}

/** Added: the ticket, stamped, what it came to, and straight on to the next card. */
function Done({ step, all, camera, next, close }: { step: Extract<Step, { at: "done" }>; all: any[]; camera: boolean; next: () => void; close: () => void }) {
  const km = all.reduce((n, j) => n + (j.km || 0), 0);
  const t = step.trips;
  return (
    <div className="flex flex-col gap-5">
      {step.p.legs.map((l: any, i: number) => <div key={i} className="relative"><Leg p={step.p} l={l} stamped /></div>)}
      <p role="status" className="tn">{t.map((j) => `${j.from.name} to ${j.to.name}`).join(", ")} {t.length > 1 ? "are" : "is"} in your past trips.{all.length > 1 && km ? ` That's ${km.toLocaleString("en-US")} km from ${all.length} old trips.` : t[0].km ? ` ${t[0].km.toLocaleString("en-US")} km.` : ""}</p>
      {step.unsaved ? <FieldError>One flight couldn't be saved. Storage may be full or blocked.</FieldError> : null}
      <div className="grid grid-cols-2 gap-2"><Button size="lg" variant="secondary" onClick={close}><CheckIcon />Done</Button><Button size="lg" onClick={next}>{camera ? <CameraIcon /> : <TicketIcon />}{camera ? "Scan the next one" : "Add another"}</Button></div>
    </div>
  );
}
