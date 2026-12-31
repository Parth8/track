import * as React from "react";
import { CalendarDaysIcon, ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { addDays, dtf, todayIn } from "~/util.js";
import { dayHint, pickRange } from "~/dates.js";
import { deviceZone } from "~/zones.js";
import { useNow } from "@/lib/store";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { cn } from "@/lib/utils";

const fmt = (iso: string, o: Intl.DateTimeFormatOptions) => dtf("en-GB", { ...o, timeZone: "UTC" }).format(new Date(`${iso}T12:00:00Z`));
const gap = (a: string, b: string) => Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86400000);
function relative(iso: string, today: string) {
  const n = gap(iso, today);
  if (n === 0) return "Today";
  if (n === 1) return "Tomorrow";
  if (n === -1) return "Yesterday";
  const a = Math.abs(n);
  const words = a < 14 ? `${a} days` : a < 60 ? `${Math.round(a / 7)} weeks` : a < 730 ? `${Math.round(a / 30.4)} months` : `${Math.round(a / 365)} years`;
  return n > 0 ? `In ${words}` : `${words} ago`;
}
const monday = (iso: string) => addDays(iso, -((new Date(`${iso}T12:00:00Z`).getUTCDay() + 6) % 7));
const local = (iso: string) => new Date(`${iso}T12:00:00`);
const isoOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
/** Whose today "Today" means: India's for trains, this phone's for flights. */
export const todayFor = (mode: string) => todayIn(mode === "flight" ? deviceZone() : "Asia/Kolkata");
const DOT: Record<string, string> = { live: "bg-success", ahead: "bg-primary", old: "bg-muted-foreground" };

/** One date picker for the whole app: the day, the week around it a tap away, any other day in the calendar. */
export function DayField({ mode, value, onChange, label, adding, range }: { range?: [string, string];  mode: "train" | "flight"; value: string; onChange: (iso: string) => void; label: string; adding?: boolean }) {
  useNow(60000);
  const today = todayFor(mode);
  // Left open past midnight: a day that was only ever "today" moves on with it
  const was = React.useRef(today);
  React.useEffect(() => {
    if (was.current !== today && value === was.current) onChange(today);
    was.current = today;
  }, [today]);
  const [lo, hi] = range || pickRange(today);
  const [open, setOpen] = React.useState(false);
  const [week, setWeek] = React.useState(() => monday(value));
  React.useEffect(() => setWeek(monday(value)), [value]);
  const hint: any = range ? null : dayHint(mode, value, today, { adding });
  const id = React.useId();
  return (
    <Collapsible open={open} onOpenChange={setOpen} role="group" aria-labelledby={id} className="rounded-2xl bg-secondary/70 p-[8px]">
      <div className="flex items-center gap-3 py-1 pr-1 pl-3">
        <div className="min-w-0 flex-1">
          <span id={id} className="block text-[0.8125rem] text-muted-foreground">{label}</span>
          <b aria-live="polite" className="tn block text-lg leading-snug font-bold tracking-tight">{fmt(value, { weekday: "short", day: "numeric", month: "long", ...(value.slice(0, 4) !== today.slice(0, 4) ? { year: "numeric" } : {}) })}<span className={cn("ml-2 text-sm font-medium", value === today ? "text-link" : "text-muted-foreground")}>{relative(value, today)}</span></b>
        </div>
        <CollapsibleTrigger asChild><Button type="button" variant={open ? "default" : "secondary"} size="icon" aria-label="Pick any day" className={cn("rounded-full", !open && "bg-card")}><CalendarDaysIcon className="size-5" /></Button></CollapsibleTrigger>
      </div>
      {open ? null : (
        <div className="mt-1 flex items-center">
          <Button type="button" variant="ghost" size="icon" className="tap h-13 w-[28px] shrink-0" aria-label="Week before" disabled={addDays(week, -1) < lo} onClick={() => setWeek(addDays(week, -7))}><ChevronLeftIcon /></Button>
          <div className="grid min-w-0 flex-1 grid-cols-7 text-[min(1rem,4.6vw)]">
            {[0, 1, 2, 3, 4, 5, 6].map((n) => {
              const d = addDays(week, n);
              return (
                <button key={n} type="button" disabled={d < lo || d > hi} aria-pressed={d === value} aria-label={fmt(d, { weekday: "long", day: "numeric", month: "long" })} onClick={() => onChange(d)} className={cn("press tn flex h-13 min-w-0 flex-col items-center justify-center rounded-xl leading-tight outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-35", d === value ? "bg-primary text-primary-foreground" : d === today ? "text-link" : "")}>
                  <small className="text-[0.75em] opacity-75">{fmt(d, { weekday: "narrow" })}</small><b className="font-semibold">{Number(d.slice(8))}</b>
                </button>
              );
            })}
          </div>
          <Button type="button" variant="ghost" size="icon" className="tap h-13 w-[28px] shrink-0" aria-label="Week after" disabled={addDays(week, 7) > hi} onClick={() => setWeek(addDays(week, 7))}><ChevronRightIcon /></Button>
        </div>
      )}
      <CollapsibleContent className="overflow-hidden data-[state=closed]:animate-collapsible-up data-[state=open]:animate-collapsible-down">
        <Calendar mode="single" required selected={local(value)} defaultMonth={local(value)} onSelect={(d: Date) => (onChange(isoOf(d)), setOpen(false))} startMonth={local(lo)} endMonth={local(hi)} disabled={{ before: local(lo), after: local(hi) }} captionLayout="dropdown" weekStartsOn={1} className="mt-2 w-full rounded-xl bg-card [--cell-size:--spacing(10)]" classNames={{ root: "w-full" }} />
      </CollapsibleContent>
      {hint ? <p className="flex items-start gap-2 px-3 pt-2 pb-1 text-[0.8125rem] text-muted-foreground"><i aria-hidden className={cn("mt-1.5 size-2 shrink-0 rounded-full", DOT[hint.tone])} />{hint.text}</p> : null}
    </Collapsible>
  );
}
