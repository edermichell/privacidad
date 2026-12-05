'use strict';
// Modo app: el manifiesto permite instalarla sin barras del navegador y todos sus íconos existen.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createApp } = require('../server');

test('modo app: manifiesto instalable, íconos PNG y metas de iPhone', async (t) => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'remate-'));
  const { server } = createApp({ dataDir, rateLimits: false, backups: false });
  await new Promise((r) => server.listen(0, r));
  t.after(() => { server.close(); fs.rmSync(dataDir, { recursive: true, force: true }); });
  const base = `http://127.0.0.1:${server.address().port}`;

  const res = await fetch(`${base}/manifest.webmanifest`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /application\/manifest\+json/);
  const m = await res.json();
  assert.equal(m.display, 'standalone');
  assert.equal(m.id, '/');
  assert.equal(m.scope, '/');
  assert.equal(m.start_url, '/');
  // Chrome pide PNG de 192 y 512; Android recorta el "maskable" en círculo o cuadrado redondeado.
  const png = m.icons.filter((i) => i.type === 'image/png');
  assert.ok(png.some((i) => i.sizes === '192x192' && i.purpose === 'any'));
  assert.ok(png.some((i) => i.sizes === '512x512' && i.purpose === 'any'));
  assert.ok(png.some((i) => i.sizes === '512x512' && i.purpose === 'maskable'));
  const srcs = [...m.icons.map((i) => i.src), ...m.shortcuts.flatMap((s) => s.icons.map((i) => i.src)), '/img/app/apple-touch-icon.png', '/img/app/badge-96.png', '/img/app/favicon-32.png'];
  for (const src of new Set(srcs)) {
    const r = await fetch(base + src);
    assert.equal(r.status, 200, src);
    const buf = Buffer.from(await r.arrayBuffer());
    if (src.endsWith('.png')) {
      assert.equal(buf.subarray(1, 4).toString(), 'PNG', src);
      const [w, h] = [buf.readUInt32BE(16), buf.readUInt32BE(20)];
      const declared = m.icons.find((i) => i.src === src && i.sizes !== 'any');
      if (declared) assert.equal(`${w}x${h}`, declared.sizes, src);
    }
  }
  for (const s of m.shortcuts) assert.match(s.url, /^\/#\//);

  const html = await (await fetch(`${base}/?ir=%2Fpedidos`)).text();
  assert.match(html, /<meta name="apple-mobile-web-app-capable" content="yes">/);
  assert.match(html, /<link rel="apple-touch-icon" href="\/img\/app\/apple-touch-icon.png">/);
  assert.match(html, /viewport-fit=cover/);

  const sw = await (await fetch(`${base}/sw.js`)).text();
  assert.match(sw, /badge-96\.png/);
});

test('miniaturas: se guardan junto a la imagen, las antiguas caen a la original y se validan', async (t) => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'remate-'));
  const { server } = createApp({ dataDir, rateLimits: false, backups: false });
  await new Promise((r) => server.listen(0, r));
  t.after(() => { server.close(); fs.rmSync(dataDir, { recursive: true, force: true }); });
  const base = `http://127.0.0.1:${server.address().port}`;
  let cookie = '';
  const call = async (method, url, body) => {
    const res = await fetch(base + url, { method, headers: { Origin: base, 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const set = res.headers.get('set-cookie'); if (set) cookie = set.split(';')[0];
    return { status: res.status, data: await res.json().catch(() => null) };
  };
  await call('POST', '/api/auth/register', { username: 'fotos', password: 'clave-segura-1' });
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const jpg = `data:image/jpeg;base64,${Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0, 0xff, 0xd9]).toString('base64')}`;
  // Con miniatura: se sirve aparte.
  const up = await call('POST', '/api/uploads', { dataUrl: png, thumb: png });
  assert.equal(up.status, 200);
  const thumbUrl = up.data.url.replace(/\.png$/, '.t.png');
  const r1 = await fetch(base + thumbUrl);
  assert.equal(r1.status, 200);
  assert.match(r1.headers.get('cache-control'), /immutable/);
  // Imagen sin miniatura (antigua): la miniatura entrega la original.
  const old = await call('POST', '/api/uploads', { dataUrl: png });
  const r2 = await fetch(base + old.data.url.replace(/\.png$/, '.t.png'));
  assert.equal(r2.status, 200);
  assert.equal(r2.headers.get('content-type'), 'image/png');
  // Validaciones: mismo formato, tamaño y contenido real.
  assert.equal((await call('POST', '/api/uploads', { dataUrl: png, thumb: jpg })).status, 400);
  assert.equal((await call('POST', '/api/uploads', { dataUrl: png, thumb: 'data:image/png;base64,PGgxPg==' })).status, 400);
  assert.equal((await call('POST', '/api/uploads', { dataUrl: png, thumb: 42 })).status, 400);
  const big = `data:image/png;base64,${Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.alloc(600 * 1024)]).toString('base64')}`;
  assert.equal((await call('POST', '/api/uploads', { dataUrl: png, thumb: big })).status, 413);
  // Nombres que no son de subidas: nada fuera de la carpeta.
  for (const bad of ['/uploads/abc.t.png', `/uploads/${'a'.repeat(24)}.t.t.png`, `/uploads/${'a'.repeat(24)}.t.svg`]) {
    assert.equal((await fetch(base + bad)).status, 404, bad);
  }
});
