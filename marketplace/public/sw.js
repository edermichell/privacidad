/* Remate Live: permite instalar la app y abrirla sin conexión (solo la interfaz; los datos siempre vienen del servidor). */
const CACHE = 'remate-shell-v1';
const SHELL = ['/', '/app.js', '/styles.css', '/icon.svg', '/manifest.webmanifest'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  // Nunca se guardan respuestas de la API, pagos, el tiempo real ni otros sitios.
  if (req.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/') || url.pathname === '/ws') return;
  // Red primero (siempre la versión más nueva); la copia local solo se usa sin conexión.
  e.respondWith(fetch(req).then((res) => {
    if (res.ok && res.type === 'basic' && !url.pathname.startsWith('/uploads/')) {
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put(req, copy));
    }
    return res;
  }).catch(() => caches.match(req).then((hit) => hit || (req.mode === 'navigate' ? caches.match('/') : undefined))));
});
