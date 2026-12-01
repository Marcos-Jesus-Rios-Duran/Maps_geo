const prefix = "meridiano:" + self.registration.scope + ":";
const cacheName = prefix + "v3";
const files = [
  "./index.html", "./styles.css", "./app.js", "./manifest.json", "./brujula.svg", "./relieve.svg",
  "./vendor/leaflet/leaflet.js", "./vendor/leaflet/leaflet.css", "./icon-192.png", "./icon-512.png"
];
const assetUrls = new Set(files.map(file => new URL(file, self.registration.scope).href));
const indexUrl = new URL("./index.html", self.registration.scope).href;

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    await cache.addAll(files);
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(name => name.startsWith(prefix) && name !== cacheName).map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  url.search = "";
  const key = url.href === self.registration.scope ? indexUrl : url.href;
  if (!assetUrls.has(key)) return;
  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    try {
      const response = await fetch(request);
      if (response.ok) await cache.put(key, response.clone());
      return response;
    } catch {
      return await cache.match(key) || Response.error();
    }
  })());
});
