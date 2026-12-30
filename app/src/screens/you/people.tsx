import * as React from "react";
import { BookUserIcon, CameraIcon, ChevronRightIcon, FileUpIcon, UserPlusIcon, XIcon } from "lucide-react";
import { dayLabel, dtf, IST } from "~/util.js";
import { isFlight, sortedJourneys } from "~/journeys.js";
import { canPickContact, importContactFiles, myName, myPhoto, peopleBook, personPhoto, pickContacts, removePerson, setMyPhoto, setPerson, shrinkPhoto } from "~/people.js";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { RIBBON_RING } from "@/components/app/bands";
import { Face, Panel, SectionTitle } from "@/components/app/bits";
import { toast } from "@/components/app/toast";
import { navigate } from "@/lib/router";
import { keep, looks, trips } from "@/lib/store";
import { openTrip } from "@/lib/trip";
import { tidy } from "@/screens/trips/who";

/** A file you choose, without leaving the page's own button. */
export function Pick({ accept, multiple, onFiles, children, className, label }: { accept: string; multiple?: boolean; onFiles: (f: File[]) => void; children: React.ReactNode; className?: string; label?: string }) {
  return (
    <label className={className}>
      <input type="file" accept={accept} multiple={multiple} aria-label={label} className="sr-only" onChange={(e) => { const f = [...(e.target.files || [])]; e.target.value = ""; if (f.length) onFiles(f); }} />
      {children}
    </label>
  );
}
const facePick = "tap relative shrink-0 cursor-pointer rounded-full outline-none focus-within:ring-[3px] focus-within:ring-ring/50";
const photo = (f: File[], then: (url: string) => void) => shrinkPhoto(f[0]).then(then, () => toast("That file isn't a photo we can read."));

export function Me({ all }: { all: any[] }) {
  looks.use();
  const has = !!myPhoto();
  const since = all.map((j) => j.createdAt || j.dep).filter(Boolean).sort()[0];
  const mine = all.filter((j) => !j.for).length;
  const theirs = all.length - mine;
  const [name, setName] = React.useState(myName());
  React.useEffect(() => setName(myName()), [myName()]);
  return (
    <Panel data-theme="light" className="hue-you relative flex-row items-center gap-4 overflow-hidden border-0">
      <div className="flex flex-col items-center gap-1">
        <Pick accept="image/*" label={has ? "Change your photo" : "Add your photo"} className={facePick} onFiles={(f) => photo(f, (url) => (setMyPhoto(url) === false ? toast("Couldn't save the photo on this phone.") : (looks.bump(), toast("Photo added. It shows on your passes."))))}>
          <Face className="size-18 text-2xl" />
          <span aria-hidden className="absolute -right-1 -bottom-1 grid size-7 place-items-center rounded-full bg-primary text-primary-foreground ring-3 ring-card"><CameraIcon className="size-4" /></span>
        </Pick>
        {has ? <button type="button" className="tap mt-1 text-xs text-muted-foreground underline underline-offset-4" onClick={() => (setMyPhoto(null), looks.bump())}>Remove</button> : null}
      </div>
      <div className="min-w-0 flex-1">
        <Input value={name} maxLength={24} placeholder="Your name" aria-label="Your name" autoComplete="given-name" enterKeyHint="done" onChange={(e) => setName(e.target.value)} onBlur={() => (keep.set("myName", name.trim() || null), looks.bump())} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} className="-ml-3 h-11 border-transparent bg-transparent px-3 text-2xl! font-bold tracking-tight shadow-none dark:bg-transparent" />
        <p className="text-sm font-medium opacity-80">{since ? <>{`Tracking since ${dtf("en-GB", { month: "long", year: "numeric" }).format(new Date(since))}`}<br />{`${mine} trip${mine === 1 ? "" : "s"} of yours${theirs ? `, ${theirs} you follow` : ""}`}</> : "Add a trip and it'll count here"}</p>
      </div>
    </Panel>
  );
}

export function People() {
  looks.use();
  trips.use();
  const [name, setName] = React.useState("");
  const all: any[] = sortedJourneys("all");
  const soon: any[] = sortedJourneys("upcoming");
  const names = [...new Map([...all.map((j) => j.for).filter(Boolean), ...Object.values(peopleBook() as any).map((p: any) => p.name)].map((n: string) => [n.toLowerCase(), n])).values()];
  const added = (n: number, from = "") => toast(`Added ${n} ${n === 1 ? "person" : "people"}${from}`);
  const save = (who: string, extra: object) => {
    if (setPerson(who, extra) === false) toast("Couldn't save that on this phone. Storage may be full or blocked.");
    looks.bump();
  };
  return (
    <>
      <SectionTitle>People</SectionTitle>
      <Panel className="gap-0 py-2">
        {names.length ? (
          <ul className="divide-y">
            {names.map((who) => {
              const theirs = all.filter((j) => j.for?.toLowerCase() === who.toLowerCase());
              const next = soon.find((j) => j.for?.toLowerCase() === who.toLowerCase());
              const sub = next ? `Next: ${next.from.name} to ${next.to.name}, ${dayLabel(next.dep, (isFlight(next) && next.depTz) || IST)}` : theirs.length ? `${theirs.length} trip${theirs.length === 1 ? "" : "s"}` : "No trips yet";
              const words = <span className="min-w-0 flex-1"><b className="block truncate font-semibold">{who}</b><span className="block truncate text-sm text-muted-foreground">{sub}</span></span>;
              return (
                <li key={who} className="flex items-center gap-3 py-3">
                  <Pick accept="image/*" label={personPhoto(who) ? `Change ${who}'s photo` : `Add a photo of ${who}`} className={facePick} onFiles={(f) => photo(f, (url) => save(who, { photo: url }))}><span className="block rounded-full p-[3px]" style={{ background: next ? RIBBON_RING(1) : "var(--secondary)" }}><Face name={who} className="size-12 ring-2 ring-card" /></span></Pick>
                  {theirs.length ? <button type="button" className="press flex min-w-0 flex-1 items-center gap-2 text-left" onClick={() => (next ? openTrip(next) : navigate({ m: "train", v: "journeys" }))}>{words}<ChevronRightIcon className="size-5 shrink-0 text-muted-foreground" /></button>
                    : <>{words}<Button variant="ghost" size="icon" aria-label={`Remove ${who}`} onClick={() => (removePerson(who), looks.bump(), toast(`Removed ${who}`))}><XIcon className="size-5 text-muted-foreground" /></Button></>}
                </li>
              );
            })}
          </ul>
        ) : null}
        <Accordion type="multiple" defaultValue={names.length ? [] : ["add"]}>
          <AccordionItem value="add" className={names.length ? "border-t" : ""}>
            <AccordionTrigger className="py-3.5 text-base hover:no-underline"><span className="flex items-center gap-2"><UserPlusIcon className="size-5 text-link" />Add someone</span></AccordionTrigger>
            <AccordionContent className="flex flex-col gap-3 p-1">
              <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); const n = tidy(name); if (n) (save(n, {}), setName("")); }}>
                <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={24} placeholder="Type a name" aria-label="Add someone by name" autoCapitalize="words" enterKeyHint="done" className="min-w-0 flex-1 bg-secondary/70" />
                <Button type="submit" size="lg" disabled={!tidy(name)}>Add</Button>
              </form>
              {canPickContact() ? <Button variant="secondary" onClick={async () => { const l: any[] = await pickContacts().catch(() => []); l.forEach((c) => setPerson(c.name, c.photo ? { photo: c.photo } : {})); looks.bump(); if (l.length) added(l.length); }}><BookUserIcon />Pick from contacts</Button> : null}
              <Button asChild variant="secondary"><Pick accept=".vcf,text/vcard,text/x-vcard,text/directory" multiple className="cursor-pointer" onFiles={async (f) => { const n = await importContactFiles(f).catch(() => 0); looks.bump(); n ? added(n, " from your contacts") : toast("No names in that file. Is it a contact card (.vcf)?"); }}><FileUpIcon />Import from Contacts</Pick></Button>
              <Accordion type="single" collapsible>
                <AccordionItem value="how" className="border-0">
                  <AccordionTrigger className="py-2 text-sm">How to import on iPhone</AccordionTrigger>
                  <AccordionContent className="text-sm text-muted-foreground">
                    <ol className="flex list-decimal flex-col gap-1.5 pl-5">
                      <li>Open Contacts and tap Lists. Make a list, say "Track", and add the people you travel with.</li>
                      <li>Touch and hold the list, tap Export, and save it to Files. (For one person: open them, tap Share Contact, Save to Files.)</li>
                      <li>Come back here, tap Import from Contacts, and pick that file.</li>
                    </ol>
                    <p className="mt-2">Only names and photos are read. Numbers, emails and the rest are skipped, and nothing leaves this phone.</p>
                  </AccordionContent>
                </AccordionItem>
              </Accordion>
            </AccordionContent>
          </AccordionItem>
        </Accordion>
      </Panel>
    </>
  );
}
