import * as React from "react";
import { PlusIcon, RouteIcon, SignalIcon } from "lucide-react";
import { IST } from "~/util.js";
import { fetchShort, unpackShare } from "~/links.js";
import { chainsIn, countLegs, createPlan, fromShared, isStay, legNow, legTitle, loadPlans, PLAN_MAX, planById, planSummary } from "~/plans.js";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { Panel } from "@/components/app/bits";
import { Blank } from "@/components/app/blank";
import { Page, Pushed } from "@/components/app/screen";
import { Trouble } from "@/components/app/trouble";
import { toast } from "@/components/app/toast";
import { linkTo, navigate, useRoute } from "@/lib/router";
import { keep, useNow, usePlans, useTrips } from "@/lib/store";
import { cn } from "@/lib/utils";
import { Journey } from "./journey";
import { hueOf } from "@/components/app/scene";
import { dayShort, ends, geo, legOf, loadGeo, modeOf, NO_ROOM, placeName, resolved, spanOf, timeIn, wayOf } from "./words";

/** Journeys: the list, one of yours, or one someone shared. */
export function Plans() {
  const r = useRoute();
  if (r.s || r.hash) return <Shared key={r.s || r.hash} s={r.s} hash={r.hash} />;
  return r.id ? <Yours key={r.id} id={r.id} /> : <List />;
}

const DISMISS = "plans-offers-off";
const dismissed = (): string[] => {
  try {
    return JSON.parse(keep.get(DISMISS) || "[]");
  } catch {
    return [];
  }
};

function startNew() {
  const all = loadPlans() as any[];
  if (all.length >= PLAN_MAX) return toast(`This phone keeps ${PLAN_MAX} journeys. Delete one you no longer need to start another.`);
  // One you started and left with nothing in it is picked up again, not joined by another
  const p = all.find((x) => !x.legs.length && x.name === "New journey") || createPlan("New journey");
  p ? navigate({ v: "plans", id: p.id, add: "1" }) : toast(NO_ROOM);
}

function List() {
  const now = useNow(60000);
  const plans = usePlans();
  const trips = useTrips("all");
  const [, again] = React.useReducer((x: number) => x + 1, 0);
  React.useEffect(() => void (document.title = "Journeys · Track"), []);
  // What's still to come first, soonest at the top; finished journeys after, the latest first
  const sorted = plans.map((p) => ({ p, s: planSummary(p, now) as any })).sort((a, b) => {
    const [x, y] = [a.s.stage === "done", b.s.stage === "done"];
    return Number(x) - Number(y) || (x ? (b.s.start ?? 0) - (a.s.start ?? 0) : (a.s.start ?? Infinity) - (b.s.start ?? Infinity));
  });
  const off = dismissed();
  // Trips you saved that join up (the train gets in, then the flight leaves from there)
  const offers = (chainsIn(trips, plans) as any[][]).map((chain) => ({ chain, key: chain.map((j) => j.id).join("+") })).filter((o) => !off.includes(o.key)).slice(0, 2);
  return (
    <Page scene="road" className={plans.length ? "lg:max-w-5xl" : ""} title="Journeys" lead="Door to door, every leg" action={plans.length > 2 ? <Button size="icon" aria-label="Add a journey" onClick={startNew}><PlusIcon className="size-5" /></Button> : null}>
      {offers.map(({ chain, key }) => <Offer key={key} chain={chain} no={() => (keep.set(DISMISS, JSON.stringify([...dismissed(), key].slice(-50))), again())} />)}
      {plans.length ? null : (
        <Blank scene="coast" title="Plan the whole way" text="A journey holds every leg of a trip: the cab to the station, the train, the flight after it, the metro at the other end. See it on a map, with the time between legs, and share it.">
          <Button size="lg" onClick={startNew}><PlusIcon />New journey</Button>
        </Blank>
      )}
      {plans.length ? <ul className="flex flex-col gap-4 lg:grid lg:grid-cols-2">{sorted.map(({ p }) => <li key={p.id}><PlanCard p={p} now={now} /></li>)}
        {/* The road goes on: the next one starts where the last card ends */}
        <li className="relative -mt-4 pt-10 lg:mt-0 lg:pt-0">
          <i aria-hidden className="absolute top-0 left-10 h-10 lg:hidden border-l-3 border-dashed border-journey/60" />
          <button type="button" aria-label="New journey" onClick={startNew} className="press flex h-full min-h-32 w-full items-center gap-4 rounded-3xl border-2 border-dashed border-journey/60 bg-card/60 p-5 text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
            <span aria-hidden className="sticker"><PlusIcon /></span>
            <span className="leading-snug"><b className="block font-semibold">New journey</b><span className="text-sm text-muted-foreground">Any mix of trains, flights, metros, cabs and stays</span></span>
          </button>
        </li></ul> : null}
    </Page>
  );
}

function Offer({ chain, no }: { chain: any[]; no: () => void }) {
  const [a, z] = [chain[0], chain[chain.length - 1]];
  const [busy, setBusy] = React.useState(false); // one tap, one journey
  const make = async () => {
    setBusy(true);
    await loadGeo();
    const p = createPlan(`${a.from.name.split(" ")[0]} to ${placeName(z.stopOverride || z.to)}`, chain.map(legOf) as any);
    setBusy(false);
    if (!p) return toast(NO_ROOM);
    toast("Journey made from your trips");
    navigate({ v: "plans", id: p.id });
  };
  return (
    <Panel role="region" aria-label="Trips that connect" className="bg-journey-soft">
      <div>
        <p className="text-sm font-semibold text-journey-foreground">These trips connect</p>
        <h2 className="tn text-lg font-bold tracking-tight">{chain.map((j) => `${j.kind === "flight" ? "Flight" : "Train"} ${j.no}`).join(", then ")}</h2>
        <p className="tn text-muted-foreground">{ends(a.from, z.stopOverride || z.to)}, {dayShort(a.dep, a.depTz || IST)}</p>
      </div>
      <div className="flex flex-wrap gap-2"><Button disabled={busy} onClick={make}><RouteIcon />Make them one journey</Button><Button variant="ghost" onClick={no}>Not now</Button></div>
    </Panel>
  );
}

const STAGE: Record<string, { v: any; text: string }> = { on: { v: "ok", text: "On now" }, done: { v: "info", text: "Done" } };

function PlanCard({ p, now }: { p: any; now: number }) {
  const legs = resolved(p);
  const sum = planSummary({ legs } as any, now) as any;
  const stage = STAGE[sum.stage];
  const at = legNow(legs, sum.states);
  const nl = at >= 0 ? legs[at] : null;
  const here = nl && sum.states[at] === "now";
  return (
    <a {...linkTo({ v: "plans", id: p.id })} className="press block rounded-3xl outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
      <Panel className="gap-0 overflow-visible bg-transparent p-0 shadow-none">
        <div data-theme="dark" data-morph={`plan|${p.id}`} className={cn(hueOf(p.id), "hue-low notch-b rounded-t-3xl p-5")}>
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1"><h2 className="line-clamp-2 poster wrap-anywhere text-3xl leading-tight">{p.name || "Journey"}</h2><p className="line-clamp-2 font-medium opacity-80">{wayOf(legs)}</p></div>
          {stage ? <Badge variant={stage.v}>{stage.text}</Badge> : null}
        </div>
        {/* The whole way as one line: a length of colour for each leg */}
        {legs.length ? (
          <div aria-hidden className="mt-4 mb-1 flex items-center">
            {legs.slice(0, 8).map((l, i) => {
              const { Icon, ink, on } = modeOf(l.mode);
              const past = sum.states[i] === "done";
              return <React.Fragment key={l.id}>{i ? <i className={cn("h-2 min-w-1 flex-1", past ? "bg-white" : "bg-white/25")} /> : null}<span className={cn("grid size-10 shrink-0 ring-3 ring-white/25 place-items-center rounded-full", on)} style={{ background: ink }}><Icon className="size-4" /></span></React.Fragment>;
            })}
          </div>
        ) : null}
        </div>
        <div className="notch-t rounded-b-3xl bg-card px-5 pt-4 pb-5">
        <p className="tn text-sm text-muted-foreground">{[spanOf(sum.start, sum.end, legs) || "No dates yet", legs.length ? countLegs(legs) : null].filter(Boolean).join(" · ")}</p>
        {nl ? <p className="tn mt-1 font-medium"><b className="font-semibold">{here ? "Now" : "Next"}:</b> {legTitle(nl)}{nl.dep && !(isStay(nl) && here) ? ` · ${dayShort(nl.dep, nl.tz)}${nl.depDay ? "" : `, ${timeIn(nl.dep, nl.tz)}`}` : ""}</p> : null}
        </div>
      </Panel>
    </a>
  );
}

const Wait = () => <Pushed scene="road" title="Journey" back={{ v: "plans" }}><div role="status" aria-label="Opening the journey" className="flex flex-col gap-4"><Skeleton className="h-10 w-2/3 rounded-xl" /><Skeleton className="h-72 rounded-3xl" /><Skeleton className="h-40 rounded-3xl" /></div></Pushed>;
const Missing = ({ title, text, label }: { title: string; text: string; label: string }) => {
  React.useEffect(() => void (document.title = `${title} · Track`), [title]);
  return (
  <Pushed scene="road" title="Journeys" back={{ v: "plans" }}>
    <Empty className="flex-none rounded-3xl border-0 bg-card p-8"><EmptyHeader><EmptyMedia variant="icon" className="size-14 rounded-2xl"><RouteIcon className="size-6" /></EmptyMedia><EmptyTitle className="text-xl font-bold">{title}</EmptyTitle><EmptyDescription className="text-base">{text}</EmptyDescription></EmptyHeader><EmptyContent><Button onClick={() => navigate({ v: "plans" }, { replace: true })}>{label}</Button></EmptyContent></Empty>
  </Pushed>
  );
};

function useGeo() {
  const [ready, set] = React.useState(false);
  React.useEffect(() => void loadGeo().finally(() => set(true)), []);
  return ready;
}

function Yours({ id }: { id: string }) {
  usePlans();
  useTrips();
  const ready = useGeo();
  const plan: any = planById(id);
  if (!plan) return <Missing title="Journey not found" text="It may have been deleted on this phone." label="All journeys" />;
  return ready ? <Journey plan={plan} legs={resolved(plan)} /> : <Wait />;
}

function Shared({ s, hash }: { s: string | null; hash: string | null }) {
  const [plan, set] = React.useState<any>(undefined);
  React.useEffect(() => {
    let on = true;
    (async () => {
      const got: any = await (s ? fetchShort(s) : unpackShare(hash!)).catch(() => null);
      const data: any = got?.kind === "journey" ? fromShared(got.data) : null;
      if (data) {
        await loadGeo().catch(() => {});
        // Places a shared journey names by code but without coordinates: this phone may know them
        for (const l of data.legs) for (const p of [l.from, l.to]) if (!Number.isFinite(p.lat) && p.code) Object.assign(p, geo(p.code, l.mode === "flight") || {});
      }
      if (on) set(got?.trouble ? "trouble" : data ? { name: data.name, legs: data.legs.map((l: any, i: number) => ({ ...l, id: `s${i}` })) } : null);
    })();
    return () => void (on = false);
  }, []);
  if (plan === undefined) return <Wait />;
  if (plan === "trouble") return <Pushed scene="road" title="Journey" back={{ v: "plans" }}><Trouble Icon={SignalIcon} title="This journey didn't load" body={navigator.onLine === false ? "No connection on this phone. Try again when you're back online." : "Track's server didn't answer. The link itself is fine: try again in a minute."} acts={[{ label: "Try again", run: () => location.reload() }]} /></Pushed>;
  if (!plan) return <Missing title="This journey couldn't be opened" text={"The link may have expired (they last about a year) or been copied only in part."} label="My journeys" />;
  return <Journey plan={plan} legs={plan.legs} sharedId={s || ""} />;
}
