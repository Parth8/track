// The shared store every screen reads: one request at a time, never back in time, everyone hears.
import { test } from "node:test";
import assert from "node:assert/strict";

const mem = new Map();
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
globalThis.document = { querySelector: () => ({ content: "https://api.example" }), createElement: () => ({}) };
if (!globalThis.navigator) Object.defineProperty(globalThis, "navigator", { value: { onLine: true } });
let replies = [];
let asked = 0;
globalThis.fetch = async (url) => {
  if (!String(url).includes("/api/flight")) return new Response("{}", { status: 404 }); // airport names and the like
  asked++;
  const body = replies.shift();
  return new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
};
const live = await import("../js/live.js");

const flight = (checkedAt, delayArr) => ({ number: "AI 2621", departure: { code: "BOM", sched: "2026-12-14T08:20:00Z" }, arrival: { code: "BLR", sched: "2026-12-14T10:15:00Z" }, status: { phase: "air", checkedAt, delayArr } });

test("screens asking at once share one request", async () => {
  live.resetLive();
  asked = 0;
  replies = [flight("2026-12-14T09:40:00Z", 31)];
  const [a, b] = await Promise.all([live.get("flight", "AI2621", "2026-12-14"), live.get("flight", "AI 2621", "2026-12-14")]);
  assert.equal(asked, 1);
  assert.equal(a, b);
});

test("an older copy from a server fallback never replaces a newer one", async () => {
  live.resetLive();
  replies = [flight("2026-12-14T09:40:00Z", 31), flight("2026-12-14T06:00:00Z", -67)];
  await live.get("flight", "AI2621", "2026-12-14");
  const second = await live.get("flight", "AI2621", "2026-12-14", { fresh: true });
  assert.equal(second.status.delayArr, 31);
  assert.equal(live.peek("flight", "AI2621", "2026-12-14").status.delayArr, 31);
});

test("every screen watching a run hears each newer copy, and only those", async () => {
  live.resetLive();
  const heard = [];
  const any = [];
  const stop = live.watch("flight", "AI2621", "2026-12-14", (d) => heard.push(d.status.delayArr));
  const stopAll = live.watchAll((d, { key }) => any.push(key));
  replies = [flight("2026-12-14T09:40:00Z", 31), flight("2026-12-14T09:30:00Z", 40), flight("2026-12-14T09:45:00Z", 29)];
  await live.get("flight", "AI2621", "2026-12-14", { fresh: true });
  await live.get("flight", "AI2621", "2026-12-14", { fresh: true }); // older: ignored
  await live.get("flight", "AI2621", "2026-12-14", { fresh: true });
  assert.deepEqual(heard, [31, 29]);
  assert.deepEqual(any, ["flight|AI2621|2026-12-14", "flight|AI2621|2026-12-14"]);
  stop();
  stopAll();
});

test("the last copy is kept on the phone and reused as the starting point", async () => {
  live.resetLive();
  replies = [flight("2026-12-14T09:40:00Z", 31)];
  await live.get("flight", "AI2621", "2026-12-14");
  const saved = JSON.parse(mem.get("live-copies"));
  assert.equal(saved["flight|AI2621|2026-12-14"].data.status.delayArr, 31);
});

test("delete all trips: a reset leaves nothing for the next save to write back", async () => {
  live.resetLive();
  replies = [flight("2026-12-14T09:40:00Z", 31), flight("2026-12-14T09:50:00Z", 5)];
  await live.get("flight", "AI2621", "2026-12-14");
  live.resetLive();
  await live.get("flight", "AI101", "2026-12-14");
  const stored = [...mem.values()].join();
  assert.ok(stored.includes("AI101"), "the new run is saved");
  assert.ok(!stored.includes("AI2621"), "the deleted one isn't");
});
