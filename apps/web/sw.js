// Service worker of iFlok: the whole site works offline once it has been
// opened. The build (vite.config.ts) writes the list of files and a version
// that changes whenever any file changes, in place of the two markers below.
// Everything is served from the cache first; a new version is downloaded in
// the background and waits until the page asks to switch (the "update"
// notice), so a game is never interrupted.

const VERSION = "__VERSION__";
const PRECACHE = __PRECACHE__;
const CACHE = `iflok-${VERSION}`;

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(PRECACHE)));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("iflok-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("message", (event) => {
  if (event.data === "skipWaiting") self.skipWaiting();
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin) return;
  // videos are streamed with range requests: straight to the network
  if (req.headers.has("range")) return;
  if (req.mode === "navigate") {
    event.respondWith(caches.match("./index.html", { cacheName: CACHE }).then((r) => r ?? fetch(req)));
    return;
  }
  event.respondWith(
    caches.match(req, { cacheName: CACHE, ignoreSearch: true }).then((hit) => {
      if (hit) return hit;
      return fetch(req).then((res) => {
        // what was not precached (the presentation video) is kept once it has been seen
        if (res.ok && res.type === "basic") {
          const copy = res.clone();
          void caches.open(CACHE).then((c) => c.put(req, copy));
        }
        return res;
      });
    }),
  );
});
