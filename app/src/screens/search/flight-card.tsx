import { ChevronRightIcon } from "lucide-react";
import { flightChip, flightTimes } from "~/route-search.js";
import { duration, hm } from "~/util.js";
import { type Chip } from "@/components/app/bits";
import { todayFor } from "@/components/app/day-field";
import { AirlineLogo } from "@/components/app/marks";
import { linkTo } from "@/lib/router";
import { Leg } from "./leg";
import type { Asked } from "./results";

/** A clock time that's already local: the new one leads, the timetable's struck under it. */
const At = ({ plan, now, shift = 0 }: { plan: string | null; now?: string | null; shift?: number }) => {
  if (!plan) return <span className="text-muted-foreground">–</span>;
  const [, t, half] = /^(\S+)(?: (AM|PM))?$/.exec(hm(now || plan)) || [];
  return <><span className="tn whitespace-nowrap">{t}{half ? <small className="ml-[0.15em] text-[0.6875rem] font-semibold tracking-wide"> {half}</small> : null}{shift ? <sup className="ml-0.5 text-[0.5em] font-semibold">+{shift}</sup> : null}</span>{now ? <s className="tn block text-xs leading-4 font-medium text-muted-foreground">{hm(plan)}</s> : null}</>;
};

export function FlightCard({ f, q, names, next, shortest }: { f: any; q: Asked; names: { from: string; to: string }; next: boolean; shortest: boolean }) {
  const t: any = flightTimes(f, q);
  const live = flightChip(f, q.date === todayFor("flight")) as Chip | null;
  const chips: (Chip | null)[] = [next ? { cls: "accent", text: "Next to leave" } : null, shortest ? { cls: "info", text: "Shortest" } : null, live];
  const label = `${f.airline.name} ${f.number}. ${t.moved ? `Latest departure time from ${names.from}: ${hm(t.dep)}` : `Leaves ${names.from} at ${hm(t.dep)}`}${t.newDep ? `, now ${hm(t.newDep)}` : ""}${t.arr ? `, lands in ${names.to} at ${hm(t.newArr || t.arr)}` : `, to ${names.to}`}${t.nights === 1 ? " the next day" : t.nights ? ` ${t.nights} days later` : ""}.${t.min ? ` ${duration(t.min * 60000)}.` : ""} ${chips.filter(Boolean).map((c) => `${c!.text}.`).join(" ")} Track live.`;
  return (
    <Leg label={label} chips={chips} faded={f.status.phase === "cancelled"} link={linkTo({ m: "flight", no: f.no, d: t.date }, { state: { from: "results" } })} min={t.min}
      dep={<At plan={t.dep} now={t.newDep} />} arr={<At plan={t.arr} now={t.newArr} shift={t.nights} />}
      from={[q.from, f.dep.terminal ? `T${f.dep.terminal}` : null, t.moved ? "latest time" : null].filter(Boolean).join(" · ")} to={q.to}>
      <div aria-hidden className="flex items-center gap-3 border-t pt-3">
        <AirlineLogo no={f.number} day={q.date} className="size-9" />
        <div className="min-w-0 flex-1 leading-snug"><p className="truncate font-semibold">{f.airline.name}</p><p className="tn truncate text-sm text-muted-foreground">{[f.number, f.aircraft].filter(Boolean).join(" · ")}</p></div>
        <ChevronRightIcon className="size-5 shrink-0 text-muted-foreground" />
      </div>
    </Leg>
  );
}
