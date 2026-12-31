import * as React from "react";
import { ChevronRightIcon, CoffeeIcon, DownloadIcon, HeartIcon, InfoIcon, Link2OffIcon, MessageSquareWarningIcon, RefreshCwIcon, ShareIcon, ShieldCheckIcon, SmartphoneIcon, Trash2Icon, type LucideIcon } from "lucide-react";
import { journeysSize, clearJourneys, restoreJourneys, snapshotJourneys, sortedJourneys } from "~/journeys.js";
import { deleteLinks, linksMade } from "~/links.js";
import { resetLive } from "~/live.js";
import { clearPasses, restorePasses } from "~/passes.js";
import { clearRecords } from "~/trip-record.js";
import { dtf } from "~/util.js";
import { VERSION } from "~/version.js";
import { readBackup, writeBackup } from "~/backup.js";
import { installPlace, installWay, onInstallChange } from "~/install.js";
import { Item, ItemContent, ItemDescription, ItemMedia, ItemTitle } from "@/components/ui/item";
import { Out, Panel, SectionTitle } from "@/components/app/bits";
import { ask } from "@/components/app/present";
import { Segments } from "@/components/app/segments";
import { toast } from "@/components/app/toast";
import { newer, updateApp } from "@/lib/keeper";
import { setClock, setTheme, theme, twelve } from "@/lib/looks";
import { today } from "@/lib/router";
import { saveFile } from "@/lib/share";
import { openSources } from "@/lib/sheets";
import { keep, looks, passes, plans, trips } from "@/lib/store";
import { cn } from "@/lib/utils";
import { openInstall } from "./install";
import { bringTrips } from "../trips/bring";
import { Pick } from "./people";

const CHAI = "https://buymeacoffee.com/parth8";
type LineProps = { Icon: LucideIcon; title: string; sub?: React.ReactNode; danger?: boolean; tint?: string } & ({ href: string } | { onClick: () => void } | { onFiles: (f: File[]) => void });
function Line({ Icon, title, sub, danger, tint = "bg-accent text-link", ...to }: LineProps) {
  const inner = (
    <>
      <ItemMedia variant="icon" className={cn("size-9 translate-y-0! self-center! rounded-xl border-0", danger ? "bg-danger-soft text-danger-foreground" : tint)}><Icon className="size-4.5" /></ItemMedia>
      <ItemContent className="min-w-0 gap-0.5"><ItemTitle className={cn("text-base", danger && "text-danger-foreground")}>{title}</ItemTitle>{sub ? <ItemDescription className="line-clamp-none text-sm">{sub}</ItemDescription> : null}</ItemContent>
      {danger ? null : <ChevronRightIcon aria-hidden className="size-5 shrink-0 text-muted-foreground" />}
    </>
  );
  const out = "href" in to && /^https/.test(to.href);
  return (
    <Item asChild className="press w-full flex-nowrap items-center rounded-none border-0 px-5 py-3.5 text-left">
      {"href" in to ? <a href={to.href} {...(out ? { target: "_blank", rel: "noopener noreferrer" } : {})}>{inner}</a>
        : "onFiles" in to ? <Pick accept="application/json,.json,.csv,.tsv,.txt,text/csv,text/plain" className="cursor-pointer" onFiles={to.onFiles}>{inner}</Pick>
        : <button type="button" onClick={to.onClick}>{inner}</button>}
    </Item>
  );
}
const Group = ({ children }: { children: React.ReactNode }) => <Panel className="gap-0 overflow-hidden p-0 [&>*+*]:border-t [&>*+*]:border-border">{children}</Panel>;
const everything = () => [trips, plans, passes, looks].forEach((s) => s.bump());

/** The day of the last copy you made, so you can tell when it's getting old. */
const EXPORTED = "exported-on";
const exported = () => (keep.set(EXPORTED, today()), looks.bump());
const lastExport = () => {
  const day = keep.get(EXPORTED);
  return /^\d{4}-\d\d-\d\d$/.test(day || "") ? `Last exported ${dtf("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(day!))}.` : "Never exported on this phone.";
};
async function exportAll() {
  const name = `track-trips-${today()}.json`;
  const { text, passesLeft } = await writeBackup();
  if (passesLeft) toast("Your boarding passes couldn't be read just now, so they aren't in this file. Try again to include them.");
  const file = new File([text], name, { type: "application/json" });
  try {
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], title: "Track trips" });
      return exported();
    }
  } catch (e) {
    if ((e as Error).name === "AbortError") return; // you closed the share sheet
  }
  saveFile(file, name);
  exported();
  if (!passesLeft) toast("Exported your trips");
}
async function importAll([f]: File[]) {
  if (f.size > 12_000_000) return toast("That file is too big to be a Track export.");
  try {
    const text = await f.text();
    if (!/^\s*[[{]/.test(text)) return void (await bringTrips(f)); // another app's, or a spreadsheet
    toast(await readBackup(text));
    // What arrived shows at once: the look, your name and photo, the people on passes
    const [t, c] = [keep.get("theme"), keep.get("clock")];
    if (t === "light" || t === "dark" || t === "auto") setTheme(t);
    if (c === "12" || c === "24") setClock(c);
    everything();
  } catch (e) {
    toast((e as Error).message);
  }
}
async function clearTrips() {
  const n = sortedJourneys("all").length;
  const s = `${n} trip${n === 1 ? "" : "s"}`;
  if (!n) return toast("No trips to delete");
  if (!(await ask({ title: `Delete all ${s}?`, body: "From this phone, with their boarding passes. There's no copy anywhere else.", action: "Delete trips", danger: true }))) return;
  // Undo puts back exactly what was stored: every field, the same ids (journeys point to them)
  const back = snapshotJourneys();
  clearJourneys();
  const recordsBack = clearRecords();
  keep.set("ask-log", null); // Ask's answers about bookings go too
  resetLive(); // memory as well as storage, or the next save writes them back
  const held = await clearPasses().catch(() => []);
  everything();
  toast(`Deleted ${s}`, { label: "Undo", run: () => (recordsBack(), restoreJourneys(back), void restorePasses(held), everything()) });
}
async function wipe() {
  if (!(await ask({ title: "Delete everything on this phone?", body: "Trips, journeys, boarding passes, people, photos and settings. This can't be undone.", action: "Delete everything", danger: true }))) return;
  // The key to take a shared link back is on this phone too, so the links go first
  if (linksMade().length && (await deleteLinks()) && !(await ask({ title: "Some shared links are still up", body: "Track's server didn't answer, so some journey links you shared couldn't be deleted. If you go on, they stay up until they expire, 400 days after you made them.", action: "Delete everything anyway", danger: true }))) return;
  await clearPasses().catch(() => {});
  try {
    localStorage.clear();
    sessionStorage.clear();
    indexedDB.deleteDatabase("track-passes");
    for (const k of (await caches?.keys?.()) || []) await caches.delete(k);
  } catch {
    /* storage blocked: nothing was kept there */
  }
  location.replace(location.pathname);
}

export function Settings() {
  looks.use();
  const [links, setLinks] = React.useState(() => linksMade().length);
  const [, again] = React.useReducer((x: number) => x + 1, 0);
  React.useEffect(() => onInstallChange(again) as any, []); // the browser says a little later that it can install
  const size = sortedJourneys("all").length ? ` (${Math.max(1, Math.round(journeysSize() / 1024))} KB)` : "";
  const unlink = async () => {
    if (!(await ask({ title: "Delete your shared links?", body: "The journey links you've shared from this phone stop opening for anyone who has them.", action: "Delete links", danger: true }))) return;
    const left = await deleteLinks();
    setLinks(linksMade().length);
    toast(left ? `${left} link${left === 1 ? "" : "s"} couldn't be deleted. Check your connection and try again.` : "Shared links deleted");
  };
  return (
    <>
      <SectionTitle>Appearance</SectionTitle>
      <Panel className="gap-4">
        <Segments label="Appearance" value={theme()} onChange={(v) => setTheme(v)} options={[{ value: "light", label: "Light" }, { value: "dark", label: "Dark" }, { value: "auto", label: "Device" }]} />
        <Segments label="Clock" value={twelve()} onChange={(v) => setClock(v as "12" | "24")} options={[{ value: "12", label: <span className="tn">4:30 PM</span>, say: "12-hour, like 4:30 PM" }, { value: "24", label: <span className="tn">16:30</span>, say: "24-hour, like 16:30" }]} />
      </Panel>
      <SectionTitle>Your data</SectionTitle>
      <Group>
        <Line Icon={ShareIcon} title="Export your data" sub={`Everything here, in one file to keep or move to another phone. ${lastExport()}`} onClick={exportAll} />
        <Line Icon={DownloadIcon} title="Import from a file" sub="A Track export, or a CSV from any other app. What's already on this phone is kept." onFiles={importAll} />
        {links ? <Line danger Icon={Link2OffIcon} title="Delete shared links" sub={`${links} journey link${links === 1 ? "" : "s"} made on this phone. ${links === 1 ? "It stops" : "They stop"} opening for everyone.`} onClick={unlink} /> : null}
        <Line danger Icon={Trash2Icon} title="Delete all trips" sub="From this phone. There's no copy anywhere else." onClick={clearTrips} />
        <Line danger Icon={Trash2Icon} title="Delete everything on this phone" sub="Trips, journeys, boarding passes, people, photos and settings. Track starts fresh." onClick={wipe} />
      </Group>
      <SectionTitle>About Track</SectionTitle>
      <Group>
        {installWay() ? <Line Icon={SmartphoneIcon} title={installPlace === "home" ? "Add Track to your home screen" : "Install Track as an app"} sub="It opens full screen and works with no signal" onClick={() => openInstall(again)} /> : null}
        <Line Icon={RefreshCwIcon} title="Update Track" sub={newer ? `Version ${newer} is ready. This is ${VERSION}.` : `Version ${VERSION}`} onClick={updateApp} />
        <Line Icon={InfoIcon} title="Sources and credits" sub="Where every number comes from, and how fresh it is" onClick={openSources} />
        <Line Icon={ShieldCheckIcon} title="Privacy and terms" sub="What stays on this phone, and what's sent where" href="/privacy.html" />
        <Line Icon={MessageSquareWarningIcon} title="Report a problem" sub="Opens GitHub, where anyone can read it: leave out PNRs" href="https://github.com/Parth8/track/issues/new" />
        <Line Icon={CoffeeIcon} tint="bg-train-soft text-train-foreground" title="Chip in for a chai" sub="Track is free, with no ads" href={CHAI} />
      </Group>
      <div className="flex flex-col gap-3 px-1 pt-2 text-[0.8125rem] text-muted-foreground">
        <p>No accounts, no cookies, no analytics. Your trips{size}, PNRs, settings and your conversation with Ask Track stay on this phone. A PNR leaves it when you ask for its booking status, and again as Track rechecks that booking until the seat chart is out. Track's server doesn't log it, and keeps the answer for 5 minutes.</p>
        <p>Built with <HeartIcon aria-label="love" className="inline size-3.5 fill-[var(--band-6)] text-[var(--band-6)]" /> (and coffee and Claude) by <Out href="https://parth8.github.io/portfolio/">Parth</Out>, because life's too short for websites that fire 269 requests to show you one output. <Out href="https://linkedin.com/in/aggarwalparth">LinkedIn</Out></p>
      </div>
    </>
  );
}
