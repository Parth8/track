import * as React from "react";
import { clock, IST } from "~/util.js";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { initials, myName, myPhoto, personPhoto } from "~/people.js";
import { looks } from "@/lib/store";

export type Tone = "ok" | "early" | "late" | "bad" | "info" | "accent";
export type Chip = { cls: Tone; text: string };

/** Ink for a time by how it compares: green when good, amber when late. */
export const toneInk: Record<string, string> = { ok: "text-success-foreground", early: "text-success-foreground", good: "text-success-foreground", late: "text-warning-foreground", bad: "text-danger-foreground" };

export function Chips({ list, className }: { list: (Chip | null)[]; className?: string }) {
  const l = list.filter(Boolean) as Chip[];
  return l.length ? (
    <div className={cn("flex flex-wrap gap-1.5", className)}>
      {l.map((c) => (
        <Badge key={c.text} variant={c.cls}>{c.text}</Badge>
      ))}
    </div>
  ) : null;
}

/** A time: AM/PM set small, "+1" on a later day, "~" when it's expected. Read out in full. */
export function Time({ iso, tz = IST, shift = 0, approx = false, className }: { iso?: string | null; tz?: string; shift?: number; approx?: boolean; className?: string }) {
  looks.use(); // the 12/24-hour choice
  if (!iso) return null;
  const m = /^(.*) (AM|PM)$/.exec(clock(iso, tz));
  return (
    <span className={cn("tn whitespace-nowrap", className)}>
      {approx ? <span aria-label="around" className="opacity-60">~</span> : null}
      {m ? m[1] : clock(iso, tz)}
      {m ? <small className="ml-[0.15em] text-[max(0.55em,0.6875rem)] font-semibold tracking-wide"> {m[2]}</small> : null}
      {shift ? (
        <>
          <sup aria-hidden className="ml-0.5 text-[0.5em] font-semibold">{shift > 0 ? `+${shift}` : `−${-shift}`}</sup>
          <span className="sr-only">{shift < 0 ? `, ${shift === -1 ? "the day" : `${-shift} days`} before` : shift === 1 ? ", next day" : `, ${shift} days later`}</span>
        </>
      ) : null}
    </span>
  );
}

/** Words with some of them strong: ["Passed ", { b: "Surat" }, "."] */
export const Words = ({ parts }: { parts: (string | { b: string })[] }) => (
  <>{parts.map((p, i) => (typeof p === "string" ? p : <b key={i} className="tn font-semibold text-foreground">{p.b}</b>))}</>
);

let me: { n: number; photo: any; name: string } = { n: -1, photo: null, name: "" }; // read once for a page of faces
/** Whoever a trip is for: their photo, else their initials. Yours by default. */
export function Face({ name = null, className }: { name?: string | null; className?: string }) {
  const n = looks.use();
  if (n !== me.n) me = { n, photo: myPhoto(), name: myName() };
  const src = name ? personPhoto(name) : me.photo;
  return (
    <Avatar className={cn("size-9", className)}>
      {src ? <AvatarImage src={src} alt="" /> : null}
      <AvatarFallback className="bg-[color-mix(in_oklab,var(--world)_30%,var(--card))] text-[0.8em] font-bold text-link">{initials(name || me.name || "You")}</AvatarFallback>
    </Avatar>
  );
}

export const SectionTitle = ({ children, id, className }: React.ComponentProps<"h2">) => (
  <h2 id={id} className={cn("poster px-1 pt-3 text-2xl", className)}>{children}</h2>
);

/** The one card every screen is built of: 20px in, 24px round. */
export const Panel = ({ className, ...p }: React.ComponentProps<typeof Card>) => <Card className={cn("gap-3 rounded-3xl border-0 p-5 shadow-[0_1px_2px_oklch(0.3_0.04_262/6%),0_10px_28px_-6px_oklch(0.3_0.06_262/12%)] dark:shadow-none", className)} {...p} />;

/** Links inside words, opening beside Track. */
export const Out = ({ href, children }: { href: string; children: React.ReactNode }) => (
  <a href={href} target="_blank" rel="noopener noreferrer" className="font-medium text-foreground underline decoration-border underline-offset-4">{children}</a>
);
