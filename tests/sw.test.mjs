// The offline worker (sw.js), run against a stand-in for the service-worker globals.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const SCOPE = "https://trackapp.dev/";
const source = readFileSync(new URL("../app/public/sw.js", import.meta.url), "utf8");
const basic = (body, status = 200) => Object.defineProperty(new Response(body, { status }), "type", { value: "basic" });

// `stores` outlive a worker, as Cache Storage does; a new boot() is the browser restarting it.
function boot(stores, { net, slowMs = 4000, open = [] }) {
  const keyOf = (r) => new URL(typeof r === "string" ? r : r.url, SCOPE).href;
  const caches = {
    open: async (name) => {
      const m = stores.get(name) || stores.set(name, new Map()).get(name);
      return {
        match: async (r) => (m.has(keyOf(r)) ? basic(m.get(keyOf(r))) : undefined),
        put: async (r, res) => void m.set(keyOf(r), await res.text()),
        keys: async () => [...m.keys()].map((url) => ({ url })),
        delete: async (r) => m.delete(keyOf(r)),
      };
    },
  };
  const on = {};
  const self = { addEventListener: (type, fn) => (on[type] = fn), location: new URL(SCOPE), registration: { scope: SCOPE }, clients: { matchAll: async () => open.map((id) => ({ id })) } };
  vm.runInNewContext(source.replace("const SLOW_MS = 4000", `const SLOW_MS = ${slowMs}`), { self, caches, fetch: net, URL, Response, setTimeout });
  const get = async (path, { mode = "no-cors", clientId = "", resultingClientId = "" } = {}) => {
    const waits = [];
    let reply;
    on.fetch({ request: { method: "GET", url: new URL(path, SCOPE).href, mode }, clientId, resultingClientId, respondWith: (p) => (reply = p), waitUntil: (p) => waits.push(p) });
    const text = await (await reply).text();
    await Promise.all(waits);
    return text;
  };
  get.keep = async () => {
    const waits = [];
    on.message({ data: "keep", waitUntil: (p) => waits.push(p) });
    await Promise.all(waits);
  };
  return get;
}
const kept = () => new Map([["track-offline-v3", new Map([[`${SCOPE}index.html`, "OLD page"], [`${SCOPE}js/main.js`, "OLD main"]])]]);
const page = { mode: "navigate", resultingClientId: "tab" };

test("sw: a page that arrives too late isn't kept beside the old scripts", async () => {
  const stores = kept();
  let arrive;
  const get = boot(stores, { slowMs: 5, net: () => new Promise((r) => (arrive = r)) });
  assert.equal(await get("/", page), "OLD page");
  arrive(basic("NEW page"));
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(stores.get("track-offline-v3").get(`${SCOPE}index.html`), "OLD page");
});

test("sw: a new version's page is kept only once all its files are, and the old files go with the old page", async () => {
  for (const [whole, wants] of [[true, ["NEW <script src=/assets/b.js>", false]], [false, ["OLD page", true]]]) {
    const stores = kept();
    stores.get("track-offline-v3").set(`${SCOPE}assets/a.js`, "A");
    const get = boot(stores, { net: async (u) => {
      const path = new URL(typeof u === "string" ? u : u.url, SCOPE).pathname;
      if (path === "/offline.json") return basic(JSON.stringify(["/assets/b.js"]));
      if (path === "/") return basic("NEW <script src=/assets/b.js>");
      if (!whole) throw new Error("cut off");
      return basic("B");
    } });
    assert.match(await get("/", page), /^NEW/);
    await get.keep();
    const c = stores.get("track-offline-v3");
    assert.deepEqual([c.get(`${SCOPE}index.html`), c.has(`${SCOPE}assets/a.js`)], wants);
  }
});

test("sw: a site error gives way to the kept copy", async () => {
  const get = boot(kept(), { net: async () => basic("Bad gateway", 502) });
  assert.equal(await get("/", page), "OLD page");
});

test("sw: a page opened from the kept copies stays on them after the worker restarts", async () => {
  const stores = kept();
  const offline = async () => {
    throw new Error("offline");
  };
  stores.set("track-clients", new Map([[`${SCOPE}__client/closed`, ""]]));
  await boot(stores, { net: offline })("/", page);
  assert.deepEqual([...stores.get("track-clients").keys()], [`${SCOPE}__client/tab`], "closed pages are forgotten");
  const get = boot(stores, { net: async () => basic("NEW main") });
  assert.equal(await get("/js/main.js", { clientId: "tab" }), "OLD main");
  assert.equal(await get("/js/main.js", { clientId: "other" }), "NEW main");
});

test("sw: a page whose own files aren't all listed is halfway through a release, and isn't kept", async () => {
  const stores = kept();
  const get = boot(stores, { net: async (u) => {
    const path = new URL(typeof u === "string" ? u : u.url, SCOPE).pathname;
    if (path === "/offline.json") return basic(JSON.stringify(["/assets/new.js", "/assets/same.css"]));
    return basic(path === "/" ? "<script src=/assets/old.js><link href=/assets/same.css>" : "x");
  } });
  await get.keep();
  assert.equal(stores.get("track-offline-v3").get(`${SCOPE}index.html`), "OLD page");
});

test("sw: a wrong \"not there\" the browser held on to is asked again, past its cache", async () => {
  const asked = [];
  const get = boot(kept(), { net: async (_, o) => (asked.push(o?.cache), asked.length === 3 ? basic("here") : basic("gone", 404)) });
  assert.equal(await get("/assets/you-1.js"), "here");
  assert.deepEqual(asked, [undefined, "reload", "reload"]);
  assert.equal(await get("/assets/you-1.js"), "here");
  assert.equal(asked.length, 3, "kept: not asked for again");
});

test("sw: files the site no longer has go, and the 3D globe is fetched only for someone who's opened it", async () => {
  for (const opened of [false, true]) {
    const stores = kept();
    const c = stores.get("track-offline-v3");
    c.set(`${SCOPE}vendor/dead.js`, "x").set(`${SCOPE}vendor/live.js`, "x");
    if (opened) c.set(`${SCOPE}assets/earth-1.js`, "x");
    const get = boot(stores, { net: async (u) => {
      const path = new URL(typeof u === "string" ? u : u.url, SCOPE).pathname;
      if (path === "/offline.json") return basic(JSON.stringify(["/assets/b.js", "/assets/earth-2.js"]));
      if (path === "/files.json") return basic(JSON.stringify(["/vendor/live.js"]));
      return basic(path === "/" ? "NEW /assets/b.js" : "B");
    } });
    await get.keep();
    assert.deepEqual([...c.keys()].map((k) => k.slice(SCOPE.length)).sort(), ["assets/b.js", ...(opened ? ["assets/earth-2.js"] : []), "index.html", "vendor/live.js"]);
  }
});
