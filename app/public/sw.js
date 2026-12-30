// Track works with no signal: boarding passes at the gate, saved trips, the last known status.
//
// Network first: online, every file comes fresh from the site (a new version arrives the moment
// it's out) and a copy is kept. With no network, or a very slow one (an airport's Wi-Fi), the
// page itself comes from the kept copies, and then so does everything that page asks for: one
// version, never a mix of an old page and new code. Only this site's own files are kept; live
// data (the API), map tiles and photos come from elsewhere and aren't. "Update" in You clears this.
//
// What to keep: the build lists its own files in offline.json, so a first visit is enough to work
// offline afterwards, every screen included. Their names change with what's in them: a file that is
// already kept is never fetched twice, and one no version uses any more is dropped.

const CACHE = "track-offline-v3";
const SHELL = ["/theme.js", "/manifest.webmanifest", "/favicon.svg", "/earth/day.webp", "/earth/night.webp"];
const PAGE = "./index.html"; // the page's place among the copies: the site itself sends that address on to /
const SLOW_MS = 4000; // the page itself: longer than this, with a kept copy to hand, use the copy
const fromCopy = new Set(); // pages (clients) that were opened from the kept copies
const CLIENTS = "track-clients"; // the same list, kept: the browser stops an idle worker and forgets the Set

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches
      .open(CACHE)
      .then((c) => Promise.all([c.addAll(SHELL).catch(() => {}), keepBuild(c)]))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== CLIENTS).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

/**
 * Every file of the newest build, fetched a few at a time, then its page, then the ones it no longer
 * has are dropped. In that order, and only here: the page kept is always one whose files are here.
 */
async function keepBuild(c) {
  const fresh = (u) => fetch(u, { cache: "no-store" }).then((r) => (r.ok ? r : null), () => null);
  const [list, page] = await Promise.all([fresh("/offline.json").then((r) => r?.json()).catch(() => null), fresh("/").then((r) => r?.text()).catch(() => null)]);
  if (!Array.isArray(list) || !page || !list.some((u) => page.includes(u))) return; // halfway through a release: the two don't match yet
  const todo = [];
  for (const u of list) if (!(await c.match(u))) todo.push(u);
  let missed = 0;
  const next = async () => {
    for (let u; (u = todo.shift()); ) {
      const res = await fetch(u).catch(() => null);
      res?.ok ? await c.put(u, res) : missed++;
    }
  };
  await Promise.all([next(), next(), next(), next()]);
  if (missed) return; // cut off halfway: the older version's page and files stay until this one is whole
  await c.put(PAGE, new Response(page, { headers: { "Content-Type": "text/html; charset=utf-8" } }));
  const now = new Set(list);
  for (const r of await c.keys()) if (new URL(r.url).pathname.startsWith("/assets/") && !now.has(new URL(r.url).pathname)) await c.delete(r);
}

// The app opened, or has a new version: have all of it here
self.addEventListener("message", (e) => e.data === "keep" && e.waitUntil(caches.open(CACHE).then(keepBuild)));

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // the API, tiles, photos: not ours to keep
  if (url.searchParams.has("__net")) return; // "is the site reachable?" (Update): the network's answer only
  if (req.mode === "navigate") return e.respondWith(page(e));
  e.respondWith(openedFromCopy(e.clientId).then((yes) => file(req, yes)));
});

const clientKey = (id) => new URL(`__client/${id}`, self.registration.scope).href;

async function openedFromCopy(id) {
  if (!id) return false;
  if (fromCopy.has(id)) return true;
  return !!(await (await caches.open(CLIENTS)).match(clientKey(id)));
}

/** Note that this page runs on the kept copies, and forget the pages that have closed. */
async function remember(id) {
  const c = await caches.open(CLIENTS);
  await c.put(clientKey(id), new Response(""));
  const open = new Set([id, ...(await self.clients.matchAll({ includeUncontrolled: true })).map((x) => x.id)].map(clientKey));
  await Promise.all((await c.keys()).filter((r) => !open.has(r.url)).map((r) => c.delete(r)));
}

/** The page: fresh if the network answers in time, else the kept copy (and remember which). */
async function page(e) {
  const cache = await caches.open(CACHE);
  // The app lives at the root. A short link (/t/…, /f/…, /j/…) is turned into an app address by
  // 404.html online. With no signal, this sends it to the app's own address instead (the app's
  // page at /t/… would look for its files under /t/ and fail): a journey link to the journey view
  // (the browser carries a /j#… link's journey across the redirect), a trip link to Today.
  const scope = new URL(self.registration.scope).pathname;
  const path = new URL(e.request.url).pathname;
  const atRoot = path === scope || path === `${scope}index.html`;
  const j = new RegExp(`^${scope.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}j(?:/([0-9A-Za-z]{7}))?/?$`).exec(path);
  const home = new URL(j ? `${scope}?v=journey${j[1] ? `&s=${j[1]}` : ""}` : scope, self.location.origin).href;
  const kept = async () => {
    const r = await cache.match(PAGE);
    if (!r || !atRoot) return r && Response.redirect(home, 302);
    // An older worker kept the answer to a redirect, which a browser won't open as a page
    return r.redirected ? new Response(r.body, { headers: r.headers }) : r;
  };
  const net = fetch(e.request);
  const copied = (res) => {
    if (e.resultingClientId) {
      fromCopy.add(e.resultingClientId);
      e.waitUntil(remember(e.resultingClientId).catch(() => {}));
    }
    return res;
  };
  // The network's answer, on its way to the screen (keepBuild keeps it, once its files are here
  // too). A site error gives way to the kept copy.
  const served = async (res) => {
    if (res.status >= 500) {
      const copy = await kept();
      if (copy) return copied(copy);
    }
    return res;
  };
  try {
    const first = await Promise.race([net.then((res) => ({ res, copy: false })), new Promise((r) => setTimeout(r, SLOW_MS)).then(kept).then((res) => res && { res, copy: true })]);
    if (first?.res) return first.copy ? copied(first.res) : served(first.res);
    return served(await net);
  } catch {
    const copy = await kept();
    if (copy) return copied(copy);
    return new Response("Offline, and Track isn't saved on this phone yet. Open it once with a connection.", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }
}

/**
 * Any other file. A page opened from the kept copies takes its files from them too (one version).
 * Otherwise fresh from the network, kept, and the kept copy only when the network fails.
 */
async function file(req, preferCopy) {
  const cache = await caches.open(CACHE);
  if (preferCopy) {
    const copy = await cache.match(req, { ignoreSearch: true });
    if (copy) return copy;
  }
  try {
    const res = await fetch(req);
    if (res.ok && res.type === "basic") cache.put(req, res.clone()).catch(() => {});
    // Gone from the site, or the site is failing: a kept copy still works
    return res.ok ? res : (await cache.match(req, { ignoreSearch: true })) || res;
  } catch {
    const copy = await cache.match(req, { ignoreSearch: true });
    if (copy) return copy;
    return new Response("", { status: 503 });
  }
}
