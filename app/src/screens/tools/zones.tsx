import * as React from "react";
import { ShareIcon, XIcon } from "lucide-react";
import { clock, dtf, tzOffset } from "~/util.js";
import { allZones, deviceZone, zoneCity, zoneLong, zoneName } from "~/zones.js";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Panel, Time } from "@/components/app/bits";
import { present } from "@/components/app/present";
import { send } from "@/lib/share";
import { keep } from "@/lib/store";
import { cn } from "@/lib/utils";

type City = { tz: string; city: string; role?: string; saved?: boolean };
const KEY = "tzCities";
const saved = (): City[] => {
  try {
    return (JSON.parse(keep.get(KEY) || "[]") || []).filter((x: any) => x?.tz).slice(0, 6);
  } catch {
    return [];
  }
};
// A few names people search by that aren't in the zone ids
const ALSO: Record<string, string> = { "Asia/Kolkata": "India Delhi Mumbai Bengaluru Bangalore Hyderabad Chennai", "Asia/Dubai": "UAE Abu Dhabi", "Europe/London": "UK England", "America/New_York": "USA East", "America/Los_Angeles": "USA West California San Francisco", "Asia/Riyadh": "Saudi Jeddah", "Asia/Qatar": "Doha", "Australia/Sydney": "Australia", "Asia/Tokyo": "Japan", "Europe/Berlin": "Germany Frankfurt", "Europe/Paris": "France", "America/Toronto": "Canada", "Asia/Singapore": "Singapore" };
let index: { tz: string; city: string; words: string }[] | null = null;
const zones = () => (index ||= (allZones() as string[]).map((tz) => ({ tz, city: zoneCity(tz), words: `${zoneCity(tz)} ${tz} ${zoneLong(null, tz)} ${ALSO[tz] || ""}`.toLowerCase() })));

/** This moment in each place: where it happens, the other airport, you, and cities you add. */
export function openZones({ iso, tz, city, places = [] }: { iso?: string; tz: string; city?: string; places?: City[] }) {
  present({ title: "This time, around the world", body: <Zones iso={iso || new Date().toISOString()} from={{ tz, city: city || zoneCity(tz) }} places={places} /> });
}

/** The hour at a glance: a little clock, dark at night. */
function Face({ iso, tz }: { iso: string; tz: string }) {
  const p: any = Object.fromEntries(dtf("en-US", { timeZone: tz, hourCycle: "h23", hour: "2-digit", minute: "2-digit" }).formatToParts(new Date(iso)).map((x: any) => [x.type, x.value]));
  const [h, m] = [+p.hour % 24, +p.minute];
  const night = h < 6 || h >= 19;
  const hand = (deg: number, len: number, w: number) => <line x1="20" y1="20" x2={20 + Math.sin((deg * Math.PI) / 180) * len} y2={20 - Math.cos((deg * Math.PI) / 180) * len} strokeWidth={w} strokeLinecap="round" stroke="currentColor" />;
  return <svg aria-hidden viewBox="0 0 40 40" className={cn("size-11 shrink-0 rounded-full", night ? "bg-[#123069] text-white" : "bg-[#ffe39a] text-[#12204a]")}>{hand(((h % 12) + m / 60) * 30, 9, 3)}{hand(m * 6, 13, 2)}</svg>;
}

function Zones({ iso, from, places }: { iso: string; from: City; places: City[] }) {
  const [mine, setMine] = React.useState(saved);
  const [q, setQ] = React.useState("");
  const put = (l: City[]) => (keep.set(KEY, JSON.stringify(l.slice(0, 6))), setMine(l.slice(0, 6)), setQ(""));
  const at = new Date(iso);
  const day = (tz: string) => dtf("en-GB", { timeZone: tz, weekday: "short", day: "numeric", month: "short" }).format(at);
  const key = (tz: string) => Date.parse(`${dtf("en-CA", { timeZone: tz }).format(at)}T00:00:00Z`);
  const rel = (tz: string) => {
    const d = Math.round((key(tz) - key(from.tz)) / 86400000);
    return d === 0 ? "Same day" : d === 1 ? "Next day" : d === -1 ? "Day before" : d > 0 ? `${d} days later` : `${-d} days before`;
  };
  const gap = (tz: string) => {
    const d = tzOffset(tz, at) - tzOffset(from.tz, at);
    const a = Math.abs(d);
    return d ? `${d > 0 ? "+" : "−"}${Math.floor(a / 60)}h${a % 60 ? ` ${a % 60}m` : ""}` : "Same time";
  };
  const rows: City[] = [{ ...from, role: "Where it happens" }];
  const has = (c: City) => rows.some((r) => r.tz === c.tz && r.city === c.city);
  for (const p of places) if (p?.tz && !has(p)) rows.push(p);
  const here = deviceZone();
  if (!rows.some((r) => r.tz === here)) rows.push({ tz: here, city: zoneCity(here), role: "You" });
  for (const c of mine) if (!has(c)) rows.push({ ...c, saved: true });
  const words = q.trim().toLowerCase();
  const found = words.length < 2 ? [] : zones().filter((z) => z.words.includes(words)).slice(0, 6);
  const text = rows.slice(0, 4).map((r, i) => (i ? `${clock(iso, r.tz)} ${day(r.tz)} in ${r.city}` : `${clock(iso, r.tz)} ${zoneName(iso, r.tz)} on ${day(r.tz)} in ${r.city}`)).join(" · that's ");
  return (
    <div className="flex flex-col gap-4">
      <Panel className="p-2">
        <ol className="divide-y">
          {rows.map((r, i) => (
            <li key={`${r.tz}${r.city}`} className="flex items-center gap-3 p-3">
              <Face iso={iso} tz={r.tz} />
              <span className="min-w-0 flex-1 leading-snug"><b className="block truncate font-semibold">{r.city}</b><small className="tn block text-[0.8125rem] text-muted-foreground">{[r.role, zoneName(iso, r.tz), i ? gap(r.tz) : zoneLong(iso, r.tz)].filter(Boolean).join(" · ")}</small></span>
              <span className="shrink-0 text-right leading-snug"><Time iso={iso} tz={r.tz} className="block text-lg font-bold tracking-tight" /><small className="tn block text-[0.8125rem] text-muted-foreground">{i ? `${day(r.tz)} · ${rel(r.tz)}` : day(r.tz)}</small></span>
              {r.saved ? <Button variant="ghost" size="icon-sm" aria-label={`Remove ${r.city}`} onClick={() => put(mine.filter((x) => !(x.tz === r.tz && x.city === r.city)))}><XIcon /></Button> : null}
            </li>
          ))}
        </ol>
      </Panel>
      <Command shouldFilter={false} className="h-auto rounded-3xl bg-card">
        <CommandInput value={q} onValueChange={setQ} placeholder="Add a city: London, Toronto, Sydney…" aria-label="Add a city" className="h-12 text-base" />
        {words.length >= 2 ? (
          <CommandList>
            <CommandEmpty>No city by that name</CommandEmpty>
            <div className="p-1">{found.map((z) => <CommandItem key={z.tz} value={z.tz} onSelect={() => put([...mine.filter((x) => x.tz !== z.tz), { tz: z.tz, city: z.city }])} className="min-h-12 justify-between rounded-2xl px-3"><b className="font-semibold">{z.city}</b><span className="tn text-[0.8125rem] text-muted-foreground">{zoneLong(iso, z.tz)} · {clock(iso, z.tz)}</span></CommandItem>)}</div>
          </CommandList>
        ) : null}
      </Command>
      <Button size="lg" variant="secondary" className="bg-card" onClick={() => void send({ title: "This time, around the world", text, copied: "Copied" })}><ShareIcon />Share these times</Button>
      <p className="text-[0.8125rem] text-muted-foreground">Worked out for this exact date, daylight saving included. Cities you add stay on this device.</p>
    </div>
  );
}
