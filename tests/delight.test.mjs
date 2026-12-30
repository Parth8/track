// The sun, a trip played back, a year added up: every figure from recorded facts, checked against known ones.
import test from "node:test";
import assert from "node:assert/strict";

globalThis.document ??= { documentElement: { dataset: {} }, querySelector: () => ({ content: "https://api.example" }), createElement: () => ({}) };
const store = new Map();
globalThis.localStorage ??= { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
const { sunAt, sunOnTrip } = await import("../js/sun.js");
const { replayOf, replayAt, mainYear, yearsOf, inYear, tripLegs } = await import("../js/places.js");
const { rememberStations } = await import("../js/plans.js");
const { yearFacts, roundText, yearKind, packYear, readYear } = await import("../js/year-facts.js");
const { signature } = await import("../js/film.js");
const { pace } = await import("../js/film-replay.js");
const { sunWords, haltPath } = await import("../js/know.js");

/** The minute the sun crosses the horizon at a place on a day (UTC), going up or down. */
const crossing = (day, lat, lon, up) => {
  const t0 = Date.parse(`${day}T00:00:00Z`);
  for (let m = 1; m <= 1440; m++) {
    const [a, b] = [m - 1, m].map((x) => sunAt(t0 + x * 60000, lat, lon).alt > -0.833);
    if (a !== b && b === up) return m;
  }
};
const near = (got, hhmm, slack = 2) => assert.ok(Math.abs(got - (+hhmm.slice(0, 2) * 60 + +hhmm.slice(3))) <= slack, `${Math.floor(got / 60)}:${got % 60} for ${hhmm}`);

test("sun: rises and sets when the almanac says", () => {
  near(crossing("2026-06-21", 51.5074, -0.1278, true), "03:43"); // London, midsummer: 4:43 BST
  near(crossing("2026-06-21", 51.5074, -0.1278, false), "20:21"); // 9:21 BST
  near(crossing("2026-12-21", 51.5074, -0.1278, false), "15:53");
  near(crossing("2026-06-21", 28.6139, 77.209, false), "13:52"); // Delhi: 7:22 PM IST
  assert.ok(Math.abs(sunAt(Date.parse("2026-03-20T06:00:00Z"), 0, 0).az - 90) < 1, "due east at an equinox sunrise");
});

test("sun: the side is the one you'd look out of, both ways", () => {
  // North up the Greenwich meridian through a midsummer sunset: the sun is in the north west, left
  const t = Date.parse("2026-06-21T19:00:00Z");
  const up = [{ lon: 0, lat: 50, t }, { lon: 0, lat: 52, t: t + 2 * 3600000 }];
  const down = [{ lon: 0, lat: 52, t }, { lon: 0, lat: 50, t: t + 2 * 3600000 }];
  assert.deepEqual(sunOnTrip(up).events.map((e) => [e.kind, e.side]), [["sunset", "left"]]);
  assert.deepEqual(sunOnTrip(down).events.map((e) => [e.kind, e.side]), [["sunset", "right"]]);
  assert.match(sunWords(up, "Europe/London").title, /^Sunset on the left$/);
  // At noon going west the sun is on the left, north of the tropics
  const noon = Date.parse("2026-12-21T10:00:00Z");
  assert.equal(sunWords([{ lon: 5, lat: 50, t: noon }, { lon: 0, lat: 50, t: noon + 3 * 3600000 }]).title, "Sun mostly on the left");
});

test("sun: says nothing without places, or in the dark", () => {
  assert.equal(sunWords([]), null);
  assert.equal(sunWords([{ lon: NaN, lat: 1, t: 1 }, { lon: 2, lat: 2, t: 1e9 }]), null);
  const t = Date.parse("2026-12-21T20:00:00Z");
  assert.equal(sunWords([{ lon: 0, lat: 50, t }, { lon: 0, lat: 52, t: t + 7200000 }]), null);
  assert.deepEqual(haltPath({ stops: [] }, { from: { code: "A" }, dep: "2026-12-21T20:00:00Z" }, "B"), []);
});

test("sun: a train's halts move to your day", () => {
  const stop = (code, lat, arr, dep) => ({ code, name: code, halts: true, lat, lon: 77, sched: { arr, dep } });
  const run = { stops: [stop("A", 20, null, "2026-12-10T10:00:00+05:30"), stop("B", 21, "2026-12-10T12:00:00+05:30", null)] };
  const path = haltPath(run, { from: { code: "A" }, dep: "2026-12-25T10:05:00+05:30" }, "B");
  assert.deepEqual(path.map((p) => new Date(p.t).toISOString()), ["2026-12-25T04:30:00.000Z", "2026-12-25T06:30:00.000Z"]);
});

const at = (h, m = 0) => `2026-12-20T${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:00+05:30`;
const train = {
  id: "a", kind: "train", no: "12627", startDate: "2026-12-20", dep: at(8), from: { code: "AA", name: "Aa" }, to: { code: "DD", name: "Dd" },
  result: { arrActual: at(14, 30), arrDelay: 30, km: 400, travelMin: 390, stations: [{ c: "AA", n: "Aa", ad: at(8), d: 0 }, { c: "BB", n: "Bb", aa: at(9), ad: at(10), d: 0 }, { c: "CC", n: "Cc", aa: null, ad: null }, { c: "DD", n: "Dd", aa: at(14, 30), d: 30 }] },
};

test("replay: only stations with a place and a reported time, and none at all with too few", () => {
  assert.equal(replayOf(train), null);
  rememberStations(["AA", "BB", "CC", "DD"].map((code, i) => ({ code, lat: 20 + i, lon: 77 })));
  const r = replayOf(train);
  assert.deepEqual(r.stops.map((s) => s.name), ["Aa", "Bb", "Dd"]);
  assert.equal(r.pts.length, 4);
  const halt = replayAt(r.pts, Date.parse(at(9, 30)));
  assert.equal(halt.halted, true);
  assert.equal(halt.lat, 21);
  const mid = replayAt(r.pts, Date.parse(at(12, 15)));
  assert.equal(mid.halted, false);
  assert.equal(Math.round(mid.lat * 10) / 10, 22);
  assert.equal(replayAt(r.pts, r.pts.at(-1).t).last.name, "Dd");
  assert.equal(replayOf({ ...train, result: null }), null);
  // A flight's path must be the whole flight, or its clock would be made up
  const track = [0, 30, 60, 90, 120].map((m) => [77 - m / 25, 28 - m / 14, 35000, 800, m]);
  store.set("run-records", JSON.stringify({ "flight|6E1|2026-12-20": { at: 1, track }, "flight|6E2|2026-12-20": { at: 1, track: track.slice(0, 5).map((p) => [...p.slice(0, 4), p[4] / 2]) } }));
  const fly = (no) => replayOf({ kind: "flight", no, startDate: "2026-12-20", result: { steps: [{ k: "off", a: at(8) }, { k: "on", a: at(10, 4) }] } });
  assert.equal(fly("6E1").pts[1].t, Date.parse(at(8, 30)));
  assert.equal(fly("6E2"), null);
});

test("your year: counts only that year, from what was recorded", () => {
  const old = { ...train, id: "b", startDate: "2025-01-02", dep: "2025-01-02T08:00:00+05:30" };
  const plan = { ...train, id: "c", kind: "flight", km: 1000, result: null, schedMin: 120 };
  assert.equal(mainYear([old, train]), "2026");
  const f = yearFacts([old, train, plan], "2026");
  assert.deepEqual([f.list.length, f.trains, f.flights, f.km, f.minutes, f.onTime, f.seen.length], [2, 1, 1, 1400, 510, 0, 1]);
  assert.equal(f.latest.min, 30);
  assert.equal(f.longest.j.id, "c");
  assert.equal(roundText(0.5), "50% of the way round the Earth");
  assert.equal(roundText(1.25), "1.3 times round the Earth");
  assert.equal(mainYear([]), null);
});

test("a year in a link: totals and places only, and nothing in it is trusted", () => {
  const f = yearFacts([train], "2026");
  const text = packYear(f, "Zoë");
  const raw = Buffer.from(text.slice(3), "base64url").toString();
  assert.ok(!raw.includes(train.no) && !raw.includes("2026-12"), "no train number, no date");
  const back = readYear(text);
  assert.deepEqual([back.year, back.trips, back.km, back.name, back.places.length], ["2026", 1, Math.round(f.km), "Zoë", f.places.length]);
  const make = (v) => `y1.${Buffer.from(JSON.stringify(v)).toString("base64url")}`;
  for (const v of [null, {}, [], ["2026", 1e99, 5, 2, 3, "DEL", ""], ["2026", 5, 5, 9, 3, "DEL", ""], ["2026", 5, 0, 0, 3, "DEL", ""], ["<b>", 5, 5, 1, 3, "DEL", ""], ["2026", 5.5, 5, 1, 3, "DEL", ""]]) assert.equal(readYear(make(v)), null, JSON.stringify(v));
  assert.equal(readYear("y1.%%%"), null);
  assert.deepEqual(readYear(make(["2026", 5, 5, 1, 3, "DEL <IMG BOM", "<i>A</i>"])).places, ["DEL", "BOM"]);
});

test("your travel type is only ever one your trips bear out, with its count", () => {
  const trip = (id, hour, kind = "train", km = 300) => ({ ...train, id, kind, km, result: null, schedMin: 300, dep: `2026-12-${10 + id}T${String(hour).padStart(2, "0")}:00:00+05:30`, startDate: `2026-12-${10 + id}`, from: { code: `A${id}`, name: `A${id}` }, to: { code: `B${id}`, name: `B${id}` } });
  const kind = (list) => yearKind(yearFacts(list, "2026"));
  assert.equal(kind([trip(1, 22), trip(2, 23)]), null, "two trips say nothing");
  assert.deepEqual(kind([trip(1, 22), trip(2, 23), trip(3, 12)]), { name: "Night mover", why: "2 of your 3 trips left between 8 PM and 5 AM" });
  assert.equal(kind([trip(1, 12), trip(2, 13), trip(3, 14)]).name, "Rail loyal");
  assert.equal(kind([trip(1, 12, "flight"), trip(2, 13, "flight"), trip(3, 14, "flight")]).name, "Sky person");
});

test("a signature is the same for the same year, and differs for another", () => {
  const a = { places: 8, trips: 6, km: 9000 };
  assert.deepEqual(signature(a, 0, 0, 100), signature({ ...a }, 0, 0, 100));
  assert.notDeepEqual(signature(a, 0, 0, 100), signature({ ...a, places: 9 }, 0, 0, 100));
  assert.ok(signature(a, 0, 0, 100).pts.every(([x, y]) => Math.hypot(x, y) <= 101));
});

test("the year replayed: every trip in the order it was made, with that year's cabs and boats, never a stay or a place it can't put on a map", async () => {
  rememberStations([{ code: "KCG", name: "Kacheguda", lat: 17.39, lon: 78.5 }, { code: "SBC", name: "KSR Bengaluru", lat: 12.98, lon: 77.57 }]);
  const train = (no, dep, from, to) => ({ no, kind: "train", name: "Exp", dep, arr: dep, from: { code: from, name: from }, to: { code: to, name: "KSR Bengaluru City Jn (Bengaluru)" } });
  const at = (lat, lon, name) => ({ lat, lon, name });
  const leg = (mode, dep, from, to, more) => ({ mode, dep, arr: dep, tz: "Asia/Kolkata", from, to, ...more });
  const plans = [{ legs: [leg("ferry", "2025-03-01T05:00:00Z", at(15.4, 73.8, "Panaji"), at(15.5, 73.8, "Betim")), leg("stay", "2025-03-01T05:00:00Z", at(1, 1, "Hotel"), at(1, 1, "Hotel")), leg("bus", "2025-04-01T05:00:00Z", { name: "Somewhere" }, at(1, 1, "X")), leg("train", "2025-04-01T05:00:00Z", at(1, 1, "A"), at(2, 2, "B"), { tripId: "t" }), leg("car", "2024-03-01T05:00:00Z", at(1, 1, "A"), at(2, 2, "B"))] }];
  const legs = await tripLegs([train("2", "2025-05-01T05:00:00Z", "KCG", "SBC"), train("1", "2025-02-01T05:00:00Z", "KCG", "SBC"), train("3", "2025-02-02T05:00:00Z", "KCG", "ZZZ")], plans, "2025");
  assert.deepEqual(legs.map((l) => [l.kind, l.title]), [["train", "KCG to KSR Bengaluru City"], ["ferry", "Panaji to Betim"], ["train", "KCG to KSR Bengaluru City"]]);
  assert.equal(legs[0].date, "Sat 1 February");
});
test("the year replayed: no year runs long, and each trip sets off after the one before", () => {
  for (const n of [1, 2, 7, 16, 17, 60, 400]) {
    const p = pace(n);
    assert.equal(p.legs.length, n);
    assert.ok(p.end <= 14, `${n} trips take ${p.end}s`);
    p.legs.forEach((g, i) => assert.ok(g.ride > 0.3 && (!i || g.at > p.legs[i - 1].at) && g.at + g.move + g.ride <= p.end + 0.01, `${n}:${i}`));
  }
});

test("years: a new year waits until it has something to say, and no year is ever out of reach", () => {
  const t = (d) => ({ kind: "flight", no: "6E1", startDate: d, dep: `${d}T06:00:00Z`, depTz: "UTC", from: { code: "DEL" }, to: { code: "BLR" } });
  const old = ["2026-02-01", "2026-05-01", "2026-08-01"].map(t);
  assert.equal(mainYear([...old, t("2027-01-03")]), "2026", "one trip in January doesn't push last year out");
  assert.equal(mainYear([...old, ...["2027-01-03", "2027-01-09", "2027-02-01"].map(t)]), "2027");
  assert.equal(mainYear([t("2025-01-03"), t("2026-01-03")]), "2026");
  assert.deepEqual(yearsOf([...old, t("2027-01-03")]), ["2027", "2026"]);
  assert.deepEqual([inYear([...old, t("2027-01-03")], "2026").length, inYear([...old, t("2027-01-03")], "all").length], [3, 4]);
});
