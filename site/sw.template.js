// The Daily Drift · offline service worker (written by the build; edit site/sw.template.js).
// Pages: network first, so a new day always arrives when online; the saved copy when offline.
// Everything else: the saved copy first. A page never saved before falls back to the
// app shell (404.html), which draws any route from the collection it keeps.
const VERSION = 'drift-__VERSION__';
const BASE = '__BASE__';
const SHELL = __SHELL__.map((p) => BASE + p);

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('drift-') && k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); }
      return res;
    }).catch(async () => (await caches.match(req, { ignoreSearch: true })) || (await caches.match(BASE + '/404.html')) || Response.error()));
    return;
  }
  const fresh = url.pathname.endsWith('/data/drift.json');
  e.respondWith(caches.match(req, { ignoreSearch: !fresh }).then((hit) => {
    const net = fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); }
      return res;
    });
    if (fresh) return net.catch(() => hit || Response.error());
    return hit || net;
  }));
});
