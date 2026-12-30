import { motion } from "motion/react";
import { cn } from "@/lib/utils";

const BANDS = [1, 2, 3, 4, 5, 6].map((n) => `var(--band-${n})`);
export const RIBBON = `linear-gradient(${BANDS.map((c, i) => `${c} ${(i / 6) * 100}% ${((i + 1) / 6) * 100}%`).join(", ")})`;

/** The same six, round a ring, as far as `p` of the way. */
export const RIBBON_RING = (p: number) => `conic-gradient(${BANDS.map((c, i) => `${c} ${(i / 6) * p * 360}deg ${((i + 1) / 6) * p * 360}deg`).join(", ")}, oklch(1 0 0 / 14%) 0)`;

/** The way a trip runs: six tracks laid as far as it has got, dashes for the rest, and what's riding on them. */
export function Way({ done, children, className }: { done: number; children?: React.ReactNode; className?: string }) {
  const pct = Math.min(1, Math.max(0, done)) * 100;
  const spring = { type: "spring", stiffness: 50, damping: 18 } as const;
  return (
    <span aria-hidden className={cn("relative block h-8 flex-1", className)}>
      <i className="absolute inset-x-0 top-1/2 border-t-2 border-dashed border-current opacity-30" />
      <motion.i className="absolute top-1/2 left-0 h-3 -translate-y-1/2 rounded-full" style={{ background: RIBBON }} initial={{ width: 0 }} animate={{ width: `${pct}%` }} transition={spring} />
      <motion.span className="absolute top-1/2 grid size-8 -translate-1/2 place-items-center rounded-full bg-foreground text-background shadow-lg" initial={{ left: "6%" }} animate={{ left: `${Math.min(95, Math.max(6, pct))}%` }} transition={spring}>
        {children}
      </motion.span>
    </span>
  );
}

/** Track's mark: six tracks climbing one S-bend, side by side. `draw` lays them one after another. */
export function TrackMark({ className, draw }: { className?: string; draw?: boolean }) {
  return (
    <svg viewBox="0 0 64 64" aria-hidden className={cn("size-10", className)} fill="none" strokeWidth={5.2}>
      {BANDS.map((c, i) => {
        const r = 4 + i * 5; // the first bend turns up, the second away: what's tight on one is wide on the other
        const w = 33 - r;
        const d = `M${draw ? -4 : -90} ${32 + r}H15.5A${r} ${r} 0 0 0 ${15.5 + r} 32A${w} ${w} 0 0 1 48.5 ${32 - w}H68`;
        return draw ? (
          <motion.path key={c} d={d} style={{ stroke: c }} initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.7, delay: i * 0.07, ease: [0.32, 0.72, 0, 1] }} />
        ) : (
          <path key={c} d={d} style={{ stroke: c }} />
        );
      })}
    </svg>
  );
}
