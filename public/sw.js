// Service worker: caches the app shell and hero image; removes old caches on activate.
// Product photos go in their own cache, capped so a big catalogue never fills a customer's phone.
// Bump the version when the shell changes.
const VERSION = 'nee-v3';
const IMAGES = 'nee-img-v1';
const MAX_IMAGES = 120;
const SHELL = [
  '/',
  '/offline.html',
  '/manifest.json',
  '/icons/icon-192.png',
  '/icons/favicon.svg',
  '/assets/images/hero-radiator.webp',
  '/assets/images/hero-radiator-800.webp',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(VERSION).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION && k !== IMAGES).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== location.origin) return;

  // Page navigations: network first, then the cached shell, then the offline page.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((res) => {
          if (res.ok && url.pathname === '/') caches.open(VERSION).then((c) => c.put('/', res.clone()));
          return res;
        })
        .catch(async () => (await caches.match('/')) || (await caches.match('/offline.html'))),
    );
    return;
  }

  // Hashed build assets and versioned photos never change: cache first.
  const photo = /^\/api\/(products\/\d+\/images\/\d+|shop\/images\/)/.test(url.pathname) && url.searchParams.has('v');
  const immutable = photo || url.pathname.startsWith('/assets/') || url.pathname.startsWith('/icons/');
  if (immutable) {
    const name = photo ? IMAGES : VERSION;
    event.respondWith(
      caches.match(request).then((hit) => hit || fetch(request).then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(name).then((c) => c.put(request, copy)).then(() => (photo ? trim() : null)).catch(() => {});
        }
        return res;
      })),
    );
  }
  // Everything else (API data) goes to the network as normal.
});

// Drop the oldest photos once the cap is reached (keys come back oldest first).
let trimming = null;
function trim() {
  trimming ||= caches.open(IMAGES)
    .then(async (c) => {
      const keys = await c.keys();
      await Promise.all(keys.slice(0, Math.max(0, keys.length - MAX_IMAGES)).map((k) => c.delete(k)));
    })
    .finally(() => { trimming = null; });
  return trimming;
}
