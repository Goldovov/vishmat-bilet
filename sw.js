const CACHE_NAME = 'vyshmat-v12';
const ASSETS = [
  './',
  './index.html',
  './styles.css?v=11',
  './app.js?v=12',
  './manifest.json',
  './icon.svg',
  './data/theory.json',
  './data/tickets.json',
  './data/practice_types.json',
  './data/facecontrol.json?v=12',
  './data/geometry.json?v=7',
  './data/spoken.json?v=8',
  './data/cheatsheet.json'
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k.startsWith('vyshmat-') && k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin === self.location.origin && !url.pathname.includes('/media/')) {
    e.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      try {
        const response = await fetch(e.request);
        if (response.ok) {
          await cache.put(e.request, response.clone()).catch(() => {});
          return response;
        }
        return (await cache.match(e.request)) || response;
      } catch {
        return (await cache.match(e.request)) ||
          (e.request.mode === 'navigate' && await cache.match('./index.html')) || Response.error();
      }
    })());
    return;
  }
  e.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(e.request);
    if (cached) return cached;
    const response = await fetch(e.request);
    if (response.ok) await cache.put(e.request, response.clone()).catch(() => {});
    return response;
  })());
});
