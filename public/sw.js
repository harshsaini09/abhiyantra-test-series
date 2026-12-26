const SHELL_CACHE = 'abhiyantra-shell-v3';
const CATALOG_CACHE = 'abhiyantra-catalog-v3';

const CORE_PRECACHE = ['/logo.avif', '/favicon.svg', '/manifest.webmanifest'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.addAll(CORE_PRECACHE))
      .catch(() => {})
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k !== SHELL_CACHE && k !== CATALOG_CACHE)
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

function isStaticImmutableAsset(pathname) {
  return (
    pathname.startsWith('/assets/') ||
    pathname.startsWith('/students/') ||
    pathname.startsWith('/mentors/') ||
    pathname === '/logo.avif' ||
    pathname === '/favicon.svg' ||
    pathname === '/manifest.webmanifest'
  );
}

function isPublicCatalogApi(pathname) {
  return (
    pathname === '/api/announcements' ||
    pathname === '/api/pricing/plans' ||
    pathname.startsWith('/diagrams/')
  );
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Never intercept authenticated/mutable endpoints or standalone game pages
  if (
    url.pathname === '/challenge' ||
    url.pathname === '/challenge/' ||
    url.pathname === '/challenge.html' ||
    url.pathname.startsWith('/games/') ||
    (url.pathname.startsWith('/api/') &&
    !isPublicCatalogApi(url.pathname))
  ) {
    return;
  }

  // 1. Page navigations: Network-first (no-store) with offline fallback so stale HTML never points to deleted chunks
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req, { cache: 'no-store' })
        .then((res) => {
          if (res && res.status === 200) {
            const copy = res.clone();
            caches.open(SHELL_CACHE).then((c) => c.put('/', copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.match('/'))
    );
    return;
  }

  // 2. Hashed build chunks, fonts, and brand/student images: Cache-first (0 KB repeat loads)
  if (isStaticImmutableAsset(url.pathname)) {
    event.respondWith(
      caches.match(req).then((cached) => {
        if (cached) return cached;
        return fetch(req).then((res) => {
          if (res && res.status === 200) {
            const copy = res.clone();
            caches.open(SHELL_CACHE).then((c) => c.put(req, copy)).catch(() => {});
          }
          return res;
        });
      })
    );
    return;
  }

  // 3. Public non-PII catalog feeds (Announcements, Pricing, Diagrams): Stale-While-Revalidate
  if (isPublicCatalogApi(url.pathname)) {
    event.respondWith(
      caches.open(CATALOG_CACHE).then((cache) =>
        cache.match(req).then((cached) => {
          const networkPromise = fetch(req)
            .then((res) => {
              if (res && res.status === 200) {
                cache.put(req, res.clone()).catch(() => {});
              }
              return res;
            })
            .catch(() => cached);

          return cached || networkPromise;
        })
      )
    );
  }
});
