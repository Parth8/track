import * as React from "react";
import { ChevronLeftIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { goBack, type Params } from "@/lib/router";
import { tint } from "@/lib/bar";
import { cn } from "@/lib/utils";
import { Backdrop, Ground, Wash, type Place } from "./scene";

/** The phone's bar follows what's drawn here (lib/bar.ts). */
function Bar() {
  React.useLayoutEffect(tint);
  return null;
}

/** A tab: a place from its sky to its ground (docs/DESIGN.md §3), with a large title that scrolls with it. */
export const Page = ({ title, lead, action, children, className, scene }: { scene?: Place; title: React.ReactNode; lead?: React.ReactNode; action?: React.ReactNode; children: React.ReactNode; className?: string }) => (
  <div className="relative isolate min-h-dvh">
    {scene ? <><Backdrop of={scene} /><Ground of={scene} /></> : null}
    <Bar />
    <main className={cn("mx-auto flex w-full max-w-2xl flex-col gap-4 pr-[max(1rem,env(safe-area-inset-right))] pl-[max(1rem,env(safe-area-inset-left))] pt-[calc(max(1.25rem,env(safe-area-inset-top))+var(--island,0px))]", scene ? "pb-[calc(var(--tabbar)+7.5rem+env(safe-area-inset-bottom))] lg:pb-44" : "pb-[calc(var(--tabbar)+2.5rem+env(safe-area-inset-bottom))] lg:pb-10", className)}>
      <header className={cn("flex min-h-11 items-start justify-between gap-3 px-1", scene && "h-37")}>
        {/* On a tab, the title is part of the place: the land in front of it hides its feet, and it sets behind it as you scroll */}
        <div data-peek={scene} className={cn("min-w-0", scene && "relative -z-[7] title-peek")}>
          {scene ? <p className="h-6 text-[min(1rem,4.4vw)] leading-6 font-semibold whitespace-nowrap text-(--world-ink)">{lead}</p> : null}
          <h1 className={cn("font-bold", scene ? "poster mt-2 text-[min(16vw,76px)] md:text-[64px] leading-[1.15] whitespace-nowrap text-(--world-ink)" : "text-4xl leading-none tracking-tighter")}>{title}</h1>
        </div>
        {action}
      </header>
      {children}
    </main>
  </div>
);

/** A screen you went into: Back, its name, and what you can do, on glass that stays. */
export const Pushed = ({ title, sub, actions, back, children, wide, fill, scene = "hills" }: { scene?: Place; /** A screen that scrolls inside itself, not the page */ fill?: boolean; title: React.ReactNode; sub?: React.ReactNode; actions?: React.ReactNode; back?: Params; children: React.ReactNode; wide?: boolean }) => (
  <div className={cn("relative isolate min-h-dvh", fill && "flex flex-col")}>
    <Wash of={scene} />
    <Bar />
    <header className="sticky top-0 z-30 border-b border-border/60 bg-background/70 pt-[calc(env(safe-area-inset-top)+var(--island,0px))] backdrop-blur-xl backdrop-saturate-150">
      <div className={cn("mx-auto flex min-h-14 items-center gap-1 pr-[max(0.5rem,env(safe-area-inset-right))] pl-[max(0.5rem,env(safe-area-inset-left))]", wide ? "max-w-5xl" : "max-w-2xl")}>
        <Button variant="ghost" size="icon" aria-label="Back" onClick={() => goBack(back)}><ChevronLeftIcon className="size-6" /></Button>
        <div className="min-w-0 flex-1 leading-tight">
          <h1 className="line-clamp-2 text-[1.0625rem] font-semibold">{title}</h1>
          {sub ? <p className="truncate text-[0.8125rem] text-muted-foreground">{sub}</p> : null}
        </div>
        {actions}
      </div>
    </header>
    <main className={fill ? "flex min-h-0 flex-1 flex-col" : cn("mx-auto flex w-full flex-col gap-4 pr-[max(1rem,env(safe-area-inset-right))] pl-[max(1rem,env(safe-area-inset-left))] pt-4 pb-[calc(var(--tabbar)+2.5rem+env(safe-area-inset-bottom))] lg:pb-10", wide ? "max-w-5xl" : "max-w-2xl")}>{children}</main>
  </div>
);
