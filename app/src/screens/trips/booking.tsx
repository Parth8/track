import * as React from "react";
import { PencilIcon, RefreshCwIcon, TicketIcon } from "lucide-react";
import { ago } from "~/util.js";
import { bookingChip, isPast, journeyById, updateJourney } from "~/journeys.js";
import { checkBooking, GENDERS, KIND_WORD, passengerLine, pnrError, PNR_PRIVACY, whoLine } from "~/trips.js";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/app/toast";
import { badge } from "./index";

/** Chart and overall state, with when it was checked. */
export function BookingHead({ b }: { b: any }) {
  const chip: any = bookingChip(b);
  const chart = b.chart === "prepared" ? "Chart prepared" : b.chart === "not_prepared" ? "Chart not prepared yet" : null;
  return (
    <p className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm">
      {chip ? <Badge variant={badge(chip.cls)}>{chip.text}</Badge> : null}
      {chart ? <span className="font-medium">{chart}</span> : null}
      {b.checkedAt ? <small className="text-[0.8125rem] text-muted-foreground">Checked {ago(b.checkedAt)}</small> : null}
    </p>
  );
}

const TONE: Record<string, any> = { confirmed: "ok", rac: "late", waitlist: "late", cancelled: "bad" };

/**
 * Who's travelling: a row each. Public PNR status shows seats, not names, so each passenger's name,
 * age and gender can be added by hand; they're kept by passenger number, so a re-check never overwrites them.
 */
export function Passengers({ b, travellers = {}, onSave }: { b: any; travellers?: Record<string, any>; onSave?: (n: number, t: any) => void }) {
  const [editing, edit] = React.useState<number | null>(null);
  const ps: any[] = b.passengers || [];
  if (!ps.length) return null;
  return (
    <ol aria-label={`${ps.length} passenger${ps.length > 1 ? "s" : ""}`} className="divide-y">
      {ps.map((p) => (
        <li key={p.n} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
          <span aria-hidden className="tn grid size-8 shrink-0 place-items-center rounded-full bg-secondary text-sm font-semibold">{p.n}</span>
          {editing === p.n ? (
            <Details p={p} t={travellers[p.n]} done={(t) => (edit(null), t !== undefined && onSave?.(p.n, t))} />
          ) : (
            <>
              <span className="min-w-0 flex-1 leading-snug">
                <b className="tn block font-semibold">{passengerLine(p)}</b>
                <span className="tn block text-[0.8125rem] text-muted-foreground">{whoLine(p, travellers[p.n])}{p.booking ? ` · booked ${p.booking}` : ""}</span>
              </span>
              {(KIND_WORD as any)[p.kind] ? <Badge variant={TONE[p.kind] || "info"}>{(KIND_WORD as any)[p.kind]}</Badge> : null}
              {onSave ? <Button variant="ghost" size="icon-sm" aria-label={`${travellers[p.n]?.name ? "Edit" : "Add"} details for passenger ${p.n}`} onClick={() => edit(p.n)}><PencilIcon /></Button> : null}
            </>
          )}
        </li>
      ))}
    </ol>
  );
}

/** t: undefined when cancelled, null when cleared. */
function Details({ p, t, done }: { p: any; t?: any; done: (t?: any) => void }) {
  const [name, setName] = React.useState(t?.name || "");
  const [age, setAge] = React.useState(String(t?.age || ""));
  const [gender, setGender] = React.useState(t?.gender || "");
  const save = (e: React.FormEvent) => {
    e.preventDefault();
    const n = { name: name.trim().replace(/\s+/g, " "), age: age ? Number(age) : null, gender: gender || null };
    done(n.name || n.age || n.gender ? n : null);
  };
  return (
    <form onSubmit={save} className="flex min-w-0 flex-1 flex-col gap-2">
      <Input autoFocus value={name} onChange={(e) => setName(e.target.value)} maxLength={40} autoComplete="off" placeholder="Name" aria-label={`Passenger ${p.n}'s name`} />
      <div className="grid grid-cols-2 gap-2">
        <Input value={age} onChange={(e) => setAge(e.target.value.replace(/\D/g, "").slice(0, 3))} inputMode="numeric" autoComplete="off" placeholder="Age" aria-label="Age" />
        <NativeSelect value={gender} onChange={(e) => setGender(e.target.value)} aria-label="Gender">
          <NativeSelectOption value="">Gender</NativeSelectOption>
          {Object.entries(GENDERS).map(([k, v]) => <NativeSelectOption key={k} value={k}>{v as string}</NativeSelectOption>)}
        </NativeSelect>
      </div>
      <div className="grid grid-cols-2 gap-2"><Button type="button" variant="secondary" onClick={() => done()}>Cancel</Button><Button type="submit">Save</Button></div>
    </form>
  );
}

/** A train booking's live status from its PNR: confirmed or not, who's on it, the chart. */
export function BookingStatus({ j }: { j: any }) {
  const [busy, set] = React.useState(false);
  const past = isPast(j);
  const check = async () => {
    set(true);
    try {
      toast((await checkBooking(journeyById(j.id) || j, { fresh: true })) || "Booking status is up to date");
    } catch (e) {
      toast(pnrError(e));
    }
    set(false);
  };
  if (!j.booking && (!j.pnr || past)) return null;
  const again = <Button variant="secondary" size="sm" className="self-start" disabled={busy} onClick={check}>{busy ? <Spinner /> : j.booking ? <RefreshCwIcon /> : <TicketIcon />}{j.booking ? "Check again" : "Get booking status"}</Button>;
  if (!j.booking)
    return (
      <div className="flex flex-col gap-3">
        <p className="text-sm">See whether it's confirmed, your coach and berth, and the chart, from your PNR.</p>
        {again}
        <p className="text-[0.8125rem] text-muted-foreground">{PNR_PRIVACY}</p>
      </div>
    );
  const save = (n: number, t: any) => {
    const all = { ...(j.travellers || {}) };
    if (t) all[n] = t;
    else delete all[n];
    updateJourney(j.id, { travellers: all });
  };
  return (
    <div className="flex flex-col gap-4">
      <BookingHead b={j.booking} />
      <Passengers b={j.booking} travellers={j.travellers || {}} onSave={save} />
      {!past && j.pnr ? again : null}
    </div>
  );
}
