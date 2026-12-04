'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { WebSocket } = require('ws');
const { open } = require('../src/db');
const { createMarket } = require('../src/market');
const { nullHub } = require('../src/realtime');
const { createApp, configFromEnv, stripJpegMetadata } = require('../server');
const { sniffImage, sha256, clientIp } = require('../src/security');

test('IP del cliente detrás de un proxy: no se puede falsificar con X-Forwarded-For', () => {
  const req = (xff) => ({ headers: xff ? { 'x-forwarded-for': xff } : {}, socket: { remoteAddress: '127.0.0.1' } });
  // El atacante manda "1.1.1.1"; el proxy agrega la IP real al final.
  assert.equal(clientIp(req('1.1.1.1, 203.0.113.7'), true), '203.0.113.7');
  assert.equal(clientIp(req('203.0.113.7'), true), '203.0.113.7');
  assert.equal(clientIp(req('1.1.1.1'), false), '127.0.0.1'); // sin proxy de confianza se ignora la cabecera
});

function setup() {
  let clock = 1_800_000_000_000;
  const db = open(':memory:');
  const market = createMarket({ db, hub: nullHub(), now: () => clock });
  const mk = (u) => market.register({ username: u, password: 'clave-segura-1' }).user;
  return { db, market, seller: mk('tienda'), ana: mk('ana'), beto: mk('beto'), tick: (ms) => { clock += ms; } };
}

test('contraseñas débiles, bloqueo por intentos fallidos y sesiones con hash', (t) => {
  const s = setup();
  t.after(() => s.market.stop());
  assert.throws(() => s.market.register({ username: 'pepe', password: 'password123' }), /fácil de adivinar/);
  assert.throws(() => s.market.register({ username: 'pepe', password: 'pepe2024!!' }), /fácil de adivinar/);

  for (let i = 0; i < 3; i++) assert.throws(() => s.market.login({ username: 'ana', password: 'incorrecta' }), /incorrectos/);
  assert.throws(() => s.market.login({ username: 'ana', password: 'clave-segura-1' }), /Demasiados intentos/);
  s.tick(16 * 60 * 1000);
  const { token } = s.market.login({ username: 'ana', password: 'clave-segura-1' });
  // En la base solo se guarda el hash del token.
  assert.equal(s.db.get('SELECT COUNT(*) n FROM sessions WHERE token = ?', token).n, 0);
  assert.equal(s.db.get('SELECT COUNT(*) n FROM sessions WHERE token = ?', sha256(token)).n, 1);
  assert.equal(s.market.userByToken(token).username, 'ana');

  const other = s.market.login({ username: 'ana', password: 'clave-segura-1' }).token;
  s.market.changePassword(s.ana.id, { current: 'clave-segura-1', next: 'otra-clave-nueva' }, token);
  assert.equal(s.market.userByToken(other), null); // se cierran las demás sesiones
  assert.equal(s.market.userByToken(token).username, 'ana');
  s.tick(31 * 24 * 60 * 60 * 1000);
  assert.equal(s.market.userByToken(token), null); // expiración
});

test('compradores morosos: bloqueo de pujas, cancelación automática y faltas', (t) => {
  const s = setup();
  t.after(() => s.market.stop());
  const l = s.market.createListing(s.seller.id, { title: 'Carta', category: 'Pokémon', price: 10000, quantity: 5 });
  const o = s.market.buyNow(s.ana.id, l.id);
  s.tick(49 * 60 * 60 * 1000);
  assert.throws(() => s.market.buyNow(s.ana.id, l.id), /sin pagar/);
  s.tick(24 * 60 * 60 * 1000);
  assert.equal(s.market.cancelUnpaid(), 1);
  assert.equal(s.market.buyerOrders(s.ana.id)[0].status, 'cancelled');
  assert.equal(s.market.getListing(l.id).listing.quantity, 5);
  assert.equal(s.market.me(s.ana.id).strikes, 1);
  s.db.run('UPDATE users SET strikes = 3 WHERE id = ?', s.ana.id);
  assert.throws(() => s.market.buyNow(s.ana.id, l.id), /no puede pujar ni comprar/);
  assert.ok(o.id);
});

test('bloqueos del vendedor, reportes y suspensión por administrador', (t) => {
  const s = setup();
  t.after(() => s.market.stop());
  const show = s.market.createShow(s.seller.id, { title: 'Show', category: 'Pokémon', goLive: true });
  s.market.banUser(s.seller.id, s.ana.id);
  assert.throws(() => s.market.chat(s.ana.id, show.id, 'hola'), /te bloqueó/);
  const l = s.market.createListing(s.seller.id, { title: 'Carta', category: 'Pokémon', price: 10000 });
  assert.throws(() => s.market.buyNow(s.ana.id, l.id), /te bloqueó/);

  s.market.report(s.beto.id, { targetType: 'show', targetId: show.id, reason: 'Vende falsificaciones' });
  assert.throws(() => s.market.adminReports(s.beto.id), /Solo administradores/);
  s.db.run("UPDATE users SET role = 'admin' WHERE id = ?", s.beto.id);
  const [r] = s.market.adminReports(s.beto.id);
  assert.equal(r.target.userId, s.seller.id);
  const { token } = s.market.login({ username: 'tienda', password: 'clave-segura-1' });
  s.market.suspendUser(s.beto.id, s.seller.id, true);
  assert.equal(s.market.userByToken(token), null);
  assert.equal(s.market.getShow(show.id).show.status, 'ended');
  assert.throws(() => s.market.login({ username: 'tienda', password: 'clave-segura-1' }), /suspendida/);
  assert.ok(s.market.adminAudit(s.beto.id).some((a) => a.action === 'suspend'));
});

test('imágenes: se valida el contenido real y se elimina el EXIF (GPS) de los JPEG', () => {
  assert.equal(sniffImage(Buffer.from('<html><script>alert(1)</script>')), null);
  assert.equal(sniffImage(Buffer.from([0xff, 0xd8, 0xff, 0xe0])), 'image/jpeg');
  const app1 = Buffer.concat([Buffer.from([0xff, 0xe1, 0x00, 0x0b]), Buffer.from('Exif\0\0GPS')]);
  const app0 = Buffer.from([0xff, 0xe0, 0x00, 0x04, 0x4a, 0x46]);
  const sos = Buffer.from([0xff, 0xda, 0x00, 0x02, 0x01, 0x02, 0xff, 0xd9]);
  const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8]), app1, app0, sos]);
  const clean = stripJpegMetadata(jpeg);
  assert.equal(clean.includes(Buffer.from('GPS')), false);
  assert.deepEqual(clean, Buffer.concat([Buffer.from([0xff, 0xd8]), app0, sos]));
});

test('configuración: producción exige HTTPS, Stripe y secreto de webhook', () => {
  assert.throws(() => configFromEnv({ NODE_ENV: 'production', PUBLIC_URL: 'http://x.mx' }), /https/);
  // Sin claves de Stripe en producción: prelanzamiento con pagos desactivados (nunca simulados).
  const pre = configFromEnv({ NODE_ENV: 'production', PUBLIC_URL: 'https://x.mx' });
  assert.equal(pre.payments.name, 'disabled');
  assert.equal(pre.requireSellerPayouts, false);
  assert.throws(() => configFromEnv({ NODE_ENV: 'production', PUBLIC_URL: 'https://x.mx', STRIPE_SECRET_KEY: 'sk_live_abc' }), /STRIPE_PUBLISHABLE_KEY/);
  assert.throws(() => configFromEnv({ PUBLIC_URL: 'https://x.mx', STRIPE_SECRET_KEY: 'sk_live_abc', STRIPE_PUBLISHABLE_KEY: 'pk_test_abc' }), /ambas/);
  assert.throws(() => configFromEnv({ NODE_ENV: 'production', PUBLIC_URL: 'https://x.mx', STRIPE_SECRET_KEY: 'sk_live_abc', STRIPE_PUBLISHABLE_KEY: 'pk_live_abc' }), /STRIPE_WEBHOOK_SECRET/);
  assert.throws(() => configFromEnv({ PUBLIC_URL: 'https://x.mx', STRIPE_SECRET_KEY: 'pk_test_abc' }), /clave secreta/);
  const cfg = configFromEnv({ NODE_ENV: 'production', PUBLIC_URL: 'https://x.mx', STRIPE_SECRET_KEY: 'sk_live_abc', STRIPE_PUBLISHABLE_KEY: 'pk_live_abc', STRIPE_WEBHOOK_SECRET: 'whsec_1' });
  assert.equal(cfg.stripePublishableKey, 'pk_live_abc');
  assert.equal(cfg.payments.name, 'stripe');
  assert.equal(cfg.secureCookies, true);
  assert.equal(cfg.requireSellerPayouts, true);
});

test('HTTP: origen ajeno, WebSocket entre sitios, cabeceras y límites de tasa', async (t) => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'remate-sec-'));
  const { server } = createApp({ dataDir, publicUrl: 'https://remate.test' });
  await new Promise((r) => server.listen(0, r));
  t.after(() => { server.close(); fs.rmSync(dataDir, { recursive: true, force: true }); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = (url, body, origin) => fetch(base + url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(origin ? { Origin: origin } : {}) }, body: JSON.stringify(body) });

  assert.equal((await post('/api/auth/login', { username: 'x', password: 'y' }, 'https://malicioso.example')).status, 403);
  const home = await fetch(base + '/');
  const csp = home.headers.get('content-security-policy');
  assert.match(csp, /frame-ancestors 'none'/);
  assert.match(csp, /script-src 'self' https:\/\/js\.stripe\.com/);
  assert.match(csp, /frame-src [^;]*https:\/\/hooks\.stripe\.com/);
  assert.match(csp, /connect-src [^;]*https:\/\/api\.stripe\.com/);
  assert.equal(home.headers.get('x-frame-options'), 'DENY');

  const statuses = [];
  for (let i = 0; i < 22; i++) statuses.push((await post('/api/auth/login', { username: 'x', password: 'y' }, 'https://remate.test')).status);
  assert.ok(statuses.includes(429), 'el login debe limitarse por IP');

  const wsResult = (origin) => new Promise((resolve) => {
    const ws = new WebSocket(`ws://127.0.0.1:${server.address().port}/ws`, { headers: { Origin: origin } });
    ws.on('open', () => { ws.close(); resolve('open'); });
    ws.on('error', () => resolve('rejected'));
  });
  assert.equal(await wsResult('https://malicioso.example'), 'rejected');
  assert.equal(await wsResult('https://remate.test'), 'open');
});

test('dominio propio: EXTRA_ORIGINS mantiene funcionando el link anterior y nada más', async (t) => {
  assert.throws(() => configFromEnv({ NODE_ENV: 'production', PUBLIC_URL: 'https://x.mx', EXTRA_ORIGINS: 'http://viejo.mx' }), /https/);
  assert.throws(() => configFromEnv({ PUBLIC_URL: 'https://x.mx', EXTRA_ORIGINS: 'no es url' }), /EXTRA_ORIGINS/);
  const cfg = configFromEnv({ PUBLIC_URL: 'https://remate.nuevo.org', EXTRA_ORIGINS: 'https://server.tail.ts.net:8443/, https://otro.mx' });
  assert.deepEqual(cfg.extraOrigins, ['https://server.tail.ts.net:8443', 'https://otro.mx']);
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'remate-dom-'));
  const { server } = createApp({ dataDir, publicUrl: cfg.publicUrl, extraOrigins: cfg.extraOrigins, rateLimits: false, backups: false });
  await new Promise((r) => server.listen(0, r));
  t.after(() => { server.close(); fs.rmSync(dataDir, { recursive: true, force: true }); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = (origin) => fetch(base + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: origin }, body: JSON.stringify({ username: 'x', password: 'y' }) });
  assert.notEqual((await post('https://remate.nuevo.org')).status, 403);
  assert.notEqual((await post('https://server.tail.ts.net:8443')).status, 403);
  assert.equal((await post('https://malicioso.example')).status, 403);
});

test('contraseñas filtradas: se rechazan al registrarse y al cambiarla; sin servicio no se bloquea', async (t) => {
  const { createBreachCheck } = require('../src/breach');
  assert.equal(await createBreachCheck({ fetchImpl: async () => { throw new Error('sin red'); } })('Clave-Fuerte-2026!'), 0);
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'remate-pwn-'));
  const leaked = new Set(['Contrasena-Filtrada-1']);
  const { server } = createApp({ dataDir, rateLimits: false, backups: false, breachCheck: async (p) => (leaked.has(p) ? 3861493 : 0) });
  await new Promise((r) => server.listen(0, r));
  t.after(() => { server.close(); fs.rmSync(dataDir, { recursive: true, force: true }); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = (url, body, cookie) => fetch(base + url, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: base, ...(cookie ? { Cookie: cookie } : {}) }, body: JSON.stringify(body) });
  const bad = await post('/api/auth/register', { username: 'pepe', password: 'Contrasena-Filtrada-1' });
  assert.equal(bad.status, 400);
  const j = await bad.json();
  assert.equal(j.code, 'breached_password');
  assert.match(j.error, /filtraciones/);
  const ok = await post('/api/auth/register', { username: 'pepe', password: 'Clave-Fuerte-2026!' });
  assert.equal(ok.status, 200);
  const cookie = ok.headers.get('set-cookie').split(';')[0];
  const ch = await post('/api/me/password', { current: 'Clave-Fuerte-2026!', next: 'Contrasena-Filtrada-1' }, cookie);
  assert.equal(ch.status, 400);
});

test('captcha en la API: registro exige resolverlo, trampa para bots y login tras un fallo', async (t) => {
  const { solve } = require('../src/captcha');
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'remate-cap-'));
  const { server } = createApp({ dataDir, rateLimits: false, backups: false, captcha: true });
  await new Promise((r) => server.listen(0, r));
  t.after(() => { server.close(); fs.rmSync(dataDir, { recursive: true, force: true }); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = (url, body) => fetch(base + url, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: base }, body: JSON.stringify(body) });
  const solved = async () => { const c = await (await fetch(base + '/api/captcha')).json(); return { ...c, number: solve(c) }; };
  const user = { username: 'robotin', password: 'Clave-Fuerte-2026!' };
  const r1 = await post('/api/auth/register', user);
  assert.equal(r1.status, 428);
  assert.equal((await r1.json()).code, 'captcha_required');
  assert.equal((await post('/api/auth/register', { ...user, website: 'http://spam', captcha: await solved() })).status, 400);
  const cap = await solved();
  assert.equal((await post('/api/auth/register', { ...user, captcha: cap })).status, 200);
  assert.equal((await post('/api/auth/register', { ...user, username: 'robotin2', captcha: cap })).status, 428); // reusar la solución no sirve
  // Login: primer intento sin captcha; tras fallar, lo exige
  assert.equal((await post('/api/auth/login', { username: 'robotin', password: 'mala' })).status, 401);
  assert.equal((await post('/api/auth/login', user)).status, 428);
  assert.equal((await post('/api/auth/login', { ...user, captcha: await solved() })).status, 200);
});
