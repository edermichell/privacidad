'use strict';
// Estadísticas del vendedor, importación desde CSV, duplicar publicaciones y enlaces con vista previa.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { open } = require('../src/db');
const { createMarket } = require('../src/market');
const { nullHub } = require('../src/realtime');
const { createApp } = require('../server');

const PW = 'Clave-Fuerte-2026!';
const address = { name: 'Ana', street: 'Calle 1', city: 'CDMX', state: 'CDMX', zip: '01000', phone: '5512345678' };

function setup() {
  const db = open(':memory:');
  let viewersCb = null;
  let viewers = 0;
  const hub = { ...nullHub(), viewers: () => viewers, onViewersChange(fn) { viewersCb = fn; } };
  const market = createMarket({ db, hub });
  const seller = market.register({ username: 'tienda', password: PW }).user;
  const ana = market.register({ username: 'ana', password: PW }).user;
  const beto = market.register({ username: 'beto', password: PW }).user;
  return { db, market, seller, ana, beto, setViewers: (showId, n) => { viewers = n; viewersCb(showId); } };
}

test('estadísticas: ventas, compradores que repiten, vistas, origen y pico de espectadores', async (t) => {
  const s = setup();
  t.after(() => s.market.stop());
  const show = s.market.createShow(s.seller.id, { title: 'Show', category: 'Pokémon', goLive: true });
  s.setViewers(show.id, 12);
  s.setViewers(show.id, 7); // el pico se conserva
  const l = s.market.createListing(s.seller.id, { title: 'Sobre', category: 'Pokémon', price: 20000, quantity: 10 });
  s.market.getListing(l.id, s.ana.id);
  s.market.getListing(l.id, s.ana.id); // la misma persona en 30 min no cuenta dos veces
  s.market.getListing(l.id, s.beto.id);
  s.market.getListing(l.id, s.seller.id); // las del vendedor no cuentan
  for (const [u, q] of [[s.ana, 1], [s.ana, 2], [s.beto, 1]]) {
    const o = s.market.buyNow(u.id, l.id, { quantity: q, showId: show.id });
    await s.market.checkout(u.id, { orderIds: [o.id], fulfillment: 'ship', address });
  }
  s.market.follow(s.ana.id, s.seller.id, true);
  const a = s.market.sellerAnalytics(s.seller.id, { days: 7 });
  assert.equal(a.days, 7);
  assert.equal(a.totals.orders, 3);
  assert.equal(a.totals.items, 4);
  assert.equal(a.totals.revenue, 80000);
  assert.equal(a.totals.buyers, 2);
  assert.equal(a.totals.repeatBuyers, 1);
  assert.equal(a.totals.views, 2);
  assert.equal(a.totals.newFollowers, 1);
  assert.equal(a.byDay.length, 7);
  assert.equal(a.byDay.reduce((x, d) => x + d.amount, 0), 80000);
  assert.deepEqual(a.bySource.map((x) => x.source), ['buy_now']);
  assert.equal(a.topListings[0].views, 2);
  assert.equal(a.shows[0].peakViewers, 12);
  assert.equal(a.shows[0].revenue, 80000);
  assert.equal(s.market.sellerAnalytics(s.seller.id, { days: 999 }).days, 30); // valores raros → 30
});

test('importar CSV: vista previa, errores por fila y alta en bloque', (t) => {
  const s = setup();
  t.after(() => s.market.stop());
  const csv = [
    'Título;Categoría;Condición;Precio;Cantidad;Descripción;compra_directa',
    'Charizard ex SIR;Pokémon;Nuevo;"1,250.50";2;"Carta con ""funda""; en perfecto estado";si',
    'Sin precio;Pokémon;Nuevo;;1;;si',
    'Categoría mala;Tazos;Nuevo;100;1;;si',
    'Sobre sellado;pokemon;sellado;180;10;;no',
  ].join('\r\n');
  const prev = s.market.importListings(s.seller.id, { csv, dryRun: true });
  assert.equal(prev.valid, 2);
  assert.deepEqual(prev.errors.map((e) => e.row), [3, 4]);
  assert.match(prev.errors[1].error, /Tazos/);
  assert.equal(s.market.listListings({ sellerId: s.seller.id }).length, 0); // la vista previa no crea nada
  const r = s.market.importListings(s.seller.id, { csv });
  assert.equal(r.created, 2);
  const mine = s.market.listListings({ mine: s.seller.id });
  const cz = mine.find((x) => x.title === 'Charizard ex SIR');
  assert.equal(cz.price, 125050);
  assert.equal(cz.quantity, 2);
  assert.equal(cz.description, 'Carta con "funda"; en perfecto estado');
  const sobre = mine.find((x) => x.title === 'Sobre sellado');
  assert.equal(sobre.category, 'Pokémon');
  assert.equal(sobre.condition, 'Sellado');
  assert.equal(sobre.allowBuyNow, false);
  assert.throws(() => s.market.importListings(s.seller.id, { csv: 'nombre,stock\nx,1' }), /titulo/);
  assert.throws(() => s.market.importListings(s.seller.id, { csv: `titulo,precio\n${'x,1\n'.repeat(301)}` }), /300/);
});

test('duplicar publicación: copia datos y fotos, solo del dueño', (t) => {
  const s = setup();
  t.after(() => s.market.stop());
  const l = s.market.createListing(s.seller.id, { title: 'Holo', category: 'Pokémon', price: 5000, quantity: 1, images: ['/uploads/aaaaaaaaaaaaaaaaaaaaaaaa.jpg'] });
  const d = s.market.duplicateListing(s.seller.id, l.id);
  assert.notEqual(d.id, l.id);
  assert.equal(d.title, 'Holo');
  assert.deepEqual(d.images, ['/uploads/aaaaaaaaaaaaaaaaaaaaaaaa.jpg']);
  assert.throws(() => s.market.duplicateListing(s.ana.id, l.id), { status: 403 });
});

test('enlaces para compartir: vista previa con Open Graph, sin scripts y con datos escapados', async (t) => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'remate-share-'));
  const { server, market } = createApp({ dataDir, rateLimits: false, backups: false, publicUrl: 'https://remate.test' });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => { server.close(); fs.rmSync(dataDir, { recursive: true, force: true }); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const u = market.register({ username: 'tienda', password: PW }).user;
  const l = market.createListing(u.id, { title: 'Carta "rara" <script>alert(1)</script>', category: 'Pokémon', price: 99900, image: '/uploads/bbbbbbbbbbbbbbbbbbbbbbbb.jpg' });
  const res = await fetch(`${base}/a/${l.id}`);
  assert.equal(res.status, 200);
  const html = await res.text();
  assert.ok(html.includes('og:title" content="Carta &quot;rara&quot; &lt;script&gt;alert(1)&lt;/script&gt; · $999.00"'));
  assert.ok(html.includes('og:image" content="https://remate.test/uploads/bbbbbbbbbbbbbbbbbbbbbbbb.jpg"'));
  assert.ok(html.includes(`http-equiv="refresh" content="0;url=https://remate.test/#/p/${l.id}"`));
  assert.ok(!/<script/i.test(html));
  const store = await (await fetch(`${base}/t/tienda?invita=1`)).text();
  assert.ok(store.includes('#/entrar?ref=tienda'));
  assert.ok(store.includes('og-default.jpg')); // sin portada: imagen de la marca
  assert.equal((await fetch(`${base}/s/99999`)).status, 404);
  assert.equal((await fetch(`${base}/a/..%2F..%2Fetc`)).status, 200); // no coincide: cae en la app, nunca fuera de /public
});
