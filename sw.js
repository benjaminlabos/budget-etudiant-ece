const release = 9;
const version = `budget-etudiant-app-v${release}`;
const indexUrl = new URL('./index.html', self.registration.scope).href;
// Cache the index and its matching, versioned assets as one release.
const resources = [
  indexUrl,
  `./style.css?v=${release}`,
  `./budget.js?v=${release}`,
  `./database.js?v=${release}`,
  `./app.js?v=${release}`,
  './manifest.webmanifest',
  './icon-192.png',
  './icon-512.png',
];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(version);
    const requests = resources.map(path => new Request(new URL(path, self.registration.scope), { cache: 'reload' }));
    await cache.addAll(requests);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith('budget-etudiant-app-') && key !== version).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET' || !request.url.startsWith(self.registration.scope)) return;
  event.respondWith((async () => {
    const cache = await caches.open(version);
    const cacheKey = request.mode === 'navigate' ? indexUrl : request;
    return (await cache.match(cacheKey)) || fetch(request);
  })());
});
