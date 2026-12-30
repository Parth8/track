import { LIFETIME, yearsOf } from "~/places.js";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { cn } from "@/lib/utils";

/** What a year is called where it's shown. */
export const yearName = (year: string) => (year === LIFETIME ? "Lifetime" : year);

/** Lifetime, or one of the years with a trip in it: one row that scrolls, however many there are. Nothing with only one year. `dark`: over a picture. */
export function Years({ past, year, onChange, dark, className }: { past: any[]; year: string; onChange: (y: string) => void; dark?: boolean; className?: string }) {
  const years = yearsOf(past) as string[];
  if (years.length < 2) return null;
  return (
    <ToggleGroup type="single" value={year} onValueChange={(v) => v && onChange(v)} spacing={2} aria-label="Which year" className={cn("scrollbar-none flex w-full justify-start overflow-x-auto overscroll-x-contain", className)}>
      {[LIFETIME, ...years].map((y) => (
        <ToggleGroupItem key={y} value={y} className={cn("tap tn h-9 shrink-0 rounded-full! px-4 text-sm font-semibold", dark ? "bg-black/45 text-white backdrop-blur-xl hover:bg-black/65 hover:text-white data-[state=on]:bg-white data-[state=on]:text-[#0d1033]" : "bg-secondary data-[state=on]:bg-primary data-[state=on]:text-primary-foreground")}>{yearName(y)}</ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}
