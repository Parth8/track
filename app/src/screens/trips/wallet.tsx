import * as React from "react";
import { PlusIcon, Trash2Icon, XIcon } from "lucide-react";
import { clock, dayLabel, flightNo, IST, todayIn } from "~/util.js";
import { departsFrom } from "~/journeys.js";
import { liveStatus } from "~/know.js";
import { isOld, tripFor } from "~/old-trip.js";
import { passesFor, removePass } from "~/passes.js";
import { runRecord } from "~/trip-record.js";
import { Button } from "@/components/ui/button";
import { Carousel, type CarouselApi, CarouselContent, CarouselItem } from "@/components/ui/carousel";
import { present } from "@/components/app/present";
import { toast } from "@/components/app/toast";
import { openAddPass } from "@/lib/sheets";
import { cn } from "@/lib/utils";
import { Field, Ticket } from "./ticket";

/** The boarding passes for one flight, full screen, kept bright: opened from this phone, with no signal at all. */
export async function openWallet({ flight, date, startId }: { flight: string; date: string; startId?: string }) {
  const list: any[] = await passesFor(flight, date);
  if (list.length) present({ title: `Boarding passes for ${flightNo(flight)}`, full: "dark", body: (close) => <Wallet list={list} flight={flight} date={date} startId={startId} close={close} /> });
}

/** The screen stays on while a pass is up, also after the app has been away. */
function useAwake() {
  React.useEffect(() => {
    let lock: any = null;
    let on = true;
    const hold = async () => {
      if (!on || document.hidden || !("wakeLock" in navigator)) return;
      lock = await (navigator as any).wakeLock.request("screen").catch(() => null);
      if (!on) lock?.release();
    };
    hold();
    document.addEventListener("visibilitychange", hold);
    return () => ((on = false), document.removeEventListener("visibilitychange", hold), lock?.release().catch(() => {}));
  }, []);
}

function Wallet({ list, flight, date, startId, close }: { list: any[]; flight: string; date: string; startId?: string; close: () => void }) {
  useAwake();
  const trip: any = React.useMemo(() => tripFor(flight, date), [flight, date]);
  const [api, setApi] = React.useState<CarouselApi>();
  const [at, setAt] = React.useState(Math.max(0, list.findIndex((p) => p.id === startId)));
  const [live, setLive] = React.useState<any>(null);
  React.useEffect(() => {
    if (!api) return;
    const go = () => setAt(api.selectedScrollSnap());
    api.on("select", go);
    return () => void api.off("select", go);
  }, [api]);
  // Shown at once from this phone; the live gate, terminal and time fill in after (at security, nothing may wait for the network)
  React.useEffect(() => void (trip && liveStatus(trip).then(setLive, () => {})), []);
  return (
    <div className="flex min-h-0 flex-1 flex-col pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
      <div className="flex items-center gap-2 px-4 py-3">
        <Button variant="secondary" size="icon" className="rounded-full" aria-label="Close" onClick={close}><XIcon className="size-5" /></Button>
        <h2 className="flex-1 text-center font-semibold">{list.length > 1 ? `${list.length} boarding passes` : "Boarding pass"}</h2>
        <Button variant="secondary" size="icon" className="rounded-full" aria-label="Add another passenger's boarding pass" onClick={() => (close(), openAddPass({ trip }))}><PlusIcon className="size-5" /></Button>
      </div>
      <Carousel setApi={setApi} opts={{ startIndex: at, align: "center" }} className="min-h-0 flex-1 *:data-[slot=carousel-content]:h-full">
        <CarouselContent className="-ml-3 h-full">
          {list.map((p) => <CarouselItem key={p.id} className="h-full max-w-md basis-[94%] overflow-y-auto pb-4 pl-3 first:ml-[3%] last:mr-[3%] md:first:ml-[calc(50%-13rem)]"><Pass p={p} trip={trip} live={live} close={close} /></CarouselItem>)}
        </CarouselContent>
      </Carousel>
      {list.length > 1 ? <div aria-hidden className="flex justify-center gap-1.5 py-3">{list.map((p, i) => <i key={p.id} className={cn("h-1.5 rounded-full transition-all", i === at ? "w-5 bg-foreground" : "w-1.5 bg-foreground/30")} />)}</div> : null}
    </div>
  );
}

function Pass({ p, trip, live, close }: { p: any; trip: any; live: any; close: () => void }) {
  const old = isOld(p.date);
  const mine = trip?.from.code === p.from; // live details belong to the saved flight's own departure
  const tz = trip?.depTz || IST;
  const flown: any = mine && old ? (runRecord("flight", trip.no, trip.startDate) as any)?.dep : null;
  const gate = mine ? live?.gate || flown?.gate || departsFrom(trip).gate : null;
  const terminal = mine ? live?.terminal || flown?.terminal || departsFrom(trip).terminal : null;
  const dep = live?.dep || trip?.dep;
  const departs = mine && dep && !trip.noTimes ? clock(dep, tz) : null;
  const remove = async () => {
    const undo = await removePass(p.id);
    close();
    toast("Boarding pass removed", { label: "Undo", run: undo });
  };
  const day = p.date ? `${dayLabel(`${p.date}T12:00:00Z`, "UTC")}${old && p.date.slice(0, 4) !== todayIn(IST).slice(0, 4) ? ` ${p.date.slice(0, 4)}` : ""}` : "";
  return (
    <div className="flex flex-col items-center gap-3">
      <Ticket
        no={p.flight} date={p.date} name={trip?.name} day={day}
        from={{ code: p.from, city: mine ? trip.from.name : "" }} to={{ code: p.to, city: trip?.to.code === p.to ? trip.to.name : "" }}
        fields={old && !gate && !terminal && !departs ? null : <><Field label="Departs" value={departs} big /><Field label="Gate" value={gate || (mine && !old ? "Later" : null)} big /><Field label="Terminal" value={terminal} big /></>}
      >
        <dl className="grid grid-cols-[1fr_auto] items-end gap-x-6"><Field label="Passenger" value={p.name} /><Field label="Seat" value={p.seat} big className="text-right" /></dl>
        <dl className="mt-3 flex gap-8"><Field label="Booking" value={p.pnr} /><Field label="Seq" value={p.seq} /><Field label="Cabin" value={p.cabin} /></dl>
        <div className="mt-5 grid place-items-center">{p.img ? <img src={p.img} alt={`Barcode for ${p.name}`} className={cn("[image-rendering:pixelated]", p.format === "pdf417" ? "w-full" : "size-52")} /> : <p className="py-10 text-center text-sm text-muted-foreground">This pass's code couldn't be drawn on this phone.</p>}</div>
        {old ? null : <p className="mt-5 text-center text-sm text-balance text-muted-foreground">Show this at security and the gate. If it won't scan, turn the brightness up.</p>}
      </Ticket>
      <Button variant="ghost" size="sm" onClick={remove}><Trash2Icon />Remove</Button>
    </div>
  );
}
