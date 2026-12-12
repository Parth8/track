// Track works with no signal: boarding passes at the gate, saved trips, the last known status.
//
// Network first, always: online, every file comes fresh from the site (so a new version arrives
// the moment it's out, exactly as without this file), and a copy is kept. When the network is
// down or very slow (an airport's Wi-Fi), the kept copy answers instead. Only this site's own
// files are kept; live data (the API), map tiles and photos come from elsewhere and aren't.
// "Update" in You clears this and starts fresh.

const CACHE = "track-offline-v1";
const SHELL = ["./", "./index.html", "./styles.css", "./platforms.css", "./flavour.css", "./theme.css", "./manifest.webmanifest", "./favicon.svg"];
const SLOW_MS = 4000; // longer than this, with a kept copy to hand: use the copy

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

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // the API, tiles, photos: not ours to keep
  const page = req.mode === "navigate";
  e.respondWith(fresh(req, page));
});

async function fresh(req, page) {
  const cache = await caches.open(CACHE);
  const kept = () => (page ? cache.match("./index.html").then((r) => r || cache.match("./")) : cache.match(req, { ignoreSearch: true }));
  const net = fetch(req).then((res) => {
    // Keep good answers only (never a 404 page or an error)
    if (res.ok && res.type === "basic") cache.put(page ? "./index.html" : req, res.clone()).catch(() => {});
    return res;
  });
  // A slow network: if there's a kept copy, don't keep someone waiting at the gate
  const slow = new Promise((resolve) => setTimeout(resolve, SLOW_MS)).then(kept);
  try {
    const first = await Promise.race([net, slow.then((r) => r || net)]);
    return first || (await net);
  } catch {
    const copy = await kept();
    if (copy) return copy;
    return new Response("Offline, and this part of Track isn't saved on this phone yet.", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }
}
