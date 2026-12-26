// Boarding passes, kept on this phone only (IndexedDB): never sent anywhere. One record per flight
// on a pass, so a connection's pass shows on both flights. Each keeps the barcode's text (the
// truth), a crisp redrawing of it (so it shows with no signal), and the details read from it.
//
// A pass record:
// { id, flight: "6E839", date: "YYYY-MM-DD", from, to, carrier, number, pnr, name, nameRaw, seat,
//   seq, cabin, cabinCode, leg, legs, raw, format, img (PNG data URL), who (null = yours, or a
//   name from your people), addedAt }

const DB = "track-passes";
const STORE = "passes";
let opening = null;

function db() {
  if (!opening)
    opening = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => {
        const s = req.result.createObjectStore(STORE, { keyPath: "id" });
        s.createIndex("flight", ["flight", "date"]);
      };
      req.onsuccess = () => {
        const d = req.result;
        // The phone can close the connection (iOS does, after a while in the background): open
        // a fresh one next time instead of failing on the old one
        d.onclose = () => (opening = null);
        d.onversionchange = () => (d.close(), (opening = null));
        resolve(d);
      };
      req.onerror = () => ((opening = null), reject(req.error));
      req.onblocked = () => ((opening = null), reject(new Error("blocked")));
    });
  return opening;
}

const once = async (mode, fn) => {
  const d = await db();
  return new Promise((resolve, reject) => {
    const t = d.transaction(STORE, mode);
    const out = fn(t.objectStore(STORE));
    t.oncomplete = () => resolve(out?.result ?? out);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error || new Error("aborted"));
  });
};
/** A transaction, tried again once on a fresh connection if the first one fails. */
const tx = async (mode, fn) => {
  try {
    return await once(mode, fn);
  } catch {
    opening = null;
    return once(mode, fn);
  }
};

const listeners = new Set();
export const onPassesChange = (fn) => listeners.add(fn);
const changed = () => listeners.forEach((fn) => fn());

/** Airlines by the code on a pass, for a flight too old to look up. */
const AIRLINES = { "6E": "IndiGo", AI: "Air India", IX: "Air India Express", UK: "Vistara", SG: "SpiceJet", QP: "Akasa Air", G8: "Go First", I5: "AirAsia India", "9W": "Jet Airways", S5: "Star Air", "9I": "Alliance Air", EK: "Emirates", EY: "Etihad", QR: "Qatar Airways", FZ: "flydubai", G9: "Air Arabia", SV: "Saudia", GF: "Gulf Air", WY: "Oman Air", KU: "Kuwait Airways", SQ: "Singapore Airlines", TR: "Scoot", TG: "Thai Airways", FD: "Thai AirAsia", MH: "Malaysia Airlines", AK: "AirAsia", D7: "AirAsia X", VN: "Vietnam Airlines", VJ: "VietJet Air", GA: "Garuda Indonesia", CX: "Cathay Pacific", JL: "Japan Airlines", NH: "ANA", KE: "Korean Air", OZ: "Asiana Airlines", CA: "Air China", MU: "China Eastern", CZ: "China Southern", UL: "SriLankan Airlines", BG: "Biman Bangladesh", RA: "Nepal Airlines", BA: "British Airways", VS: "Virgin Atlantic", U2: "easyJet", FR: "Ryanair", W6: "Wizz Air", LH: "Lufthansa", LX: "SWISS", OS: "Austrian", AF: "Air France", KL: "KLM", IB: "Iberia", VY: "Vueling", TP: "TAP Air Portugal", AY: "Finnair", SK: "SAS", LO: "LOT", TK: "Turkish Airlines", PC: "Pegasus", ET: "Ethiopian Airlines", KQ: "Kenya Airways", SA: "South African Airways", MS: "EgyptAir", UA: "United", AA: "American Airlines", DL: "Delta", WN: "Southwest", B6: "JetBlue", AS: "Alaska Airlines", AC: "Air Canada", QF: "Qantas", JQ: "Jetstar", VA: "Virgin Australia", NZ: "Air New Zealand", LA: "LATAM", AV: "Avianca", CM: "Copa Airlines", AM: "Aeromexico" };
export const airlineName = (code) => AIRLINES[code] || "";

/** Every pass, soonest flight first. */
let lastGood = null; // what the last good read found: shown if the store can't be read just now
export async function allPasses() {
  try {
    const list = await tx("readonly", (s) => s.getAll());
    lastGood = (list || []).sort((a, b) => (a.date || "").localeCompare(b.date || "") || (a.addedAt || "").localeCompare(b.addedAt || ""));
    return lastGood;
  } catch {
    // Not "no passes": the ones last seen, so a hiccup at the gate never empties the wallet
    return lastGood || [];
  }
}

/** The passes for one flight on one day (a family's, together). */
export async function passesFor(flight, date) {
  const key = String(flight || "").replace(/\s+/g, "").toUpperCase();
  return (await allPasses()).filter((p) => p.flight === key && p.date === date);
}

/** Save the passes read from one barcode (one per flight on it). Returns the records. */
export async function savePasses(parsed, { format, img, who = null, addedAt = null }) {
  const now = addedAt || new Date().toISOString();
  const recs = parsed.legs.map((l, i) => ({
    id: `${l.flight}-${l.date}-${l.seq || ""}-${parsed.nameRaw}`.replace(/[^A-Za-z0-9-]+/g, "_"),
    flight: l.flight,
    date: l.date,
    from: l.from,
    to: l.to,
    carrier: l.carrier,
    number: l.number,
    pnr: l.pnr,
    name: parsed.name.full,
    nameRaw: parsed.nameRaw,
    seat: l.seat,
    seq: l.seq,
    cabin: l.cabin,
    cabinCode: l.cabinCode,
    leg: i,
    legs: parsed.legs.length,
    raw: parsed.raw,
    format,
    img,
    who,
    addedAt: now,
  }));
  await tx("readwrite", (s) => recs.forEach((r) => s.put(r)));
  changed();
  return recs;
}

/** Remove one pass; returns a function that puts it back (for Undo). */
export async function removePass(id) {
  const rec = await tx("readonly", (s) => s.get(id));
  await tx("readwrite", (s) => s.delete(id));
  changed();
  return async () => {
    if (!rec) return;
    await tx("readwrite", (s) => s.put(rec));
    changed();
  };
}

/**
 * Passes for a backup file: only what's needed to bring each back (the barcode's text, its kind,
 * whose it is). The picture of the code is drawn again when it's restored.
 */
export async function passesForBackup() {
  const seen = new Map();
  // date: a barcode has the day of the year but not the year. addedAt: when there's no date
  for (const p of await allPasses()) if (!seen.has(p.raw)) seen.set(p.raw, { raw: p.raw, format: p.format, who: p.who ?? null, addedAt: p.addedAt || null, date: p.leg ? null : p.date || null });
  return [...seen.values()];
}

/** Remove every pass (Delete all trips); returns the records, to put back for Undo. */
export async function clearPasses() {
  const all = await allPasses();
  await tx("readwrite", (s) => s.clear());
  changed();
  return all;
}

/** Put records back exactly as they were (Undo). */
export async function restorePasses(recs) {
  if (!recs?.length) return;
  await tx("readwrite", (s) => recs.forEach((r) => s.put(r)));
  changed();
}
