import { isFlight, isPast, nextJourney } from "~/journeys.js";
import { dtf } from "~/util.js";
import { Button } from "@/components/ui/button";
import { Film } from "@/components/app/film-card";
import { Page } from "@/components/app/screen";
import { linkTo } from "@/lib/router";
import { openSources } from "@/lib/sheets";
import { useNow, useTrips } from "@/lib/store";
import { Arrived, AskCard, FirstTrip, Later, OnJourney, PassButton, Unreported } from "./cards";
import { Deck } from "./deck";
import { Omni } from "./omni";

const hello = (h: number) => (h < 5 ? "Hello, night owl" : h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening");

export function Today() {
  const now = useNow(60000);
  const all = useTrips("all");
  const next = useTrips("upcoming");
  const soon = next.filter((x: any) => !isPast(x, now)); // (left open for hours: what ended since isn't next)
  const first: any = nextJourney(30);
  const deck = first ? [first, ...soon.filter((x: any) => x.id !== first.id && Date.parse(x.dep) - now < 30 * 86400000)].slice(0, 6) : [];
  return (
    <Page scene="hills" title={dtf("en-GB", { weekday: "long" }).format(new Date(now))} lead={`${hello(new Date(now).getHours())} · ${dtf("en-GB", { day: "numeric", month: "long" }).format(new Date(now))}`} className="lg:max-w-5xl">
      <div className="grid items-start gap-x-6 gap-y-4 lg:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-4">
          {first ? (
            <>
              <Deck deck={deck} />
              <div className="flex flex-wrap justify-center gap-2">
                {isFlight(first) ? <PassButton j={first} /> : null}
                <Button asChild variant="secondary" className="rounded-full"><a {...linkTo({ m: isFlight(first) ? "flight" : "train", v: "journeys" })}>All my trips</a></Button>
              </div>
            </>
          ) : all.length ? <Later /> : <FirstTrip />}
          <Arrived />
          <Unreported />
        </div>
        <div className="flex min-w-0 flex-col gap-4">
          <OnJourney />
          <section className="rounded-3xl world-card p-4 shadow-[0_10px_28px_-6px_oklch(0.3_0.06_262/14%)]"><h2 className="poster mb-3 px-1 text-[1.75rem] leading-tight">What are we tracking?</h2><Omni /></section>
          <AskCard />
          <Film past={all.filter((j: any) => !j.for && isPast(j))} />
          <Button variant="link" className="self-center text-foreground/75" onClick={openSources}>Sources and credits</Button>
        </div>
      </div>
    </Page>
  );
}
