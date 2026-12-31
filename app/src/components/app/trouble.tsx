import * as React from "react";
import { type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";

export type Act = { label: string; run: () => void };
/** Nothing to show, and why: what happened in plain words, then what to do about it. */
export function Trouble({ Icon, title, body, acts = [], children, alert = true }: { Icon: LucideIcon; title: React.ReactNode; body?: React.ReactNode; acts?: (Act | null)[]; children?: React.ReactNode; alert?: boolean }) {
  const list = acts.filter(Boolean) as Act[];
  return (
    <Empty role={alert ? "alert" : undefined} className="rounded-3xl border-0 bg-card p-8">
      <EmptyHeader>
        <EmptyMedia variant="icon" className="size-16 rounded-3xl bg-(--world-soft) text-link [&_svg:not([class*='size-'])]:size-8"><Icon /></EmptyMedia>
        <EmptyTitle className="text-xl font-bold text-balance">{title}</EmptyTitle>
        {body ? <EmptyDescription className="text-base">{body}</EmptyDescription> : null}
        {children}
      </EmptyHeader>
      {list.length ? <EmptyContent>{list.map((a, i) => <Button key={a.label} size="lg" variant={i ? "secondary" : "default"} className="w-full" onClick={a.run}>{a.label}</Button>)}</EmptyContent> : null}
    </Empty>
  );
}
