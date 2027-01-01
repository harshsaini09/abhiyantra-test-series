const SHELL_CACHE = 'abhiyantra-shell-v4';
const CATALOG_CACHE = 'abhiyantra-catalog-v4';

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
    pathname === '/api/payment/plans' ||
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

  // 1. Page navigations: Always network-first (no-store) and NEVER cache stale index.html across deploys
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req, { cache: 'no-store' }).catch(() => {
        return new Response(
          '<!doctype html><html><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><title>Abhiyantra — Offline</title><style>body{font-family:system-ui,sans-serif;display:flex;min-height:100vh;align-items:center;justify-content:center;margin:0;background:#f8fafc;color:#0f172a;padding:24px;text-align:center}.card{max-width:360px;background:#fff;border:1px solid #e2e8f0;border-radius:16px;padding:24px;box-shadow:0 8px 24px rgba(15,23,42,.06)}button{margin-top:16px;background:#4f46e5;color:#fff;border:0;border-radius:10px;padding:10px 18px;font-weight:600;cursor:pointer}</style></head><body><div class="card"><h2>Connection lost</h2><p>Unable to load the latest version of Abhiyantra right now. Check your internet and tap reload.</p><button onclick="location.reload()">Reload</button></div></body></html>',
          { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } }
        );
      })
    );
    return;
  }

  // 2. Hashed build chunks, fonts, and brand/student images: Cache-first (0 KB repeat loads)
  if (isStaticImmutableAsset(url.pathname)) {
    event.respondWith(
      caches.match(req).then((cached) => {
        if (cached) return cached;
        return fetch(req).then((res) => {
          const contentType = (res && res.headers && res.headers.get('content-type')) || '';
          const isBadHtmlFallback =
            (url.pathname.endsWith('.js') || url.pathname.endsWith('.css')) &&
            contentType.includes('text/html');
          if (res && res.status === 200 && !isBadHtmlFallback) {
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
