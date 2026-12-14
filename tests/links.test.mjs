import { test } from "node:test";
import assert from "node:assert/strict";
import { tripLink, readTripPath, appUrl, appBase } from "../js/links.js";

const base = "https://parth8.github.io/track/";

test("share links are short and on Track's own address", () => {
  assert.equal(tripLink({ mode: "train", no: "20703", date: "2026-12-11", stop: "YPR" }, base), "https://parth8.github.io/track/t/20703-11Dec-YPR");
  assert.equal(tripLink({ mode: "flight", no: "AI2803", date: "2026-12-14" }, base), "https://parth8.github.io/track/f/AI2803-14Dec");
  assert.equal(tripLink({ mode: "flight", no: "6E 6254", date: "2027-01-03", stop: "HYD" }, base), "https://parth8.github.io/track/f/6E6254-3Jan", "flights carry no stop");
  assert.equal(appBase("https://parth8.github.io/track/?m=train&no=1"), base);
  assert.equal(appBase("https://parth8.github.io/track/t/20703-11Dec-YPR"), base);
});

test("a short link opens the trip it was made for, in the nearest year", () => {
  assert.deepEqual(readTripPath("/track/t/20703-11Dec-YPR", "2026-12-08"), { mode: "train", no: "20703", date: "2026-12-11", stop: "YPR" });
  assert.deepEqual(readTripPath("/track/f/AI2803-14dec", "2026-12-08"), { mode: "flight", no: "AI2803", date: "2026-12-14", stop: null });
  // Across new year, both ways
  assert.equal(readTripPath("/track/f/6E6254-3Jan", "2026-12-28").date, "2027-01-03");
  assert.equal(readTripPath("/track/t/12786-30Dec", "2027-01-02").date, "2026-12-30");
  // Round trip, and the app's own address it opens
  for (const t of [{ mode: "train", no: "12786", date: "2026-12-09", stop: "KCG" }, { mode: "flight", no: "6E6254", date: "2026-12-10", stop: null }]) {
    const path = new URL(tripLink(t, base)).pathname;
    assert.deepEqual(readTripPath(path, "2026-12-08"), t);
  }
  assert.equal(appUrl({ mode: "train", no: "20703", date: "2026-12-11", stop: "YPR" }, base), "https://parth8.github.io/track/?m=train&no=20703&d=2026-12-11&s=YPR");
  // Not a trip: nothing
  for (const bad of ["/track/x/20703-11Dec", "/track/t/2070-11Dec", "/track/t/20703-32Dec", "/track/t/20703-11Foo", "/track/f/6E-1Dec", "/track/about"]) assert.equal(readTripPath(bad, "2026-12-08"), null, bad);
  assert.equal(readTripPath("/track/t/12345-29Feb", "2027-03-01")?.date, "2028-02-29");
});

test("a train link can say where they board along the way, and older links still read", () => {
  const base = "https://trackapp.dev/";
  assert.equal(tripLink({ mode: "train", no: "12785", date: "2026-11-05", stop: "MYS", board: "SBC" }, base), "https://trackapp.dev/t/12785-5Nov-SBC-MYS");
  assert.equal(tripLink({ mode: "train", no: "12785", date: "2026-11-05", stop: "MYS", board: "MYS" }, base), "https://trackapp.dev/t/12785-5Nov-MYS", "boarding where you get off says nothing");
  assert.deepEqual(readTripPath("/t/12785-5Nov-SBC-MYS", "2026-11-01"), { mode: "train", no: "12785", date: "2026-11-05", stop: "MYS", board: "SBC" });
  assert.deepEqual(readTripPath("/t/12785-5Nov-MYS", "2026-11-01"), { mode: "train", no: "12785", date: "2026-11-05", stop: "MYS" });
  assert.equal(appUrl({ mode: "train", no: "12785", date: "2026-11-05", stop: "MYS", board: "SBC" }, base), "https://trackapp.dev/?m=train&no=12785&d=2026-11-05&s=MYS&b=SBC");
});
