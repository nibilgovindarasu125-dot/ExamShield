const CACHE = 'examshield-pages-v4';
const SHELL = [
  new URL('./', self.location).href,
  new URL('./index.html', self.location).href,
  new URL('./student.html', self.location).href,
  new URL('./teacher.html', self.location).href,
  new URL('./mock-api.js', self.location).href,
  new URL('./public/static/app.css', self.location).href,
  new URL('./public/static/qrcode.min.js', self.location).href,
  new URL('./public/static/student.js', self.location).href
];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(
    keys.filter(key => key !== CACHE).map(key => caches.delete(key))
  )).then(() => self.clients.claim()));
});

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET' || new URL(event.request.url).origin !== self.location.origin) return;
  event.respondWith(caches.match(event.request).then(cached => {
    if (cached) return cached;
    return fetch(event.request).then(response => {
      if (response.ok) caches.open(CACHE).then(cache => cache.put(event.request, response.clone()));
      return response;
    });
  }));
});
