'use strict';
// Notificaciones push (Web Push con VAPID): llegan al celular aunque la app esté cerrada.
// Las claves VAPID se generan una sola vez y se guardan en DATA_DIR/vapid.json.
const fs = require('node:fs');
const path = require('node:path');
const webpush = require('web-push');

// Solo se envía a servicios de push conocidos: evita que alguien registre una URL interna
// y use el servidor para hacer peticiones a la red de la PC (SSRF).
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /(^|\.)push\.services\.mozilla\.com$/, /(^|\.)push\.apple\.com$/, /(^|\.)notify\.windows\.com$/];

function validSubscription(sub) {
  if (!sub || typeof sub !== 'object' || typeof sub.endpoint !== 'string' || sub.endpoint.length > 800) return false;
  let u;
  try { u = new URL(sub.endpoint); } catch { return false; }
  if (u.protocol !== 'https:' || u.port || !PUSH_HOSTS.some((re) => re.test(u.hostname))) return false;
  const k = sub.keys || {};
  return typeof k.p256dh === 'string' && typeof k.auth === 'string' && /^[A-Za-z0-9_-]{40,200}$/.test(k.p256dh) && /^[A-Za-z0-9_-]{10,60}$/.test(k.auth);
}

function loadVapid(dataDir) {
  const file = path.join(dataDir, 'vapid.json');
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* se crean abajo */ }
  const keys = webpush.generateVAPIDKeys();
  fs.writeFileSync(file, JSON.stringify(keys), { mode: 0o600 });
  return keys;
}

/**
 * Envía push con web-push. `sender` permite inyectar uno falso en pruebas.
 * Devuelve { publicKey, send(subscription, payload) → 'ok' | 'gone' | 'error' }.
 */
function createPush({ dataDir, subject, sender } = {}) {
  const keys = sender ? { publicKey: 'test-public-key' } : loadVapid(dataDir);
  if (!sender) webpush.setVapidDetails(subject || 'https://remate.live', keys.publicKey, keys.privateKey);
  const sendFn = sender || ((sub, body) => webpush.sendNotification(sub, body, { TTL: 24 * 60 * 60, urgency: 'normal' }));
  return {
    publicKey: keys.publicKey,
    async send(sub, payload) {
      try {
        await sendFn(sub, JSON.stringify(payload));
        return 'ok';
      } catch (e) {
        // 404/410: la suscripción ya no existe (desinstalaron la app o revocaron el permiso).
        return e && (e.statusCode === 404 || e.statusCode === 410) ? 'gone' : 'error';
      }
    },
  };
}

module.exports = { createPush, validSubscription };
