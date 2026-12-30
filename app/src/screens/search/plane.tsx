import * as React from "react";
import { InfoIcon, PlaneIcon, SignalIcon, WifiOffIcon } from "lucide-react";
import { ApiError, planeInfo } from "~/api.js";
import { makerOf, typeLine } from "~/plane-facts.js";
import { zoneName } from "~/zones.js";
import { clock, dayLabel } from "~/util.js";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Panel, SectionTitle, Time } from "@/components/app/bits";
import { Passing } from "@/components/app/passing";
import { onSky, Sky } from "@/components/app/sky";
import { Pushed } from "@/components/app/screen";
import { Trouble } from "@/components/app/trouble";
import { linkTo, navigate, useRoute } from "@/lib/router";
import { PlanePhoto } from "@/screens/status/plane-photo";

/** One plane, by the registration painted near its tail: what it is, who flies it, and its day. */
export function Plane() {
  const { reg } = useRoute();
  const [got, set] = React.useState<{ a?: any; err?: any }>({});
  const load = () => (set({}), planeInfo(reg).then((a: any) => set({ a }), (err: any) => set({ err })));
  React.useEffect(() => void load(), []);
  const { a, err } = got;
  const maker = a?.maker || makerOf(a?.icaoType);
  const search = { label: "Search again", run: () => navigate({ m: "flight" }) };
  const again = { label: "Try again", run: load };
  return (
    <Pushed title={reg} sub="Aircraft" back={{ m: "flight" }}>
      {err ? (
        !navigator.onLine ? <Trouble Icon={WifiOffIcon} title="You're offline" body="Check your connection, then try again." acts={[again]} />
        : err instanceof ApiError && ["not_found", "invalid_reg"].includes((err as any).code) ? <Trouble Icon={PlaneIcon} title={`No plane found as ${reg}`} body="A registration looks like VT-IIK, A6-EUA or N784AV. It's painted near the tail." acts={[search]} />
        : <Trouble Icon={SignalIcon} title="Plane details are taking a moment" body="The service that has them didn't answer. Try again in a minute." acts={[again, search]} />
      ) : !a ? (
        <div role="status" aria-label="Looking up this plane" className="flex flex-col gap-4"><Skeleton className="aspect-3/2 w-full rounded-3xl bg-card" /><Skeleton className="h-40 rounded-3xl bg-card" /></div>
      ) : (
        <>
          <Sky at={Date.now()} lat={a.position?.lat} lon={a.position?.lon} className="flex min-h-56 flex-col items-start gap-2 p-5 pb-24">
            <Passing of="clouds" moving={!!a.position} />
            <p className="text-[0.9375rem] font-semibold opacity-80">{a.owner || "Aircraft"}</p>
            <p className="tn text-[clamp(2.75rem,15vw,4rem)] leading-none font-bold tracking-tighter">{a.reg || reg}</p>
            {a.position ? <p className={`${onSky} tn mt-1 flex items-center gap-2 text-foreground`}><i className="live-dot" />In the air now: {Math.round(a.position.altFt || 0).toLocaleString("en-US")} ft{a.position.speedKmh ? `, ${a.position.speedKmh} km/h` : ""}</p> : null}
          </Sky>
          <Panel className="gap-0">
            <PlanePhoto photo={a.photo} reg={a.reg} />
            <div className="flex items-center gap-3"><h2 className="text-2xl font-bold tracking-tight">{a.model || a.icaoType || "Unknown type"}</h2>{maker && !(a.model || "").includes(maker) ? <Badge variant="info">{maker}</Badge> : null}</div>
            {typeLine(a.icaoType) ? <p className="mt-1 text-muted-foreground">{typeLine(a.icaoType)}</p> : null}
            <dl className="mt-3 divide-y">
              {([["Exact model", a.variant], ["Transponder", a.hex?.toUpperCase()]] as const).filter(([, v]) => v).map(([k, v]) => <div key={k} className="flex justify-between gap-4 py-2.5"><dt className="shrink-0 text-muted-foreground">{k}</dt><dd className="tn text-right font-medium">{v}</dd></div>)}
            </dl>
          </Panel>
          {a.flights?.length ? (
            <>
              <SectionTitle>Its flights, yesterday to tomorrow</SectionTitle>
              <Panel className="gap-0 py-1"><ol className="divide-y">{a.flights.map((f: any, i: number) => <Flown key={i} f={f} />)}</ol></Panel>
            </>
          ) : <p className="flex items-center gap-2 px-1 text-muted-foreground"><InfoIcon className="size-4" />No flights listed for this plane around today.</p>}
          <p className="px-1 text-[0.8125rem] text-muted-foreground">Aircraft details from hexdb.io; its flights from FlightAware; photo from Planespotters.net. A plane's age isn't published freely, so it isn't shown.</p>
        </>
      )}
    </Pushed>
  );
}

const SAY: Record<string, [string, "ok" | "info" | "bad" | "accent"]> = { air: ["In the air", "accent"], landed: ["Landed", "ok"], cancelled: ["Cancelled", "bad"] };
function Flown({ f }: { f: any }) {
  const out = f.times.out.actual || f.times.out.est || f.times.out.sched;
  const tz = f.from.tz || "UTC";
  const [say, tone] = SAY[f.phase] || ["Scheduled", "info"];
  return (
    <li>
      <a {...linkTo({ m: "flight", no: f.number.replace(/\s+/g, ""), d: f.date })} aria-label={`${f.number}, ${f.from.city || f.from.code} to ${f.to.city || f.to.code}, ${clock(out, tz)} ${dayLabel(out, tz)}. ${say}`} className="press flex items-center gap-3 py-3">
        <span className="w-19 shrink-0 leading-snug"><b className="font-semibold"><Time iso={out} tz={tz} /></b><small className="block text-xs text-muted-foreground">{dayLabel(out, tz)}<br />{zoneName(out, tz)}</small></span>
        <span className="min-w-0 flex-1 leading-snug"><b className="font-semibold">{f.from.code} → {f.to.code}</b><small className="block truncate text-[0.8125rem] text-muted-foreground">{f.number} · {f.from.city} to {f.to.city}</small></span>
        <Badge variant={tone}>{say}</Badge>
      </a>
    </li>
  );
}
