import * as React from "react";
import { Scene, type Place } from "./scene";
import { cn } from "@/lib/utils";

/** A travel poster: a place filling the whole card, big words on its sky, what to do at its foot. */
export const Poster = ({ of, title, text, children, className }: { of: Place; title: React.ReactNode; text?: React.ReactNode; children?: React.ReactNode; className?: string }) => (
  <section className={cn("relative isolate flex min-h-80 flex-col justify-between gap-6 overflow-hidden rounded-3xl p-5 shadow-[0_14px_36px_-10px_oklch(0.3_0.08_262/35%)]", className)}>
    <Scene of={of} className="absolute inset-0 -z-10 [&>svg]:h-[62%]" />
    <div>
      <h2 className="poster text-[2.5rem] leading-[1.05] text-balance">{title}</h2>
      {text ? <p className="mt-2 max-w-72 font-medium opacity-80">{text}</p> : null}
    </div>
    {children}
  </section>
);
