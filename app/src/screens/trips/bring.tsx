import * as React from "react";
import { CheckIcon, FileSpreadsheetIcon, PlaneIcon, TrainFrontIcon } from "lucide-react";
import { keepTrips, readTrips } from "~/import-trips.js";
import { shortDay, withYear } from "~/trips.js";
import { flightNo } from "~/util.js";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { Panel } from "@/components/app/bits";
import { Trouble } from "@/components/app/trouble";
import { present } from "@/components/app/present";
import { Segments } from "@/components/app/segments";
import { toast } from "@/components/app/toast";
import { navigate } from "@/lib/router";
import { shortName } from "@/lib/trip";
import { cn } from "@/lib/utils";

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
type Read = Awaited<ReturnType<typeof readTrips>>;

/** Choose a file, from a button that isn't one. */
export function chooseTrips() {
  const box = Object.assign(document.createElement("input"), { type: "file", accept: ".csv,.tsv,.txt,text/csv,text/plain,text/tab-separated-values", hidden: true });
  box.onchange = () => (box.files?.[0] && void bringTrips(box.files[0]), box.remove());
  box.oncancel = () => box.remove();
  document.body.append(box);
  box.click();
}
/** Trips from another app's file: what was found in it, before anything is kept. */
export async function bringTrips(file: File) {
  if (file.size > 8_000_000) return void toast("That file is too big to be a list of trips.");
  if (/\.(xlsx?|numbers|ods|pdf|zip)$/i.test(file.name)) return void toast("Track reads text files. In your spreadsheet, choose Export or Save as, then CSV.");
  // Excel's "Unicode Text" is UTF-16: its first two bytes say so
  const raw = await file.arrayBuffer();
  const [a, b] = new Uint8Array(raw, 0, Math.min(2, raw.byteLength));
  const text = new TextDecoder(a === 0xff && b === 0xfe ? "utf-16le" : a === 0xfe && b === 0xff ? "utf-16be" : "utf-8").decode(raw);
  present({ title: "Bring your trips", body: (close) => <Bring text={text} name={file.name} close={close} /> });
}

function Bring({ text, name, close }: { text: string; name: string; close: () => void }) {
  const [got, set] = React.useState<Read | null | "lost">(null);
  const [order, setOrder] = React.useState<"dmy" | "mdy" | undefined>();
  const [doubt, setDoubt] = React.useState(false);
  const [all, showAll] = React.useState(false);
  React.useEffect(() => {
    let on = true;
    readTrips(text, { order }).then((r) => on && (set(r), r.doubt && setDoubt(true)), () => on && set("lost"));
    return () => void (on = false);
  }, [text, order]);
  if (got === "lost") return <Trouble Icon={FileSpreadsheetIcon} title="Track couldn't read that just now" body="It needs its lists of airports and stations the first time. Check your connection and choose the file again." acts={[{ label: "Close", run: close }]} />;
  if (!got) return <p role="status" className="flex items-center justify-center gap-3 py-16 text-muted-foreground"><Spinner className="size-5" />Reading {name}</p>;
  const { trips, left } = got;
  if (!trips.length)
    return <Trouble alert={false} Icon={FileSpreadsheetIcon} title="No trips in that file" body={left.length ? `Every row was missing something Track needs. Row ${left[0].row}: ${left[0].why}.` : "Track looks for a day, a flight or train number, and where from and where to, in any order and under any heading."} acts={[{ label: "Close", run: close }]} />;
  const fresh = trips.filter((t) => !t.saved).length;
  const known = trips.length - fresh;
  const timed = trips.filter((t: any) => t.j.result).length;
  const list = [...trips].sort((a: any, b: any) => Date.parse(b.j.dep) - Date.parse(a.j.dep));
  const keep = () => {
    const r = keepTrips(trips);
    close();
    const past = trips.every((t: any) => Date.parse(t.j.dep) < Date.now());
    toast(r.full ? `${count(r.added, "trip")} added, then this phone's storage was full.` : [r.added ? `${count(r.added, "trip")} added` : null, r.filled ? `${count(r.filled, "trip")} you had filled in` : null].filter(Boolean).join(", "), { label: past ? "See the globe" : "Show", run: () => navigate(past ? { v: "profile" } : { m: "train", v: "journeys" }) });
  };
  return (
    <div className="flex flex-col gap-4">
      <Panel data-theme="dark" className="hue-dusk gap-1 border-0">
        <h2 className="poster text-4xl leading-tight">{count(trips.length, "trip")}</h2>
        <p className="text-[0.9375rem] font-medium">{[got.flights ? count(got.flights, "flight") : null, got.trains ? count(got.trains, "train") : null, timed ? `${timed} with how they really went` : null].filter(Boolean).join(", ")}</p>
        <p className="text-sm opacity-85">{known ? (fresh ? `${known} already here. Their gaps are filled, nothing is doubled.` : "All of them are already here. Their gaps are filled, nothing is doubled.") : "Read on this phone. Nothing was sent anywhere."}</p>
      </Panel>
      {doubt ? (
        <div className="flex flex-col gap-2">
          <p className="px-1 text-sm">A day like 03/04 could be read two ways. Which is it in this file?</p>
          <Segments<"dmy" | "mdy"> label="Which comes first in its dates" value={order || (got.order as any)} onChange={setOrder} options={[{ value: "dmy", label: "3 April" }, { value: "mdy", label: "March 4" }]} />
        </div>
      ) : null}
      <ul aria-label="What was found" className="divide-y rounded-2xl bg-secondary/60 px-4">
        {(all ? list : list.slice(0, 5)).map(({ j, saved, row }: any) => (
          <li key={row} className="flex items-center gap-3 py-3">
            <span aria-hidden className={cn("grid size-9 shrink-0 place-items-center rounded-xl", j.kind === "flight" ? "bg-flight-soft text-flight-foreground" : "bg-train-soft text-train-foreground")}>{j.kind === "flight" ? <PlaneIcon className="size-4.5" /> : <TrainFrontIcon className="size-4.5" />}</span>
            <span className="min-w-0 flex-1 leading-snug"><b className="block truncate font-semibold">{shortName(j.from.name)} to {shortName(j.to.name)}</b><span className="tn block text-sm text-muted-foreground">{flightNo(j.no)}, {j.startDate.slice(0, 4) === String(new Date().getFullYear()) ? shortDay(j.startDate) : withYear(j.startDate)}</span></span>
            {j.lastSeen?.cancelled ? <Badge variant="bad">Cancelled</Badge> : saved ? <Badge variant="info"><CheckIcon />Here</Badge> : null}
          </li>
        ))}
      </ul>
      {list.length > 5 && !all ? <Button variant="ghost" onClick={() => showAll(true)}>Show all {list.length}</Button> : null}
      {left.length ? (
        <details className="rounded-2xl bg-secondary/60 px-4 py-3 text-sm">
          <summary className="min-h-6 font-medium">{count(left.length, "row")} left out</summary>
          <ul className="mt-2 flex flex-col gap-1 text-muted-foreground">{left.slice(0, 30).map((l) => <li key={l.row}>Row {l.row}: {l.why}</li>)}</ul>
        </details>
      ) : null}
      <Button size="lg" onClick={keep}>{fresh ? `Add ${count(fresh, "trip")}` : "Fill in the gaps"}</Button>
    </div>
  );
}
