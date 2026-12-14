// Track works with no signal: boarding passes at the gate, saved trips, the last known status.
//
// Network first: online, every file comes fresh from the site (a new version arrives the moment
// it's out) and a copy is kept. With no network, or a very slow one (an airport's Wi-Fi), the
// page itself comes from the kept copies, and then so does everything that page asks for: one
// version, never a mix of an old page and new code. Only this site's own files are kept; live
// data (the API), map tiles and photos come from elsewhere and aren't. "Update" in You clears this.
//
// What to keep: the page tells this worker every file it loaded (see main.js), so a first visit
// is enough to work offline afterwards, with no list here to keep up to date.

const CACHE = "track-offline-v2";
const SHELL = ["./", "./index.html", "./styles.css", "./platforms.css", "./flavour.css", "./theme.css", "./manifest.webmanifest", "./favicon.svg"];
const SLOW_MS = 4000; // the page itself: longer than this, with a kept copy to hand, use the copy
const fromCopy = new Set(); // pages (clients) that were opened from the kept copies

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.addAll(SHELL).catch(() => {}))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// The page's list of what it loaded: keep a copy of each (from the browser's own cache, cheaply)
self.addEventListener("message", (e) => {
  const urls = Array.isArray(e.data?.keep) ? e.data.keep : [];
  const mine = urls.filter((u) => {
    try {
      return new URL(u).origin === self.location.origin;
    } catch {
      return false;
    }
  });
  e.waitUntil?.(
    caches.open(CACHE).then((c) =>
      Promise.all(
        mine.map(async (u) => {
          if (await c.match(u, { ignoreSearch: true })) return;
          const res = await fetch(u).catch(() => null);
          if (res?.ok && res.type === "basic") await c.put(u, res);
        })
      )
    )
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // the API, tiles, photos: not ours to keep
  if (url.searchParams.has("__net")) return; // "is the site reachable?" (Update): the network's answer only
  if (req.mode === "navigate") return e.respondWith(page(e));
  e.respondWith(file(req, fromCopy.has(e.clientId)));
});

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
  const kept = () => (atRoot ? cache.match("./index.html").then((r) => r || cache.match("./")) : cache.match("./index.html").then((r) => r && Response.redirect(home, 302)));
  const net = fetch(e.request).then((res) => {
    if (atRoot && res.ok && res.type === "basic") cache.put("./index.html", res.clone()).catch(() => {});
    return res;
  });
  const copied = (res) => {
    if (e.resultingClientId) fromCopy.add(e.resultingClientId);
    return res;
  };
  try {
    const first = await Promise.race([net.then((res) => ({ res, copy: false })), new Promise((r) => setTimeout(r, SLOW_MS)).then(kept).then((res) => res && { res, copy: true })]);
    if (first?.res) return first.copy ? copied(first.res) : first.res;
    return await net;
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
    return res;
  } catch {
    const copy = await cache.match(req, { ignoreSearch: true });
    if (copy) return copy;
    return new Response("", { status: 503 });
  }
}
