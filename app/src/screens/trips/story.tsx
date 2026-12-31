import * as React from "react";
import { ArmchairIcon, ArrowRightIcon, ArrowUpIcon, ClockIcon, DoorOpenIcon, GaugeIcon, GlobeIcon, LuggageIcon, MapPinIcon, PlaneIcon, PlayIcon, SignpostIcon, TicketIcon, TrainFrontIcon } from "lucide-react";
import { clock, delayChip, delayTone, duration, fmtMin, IST, LATE_FROM, tzOffset } from "~/util.js";
import { makerOf, typeLine, typeName } from "~/plane-facts.js";
import { planeInfo } from "~/api.js";
import { isTrackable, stopOf } from "~/journeys.js";
import { loadStationGeo, stationGeo } from "~/plans.js";
import { airportGeo, replayOf } from "~/places.js";
import { keepRunRecord, runRecord, stretches } from "~/trip-record.js";
import { PAST_NOTE, tzFrom, tzTo } from "~/trips.js";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Panel, SectionTitle, Time, toneInk } from "@/components/app/bits";
import { DelayLine } from "@/components/app/delay-charts";
import { FoldCard } from "@/components/app/fold";
import { HeightChart } from "@/components/app/height-chart";
import { RouteMap } from "@/components/app/route-map";
import { Tiles } from "@/components/app/tiles";
import { linkTo } from "@/lib/router";
import { openReplay } from "@/lib/sheets";
import { cn } from "@/lib/utils";
import { PlanePhoto } from "../status/plane-photo";

const n = (x: number) => Math.round(x).toLocaleString("en-US");
const Fine = ({ children }: { children: React.ReactNode }) => <p className="px-1 text-sm text-muted-foreground">{children}</p>;

/** A past trip, from every saved fact: what was recorded is shown, what wasn't is said or left out, never estimated. */
export function Story({ j }: { j: any }) {
  const r = j.result || {};
  const ran = !!(r.depActual || r.arrActual);
  if (j.kind === "flight")
    return (
      <>
        {ran ? <Minutes j={j} /> : <Fine>{j.noTimes ? "Added from your boarding pass. A pass's code has no times." : "The times above are the schedule's."}{PAST_NOTE(j)}</Fine>}
        <FlightStory j={j} />
      </>
    );
  if (!ran) {
    const late = j.createdAt && Date.parse(j.createdAt) - Date.parse(j.dep) > 3 * 864e5;
    return <Fine>{late ? "You added this trip after it ran. Live records go back 4 days, so how it ran isn't known; the times above are the timetable's." : "We couldn't record how this trip ran. Track keeps a record when it can still see the run, up to 3 days after it starts. Open it in the app during or soon after your trip next time."}</Fine>;
  }
  return (
    <>
      {r.arrByYou ? <Fine>The arrival is as you told Track.</Fine> : null}
      {!r.complete ? <Fine>{r.arrActual ? "Recorded while the trip was on." : "Recorded while the trip was on. The railway never reported it getting in."}</Fine> : null}
      {!r.arrActual && r.depActual && isTrackable(j) ? <Button asChild className="h-auto min-h-11 py-2.5 whitespace-normal"><a {...linkTo({ m: "train", no: j.no, d: j.startDate, s: stopOf(j).code })}>{j.for ? `Did ${j.for}` : "Did you"} reach {stopOf(j).name}? Tell Track<ArrowRightIcon /></a></Button> : null}
      <TrainStory j={j} />
    </>
  );
}

const Replay = ({ j }: { j: any }) => (replayOf(j) ? <Button size="lg" onClick={() => openReplay(j)}><PlayIcon className="fill-current" />Replay the trip</Button> : null);

/** Each reported moment: when it was due, when it came. */
function Steps({ rows }: { rows: { key: string; name: string; sub: string; at: string | null; due: string | null; tz: string; d: number | null; quiet?: string }[] }) {
  return (
    <ol className="relative flex flex-col gap-4 before:absolute before:inset-y-3 before:left-[5px] before:w-0.5 before:bg-border">
      {rows.map((x) => {
        const tone = delayTone(x.d);
        const off = x.d != null && Math.abs(x.d) >= LATE_FROM;
        return (
          <li key={x.key} className="relative flex items-start gap-3 pl-6">
            <i aria-hidden className={cn("absolute top-1.5 left-0 size-3 rounded-full ring-4 ring-card", tone === "bad" ? "bg-destructive" : tone === "late" ? "bg-warning" : tone ? "bg-success" : "bg-muted-foreground/50")} />
            <span className="min-w-0 flex-1 leading-snug"><b className="block font-semibold">{x.name}</b><small className="tn block text-[0.8125rem] text-muted-foreground">{x.sub}</small></span>
            <span className="shrink-0 text-right leading-snug">
              <Time iso={x.at || x.due} tz={x.tz} className={cn("block font-semibold", !x.at && "text-muted-foreground")} />
              <small className={cn("tn block text-[0.8125rem]", x.d == null ? "text-muted-foreground" : toneInk[tone || ""])}>{x.d == null ? x.quiet : `${delayChip(x.d)?.text}${off && x.due ? ` · due ${clock(x.due, x.tz)}` : ""}`}</small>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

const STEPS: Record<string, string> = { out: "Left the gate", off: "Took off", on: "Landed", in: "At the gate" };
function Minutes({ j }: { j: any }) {
  const steps = (j.result?.steps || []).filter((x: any) => x.a || x.s);
  if (steps.length < 2) return null;
  return (
    <FoldCard title="Minute by minute" sub="Gate, take-off, landing, gate">
      <Steps rows={steps.map((x: any) => { const dep = x.k === "out" || x.k === "off"; return { key: x.k, name: STEPS[x.k], sub: dep ? j.from.code : j.to.code, at: x.a, due: x.s, tz: dep ? tzFrom(j) : tzTo(j), d: x.a && x.s ? Math.round((Date.parse(x.a) - Date.parse(x.s)) / 60000) : null, quiet: x.a ? "Reported" : "Planned" }; })} />
    </FoldCard>
  );
}

function TrainStory({ j }: { j: any }) {
  const [, placed] = React.useReducer((n: number) => n + 1, 0);
  React.useEffect(() => void loadStationGeo().then(placed), []);
  const r = j.result || {};
  const st: any[] = r.stations || [];
  const legs: any[] = stretches(st);
  const kept = legs.filter((x) => Number.isFinite(x.lost));
  // (times are to the minute: over a short hop that swings the speed too far to say)
  const fastest = legs.filter((x) => x.km >= 20 && x.min >= 20).sort((a, b) => b.kmh - a.kmh)[0];
  const lost = [...kept].sort((a, b) => b.lost - a.lost)[0];
  const gained = [...kept].sort((a, b) => a.lost - b.lost)[0];
  const late = st.map((s) => s.d).filter(Number.isFinite);
  const worst = Math.max(...late);
  const g: any = stationGeo();
  const line = st.map((s) => g[s.c]).filter(Boolean).map((p: any) => [p[1], p[0]]);
  const tiles = [
    st.length > 2 && { Icon: MapPinIcon, value: st.length - 2, label: st.length === 3 ? "halt on the way" : "halts on the way" },
    fastest && { Icon: GaugeIcon, value: `${n(fastest.kmh)} km/h`, label: `fastest stretch, ${fastest.from} to ${fastest.to}` },
    late.length > 0 && worst >= 5 && { Icon: ClockIcon, value: `${fmtMin(worst)} late`, label: "the most it was behind" },
    lost && lost.lost >= 5 && { Icon: ClockIcon, value: `${fmtMin(lost.lost)} lost`, label: `${lost.from} to ${lost.to}` },
    gained && gained.lost <= -5 && { Icon: ClockIcon, value: `${fmtMin(-gained.lost)} made up`, label: `${gained.from} to ${gained.to}` },
    (r.fromPf || r.toPf) && { Icon: TrainFrontIcon, value: `${r.fromPf || "?"} to ${r.toPf || "?"}`, label: "platforms" },
  ];
  const at = st.findIndex((x) => x.d === worst);
  return (
    <>
      {st.length > 1 && g[st[0].c] && g[st.at(-1).c] && line.length > 1 ? <RouteMap earth={`${st[0].n} to ${st.at(-1).n}`} label={`${st[0].n} to ${st.at(-1).n}, through ${st.length - 2} halts`} badge={`${st[0].c} to ${st.at(-1).c}`} opts={{ mode: "train", line, fraction: 1, stops: st.filter((s) => g[s.c]).map((s) => ({ at: [g[s.c][1], g[s.c][0]], name: s.n })), still: true }} /> : null}
      <Replay j={j} />
      {st.length > 1 ? (
        <>
          {late.length > 1 ? (
            <Panel>
              <div><h3 className="font-semibold">Delay at each halt</h3><p className="text-sm text-muted-foreground">{worst >= LATE_FROM ? `Most late: ${fmtMin(worst)} at ${st[at].n}` : "On time all the way"}</p></div>
              <DelayLine points={st.map((x, i) => ({ label: x.c, km: i, value: Number.isFinite(x.d) ? x.d : null }))} label={`Delay at each halt, at most ${worst} minutes`} />
            </Panel>
          ) : null}
          <FoldCard title="Station by station" sub={`${st.length} halts, as they were reported`}>
            <Steps rows={st.map((x, i) => ({ key: `${x.c}${i}`, name: x.n, sub: [x.c, i === 0 ? "Boarded" : i === st.length - 1 ? "Got off" : null, x.pf ? `PF ${x.pf}` : null, x.sa && x.sd && i > 0 && i < st.length - 1 ? `${Math.round((Date.parse(x.sd) - Date.parse(x.sa)) / 60000)} min halt` : null].filter(Boolean).join(" · "), at: x.aa || x.ad || null, due: x.sa || x.sd || null, tz: IST, d: Number.isFinite(x.d) ? x.d : null, quiet: "No report" }))} />
          </FoldCard>
        </>
      ) : null}
      {tiles.some(Boolean) ? <><SectionTitle>The run in numbers</SectionTitle><Panel><Tiles list={tiles as any} /></Panel></> : null}
    </>
  );
}

function FlightStory({ j }: { j: any }) {
  const [, redraw] = React.useReducer((x: number) => x + 1, 0);
  const [geo, setGeo] = React.useState<any>(null);
  React.useEffect(() => void airportGeo().then(setGeo, () => {}), []);
  const rec: any = runRecord("flight", j.no, j.startDate) || {};
  const r = j.result || {};
  const seen = j.lastSeen || {};
  const step = (k: string) => (r.steps || []).find((s: any) => s.k === k)?.a || null;
  const [off, on] = [step("off"), step("on")];
  const airMin = off && on ? Math.round((Date.parse(on) - Date.parse(off)) / 60000) : 0;
  const model = j.aircraft || seen.plane;
  const plane = rec.plane || (model ? { model } : null);
  const known = plane?.model || plane?.code || plane?.reg;
  const track: any[] = (rec.track || []).filter((p: any) => Number.isFinite(p[0]) && Number.isFinite(p[1]));
  const [a, b] = [geo?.[j.from.code], geo?.[j.to.code]];
  const flown = track.length > 4;

  // The photo, once, from Planespotters (free); kept with the record so it shows offline next time
  React.useEffect(() => {
    if (!plane?.reg || rec.photo) return;
    let live = true;
    planeInfo(plane.reg).then((x: any) => {
      if (!x?.photo?.src) return;
      keepRunRecord("flight", j.no, j.startDate, { photo: { src: x.photo.src, link: x.photo.link, by: x.photo.by || null } });
      if (live) redraw();
    }).catch(() => {});
    return () => void (live = false);
  }, [plane?.reg]);

  const [gOut, gIn, tOut, tIn] = [rec.dep?.gate || seen.gate, rec.arr?.gate, rec.dep?.terminal || seen.terminal, rec.arr?.terminal];
  const both = (x: any, y: any, t = "") => (x && y ? `${t}${x} to ${t}${y}` : x || y ? `${t}${x || y}` : null);
  const where = (x: any, y: any, what: string) => (x && y ? `${what} at each end` : `${what} in ${x ? j.from.name : j.to.name}`);
  const [gates, terms] = [both(gOut, gIn), both(tOut, tIn, "T")];
  const belt = rec.arr?.belt || r.belt || seen.belt;
  const cabin: [string, number][] = ["first", "business", "economy"].filter((k) => rec.seats?.[k]).map((k) => [k, rec.seats[k]]);
  const seats = Object.values(rec.seats || {}).reduce((s: number, x) => s + Number(x), 0) as number;
  const landed = new Date(r.arrActual || j.arr || j.dep);
  const shift = j.noTimes ? 0 : tzOffset(tzTo(j), landed) - tzOffset(tzFrom(j), landed);
  const ete = rec.plan?.eteMin;
  const tiles = [
    airMin > 0 && { Icon: PlaneIcon, value: duration(airMin * 60000), label: ete ? `in the air, planned ${duration(ete * 60000)}` : "in the air" },
    rec.flown?.peakFt && { Icon: ArrowUpIcon, value: `${n(rec.flown.peakFt)} ft`, label: "highest it flew" },
    rec.flown?.topKmh && { Icon: GaugeIcon, value: `${n(rec.flown.topKmh)} km/h`, label: "fastest over the ground" },
    gates && { Icon: DoorOpenIcon, value: gates, label: where(gOut, gIn, "gate") },
    terms && { Icon: SignpostIcon, value: terms, label: where(tOut, tIn, "terminal") },
    belt && { Icon: LuggageIcon, value: `Belt ${belt}`, label: "for your bags" },
    !(airMin > 0) && ete && { Icon: PlaneIcon, value: duration(ete * 60000), label: "planned in the air" },
    seats > 0 && { Icon: ArmchairIcon, value: n(seats), label: cabin.map(([k, v]) => `${v} ${k}`).join(", ") },
    shift && { Icon: GlobeIcon, value: `${shift > 0 ? "+" : "−"}${duration(Math.abs(shift) * 60000)}`, label: `time change in ${j.to.name}` },
    rec.codeshares?.length && { Icon: TicketIcon, value: rec.codeshares.join(", "), label: "also sold as" },
  ];
  const climb = track.filter((p) => Number.isFinite(p[2]) && Number.isFinite(p[4]));
  const pts = off && climb.length >= 5 ? climb.map((p) => ({ at: Date.parse(off) + p[4] * 60000, ft: p[2], kmh: p[3] })) : null;
  const top = pts ? Math.max(...pts.map((p) => p.ft)) : 0;
  const maker = known ? plane.maker || makerOf(plane.code || plane.model) : null;
  // The same places on every past flight: what nobody reported is said, not silently missing
  const missing = j.noTimes ? [] : [gates ? null : "gates", terms ? null : "terminals", known ? null : "the plane", flown ? null : "the path it flew"].filter(Boolean);
  const u = rec.usual;
  return (
    <>
      {a && b ? <RouteMap earth={`${j.from.name} to ${j.to.name}`} label={flown ? `The path it flew, ${j.from.name} to ${j.to.name}` : `${j.from.name} to ${j.to.name} on the map`} badge={flown ? "The path it flew" : `${j.from.code} to ${j.to.code}`} opts={{ mode: "flight", line: [[a[1], a[0]], ...(flown ? track.map((p) => [p[0], p[1]]) : []), [b[1], b[0]]], fraction: 1, stops: [], ends: [{ name: j.from.name, at: [a[1], a[0]] }, { name: j.to.name, at: [b[1], b[0]] }], still: true }} /> : null}
      <Replay j={j} />
      {tiles.some(Boolean) ? <><SectionTitle>The flight in numbers</SectionTitle><Panel><Tiles list={tiles as any} /></Panel></> : null}
      {pts ? (
        <Panel>
          <h3 className="font-semibold">Height along the way</h3>
          <HeightChart pts={pts} top={top} until={null} idle={`Cruised at ${n(top)} ft`} read={(p: any) => [clock(new Date(p.at).toISOString(), tzFrom(j)), `${n(p.ft)} ft`, p.kmh ? `${n(p.kmh)} km/h` : null].filter(Boolean).join(" · ")} />
        </Panel>
      ) : null}
      {known ? (
        <Panel role="region" aria-label="Your plane">
          <h3 className="flex items-center gap-2 text-lg font-bold tracking-tight">{maker ? <Badge variant="info">{maker}</Badge> : null}{plane.model ? plane.model.replace(new RegExp(`^${maker} `), "") : typeName(plane.code) || "Plane"}</h3>
          {typeLine(plane.code) ? <p className="text-sm text-muted-foreground">{typeLine(plane.code)}</p> : null}
          {plane.reg ? <PlanePhoto photo={rec.photo} reg={plane.reg} /> : null}
          {plane.reg ? <Button asChild variant="secondary"><a {...linkTo({ m: "flight", reg: plane.reg })}>See {plane.reg} today<ArrowRightIcon /></a></Button> : <p className="text-sm text-muted-foreground">Its registration wasn't reported, so there's no photo of this very plane.</p>}
          {plane.regFrom === "position" ? <p className="text-[0.8125rem] text-muted-foreground">Found from its transponder: the one plane of this airline at FlightAware's position for the flight, flying this route.</p> : null}
        </Panel>
      ) : null}
      {missing.length ? <Fine>Not recorded for this flight: {missing.join(", ")}.</Fine> : null}
      {u?.n >= 3 ? (
        <Panel className="gap-1">
          <h3 className="font-semibold">The days before</h3>
          <p className="tn text-sm text-muted-foreground">In the {u.n} days before, this flight reached the gate within 15 minutes on {u.within15} of them, usually {u.median >= 5 ? `${fmtMin(u.median)} late` : u.median <= -5 ? `${fmtMin(-u.median)} early` : "on time"}{u.cancelled ? `; cancelled on ${u.cancelled}` : ""}.</p>
        </Panel>
      ) : null}
    </>
  );
}
