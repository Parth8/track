import * as React from "react";
import { flushSync } from "react-dom";
import { animate, motion, useMotionValue, useTransform } from "motion/react";
import { prefersReducedMotion } from "~/util.js";
import { isFlight } from "~/journeys.js";
import { Face, Time } from "@/components/app/bits";
import { dayText, endOfTrip, kindOf, linkToTrip, shortName } from "@/lib/trip";
import { cn } from "@/lib/utils";
import { PassStub, PassTop, usePass, type Pass } from "./pass";

const FLIP_PX = 240; // finger travel for a whole flip
type Flip = { to: string; dir: 1 | -1 };

/**
 * Your next trips as a stack of passes. The front one turns like a split-flap board, hinged at its
 * perforation: swipe up from there for the trip after it, down for the one before; the flap follows
 * your finger and falls back if you let go early. Arrow keys do the same.
 */
export function Deck({ deck }: { deck: any[] }) {
  const [front, setFront] = React.useState<string>(deck[0].id);
  const [flip, setFlip] = React.useState<Flip | null>(null);
  const p = useMotionValue(0);
  const link = React.useRef<HTMLAnchorElement>(null);
  const drag = React.useRef<{ x: number; y: number; dir: 0 | 1 | -1; hist: [number, number][] } | null>(null);
  const swiped = React.useRef(false);
  const at = Math.max(0, deck.findIndex((x) => x.id === front));
  const j = deck[at];
  const step = (n: number) => deck[(at + n + deck.length) % deck.length].id;
  const many = deck.length > 1;

  const start = (to: string, dir: 1 | -1) => {
    p.set(0);
    flushSync(() => setFlip({ to, dir }));
  };
  const finish = async (f: Flip, go: boolean) => {
    await animate(p, go ? 1 : 0, go ? { type: "spring", stiffness: 170, damping: 19, restDelta: 0.002 } : { duration: 0.22, ease: "easeOut" });
    flushSync(() => {
      if (go) setFront(f.to);
      setFlip(null);
    });
    p.set(0);
  };
  const turnTo = async (to: string, dir: 1 | -1) => {
    if (flip || to === j.id) return;
    if (prefersReducedMotion()) return setFront(to);
    start(to, dir);
    await finish({ to, dir }, true);
    link.current?.focus({ preventScroll: true });
  };

  const down = (e: React.PointerEvent) => {
    swiped.current = false;
    if (!many || flip || e.pointerType === "mouse" || !(e.target as Element).closest("[data-stub]")) return;
    drag.current = { x: e.clientX, y: e.clientY, dir: 0, hist: [] };
  };
  const move = (e: React.PointerEvent) => {
    const g = drag.current;
    if (!g) return;
    const dy = e.clientY - g.y;
    if (!g.dir) {
      if (Math.abs(e.clientX - g.x) > 12 && Math.abs(e.clientX - g.x) > Math.abs(dy)) return void (drag.current = null);
      if (Math.abs(dy) < 6) return;
      swiped.current = true;
      const dir = dy < 0 ? 1 : -1;
      if (prefersReducedMotion()) return (drag.current = null), setFront(step(dir));
      g.dir = dir;
      link.current?.setPointerCapture(e.pointerId);
      start(step(dir), dir);
    }
    const v = Math.max(0, Math.min(1, (-dy * g.dir) / FLIP_PX));
    g.hist = [...g.hist, [performance.now(), v] as [number, number]].slice(-5);
    p.set(v);
  };
  const up = () => {
    const g = drag.current;
    drag.current = null;
    if (!g?.dir || !flip) return;
    const [t1, p1] = g.hist[0] || [0, 0];
    const [t2, p2] = g.hist.at(-1) || [1, p.get()];
    finish(flip, p.get() > 0.42 || ((p2 - p1) / Math.max(1, t2 - t1)) * 1000 > 1.8);
  };

  const l = linkToTrip(j);
  const later = many ? [1, 2].map((k) => deck[(at + k) % deck.length]).filter((x, k, a) => x.id !== j.id && a.findIndex((y) => y.id === x.id) === k) : [];
  const next = flip && deck.find((x) => x.id === flip.to);
  return (
    <div>
      <a
        ref={link}
        {...l}
        onClick={(e) => (swiped.current || flip ? (e.preventDefault(), (swiped.current = false)) : l.onClick?.(e))}
        draggable={false}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onKeyDown={(e) => {
          const s = many && ({ ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 } as Record<string, 1 | -1>)[e.key];
          if (s) e.preventDefault(), turnTo(step(s), s);
        }}
        aria-roledescription={many ? "trip pass, one of several" : undefined}
        aria-description={many ? `${at + 1} of ${deck.length}. Swipe up for the next trip, or use the arrow keys.` : undefined}
        className={cn("relative z-10 block rounded-3xl outline-none drop-shadow-[0_14px_28px_oklch(0.3_0.08_255/22%)] select-none focus-visible:ring-[3px] focus-visible:ring-ring/50", !flip && "press")}
      >
        <Front key={`${j.id}${next?.id || ""}`} j={j} next={next || null} dir={flip?.dir || 1} p={p} first={at === 0} many={many} />
      </a>
      {later.length ? (
        <div role="group" aria-label="Coming up next">
          {later.map((x, k) => <Stub key={x.id} j={x} depth={k} onClick={() => turnTo(x.id, 1)} />)}
        </div>
      ) : null}
      {many ? (
        <div aria-hidden className="mt-3 flex justify-center gap-1.5">
          {deck.map((x) => <i key={x.id} className={cn("h-1.5 rounded-full transition-all duration-300", x.id === j.id ? "w-5 bg-primary" : "w-1.5 bg-foreground/20")} />)}
        </div>
      ) : null}
    </div>
  );
}

function Front({ j, next, dir, p, first, many }: { j: any; next: any; dir: 1 | -1; p: any; first: boolean; many: boolean }) {
  const a = usePass(j, first);
  return next ? <Turning a={a} j={next} dir={dir} p={p} /> : (
    <>
      <PassTop p={a} hero />
      <span className={cn("relative block", many && "touch-pan-x")}><PassStub p={a} /></span>
    </>
  );
}

/** Mid-turn: both passes, with one half of each on the flap. */
function Turning({ a, j, dir, p }: { a: Pass; j: any; dir: 1 | -1; p: any }) {
  const b = usePass(j, false);
  const [from, to] = dir > 0 ? [a, b] : [b, a]; // the one whose stub leads, and the one whose top does
  // Up: this stub folds up over its top, then the next pass's top lands. Down: the reverse
  const stub = useTransform(p, (v: number) => (dir > 0 ? Math.min(90, v * 180) : Math.max(0, Math.min(90, (1 - v) * 180))));
  const top = useTransform(p, (v: number) => -(dir > 0 ? Math.max(0, Math.min(90, (1 - v) * 180)) : Math.min(90, v * 180)));
  const cell = "col-start-1 row-start-1 relative min-w-0";
  const flap = "z-10 [backface-visibility:hidden] will-change-transform";
  return (
    <span className="grid [perspective:1400px]">
      <span className="grid">
        <span className={cell}><PassTop p={from} still /></span>
        <motion.span className={cn(cell, flap, "origin-bottom")} style={{ rotateX: top }}><PassTop p={to} still /></motion.span>
      </span>
      <span className="grid touch-pan-x">
        <span className={cell}><PassStub p={to} /></span>
        <motion.span className={cn(cell, flap, "origin-top")} style={{ rotateX: stub }}><PassStub p={from} /></motion.span>
      </span>
    </span>
  );
}

/** A later trip's edge, tucked under the front pass like cards in a wallet. */
function Stub({ j, depth, onClick }: { j: any; depth: number; onClick: () => void }) {
  const to = endOfTrip(j);
  const who = j.for ? String(j.for).replace(/^(dr|mr|mrs|ms|prof)\.?\s+/i, "").split(/\s+/)[0] : null;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`Bring ${j.for ? `${j.for}'s` : "your"} ${kindOf(j)} ${j.no} to the front: ${shortName(j.from.name)} to ${shortName(to.name)}`}
      style={{ marginInline: `${(depth + 1) * 0.5}rem`, zIndex: 5 - depth }}
      className={cn("press relative -mt-6 flex w-[calc(100%-var(--in))] items-center gap-3 rounded-b-3xl px-4 pt-9 pb-3 text-left shadow-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50", depth ? "[--in:2rem]" : "[--in:1rem]", isFlight(j) ? "bg-flight-soft text-flight-foreground" : "bg-train-soft text-train-foreground")}
    >
      <Face name={j.for || null} className="size-7" />
      <b className="tn flex-1 shrink-0 font-bold whitespace-nowrap tracking-tight">{j.from.code} <span aria-hidden className="font-medium opacity-60">to</span> {to.code}</b>
      <span className="tn min-w-0 truncate text-[0.8125rem] font-semibold">{who ? `${who} · ` : ""}{dayText(j.dep, j.depTz, { weekday: "short", day: "numeric" })}, <Time iso={j.dep} tz={j.depTz} /></span>
    </button>
  );
}
