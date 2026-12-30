import * as React from "react";
import { ChevronLeftIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { goBack, type Params } from "@/lib/router";
import { cn } from "@/lib/utils";

/** A tab's page: a large title that scrolls with it. */
export const Page = ({ title, lead, action, children, className }: { title: React.ReactNode; lead?: React.ReactNode; action?: React.ReactNode; children: React.ReactNode; className?: string }) => (
  <main className={cn("mx-auto flex w-full max-w-2xl flex-col gap-4 px-4 pt-[calc(max(1.25rem,env(safe-area-inset-top))+var(--island,0px))] pb-[calc(var(--tabbar)+2.5rem+env(safe-area-inset-bottom))] lg:pb-10", className)}>
    <header className="flex min-h-11 items-center justify-between gap-3 px-1">
      <div className="min-w-0">
        <h1 className="text-[2rem] leading-tight font-bold tracking-tight">{title}</h1>
        {lead ? <p className="text-muted-foreground">{lead}</p> : null}
      </div>
      {action}
    </header>
    {children}
  </main>
);

/** A screen you went into: Back, its name, and what you can do, on glass that stays. */
export const Pushed = ({ title, sub, actions, back, children, wide, fill }: { /** A screen that scrolls inside itself, not the page */ fill?: boolean; title: React.ReactNode; sub?: React.ReactNode; actions?: React.ReactNode; back?: Params; children: React.ReactNode; wide?: boolean }) => (
  <>
    <header className="sticky top-0 z-30 border-b border-border/60 bg-background/75 pt-[calc(env(safe-area-inset-top)+var(--island,0px))] backdrop-blur-xl backdrop-saturate-150">
      <div className={cn("mx-auto flex h-14 items-center gap-1 px-2", wide ? "max-w-5xl" : "max-w-2xl")}>
        <Button variant="ghost" size="icon" aria-label="Back" onClick={() => goBack(back)}><ChevronLeftIcon className="size-6" /></Button>
        <div className="min-w-0 flex-1 leading-tight">
          <h1 className="truncate text-[1.0625rem] font-semibold">{title}</h1>
          {sub ? <p className="truncate text-[0.8125rem] text-muted-foreground">{sub}</p> : null}
        </div>
        {actions}
      </div>
    </header>
    <main className={fill ? "flex min-h-0 flex-1 flex-col" : cn("mx-auto flex w-full flex-col gap-4 px-4 pt-4 pb-[calc(var(--tabbar)+2.5rem+env(safe-area-inset-bottom))] lg:pb-10", wide ? "max-w-5xl" : "max-w-2xl")}>{children}</main>
  </>
);
