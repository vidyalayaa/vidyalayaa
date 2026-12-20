/* Vidyalayaa Service Worker - PWA & Push Notifications */
const CACHE_NAME = 'vidyalayaa-pwa-v2';
const PRECACHE_URLS = ['/', '/index.html', '/theme-start.js', '/favicon.ico', '/manifest.json'];

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_URLS).catch(() => {})),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.map((k) => {
            if (k !== CACHE_NAME) return caches.delete(k);
          }),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

function isCacheableStaticResponse(response) {
  const contentType = response.headers.get('content-type') || '';
  return (
    response &&
    response.ok &&
    response.type === 'basic' &&
    !contentType.includes('text/html')
  );
}

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);

  // Vite modules must come from the development server so React uses one module graph.
  if (
    event.request.method !== 'GET' ||
    url.origin !== self.location.origin ||
    url.pathname.startsWith('/api') ||
    url.pathname.startsWith('/auth') ||
    /^\/(?:src\/|node_modules\/|@)/.test(url.pathname)
  ) {
    return;
  }

  // Network-first for navigation; never resolve respondWith() to undefined.
  if (event.request.mode === 'navigate') {
    event.respondWith(
      fetch(event.request).catch(
        async () => (await caches.match('/index.html')) || Response.error(),
      ),
    );
    return;
  }

  // Cache-first for fingerprinted Vite assets; avoid caching SPA HTML fallbacks.
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.match(event.request).then(async (cached) => {
        if (cached) return cached;
        const networkResponse = await fetch(event.request);
        if (isCacheableStaticResponse(networkResponse)) {
          const toCache = networkResponse.clone();
          caches
            .open(CACHE_NAME)
            .then((cache) => cache.put(event.request, toCache))
            .catch(() => {});
        }
        return networkResponse;
      }),
    );
    return;
  }

  // Stale-while-revalidate for other local static assets; never resolve to undefined.
  event.respondWith(
    caches.match(event.request).then((cached) => {
      const fetchPromise = fetch(event.request).then((networkResponse) => {
        if (isCacheableStaticResponse(networkResponse)) {
          const toCache = networkResponse.clone();
          caches
            .open(CACHE_NAME)
            .then((cache) => cache.put(event.request, toCache))
            .catch(() => {});
        }
        return networkResponse;
      });
      if (cached) {
        fetchPromise.catch(() => {});
        return cached;
      }
      return fetchPromise;
    }),
  );
});

/* FCM Push Notifications */
self.addEventListener('push', (event) => {
  let payload = {};
  try {
    payload = event.data.json();
  } catch {
    return;
  }
  const n = payload.notification || payload.data?.notification || {};
  event.waitUntil(
    self.registration.showNotification(n.title || 'Vidyalayaa', {
      body: n.body || 'A school update is available.',
      icon: '/icon-192.png',
      badge: '/notification-badge.png',
      tag: payload.data?.delivery_id || undefined,
      data: { url: '/' },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      const existing = clients.find((c) => c.url.startsWith(self.location.origin));
      return existing ? existing.focus() : self.clients.openWindow('/');
    }),
  );
});
