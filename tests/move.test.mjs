import { test } from "node:test";
import assert from "node:assert/strict";
import { packAll, unpack, applyParcel, isParcel } from "../js/move.js";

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

test("moving address: nothing at the new address is lost; trips merge, settings there stay", async () => {
  const parcel = await unpack(await packAll(store({ journeys: JSON.stringify([{ id: "a" }, { id: "b" }]), people: JSON.stringify({ mum: { name: "Mum" } }), theme: "dark", myName: "Parth" })));
  const fresh = store({ journeys: JSON.stringify([{ id: "b" }, { id: "c" }]), people: JSON.stringify({ riya: { name: "Riya" } }), theme: "light" });
  assert.equal(applyParcel(parcel, fresh), 1, "one trip new to this address");
  assert.deepEqual(JSON.parse(fresh.getItem("journeys")).map((j) => j.id), ["b", "c", "a"]);
  assert.deepEqual(Object.keys(JSON.parse(fresh.getItem("people"))).sort(), ["mum", "riya"]);
  assert.equal(fresh.getItem("theme"), "light", "a choice made here stays");
  assert.equal(fresh.getItem("myName"), "Parth", "and what's missing comes across");
});
