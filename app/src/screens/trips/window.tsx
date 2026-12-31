import * as React from "react";
import { BuildingIcon, EyeIcon, LocateFixedIcon, LocateIcon, MoonIcon, MountainIcon, ShareIcon, SunriseIcon, SunsetIcon, WavesIcon, XIcon, type LucideIcon } from "lucide-react";
import { nearestCity, outside, outsideMap, placeOn, runPath } from "~/outside.js";
import { isFlight, stopOf } from "~/journeys.js";
import { sharedRun } from "~/know.js";
import { airportGeo } from "~/places.js";
import { clock, duration, greatCircle, IST, todayIn } from "~/util.js";
import { Button } from "@/components/ui/button";
import { Carousel, type CarouselApi, CarouselContent, CarouselItem } from "@/components/ui/carousel";
import { Spinner } from "@/components/ui/spinner";
import { Panel } from "@/components/app/bits";
import { present } from "@/components/app/present";
import { toast } from "@/components/app/toast";
import { sendFile } from "@/lib/share";
import { shortName } from "@/lib/trip";
import { cn } from "@/lib/utils";

type Point = { lon: number; lat: number; t: number };
type Seen = { kind: string; name: string; t: number; f: number; side: "left" | "right" | null; km: number | null; at: [number, number]; place?: [number, number]; line?: [number, number][]; more?: string; again?: boolean };
export type Way = { path: Point[]; mode: "flight" | "train"; from: string; to: string; seat?: string | null };

const LOOK: Record<string, [LucideIcon, string]> = { river: [WavesIcon, "#1d7fd6"], lake: [WavesIcon, "#0f8f9c"], city: [BuildingIcon, "#c2410c"], peak: [MountainIcon, "#7a3fc4"], sunrise: [SunriseIcon, "#d9480f"], sunset: [SunsetIcon, "#b83280"], moonrise: [MoonIcon, "#4553c9"], moonset: [MoonIcon, "#4553c9"], moon: [MoonIcon, "#4553c9"] };
/** A window seat's side, where its letter leaves no doubt: A is always the left window, K and L the right. */
const sideOf = (seat?: string | null) => (/\d+A$/.test(seat || "") ? "left" : /\d+[KL]$/.test(seat || "") ? "right" : null);
const title = (x: Seen, train: boolean) => (x.kind === "river" ? `${train ? "You cross" : "Over"} the ${x.name}${x.again ? " again" : ""}` : x.name);
/** A train goes by the clock; a plane crosses time zones, so by how long you've been on your way. */
const when = (x: Seen, w: Way) => (w.mode === "train" ? `about ${clock(new Date(x.t).toISOString(), IST)}` : `about ${duration(Math.round((x.t - w.path[0].t) / 300000) * 300000)} in`);
const where = (x: Seen, seat: string | null) => [x.side ? (x.side === seat ? `your side, the ${x.side}` : `on the ${x.side}`) : null, x.km != null && x.km >= 3 && x.kind !== "river" ? `${Math.round(x.km)} km away` : null, x.more].filter(Boolean).join(", ");

function useSeen(w: Way | null) {
  const [seen, set] = React.useState<Seen[] | null>(null);
  const key = w ? `${w.path.length}|${w.path[0]?.t}|${w.path.at(-1)?.t}` : "";
  React.useEffect(() => {
    let on = true;
    if (w && w.path.length > 1) outsideMap().then((m: any) => on && set(outside(w.path, m, w.mode) as Seen[]));
    return () => void (on = false);
  }, [key]);
  return seen;
}

const evenly = (line: number[][], t0: number, t1: number): Point[] => line.map(([lon, lat], i) => ({ lon, lat, t: t0 + ((t1 - t0) * i) / Math.max(1, line.length - 1) }));

/** A saved trip's way: a flight's straight one, a train's through its own stations. */
export function TripWindow({ j }: { j: any }) {
  const [way, set] = React.useState<Way | null>(null);
  const stop: any = stopOf(j);
  React.useEffect(() => {
    let on = true;
    (async () => {
      const base = { from: j.from.name, to: stop.name, seat: j.seat };
      if (isFlight(j)) {
        const g: any = await airportGeo();
        const [a, b, t0, t1] = [g[j.from.code], g[j.to.code], Date.parse(j.dep), Date.parse(j.arr)];
        if (on && a && b && t1 > t0 && !j.noTimes) set({ ...base, mode: "flight", path: evenly(greatCircle([a[1], a[0]], [b[1], b[0]], 96), t0, t1) });
      } else {
        const run: any = await sharedRun("train", j.no, todayIn(IST));
        const path = runPath(run, j.from.code, stop.code, j.dep) as Point[];
        if (on && path.length > 1) set({ ...base, mode: "train", path });
      }
    })().catch(() => {});
    return () => void (on = false);
  }, [j.id, j.dep, j.arr, stop.code]);
  return <OutsideCard way={way} />;
}
/** A flight's live page: the track it has flown, then straight on, at the times it's keeping. */
export function FlightWindow({ v }: { v: any }) {
  const way = React.useMemo<Way | null>(() => {
    const [t0, t1, o] = [Date.parse(v.depTime), Date.parse(v.arrTime), v.map?.opts];
    if (!o || !(t1 > t0) || !["pre", "air"].includes(v.phase)) return null;
    const path = o.done?.length > 1 && v.now > t0 && v.now < t1 ? [...evenly(o.done, t0, v.now), ...evenly(o.ahead, v.now, t1).slice(1)] : evenly(o.line, t0, t1);
    return { path, mode: "flight", from: v.depCity, to: v.arrCity, seat: null };
  }, [v.f, v.phase]);
  return <OutsideCard way={way} />;
}
/** A train's live page, to your stop. */
export function RunWindow({ run, from, to, toName, fromName }: { run: any; from: string; to: string; fromName: string; toName: string }) {
  const way = React.useMemo<Way | null>(() => {
    const path = runPath(run, from, to) as Point[];
    return path.length > 1 && path.at(-1)!.t > Date.now() ? { path, mode: "train", from: fromName, to: toName } : null;
  }, [run, from, to]);
  return <OutsideCard way={way} />;
}

/** On a trip: a few of the things that pass outside, and the way to see them all. */
export function OutsideCard({ way }: { way: Way | null }) {
  const seen = useSeen(way);
  if (!way || !seen || seen.length < 3) return null;
  const seat = sideOf(way.seat);
  const now = Date.now();
  const ahead = seen.filter((x) => x.t > now);
  // The ones worth a look first, then back in the order they come
  const RANK: Record<string, number> = { peak: 0, river: 1, sunrise: 1, sunset: 1, moonrise: 2, moon: 2, lake: 3, city: 3, moonset: 4 };
  const few = [...(ahead.length > 2 ? ahead : seen)].sort((a, b) => RANK[a.kind] - RANK[b.kind]).slice(0, 3).sort((a, b) => a.t - b.t);
  return (
    <Panel role="region" aria-label="Out of your window" data-theme="dark" className={cn(way.mode === "flight" ? "hue-flight" : "hue-aurora", "gap-4 border-0")}>
      <div>
        <h2 className="poster text-3xl leading-tight">Out of your window</h2>
        <p className="mt-1 text-sm font-medium opacity-85">{seen.length} things pass on the way. Works with no signal.</p>
      </div>
      <ul className="flex flex-col gap-3">
        {few.map((x) => {
          const [I] = LOOK[x.kind];
          return (
            <li key={x.kind + x.t} className="flex items-center gap-3">
              <span aria-hidden className="sticker size-10! rounded-xl! [&>svg]:size-5!"><I /></span>
              <span className="min-w-0 leading-snug"><b className="block font-semibold">{title(x, way.mode === "train")}</b><span className="tn block text-sm opacity-85">{[when(x, way), where(x, seat)].filter(Boolean).join(", ")}</span></span>
            </li>
          );
        })}
      </ul>
      <Button size="lg" className="self-start bg-white text-[#0d1033] hover:bg-white/90" onClick={() => openWindow(way, seen)}><EyeIcon />Look out</Button>
    </Panel>
  );
}

export const openWindow = (way: Way, seen: Seen[]) => present({ title: "Out of your window", full: "dark", body: (close) => <Window way={way} seen={seen} close={close} /> });

function Window({ way, seen, close }: { way: Way; seen: Seen[]; close: () => void }) {
  const box = React.useRef<HTMLDivElement>(null);
  const foot = React.useRef<HTMLDivElement>(null);
  const globe = React.useRef<Awaited<ReturnType<typeof import("~/space.js").space>> | null>(null);
  const [state, set] = React.useState<"loading" | "ready" | "failed">("loading");
  const [api, setApi] = React.useState<CarouselApi>();
  const [at, setAt] = React.useState(0);
  const [here, setHere] = React.useState<{ on: boolean; text?: string; next?: string } | null>(null);
  const watching = React.useRef<number | null>(null);
  const train = way.mode === "train";
  const seat = sideOf(way.seat);
  const [from, to] = [shortName(way.from), shortName(way.to)];
  const cards: (Seen | null)[] = [null, ...seen];
  React.useEffect(() => {
    let gone = false;
    let sizes: ResizeObserver | undefined;
    const line = way.path.map((p) => [p.lon, p.lat] as [number, number]);
    const route = { from: line[0], to: line.at(-1)!, line, kind: way.mode, flat: true, trips: 1, ends: [{ code: "a", name: from }, { code: "b", name: to }] };
    import("~/space.js").then(({ space }) => space(box.current!, [route], ["#ffd23f"], { ready: () => set("ready"), pick: () => {}, lost: () => set("failed") })).then((g) => {
      if (gone) return g.end();
      globe.current = g;
      sizes = new ResizeObserver(() => g.room(foot.current!.clientHeight - 48));
      sizes.observe(foot.current!);
    }, () => !gone && set("failed"));
    return () => {
      gone = true;
      sizes?.disconnect();
      globe.current?.end();
      globe.current = null;
      if (watching.current != null) navigator.geolocation.clearWatch(watching.current);
    };
  }, []);
  const show = (i: number) => {
    const x = cards[i];
    globe.current?.look(x ? { at: x.at, name: x.name, place: x.place, line: x.line } : null);
  };
  React.useEffect(() => {
    if (!api) return;
    const turn = () => (setAt(api.selectedScrollSnap()), show(api.selectedScrollSnap()));
    api.on("select", turn);
    // On your way already: open on what comes next
    const n = seen.findIndex((x) => x.t > Date.now());
    const go = n > 0 && way.path[0].t < Date.now() ? setTimeout(() => api.scrollTo(n + 1), 2600) : 0;
    const stay = () => clearTimeout(go); // you're looking at one already
    api.on("pointerDown", stay).on("select", stay);
    return () => (stay(), void api.off("select", turn).off("pointerDown", stay).off("select", stay));
  }, [api]);

  /** GPS works with no signal, in the air too. It stays on this phone. */
  const locate = () => {
    if (watching.current != null) {
      navigator.geolocation.clearWatch(watching.current);
      watching.current = null;
      return setHere(null);
    }
    if (!navigator.geolocation) return toast("This phone doesn't share where it is with web apps.");
    setHere({ on: true, text: "Finding you. In a plane, hold the phone by the window." });
    let first = true;
    watching.current = navigator.geolocation.watchPosition(async ({ coords: c }) => {
      const m = await outsideMap();
      const [city, on] = [nearestCity(m, c.longitude, c.latitude), placeOn(way.path, c.longitude, c.latitude)];
      const off = !on || on.km > (train ? 25 : 250);
      const next = off ? null : seen.find((x) => x.f > on.f + 0.002);
      setHere({
        on: true,
        text: [city ? (city.km < 5 ? `Over ${city.name}`.replace("Over", train ? "At" : "Over") : `${Math.round(city.km)} km from ${city.name}`) : "Far from any city", c.altitude != null && c.altitude > 1500 ? `${Math.round(c.altitude / 100) * 100 > 0 ? (Math.round(c.altitude / 100) * 100).toLocaleString("en-US") : 0} m up` : null, c.speed != null && c.speed > 5 ? `${Math.round(c.speed * 3.6)} km/h` : null].filter(Boolean).join(", "),
        next: off ? "You're not on this route yet." : next ? `Next: ${title(next, train)}` : undefined,
      });
      if (first) globe.current?.look({ at: [c.longitude, c.latitude], name: "You" });
      first = false;
    }, (e) => {
      if (e.code === 1) {
        if (watching.current != null) navigator.geolocation.clearWatch(watching.current);
        watching.current = null;
        setHere(null);
        toast("Location is off for Track. Turn it on in your phone's settings to see where you are.");
      } else if (first) setHere({ on: true, text: "No GPS yet. In a plane, hold the phone by the window." });
    }, { enableHighAccuracy: true, maximumAge: 5000, timeout: 30000 });
  };
  const x = cards[at];
  const share = async () => sendFile(await (globe.current?.picture({ title: x ? title(x, train) : `${from} to ${to}`, sub: x ? [when(x, way), where(x, null)].filter(Boolean).join(", ") : `${seen.length} things out of the window` }) ?? null), "out-of-the-window.png", "");
  const glass = "rounded-full bg-black/45 bg-none text-white backdrop-blur-xl hover:bg-black/65 hover:text-white";
  return (
    <div className="relative min-h-0 flex-1 overflow-hidden bg-[#02030a] text-white">
      <div ref={box} role="img" aria-label={x ? `${title(x, train)}, ${when(x, way)}` : `The way from ${from} to ${to}, from above`} className={cn("absolute inset-0 transition-opacity duration-700", state !== "ready" && "opacity-0")} />
      {state === "ready" ? null : (
        <div role="status" className="absolute inset-0 grid place-items-center content-center gap-3 p-8 text-center text-white/75">{state === "loading" ? <><Spinner className="size-7" />Bringing the earth</> : "The earth couldn't be drawn just now. What passes is listed below."}</div>
      )}
      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between p-4 pt-[max(1rem,env(safe-area-inset-top))] [&>*]:pointer-events-auto">
        <Button aria-pressed={!!here} className={cn(glass, "h-11 gap-2 px-4 font-semibold", here && "bg-white text-[#0d1033] hover:bg-white/90 hover:text-[#0d1033]")} onClick={locate}>{here ? <LocateFixedIcon /> : <LocateIcon />}Where am I?</Button>
        <div className="flex gap-2">
          {state === "ready" ? <Button size="icon" variant="ghost" aria-label="Share a picture" className={cn(glass, "size-11 [&_svg]:size-5")} onClick={share}><ShareIcon /></Button> : null}
          <Button size="icon" variant="ghost" aria-label="Close" className={cn(glass, "size-11 [&_svg]:size-5")} onClick={close}><XIcon /></Button>
        </div>
      </div>
      <div ref={foot} className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#04060d]/85 to-transparent pt-16 pb-[max(0.75rem,env(safe-area-inset-bottom))] [&_[data-slot=carousel]]:pointer-events-auto">
        {here?.text ? <p role="status" className="tn mx-4 mb-3 rounded-2xl bg-black/55 px-4 py-3 text-center text-[0.9375rem] font-semibold backdrop-blur-xl">{here.text}{here.next ? <span className="block text-sm font-medium opacity-80">{here.next}</span> : null}</p> : null}
        <Carousel setApi={setApi} opts={{ align: "center", containScroll: false }} aria-label="What passes, in the order it comes">
          <CarouselContent className="ml-0">
            {cards.map((c, i) => {
              const [I, ink] = c ? LOOK[c.kind] : [EyeIcon, "#0d1033"];
              return (
                <CarouselItem key={i} className="basis-auto px-1.5">
                  <button type="button" aria-pressed={at === i} onClick={() => api?.scrollTo(i)} className={cn("tap flex h-full w-76 items-center gap-3 rounded-3xl p-4 text-left backdrop-blur-xl transition-colors outline-none focus-visible:ring-3 focus-visible:ring-white/60", at === i ? "bg-white text-[#0d1033]" : "bg-black/45 text-white")}>
                    <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-2xl text-white [&_svg]:size-5" style={{ background: ink }}><I /></span>
                    <span className="min-w-0 leading-snug">
                      <b className="line-clamp-2 font-semibold">{c ? title(c, train) : `${from} to ${to}`}</b>
                      <span className="tn block text-sm opacity-75">{c ? when(c, way) : `${seen.length} things to look out for`}</span>
                      {c && where(c, seat) ? <span className="tn block text-sm opacity-75">{where(c, seat).replace(/^./, (l) => l.toUpperCase())}</span> : null}
                    </span>
                  </button>
                </CarouselItem>
              );
            })}
          </CarouselContent>
        </Carousel>
        <p className="mt-2 px-6 text-center text-xs text-white/60">{train ? "Times by the timetable and the latest report." : "On the direct way. A plane may fly another."} Map: Natural Earth. Earth: NASA.</p>
      </div>
    </div>
  );
}
