import * as React from "react";
import { duration } from "~/util.js";
import { Chips, type Chip, Panel } from "@/components/app/bits";
import { cn } from "@/lib/utils";

/** A trip on a list: when it leaves and lands, how long it takes, then whatever it is. The whole card opens it. */
export function Leg({ chips, dep, arr, from, to, min, link, label, children, faded }: { chips: (Chip | null)[]; dep: React.ReactNode; arr: React.ReactNode; from: React.ReactNode; to: React.ReactNode; min: number | null; link?: React.ComponentProps<"a"> | null; label: string; children?: React.ReactNode; faded?: boolean }) {
  return (
    <Panel role={link ? "article" : "group"} aria-label={link ? undefined : label} className={cn("relative gap-3 p-4", link && "press", faded && "opacity-65")}>
      {link ? <a {...link} aria-label={label} className="absolute inset-0 z-0 rounded-[inherit] outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50" /> : null}
      <Chips list={chips} />
      <div aria-hidden={!!link} className="grid grid-cols-[auto_minmax(2.5rem,1fr)_auto] items-start gap-x-2">
        <div className="text-[min(1.375rem,6.6vw)] leading-7 font-bold tracking-tight">{dep}<p className="text-[0.8125rem] leading-5 font-medium tracking-normal text-muted-foreground">{from}</p></div>
        <div className="flex flex-col items-center pt-3"><span className="flex w-full items-center text-muted-foreground/60"><i className="size-1.5 rounded-full bg-current" /><i className="h-px flex-1 bg-current" /><i className="size-1.5 rounded-full border border-current" /></span><span className="tn mt-1.5 text-[0.8125rem] font-medium whitespace-nowrap text-muted-foreground">{min ? duration(min * 60000) : ""}</span></div>
        <div className="min-w-0 text-right text-[min(1.375rem,6.6vw)] leading-7 font-bold tracking-tight">{arr}<p className="text-[0.8125rem] leading-5 font-medium tracking-normal text-muted-foreground">{to}</p></div>
      </div>
      {children}
    </Panel>
  );
}
