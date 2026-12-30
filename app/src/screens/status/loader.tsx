import * as React from "react";
import { PlaneIcon, TrainFrontIcon } from "lucide-react";
import { motion } from "motion/react";
import { Skeleton } from "@/components/ui/skeleton";
import { Panel } from "@/components/app/bits";

const LINES = {
  train: ["Asking the railway feeds", "Checking the latest station report", "Lining up the stops", "Nearly there, gathering the last details"],
  flight: ["Asking the flight data service", "Checking the departure board", "Looking for the aircraft", "Nearly there, gathering the last details"],
};
const AT = [2600, 6500, 12500];

/** While live data loads: a small journey, and what it's doing in words. */
export function Loading({ mode, label }: { mode: "train" | "flight"; label: string }) {
  const [i, step] = React.useState(0);
  React.useEffect(() => {
    const t = AT.map((ms, n) => setTimeout(() => step(n + 1), ms));
    return () => t.forEach(clearTimeout);
  }, []);
  const I = mode === "flight" ? PlaneIcon : TrainFrontIcon;
  return (
    <div aria-busy="true" className="flex flex-col gap-4">
      <Panel className="items-center gap-4 py-10 text-center">
        <div className="relative h-10 w-full max-w-60">
          <div className="absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 overflow-hidden rounded-full bg-secondary">
            <motion.div className={mode === "flight" ? "h-full rounded-full bg-flight" : "h-full rounded-full bg-train"} initial={{ width: "0%" }} animate={{ width: "92%" }} transition={{ duration: 14, ease: [0.1, 0.7, 0.3, 1] }} />
          </div>
          <motion.span className={`absolute top-1/2 grid size-10 -translate-1/2 place-items-center rounded-full text-white shadow-lg ${mode === "flight" ? "bg-flight" : "bg-train"}`} initial={{ left: "6%" }} animate={{ left: "92%" }} transition={{ duration: 14, ease: [0.1, 0.7, 0.3, 1] }}>
            <I className={mode === "flight" ? "size-5 rotate-45" : "size-5"} />
          </motion.span>
        </div>
        <div role="status">
          <p className="text-xl font-bold tracking-tight">{mode === "flight" ? `Finding ${label}` : `Finding train ${label}`}</p>
          <p className="shimmer text-muted-foreground">{LINES[mode][i]}</p>
        </div>
      </Panel>
      <Panel aria-hidden><Skeleton className="h-4 w-2/5" /><Skeleton className="h-7 w-3/5" /><Skeleton className="h-14 w-2/5" /></Panel>
      <Panel aria-hidden>{[80, 60, 72].map((w) => <Skeleton key={w} className="h-4" style={{ width: `${w}%` }} />)}</Panel>
    </div>
  );
}
