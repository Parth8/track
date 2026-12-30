import { CircleUserRoundIcon, MapIcon, SearchIcon, SunIcon, TicketsIcon } from "lucide-react";
import { motion } from "motion/react";
import { linkTo, useTab, type Params, type Screen } from "@/lib/router";
import { useTrips } from "@/lib/store";
import { cn } from "@/lib/utils";
import { myPhoto } from "~/people.js";
import { Face } from "./bits";

const TABS: { id: Screen; label: string; Icon: typeof SunIcon; to: Params }[] = [
  { id: "home", label: "Today", Icon: SunIcon, to: {} },
  { id: "journeys", label: "Trips", Icon: TicketsIcon, to: { m: "train", v: "journeys" } },
  { id: "plans", label: "Journeys", Icon: MapIcon, to: { v: "plans" } },
  { id: "search", label: "Search", Icon: SearchIcon, to: { v: "explore" } },
  { id: "profile", label: "You", Icon: CircleUserRoundIcon, to: { v: "profile" } },
];

/** Five places, one tap each: a glass bar that floats at the foot of a phone and stands at the side of anything wider. */
export function TabBar() {
  const tab = useTab();
  const soon = useTrips("upcoming").length;
  return (
    <nav aria-label="Main" className="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex justify-center px-4 pb-[max(0.75rem,calc(env(safe-area-inset-bottom)-0.5rem))] lg:inset-x-auto lg:inset-y-0 lg:left-0 lg:items-center lg:p-4">
      {/* The transition name sits on the glass itself: on the nav it would cut the blur off from the page behind */}
      <ul style={{ viewTransitionName: "tabbar" }} className="glass pointer-events-auto grid h-(--tabbar) w-full max-w-md grid-cols-5 rounded-full p-1 lg:h-auto lg:w-20 lg:grid-cols-1 lg:gap-1 lg:rounded-4xl lg:p-1.5">
        {TABS.map(({ id, label, Icon, to }) => {
          const on = tab === id;
          return (
            <li key={id} className="flex">
              <a {...linkTo(to)} aria-current={on ? "page" : undefined} className={cn("press relative flex flex-1 flex-col items-center justify-center gap-0.5 rounded-full text-[min(0.6875rem,3.45vw)] font-semibold lg:text-[0.6875rem] outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 lg:h-16 lg:rounded-3xl", on ? "text-(--world-ink)" : "text-muted-foreground")}>
                {on ? <motion.span layoutId="tab" transition={{ type: "spring", stiffness: 420, damping: 34 }} className="absolute inset-0 rounded-[inherit] bg-(--world-soft) transition-colors duration-500" /> : null}
                <span className="relative">
                  {id === "profile" && myPhoto() ? <Face className="size-6" /> : <motion.span className="block" animate={on ? { scale: [1, 1.28, 1], rotate: [0, -9, 0], y: [0, -3, 0] } : { scale: 1 }} transition={{ duration: 0.45, ease: [0.3, 1.4, 0.5, 1] }}><Icon className="size-6" strokeWidth={on ? 2.2 : 1.8} /></motion.span>}
                  {id === "journeys" && soon ? <span aria-hidden className="tn absolute -top-1.5 -right-2.5 grid min-w-4.5 place-items-center rounded-full bg-(--band-6) px-1 text-[0.6875rem] leading-4 text-[#0d1033]">{soon}</span> : null}
                </span>
                <span className="relative">{label}</span>
                {id === "journeys" && soon ? <span className="sr-only">, {soon} coming up</span> : null}
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
