import { test } from "node:test";
import assert from "node:assert/strict";
import { packAll, unpack, applyParcel, parcelTrips, isParcel } from "../js/move.js";

const store = (init = {}) => {
  const m = new Map(Object.entries(init));
  return { get length() { return m.size; }, key: (i) => [...m.keys()][i] ?? null, getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), map: m };
};

test("moving address: everything packs into one parcel and unpacks the same", async () => {
  const photo = `data:image/jpeg;base64,${"A".repeat(9000)}`;
  const old = store({
    journeys: JSON.stringify([{ id: "a", no: "20703", startDate: "2026-12-11" }, { id: "b", kind: "flight", no: "AI2803", for: "Mum" }]),
    people: JSON.stringify({ mum: { name: "Mum", photo } }),
    myName: "Parth",
    myPhoto: JSON.stringify(photo),
    theme: "dark",
    tzCities: JSON.stringify(["Europe/London"]),
  });
  const parcel = await packAll(old);
  assert.ok(isParcel(parcel));
  assert.ok(parcel.length < 6000, `small enough for a link or the clipboard: ${parcel.length}`);
  const back = await unpack(parcel);
  assert.deepEqual(back.data, Object.fromEntries(old.map));
  assert.equal(await unpack("trackmove1.g.not-real"), null);
  assert.equal(await unpack("hello"), null);
});

const trip = (id, day = "11") => ({ id, no: "20703", startDate: `2026-12-${day}`, dep: "2026-12-11T00:15:00Z", from: { code: "KCG", name: "Kacheguda" }, to: { code: "YPR", name: "Yesvantpur Jn" } });

test("moving address: nothing at the new address is lost; trips merge, settings there stay", async () => {
  const parcel = await unpack(await packAll(store({ journeys: JSON.stringify([trip("a", "12"), trip("b"), { ...trip("z", "13"), notes: "Take the ladder" }]), people: JSON.stringify({ mum: { name: "Mum" } }), theme: "dark", myName: "Parth" })));
  const fresh = store({ journeys: JSON.stringify([trip("b"), trip("c", "13")]), people: JSON.stringify({ riya: { name: "Riya" } }), theme: "light" });
  assert.equal(applyParcel(parcel, fresh), 1, "one trip new to this address");
  assert.deepEqual(JSON.parse(fresh.getItem("journeys")).map((j) => j.id), ["b", "c", "a"]);
  assert.equal(JSON.parse(fresh.getItem("journeys"))[1].notes, "Take the ladder", "the same trip on both sides is one, with both sides' details");
  assert.deepEqual(Object.keys(JSON.parse(fresh.getItem("people"))).sort(), ["mum", "riya"]);
  assert.equal(fresh.getItem("theme"), "light", "a choice made here stays");
  assert.equal(fresh.getItem("myName"), "Parth", "and what's missing comes across");
});

test("moving address: a made-up parcel can't add broken trips or keys Track doesn't use", async () => {
  const parcel = await unpack(await packAll(store({ journeys: JSON.stringify([{ id: "x", no: "1", dep: "2026-12-11T00:15:00Z" }, null, trip("ok")]), evil: "1", myName: "A" })));
  assert.equal(parcelTrips(parcel), 1);
  const here = store();
  assert.equal(applyParcel(parcel, here), 1);
  assert.deepEqual(JSON.parse(here.getItem("journeys")).map((j) => j.id), ["ok"]);
  assert.equal(here.getItem("evil"), null);
  assert.equal(applyParcel({ data: { journeys: '{"a":1}' } }, store()), 0, "not a list");
});

test("moving address: boarding passes travel in the parcel, as their barcode text", async () => {
  const passes = [{ raw: "M1SHARMA/ANANYA MS   EQ7XK2P DELBLR6E 0901 340Y014A0042 100", format: "aztec", who: null, addedAt: "2026-12-06T04:00:00.000Z" }];
  const back = await unpack(await packAll(store({ theme: "dark" }), passes));
  assert.deepEqual(back.passes, passes);
  assert.equal((await unpack(await packAll(store({ theme: "dark" })))).passes, undefined);
});
