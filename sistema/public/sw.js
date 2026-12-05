'use strict';
// Service worker: guarda SOLO los archivos de la interfaz para que la app abra rápido y se pueda instalar.
// Nunca guarda respuestas de /api/ (datos de la empresa).
const CACHE = 'impulso-v3';
const ARCHIVOS = ['/', '/app.js', '/app.css', '/vendor/qrcode.js', '/logo.svg', '/manifest.webmanifest', '/icono-192.png', '/icono-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ARCHIVOS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  // Primero la red (para recibir siempre la versión nueva); si no hay conexión, la copia guardada.
  e.respondWith(fetch(e.request).then((r) => {
    if (r.ok && ARCHIVOS.includes(url.pathname === '/index.html' ? '/' : url.pathname)) { const copia = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copia)); }
    return r;
  }).catch(() => caches.match(e.request).then((r) => r || caches.match('/'))));
});
