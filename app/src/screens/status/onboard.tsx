import * as React from "react";
import { LocateFixedIcon, Share2Icon, XIcon } from "lucide-react";
import { ago, clock, fmtMin } from "~/util.js";
import { peek } from "~/live.js";
import { journeyById, stopOf } from "~/journeys.js";
import { onboardNow, onOnboard, startOnboard, stopOnboard } from "~/onboard.js";
import { rideTrouble, startRide, stopRide } from "~/ride.js";
import { tripLink } from "~/links.js";
import { Button } from "@/components/ui/button";
import { Item, ItemActions, ItemContent, ItemDescription, ItemMedia, ItemTitle } from "@/components/ui/item";
import { Panel } from "@/components/app/bits";

/** Your own trip while it's on: follow it from this phone, and let family follow too. */
export function Onboard({ trip }: { trip: any }) {
  const [, redraw] = React.useReducer((n: number) => n + 1, 0);
  const [said, say] = React.useState<string | null>(null);
  React.useEffect(() => onOnboard(redraw) as () => void, []);
  if (!("geolocation" in navigator)) return null;
  const { state: s, trip: on } = onboardNow() as any;
  const row = (title: string, ...lines: (string | null | false | undefined)[]) => (
    <Item className="p-0">
      <ItemMedia variant="icon" className="size-10 rounded-2xl border-0 bg-train-soft text-train-foreground"><LocateFixedIcon className="size-5" /></ItemMedia>
      <ItemContent>
        <ItemTitle className="text-base">{title}</ItemTitle>
        {lines.filter(Boolean).map((t) => <ItemDescription key={t as string} className="line-clamp-none">{t}</ItemDescription>)}
      </ItemContent>
    </Item>
  );
  if (on?.id !== trip.id)
    return (
      <Panel role="region" aria-label="Where you are">
        {row("On board? Follow it from this phone", s?.error || "For when the railway goes quiet. Your location stays on this phone, and it works while Track is open on screen.")}
        <Button variant="secondary" onClick={() => startOnboard(trip)}><LocateFixedIcon />I'm on board</Button>
      </Panel>
    );
  const stop = <Button size="sm" variant="secondary" onClick={() => stopOnboard()}><XIcon />Stop tracking</Button>;
  if (s?.km == null)
    return (
      <Panel role="region" aria-label="Where you are">
        {s?.off !== undefined ? row("Not on this train's line", s.off ? `This phone is about ${s.off} km from it.` : null) : row("Finding you…", s?.weak ? "No clear signal yet. A window seat helps." : null)}
        <ItemActions>{stop}</ItemActions>
      </Panel>
    );
  const left = Math.max(0, s.to.km - s.km);
  const j: any = journeyById(trip.id);
  const seen = (j?.told?.seen || []).filter((x: any) => x.gps).at(-1);
  const run = seen && (peek("train", trip.no, trip.startDate) as any)?.stops?.find((x: any) => x.code === seen.code);
  const sched = seen && (seen.dep ? run?.sched?.dep : run?.sched?.arr);
  const late = sched ? Math.round((Date.parse(seen.at) - Date.parse(sched)) / 60000) : null;
  const send = async () => {
    say(null);
    const ride = await startRide(journeyById(trip.id));
    const to = stopOf(journeyById(trip.id)) as any;
    const url = tripLink({ mode: "train", no: trip.no, date: trip.startDate, stop: to.code, board: trip.from.code, ride } as any);
    const text = `Follow my train ${trip.no} to ${to.name}:`;
    try {
      if (navigator.share) await navigator.share({ text, url });
      else {
        await navigator.clipboard.writeText(`${text} ${url}`);
        say("Link copied. Send it to whoever's following.");
      }
    } catch (e: any) {
      if (e?.name !== "AbortError") say(`Copy this link: ${url}`);
    }
    redraw();
  };
  return (
    <Panel role="region" aria-label="Where you are">
      {row(
        left < 0.5 ? `At ${s.to.name}` : `${left < 10 ? left.toFixed(1) : Math.round(left)} km before ${s.to.name}`,
        [`After ${s.from.name}`, s.kmh ? `${s.kmh} km/h` : null, `this phone, ${ago(new Date(s.at).toISOString())}`].filter(Boolean).join(" · "),
        seen ? `${seen.dep ? (seen.halts ? "Left" : "Passed") : "Reached"} ${seen.name} ${clock(seen.at)}${late == null ? "" : Math.abs(late) < 5 ? ", on time" : `, ${fmtMin(late)} ${late > 0 ? "late" : "early"}`}` : "How late it is shows at the next station."
      )}
      <p role="status" className="text-sm break-words text-muted-foreground">
        {said || (j?.ride && rideTrouble()) || (j?.ride ? "Whoever has your link sees when you pass each station. It's deleted after 3 days." : "Family can follow too. They see when you pass each station, never where you are.")}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" onClick={send}><Share2Icon />{j?.ride ? "Send link again" : "Let family follow"}</Button>
        {j?.ride ? (
          <Button size="sm" variant="secondary" onClick={async () => (say((await stopRide(j)) ? "Sharing is off, and the times are deleted." : "Couldn't reach Track's server, so it's still on. Try again when you have signal."), redraw())}><XIcon />Stop sharing</Button>
        ) : null}
        {stop}
      </div>
    </Panel>
  );
}
