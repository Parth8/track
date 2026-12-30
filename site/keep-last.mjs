// A release carries the files of the one before it. A Track that's open, or a page some Cloudflare
// machine still has for a minute, asks for the older files: gone, its screens couldn't open.
// Runs after the build on Cloudflare (wrangler.jsonc). Whatever goes wrong here, the release goes on.
import { existsSync, writeFileSync } from "node:fs";

const SITE = "https://trackapp.dev";
const get = async (u) => {
  const res = await fetch(SITE + u, { signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error(`${u} answered ${res.status}`);
  return res;
};
try {
  const list = (await (await get("/offline.json")).json()).filter((u) => /^\/assets\/[\w.-]+$/.test(u) && !existsSync(`dist${u}`));
  let kept = 0;
  const next = async () => {
    for (let u; (u = list.pop()); )
      await get(u).then(async (res) => (writeFileSync(`dist${u}`, Buffer.from(await res.arrayBuffer())), kept++)).catch((e) => console.warn(String(e.message)));
  };
  await Promise.all(Array.from({ length: 8 }, next));
  console.log(`${kept} files of the last release kept`);
} catch (e) {
  console.warn(`The last release's files weren't kept: ${e.message}`);
}
