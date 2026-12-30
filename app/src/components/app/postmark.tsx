import { PlaneIcon, TrainFrontIcon } from "lucide-react";
import { motion } from "motion/react";
import { dtf } from "~/util.js";
import { cn } from "@/lib/utils";

/** Never quite straight, but always the same for a place. */
const tilt = (code: string) => ([...code].reduce((n, c) => n + c.charCodeAt(0), 0) % 17) - 8;

/** A place's postmark, inked in its way of getting there. `press`: it comes down as you watch. */
export function Postmark({ code, kind, at, press, className }: { code: string; kind: "flight" | "train"; at: string; press?: boolean; className?: string }) {
  const Icon = kind === "flight" ? PlaneIcon : TrainFrontIcon;
  return (
    <motion.span
      aria-hidden
      initial={press ? { scale: 1.9, opacity: 0, rotate: tilt(code) - 10 } : false}
      animate={{ scale: 1, opacity: 1, rotate: tilt(code) }}
      transition={{ type: "spring", stiffness: 420, damping: 22, delay: press ? 0.35 : 0 }}
      className={cn("grid size-20 shrink-0 place-items-center rounded-full border-2 border-current outline-1 -outline-offset-[7px] outline-current outline-dashed", kind === "flight" ? "text-flight-foreground" : "text-train-foreground", className)}
    >
      <span className="flex flex-col items-center leading-none">
        <Icon className="size-3.5" />
        <b className="mt-1 text-base font-bold tracking-tight">{code}</b>
        <small className="mt-0.5 text-[0.6875rem] leading-none font-semibold">{dtf("en-GB", { month: "short", year: "2-digit" }).format(new Date(at))}</small>
      </span>
    </motion.span>
  );
}
