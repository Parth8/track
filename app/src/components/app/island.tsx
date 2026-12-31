import * as React from "react";
import { PinIcon, PinOffIcon, PlaneIcon, TrainFrontIcon } from "lucide-react";
import { animate, AnimatePresence, motion, type PanInfo, useMotionValue, useTransform } from "motion/react";
import { ago, leftText, prefersReducedMotion } from "~/util.js";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { RIBBON_RING } from "@/components/app/bands";
import { Time } from "@/components/app/bits";
import { navigate, today, useRoute } from "@/lib/router";
import { samePin, togglePin, unpin, usePin } from "@/lib/pin";
import { useNow } from "@/lib/store";
import { cn } from "@/lib/utils";

/** One part of the capsule's main line: a time, a countdown, or words. */
function Part({ s }: { s: any }) {
  useNow(s.left ? 1000 : 60000);
  if (s.time) return <span className={s.soft ? "opacity-70" : ""}><Time iso={s.time} tz={s.tz} shift={s.shift || 0} approx={s.approx} /></span>;
  if (s.left) return <b className="font-semibold">{leftText(s)}</b>;
  if (s.strong != null) return <b className="font-semibold">{s.strong}</b>;
  if (s.soft != null) return <span className="opacity-70">{s.soft}</span>;
  return <>{s.text}</>;
}

/** How far along it is: the six colours fill the ring as far as it has got, with a dot at the very place, beating while it's live. Both move on together whenever it does. */
function Way({ p, live }: { p: number; live: boolean }) {
  const at = useMotionValue(prefersReducedMotion() ? p : 0);
  React.useEffect(() => {
    if (prefersReducedMotion()) return at.set(p);
    const go = animate(at, p, { duration: at.get() ? 1.6 : 1.1, ease: [0.32, 0.72, 0, 1] });
    return () => go.stop();
  }, [p]);
  const ring = useTransform(at, RIBBON_RING);
  const turn = useTransform(at, (v) => v * 360);
  return (
    <>
      <motion.i aria-hidden className="absolute inset-0 rounded-full" style={{ background: ring, mask: "radial-gradient(closest-side,#0000 calc(100% - 3.5px),#000 calc(100% - 3px))" }} />
      <motion.i aria-hidden data-at={p} className="absolute inset-0" style={{ rotate: turn }}>
        <i className="absolute -top-[2.5px] left-1/2 size-2 -translate-x-1/2 rounded-full bg-white shadow-[0_0_0_2px_oklch(0.13_0.02_262)]">{live ? <i className="absolute inset-0 animate-ping rounded-full bg-white/70" /> : null}</i>
      </motion.i>
    </>
  );
}

/**
 * The live capsule: small, black and always there. A tap opens it over the page, another goes to the
 * trip; scrolling, or a tap elsewhere, tucks it away. Pinned, it's on every screen; on a trip's own
 * page it appears as the headline scrolls off.
 */
function Capsule({ d, pinned, open, act, under }: { d: any; pinned: boolean; open: () => void; act: () => void; under?: boolean }) {
  const [big, setBig] = React.useState(false);
  const box = React.useRef<HTMLDivElement>(null);
  const swiped = React.useRef(false);
  useNow(30000);
  React.useEffect(() => {
    if (!big) return;
    const y = window.scrollY;
    const tuck = (e: Event) => {
      if (e.type === "scroll" && e.target === document && Math.abs(window.scrollY - y) < 12) return;
      if (!(e.target instanceof Node) || e.target === document || !box.current?.contains(e.target)) setBig(false);
    };
    document.addEventListener("scroll", tuck, { passive: true, capture: true });
    document.addEventListener("pointerdown", tuck, true);
    return () => (document.removeEventListener("scroll", tuck, true), document.removeEventListener("pointerdown", tuck, true));
  }, [big]);
  // A saved copy says how old it is, so a reopened app never passes off old news as live
  const age = d.live && d.updatedAt ? Date.now() - Date.parse(d.updatedAt) : 0;
  const old = age > 3 * 60000;
  const I = d.mode === "flight" ? PlaneIcon : TrainFrontIcon;
  // Between two reports it goes on at the pace that gets it there at the time shown; the next report puts it right
  const [seen, eta] = [Date.parse(d.updatedAt || ""), Date.parse(d.eta || "")];
  const since = d.live && eta > seen ? Math.min(1, Math.max(0, (Date.now() - seen) / (eta - seen))) : 0;
  const p = d.progress == null ? null : Math.min(d.progress >= 1 ? 1 : 0.985, Math.max(0, d.progress + (1 - d.progress) * since));
  const pan = (_: unknown, i: PanInfo) => {
    if (Math.abs(i.offset.y) < 18) return;
    swiped.current = true;
    setTimeout(() => (swiped.current = false), 60);
    setBig(i.offset.y > 0);
  };
  const main = <span className="tn">{d.main.map((s: any, i: number) => <Part key={i} s={s} />)}</span>;
  return (
    <motion.div initial={{ y: -80, scale: 0.8 }} animate={{ y: 0, scale: 1 }} exit={{ y: -90, scale: 0.8 }} transition={{ type: "spring", stiffness: 380, damping: 30 }} className={cn("pointer-events-none fixed inset-x-0 z-40 flex justify-center px-4", under ? "top-[calc(env(safe-area-inset-top)+4rem)]" : "top-[max(0.5rem,env(safe-area-inset-top))]")}>
      <motion.div ref={box} layout onPan={pan} data-theme="dark" data-island="" transition={{ type: "spring", stiffness: 420, damping: 34 }} style={{ borderRadius: big ? 28 : 24, touchAction: "none" }} className="pointer-events-auto max-w-[26rem] overflow-hidden bg-[oklch(0.13_0.02_262)] text-white shadow-[0_10px_30px_oklch(0.15_0.04_262/40%),inset_0_0_0_1px_oklch(1_0_0/10%)]">
        <motion.button layout="position" type="button" aria-expanded={big} aria-label={`${d.spoken}${old ? ` Updated ${ago(d.updatedAt)}.` : ""} ${big ? (pinned && !under ? "Open this trip." : "Back to the top.") : "Show more."}`} onClick={() => swiped.current || (big ? (setBig(false), open()) : setBig(true))} className={cn("flex w-full items-center gap-2.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-white/60 focus-visible:ring-inset", big ? "p-4 pb-2" : "h-12 pr-4 pl-1.5")}>
          <span className={cn("relative grid shrink-0 place-items-center rounded-full", big ? "size-12" : "size-9", old && age > 20 * 60000 && "opacity-60")}>
            {p == null ? <i className="absolute inset-0 rounded-full bg-white/10" /> : <Way p={p} live={!!d.live && !old} />}
            <I className={big ? "size-5" : "size-4"} />
            {p == null && d.live && !old ? <i className="absolute top-0 right-0 size-2.5 animate-pulse rounded-full border-2 border-[oklch(0.13_0.02_262)] bg-success" /> : null}
          </span>
          {big ? (
            <span className="min-w-0 flex-1">
              <span className="tn block truncate text-[0.8125rem] text-white/70">{d.top}{old ? ` · ${ago(d.updatedAt)}` : ""}</span>
              <span className="block text-lg leading-snug font-semibold tracking-tight">{main}</span>
            </span>
          ) : <span className="line-clamp-2 min-w-0 text-[0.9375rem] leading-tight font-medium">{main}{old ? <span className="text-xs opacity-70"> · {ago(d.updatedAt)}</span> : null}</span>}
          {d.chip ? <Badge variant={d.chip.cls} className="shrink-0">{d.chip.text}</Badge> : null}
        </motion.button>
        {big ? (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.08 }} className="flex min-w-72 items-end justify-between gap-3 px-4 pb-4">
            <ul className="tn min-w-0 text-sm text-white/75">{(d.detail || []).map((t: string) => <li key={t}>{t}</li>)}</ul>
            <Button variant="secondary" size="sm" className="shrink-0" onClick={act}>{pinned ? <PinOffIcon /> : <PinIcon />}{pinned ? "Unpin" : "Pin"}</Button>
          </motion.div>
        ) : null}
      </motion.div>
    </motion.div>
  );
}

/** On every screen but the trip's own, which draws its own capsule under its bar. */
export function Island() {
  const pin = usePin();
  const r = useRoute();
  const own = r.screen === "status" && samePin(pin, { mode: r.mode!, no: r.no, date: r.date || today() });
  const home = r.screen === "home";
  const [off, setOff] = React.useState(false);
  React.useEffect(() => {
    setOff(false);
    if (!home) return;
    const look = () => setOff((document.querySelector("[data-morph]")?.getBoundingClientRect().bottom ?? -1) < 0);
    look();
    document.addEventListener("scroll", look, { passive: true });
    return () => document.removeEventListener("scroll", look);
  }, [home, !!pin]);
  const show = !!pin && !own && (!home || off); // Today's pass says it all already, until it scrolls off
  React.useLayoutEffect(() => {
    document.documentElement.style.setProperty("--island", show && !home ? "3.75rem" : "0px"); // pages keep room for it
  }, [show, home]);
  return <AnimatePresence>{show ? <Capsule key={`${pin.mode}${pin.no}${pin.date}`} d={pin.island} pinned open={() => navigate({ m: pin.mode, no: pin.no, d: pin.date, s: pin.stop || null })} act={unpin} /> : null}</AnimatePresence>;
}

/** On the trip's own page: once `anchor`, its headline, has scrolled off. */
export function OwnIsland({ run, island, anchor }: { run: { mode: any; no: string; date: string; stop?: string | null }; island: any; anchor: React.RefObject<HTMLElement | null> }) {
  const pin = usePin();
  const [off, set] = React.useState(false);
  React.useEffect(() => {
    const el = anchor.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => set(!e.isIntersecting && e.boundingClientRect.top < 0));
    io.observe(el);
    return () => io.disconnect();
  }, [anchor, !!island]);
  return <AnimatePresence>{off && island && (!pin || samePin(pin, run)) ? <Capsule d={island} under pinned={samePin(pin, run)} open={() => window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? "auto" : "smooth" })} act={() => togglePin(run, island)} /> : null}</AnimatePresence>;
}
