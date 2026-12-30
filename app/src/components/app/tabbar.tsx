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
              <a {...linkTo(to)} aria-current={on ? "page" : undefined} className={cn("press relative flex flex-1 flex-col items-center justify-center gap-0.5 rounded-full text-[min(0.6875rem,3.45vw)] font-semibold lg:text-[0.6875rem] outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 lg:h-16 lg:rounded-3xl", on ? "text-primary" : "text-muted-foreground")}>
                {on ? <motion.span layoutId="tab" transition={{ type: "spring", stiffness: 420, damping: 34 }} className="absolute inset-0 rounded-[inherit] bg-primary/10" /> : null}
                <span className="relative">
                  {id === "profile" && myPhoto() ? <Face className="size-6" /> : <Icon className="size-6" strokeWidth={on ? 2.2 : 1.8} />}
                  {id === "journeys" && soon ? <span aria-hidden className="tn absolute -top-1.5 -right-2.5 grid min-w-4.5 place-items-center rounded-full bg-primary px-1 text-[0.6875rem] leading-4 text-primary-foreground">{soon}</span> : null}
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
