import * as React from "react";
import { BookmarkIcon, PlusIcon, SendIcon, TicketIcon, UserPlusIcon } from "lucide-react";
import { addJourney, isPast, sortedJourneys } from "~/journeys.js";
import { tripLink } from "~/links.js";
import { followedFor } from "~/ride.js";
import { savedAs, tripFromRun } from "~/shared-trip.js";
import { Button } from "@/components/ui/button";
import { Item, ItemActions, ItemContent, ItemTitle } from "@/components/ui/item";
import { Panel } from "@/components/app/bits";
import { toast } from "@/components/app/toast";
import { browserName, onHomeScreen, onIPhone } from "@/lib/phone";
import { linkTo } from "@/lib/router";
import { openAdd } from "@/lib/sheets";
import { tidy, Whose } from "@/screens/trips/who";

export type Run = { mode: "train" | "flight"; no: string; date: string; stop?: string | null; board?: string | null };

/**
 * Opened from a shared link: keep it in your trips, as yours or as someone you follow. On an iPhone
 * the link opens in Safari, which keeps its own storage apart from the Track on your Home Screen, and
 * iOS won't let a link open that one; so there, the first button copies the trip to paste into it.
 */
export function SharedTrip({ run, d }: { run: Run; d: any }) {
  const [step, go] = React.useState<"start" | "who" | "copied">("start");
  const [who, setWho] = React.useState<string | null>(null);
  const [copied, setCopied] = React.useState(true);
  const have: any = savedAs(run);
  const apart = onIPhone() && !onHomeScreen();
  const any = sortedJourneys("all").length > 0;
  const link = () => tripLink({ mode: run.mode, no: run.no, date: run.date, stop: run.stop || null, board: run.board || null, ride: run.mode === "train" ? (followedFor(run.no, run.date) as any)?.id : null } as any);
  const save = () => {
    const name = who === null ? null : tidy(who);
    if (who !== null && !name) return;
    if (!addJourney(tripFromRun(run, d, name as any))) return void toast("Couldn't save on this phone. Storage may be full or blocked.");
    navigator.vibrate?.(8);
    toast(name ? `Added to your trips as ${name}'s trip` : "Added to your trips");
    go("start");
  };
  const copy = async () => {
    setCopied(await navigator.clipboard.writeText(link()).then(() => true, () => false));
    go("copied");
  };
  return (
    <Panel role="region" aria-label="Shared with you" className="gap-4">
      <p className="flex items-center gap-2 text-sm font-semibold text-link"><SendIcon className="size-4" />Shared with you</p>
      {step === "who" ? (
        <>
          <Whose value={who} onChange={setWho} />
          <Button size="lg" disabled={who !== null && !tidy(who)} onClick={save}><PlusIcon />Add to my trips</Button>
        </>
      ) : step === "copied" ? (
        <>
          <p className="text-lg font-bold tracking-tight">{copied ? "Copied. Now:" : "Copy this link, then:"}</p>
          {copied ? null : <p className="rounded-xl bg-secondary p-3 text-sm break-all select-all">{link()}</p>}
          <ol className="flex list-decimal flex-col gap-1 pl-5"><li>Open Track from your Home Screen.</li><li>Tap the search box on Today and paste. The trip opens, ready to add.</li></ol>
          <p className="text-sm text-muted-foreground">No Track on your Home Screen yet? In Safari, tap Share, then Add to Home Screen. Or keep it here in {browserName()}:</p>
          <Button size="lg" variant="secondary" onClick={() => go("who")}><PlusIcon />Add it here instead</Button>
        </>
      ) : have ? (
        <>
          <p><b className="font-semibold">{have.for ? `In your trips, as ${have.for}'s trip.` : "In your trips."}</b> It fills in live, on its own.</p>
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="secondary"><a {...linkTo({ m: run.mode, v: "journeys" })}><TicketIcon />See my trips</a></Button>
            <Button variant="ghost" onClick={() => (setWho(""), go("who"))}><UserPlusIcon />Add it for someone else</Button>
          </div>
        </>
      ) : (
        <>
          <p>{apart ? "Keep it in your Track app and follow it from your Home Screen." : "Keep it in your trips. It fills in live as the day comes, on its own."}</p>
          <div className="flex flex-wrap gap-2">
            {apart ? <Button variant={any ? "default" : "secondary"} onClick={copy}><TicketIcon />Copy for my Track app</Button> : null}
            <Button variant={apart && any ? "secondary" : "default"} onClick={() => go("who")}><PlusIcon />{apart ? `Add it here in ${browserName()}` : "Add to my trips"}</Button>
          </div>
        </>
      )}
    </Panel>
  );
}

/** A train looked up by number and not saved: one tap to save it, with where you board and get off. */
export function SaveRun({ run, d }: { run: Run; d: any }) {
  if (run.mode !== "train" || d.status?.past || savedAs({ ...run, stop: null })) return null;
  const halts = (d.stops || []).filter((x: any) => x.halts).map((x: any) => ({ code: x.code, name: x.name, km: x.km, dep: x.sched?.dep, arr: x.sched?.arr }));
  const timed = halts.length > 1 && halts.every((x: any, i: number) => (i === halts.length - 1 || x.dep) && (!i || x.arr));
  const has = (c?: string | null) => halts.some((x: any) => x.code === c);
  const [from, to] = [has(run.board) ? run.board : halts[0]?.code, has(run.stop) && run.stop !== halts[0]?.code ? run.stop : halts.at(-1)?.code];
  const save = () => (timed ? openAdd({ no: run.no, name: d.name || "", startDate: d.date || run.date, halts, from, to }) : openAdd(null, { kind: "train", pre: { from, to, date: run.date } }));
  return (
    <Item className="flex-nowrap rounded-3xl bg-card py-3 pr-3 pl-5">
      <ItemContent><ItemTitle className="text-[0.9375rem]">Travelling on this train?</ItemTitle></ItemContent>
      <ItemActions><Button size="sm" onClick={save}><BookmarkIcon />Save trip</Button></ItemActions>
    </Item>
  );
}

/** Your own trip on this run, when it has a coach or booking to show. */
export const guideTrip = (list: any[]) => list.find((x) => !x.for && !isPast(x) && (x.coach || x.booking)) || null;
