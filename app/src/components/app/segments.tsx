import * as React from "react";
import { motion } from "motion/react";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { cn } from "@/lib/utils";

/** One of a few: a track with a thumb that slides to your choice. */
export function Segments<T extends string>({ value, onChange, options, label, className }: { value: T; onChange: (v: T) => void; options: { value: T; label: React.ReactNode; say?: string }[]; label: string; className?: string }) {
  const id = React.useId();
  return (
    <ToggleGroup type="single" value={value} onValueChange={(v) => v && onChange(v as T)} spacing={1} aria-label={label} className={cn("flex h-11 w-full rounded-full bg-secondary p-1", className)}>
      {options.map((o) => (
        <ToggleGroupItem key={o.value} value={o.value} aria-label={o.say} className="tap relative h-9 flex-1 gap-1.5 rounded-full! bg-transparent! px-2 text-[0.9375rem] font-semibold text-muted-foreground hover:text-foreground data-[state=on]:text-foreground">
          {value === o.value ? <motion.span layoutId={id} transition={{ type: "spring", stiffness: 460, damping: 36 }} className="absolute inset-0 rounded-full bg-card shadow-[0_1px_4px_oklch(0.3_0.04_262/16%)] dark:bg-foreground/15" /> : null}
          <span className="relative flex items-center gap-1.5 [&_svg]:size-4">{o.label}</span>
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}

/** Filters in a row that wraps: the one that's on is filled. */
export function Pills({ value, onChange, options, label, className }: { value: string; onChange: (v: string) => void; options: { value: string; label: React.ReactNode }[]; label: string; className?: string }) {
  return (
    <ToggleGroup type="single" value={value} onValueChange={(v) => onChange(v)} spacing={2} aria-label={label} className={cn("flex w-full flex-wrap justify-start", className)}>
      {options.map((o) => (
        <ToggleGroupItem key={o.value} value={o.value} className="tap h-9 gap-1.5 rounded-full! bg-secondary px-3.5 text-sm font-semibold data-[state=on]:bg-primary data-[state=on]:text-primary-foreground">{o.label}</ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}
