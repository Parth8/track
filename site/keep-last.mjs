// A release carries the files of the ones before it, three days back. A Track left open, or a page some
// Cloudflare machine still has for a minute, asks for the older files: gone, its screens couldn't open.
// carried.json says when each was last part of a release.
// Runs after the build on Cloudflare (wrangler.jsonc). Whatever goes wrong here, the release goes on.
import { existsSync, writeFileSync } from "node:fs";

const SITE = "https://trackapp.dev";
const KEEP_MS = 3 * 86400000;
const MOST = 1500; // files (Cloudflare's free plan takes 20,000 in all)
const get = async (u) => {
  const res = await fetch(SITE + u, { signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error(`${u} answered ${res.status}`);
  return res;
};
try {
  const now = Date.now();
  const older = await get("/carried.json").then((r) => r.json(), () => ({}));
  const last = Object.fromEntries((await (await get("/offline.json")).json()).map((u) => [u, now]));
  const list = Object.entries({ ...older, ...last })
    .filter(([u, at]) => /^\/assets\/[\w.-]+$/.test(u) && now - at < KEEP_MS && !existsSync(`dist${u}`))
    .sort((a, b) => b[1] - a[1])
    .slice(0, MOST);
  const carried = {};
  const next = async () => {
    for (let x; (x = list.shift()); ) {
      const [u, at] = x;
      await get(u).then(async (res) => (writeFileSync(`dist${u}`, Buffer.from(await res.arrayBuffer())), (carried[u] = at))).catch((e) => console.warn(String(e.message)));
    }
  };
  await Promise.all(Array.from({ length: 8 }, next));
  writeFileSync("dist/carried.json", JSON.stringify(carried));
  console.log(`${Object.keys(carried).length} files of earlier releases kept`);
} catch (e) {
  console.warn(`Earlier releases' files weren't kept: ${e.message}`);
}
