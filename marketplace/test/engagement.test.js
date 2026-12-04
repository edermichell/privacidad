'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { open } = require('../src/db');
const { createMarket } = require('../src/market');

function setup() {
  let clock = 1_800_000_000_000;
  const events = [];
  const hub = { toShow: (id, m) => events.push(m), toUser() {}, viewers: () => 0, onViewersChange() {}, handleUpgrade() {}, close() {} };
  const db = open(':memory:');
  const market = createMarket({ db, hub, now: () => clock });
  const mk = (u, ref) => market.register({ username: u, password: 'clave-segura-1', ref }).user;
  const seller = mk('tienda');
  const s = { db, market, events, seller, ana: mk('ana'), beto: mk('beto', 'tienda'), tick: (ms) => { clock += ms; } };
  s.show = market.createShow(seller.id, { title: 'Show', category: 'Pokémon', goLive: true });
  return s;
}

test('galería de fotos: hasta 6, la primera es la portada', (t) => {
  const s = setup();
  t.after(() => s.market.stop());
  const imgs = ['/demo/a.svg', '/demo/b.svg', '/demo/c.svg'];
  const l = s.market.createListing(s.seller.id, { title: 'Carta', category: 'Pokémon', price: 10000, images: imgs });
  assert.deepEqual(l.images, imgs);
  assert.equal(l.image, '/demo/a.svg');
  assert.throws(() => s.market.createListing(s.seller.id, { title: 'X', category: 'Pokémon', price: 10000, images: Array(7).fill('/demo/a.svg') }), /Máximo 6/);
  assert.throws(() => s.market.createListing(s.seller.id, { title: 'X', category: 'Pokémon', price: 10000, images: ['https://malo.com/x.png'] }), /imagen inválida/);
  const u = s.market.updateListing(s.seller.id, l.id, { images: ['/demo/c.svg'] });
  assert.equal(u.image, '/demo/c.svg');
  // Compatibilidad: publicaciones con una sola imagen
  const old = s.market.createListing(s.seller.id, { title: 'Y', category: 'Pokémon', price: 10000, image: '/demo/z.svg' });
  assert.deepEqual(old.images, ['/demo/z.svg']);
});

test('favoritos y portada de la tienda', (t) => {
  const s = setup();
  t.after(() => s.market.stop());
  const l = s.market.createListing(s.seller.id, { title: 'Carta', category: 'Pokémon', price: 10000 });
  assert.equal(s.market.setFavorite(s.ana.id, l.id, true).favorites, 1);
  assert.equal(s.market.getListing(l.id, s.ana.id).favorited, true);
  assert.equal(s.market.listFavorites(s.ana.id)[0].id, l.id);
  s.market.setFavorite(s.ana.id, l.id, false);
  assert.equal(s.market.listFavorites(s.ana.id).length, 0);
  s.market.updateMe(s.seller.id, { banner: '/demo/show-cartas.svg' });
  assert.equal(s.market.profile('tienda').banner, '/demo/show-cartas.svg');
  assert.throws(() => s.market.updateMe(s.seller.id, { banner: 'javascript:alert(1)' }), /imagen inválida/);
});

test('comprador referido por el vendedor: 0 % de comisión solo con ese vendedor', (t) => {
  const s = setup();
  t.after(() => s.market.stop());
  const l = s.market.createListing(s.seller.id, { title: 'Carta', category: 'Pokémon', price: 10000, quantity: 5 });
  const referred = s.market.buyNow(s.beto.id, l.id);
  const normal = s.market.buyNow(s.ana.id, l.id);
  assert.equal(referred.commission, 0);
  assert.equal(normal.commission, 500);
  const d = s.market.dashboard(s.seller.id);
  assert.equal(d.referral.buyers, 1);
  // Otro vendedor sí cobra comisión al mismo comprador
  const otro = s.market.register({ username: 'otra_tienda', password: 'clave-segura-1' }).user;
  const l2 = s.market.createListing(otro.id, { title: 'Funko', category: 'Funko', price: 20000 });
  assert.equal(s.market.buyNow(s.beto.id, l2.id).commission, 1000);
});

test('oferta relámpago: precio especial, unidades limitadas y cierre automático', (t) => {
  const s = setup();
  t.after(() => s.market.stop());
  const l = s.market.createListing(s.seller.id, { title: 'Booster', category: 'Pokémon', price: 45000, quantity: 5 });
  assert.throws(() => s.market.startFlash(s.ana.id, s.show.id, { listingId: l.id, price: 30000 }), /no es tuya/);
  assert.throws(() => s.market.startFlash(s.seller.id, s.show.id, { listingId: l.id, price: 30000, quantity: 9 }), /Solo tienes 5/);
  const f = s.market.startFlash(s.seller.id, s.show.id, { listingId: l.id, price: 30000, quantity: 2, duration: 60 });
  assert.equal(f.originalPrice, 45000);
  assert.throws(() => s.market.startFlash(s.seller.id, s.show.id, { listingId: l.id, price: 30000 }), /Ya hay una oferta/);
  assert.equal(s.market.getShow(s.show.id).flash.id, f.id);

  assert.throws(() => s.market.buyFlash(s.seller.id, f.id), /propia/);
  const o = s.market.buyFlash(s.ana.id, f.id);
  assert.equal(o.price, 30000);
  s.market.buyFlash(s.beto.id, f.id);
  assert.throws(() => s.market.buyFlash(s.ana.id, f.id), /terminó|agotó/); // se agotó y se cerró
  assert.equal(s.market.getListing(l.id).listing.quantity, 3);
  assert.ok(s.events.some((e) => e.type === 'flash' && e.flash.status === 'ended'));

  const f2 = s.market.startFlash(s.seller.id, s.show.id, { listingId: l.id, price: 40000, duration: 10 });
  s.tick(11_000);
  assert.throws(() => s.market.buyFlash(s.ana.id, f2.id), /terminó/);
});

test('reacciones en vivo: solo emojis permitidos, con límite y agrupadas', async (t) => {
  const s = setup();
  t.after(() => s.market.stop());
  s.market.react(s.ana.id, s.show.id, '🔥');
  s.market.react(s.beto.id, s.show.id, '🔥');
  s.market.react(s.beto.id, s.show.id, '👏');
  await new Promise((r) => setTimeout(r, 320));
  const batches = s.events.filter((e) => e.type === 'reactions');
  assert.equal(batches.length, 1); // tres reacciones, un solo mensaje
  assert.deepEqual(batches[0].counts, { '🔥': 2, '👏': 1 });
  assert.throws(() => s.market.react(s.ana.id, s.show.id, '<img>'), /inválida/);
  for (let i = 0; i < 5; i++) s.market.react(s.ana.id, s.show.id, '❤️');
  assert.throws(() => s.market.react(s.ana.id, s.show.id, '❤️'), /despacio/);
  s.tick(1100);
  s.market.react(s.ana.id, s.show.id, '❤️');
});
