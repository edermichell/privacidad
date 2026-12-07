/* Remate Live: permite instalar la app y abrirla sin conexión (solo la interfaz; los datos siempre vienen del servidor). */
const CACHE = 'remate-shell-v3';
const SHELL = ['/', '/app.js', '/styles.css', '/theme.js', '/icon.svg', '/manifest.webmanifest', '/img/app/icon-192.png', '/img/app/badge-96.png'];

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
  // Archivos con versión (?v=…) nunca cambian: se sirven de la copia local al instante (carga inmediata).
  if (url.searchParams.has('v') && /\.(js|css|svg|png|jpg|webp|woff2?)$/.test(url.pathname)) {
    e.respondWith(caches.open(CACHE).then((c) => c.match(req).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok && res.type === 'basic') {
        const copy = res.clone();
        // Se borran las versiones anteriores del mismo archivo para no llenar el almacenamiento.
        c.keys().then((keys) => Promise.all(keys.filter((k) => { const u = new URL(k.url); return u.pathname === url.pathname && u.search !== url.search; }).map((k) => c.delete(k))))
          .then(() => c.put(req, copy));
      }
      return res;
    }))));
    return;
  }
  // Lo demás: red primero (siempre la versión más nueva); la copia local solo se usa sin conexión.
  e.respondWith(fetch(req).then((res) => {
    if (res.ok && res.type === 'basic' && !url.pathname.startsWith('/uploads/')) {
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put(req, copy));
    }
    return res;
  }).catch(() => caches.match(req).then((hit) => hit || (req.mode === 'navigate' ? caches.match('/') : undefined))));
});

// ── Notificaciones push: llegan aunque la app esté cerrada ──
self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = { body: event.data && event.data.text() }; }
  const title = data.title || 'Remate Live';
  event.waitUntil(self.registration.showNotification(title, {
    body: data.body || '',
    // Android no muestra íconos SVG en notificaciones: PNG a color + silueta blanca para la barra de estado.
    icon: '/img/app/icon-192.png',
    badge: '/img/app/badge-96.png',
    data: { link: typeof data.link === 'string' && data.link.startsWith('#/') ? data.link : '#/notificaciones' },
    tag: data.tag || undefined,
  }));
});
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = `${self.location.origin}/${(event.notification.data && event.notification.data.link) || '#/notificaciones'}`;
  event.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const w of wins) {
      if (new URL(w.url).origin === self.location.origin) { await w.focus(); w.navigate(url).catch(() => {}); return; }
    }
    await self.clients.openWindow(url);
  })());
});
