// Everything Track keeps on this phone, as one file: written out, and read back in beside whatever
// is here already. No drawing here.

import { exportJourneys, importJourneys } from "./journeys.js";
import { passesForBackup, savePasses } from "./passes.js";
import { peopleBook, realPeople } from "./people.js";
import { importPlans, loadPlans } from "./plans.js";
import { allRuns, importRuns } from "./run-log.js";
import { allRecords, importRecords } from "./trip-record.js";

const LOOKS = ["myName", "myPhoto", "theme", "clock"];
const LISTS = ["flightMine", "links-made"]; // seats and codes typed on flights you haven't saved; the links you made (to take them back)
const read = (k) => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};

/** { text, passesLeft }: passesLeft when the boarding passes couldn't be read, so the file says less than the phone has. Trips, boarding passes (their barcodes' text: the pictures are drawn again on import), journeys, people and settings. */
export async function writeBackup() {
  const settings = Object.fromEntries(["people", ...LOOKS, ...LISTS].map((k) => [k, read(k)]).filter(([, v]) => v != null));
  const got = await passesForBackup().catch(() => null);
  return { text: exportJourneys({ passes: got || [], plans: loadPlans(), records: allRecords(), runs: allRuns(), settings }), passesLeft: !got };
}

/** Boarding passes that came with something else (a move from the old address): { n, missed } */
export const bringPasses = (list) => readPasses((Array.isArray(list) ? list : []).filter((p) => p && typeof p.raw === "string"));

/** Each boarding pass's barcode read again, as of when it was first added, and its picture redrawn. */
async function readPasses(list) {
  if (!list.length) return { n: 0, missed: 0 };
  const { parseBcbp, dateLegs, dayOfYear } = await import("./bcbp.js");
  const { drawBarcode } = await import("./pass-scan.js");
  let n = 0;
  for (const p of list.slice(0, 500)) {
    const then = Date.parse(p.addedAt || "");
    const known = Number.isFinite(then) && then <= Date.now();
    const parsed = parseBcbp(p.raw, known ? then : Date.now());
    if (!parsed) continue;
    // Newer backups say the day itself (an old pass, whose year you picked)
    if (/^\d{4}-\d\d-\d\d$/.test(p.date || "") && dayOfYear(Number(p.date.slice(0, 4)), parsed.legs[0].day) === p.date) dateLegs(parsed, p.date);
    const img = await drawBarcode(parsed.raw, p.format).catch(() => null);
    // (one that can't be stored doesn't stop the rest)
    const kept = await savePasses(parsed, { format: p.format || "qr_code", img, who: typeof p.who === "string" ? p.who : null, addedAt: known ? new Date(then).toISOString() : null }).catch(() => null);
    if (kept) n++;
  }
  return { n, missed: list.length - n };
}

/**
 * A backup read back in. What's on this phone wins; nothing here is overwritten. Throws, with words
 * to show, when it isn't one of Track's files. → what to tell the person.
 */
export async function readBackup(text) {
  const r = importJourneys(text);
  const data = JSON.parse(text);
  const list = Array.isArray(data?.passes) ? data.passes.filter((p) => p && typeof p.raw === "string") : [];
  const { n: passes, missed } = await readPasses(list).catch(() => ({ n: 0, missed: list.length }));
  let full = !!r.full;
  const store = (k, v) => {
    try {
      localStorage.setItem(k, v);
      return true;
    } catch {
      full = true; // no room: said below, never dropped quietly
      return false;
    }
  };
  if (!importRecords(data?.records)) full = true;
  if (!importRuns(data?.runs)) full = true;
  const plans = importPlans(data?.plans, r.ids);
  if (plans === null) full = true;
  const st = data?.settings && typeof data.settings === "object" ? data.settings : {};
  let people = 0;
  if (typeof st.people === "string") {
    let came = {};
    try {
      came = realPeople(JSON.parse(st.people));
    } catch {
      /* not people */
    }
    const here = peopleBook();
    const fresh = Object.keys(came).filter((k) => !(k in here)).length;
    if (fresh && store("people", JSON.stringify({ ...came, ...here }))) people = fresh;
  }
  for (const k of LISTS) {
    if (typeof st[k] !== "string") continue;
    try {
      const [came, here] = [JSON.parse(st[k]), JSON.parse(read(k) || "null")];
      const list = Array.isArray(came);
      if (!came || typeof came !== "object" || list !== (k === "links-made")) continue;
      store(k, JSON.stringify(list ? [...(here || []), ...came.filter((x) => typeof x?.id === "string" && !(here || []).some((y) => y?.id === x.id))] : { ...came, ...(here || {}) }));
    } catch {
      /* not one of ours */
    }
  }
  for (const k of LOOKS) if (typeof st[k] === "string" && read(k) == null) store(k, st[k]);
  const some = (n, one, many = `${one}s`) => (n ? `${n} ${n === 1 ? one : many}` : null);
  const what = [some(r.added, "trip"), some(plans, "journey"), some(people, "person", "people"), some(passes, "boarding pass", "boarding passes")].filter(Boolean).join(", ").replace(/, ([^,]*)$/, " and $1");
  const left = full ? ". This phone's storage is full, so not everything could be saved" : missed ? `. ${some(missed, "boarding pass", "boarding passes")} couldn't be read` : r.skipped ? `, skipped ${r.skipped}` : "";
  return what ? `Imported ${what}${left}` : full ? "Nothing imported: this phone's storage is full" : r.had ? `Nothing new: ${r.had === 1 ? "that trip is" : `all ${r.had} trips are`} already on this phone` : "No trips found in that file";
}
