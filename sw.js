// Track's old address (see index.html): the app that was kept here for offline use is cleared away, so
// this address opens the page that hands your trips over. What you saved isn't touched.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("track-")).map((k) => caches.delete(k))))
      .then(() => self.registration.unregister())
  );
});
