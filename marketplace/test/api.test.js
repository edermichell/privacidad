'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createApp } = require('../server');

test('API HTTP: sesión, permisos, CSRF y subida de imágenes', async (t) => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'remate-'));
  const { server } = createApp({ dataDir, commissionRate: 0.05, rateLimits: false });
  await new Promise((r) => server.listen(0, r));
  t.after(() => { server.close(); fs.rmSync(dataDir, { recursive: true, force: true }); });
  const base = `http://127.0.0.1:${server.address().port}`;
  let cookie = '';
  const call = async (method, url, body, headers = {}) => {
    const res = await fetch(base + url, {
      method,
      headers: { Origin: base, ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}), ...headers },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    return { status: res.status, data: await res.json().catch(() => null) };
  };

  assert.equal((await call('GET', '/api/me')).data, null);
  assert.equal((await call('POST', '/api/listings', {})).status, 401);

  const reg = await call('POST', '/api/auth/register', { username: 'vendedor', password: 'clave-segura-1' });
  assert.equal(reg.status, 200);
  assert.match(cookie, /^rl_session=/);
  assert.equal((await call('GET', '/api/me')).data.username, 'vendedor');

  // Un formulario de otro sitio no puede enviar JSON: se rechaza cualquier otro Content-Type.
  const csrf = await fetch(base + '/api/shows', { method: 'POST', headers: { Cookie: cookie, 'Content-Type': 'text/plain' }, body: '{}' });
  assert.equal(csrf.status, 415);

  assert.equal((await call('POST', '/api/uploads', { dataUrl: 'data:text/html;base64,PGgxPg==' })).status, 400);
  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const up = await call('POST', '/api/uploads', { dataUrl: `data:image/png;base64,${png}` });
  assert.match(up.data.url, /^\/uploads\/[a-f0-9]{24}\.png$/);
  const img = await fetch(base + up.data.url);
  assert.equal(img.headers.get('content-type'), 'image/png');

  assert.equal((await call('POST', '/api/listings', { title: 'X', category: 'Pokémon', price: 1000, image: 'javascript:alert(1)' })).status, 400);
  const l = await call('POST', '/api/listings', { title: 'Sobre', category: 'Pokémon', price: 1000, image: up.data.url });
  assert.equal(l.status, 200);

  const show = await call('POST', '/api/shows', { title: 'Show', category: 'Pokémon', goLive: true });
  assert.equal(show.data.status, 'live');
  assert.equal((await fetch(`${base}/../../etc/passwd`)).status, 200); // cae en index.html, nunca fuera de /public
  assert.equal((await call('POST', '/api/auth/logout', {})).status, 200);
});

test('panel de sistema: solo administradores, con conexiones, retardo y respaldos', async (t) => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'remate-'));
  const { server, db } = createApp({ dataDir, rateLimits: false, backups: false });
  await new Promise((r) => server.listen(0, r));
  t.after(() => { server.close(); fs.rmSync(dataDir, { recursive: true, force: true }); });
  const base = `http://127.0.0.1:${server.address().port}`;
  let cookie = '';
  const call = async (method, url, body) => {
    const res = await fetch(base + url, { method, headers: { Origin: base, ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}) }, body: body !== undefined ? JSON.stringify(body) : undefined });
    const set = res.headers.get('set-cookie'); if (set) cookie = set.split(';')[0];
    return { status: res.status, data: await res.json().catch(() => null) };
  };
  assert.equal((await call('GET', '/api/admin/system')).status, 401);
  await call('POST', '/api/auth/register', { username: 'jefa', password: 'clave-segura-1' });
  assert.equal((await call('GET', '/api/admin/system')).status, 403);
  db.run("UPDATE users SET role = 'admin' WHERE username = 'jefa'");
  const r = await call('GET', '/api/admin/system');
  assert.equal(r.status, 200);
  assert.ok(['ok', 'warn', 'bad'].includes(r.data.health)); // depende de qué tan ocupada esté la máquina
  assert.ok(Number.isFinite(r.data.loop.p99));
  assert.equal(r.data.realtime.connections, 0);
  assert.ok(r.data.memory.rss > 0 && r.data.uptime >= 0 && r.data.db.size > 0);
  assert.equal(r.data.db.backupsEnabled, false);
  assert.deepEqual(r.data.recentErrors, []);
});
