import * as React from "react";
import { ArrowRightIcon, BriefcaseBusinessIcon, CheckIcon, ChevronRightIcon, ClipboardPasteIcon, ClockIcon, DoorOpenIcon, GlobeIcon, InfoIcon, LuggageIcon, PlaneIcon, PlaneLandingIcon, PlaneTakeoffIcon, SendIcon, SunriseIcon, SunsetIcon, TicketIcon, TimerIcon, ArmchairIcon, BookmarkIcon, RefreshCcwDotIcon, type LucideIcon } from "lucide-react";
import { motion } from "motion/react";
import { atLocal, clock, dayLabel, duration } from "~/util.js";
import { airportWeather as fetchAirport, planeInfo, weatherAt } from "~/api.js";
import { airportWeather, flightView, heights, ticking } from "~/flight-view.js";
import { clean, flightMine, saveMine, valid } from "~/flight-mine.js";
import { addJourney, flightJourney, flightTrips } from "~/journeys.js";
import { historySummary } from "~/flight-insights.js";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Item, ItemContent, ItemDescription, ItemGroup, ItemMedia, ItemTitle } from "@/components/ui/item";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { Out, Panel, SectionTitle, Time, toneInk } from "@/components/app/bits";
import { Ticking } from "@/components/app/count";
import { HeightChart } from "@/components/app/height-chart";
import { FlightInsight } from "@/components/app/insight";
import { AirlineLogo } from "@/components/app/marks";
import { RouteMap } from "@/components/app/route-map";
import { onSky, Sky } from "@/components/app/sky";
import { toast } from "@/components/app/toast";
import { weatherLook } from "@/components/app/weather";
import { linkTo } from "@/lib/router";
import { cn } from "@/lib/utils";

/** What a traveller needs first changes with the flight. "|" starts the second column on a wide screen. */
const ORDER: Record<string, string> = {
  pre: "route inbound mine | insight plane times map",
  air: "map stats profile | route mine plane times",
  landed: "belt share route map | times plane mine insight",
  diverted: "map | route times",
};

export function Flight({ f, journey, now, after }: { f: any; journey?: any; now: number; after?: React.ReactNode }) {
  const v: any = React.useMemo(() => flightView(f, { journey, now }), [f, journey, now]);
  const [inboundOpen, setInbound] = React.useState(false);
  const where = React.useRef<HTMLDivElement>(null);
  const seeInbound = () => {
    setInbound(true);
    requestAnimationFrame(() => where.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };
  const { phase, dep, arr } = v;
  const parts: Record<string, React.ReactNode> = {
    route: <Route key="route" v={v} />,
    map: v.map ? <RouteMap key="map" opts={v.map.opts} label={v.map.label} badge={v.map.badge} live={v.map.live} note={v.map.note} tall={v.map.tall} /> : null,
    stats: v.stats.length ? <Stats key="stats" list={v.stats} /> : null,
    profile: phase === "air" ? <Profile key="profile" v={v} /> : null,
    belt: phase === "landed" && arr.belt ? <Belt key="belt" belt={arr.belt} /> : null,
    share: phase === "landed" && !v.unreported && "share" in navigator ? (
      <Button key="share" variant="secondary" size="lg" onClick={() => navigator.share({ text: `Landed in ${v.arrCity} at ${clock(v.lands || v.arrTime, v.arrTz)}. ${f.number}` }).catch(() => {})}><SendIcon />Tell someone you've landed</Button>
    ) : null,
    inbound: v.inbound ? <div key="inbound" ref={where} className="scroll-mt-20"><Inbound ib={v.inbound} open={inboundOpen} onOpen={setInbound} /></div> : null,
    mine: <Mine key={`mine${f.number}${f.date}`} f={f} />,
    times: v.times ? <GateToGate key="times" t={v.times} chart={phase === "landed" ? <Profile v={v} bare /> : null} /> : null,
    plane: v.plane ? <YourPlane key="plane" p={v.plane} /> : null,
    insight: (phase === "pre" || phase === "landed") && historySummary(f.history) ? <FlightInsight key="insight" f={f} depTz={v.depTz} arrTz={v.arrTz} /> : null,
  };
  const [one, two] = (ORDER[phase] || "route | times map").split("|").map((s) => s.trim().split(/\s+/).map((k) => parts[k]).filter(Boolean));
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <div className="flex min-w-0 flex-col gap-4">
        {f.status.servedStale ? (
          <Alert className="rounded-2xl border-0 bg-secondary"><InfoIcon /><AlertDescription>Showing the update from {f.status.checkedAt ? clock(f.status.checkedAt, v.depTz) : "a while ago"}. {f.status.note || "Live data is catching up."}</AlertDescription></Alert>
        ) : null}
        <Hero v={v} onContext={seeInbound} />
        {after}
        {one}
      </div>
      <div className="flex min-w-0 flex-col gap-4">
        {two}
        <Know v={v} />
        <Credit f={f} />
      </div>
    </div>
  );
}

/* ---------- the headline, under the sky it's flying in ---------- */

function Hero({ v, onContext }: { v: any; onContext: () => void }) {
  const { f, dep, arr, phase, banner: b } = v;
  const spot = v.located ? f.position : phase === "landed" ? arr : dep;
  const when = phase === "pre" ? Date.parse(v.depTime) : phase === "landed" ? Date.parse(v.arrTime) : v.now;
  const pct = Math.min(96, Math.max(4, v.fraction * 100));
  return (
    <Sky at={when || v.now} lat={spot.lat} lon={spot.lon} aria-live="polite" className="flex flex-col gap-5 p-5">
      <div className="flex items-center gap-3">
        <AirlineLogo no={f.number} day={f.date} />
        <div className="min-w-0 flex-1 leading-tight">
          <p className="truncate font-semibold">{v.depCity} to {v.arrCity}</p>
          <p className="truncate text-[0.8125rem] opacity-75">{f.airline.name}, {dayLabel(dep.sched, v.depTz)}</p>
        </div>
        {b.tone === "late" || b.tone === "bad" ? <span className={cn("size-2.5 shrink-0 rounded-full ring-4 ring-white/40", b.tone === "bad" ? "bg-destructive" : "bg-warning")} /> : null}
      </div>
      <div>
        <p className="text-[0.9375rem] font-semibold opacity-80">{b.lead}</p>
        <p className="text-[clamp(2.75rem,14vw,3.75rem)] leading-[1.05] font-bold tracking-tighter">
          {b.big.text ? b.big.text : b.big.time ? <Time iso={b.big.time} tz={b.big.tz} shift={b.big.shift} /> : <Ticking say={(n) => ticking(b.big, n)} />}
        </p>
        {b.subs.map((s: string) => <p key={s} className="mt-1 text-[0.9375rem] font-medium">{s}</p>)}
      </div>
      <div aria-hidden className="flex items-center gap-3">
        <b className="text-lg font-bold tracking-tight">{dep.code}</b>
        <div className="relative h-8 flex-1">
          <i className="absolute inset-x-0 top-1/2 border-t-2 border-dashed border-current opacity-30" />
          <motion.i className="absolute top-1/2 left-0 h-[3px] -translate-y-1/2 rounded-full bg-current" initial={{ width: 0 }} animate={{ width: `${v.fraction * 100}%` }} transition={{ type: "spring", stiffness: 50, damping: 18 }} />
          <motion.span className="absolute top-1/2 grid size-8 -translate-1/2 place-items-center rounded-full bg-foreground text-background shadow-lg" initial={{ left: "4%" }} animate={{ left: `${pct}%` }} transition={{ type: "spring", stiffness: 50, damping: 18 }}>
            <PlaneIcon className="size-4 rotate-45 fill-current" />
          </motion.span>
        </div>
        <b className="text-lg font-bold tracking-tight">{arr.code}</b>
      </div>
      {b.legend ? (
        <div className="tn -mt-2 flex justify-between gap-4 text-[0.8125rem] font-semibold">
          {b.legend.map((l: any, i: number) => <p key={i} className={i ? "text-right" : ""}>{l.text}{l.sub ? <span className="block font-medium opacity-75">{l.sub}</span> : null}</p>)}
        </div>
      ) : null}
      {b.context ? (
        <button type="button" onClick={onContext} className={cn(onSky, "press flex items-center gap-2 rounded-2xl py-3 text-left")}>
          <RefreshCcwDotIcon className="size-4 shrink-0" /><span className="flex-1">{b.context}</span><ChevronRightIcon className="size-4 shrink-0" />
        </button>
      ) : null}
    </Sky>
  );
}

/* ---------- both ends ---------- */

const CHIP: Record<string, LucideIcon> = { gate: DoorOpenIcon, belt: LuggageIcon };
function End({ e }: { e: any }) {
  const I = e.isDep ? PlaneTakeoffIcon : PlaneLandingIcon;
  return (
    <div className="flex gap-3">
      <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-flight-soft text-flight-foreground"><I className="size-5" /></span>
      <div className="min-w-0 flex-1">
        <p className="text-[0.9375rem] font-semibold">{e.city} <span className="text-muted-foreground">{e.code}</span></p>
        {e.name && e.name !== e.city ? <p className="text-[0.8125rem] text-muted-foreground">{e.name}</p> : null}
        {e.time ? (
          <p className="mt-2 flex flex-wrap items-baseline gap-x-2">
            <span className={cn("text-3xl leading-tight font-bold tracking-tight", toneInk[e.tone])}><Time iso={e.time} tz={e.tz} shift={e.shift} /></span>
            {e.was ? <s aria-label={`Originally ${clock(e.was, e.tz)}`} className="text-muted-foreground"><Time iso={e.was} tz={e.tz} /></s> : null}
          </p>
        ) : null}
        <p className={cn("text-[0.8125rem] text-muted-foreground", toneInk[e.noteTone])}>{e.note}</p>
        {e.yours ? <p className="tn text-[0.8125rem] text-muted-foreground">{e.yours}</p> : null}
        {e.chips.length ? (
          <div className="mt-3 flex flex-wrap gap-2">
            {e.chips.map((c: any) => {
              const C = CHIP[c.kind];
              return (
                <span key={c.kind} className={cn("tn flex items-center gap-2 rounded-xl px-3 py-1.5", c.kind === "terminal" ? "bg-secondary" : "bg-warning-soft text-warning-foreground")}>
                  {C ? <C className="size-4" /> : null}<span className="text-[0.8125rem]">{c.label}</span><b className="text-lg leading-none font-bold">{c.value}</b>
                </span>
              );
            })}
          </div>
        ) : null}
      </div>
    </div>
  );
}
function Route({ v }: { v: any }) {
  const { dep, arr } = v.ends;
  const facts = [v.blockMs > 0 ? duration(v.blockMs) : null, v.totalKm ? `${v.totalKm.toLocaleString("en-US")} km` : null, v.overnight ? "overnight" : null].filter(Boolean).join(" · ");
  return (
    <Panel role="region" aria-label="Times and gates" className="gap-4">
      <End e={dep} />
      <div className="flex items-center gap-3"><span aria-hidden className="flex w-10 justify-center"><i className="h-8 border-l-2 border-dashed" /></span><p className="tn text-[0.8125rem] text-muted-foreground">{facts}</p></div>
      <End e={arr} />
      {v.waiting.length ? (
        <Collapsible className="-mb-1 border-t pt-2">
          <CollapsibleTrigger className="flex min-h-11 w-full items-center gap-2 text-left text-[0.8125rem] text-muted-foreground"><span className="flex-1">Not announced yet: {v.waiting.map((w: any) => w[0]).join(", ")}</span><InfoIcon className="size-4 shrink-0" /></CollapsibleTrigger>
          <CollapsibleContent className="text-[0.8125rem] text-muted-foreground data-[state=closed]:animate-collapsible-up data-[state=open]:animate-collapsible-down"><ul className="flex flex-col gap-1.5 pb-2">{v.waiting.map((w: any) => <li key={w[0]}>{w[1]}</li>)}</ul></CollapsibleContent>
        </Collapsible>
      ) : null}
    </Panel>
  );
}

const Stats = ({ list }: { list: [string, string][] }) => (
  <Panel className="grid grid-flow-col auto-cols-fr gap-0 divide-x p-0 py-4">
    {list.map(([k, val]) => <div key={k} className="min-w-0 px-3 text-center"><p className="text-xs text-muted-foreground">{k}</p><p className="tn text-[0.9375rem] font-bold">{val}</p></div>)}
  </Panel>
);

const Belt = ({ belt }: { belt: string }) => (
  <div className="flex items-center gap-4 rounded-3xl bg-warning p-5 text-[oklch(0.25_0.05_70)]">
    <span className="tn text-6xl leading-none font-bold tracking-tighter">{belt}</span>
    <div><p className="font-semibold">Baggage belt</p><p className="text-[0.9375rem]">Your bags arrive here</p></div>
    <LuggageIcon aria-hidden className="ml-auto size-10 opacity-70" />
  </div>
);

function Profile({ v, bare }: { v: any; bare?: boolean }) {
  const h: any = heights(v);
  if (!h) return null;
  const body = <><p className="text-[0.8125rem] font-semibold text-muted-foreground">{h.title}</p><HeightChart {...h} /></>;
  return bare ? <div className="mt-4">{body}</div> : <Panel>{body}</Panel>;
}

/* ---------- folding sections ---------- */

function Fold({ title, preview, children, open, onOpen, start }: { title: string; preview?: React.ReactNode; children: React.ReactNode; open?: boolean; onOpen?: (o: boolean) => void; start?: boolean }) {
  return (
    <Accordion type="single" collapsible defaultValue={start ? "x" : undefined} {...(onOpen ? { value: open ? "x" : "", onValueChange: (x: string) => onOpen(!!x) } : {})}>
      <AccordionItem value="x" className="rounded-3xl border-0 bg-card px-5 shadow-[0_1px_2px_oklch(0.3_0.04_262/5%),0_8px_24px_oklch(0.3_0.04_262/5%)] dark:border dark:shadow-none">
        <AccordionTrigger className="items-center py-4 hover:no-underline">
          <span className="min-w-0"><span className="block text-base font-bold tracking-tight">{title}</span>{preview ? <span className="block text-[0.8125rem] font-normal text-muted-foreground">{preview}</span> : null}</span>
        </AccordionTrigger>
        <AccordionContent className="pb-5 text-[0.9375rem]">{children}</AccordionContent>
      </AccordionItem>
    </Accordion>
  );
}

function GateToGate({ t, chart }: { t: any; chart?: React.ReactNode }) {
  return (
    <Fold title="Gate to gate" preview={t.preview}>
      <ol>
        {t.rows.map((r: any, i: number) => (
          <li key={r.k} className="flex min-h-13 items-center gap-3">
            <span aria-hidden className="relative w-4 self-stretch">
              {i ? <i className={cn("absolute top-0 bottom-1/2 left-1/2 w-0.5 -translate-x-1/2", r.done ? "bg-flight" : "bg-border")} /> : null}
              {i < t.rows.length - 1 ? <i className={cn("absolute top-1/2 bottom-0 left-1/2 w-0.5 -translate-x-1/2", t.rows[i + 1].done ? "bg-flight" : "bg-border")} /> : null}
              <i className={cn("absolute top-1/2 left-1/2 size-3.5 -translate-1/2 rounded-full border-[3px]", r.done ? "border-flight bg-flight" : "border-border bg-card")} />
            </span>
            <span className="flex-1 font-medium">{r.label}</span>
            <span className="text-right leading-tight">
              <span className="block font-semibold">{r.was ? <s className="mr-2 text-[0.8125rem] font-normal text-muted-foreground"><Time iso={r.was} tz={r.tz} /></s> : null}<Time iso={r.at} tz={r.tz} shift={r.shift} /></span>
              <span className={cn("text-[0.8125rem] text-muted-foreground", toneInk[r.tone])}>{r.word}</span>
            </span>
          </li>
        ))}
      </ol>
      {t.note ? <p className="tn mt-2 text-[0.8125rem] text-muted-foreground">{t.note}</p> : null}
      {chart}
    </Fold>
  );
}

function Inbound({ ib, open, onOpen }: { ib: any; open: boolean; onOpen: (o: boolean) => void }) {
  return (
    <Fold title="Where's your plane" preview={ib.verdict ? <Badge variant={ib.verdict.cls} className="mt-1">{ib.verdict.text}</Badge> : ib.now} open={open} onOpen={onOpen}>
      <p><b className="tn">{ib.number || "The inbound flight"}</b> from {ib.from} brings the plane for this flight. {ib.now}</p>
      {ib.before ? <p className="mt-1 text-muted-foreground">{ib.before}</p> : null}
      <ol aria-label="The plane's day" className="mt-5 grid" style={{ gridTemplateColumns: `repeat(${ib.chain.length}, minmax(0,1fr))` }}>
        {ib.chain.map((c: any, i: number) => (
          <li key={i} className="relative flex flex-col items-center gap-1 text-center">
            {i ? <i aria-hidden className={cn("absolute top-1.5 right-1/2 h-0.5 w-full", ib.chain[i].done ? "bg-flight" : "bg-border")} /> : null}
            {!ib.chain[i].done && ib.chain[i - 1]?.done && ib.share > 0 && ib.share < 1 ? <motion.span aria-hidden initial={{ right: "150%" }} animate={{ right: `${150 - ib.share * 100}%` }} className="absolute top-1.5 z-10 translate-x-1/2 -translate-y-1/2 text-flight"><PlaneIcon className="size-5 rotate-45 fill-current" /></motion.span> : null}
            <i aria-hidden className={cn("relative size-3.5 rounded-full border-[3px]", c.done ? "border-flight bg-flight" : c.you ? "border-primary bg-card" : "border-border bg-card")} />
            <b className="tn mt-1 text-[0.9375rem]">{c.code}</b>
            <span className="tn text-xs text-muted-foreground">{c.sub}</span>
          </li>
        ))}
      </ol>
      {ib.link ? <Button asChild variant="secondary" className="mt-5 w-full"><a {...linkTo({ m: "flight", no: ib.link.no, d: ib.link.date })}>Track {ib.number}<ArrowRightIcon /></a></Button> : null}
    </Fold>
  );
}

function YourPlane({ p }: { p: any }) {
  const [a, set] = React.useState<any>(null);
  React.useEffect(() => {
    let on = true;
    set(null);
    if (p.reg) planeInfo(p.reg).then((x: any) => on && set(x), () => {});
    return () => void (on = false);
  }, [p.reg]);
  const more = a ? [a.variant ? `exact model ${a.variant}` : null, a.owner ? `owned by ${a.owner}` : null].filter(Boolean).join(", ") : "";
  const note = "mt-1 text-[0.8125rem] text-muted-foreground";
  return (
    <Fold title="Your plane" preview={p.preview} start>
      {p.swapped ? <Alert className="mb-3 rounded-2xl border-0 bg-warning-soft text-warning-foreground"><InfoIcon /><AlertDescription className="text-warning-foreground">{p.swapped}</AlertDescription></Alert> : null}
      <PlanePhoto photo={a?.photo} reg={p.reg} />
      <p className="flex items-center gap-2 text-lg font-bold">{p.maker ? <Badge variant="info">{p.maker}</Badge> : null}{p.short || "Plane to be confirmed"}</p>
      {p.line ? <p className={note}>{p.line}</p> : null}
      {p.usual ? <p className={note}>{p.usual}</p> : null}
      {p.reg ? (
        <>
          <p className={note}>The plane on this flight: <b className="tn text-foreground">{p.reg}</b>{more ? `, ${more}.` : ""}</p>
          {p.found ? <p className={note}>{p.found}</p> : null}
          <Button asChild variant="secondary" className="mt-4 w-full"><a {...linkTo({ m: "flight", reg: p.reg })}>See {p.reg} and its day<ArrowRightIcon /></a></Button>
        </>
      ) : <p className={note}>The airline picks the exact plane on the day. Its registration, photo and where it's been show here once it's assigned.</p>}
    </Fold>
  );
}
export function PlanePhoto({ photo, reg }: { photo?: any; reg: string }) {
  if (!/^https:\/\//.test(photo?.src || "")) return null;
  const link = /^https:\/\/([\w-]+\.)?planespotters\.net\//.test(photo.link || "") ? photo.link : "https://www.planespotters.net/";
  return (
    <figure className="mb-4">
      <img src={photo.src} alt={`${reg}, photographed`} loading="lazy" referrerPolicy="no-referrer" className="aspect-3/2 w-full rounded-2xl object-cover" />
      <figcaption className="mt-1.5 text-xs text-muted-foreground">Photo: <Out href={link}>{photo.by || "Planespotters"} / Planespotters.net</Out></figcaption>
    </figure>
  );
}

/* ---------- yours: booking code and seat, on this phone only ---------- */

function Mine({ f }: { f: any }) {
  const [saved, setSaved] = React.useState(() => flightTrips(f.number, f.date).length > 0);
  const save = () => {
    const m: any = flightMine(f);
    if (addJourney(flightJourney(f, { bookingCode: m.code || null, seat: m.seat || null }))) (setSaved(true), toast("Saved to My trips"));
  };
  return (
    <Panel role="region" aria-label="Your booking" className="gap-4">
      <div className="grid grid-cols-[1.4fr_1fr] gap-3">
        <Slot f={f} kind="code" Icon={TicketIcon} title="Booking code" hint="X7KQ2P" wrong="Booking codes have 5 to 8 letters and numbers." />
        <Slot f={f} kind="seat" Icon={ArmchairIcon} title="Seat" hint="14C" wrong="Seats look like 14C." />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[0.8125rem] text-muted-foreground">Kept on this phone only.</p>
        {saved ? <Button asChild size="sm" variant="secondary"><a {...linkTo({ m: "flight", v: "journeys" })}><CheckIcon />In My trips</a></Button> : <Button size="sm" onClick={save}><BookmarkIcon />Save to My trips</Button>}
      </div>
    </Panel>
  );
}
function Slot({ f, kind, Icon, title, hint, wrong }: { f: any; kind: "code" | "seat"; Icon: LucideIcon; title: string; hint: string; wrong: string }) {
  const [val, set] = React.useState<string>(() => (flightMine(f) as any)[kind] || "");
  const [bad, setBad] = React.useState<string | null>(null);
  const id = React.useId();
  const commit = (x = val) => {
    const y = clean[kind](x);
    if (y && !valid[kind](y)) return setBad(wrong);
    setBad(null);
    saveMine(f, { [kind]: y || null });
  };
  const paste = async () => {
    const m = /\b[A-Z0-9]{6}\b/.exec(((await navigator.clipboard.readText().catch(() => "")) || "").toUpperCase());
    if (!m) return setBad("No booking code on the clipboard. Type it in.");
    set(m[0]);
    commit(m[0]);
  };
  return (
    <Field data-invalid={!!bad} className="gap-1.5">
      <FieldLabel htmlFor={id} className="text-[0.8125rem] text-muted-foreground">{title}</FieldLabel>
      <InputGroup className="h-11 rounded-xl">
        <InputGroupAddon><Icon /></InputGroupAddon>
        <InputGroupInput id={id} value={val} placeholder={hint} aria-invalid={!!bad} autoCapitalize="characters" autoComplete="off" spellCheck={false} className="tn font-semibold placeholder:font-normal" onChange={(e) => (set(clean[kind](e.target.value)), setBad(null))} onBlur={() => commit()} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} />
        {kind === "code" && !val && "clipboard" in navigator ? <InputGroupAddon align="inline-end"><InputGroupButton aria-label="Paste" size="icon-sm" onClick={paste}><ClipboardPasteIcon /></InputGroupButton></InputGroupAddon> : null}
      </InputGroup>
      {bad ? <FieldError>{bad}</FieldError> : null}
    </Field>
  );
}

/* ---------- good to know ---------- */

const FACT: Record<string, LucideIcon> = { clock: ClockIcon, desk: BriefcaseBusinessIcon, timer: TimerIcon, seat: ArmchairIcon, ticket: TicketIcon, globe: GlobeIcon, airport: PlaneIcon, sunrise: SunriseIcon, sunset: SunsetIcon };

function Know({ v }: { v: any }) {
  const { dep, arr, phase } = v;
  const [wx, set] = React.useState<any>({});
  React.useEffect(() => {
    let on = true;
    const put = (k: string) => (w: any) => on && w && set((x: any) => ({ ...x, [k]: w }));
    const ask = (p: Promise<any>, k: string) => p.then(put(k), () => {});
    if (Number.isFinite(arr.lat)) ask(weatherAt(arr.lat, arr.lon), "arr");
    if (arr.icao && phase !== "cancelled") ask(fetchAirport(arr.icao), "arrAir");
    if (phase === "pre" && Number.isFinite(dep.lat)) ask(weatherAt(dep.lat, dep.lon), "dep");
    if (phase === "pre" && dep.icao) ask(fetchAirport(dep.icao), "depAir");
    return () => void (on = false);
  }, [dep.icao, arr.icao, dep.lat, arr.lat, phase]);
  const list: any[] = [
    (wx.arrAir && airportWeather(v, wx.arrAir, false)) || cityWeather(v, wx.arr, false),
    phase === "pre" ? (wx.depAir && airportWeather(v, wx.depAir, true)) || cityWeather(v, wx.dep, true) : null,
    darkness(v, wx.arr),
    ...v.facts,
  ].filter(Boolean);
  if (!list.length) return null;
  return (
    <section aria-labelledby="gtk" className="flex flex-col gap-3">
      <SectionTitle id="gtk">Good to know</SectionTitle>
      <Panel className="p-2">
        <ItemGroup>
          {list.map((n) => {
            const I = n.Icon || FACT[n.icon] || InfoIcon;
            return (
              <Item key={n.title} className="flex-nowrap items-start p-3">
                <ItemMedia variant="icon" className={cn("size-10 rounded-2xl border-0", n.tone === "warm" ? "bg-warning-soft text-warning-foreground" : "bg-flight-soft text-flight-foreground")}><I className="size-5" /></ItemMedia>
                <ItemContent className="min-w-0 gap-0.5">
                  <ItemDescription className="text-[0.8125rem]">{n.title}</ItemDescription>
                  <ItemTitle className="tn text-[0.9375rem]">{n.value}</ItemTitle>
                  {n.sub ? <ItemDescription className="line-clamp-none text-[0.8125rem]">{n.sub}</ItemDescription> : null}
                </ItemContent>
              </Item>
            );
          })}
        </ItemGroup>
      </Panel>
    </section>
  );
}
function sunDay(w: any, t: number, tz: string) {
  const i = w.daily.date.indexOf(new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date(t)));
  return i < 0 ? null : { rise: atLocal(w, w.daily.sunrise[i]), set: atLocal(w, w.daily.sunset[i]) };
}
/** The city forecast for the hour you're there, when the airport has no report of its own. */
function cityWeather(v: any, w: any, isDep: boolean) {
  if (!w?.hourly) return null;
  const tz = isDep ? v.depTz : v.arrTz;
  const t = Date.parse((isDep ? v.depTime : v.arrTime) || new Date(v.now).toISOString());
  const sun = sunDay(w, t, tz);
  const gaps = w.hourly.time.map((x: string) => Math.abs(atLocal(w, x) - t));
  const k = gaps.indexOf(Math.min(...gaps));
  const then = v.phase !== "landed" && gaps[k] < 90 * 60000;
  const temp = then ? w.hourly.temp[k] : w.current.temp;
  if (temp == null) return null;
  const look = weatherLook(then ? w.hourly.code[k] : w.current.code, then ? !sun || (t > sun.rise && t < sun.set) : w.current.isDay);
  return { Icon: look.Icon, title: `Weather in ${isDep ? v.depCity : v.arrCity}`, value: `${Math.round(temp)}°C`, sub: `${look.label[0].toUpperCase()}${look.label.slice(1)}. ${then ? (isDep ? "At take-off" : "At landing") : "Right now"}` };
}
function darkness(v: any, w: any) {
  if (!w?.daily || v.phase === "landed" || !v.arrTime) return null;
  const t = Date.parse(v.arrTime);
  const s = sunDay(w, t, v.arrTz);
  const at = (n: number) => clock(new Date(n).toISOString(), v.arrTz);
  if (s?.set && t > s.set) return { icon: "sunset", tone: "warm", title: "Landing after dark", value: `Sunset is ${at(s.set)}`, sub: `In ${v.arrCity}` };
  if (s?.rise && t < s.rise) return { icon: "sunrise", tone: "warm", title: "Landing before sunrise", value: `Sunrise is ${at(s.rise)}`, sub: `In ${v.arrCity}` };
  return null;
}

/** Everyone whose data is on this page, by name. */
function Credit({ f }: { f: any }) {
  const boards = (f.boards || []).filter((b: any) => /^https:\/\//.test(b.link || ""));
  return (
    <p className="px-1 text-xs leading-relaxed text-muted-foreground">
      Flight data by {String(f.status.source || "").startsWith("flightaware") ? <Out href="https://www.flightaware.com">FlightAware</Out> : <Out href="https://aerodatabox.com">AeroDataBox</Out>}
      {boards.map((b: any) => <React.Fragment key={b.link}>. {/^Flight data/.test(b.name) ? null : "Gates, belts and times from "}<Out href={b.link}>{b.name}</Out></React.Fragment>)}. Live positions from <Out href="https://adsb.lol">adsb.lol</Out> and <Out href="https://adsb.fi">adsb.fi</Out>.
    </p>
  );
}
