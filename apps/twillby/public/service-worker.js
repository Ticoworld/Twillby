const CACHE_NAME = 'twillby-shell-v1';
const APP_SHELL = ['/', '/manifest.webmanifest', '/icons/twillby.svg'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((key) => key.startsWith('twillby-shell-') && key !== CACHE_NAME).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/auth/')) return;
  if (url.pathname !== '/' && !url.pathname.startsWith('/assets/') && !url.pathname.startsWith('/icons/') && url.pathname !== '/manifest.webmanifest') return;

  event.respondWith(fetch(request).then((response) => {
    if (!response.ok) return response;
    return caches.open(CACHE_NAME).then((cache) => cache.put(request, response.clone()).then(() => response));
  }).catch(async () => (await caches.match(request)) || Response.error()));
});
