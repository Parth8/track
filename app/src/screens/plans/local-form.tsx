import * as React from "react";
import { CheckIcon, LocateFixedIcon, MapPinIcon, PlusIcon } from "lucide-react";
import { addDays, dtf, todayIn } from "~/util.js";
import { api } from "~/api.js";
import { addLeg, between, isStay, MODE_NAME, updateLeg } from "~/plans.js";
import { allZones, deviceZone } from "~/zones.js";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { DayField } from "@/components/app/day-field";
import { Pills } from "@/components/app/segments";
import { toast } from "@/components/app/toast";
import { dayKey, dayTo, isoIn, modeOf, NO_ROOM, placeFromText, resolved, sameZone, zoneWord } from "./words";

const LOCAL = ["train", "bus", "car", "metro", "ferry", "walk", "other"];
const HINT: Record<string, string> = { train: "Train name or number on your ticket", bus: "Bus number or operator", car: "Cab, taxi or who's driving", metro: "Line, like Purple line", ferry: "Ferry or operator", walk: "", other: "What it is", stay: "Address, booking name, room" };
const names = MODE_NAME as Record<string, string>;
const hm = (iso: string | null | undefined, zone: string) => (iso ? dtf("en-GB", { timeZone: zone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(iso)) : "");

export function LocalForm({ plan, pre: given, editing, close, touched }: { plan: any; pre: any; editing: boolean; close: () => void; touched: { current: boolean } }) {
  const legs = React.useMemo(() => resolved(plan), []);
  const stay = isStay(given);
  // A stay with no days given: the first night or more between legs with nowhere to sleep yet
  const pre = React.useMemo(() => {
    if (!stay || given.id || given.inAt) return given;
    const at = legs.findIndex((l, i) => legs[i + 1] && (between(l, legs[i + 1]) as any)?.kind === "stay");
    return at < 0 ? given : { ...given, inAt: legs[at].arr, outAt: legs[at + 1].dep, tz: legs[at].arrTz || legs[at].tz, near: legs[at].to };
  }, []);
  const was = editing ? pre : null;
  const last = !editing ? legs.filter((l) => l.arr || l.dep).pop() : null;
  const [mode, setMode] = React.useState<string>(pre.mode || "car");
  // Where you'll be by then: a cab from Heathrow is on London time
  const [tz, setTz] = React.useState<string>(was?.tz || pre.tz || (last ? last.arrTz || last.tz : null) || deviceZone());
  const [from, setFrom] = React.useState<any>(pre.from || (last && !stay ? last.to : null));
  const [to, setTo] = React.useState<any>(pre.to || null);
  const [line, setLine] = React.useState(was?.line || pre.line || "");
  const start = was?.dep || pre.dep || pre.inAt || pre.day || last?.arr || last?.dep;
  const [day, setDay] = React.useState(start ? dayKey(start, tz) : todayIn(tz));
  // Check-out follows check-in along until you set it yourself
  const [out, setOut] = React.useState(was?.arr || pre.outAt ? dayKey(was?.arr || pre.outAt, tz) : addDays(day, 1));
  const outSet = React.useRef(!!(was?.arr || pre.outAt));
  // A leg into another time zone, or that gets in days later, keeps both when it's edited
  const arrTz0: string | null = !stay && was?.arr && was.arrTz && !sameZone(was.arrTz, tz) ? was.arrTz : null;
  const days0 = !stay && was?.arr && was.dep ? dayTo(was.dep, tz, was.arr, was.arrTz || tz) : 0;
  const [dep, setDep] = React.useState(was?.depDay ? "" : hm(was?.dep || pre.dep, tz));
  const [arr, setArr] = React.useState(was?.arrDay ? "" : hm(was?.arr, arrTz0 || tz));
  const typed = [day, dep, arr, tz].join("|");
  const opened = React.useRef(typed).current;
  const [err, setErr] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const range: [string, string] = [addDays(todayIn(tz), -365), addDays(todayIn(tz), 400)];
  const near = [pre.near, from, to, ...legs.map((l) => l.to)].find((x) => x && Number.isFinite(x.lat));

  const miss = (id: string, words: string) => (setErr(words), document.getElementById(id)?.focus());
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (!from?.name) return miss("leg-from", stay ? "Where are you staying?" : "Where does it start?");
    if (!stay && !to?.name) return miss("leg-to", "Where does it go?");
    setErr(null);
    setBusy(true); // (placing them can take a moment: a second tap mustn't add it twice)
    const place = async (p: any) => (Number.isFinite(p.lat) ? p : (await placeFromText(p.name))?.place || p);
    const a = await place(from);
    const b = stay ? a : await place(to);
    setBusy(false);
    // (a stay with only its days: from the first minute of one to the last of the other)
    const [depDay, arrDay] = [stay && !dep, stay && !arr];
    const zone = arrTz0 || tz;
    let t0 = isoIn(day, depDay ? "00:00" : dep, tz);
    let t1 = isoIn(stay ? out : day, arrDay ? "23:59" : arr, zone);
    if (stay && Date.parse(t1!) <= Date.parse(t0!)) return setErr("Check-out is before check-in.");
    if (!stay && was && typed === opened) [t0, t1] = [was.dep || null, was.arr || null]; // times untouched
    else if (!stay && t0 && t1) {
      // Past midnight, or as many days on as it was: counted on the calendar, so a clock change can't shift it
      const on = (n: number) => isoIn(addDays(day, n), arr, zone);
      t1 = on(days0 >= 2 || (days0 > 0 && !sameZone(zone, tz)) ? days0 : 0); // (one day on is only ever "past midnight": worked out again)
      if (Date.parse(t1!) <= Date.parse(t0)) t1 = on(Math.max(0, days0) + 1);
    }
    const fields = { mode, line: mode === "walk" ? null : line.trim() || null, from: a, to: b, dep: t0, arr: t1, tz, arrTz: zone, ...(was?.run && typed !== opened ? { run: null } : {}), ...(stay ? { depDay, arrDay } : {}) };
    if (!(was ? updateLeg(plan.id, was.id, fields) : addLeg(plan.id, fields))) return setErr(NO_ROOM);
    close();
    toast(was ? (stay ? "Stay updated" : "Leg updated") : `${names[mode]} added`);
  };

  const here = deviceZone();
  const time = (id: string, label: string, value: string, set: (v: string) => void) => <Field><FieldLabel htmlFor={id}>{label}</FieldLabel><Input id={id} type="time" value={value} onChange={(e) => set(e.target.value)} className="tn" /></Field>;
  return (
    <form noValidate onSubmit={save} onInput={() => (touched.current = true)} className="flex flex-col gap-5">
      {stay ? null : <Pills label="How" value={mode} onChange={(m) => m && ((touched.current = true), setMode(m))} options={LOCAL.map((m) => { const { Icon } = modeOf(m); return { value: m, label: <><Icon className="size-4" />{names[m].split(" ")[0]}</> }; })} />}
      <PlaceInput id="leg-from" label={stay ? "Where" : "From"} value={from} onChange={setFrom} near={near} hint={stay ? "A hotel, or a home address" : undefined} here={!stay} />
      {stay ? null : <PlaceInput id="leg-to" label="To" value={to} onChange={setTo} near={near} />}
      {mode === "walk" ? null : <Field><FieldLabel htmlFor="leg-line">Details (optional)</FieldLabel><Input id="leg-line" value={line} maxLength={60} placeholder={HINT[mode]} onChange={(e) => setLine(e.target.value)} /></Field>}
      <DayField mode="flight" label={stay ? "Check-in day" : "Day"} value={day} range={range} onChange={(d) => { touched.current = true; setDay(d); if (stay && (!outSet.current || out < d)) setOut(addDays(d, 1)); }} />
      {stay ? <>{time("leg-dep", "Check-in time (optional)", dep, setDep)}<DayField mode="flight" label="Check-out day" value={out} range={range} onChange={(d) => ((outSet.current = touched.current = true), setOut(d))} />{time("leg-arr", "Check-out time (optional)", arr, setArr)}</>
        : <div className="grid grid-cols-2 gap-3">{time("leg-dep", "Leaves", dep, setDep)}{time("leg-arr", arrTz0 ? `Gets there (${zoneWord(arrTz0)} time)` : "Gets there", arr, setArr)}</div>}
      {/* Times are where the leg is: any zone can be chosen (a cab in London, planned from India) */}
      <Field><FieldLabel htmlFor="leg-tz">Times in</FieldLabel>
        <NativeSelect id="leg-tz" value={tz} onChange={(e) => setTz(e.target.value)}>
          {[...new Set([here, "Asia/Kolkata", tz, ...(allZones() as string[])])].map((z) => <NativeSelectOption key={z} value={z}>{sameZone(z, here) ? `${zoneWord(z)} time (this phone)` : `${zoneWord(z)} time${z.includes("/") ? ` · ${z.split("/")[0]}` : ""}`}</NativeSelectOption>)}
        </NativeSelect>
      </Field>
      {err ? <FieldError>{err}</FieldError> : null}
      <Button type="submit" size="lg" disabled={busy}>{was ? <CheckIcon /> : <PlusIcon />}{was ? "Save changes" : "Add to journey"}</Button>
    </form>
  );
}

/** Any place at all: a station or airport this phone knows, or a suggestion from OpenStreetMap as you type. */
function PlaceInput({ id, label, value, onChange, near, hint = "A place, station or airport", here }: { id: string; label: string; value: any; onChange: (p: any) => void; near?: any; hint?: string; here?: boolean }) {
  const [text, setText] = React.useState<string>(value?.name || "");
  const [note, setNote] = React.useState(Number.isFinite(value?.lat) ? "On the map" : "");
  const [list, setList] = React.useState<any[]>([]);
  const it = React.useRef({ picked: value?.name || "", text: value?.name || "", typed: false, timer: 0 as any }).current;
  React.useEffect(() => () => clearTimeout(it.timer), []);
  const suggest = async (q: string) => {
    if (q.length < 3 || navigator.onLine === false) return setList([]);
    const got: any = await api("/api/place", { q, near: near && !near.here && near.name !== "Where I was" ? `${near.lat.toFixed(2)},${near.lon.toFixed(2)}` : null }, { timeout: 10000, retries: 1 }).catch(() => null);
    if (it.text.trim() !== q || it.picked) return; // typed on, or already chosen
    // Say when the search itself is down, so it doesn't read as "no such place"
    if (!got) setNote("Place search isn't answering. You can still use what you typed.");
    else if (got.townsOnly) setNote("Showing towns and areas only: landmark search isn't answering.");
    setList(got?.places || []);
  };
  const type = (v: string) => {
    it.text = v;
    it.typed = true;
    it.picked = "";
    setText(v);
    setNote("");
    onChange({ name: v.trim() });
    clearTimeout(it.timer);
    it.timer = setTimeout(() => suggest(v.trim()), 350);
  };
  const pick = (p: any) => {
    it.picked = it.text = p.name;
    setText(p.name);
    setNote(`On the map: ${p.label}`);
    setList([]);
    onChange({ name: p.name, lat: p.lat, lon: p.lon });
  };
  // Leaving the field: place what was typed, unless a suggestion was picked or the text changed meanwhile
  const leave = async () => {
    const said = it.text;
    if (!said.trim() || it.picked) return;
    const got = await placeFromText(said);
    if (!got || it.text !== said || it.picked) return;
    setNote(got.note);
    onChange(got.place);
  };
  const locate = () => {
    if (!("geolocation" in navigator)) return setNote("This browser can't share where you are.");
    setNote("Finding you…");
    navigator.geolocation.getCurrentPosition(
      (p) => {
        const name = (it.typed && it.text.trim()) || "Where I was"; // (the last stop's name, filled in for you, isn't where you are)
        it.picked = it.text = name;
        setText(name);
        setNote("On the map, from this phone's location");
        onChange({ name, lat: +p.coords.latitude.toFixed(5), lon: +p.coords.longitude.toFixed(5), here: true });
      },
      (e) => setNote(e.code === 1 ? "Location is off for Track in this browser." : "Couldn't find where you are just now."),
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 60000 }
    );
  };
  return (
    <Field className="gap-2">
      <div className="flex items-center justify-between gap-3"><FieldLabel htmlFor={id}>{label}</FieldLabel>{here ? <Button type="button" size="sm" variant="ghost" className="tap -my-1 h-7 text-link" onClick={locate}><LocateFixedIcon />Use where I am</Button> : null}</div>
      <Input id={id} value={text} maxLength={80} placeholder={hint} autoComplete="off" onChange={(e) => type(e.target.value)} onBlur={leave} />
      {list.length ? (
        <ul aria-label={`${label}: places`} className="overflow-hidden rounded-2xl bg-secondary/70 p-1">
          {list.map((p, i) => <li key={i}><button type="button" onPointerDown={(e) => e.preventDefault()} onClick={() => pick(p)} className="press flex min-h-11 w-full items-start gap-2.5 rounded-xl px-3 py-2.5 text-left text-[0.9375rem] outline-none focus-visible:bg-card"><MapPinIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-link" />{p.label}</button></li>)}
        </ul>
      ) : null}
      {note ? <FieldDescription role="status">{note}</FieldDescription> : null}
    </Field>
  );
}
