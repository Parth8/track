import * as React from "react";
import { PauseIcon, PlayIcon, XIcon } from "lucide-react";
import { clock, dayLabel, delayTone, flightNo, fmtMin, IST, prefersReducedMotion } from "~/util.js";
import { isFlight, stopOf } from "~/journeys.js";
import { replayAt, replayOf } from "~/places.js";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { Postmark } from "@/components/app/postmark";
import { present } from "@/components/app/present";
import { Time } from "@/components/app/bits";
import { shortName } from "@/lib/trip";

const ReplayMap = React.lazy(() => import("./replay-map"));

/** A past trip, played back as it ran: only recorded times and places, on the real map. */
export function openReplay(j: any) {
  const data: any = replayOf(j);
  if (data) present({ title: `${j.from.name} to ${(isFlight(j) ? j.to : (stopOf(j) as any)).name}, played back`, full: "dark", body: (close) => <Replay j={j} data={data} close={close} /> });
}

function Replay({ j, data, close }: { j: any; data: any; close: () => void }) {
  const { pts, stops } = data;
  const fl = data.kind === "flight";
  const tz = fl ? j.depTz || IST : IST;
  const end: any = fl ? j.to : stopOf(j);
  const still = prefersReducedMotion();
  const [t0, t1] = [pts[0].t, pts[pts.length - 1].t];
  const RUN = Math.min(18000, 9000 + stops.length * 350); // ms on screen for the whole trip
  const [p, setP] = React.useState(0);
  const [on, play] = React.useState(!still);
  React.useEffect(() => {
    if (!on) return;
    let last = 0;
    let frame = requestAnimationFrame(function tick(now) {
      const step = Math.min(50, now - (last || now)) / RUN;
      last = now;
      setP((x) => Math.min(1, x + step));
      frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [on]);
  React.useEffect(() => void (p >= 1 && play(false)), [p >= 1]);
  const at: any = replayAt(pts, t0 + (t1 - t0) * p);
  const iso = new Date(t0 + (t1 - t0) * p).toISOString();
  const late = at.last.d;
  const line = fl
    ? p >= 1 ? `Landed in ${end.name}` : [at.last.ft > 0 ? `${at.last.ft.toLocaleString("en-US")} ft` : null, at.last.kmh > 0 ? `${Math.round(at.last.kmh).toLocaleString("en-US")} km/h` : null].filter(Boolean).join(" · ") || "On its way"
    : p >= 1 ? `Reached ${shortName(end.name)}` : at.halted ? `At ${at.last.name}` : `Left ${at.last.name}, next ${at.next.name}`;
  const tone = fl ? null : delayTone(late);
  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <React.Suspense fallback={null}><ReplayMap pts={pts} stops={stops} at={at} p={p} flight={fl} from={shortName(j.from.name)} to={shortName(end.name)} still={still} /></React.Suspense>
      <header className="pointer-events-none absolute inset-x-0 top-0 z-10 flex items-start gap-3 bg-linear-to-b from-background via-background/70 to-transparent p-5 pt-[max(1.25rem,env(safe-area-inset-top))] pb-16">
        <div className="min-w-0 flex-1"><h2 className="text-2xl font-bold tracking-tight text-balance">{shortName(j.from.name)} to {shortName(end.name)}</h2><p className="tn text-sm text-muted-foreground">{fl ? `Flight ${flightNo(j.no)}` : `Train ${j.no}`} · {dayLabel(j.dep, tz)}</p></div>
        <Button variant="secondary" size="icon" className="pointer-events-auto rounded-full" aria-label="Close" onClick={close}><XIcon className="size-5" /></Button>
      </header>
      {p >= 1 ? <div className="pointer-events-none absolute inset-0 z-10 grid place-items-center"><Postmark press code={end.code} kind={data.kind} at={new Date(t1).toISOString()} className="size-32 scale-150 bg-background/70 text-foreground" /></div> : null}
      <div className="glass absolute inset-x-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-10 mx-auto max-w-md rounded-3xl p-5">
        <div className="flex items-center justify-between gap-3"><Time iso={iso} tz={tz} className="text-3xl font-bold tracking-tight" />{tone ? <Badge variant={tone as any}>{tone === "ok" ? "On time" : `${fmtMin(Math.abs(late))} ${late > 0 ? "late" : "early"}`}</Badge> : null}</div>
        <p className="tn min-h-6 truncate text-muted-foreground">{line}</p>
        <div className="mt-3 flex items-center gap-4">
          <Button size="icon" className="rounded-full" aria-label={on ? "Pause" : p >= 1 ? "Play again" : "Play"} onClick={() => (!on && p >= 1 && setP(0), play(!on))}>{on ? <PauseIcon className="fill-current" /> : <PlayIcon className="fill-current" />}</Button>
          <Slider aria-label="Move through the trip" min={0} max={1000} value={[Math.round(p * 1000)]} onValueChange={([v]) => (play(false), setP(v / 1000))} />
        </div>
      </div>
    </div>
  );
}
