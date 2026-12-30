import * as React from "react";
import { ClapperboardIcon, PauseIcon, PlayIcon, PlusIcon, ShareIcon, UsersIcon, XIcon } from "lucide-react";
import { duel, frame, INK, record, scenes, videoKind, W } from "~/film.js";
import { earth } from "~/earth.js";
import { worldLines } from "~/globe.js";
import { loadPlans } from "~/plans.js";
import { myName } from "~/people.js";
import { tripLegs, tripRoutes } from "~/places.js";
import { prefersReducedMotion } from "~/util.js";
import { duelOf, film, packYear, readYear, yearFacts, yearText } from "~/year-facts.js";
import { HOME } from "~/move.js";
import { Button } from "@/components/ui/button";
import { present } from "@/components/app/present";
import { toast } from "@/components/app/toast";
import { saveFile } from "@/lib/share";
import { openAdd } from "@/lib/sheets";
import { cn } from "@/lib/utils";

const fonts = () => Promise.all([800, 700, 400].map((w) => document.fonts.load(`${w} 40px "Geist Variable"`)).concat(document.fonts.load(`700 40px "Comfortaa Variable"`))).catch(() => {});

/** One scene as it ends up, 1080 by 1920: the size of a story. */
function picture(scene: any) {
  const c = Object.assign(document.createElement("canvas"), { width: 1080, height: 1920 });
  frame(c.getContext("2d", { alpha: false })!, { scene, t: scene.pose || (scene.id === "open" ? 6 : 12), H: 1920, C: INK, mark: true } as any);
  return new Promise<Blob | null>((ok) => c.toBlob(ok, "image/png"));
}
async function sendFile(blob: Blob | null, name: string, text: string) {
  if (!blob) return toast("Couldn't make that picture here.");
  const file = new File([blob], name, { type: blob.type });
  try {
    if (navigator.canShare?.({ files: [file] })) return void (await navigator.share({ files: [file], text }));
  } catch (e) {
    if ((e as Error).name === "AbortError") return;
  }
  saveFile(blob, name);
  toast(blob.type.startsWith("image/") ? "Picture saved" : "Video saved");
}
/** A year as a link: everything in it sits after the #, which a browser never sends anywhere. */
async function sendYear(text: string, packed: string) {
  const words = `${text} ${HOME}?v=profile#${packed}`;
  try {
    if (navigator.share) return void (await navigator.share({ text: words }));
    await navigator.clipboard.writeText(words);
    toast("Link copied. It holds your totals and places, no trips or dates.");
  } catch (e) {
    if ((e as Error).name !== "AbortError") toast("Couldn't share that here.");
  }
}

export async function playYear(trips: any[], year: string) {
  const f: any = yearFacts(trips, year);
  const [{ routes }, legs, world, real]: any[] = await Promise.all([tripRoutes(f.list), tripLegs(f.list, loadPlans(), year), worldLines(), earth("-large").catch(() => null), fonts()]);
  const list: any[] = scenes({ ...film(f, routes, world, legs), real });
  const text = yearText(f);
  show(list, `Your ${year} in travel`, (hold) => (
    <>
      {videoKind() ? <Video list={list} name={`my-${year}-in-travel`} text={text} hold={hold} /> : null}
      <Button size="lg" variant="secondary" className="bg-white/15 text-white hover:bg-white/25" onClick={async () => sendFile(await picture(list.at(-1)), `my-${year}-in-travel.png`, text)}><ShareIcon />Share the picture</Button>
      <Button size="lg" variant="ghost" className="text-white hover:bg-white/15 hover:text-white" onClick={() => sendYear(`${text} Put yours beside it:`, packYear(f, myName()))}><UsersIcon />Compare with a friend</Button>
    </>
  ), () => real?.end());
}

export async function playFriend(packed: string, trips: any[]) {
  const friend: any = readYear(packed);
  if (!friend) return toast("That year's link is broken or cut short. Ask for it again.");
  await fonts();
  const f: any = yearFacts(trips, friend.year);
  const D: any = duelOf(friend, f);
  show(duel(D), `${friend.year} in travel: ${D.title}`, (_, close) =>
    f.list.length ? <Button size="lg" onClick={() => sendYear(`${yearText(f)} Here's mine beside yours:`, packYear(f, myName()))}><ShareIcon />Send yours back</Button>
      : <Button size="lg" onClick={() => (close(), openAdd())}><PlusIcon />Add your trips</Button>);
}

type Acts = (hold: (v: boolean) => void, close: () => void) => React.ReactNode;
const show = (list: any[], label: string, acts: Acts, end?: () => void) => void present({ title: label, full: "dark", body: (close) => <Player list={list} label={label} acts={acts} close={close} end={end} /> });

/** Plays the scenes full screen. Tap right or left to move, hold to pause. */
function Player({ list, label, acts, close, end }: { list: any[]; label: string; acts: Acts; close: () => void; end?: () => void }) {
  const still = prefersReducedMotion();
  const canvas = React.useRef<HTMLCanvasElement>(null);
  const bar = React.useRef<HTMLElement>(null);
  const it = React.useRef({ at: 0, t: 0, from: null as number | null, fromT: 0, held: false, stopped: still, busy: false, down: 0 }).current;
  const [at, setAt] = React.useState(0);
  const [stopped, stop] = React.useState(still);
  const s = list[at];
  const draw = React.useCallback(() => {
    const c = canvas.current;
    if (!c?.clientWidth) return;
    const dpr = Math.min(2, devicePixelRatio || 1);
    const [w, h] = [Math.round(c.clientWidth * dpr), Math.round(c.clientHeight * dpr)];
    if (c.width !== w || c.height !== h) [c.width, c.height] = [w, h];
    // A phone upright fills its screen; anything wider holds a 9:16 film, its colour running to the edges
    const k = Math.min(w / W, h / 1700);
    const left = (w - W * k) / 2;
    const x = c.getContext("2d", { alpha: false })!;
    x.setTransform(k, 0, 0, k, left, 0);
    frame(x, { scene: list[it.at], prev: it.from == null ? null : list[it.from], prevT: it.fromT, t: still ? Infinity : it.t, H: h / k, C: INK, bleed: left / k + 1 } as any);
  }, []);
  const go = React.useCallback((n: number) => {
    if (n < 0 || n >= list.length || n === it.at) return;
    Object.assign(it, { from: still ? null : it.at, fromT: it.t, at: n, t: 0 });
    setAt(n);
    draw();
  }, []);
  React.useEffect(() => {
    const size = new ResizeObserver(draw);
    size.observe(canvas.current!);
    let [id, last] = [0, 0];
    const tick = (now: number) => {
      const dt = Math.min(50, now - (last || now)) / 1000;
      last = now;
      const c = list[it.at];
      if (!it.held && !it.stopped && !it.busy && !document.hidden) {
        const was = it.t;
        it.t += dt;
        if (c.hits?.some((q: number) => was < q + 0.63 && it.t >= q + 0.63)) navigator.vibrate?.(12); // each stamp, where the phone can
        if (bar.current) bar.current.style.width = c.last ? "100%" : `${Math.min(100, (it.t / c.dur) * 100)}%`;
        it.t >= c.dur ? go(it.at + 1) : draw();
      }
      id = requestAnimationFrame(tick);
    };
    if (!still) id = requestAnimationFrame(tick);
    const key = (e: KeyboardEvent) => (e.key === "ArrowRight" || e.key === "ArrowLeft") && go(it.at + (e.key === "ArrowRight" ? 1 : -1));
    addEventListener("keydown", key);
    return () => (cancelAnimationFrame(id), size.disconnect(), removeEventListener("keydown", key), end?.());
  }, []);
  // A tap turns the card; a longer hold only pauses
  const side = (by: number) => ({
    onPointerDown: () => ((it.down = performance.now()), (it.held = true)),
    onPointerUp: () => void (it.held = false), onPointerCancel: () => void (it.held = false), onPointerLeave: () => void (it.held = false),
    onClick: () => ((!it.down || performance.now() - it.down < 350) && go(it.at + by), (it.down = 0)),
  });
  const ink = s.ink === "night" ? "text-[#0d1033]" : "text-white";
  const round = cn("tap size-10 rounded-full bg-current/12 hover:bg-current/20 [&_svg]:size-5", ink, ink === "text-white" ? "hover:text-white" : "hover:text-[#0d1033]");
  return (
    <div className="relative min-h-0 flex-1 bg-[#0d1033] select-none">
      <canvas ref={canvas} role="img" aria-label={label} className="absolute inset-0 size-full" />
      <p role="status" className="sr-only">{s.say}</p>
      <button type="button" aria-label="Previous card" disabled={!at} {...side(-1)} className="absolute inset-y-0 left-0 w-1/3 outline-none" />
      <button type="button" aria-label="Next card" disabled={!!s.last} {...side(1)} className="absolute inset-y-0 right-0 w-2/3 outline-none" />
      <div className={cn("pointer-events-none absolute inset-x-0 top-0 mx-auto flex max-w-xl flex-col gap-3 px-4 pt-[max(0.75rem,env(safe-area-inset-top))]", ink)}>
        <div aria-hidden className="flex gap-1">{list.map((x, i) => <span key={x.id} className="h-1 flex-1 overflow-hidden rounded-full bg-current/25"><i ref={i === at ? bar : undefined} className="block h-full rounded-full bg-current" style={{ width: i < at || (i === at && (s.last || still)) ? "100%" : 0 }} /></span>)}</div>
        <div className="pointer-events-auto flex justify-end gap-2">
          {s.last ? null : <Button variant="ghost" size="icon" aria-label="Share this card" className={round} onClick={async () => sendFile(await picture(s), `track-${s.id}.png`, s.say)}><ShareIcon /></Button>}
          {still || s.last ? null : <Button variant="ghost" size="icon" aria-label={stopped ? "Play" : "Pause"} className={round} onClick={() => ((it.stopped = !stopped), stop(!stopped))}>{stopped ? <PlayIcon className="fill-current" /> : <PauseIcon className="fill-current" />}</Button>}
          <Button variant="ghost" size="icon" aria-label="Close" className={round} onClick={close}><XIcon /></Button>
        </div>
      </div>
      {s.last ? <div className="absolute inset-x-0 bottom-0 mx-auto flex max-w-md animate-in flex-col gap-2 fade-in slide-in-from-bottom-4 px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] duration-500">{acts((v) => void (it.busy = v), close)}</div> : null}
    </div>
  );
}

function Video({ list, name, text, hold }: { list: any[]; name: string; text: string; hold: (v: boolean) => void }) {
  const [say, set] = React.useState("Make a video");
  const [busy, setBusy] = React.useState(false);
  const made = React.useRef<Blob | null>(null);
  const stop = React.useRef(new AbortController());
  React.useEffect(() => () => stop.current.abort(), []);
  const go = async () => {
    // Phones only open their share sheet straight from a tap, so the finished video waits for one
    if (made.current) return sendFile(made.current, `${name}.${made.current.type.includes("mp4") ? "mp4" : "webm"}`, text);
    setBusy(true);
    hold(true);
    try {
      made.current = await record(list, INK, { on: (k: number) => set(`Making your video, ${Math.round(k * 100)}%`), signal: stop.current.signal });
      set(made.current ? "Share the video" : "Make a video");
      setBusy(false);
    } catch {
      set("A video can't be made here"); // and stays off
    } finally {
      hold(false);
    }
  };
  return <Button size="lg" disabled={busy} onClick={go} className="tn bg-white text-[#0d1033] hover:bg-white/90"><ClapperboardIcon />{say}</Button>;
}
