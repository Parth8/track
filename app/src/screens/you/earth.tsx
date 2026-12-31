import * as React from "react";
import { type LucideIcon, PlaneIcon, PlayIcon, ShareIcon, SquareIcon, SunMoonIcon, TrainFrontIcon, XIcon } from "lucide-react";
import { fromMap, space } from "~/space.js";
import { inYear, LIFETIME, tripLegs, tripRoutes } from "~/places.js";
import { videoKind } from "~/record.js";
import { prefersReducedMotion } from "~/util.js";
import { Button } from "@/components/ui/button";
import { Carousel, type CarouselApi, CarouselContent, CarouselItem } from "@/components/ui/carousel";
import { Spinner } from "@/components/ui/spinner";
import { Toggle } from "@/components/ui/toggle";
import { present } from "@/components/app/present";
import { yearName, Years } from "@/components/app/years";
import { Video } from "@/components/app/video";
import { sendFile } from "@/lib/share";
import { shortName } from "@/lib/trip";
import { cn } from "@/lib/utils";

type Route = { from: [number, number]; to: [number, number]; kind: "train" | "flight"; ends: { code: string; name: string }[]; trips: number; /** What its card says, when that isn't how often */ note?: string; Icon?: LucideIcon; line?: [number, number][]; at?: number };

const BANDS = ["#2f5dff", "#4fc3ff", "#3fdca4", "#ffd23f", "#ff8a35", "#ff4d6d"];

/** Your travel from space (js/space.js draws it), a card for each route at its foot. `title`: what its picture is called. */
export const openEarth = (routes: Route[], title = "My travels") => present({ title: `${title} in 3D`, full: "dark", body: (close) => <Earth title={title} routes={routes.map(tidy)} close={close} /> });
const tidy = (r: Route): Route => ({ ...r, ends: r.ends.map((e) => ({ ...e, name: shortName(e.name).replace(/ (Jn|Junction)$/i, "") })) });

/** Your travels, a year at a time or all of them. */
export const openTravels = (past: any[], year: string) => present({ title: "Your travels in 3D", full: "dark", body: (close) => <Travels past={past} first={year} close={close} /> });
function Travels({ past, first, close }: { past: any[]; first: string; close: () => void }) {
  const [year, pick] = React.useState(first);
  const [got, set] = React.useState<{ year: string; routes: Route[]; legs: any[] } | null>(null);
  React.useEffect(() => {
    let on = true;
    const mine = inYear(past, year);
    Promise.all([tripRoutes(mine), tripLegs(mine)]).then(([r, legs]: any[]) => on && set({ year, routes: r.routes, legs }));
    return () => void (on = false);
  }, [year]);
  const bar = <Years dark past={past} year={year} onChange={pick} className="pointer-events-auto px-4" />;
  if (!got) return <div className="flex-1 bg-[#02030a]" />;
  if (!got.routes.length)
    return <div className="relative grid flex-1 place-items-center bg-[#02030a] p-8 text-center text-white/75"><div className="absolute inset-x-0 top-0 flex flex-col gap-3 pt-[max(1rem,env(safe-area-inset-top))]"><Button size="icon" variant="ghost" aria-label="Close" className="mr-4 size-11 self-end rounded-full bg-white/10 text-white hover:bg-white/20 hover:text-white" onClick={close}><XIcon /></Button>{bar}</div>No routes to draw in {yearName(got.year)}.</div>;
  return <Earth key={got.year} title={got.year === LIFETIME ? "My travels" : `My ${got.year} travels`} routes={got.routes.map(tidy)} legs={got.legs} bar={bar} close={close} />;
}
/** The run or flight on a live map, on its real path. */
export const openMap = (opts: any, kind: "train" | "flight", title: string, note: string) => openEarth([fromMap(opts, kind, note)], title);

const words = (r: Route) => r.note || `${r.trips} trip${r.trips === 1 ? "" : "s"}`;

/** legs: each trip in turn (tripLegs), to play one after another. bar: what stands under the buttons. */
function Earth({ routes, title, legs = [], bar, close }: { routes: Route[]; title: string; legs?: any[]; bar?: React.ReactNode; close: () => void }) {
  const [playing, setPlaying] = React.useState<string | null>(null); // and what its button says
  const box = React.useRef<HTMLDivElement>(null);
  const globe = React.useRef<Awaited<ReturnType<typeof space>> | null>(null);
  const foot = React.useRef<HTMLDivElement>(null);
  const [tries, again] = React.useReducer((n: number) => n + 1, 0);
  const [state, set] = React.useState<"loading" | "ready" | "failed">("loading");
  const [api, setApi] = React.useState<CarouselApi>();
  const [at, setAt] = React.useState(0);
  const [real, setReal] = React.useState(false);
  const [flying, setFlying] = React.useState(false);
  const turnTo = React.useRef((_: number) => {});
  // "All of them" leads, when there's more than one
  const cards: (Route | null)[] = routes.length > 1 ? [null, ...routes] : routes;
  const first = cards.length - routes.length;
  const r = cards[at];
  turnTo.current = (n) => api?.scrollTo(n + first);
  const play = async (o?: { on: (k: number) => void; signal: AbortSignal }) => {
    setFlying(false);
    setPlaying("Stop");
    try {
      return (await globe.current?.play(legs, title, o ? { film: true, signal: o.signal, on: (k: number) => (o.on(k), setPlaying(`Making your video, ${Math.round(k * 100)}%`)) } : {})) as any;
    } finally {
      setPlaying(null);
    }
  };
  const share = async () => sendFile(await (globe.current?.picture({ title: r && first ? `${r.ends[0].name} to ${r.ends[1].name}` : title, sub: r ? words(r) : `${routes.length} routes${routes.some((x) => x.note) ? "" : `, ${trips} trips`}` }) ?? null), "track-earth.png", "");
  React.useEffect(() => {
    let gone = false;
    let sizes: ResizeObserver | undefined;
    set("loading");
    space(box.current!, routes, BANDS, { ready: () => set("ready"), pick: (n: number) => turnTo.current(n), lost: () => set("failed") }).then((g) => {
      if (gone) return g.end();
      globe.current = g;
      // Your routes keep to the part of the screen the cards leave
      sizes = new ResizeObserver(() => g.room(foot.current!.clientHeight - 48));
      sizes.observe(foot.current!);
    }, () => !gone && set("failed"));
    return () => {
      gone = true;
      sizes?.disconnect();
      globe.current?.end();
      globe.current = null;
      box.current?.replaceChildren();
    };
  }, [tries]);
  React.useEffect(() => {
    if (!api) return;
    const turn = () => {
      const i = api.selectedScrollSnap();
      setAt(i);
      setFlying(false);
      globe.current?.pick(i - first);
    };
    api.on("select", turn);
    return () => void api.off("select", turn);
  }, [api, first]);
  const glass = "rounded-full bg-black/45 bg-none text-white backdrop-blur-xl hover:bg-black/65 hover:text-white";
  const trips = routes.reduce((n, r) => n + r.trips, 0);
  return (
    <div className="relative min-h-0 flex-1 overflow-hidden bg-[#02030a] text-white">
      <div ref={box} role="img" aria-label={`The earth, with ${routes.length === 1 ? `${routes[0].ends[0].name} to ${routes[0].ends[1].name}` : `your ${routes.length} routes`} on it`} className={cn("absolute inset-0 cursor-grab transition-opacity duration-700 active:cursor-grabbing", state !== "ready" && "opacity-0")} />
      {state === "ready" ? null : (
        <div role="status" className="absolute inset-0 grid place-items-center content-center gap-3 p-8 text-center text-white/75">
          {state === "loading" ? <><Spinner className="size-7" />Bringing the earth</> : <>The 3D globe couldn't be drawn just now. The one on You still works.<Button variant="secondary" onClick={again}>Try again</Button></>}
        </div>
      )}
      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between p-4 pt-[max(1rem,env(safe-area-inset-top))] [&>*]:pointer-events-auto">
        {playing ? <Button className={cn(glass, "tn h-11 px-4 font-semibold")} onClick={() => globe.current?.stop()}><SquareIcon className="fill-current" />{playing}</Button> : <Toggle pressed={real} onPressedChange={(v) => (setReal(v), globe.current?.light(v))} className={cn(glass, "h-11 gap-2 px-4 font-semibold data-[state=on]:bg-white data-[state=on]:text-[#0d1033]")}><SunMoonIcon />Day and night now</Toggle>}
        <div className="flex gap-2">
          {state === "ready" && !playing ? <Button size="icon" variant="ghost" aria-label="Share a picture" className={cn(glass, "size-11 [&_svg]:size-5")} onClick={share}><ShareIcon /></Button> : null}
          <Button size="icon" variant="ghost" aria-label="Close" className={cn(glass, "size-11 [&_svg]:size-5")} onClick={close}><XIcon /></Button>
        </div>
      </div>
      {bar && !playing ? <div className="pointer-events-none absolute inset-x-0 top-[calc(max(1rem,env(safe-area-inset-top))+3.5rem)]">{bar}</div> : null}
      <div ref={foot} className={cn(playing && "invisible", "pointer-events-none absolute inset-x-0 bottom-0 [&_button]:pointer-events-auto [&_[data-slot=carousel]]:pointer-events-auto bg-gradient-to-t from-[#04060d]/85 to-transparent pt-16 pb-[max(0.75rem,env(safe-area-inset-bottom))]")}>
        {!r && legs.length > 1 && state === "ready" ? (
          <div className="mb-3 flex justify-center gap-2 px-4">
            {prefersReducedMotion() ? null : <Button size="lg" className="h-12 rounded-full bg-white px-6 font-semibold text-[#0d1033] shadow-xl hover:bg-white/90" onClick={() => void play()}><PlayIcon className="fill-current" />Play every trip</Button>}
            {videoKind() ? <Video id={`${title}|${JSON.stringify(legs.map((l) => l.at))}`} make={play} name="track-every-trip" text="" hold={() => {}} className={cn(glass, "h-12 rounded-full px-5 font-semibold")} /> : null}
          </div>
        ) : null}
        {r && !prefersReducedMotion() ? (
          <div className="mb-3 flex justify-center">
            <Button size="lg" className="h-12 rounded-full bg-white px-6 font-semibold text-[#0d1033] shadow-xl hover:bg-white/90" onClick={() => (flying ? globe.current?.land() : (setFlying(true), globe.current?.fly(at - first, () => setFlying(false))))}>
              {flying ? <SquareIcon className="fill-current" /> : r.kind === "train" ? <TrainFrontIcon /> : <PlaneIcon />}
              {flying ? "Stop" : r.kind === "train" ? "Ride this route" : "Fly this route"}
            </Button>
          </div>
        ) : null}
        <Carousel setApi={setApi} opts={{ align: "center", containScroll: false }} aria-label="Your routes">
          <CarouselContent className="ml-0">
            {cards.map((r, i) => {
              const I = r?.Icon || (r?.kind === "train" ? TrainFrontIcon : PlaneIcon);
              return (
                <CarouselItem key={i} className="basis-auto px-1.5">
                  <button type="button" aria-pressed={at === i} onClick={() => api?.scrollTo(i)} className={cn("tap flex h-full w-72 items-center gap-3 rounded-3xl p-4 text-left backdrop-blur-xl transition-colors outline-none focus-visible:ring-3 focus-visible:ring-white/60", at === i ? "bg-white text-[#0d1033]" : "bg-black/45 text-white")}>
                    {r ? <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-full text-[#0d1033] [&_svg]:size-5" style={{ background: BANDS[(i - first) % 6] }}><I /></span> : <span aria-hidden className="flex size-10 shrink-0 flex-col overflow-hidden rounded-full">{BANDS.map((c) => <i key={c} className="flex-1" style={{ background: c }} />)}</span>}
                    <span className="min-w-0">
                      <span className="block truncate font-semibold">{r ? `${r.ends[0].name} to ${r.ends[1].name}` : `All ${routes.length} route${routes.length === 1 ? "" : "s"}`}</span>
                      <span className="block text-sm opacity-70">{r ? words(r) : routes.some((x) => x.note) ? "The whole way" : `${trips} trips`}</span>
                    </span>
                  </button>
                </CarouselItem>
              );
            })}
          </CarouselContent>
        </Carousel>
        <p className="mt-2 text-center text-xs text-white/60">Earth by NASA Earth Observatory</p>
      </div>
    </div>
  );
}
