import * as React from "react";
import { PlaneIcon } from "lucide-react";
import { flightNo } from "~/util.js";
import { airlineName, loadAirlines } from "~/airline.js";
import { AirlineLogo } from "@/components/app/marks";
import { Sky } from "@/components/app/sky";
import { cn } from "@/lib/utils";

export const Field = ({ label, value, big, className }: { label: string; value?: React.ReactNode; big?: boolean; className?: string }) =>
  value ? <div className={cn("min-w-0", className)}><dt className="text-xs text-muted-foreground">{label}</dt><dd className={cn("tn truncate font-semibold", big && "text-2xl font-bold tracking-tight")}>{value}</dd></div> : null;

/** An airline's name: known at once, or as soon as the list has loaded. */
function useAirline(no: string, day?: string, name?: string) {
  const [, set] = React.useState(0);
  React.useEffect(() => void loadAirlines().then(() => set(1)), []);
  return name || airlineName(no.slice(0, 2), day) || "";
}

/** A boarding pass: the sky on top with who flies it and where, the tear line, then what the code says. */
export function Ticket({ no, date, name, day, from, to, fields, children, className }: { no: string; date?: string; name?: string; day: string; from: { code: string; city?: string }; to: { code: string; city?: string }; fields?: React.ReactNode; children: React.ReactNode; className?: string }) {
  const airline = useAirline(no, date, name);
  const city = (p: { code: string; city?: string }, right?: boolean) => <span className={cn("min-w-0", right && "text-right")}><b className="tn block text-4xl leading-none font-bold tracking-tighter">{p.code}</b><small className="mt-1 block min-h-5 truncate text-sm opacity-75">{p.city}</small></span>;
  return (
    <article data-theme="light" className={cn("w-full text-foreground drop-shadow-[0_8px_14px_oklch(0.2_0.05_262/18%)]", className)}>
      <div className="notch-b relative isolate overflow-hidden rounded-t-[1.75rem] p-5">
        <Sky still at={Date.parse(`${date || "2026-06-01"}T06:30:00Z`)} className="absolute inset-0 -z-10 rounded-none shadow-none" />
        <div className="flex items-center gap-3">
          <AirlineLogo no={no} day={date} className="size-10" />
          <span className="min-w-0 flex-1 leading-snug"><b className="block truncate font-semibold">{airline || flightNo(no)}</b><small className="tn block text-sm opacity-75">{flightNo(no)}</small></span>
          <span className="tn shrink-0 text-sm font-semibold">{day}</span>
        </div>
        <div className="mt-5 grid grid-cols-[1fr_auto_1fr] items-start gap-3">
          {city(from)}
          <span aria-hidden className="mt-2 flex items-center gap-1.5 opacity-70"><i className="w-7 border-t-2 border-dashed border-current" /><PlaneIcon className="size-5 rotate-45" /><i className="w-7 border-t-2 border-dashed border-current" /></span>
          {city(to, true)}
        </div>
        {fields ? <dl className="mt-4 flex gap-8 [&_dt]:text-foreground/70">{fields}</dl> : null}
      </div>
      <div className="notch-t rounded-b-[1.75rem] bg-card p-5">{children}</div>
    </article>
  );
}
