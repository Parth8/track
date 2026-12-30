// The film's timing: hits land where the player buzzes for them, and what's still is still.
import { test } from "node:test";
import assert from "node:assert/strict";
const { after, hitOf } = await import("../js/film-punch.js");

test("film: a number hits after its question and its reel, and a card with none never does", () => {
  const plain = hitOf({ num: "4 trips" });
  assert.ok(plain > 0.3 && plain < 0.7);
  assert.ok(Math.abs(hitOf({ num: "4", ask: "How far?" }) - plain - 1.35) < 1e-9);
  assert.ok(hitOf({ big: "Rail loyal", ask: "What kind?", enter: "slot", reel: ["a"], wait: 1 }) > plain + 3);
  assert.equal(hitOf({ id: "end" }), null);
});
test("film: a hit shakes, then lets go", () => {
  assert.ok(after(0.01).shake > 15 && after(0.01).kick > 0.05);
  assert.deepEqual(after(-1), { shake: 0, kick: 0 });
  assert.deepEqual(after(5), { shake: 0, kick: 0 });
});
test("film: no two numbers arrive the same way in a row, and only the opening slams", async () => {
  const src = (await import("node:fs")).readFileSync(new URL("../js/film.js", import.meta.url), "utf8");
  const ways = [...src.slice(src.indexOf("export function scenes"), src.indexOf("export function duel")).matchAll(/enter: "(\w+)"/g)].map((m) => m[1]);
  assert.ok(ways.length >= 8 && !ways.includes("slam"));
  assert.ok(ways.every((w, i) => !i || w !== ways[i - 1]), ways.join());
});
