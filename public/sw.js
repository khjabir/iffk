// IFFK 2026 planner service worker: app shell offline, pages network-first, images stale-while-revalidate.
// On a crawling connection a page already on the phone is shown after a few seconds instead of waiting on the network.
const VERSION = "v6";
const SHELL = "iffk-shell-" + VERSION;
const PAGES = "iffk-pages-v1";
const IMG = "iffk-img-v1";
const STATIC = "iffk-static-" + VERSION;
const OFFLINE = "iffk-offline-v1"; // scripts saved by "Save for offline" in Profile
const CORE = ["/", "/search-extra.json", "/taste/", "/browse/", "/search/", "/list/", "/schedule/", "/films/", "/profile/", "/manifest.webmanifest", "/icons/icon-192.png"];
const PATIENCE = 4000; // how long to wait on the network before using the copy on the phone

/** The network's answer, or null after `ms` (the fetch carries on and still updates the cache). */
const within = (p, ms) => Promise.race([p.catch(() => null), new Promise((ok) => setTimeout(() => ok(null), ms))]);

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll(CORE)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => ![SHELL, PAGES, IMG, STATIC, OFFLINE].includes(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

async function trimImages() {
  const c = await caches.open(IMG);
  const keys = await c.keys();
  if (keys.length > 2500) await Promise.all(keys.slice(0, keys.length - 2500).map((k) => c.delete(k)));
}

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin === location.origin && (url.pathname.startsWith("/api/") || url.pathname.startsWith("/admin"))) return; // live data, never cached

  // pages: network first; if the network is crawling and the page is on the phone, show that copy after a few seconds
  if (req.mode === "navigate") {
    e.respondWith((async () => {
      const path = url.pathname.endsWith("/") ? url.pathname : url.pathname + "/";
      const kept = (await caches.match(path)) || (await caches.match(url.pathname));
      const net = fetch(req).then(async (res) => { if (res.ok) await (await caches.open(PAGES)).put(path, res.clone()); return res; });
      e.waitUntil(net.catch(() => {}));
      const res = kept ? await within(net, PATIENCE) : await net.catch(() => null);
      return res || kept || (await caches.match("/films/")) || (await caches.match("/")) || Response.error();
    })());
    return;
  }

  // in-app page changes (Next.js RSC data): if it is crawling and the page itself is saved, give up after a few
  // seconds, so the app loads the saved page instead of sitting on a frozen screen
  if (url.origin === location.origin && (url.searchParams.has("_rsc") || req.headers.get("RSC") === "1") && !req.headers.get("Next-Router-Prefetch")) {
    e.respondWith((async () => {
      const path = url.pathname.endsWith("/") ? url.pathname : url.pathname + "/";
      const net = fetch(req);
      if (!(await caches.match(path))) return net;
      return (await within(net, PATIENCE)) || Response.error();
    })());
    return;
  }

  // Next.js build assets and RSC payloads: cache first (hashed) / network first (rsc)
  if (url.origin === location.origin) {
    if (url.pathname.startsWith("/img/") || url.pathname.startsWith("/logos/")) {
      // optimised posters, stills and logos never change at a given URL: cache first
      e.respondWith(caches.open(IMG).then(async (c) => (await c.match(req)) || fetch(req).then((res) => { if (res.ok) { c.put(req, res.clone()); trimImages(); } return res; })));
      return;
    }
    if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/") || url.pathname.endsWith(".woff2")) {
      e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => { if (res.ok) caches.open(STATIC).then((c) => c.put(req, res.clone())); return res; })));
      return;
    }
    e.respondWith(fetch(req).then((res) => { if (res.ok) caches.open(PAGES).then((c) => c.put(req, res.clone())); return res; }).catch(() => caches.match(req)));
    return;
  }

  // posters, stills, headshots from IFFK / Letterboxd / MUBI / IMDb / JustWatch
  if (req.destination === "image") {
    e.respondWith((async () => {
      const c = await caches.open(IMG);
      const hit = await c.match(req.url);
      const net = fetch(req).then((res) => { if (res.ok || res.type === "opaque") { c.put(req.url, res.clone()); trimImages(); } return res; }).catch(() => hit);
      return hit || net;
    })());
  }
});
