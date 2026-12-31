import * as React from "react";
import { PlaneIcon, TrainFrontIcon } from "lucide-react";
import { motion } from "motion/react";
import { airportsReady, loadAirports } from "~/airports.js";
import { countryOf, inkOf } from "~/countries.js";
import { dtf } from "~/util.js";
import { cn } from "@/lib/utils";

/** Never quite straight, but always the same for a place. */
const tilt = (code: string) => ([...code].reduce((n, c) => n + c.charCodeAt(0), 0) % 17) - 8;

/** True once the airports' list, and so their countries, is here. */
export function useAirports() {
  const [ready, set] = React.useState(airportsReady());
  React.useEffect(() => {
    let on = true;
    if (!ready) void loadAirports().then(() => on && set(true), () => {});
    return () => void (on = false);
  }, []);
  return ready;
}
/** A country's ink, readable on the page in either theme: goes with `INK`. */
export const inkStyle = (cc: string) => (({ h, quiet }) => ({ "--h": h, "--c": quiet ? 0.09 : 0.165 }) as React.CSSProperties)(inkOf(cc));
export const INK = "text-[oklch(0.47_var(--c)_var(--h))] in-data-[theme=dark]:text-[oklch(0.82_calc(var(--c)*0.8)_var(--h))]";

/** A place's stamp in its country's ink: round from a flight, square from a train. `press`: it comes down as you watch. */
export function Postmark({ code, kind, at, tz, press, className }: { code: string; kind: "flight" | "train"; at: string; tz?: string | null; press?: boolean; className?: string }) {
  useAirports();
  const Icon = kind === "flight" ? PlaneIcon : TrainFrontIcon;
  return (
    <motion.span
      aria-hidden
      initial={press ? { scale: 1.9, opacity: 0, rotate: tilt(code) - 10 } : false}
      animate={{ scale: 1, opacity: 1, rotate: tilt(code) }}
      transition={{ type: "spring", stiffness: 420, damping: 22, delay: press ? 0.35 : 0 }}
      style={inkStyle(countryOf(kind, code).cc)}
      className={cn("grid size-18 shrink-0 place-items-center border-2 border-current bg-current/8 outline-1 -outline-offset-[6px] outline-current outline-dashed", kind === "flight" ? "rounded-full" : "rounded-2xl", INK, className)}
    >
      <span className="flex flex-col items-center leading-none">
        <Icon className="size-3.5" />
        <b className="mt-1 text-[0.9375rem] font-bold tracking-tight">{code}</b>
        <small className="mt-0.5 text-[0.6875rem] leading-none font-semibold tracking-tight">{dtf("en-GB", { month: "short", year: "2-digit", timeZone: tz || undefined }).format(new Date(at))}</small>
      </span>
    </motion.span>
  );
}
