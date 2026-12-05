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
