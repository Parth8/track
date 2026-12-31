import * as React from "react";
import { ChevronRightIcon, GlobeIcon } from "lucide-react";
import { byCountry, flagOf } from "~/countries.js";
import { placesBeen } from "~/travel.js";
import { dtf } from "~/util.js";
import { Button } from "@/components/ui/button";
import { Panel, SectionTitle } from "@/components/app/bits";
import { Postmark, useAirports } from "@/components/app/postmark";
import { present } from "@/components/app/present";
import { shortName } from "@/lib/trip";

type Place = { code: string; name: string; kind: "flight" | "train"; at: string; tz: string; n: number };
type Country = { cc: string; country: string; places: Place[] };
const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const first = (p: Place) => dtf("en-GB", { month: "long", year: "numeric", timeZone: p.tz }).format(new Date(p.at));
const Flag = ({ c }: { c: Country }) => (flagOf(c.cc) ? <span aria-hidden className="text-[1.375rem] leading-none">{flagOf(c.cc)}</span> : <GlobeIcon aria-hidden className="size-5 text-muted-foreground" />);

/** The places you've been: one page of your passport here, however many there are, and all of it a tap away. */
export function Passport({ past }: { past: any[] }) {
  const places = placesBeen(past) as Place[];
  useAirports();
  if (!places.length) return null;
  const countries = byCountry(places) as Country[];
  // Eight on the cover: the newest of each country first, so the inks show, then the newest of the rest
  const newest = (l: Place[]) => [...l].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  const ones = countries.map((c) => c.places[0]);
  const cover = [...newest(ones), ...newest(places.filter((p) => !ones.includes(p)))].slice(0, 8);
  const flags = countries.slice(0, 7);
  return (
    <>
      <SectionTitle>Your passport</SectionTitle>
      <Panel className="p-0">
        <button type="button" className="press flex w-full flex-col gap-5 rounded-3xl p-5 text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50" onClick={() => openPassport(countries, places.length)} aria-label={`Your passport: ${count(places.length, "place")} in ${count(countries.length, "country", "countries")}. Open it`}>
          <span className="flex w-full items-center gap-3">
            <span className="min-w-0 flex-1 leading-snug"><b className="tn block font-semibold">{count(places.length, "place")}, {count(countries.length, "country", "countries")}</b><span className="mt-1.5 flex items-center gap-1.5">{flags.map((c) => <Flag key={c.cc} c={c} />)}{countries.length > 7 ? <span className="tn text-sm font-semibold text-muted-foreground">+{countries.length - 7}</span> : null}</span></span>
            <ChevronRightIcon aria-hidden className="size-5 shrink-0 text-muted-foreground" />
          </span>
          <span aria-hidden className="grid w-full grid-cols-4 justify-items-center gap-y-3">{cover.map((p) => <Postmark key={p.kind + p.code} code={p.code} kind={p.kind} at={p.at} tz={p.tz} className="size-[min(4.5rem,19vw)]" />)}</span>
        </button>
      </Panel>
    </>
  );
}

const openPassport = (countries: Country[], n: number) => present({ title: "Your passport", about: `${count(n, "place")} in ${count(countries.length, "country", "countries")}`, wide: true, body: <div className="flex flex-col gap-7 pt-1">{countries.map((c) => <Pages key={c.cc || c.country} c={c} />)}</div> });

const PAGE = 12;
/** A country's stamps, the newest first. */
function Pages({ c }: { c: Country }) {
  const [all, show] = React.useState(false);
  const list = all || c.places.length <= PAGE + 2 ? c.places : c.places.slice(0, PAGE);
  return (
    <section aria-label={c.country} className="flex flex-col gap-4">
      <h3 className="flex items-center gap-2.5 text-lg font-bold tracking-tight"><Flag c={c} />{c.country}<span className="tn ml-auto text-sm font-medium text-muted-foreground">{count(c.places.length, "place")}</span></h3>
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(5.25rem,29%),1fr))] gap-x-2 gap-y-4">
        {list.map((p) => (
          <li key={p.kind + p.code} className="flex min-w-0 flex-col items-center gap-2 text-center">
            <Postmark code={p.code} kind={p.kind} at={p.at} tz={p.tz} />
            <span className="line-clamp-2 w-full text-xs leading-tight wrap-anywhere text-muted-foreground">{shortName(p.name).replace(/ (Jn|Junction)$/i, "")}<span className="sr-only">, first {first(p)}{p.n > 1 ? `, ${p.n} times` : ""}</span></span>
          </li>
        ))}
      </ul>
      {list.length < c.places.length ? <Button variant="secondary" onClick={() => show(true)}>Show all {c.places.length}</Button> : null}
    </section>
  );
}
