const CACHE_NAME = 'lobaverse-pdf-shell-v3';
const PRECACHE_URLS = [
  '/index.html',
  '/manifest.webmanifest',
  '/favicon.svg',
];

const BYPASS_PATHS = new Set(['/sitemap.xml', '/robots.txt', '/favicon.ico']);
const STATIC_EXT_RE = /\.(xml|txt|json|webmanifest|svg|png|jpe?g|webp|ico|js|mjs|css|wasm|woff2?)$/i;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS).catch(() => undefined))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k !== CACHE_NAME)
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Never intercept sitemap, robots, or favicon.ico
  if (BYPASS_PATHS.has(url.pathname) || url.pathname === '/sw.js') {
    return;
  }

  // Hashed Vite assets (/assets/*) are immutable — serve strictly cache-first (0 bytes on repeat)
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.match(req).then((cached) => {
        if (cached) return cached;
        return fetch(req).then((res) => {
          if (res.status === 200) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
          }
          return res;
        });
      }),
    );
    return;
  }

  // SPA navigation routes: serve tiny cached index.html first and revalidate silently,
  // preventing repeated network hits while staying up to date after deployments.
  if (req.mode === 'navigate' && !STATIC_EXT_RE.test(url.pathname)) {
    event.respondWith(
      caches.match('/index.html').then((cached) => {
        const networkFetch = fetch('/index.html')
          .then((res) => {
            const contentType = res.headers.get('content-type') || '';
            if (res.status === 200 && contentType.includes('text/html')) {
              const copy = res.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put('/index.html', copy));
            }
            return res;
          })
          .catch(() => cached || new Response('Offline', {status: 503}));

        return cached || networkFetch;
      }),
    );
    return;
  }

  // Cache-first for other same-origin static assets (icons, manifest, etc.)
  if (STATIC_EXT_RE.test(url.pathname)) {
    event.respondWith(
      caches.match(req).then((cached) => {
        if (cached) return cached;
        return fetch(req).then((res) => {
          if (res.status === 200) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
          }
          return res;
        });
      }),
    );
  }
});
