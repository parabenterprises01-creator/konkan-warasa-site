const APP_CACHE = 'konkan-heritage-app-v4';
const DATA_CACHE = 'konkan-heritage-data-v4';
const PHOTO_CACHE = 'konkan-heritage-photos-v4';

// Works under any sub-path (e.g. GitHub Pages /konkan-warasa-app/)
const SCOPE_PATH = new URL(self.registration.scope).pathname;
const at = (p) => new URL(p, self.registration.scope).href;

const PRECACHE_URLS = [
  './',
  'index.html',
  'manifest.json',
  'icon.svg',
  'pwa-192x192.png',
  'pwa-512x512.png',
  'pwa-maskable-512x512.png',
  'apple-touch-icon.png',
  'data/forts.json',
  'data/katalshilpa.json',
  'data/ads.json',
  'photos/placeholder.svg',
  'photos/placeholder-katalshilpa.svg',
].map(at);

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(APP_CACHE).then((cache) => {
      return Promise.allSettled(
        PRECACHE_URLS.map((url) =>
          cache.add(url).catch(() => undefined)
        )
      );
    }).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  const allowed = new Set([APP_CACHE, DATA_CACHE, PHOTO_CACHE]);
  event.waitUntil(
    caches.keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => !allowed.has(key))
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  const rel = url.pathname.startsWith(SCOPE_PATH) ? url.pathname.slice(SCOPE_PATH.length) : url.pathname;

  // Never cache OpenStreetMap tiles (respect OSM tile usage policy)
  if (
    url.hostname.includes('tile.openstreetmap.org') ||
    url.hostname.includes('openstreetmap.org')
  ) {
    return;
  }

  // Only cache same-origin requests (app files, JSON data, photos)
  if (url.origin !== self.location.origin) {
    return;
  }

  // JSON data files: network-first, fallback to cache
  if (rel.startsWith('data/') && rel.endsWith('.json')) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(DATA_CACHE).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() =>
          caches.match(request).then((cached) => cached || caches.match(url.href.split('?')[0]))
        )
    );
    return;
  }

  // Photos: cache-first after opened once
  if (rel.startsWith('photos/')) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request)
          .then((response) => {
            if (response.ok) {
              const copy = response.clone();
              caches.open(PHOTO_CACHE).then((cache) => cache.put(request, copy));
            }
            return response;
          })
          .catch(() => caches.match(at('photos/placeholder.svg')));
      })
    );
    return;
  }

  // HTML navigations: network-first, fallback to cached index.html
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(APP_CACHE).then((cache) => cache.put(at('index.html'), copy));
          }
          return response;
        })
        .catch(() => caches.match(at('index.html')))
    );
    return;
  }

  // Static app assets: cache-first, populate cache when fetched
  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request).then((response) => {
        if (response.ok && (rel.startsWith('assets/') || url.pathname.endsWith('.js') || url.pathname.endsWith('.css') || url.pathname.endsWith('.svg') || url.pathname.endsWith('.png'))) {
          const copy = response.clone();
          caches.open(APP_CACHE).then((cache) => cache.put(request, copy));
        }
        return response;
      });
    })
  );
});
