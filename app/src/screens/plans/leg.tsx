import { MapPinIcon, NavigationIcon, PencilIcon, SignalIcon, Trash2Icon } from "lucide-react";
import { IST } from "~/util.js";
import { sortedJourneys } from "~/journeys.js";
import { addLeg, isStay, legTitle, MODE_NAME, MODES, planById, removeLeg } from "~/plans.js";
import { Button } from "@/components/ui/button";
import { Item, ItemContent, ItemDescription, ItemMedia, ItemTitle } from "@/components/ui/item";
import { present } from "@/components/app/present";
import { toast } from "@/components/app/toast";
import { navigate } from "@/lib/router";
import { openAdd } from "@/lib/sheets";
import { openTrip } from "@/lib/trip";
import { cn } from "@/lib/utils";
import { LocalForm } from "./local-form";
import { dayKey, dayShort, ends, foreign, legOf, loadGeo, mapsTo, modeOf, NO_ROOM, placeName, stayTimes, timeIn, tripAction, zoneWord } from "./words";

/** One leg: what's known about it, and what you can do with it. */
export function openLeg(l: any, plan: any, mine: boolean) {
  const tz = l.tz || IST;
  const stay = isStay(l);
  const at = (iso: string | null, z: string) => (iso ? `${dayShort(iso, z)}, ${timeIn(iso, z)}` : null);
  const rows = (stay
    ? [["Where", l.from.name], ...stayTimes(l).map((t) => [t.slice(0, t.indexOf(" ")), t.slice(t.indexOf(" ") + 1)]), ["Details", l.line]]
    : [["From", placeName(l.from)], ["To", placeName(l.to)], ["Leaves", at(l.dep, tz)], ["Arrives", at(l.arr, l.arrTz || tz)]]
  ).concat([["Times are", foreign(tz) ? `${zoneWord(tz)} time` : null]]).filter(([, v]) => v) as [string, string][];
  const live = () => navigate(l.mode === "train" ? { m: "train", no: l.no, d: l.run || dayKey(l.dep, tz), s: l.to.code || null } : { m: "flight", no: l.no, d: dayKey(l.dep, tz) });
  const remove = () => {
    const undo: any = removeLeg(plan.id, l.id);
    if (undo === undefined) return; // gone already: the first tap did it
    if (!undo) return toast("Couldn't remove it: this phone's storage is full or blocked.");
    toast(l.trip ? "Leg removed. The trip stays in Trips." : stay ? "Stay removed" : "Leg removed", { label: "Undo", run: undo });
  };
  present({
    title: legTitle(l),
    body: (close) => {
      const go = (fn: () => void) => () => (close(), fn());
      return (
        <div className="flex flex-col gap-5">
          <dl className="divide-y rounded-2xl bg-secondary/70 px-4">{rows.map(([k, v]) => <div key={k} className="flex justify-between gap-6 py-3"><dt className="shrink-0 text-muted-foreground">{k}</dt><dd className="tn min-w-0 text-right font-medium">{v}</dd></div>)}</dl>
          <div className="flex flex-col gap-2">
            {l.trip ? <Button size="lg" onClick={go(() => openTrip(l.trip))}><SignalIcon />{tripAction(l.trip) === "Live status" ? "Live status and details" : "Trip details"}</Button> : null}
            {!l.trip && (l.mode === "train" || l.mode === "flight") && l.no && l.dep ? <Button size="lg" onClick={go(live)}><SignalIcon />Live status</Button> : null}
            <Button asChild size="lg" variant="secondary"><a href={mapsTo(stay ? { to: l.from } : l)} target="_blank" rel="noopener"><NavigationIcon />Directions in Google Maps</a></Button>
            {mine && !l.trip ? <Button size="lg" variant="secondary" onClick={go(() => openLocal(plan.id, l))}><PencilIcon />Edit</Button> : null}
            {mine ? <Button size="lg" variant="ghost" className="text-danger-foreground hover:bg-danger-soft hover:text-danger-foreground" onClick={go(remove)}><Trash2Icon />Remove from journey</Button> : null}
          </div>
        </div>
      );
    },
  });
}

const Mode = ({ m, className }: { m: string; className?: string }) => {
  const { Icon, ink, on } = modeOf(m);
  return <span aria-hidden className={cn("grid size-10 place-items-center rounded-full", on, className)} style={{ background: ink }}><Icon className="size-5" /></span>;
};

/** A leg from your trips, a new train or flight (looked up and saved in Trips too), or anything you type. */
export function openAddLeg(planId: string) {
  const plan: any = planById(planId);
  if (!plan) return;
  const inPlan = new Set(plan.legs.map((l: any) => l.tripId).filter(Boolean));
  const yours = (sortedJourneys("all") as any[])
    .filter((j) => !inPlan.has(j.id) && !j.noTimes && Date.parse(j.arr || j.dep) > Date.now() - 2 * 86400000)
    .sort((a, b) => Date.parse(a.dep) - Date.parse(b.dep))
    .slice(0, 8);
  const attach = async (j: any) => {
    await loadGeo();
    addLeg(planId, legOf(j)) ? toast(`${j.kind === "flight" ? "Flight" : "Train"} ${j.no} added`) : toast(NO_ROOM);
  };
  const lookUp = (kind: "train" | "flight") => openAdd(null, { kind, then: async (j) => {
    if (!j) return;
    await loadGeo();
    toast(addLeg(planId, legOf(j)) ? `Added to ${(planById(planId) as any)?.name || "the journey"} too` : "Saved in Trips, but there was no room to add it to the journey.");
  } });
  let left = false;
  present({
    title: "Add a leg",
    body: (close) => {
      const go = (fn: () => void) => () => (left ? undefined : ((left = true), close(), fn())); // two quick taps, one leg
      return (
        <div className="flex flex-col gap-5">
          {yours.length ? (
            <section className="flex flex-col gap-2">
              <h3 className="font-semibold">From your trips</h3>
              {yours.map((j) => (
                <Item key={j.id} asChild className="press w-full flex-nowrap rounded-2xl border-0 bg-secondary/70 p-3 text-left"><button type="button" onClick={go(() => attach(j))}>
                  <ItemMedia><Mode m={j.kind === "flight" ? "flight" : "train"} /></ItemMedia>
                  <ItemContent className="min-w-0 gap-0"><ItemTitle className="tn text-base">{j.kind === "flight" ? "Flight" : "Train"} {j.no}{j.for ? ` · ${j.for}'s` : ""}</ItemTitle><ItemDescription className="tn truncate">{ends(j.from, j.stopOverride || j.to)} · {dayShort(j.dep, j.depTz || IST)}</ItemDescription></ItemContent>
                </button></Item>
              ))}
            </section>
          ) : null}
          <section className="flex flex-col gap-2">
            <h3 className="font-semibold">Something new</h3>
            <div className="grid grid-cols-3 gap-2">
              {MODES.map((m: string) => (
                <button key={m} type="button" onClick={go(() => (m === "train" || m === "flight" ? lookUp(m) : openLocal(planId, { mode: m })))} className="press flex min-h-24 flex-col items-center justify-center gap-2 rounded-2xl bg-secondary/70 p-2 text-center text-sm leading-tight font-semibold outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
                  <Mode m={m} />{m === "stay" ? "Place to stay" : (MODE_NAME as any)[m]}
                </button>
              ))}
            </div>
            <Button variant="secondary" size="lg" onClick={go(() => openLocal(planId, { mode: "train" }))}><MapPinIcon />Add a train outside India</Button>
            <p className="text-[0.8125rem] text-muted-foreground">Indian trains and flights anywhere are looked up and saved in Trips too, so they get live status. Everything else keeps the times you type.</p>
          </section>
        </div>
      );
    },
  });
}

const NOUN: Record<string, string> = { train: "train", flight: "flight", bus: "bus", car: "ride", metro: "metro", ferry: "ferry", walk: "walk", other: "leg", stay: "stay" };
/** A bus, cab, metro, ferry, walk, a stay or anything else: what you type. */
export function openLocal(planId: string, pre: any = {}) {
  const plan: any = planById(planId);
  if (!plan) return;
  const editing = !!pre.id && plan.legs.some((l: any) => l.id === pre.id);
  const touched = { current: false };
  present({
    title: editing ? `Edit ${NOUN[pre.mode] || "leg"}` : pre.mode === "stay" ? "Where you're staying" : "Add a leg",
    dirty: () => touched.current,
    body: (close) => <LocalForm plan={plan} pre={pre} editing={editing} close={close} touched={touched} />,
  });
}
