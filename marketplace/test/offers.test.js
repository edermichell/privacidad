'use strict';
// Ofertas, contraofertas, búsquedas guardadas, envío gratis desde un monto e insignias.
const test = require('node:test');
const assert = require('node:assert/strict');
const { open } = require('../src/db');
const { createMarket } = require('../src/market');
const { nullHub } = require('../src/realtime');

const PW = 'Clave-Fuerte-2026!';
const address = { name: 'Ana', street: 'Calle 1', city: 'CDMX', state: 'CDMX', zip: '01000', phone: '5512345678' };
const tick = () => new Promise((r) => setTimeout(r, 15));

function setup() {
  const db = open(':memory:');
  let t = Date.now();
  const market = createMarket({ db, hub: nullHub(), now: () => t });
  const seller = market.register({ username: 'tienda', password: PW }).user;
  const ana = market.register({ username: 'ana', password: PW }).user;
  const beto = market.register({ username: 'beto', password: PW }).user;
  const listing = market.createListing(seller.id, { title: 'Charizard Base Set', category: 'Pokémon', price: 100000, quantity: 1 });
  return { db, market, seller, ana, beto, listing, advance: (ms) => { t += ms; } };
}

test('ofertas: validaciones, contraoferta aceptada y pedido creado', async (t) => {
  const { db, market, seller, ana, beto, listing } = setup();
  t.after(() => market.stop());
  assert.throws(() => market.makeOffer(seller.id, listing.id, { amount: 50000 }), /propia/);
  assert.throws(() => market.makeOffer(ana.id, listing.id, { amount: 100000 }), /cómpralo directo/);
  assert.throws(() => market.makeOffer(ana.id, listing.id, { amount: 30000 }), /oferta mínima/);
  const o = market.makeOffer(ana.id, listing.id, { amount: 70000, message: '¿Me lo dejas en 700?' });
  assert.equal(o.status, 'pending');
  assert.equal(market.me(seller.id).counts.offers, 1);
  assert.ok(market.listNotifications(seller.id).some((n) => n.body.includes('ofrece $700.00')));
  assert.throws(() => market.respondOffer(beto.id, o.id, { action: 'accept' }), { status: 404 });
  assert.throws(() => market.respondOffer(seller.id, o.id, { action: 'counter', amount: 60000 }), /entre/);
  const c = market.respondOffer(seller.id, o.id, { action: 'counter', amount: 85000 });
  assert.equal(c.status, 'countered');
  assert.equal(market.getListing(listing.id, ana.id).myOffer.counterAmount, 85000);
  const acc = market.buyerOfferAction(ana.id, o.id, { action: 'accept' });
  assert.equal(acc.status, 'accepted');
  const order = db.get('SELECT * FROM orders WHERE id = ?', acc.orderId);
  assert.equal(order.price, 85000);
  assert.equal(order.source, 'offer');
  assert.equal(order.buyer_id, ana.id);
  assert.equal(market.getListing(listing.id).listing.status, 'sold');
  // El artículo se agotó: ya no se aceptan ofertas
  assert.throws(() => market.makeOffer(beto.id, listing.id, { amount: 60000 }), /no acepta ofertas/);
});

test('ofertas: al aceptar una, las demás del artículo agotado se cierran; caducan a las 48 h', async (t) => {
  const { market, seller, ana, beto, listing, advance } = setup();
  t.after(() => market.stop());
  const oa = market.makeOffer(ana.id, listing.id, { amount: 60000 });
  const ob = market.makeOffer(beto.id, listing.id, { amount: 80000 });
  market.respondOffer(seller.id, ob.id, { action: 'accept' });
  assert.equal(market.listOffers(ana.id, { role: 'sent' })[0].status, 'rejected');
  assert.ok(market.listNotifications(beto.id).some((n) => n.body.includes('aceptó tu oferta')));
  assert.equal(oa.status, 'pending');

  const l2 = market.createListing(seller.id, { title: 'Pikachu', category: 'Pokémon', price: 20000, quantity: 2 });
  const o2 = market.makeOffer(ana.id, l2.id, { amount: 15000 });
  advance(49 * 60 * 60 * 1000);
  assert.equal(market.listOffers(seller.id).find((x) => x.id === o2.id).status, 'expired');
  assert.throws(() => market.respondOffer(seller.id, o2.id, { action: 'accept' }), /ya no está pendiente/);
});

test('búsquedas guardadas: aviso con coincidencia de palabras, categoría y precio máximo', async (t) => {
  const { market, seller, ana } = setup();
  t.after(() => market.stop());
  const s = market.saveSearch(ana.id, { q: 'charizard holo', category: 'Pokémon', maxPrice: 300000 });
  assert.equal(s.q, 'charizard holo');
  assert.throws(() => market.saveSearch(ana.id, { q: 'Charizard holo', category: 'Pokémon' }), { status: 409 });
  assert.throws(() => market.saveSearch(ana.id, { q: 'x' }), { status: 400 });
  market.createListing(seller.id, { title: 'Charizard HOLO 1ra edición', category: 'Pokémon', price: 250000 });
  market.createListing(seller.id, { title: 'Charizard holo caro', category: 'Pokémon', price: 900000 }); // excede el máximo
  market.createListing(seller.id, { title: 'Blastoise holo', category: 'Pokémon', price: 1000 }); // no coincide
  await tick();
  const n = market.listNotifications(ana.id).filter((x) => x.body.startsWith('🔔'));
  assert.equal(n.length, 1);
  assert.ok(n[0].body.includes('Charizard HOLO 1ra edición'));
  assert.equal(market.listSavedSearches(ana.id).length, 1);
  market.deleteSavedSearch(ana.id, s.id);
  assert.equal(market.listSavedSearches(ana.id).length, 0);
});

test('envío gratis a partir de un monto por vendedor', async (t) => {
  const { db, market, seller, ana } = setup();
  t.after(() => market.stop());
  assert.throws(() => market.updateMe(seller.id, { freeShippingMin: 5000 }), /Envío gratis desde/);
  market.updateMe(seller.id, { freeShippingMin: 100000 });
  const cheap = market.createListing(seller.id, { title: 'Sobre', category: 'Pokémon', price: 30000, quantity: 10 });
  const o1 = market.buyNow(ana.id, cheap.id, {});
  const p1 = await market.checkout(ana.id, { orderIds: [o1.id], fulfillment: 'ship', address });
  assert.equal(p1.payment.amount, 30000 + 9900); // no llega al mínimo
  const o2 = market.buyNow(ana.id, cheap.id, { quantity: 4 });
  const p2 = await market.checkout(ana.id, { orderIds: [o2.id], fulfillment: 'ship', address });
  assert.equal(p2.payment.amount, 120000); // $1,200 ≥ $1,000 → envío gratis
  assert.equal(db.get('SELECT shipping_cost FROM orders WHERE id = ?', o2.id).shipping_cost, 0);
  assert.equal(market.profile('tienda').freeShippingMin, 100000);
});

test('insignias: vendedor verificado, envío rápido y comprador confiable', async (t) => {
  const { db, market, seller, ana } = setup();
  t.after(() => market.stop());
  assert.deepEqual(market.badgesOf(seller.id), []);
  db.run('UPDATE users SET stripe_transfers_active = 1 WHERE id = ?', seller.id);
  const l = market.createListing(seller.id, { title: 'Sobre', category: 'Pokémon', price: 20000, quantity: 20 });
  for (let i = 0; i < 5; i++) {
    const o = market.buyNow(ana.id, l.id, {});
    await market.checkout(ana.id, { orderIds: [o.id], fulfillment: 'ship', address });
    if (i < 3) market.shipOrder(seller.id, o.id, { carrier: 'DHL', tracking: `G${i}` });
  }
  const keys = market.badgesOf(seller.id).map((b) => b.key);
  assert.deepEqual(keys, ['verified', 'fast']);
  assert.deepEqual(market.badgesOf(ana.id).map((b) => b.key), ['trusted']);
  assert.deepEqual(market.profile('tienda').badges.map((b) => b.key), ['verified', 'fast']);
  db.run('UPDATE users SET strikes = 1 WHERE id = ?', ana.id);
  assert.deepEqual(market.badgesOf(ana.id), []);
});
