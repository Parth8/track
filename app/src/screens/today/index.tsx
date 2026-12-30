import { SparklesIcon } from "lucide-react";
import { isFlight, nextJourney } from "~/journeys.js";
import { dtf } from "~/util.js";
import { Button } from "@/components/ui/button";
import { SectionTitle } from "@/components/app/bits";
import { Page } from "@/components/app/screen";
import { linkTo } from "@/lib/router";
import { openSources } from "@/lib/sheets";
import { useNow, useTrips } from "@/lib/store";
import { Arrived, FirstTrip, Later, OnJourney, PassButton, Row, Unreported } from "./cards";
import { Deck } from "./deck";
import { Omni } from "./omni";

const hello = (h: number) => (h < 5 ? "Hello, night owl" : h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening");

export function Today() {
  const now = useNow(60000);
  const all = useTrips("all");
  const soon = useTrips("upcoming");
  const first: any = nextJourney(30);
  const deck = first ? [first, ...soon.filter((x: any) => x.id !== first.id && Date.parse(x.dep) - now < 30 * 86400000)].slice(0, 6) : [];
  return (
    <Page title={hello(new Date(now).getHours())} lead={dtf("en-GB", { weekday: "long", day: "numeric", month: "long" }).format(new Date(now))} className="lg:max-w-5xl">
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
          <SectionTitle className="lg:pt-0">What are we tracking?</SectionTitle>
          <Omni />
          <Row {...linkTo({ v: "ask" })} Icon={SparklesIcon} tint="bg-primary/12 text-primary" title="Ask Track" sub={"\"When's my next trip?\" \"Is 6E 6254 usually late?\""} />
          <Button variant="link" className="self-center text-muted-foreground" onClick={openSources}>Sources and credits</Button>
        </div>
      </div>
    </Page>
  );
}
