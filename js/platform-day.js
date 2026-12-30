// On the platform: which platform, where your coach will stand, and which bay your berth is in. Each
// answer comes with its evidence, since the sources don't always agree.

import { berthNo } from "./journeys.js";
import { isOnTime, minWords } from "./util.js";
import { lateText } from "./insights.js";

export const NUMBERED_COACH = /^[A-Z]{1,2}\d{1,2}$/;
export const NAMES = { erail: "erail.in", confirmtkt: "ConfirmTkt", etrain: "etrain.info", railyatri: "RailYatri", ntes: "NTES" };
export const listOf = (xs) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);
// Bays in a coach, only for builds whose numbering is known. LHB and ICF coaches differ.
const BAYS = { "3A:LHB": 9, "SL:LHB": 10, "3A:ICF": 8, "SL:ICF": 9 };
// Every size a class's coaches come in (ICF and LHB), when the build isn't published.
const BAY_SIZES = { "3A": [8, 9], SL: [9, 10] };

/** Each seat on the booking (or the one you typed in), with whose it is. */
export function seatsOf(j) {
  const ps = (j.booking?.passengers || []).filter((p) => p.coach && p.berth);
  if (ps.length)
    return ps.map((p) => ({ n: p.n, who: j.travellers?.[p.n]?.name || `Passenger ${p.n}`, coach: p.coach, berth: Number(p.berth), type: p.berthType, typeFrom: p.berthFrom }));
  return j.coach ? [{ n: 1, who: "Your seat", coach: j.coach.toUpperCase(), berth: berthNo(j.seat), type: null, typeFrom: null }] : [];
}

/** The platform, and how far to trust it. Only the railway's system on the day confirms one. */
export function platformAnswer({ j, info, today, seen, dayOf }) {
  const n = today?.platform?.ntes;
  if (n?.pf) return { pf: n.pf, label: n.mark ? "Provisional" : "Confirmed", tone: "ok", says: [["The railway's enquiry system (NTES), today", n.pf]] };
  const says = [];
  if (j.booking?.platform) says.push(["Your ticket", j.booking.platform]);
  const st = info?.stops?.find((s) => s.code === j.from.code) || null;
  if (st?.pf && st.from?.pf === "both") says.push(["RailYatri's timetable", st.pf], ["ConfirmTkt's timetable", st.pf]);
  else if (st?.pf) says.push([`${NAMES[st.from?.pf] || "The"}'s timetable`.replace("The's", "The"), st.pf]);
  else if (st?.from?.pf && typeof st.from.pf === "object") for (const [k, v] of Object.entries(st.from.pf)) says.push([`${NAMES[k]}'s timetable`, v]);
  if (today?.platform?.railyatri) says.push(["RailYatri's live status", today.platform.railyatri]);
  if (today?.platform?.confirmtkt) says.push(["ConfirmTkt's running status", today.platform.confirmtkt]);
  if (!dayOf && seen?.pf) says.push(["The tracker, last run", seen.pf]);
  if (!says.length) return null;
  const count = new Map();
  for (const [, v] of says) count.set(v, (count.get(v) || 0) + 1);
  const ranked = [...count.entries()].sort((a, b) => b[1] - a[1]);
  if (ranked.length === 1) return { pf: ranked[0][0], label: dayOf ? "Planned" : "Likely", tone: dayOf ? "warn" : "quiet", says };
  return { pf: ranked.slice(0, 2).map(([v]) => v).join(" or "), label: "Unsure", tone: "warn", says };
}

/** How sure the coach order is, in lines. */
export function orderSure({ j, info, list, coach, live, sameAsPlan }) {
  if (live) return [`Today's order at ${j.from.name}, from the railway's enquiry system (NTES).`, sameAsPlan === false ? "It differs from the published order, so go by this one." : sameAsPlan ? "It matches the published order." : null];
  const src = info.sources || [];
  const yes = src.filter((s) => s.agrees).map((s) => NAMES[s.name]);
  const no = src.filter((s) => !s.agrees).map((s) => NAMES[s.name]);
  const lines = [];
  if (info.agreement === "all") lines.push(`${listOf(yes)} list this order.`);
  else if (info.agreement === "majority") lines.push(`${listOf(yes)} list this order; ${listOf(no)} ${no.length > 1 ? "list" : "lists"} another.`);
  else if (info.agreement === "tie") lines.push(`The sources list different orders. This is ${yes[0]}'s, the most recently dated.`);
  else lines.push(`Only ${yes[0]} lists an order for this train.`);
  const spot = spotAgree(info, list, coach);
  if (spot?.total && spot.between.length) lines.push(`${listOf(spot.yes) || "No source"} ${spot.yes.length > 1 ? "put" : "puts"} ${coach} between ${spot.between.join(" and ")}${spot.no.length ? `; ${listOf(spot.no)} ${spot.no.length > 1 ? "list" : "lists"} it elsewhere` : ""}.`);
  const front = frontLine(j, info, list);
  if (front) lines.push(front);
  lines.push("Orders change now and then; the coach display on the platform shows today's.");
  return lines;
}

/**
 * Which end comes in first: said only when every source that shows the engine puts it at the
 * same end, counting only reversals a timetable actually lists.
 */
function frontLine(j, info, list) {
  if (info?.engineFirst == null || !info.stops?.length) return null;
  const i = info.stops.findIndex((s) => s.code === j.from.code);
  if (i < 0) return null;
  const before = info.stops.slice(0, i).filter((s) => s.reversal);
  const engineLeads = before.length % 2 === 0 ? info.engineFirst : !info.engineFirst;
  const lead = engineLeads ? list[0] : list.at(-1);
  // Where the run starts, the train usually stands at the platform already: no "comes in first".
  if (i === 0) return `The engine is probably at the ${lead.id} end, as the sources that show it list it there.`;
  return `The ${lead.id} end probably comes in first, behind the engine${before.length ? ` (it changes ends at ${listOf(before.map((s) => s.code))})` : ", as no reversal is listed before here"}.`;
}

/**
 * What matters is where your coach is, not whether whole trains match: sources that order the
 * sleepers differently can still agree exactly on where B1 is. A source agrees on the spot when
 * it lists your coach between the same two coaches (read either way round).
 */
export function spotAgree(info, list, coach) {
  const seq = list.filter((c) => NUMBERED_COACH.test(c.id)).map((c) => c.id);
  const k = seq.indexOf(coach);
  if (k < 0) return null;
  const around = (q, at) => [q[at - 1] || "", q[at + 1] || ""].sort().join("|");
  const want = around(seq, k);
  const src = (info?.sources || []).filter((x) => x.order);
  const yes = src.filter((x) => {
    const q = x.order.split(" ");
    const at = q.indexOf(coach);
    return at >= 0 && around(q, at) === want;
  });
  return { yes: yes.map((x) => NAMES[x.name]), no: src.filter((x) => !yes.includes(x)).map((x) => NAMES[x.name]), total: src.length, between: [seq[k - 1], seq[k + 1]].filter(Boolean) };
}

/**
 * Where the bay sits in the coach, without knowing which door you came in by: said only when
 * every coach size this class comes in puts it in the same place, and in terms you can see
 * (the numbers above the bays).
 */
export function bayPlace(g, build) {
  const sizes = build && BAYS[`${g.cls}:${build}`] ? [BAYS[`${g.cls}:${build}`]] : BAY_SIZES[g.cls] || [];
  if (!sizes.length) return null;
  const place = (n) => (g.bay <= 2 ? "low" : g.bay >= n - 1 ? "high" : g.bay > n / 3 && g.bay <= n - n / 3 ? "middle" : null);
  const all = sizes.map(place);
  if (!all[0] || !all.every((x) => x === all[0])) return null;
  return { low: "near the door at the end with berth 1", high: "near the door at the end with the highest numbers", middle: "in the middle of the coach" }[all[0]];
}

/** Today's delay at your station as the sources put it: { text, spread, ok, no }. */
export function dayDelay(today) {
  const d = today.delay || {};
  const ds = [["NTES", d.ntes], ["RailYatri", d.railyatri], ["ConfirmTkt", d.confirmtkt]].filter(([, v]) => Number.isFinite(v));
  const lo = Math.min(...ds.map(([, v]) => v));
  const hi = Math.max(...ds.map(([, v]) => v));
  const late = !ds.length ? null : isOnTime(lo) && isOnTime(hi) ? "on time" : lo === hi ? lateText(lo) : hi <= 0 ? `up to ${minWords(lo)} early` : lo <= 0 ? `up to ${minWords(hi)} late` : hi < 60 ? `${lo}–${hi} min late` : `${minWords(lo)} to ${minWords(hi)} late`;
  const ok = (today.sources || []).filter((x) => x.ok).map((x) => NAMES[x.name]);
  const no = (today.sources || []).filter((x) => !x.ok).map((x) => `${NAMES[x.name]} (${x.why})`);
  return { late, spread: ds.length > 1 && lo !== hi ? ds.map(([w, v]) => `${w} ${v} min`).join(", ") : null, ok, no };
}
