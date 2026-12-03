/* Service worker — offline-first precache + runtime caching + update lifecycle */
const VERSION = 'v1.0.0';
const PRECACHE = 'aag-precache-' + VERSION;
const RUNTIME = 'aag-runtime-' + VERSION;

const PRECACHE_URLS = [
  './',
  './index.html',
  './offline.html',
  './manifest.webmanifest',
  './css/styles.css',
  './js/guide-data.js',
  './js/app.js',
  './favicon.ico',
  './favicon.svg',
  './apple-touch-icon.png',
  './icons/favicon-16x16.png',
  './icons/favicon-32x32.png',
  './icons/icon-72.png',
  './icons/icon-96.png',
  './icons/icon-128.png',
  './icons/icon-144.png',
  './icons/icon-152.png',
  './icons/icon-192.png',
  './icons/icon-384.png',
  './icons/icon-512.png',
  './icons/icon-maskable-192.png',
  './icons/icon-maskable-512.png',
  './images/og-image.png',
  './screenshots/screenshot-narrow.png',
  './screenshots/screenshot-wide.png'
];

self.addEventListener('install', (event) => {
  // No automatic skipWaiting: the page shows "New version available — Reload".
  event.waitUntil(
    caches.open(PRECACHE).then((cache) => cache.addAll(PRECACHE_URLS.map((u) => new Request(u, { cache: 'reload' }))))
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keep = new Set([PRECACHE, RUNTIME]);
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k.startsWith('aag-') && !keep.has(k)).map((k) => caches.delete(k)));
    if (self.registration.navigationPreload) { try { await self.registration.navigationPreload.enable(); } catch (e) {} }
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
  if (event.data && event.data.type === 'GET_VERSION' && event.ports[0]) event.ports[0].postMessage(VERSION);
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Page navigations: network-first with cached shell, then offline.html
  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const preload = await event.preloadResponse;
        const res = preload || (await fetch(req));
        const cache = await caches.open(RUNTIME);
        cache.put(req, res.clone()).catch(() => {});
        return res;
      } catch (err) {
        const cached = (await caches.match(req, { ignoreSearch: true })) || (await caches.match('./index.html')) || (await caches.match('./'));
        return cached || (await caches.match('./offline.html'));
      }
    })());
    return;
  }

  // Static assets: stale-while-revalidate (precache first)
  event.respondWith((async () => {
    const cached = await caches.match(req, { ignoreSearch: true });
    const network = fetch(req).then(async (res) => {
      if (res && res.ok && res.type === 'basic') {
        const cache = await caches.open(RUNTIME);
        cache.put(req, res.clone()).catch(() => {});
      }
      return res;
    }).catch(() => null);
    if (cached) { event.waitUntil(network); return cached; }
    const res = await network;
    if (res) return res;
    if (req.destination === 'image') return new Response('', { status: 404 });
    return (await caches.match('./offline.html')) || new Response('Offline', { status: 503 });
  })());
});
