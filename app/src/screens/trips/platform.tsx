import * as React from "react";
import { CheckIcon, HandIcon } from "lucide-react";
import { addDays, ago, prefersReducedMotion, todayIn, IST } from "~/util.js";
import { api, ApiError } from "~/api.js";
import { get as getLive } from "~/live.js";
import { berthGuide, BERTH_NAMES, coachInfo, coachWalk, DAYOF_HOURS, inDayOf, isPast, isTrackable, updateJourney } from "~/journeys.js";
import { bayPlace, dayDelay, listOf, NUMBERED_COACH, orderSure, platformAnswer, seatsOf, spotAgree } from "~/platform-day.js";
import { CLASS_NAMES } from "~/trips.js";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Panel, SectionTitle } from "@/components/app/bits";
import { Sure } from "@/components/app/fold";
import { Pills } from "@/components/app/segments";
import { cn } from "@/lib/utils";
import { badge } from "./index";

const DAYOF_EVERY = 3 * 60000;
const NAMES = CLASS_NAMES as Record<string, string>;

/** On the platform: which one, where your coach stands and which way to walk, and the bay your berth is in. */
export function Platform({ j }: { j: any }) {
  const seats: any[] = seatsOf(j);
  const [info, setInfo] = React.useState<any>(() => (j.coachOrder && Date.now() - Date.parse(j.coachOrder.at) < 3 * 86400000 ? j.coachOrder : null));
  const [failed, fail] = React.useState<string | null | undefined>(undefined); // undefined: not asked yet
  const [pick, setPick] = React.useState(0);
  const [today, setToday] = React.useState<any>(null); // what today's run says at your station
  const [seen, setSeen] = React.useState<any>(null); // the tracker's platform for the last run
  const dayOf = !isPast(j) && inDayOf(j);

  React.useEffect(() => {
    let on = true;
    let timer: any = 0;
    const load = async () => {
      const got = await api("/api/dayof", { no: j.no, date: j.startDate, at: j.from.code, fresh: null }, { timeout: 20000, retries: 0 }).catch(() => null);
      if (!on) return;
      setToday((was: any) => got || was || { failed: true }); // keep what we had; with nothing yet, say so
      timer = setTimeout(load, DAYOF_EVERY);
    };
    if (dayOf) load();
    else {
      const kept = j.platformSeen && Date.now() - Date.parse(j.platformSeen.at) < 12 * 3600000 && !j.platformSeen.live ? j.platformSeen : null;
      if (kept) setSeen(kept);
      else
        getLive("train", j.no, addDays(todayIn(IST), -1))
          .then((d: any) => {
            const pf = { pf: (d.stops || []).find((x: any) => x.code === j.from.code)?.platform || null, live: false, at: new Date().toISOString() };
            updateJourney(j.id, { platformSeen: pf });
            on && setSeen(pf);
          })
          .catch(() => {}); // the other sources stand on their own
    }
    if (!info)
      api("/api/coaches", { no: j.no }, { timeout: 22000, retries: 1 })
        .then((d: any) => {
          const c = coachInfo(d);
          updateJourney(j.id, { coachOrder: c });
          on && setInfo(c);
        })
        .catch((e: any) => on && fail(e instanceof ApiError && (e as any).code === "no_coach_order" ? null : "Couldn't reach the coach order just now."));
    return () => ((on = false), clearTimeout(timer));
  }, [j.id, dayOf]);

  if (!seats.length && !j.booking?.platform) return null;
  const seat = seats[Math.min(pick, seats.length - 1)];
  const pf: any = platformAnswer({ j, info, today, seen, dayOf });
  const g: any = seat?.berth ? berthGuide(j.cls, seat.berth) : null;
  const type = g ? (BERTH_NAMES as any)[g.type] : seat?.type;
  const tile = (label: string, value: string, sub?: string | null, tone?: string) => (
    <div className={cn("min-w-0 flex-1 rounded-2xl p-3.5", tone === "ok" ? "bg-success-soft text-success-foreground" : tone === "warn" ? "bg-warning-soft text-warning-foreground" : "bg-secondary/70")}>
      <small className="block text-[0.8125rem] font-medium opacity-80">{label}</small>
      <b className="tn block text-3xl leading-tight font-bold tracking-tight">{value}</b>
      {sub ? <span className="block text-[0.8125rem] leading-snug opacity-80">{sub}</span> : null}
    </div>
  );
  return (
    <section aria-label="On the platform" className="flex flex-col gap-3">
      <SectionTitle>On the platform</SectionTitle>
      <Panel className="gap-4">
        <div role="group" aria-label="Your platform, coach and berth" className="flex gap-2">
          {pf ? tile("Platform", pf.pf, pf.label, pf.tone) : null}
          {seat ? tile("Coach", seat.coach, today?.coaches ? "Today's order" : j.cls ? NAMES[j.cls] : null) : null}
          {seat?.berth ? tile("Berth", String(seat.berth), type || null) : null}
        </div>
        <Run j={j} today={today} dayOf={dayOf} />
        {seats.length > 1 ? <Pills label="Whose seat" value={String(pick)} onChange={(v) => v && setPick(Number(v))} options={seats.map((s, i) => ({ value: String(i), label: `${s.who.split(" ")[0]} · ${s.coach} ${s.berth}` }))} /> : null}
      </Panel>
      {seat ? <Coach key={`${seat.coach}${seat.n}`} j={j} seat={seat} info={info} today={today} failed={failed} /> : null}
      {seat?.berth ? <Berth j={j} seat={seat} g={g} info={info} /> : null}
    </section>
  );
}

/** One line of what today's run says at your station. */
function Run({ j, today, dayOf }: { j: any; today: any; dayOf: boolean }) {
  if (!dayOf) return isPast(j) || !isTrackable(j) ? null : <p className="text-[0.8125rem] text-muted-foreground">From {DAYOF_HOURS} hours before you board, this checks today's run with the railway's own system.</p>;
  if (!today) return <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Spinner />Checking today's run…</p>;
  if (today.failed) return <p role="status" className="text-sm text-muted-foreground">Couldn't check today's run just now. Trying again in a few minutes.</p>;
  const d: any = dayDelay(today);
  return (
    <div role="status" className="flex flex-col gap-2">
      <p className="flex items-center gap-2 text-sm font-medium"><i aria-hidden className="size-2 shrink-0 animate-pulse rounded-full bg-success" /><span className="flex-1">Today's run{d.late ? ` · ${d.late} at ${j.from.name}` : ""}</span><small className="text-[0.8125rem] font-normal text-muted-foreground">{ago(today.status.checkedAt)}</small></p>
      <Sure lines={[d.spread && `Delay at ${j.from.name}: ${d.spread}.`, d.ok.length ? `Answered: ${listOf(d.ok)}.` : null, d.no.length ? `No answer: ${listOf(d.no)}.` : null, today.platform?.ntes?.pf || today.coaches ? null : "The railway's enquiry system hasn't confirmed the platform or coach order yet. This checks again every few minutes while it's open."]} />
    </div>
  );
}

const seqOf = (l: any[]) => l.filter((c) => NUMBERED_COACH.test(c.id)).map((c) => c.id).join(" ");

/** The coach order, drawn as the train. Tap the coach in front of you to see which way to walk. */
function Coach({ j, seat, info, today, failed }: { j: any; seat: any; info: any; today: any; failed?: string | null }) {
  const [here, setHere] = React.useState<number | null>(null);
  const strip = React.useRef<HTMLOListElement>(null);
  const live: any[] | null = today?.coaches?.list?.length ? today.coaches.list.map((c: any) => ({ id: c.id, kind: /^[A-Z]+/.exec(c.id)?.[0] || c.id, cls: c.cls })) : null;
  const list: any[] | null = live || info?.coaches || null;
  const mine = list ? list.findIndex((c) => c.id === seat.coach) : -1;
  // Keep both you and your coach in view, gliding there rather than jumping
  React.useEffect(() => {
    const el = strip.current;
    const b = el?.querySelector<HTMLElement>("[data-mine]");
    const a = el?.querySelector<HTMLElement>("[data-here]") || b;
    if (!el || !a) return;
    const z = b || a;
    const mid = (Math.min(a.offsetLeft, z.offsetLeft) + Math.max(a.offsetLeft + a.offsetWidth, z.offsetLeft + z.offsetWidth)) / 2;
    el.scrollTo({ left: mid - el.clientWidth / 2, behavior: here != null && !prefersReducedMotion() ? "smooth" : "instant" });
  }, [here, mine, list?.length]);
  if (!list)
    return !info && failed === undefined && !today?.coaches ? (
      <Panel aria-busy="true"><Skeleton className="h-5 w-1/2" /><Skeleton className="h-16 w-full rounded-2xl" /></Panel>
    ) : (
      <Panel><p className="text-sm text-muted-foreground">{failed || "No coach order is published for this train. The coach display on the platform shows it on the day."}</p></Panel>
    );
  const same = live && info?.coaches ? seqOf(live) === seqOf(info.coaches) : null;
  const spot: any = live ? null : spotAgree(info, list, seat.coach);
  const walk: any = here != null && mine >= 0 ? coachWalk(list, here, seat.coach) : null;
  const [lo, hi] = here == null || mine < 0 ? [-1, -1] : [Math.min(here, mine), Math.max(here, mine)];
  const engineFirst = live ? null : info.engineFirst; // drawn only from the published order's marks
  const engine = (start: boolean) => (engineFirst === start ? <li aria-hidden className={cn("grid h-16 shrink-0 place-items-center bg-foreground px-3 text-xs font-semibold text-background", start ? "rounded-l-3xl rounded-r-lg" : "rounded-l-lg rounded-r-3xl")}>Engine</li> : null);
  return (
    <Panel className="gap-4 overflow-hidden">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-lg font-bold tracking-tight">Find your coach</h3>
        {live ? <Badge variant="ok"><CheckIcon />Today's run</Badge> : spot?.total ? <Badge variant={badge(spot.yes.length === spot.total ? "ok" : spot.yes.length > spot.total / 2 ? "quiet" : "warn")}>{spot.yes.length === spot.total ? `All ${spot.total} sources place ${seat.coach}` : `${spot.yes.length} of ${spot.total} sources place ${seat.coach}`}</Badge> : null}
      </div>
      <ol ref={strip} aria-label="Coach order. Tap the coach you're at." className="relative -mx-5 flex gap-1 overflow-x-auto overscroll-x-contain px-5 py-1 [scrollbar-width:none]">
        {engine(true)}
        {list.map((c, i) => {
          const [m, h] = [i === mine, i === here];
          return (
            <li key={`${c.id}${i}`} className="shrink-0">
              <button
                type="button" data-mine={m || undefined} data-here={h || undefined} aria-pressed={h} aria-label={`${c.id}${m ? ", your coach" : ""}${h ? ", you're here" : ""}`} onClick={() => setHere(h ? null : i)}
                className={cn("press tn grid h-16 min-w-14 place-content-center rounded-lg px-2 text-center leading-tight outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50", m ? "bg-train text-black" : h ? "bg-primary text-primary-foreground" : i > lo && i < hi ? "bg-train-soft text-train-foreground" : NUMBERED_COACH.test(c.id) ? "bg-secondary" : "bg-secondary/50 text-muted-foreground")}
              >
                <b className="font-bold">{c.id}</b>
                {c.cls ? <small className="text-xs opacity-75">{c.cls}</small> : null}
              </button>
            </li>
          );
        })}
        {engine(false)}
      </ol>
      <p role="status" className="flex items-center gap-2">
        {mine < 0 ? `${seat.coach} isn't in the listed order. Check the coach display on the platform.`
          : here == null ? <><HandIcon aria-hidden className="size-5 text-muted-foreground" />Tap the coach you're standing at</>
          : walk?.steps === 0 ? <b className="font-bold">You're at your coach</b>
          : walk ? <span><b className="tn block text-lg font-bold tracking-tight">Walk {walk.steps} coach{walk.steps > 1 ? "es" : ""} towards {walk.toward}</b><span className="tn text-sm text-muted-foreground">about {walk.meters} m</span></span> : null}
      </p>
      <Sure lines={orderSure({ j, info, list, coach: seat.coach, live: !!live, sameAsPlan: same }) as any} />
    </Panel>
  );
}

/** The bay your berth is in, drawn: two faces, the aisle, and the side berths. */
function Berth({ j, seat, g, info }: { j: any; seat: any; g: any; info: any }) {
  const from = seat.typeFrom === "railway" ? "on your booking" : seat.typeFrom === "layout" ? `from the standard numbering of ${NAMES[j.cls] || j.cls} coaches` : null;
  if (!g)
    return (
      <Panel>
        <h3 className="text-lg font-bold tracking-tight">Find your berth</h3>
        <p className="tn font-semibold">Berth {seat.berth}{seat.type ? ` · ${seat.type}` : ""}</p>
        <Sure lines={[seat.type && from ? `${seat.type}, ${from}.` : null, `${NAMES[j.cls] || "This class"} coaches don't all number berths the same way, so it isn't drawn here.`]} />
      </Panel>
    );
  const kind = (BERTH_NAMES as any)[g.type];
  const where = bayPlace(g, info?.coaches?.find((c: any) => c.id === seat.coach)?.build || null);
  const main = g.places.slice(0, -2);
  const face = (list: any[]) => (
    <span className="flex flex-1 flex-col gap-1.5">
      {list.map((p: any) => (
        <span key={p.n} className={cn("tn flex flex-1 items-center justify-between gap-2 rounded-xl px-3 py-2.5", p.n === g.berth ? "bg-train font-bold text-black" : "bg-card text-muted-foreground")}><b>{p.n}</b><small className="text-xs">{p.type}</small></span>
      ))}
    </span>
  );
  return (
    <Panel className="gap-4">
      <h3 className="text-lg font-bold tracking-tight">Find your berth</h3>
      <p><b className="tn block text-lg font-bold tracking-tight">Look for {g.first}–{g.last}</b><span className="text-sm text-muted-foreground">above the bay{where ? `, ${where}` : ""}</span></p>
      <div role="img" aria-label={`Bay ${g.first} to ${g.last}. Berth ${g.berth} is the ${kind.toLowerCase()} berth${g.side ? " on the side, along the aisle" : " in the main bay"}.`} className="flex items-stretch gap-2 rounded-2xl bg-secondary/70 p-2">
        {face(main.slice(0, main.length / 2))}
        {face(main.slice(main.length / 2))}
        <span className="flex w-5 items-center justify-center text-xs text-muted-foreground"><span className="[writing-mode:vertical-rl]">aisle</span></span>
        {face(g.places.slice(-2))}
      </div>
      <p className="tn text-sm"><b className="font-semibold">{g.berth} · {kind}</b>{g.side ? " · along the aisle" : " · in the main bay"}</p>
      <Sure lines={[`${kind}${from ? `, ${from}` : ""}.`, "Each bay's berth numbers are marked above it, and they rise from one end of the coach to the other, so you can find it from either door.", !where ? "Where the bay sits in the coach depends on the coach's build, which isn't published for this train." : null]} />
    </Panel>
  );
}
