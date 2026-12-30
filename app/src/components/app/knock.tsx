import { ago, clock, fmtMin, IST } from "~/util.js";
import { legTitle } from "~/plans.js";
import { Item, ItemContent, ItemMedia } from "@/components/ui/item";
import { SplitIcon } from "lucide-react";
import { cn } from "@/lib/utils";

const headline = (k: any) => {
  const { leg } = k;
  if (k.cancelled) return `${legTitle(leg)} is cancelled`;
  const verb = leg.mode === "flight" ? (k.arrived ? "landed" : "now lands") : k.arrived ? "got in" : "is now due";
  return `${legTitle(leg)} ${verb} ${clock(k.at, leg.arrTz || leg.tz || IST)}, ${fmtMin(k.late)} late`;
};
const line = (k: any, { leg, minutes, planned }: any) => {
  const at = clock(leg.expDep || leg.dep, leg.tz || IST);
  if (k.cancelled) return `${legTitle(leg)} after it leaves ${at}`;
  const was = planned >= 0 ? ` (planned ${planned ? fmtMin(planned) : "0m"})` : "";
  const gap = minutes === 0 ? "as you get in" : `${fmtMin(minutes)} ${minutes < 0 ? "before" : "after"} you get in`;
  return `${legTitle(leg)} leaves ${at}, ${gap}${was}`;
};

/** What a late or cancelled leg does to the rest of the journey (knock-on.js works it out). */
export function Knock({ list, link }: { list: any[]; link?: { href: string; onClick: (e: React.MouseEvent) => void } }) {
  if (!list.length) return null;
  const inner = (
    <>
      <ItemMedia variant="icon" className="size-10 rounded-2xl border-0 bg-warning text-black/80"><SplitIcon className="size-5" /></ItemMedia>
      <ItemContent className="gap-3">
        <p className="text-[0.8125rem] font-semibold opacity-80">What this changes</p>
        {list.map((k, i) => (
          <div key={i}>
            <b className="font-semibold">{headline(k)}</b>
            {/* How old the news is: a silent source mustn't read as a live one */}
            {k.arrived ? null : <p className="text-[0.8125rem] opacity-80">{k.heard ? `Reported ${ago(new Date(k.heard).toISOString())}` : "From an earlier check"}</p>}
            <ul className="mt-1 space-y-0.5 text-sm">{k.hits.map((x: any, n: number) => <li key={n} className={cn(!k.cancelled && x.minutes < 0 && "font-semibold text-danger-foreground")}>{line(k, x)}</li>)}</ul>
          </div>
        ))}
      </ItemContent>
    </>
  );
  const look = "items-start rounded-3xl border-0 bg-warning-soft p-5 text-warning-foreground";
  return link ? <Item asChild className={cn(look, "press")}><a {...link}>{inner}</a></Item> : <Item role="status" aria-label="What this changes" className={look}>{inner}</Item>;
}
