// Remove the cache-first service worker used by the earlier Nutra site.
// Do not force a page navigation during activation: that interrupted the
// first app render and could leave the browser showing a blank screen.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.map((key) => caches.delete(key)));
    await self.registration.unregister();
  })());
});
