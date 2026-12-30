import * as React from "react";
import { BookUserIcon } from "lucide-react";
import { loadJourneys } from "~/journeys.js";
import { canPickContact, peopleBook, pickContact, setPerson } from "~/people.js";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Face } from "@/components/app/bits";
import { Pills, Segments } from "@/components/app/segments";

export const tidy = (s: string) => s.trim().replace(/\s+/g, " ") || null;
/** Whose trip is it? Yours, or someone you're following: null is you; "" is someone still to be named. */
export function Whose({ value, onChange }: { value: string | null; onChange: (v: string | null) => void }) {
  const [more, setMore] = React.useState<string[]>([]);
  const known = React.useMemo(() => [...new Map([...more, ...(loadJourneys() as any[]).map((x) => x.for).filter(Boolean), ...Object.values(peopleBook() as any).map((p: any) => p.name)].map((n: string) => [n.toLowerCase(), n])).values()].slice(0, 10), [more]);
  const contact = async () => {
    const c: any = await pickContact().catch(() => null);
    if (!c) return;
    setPerson(c.name, c.photo ? { photo: c.photo } : {});
    setMore([c.name, ...more]);
    onChange(c.name);
  };
  return (
    <div className="flex flex-col gap-3">
      <span className="text-sm font-medium">Whose trip?</span>
      <Segments label="Whose trip?" value={value === null ? "mine" : "theirs"} onChange={(v) => onChange(v === "mine" ? null : "")} options={[{ value: "mine", label: "Mine" }, { value: "theirs", label: "Someone else's" }]} />
      {value !== null ? (
        <>
          {known.length ? <Pills label="People you follow" value={known.find((n) => n.toLowerCase() === value.trim().toLowerCase()) || ""} onChange={(v) => v && onChange(v)} options={known.map((n) => ({ value: n, label: <><Face name={n} className="-ml-1.5 size-6" />{n}</> }))} /> : null}
          {canPickContact() ? <Button type="button" variant="secondary" size="sm" className="self-start" onClick={contact}><BookUserIcon />From contacts</Button> : null}
          <Input aria-label="Their name" autoFocus={!known.length} autoComplete="off" autoCapitalize="words" maxLength={24} placeholder="Their name, like Mum or Riya" value={value} onChange={(e) => onChange(e.target.value)} />
        </>
      ) : null}
    </div>
  );
}
