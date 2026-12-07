import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseVCards } from "../js/vcard.js";

const read = (f) => readFileSync(new URL(`./fixtures/${f}`, import.meta.url), "utf8");

test("contact cards from an iPhone: names and photos, nothing else", () => {
  const people = parseVCards(read("contacts-ios.vcf"));
  assert.deepEqual(people.map((p) => p.name), ["Riya Sharma", "Mumma"], "a nickname wins over the full name");
  // The folded photo is put back together
  assert.equal(people[0].photo.type, "image/jpeg");
  assert.equal(Buffer.from(people[0].photo.base64, "base64").subarray(0, 2).toString("hex"), "ffd8", "a whole JPEG");
  assert.equal(people[1].photo, null);
  // Phone numbers and emails are never read
  assert.doesNotMatch(JSON.stringify(people), /98765|example\.com|90000/);
});

test("contact cards from Android and Google: quoted-printable names, data URLs, no web fetches", () => {
  const people = parseVCards(read("contacts-android.vcf"));
  assert.deepEqual(people.map((p) => p.name), ["पापा", "Arjun, Work", "Dev Kapoor"]);
  assert.equal(people[1].photo.type, "image/png");
  assert.equal(people[2].photo, null, "a photo at a web address is skipped, not fetched");
  assert.doesNotMatch(JSON.stringify(people), /9999999999/);
  // A card with no name is left out; junk is no cards
  assert.deepEqual(parseVCards("hello"), []);
});
