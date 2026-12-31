import * as React from "react";
import { ArrowDownUpIcon, ArrowRightIcon, GlobeIcon, HashIcon, PlaneIcon, RouteIcon, ScanLineIcon, SparklesIcon, TrainFrontIcon } from "lucide-react";
import { motion, useAnimationControls } from "motion/react";
import { airportSource } from "~/airports.js";
import { flightRange, nowHHMM, trainRange } from "~/route-search.js";
import { stationSource } from "~/stations.js";
import { deviceZone } from "~/zones.js";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Panel, SectionTitle } from "@/components/app/bits";
import { DayField, todayFor } from "@/components/app/day-field";
import { goToPlace, type Place, PlaceField, PlacePair } from "@/components/app/place-field";
import { Page } from "@/components/app/screen";
import { Pills, Segments } from "@/components/app/segments";
import { isReg } from "@/lib/omni";
import { linkTo, navigate, useRoute, type Mode } from "@/lib/router";
import { openAddPass, openZones } from "@/lib/sheets";
import { cn } from "@/lib/utils";

/** What was looked up last, for "Edit number or date". */
let last: { mode: Mode; no: string; date: string } | null = null;
export function again(mode: Mode, no: string, date: string) {
  last = { mode, no, date };
  navigate({ m: mode });
}

const NUMBER = {
  train: {
    label: "Train number", hint: "12786", mode: "numeric" as const, max: 5, day: "When did it leave its first station?", go: "Check live status",
    clean: (v: string) => v.replace(/\D/g, "").slice(0, 5),
    wrong: (v: string) => (!v ? "Enter your train's 5-digit number, like 12786." : v.length !== 5 ? `Train numbers have exactly 5 digits. That one has ${v.length}.` : null),
  },
  flight: {
    label: "Flight number or plane", hint: "6E 6252 or VT-IIK", mode: "text" as const, max: 8, day: "Day it leaves", go: "Track flight",
    // "6e6252" becomes "6E 6252" as you type; a plane's registration (VT-IIK, N784AV) stays as typed
    clean: (v: string) => {
      const raw = v.toUpperCase().replace(/[^A-Z0-9-]/g, "");
      const x = raw.replace(/-/g, "").slice(0, 7);
      if ((raw.includes("-") && !/^[A-Z0-9]{2}-\d/.test(raw)) || (x.length > 2 && !/^[A-Z0-9]{2}\d/.test(x))) return raw.slice(0, 8);
      return x.length > 2 ? `${x.slice(0, 2)} ${x.slice(2)}` : x;
    },
    wrong: (v: string) =>
      isReg(v) ? null
      : !v ? "Enter a flight number, like 6E 6252."
      : /^\d+$/.test(v) ? "Add the airline's 2-character code first. For example 6E 6252 or AI 101."
      : !/^[A-Z0-9]{2}\d{1,4}[A-Z]?$/.test(v) ? "That doesn't look like a flight number. Try something like 6E 6252 or AI 101." : null,
  },
};
const TIMES = [["any", "Any time"], ["now", "Now"], ["05:00", "Morning"], ["12:00", "Afternoon"], ["17:00", "Evening"], ["21:00", "Night"], ["pick", "Pick a time"]];

export function Search() {
  const r = useRoute();
  const mode: Mode = r.mode || "train";
  const by = r.by;
  const fl = mode === "flight";
  const to = (p: Record<string, string | null>) => navigate({ m: mode, by: by === "route" ? "route" : null, ...p }, { replace: true, instant: true, keepScroll: true });
  return (
    <Page scene="city" title="Search" lead="Any train, any flight">
      <Panel className="gap-4">
        <Segments label="Train or flight" value={mode} onChange={(m) => to({ m })} options={[{ value: "train", label: <><TrainFrontIcon />Train</> }, { value: "flight", label: <><PlaneIcon />Flight</> }]} />
        <Pills label={`Find your ${mode} by`} value={by} onChange={(v) => v && to({ by: v === "route" ? "route" : null })} options={[{ value: "number", label: <><HashIcon className="size-4" />{fl ? "Flight number" : "Train number"}</> }, { value: "route", label: <><RouteIcon className="size-4" />From and to</> }]} />
        {by === "route" ? <ByRoute key={`r${mode}`} mode={mode} /> : <ByNumber key={`n${mode}`} mode={mode} />}
      </Panel>
      <SectionTitle>More</SectionTitle>
      <div className="grid grid-cols-2 gap-4">
        <Tool hue="hue-journey" Icon={GlobeIcon} title="Time zones" sub="Any time, in every place you add" onClick={() => openZones({ tz: deviceZone() })} />
        <Tool hue="hue-sun" Icon={ScanLineIcon} title="Scan a pass" sub="A boarding card becomes a trip" onClick={() => openAddPass()} />
        <Tool hue="hue-ask" Icon={SparklesIcon} title="Ask Track" sub="About a train, a flight or your trips" {...linkTo({ v: "ask" })} />
        <Tool hue="hue-train" Icon={RouteIcon} title="Plan the way" sub="Every leg of a trip in one journey" {...linkTo({ v: "plans" })} />
      </div>
    </Page>
  );
}

/** A tool, as something you can pick up. */
function Tool({ hue, Icon, title, sub, ...p }: { hue: string; Icon: typeof GlobeIcon; title: string; sub: string } & (React.ComponentProps<"a"> | React.ComponentProps<"button">)) {
  const look = cn(hue, "hue-soft press flex min-h-40 flex-col justify-between gap-4 rounded-3xl p-5 text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/60");
  const inner = <><span aria-hidden className="sticker"><Icon /></span><span><b className="block text-xl leading-tight font-bold tracking-tight">{title}</b><span className="mt-1 block text-[0.8125rem] leading-snug font-medium opacity-80">{sub}</span></span></>;
  return "href" in p ? <a {...(p as React.ComponentProps<"a">)} className={look}>{inner}</a> : <button type="button" {...(p as React.ComponentProps<"button">)} className={look}>{inner}</button>;
}

const Go = ({ children }: { children: React.ReactNode }) => <Button type="submit" size="lg">{children}<ArrowRightIcon /></Button>;

function ByNumber({ mode }: { mode: Mode }) {
  const m = NUMBER[mode];
  const was = last?.mode === mode ? last : null;
  const [no, setNo] = React.useState(() => (was ? m.clean(was.no) : ""));
  const [day, setDay] = React.useState(() => was?.date || todayFor(mode));
  const [bad, setBad] = React.useState<string | null>(null);
  const shake = useAnimationControls();
  const box = React.useRef<HTMLInputElement>(null);
  const plane = mode === "flight" && isReg(no.replace(/\s/g, ""));
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const x = no.replace(/\s/g, "");
    const wrong = m.wrong(x);
    if (wrong) {
      setBad(wrong);
      shake.start({ x: [0, -8, 7, -5, 3, 0], transition: { duration: 0.4 } });
      return box.current?.focus();
    }
    if (plane) return navigate({ m: "flight", reg: x });
    last = { mode, no: x, date: day };
    navigate({ m: mode, no: x, d: day });
  };
  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-4">
      <motion.div animate={shake} className="flex flex-col gap-2">
        <label htmlFor="q" className="text-sm font-medium">{m.label}</label>
        <Input id="q" ref={box} value={no} onChange={(e) => (setNo(m.clean(e.target.value)), setBad(null))} placeholder={m.hint} inputMode={m.mode} maxLength={m.max} autoComplete="off" autoCapitalize="characters" spellCheck={false} enterKeyHint="go" aria-invalid={!!bad} aria-describedby={bad ? "q-bad" : undefined} className="tn h-16 bg-secondary/70 text-3xl! font-bold tracking-tight shadow-none placeholder:text-xl placeholder:font-normal placeholder:tracking-normal" />
        {bad ? <FieldError id="q-bad">{bad}</FieldError> : null}
        {mode === "flight" && !bad ? <p className="text-[0.8125rem] text-muted-foreground">{plane ? "That's a plane: see what it is, who flies it, and its day." : "Or a plane's registration, like VT-IIK, painted near its tail."}</p> : null}
      </motion.div>
      {plane ? null : <DayField mode={mode} label={m.day} value={day} onChange={setDay} />}
      <Go>{plane ? "See this plane" : m.go}</Go>
    </form>
  );
}

const clamp = (d: string, [lo, hi]: [string, string]) => (d < lo ? lo : d > hi ? hi : d);

function ByRoute({ mode }: { mode: Mode }) {
  const r = useRoute();
  const fl = mode === "flight";
  const source: any = fl ? airportSource : stationSource;
  const range = (fl ? flightRange() : trainRange()) as [string, string];
  const known = (code: string): Place | null => (code ? source.byCode(code) || { code, name: code } : null);
  const [from, setFrom] = React.useState<Place | null>(() => known(r.from));
  const [to, setTo] = React.useState<Place | null>(() => known(r.to));
  const [day, setDay] = React.useState(() => clamp(r.date || todayFor(mode), range));
  const [time, setTime] = React.useState(() => r.time || "any");
  const [bad, setBad] = React.useState<string | null>(null);
  const [turns, setTurns] = React.useState(0);
  // Codes from the address: their names once the list is in
  React.useEffect(() => void source.load().then(() => (setFrom((p) => (p ? known(p.code) : p)), setTo((p) => (p ? known(p.code) : p))), () => {}), []);
  const shown = time === "any" || time === "now" || TIMES.some(([k]) => k === time) ? time : "pick";
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!from) return setBad(`Choose the ${source.noun} you're leaving from.`);
    if (!to) return setBad("Choose where you're going.");
    if (from.code === to.code) return setBad(`From and To are the same ${source.noun}. Pick a different one.`);
    navigate({ m: mode, from: from.code, to: to.code, d: day, t: time === "any" || (time === "now" && day !== todayFor(mode)) ? null : time });
  };
  const pick = (set: (p: Place | null) => void) => (p: Place | null) => (set(p), setBad(null));
  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-4">
      <div className="relative">
        <PlacePair>
          <PlaceField id="from" label="From" source={source} value={from} onChange={pick(setFrom)} onPicked={() => !to && goToPlace("to")} />
          <PlaceField id="to" label="To" source={source} value={to} onChange={pick(setTo)} onPicked={() => (document.activeElement as HTMLElement)?.blur()} />
        </PlacePair>
      </div>
      <Button type="button" variant="secondary" size="sm" className="-mt-2 self-end" disabled={!from && !to} onClick={() => (setFrom(to), setTo(from), setBad(null), setTurns(turns + 1))}><motion.span animate={{ rotate: turns * 180 }}><ArrowDownUpIcon /></motion.span>Swap</Button>
      {bad ? <FieldError>{bad}</FieldError> : null}
      <DayField mode={mode} label={fl ? "Day it leaves" : "Day you board"} value={day} onChange={setDay} range={range} />
      <div className="flex flex-col gap-2">
        <span className="text-sm font-medium">Leaving after</span>
        <Pills label="Leaving after" value={shown} onChange={(v) => v && setTime(v === "pick" ? nowHHMM() : v)} options={TIMES.filter(([k]) => k !== "now" || day === todayFor(mode)).map(([value, label]) => ({ value, label }))} />
        {shown === "pick" ? <Input type="time" step={300} aria-label="Leaving after" value={time} onChange={(e) => setTime(e.target.value || "any")} className="tn bg-secondary/70 shadow-none" /> : null}
      </div>
      <Go>{fl ? "Find flights" : "Find trains"}</Go>
    </form>
  );
}
