'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { open } = require('../src/db');
const { createMarket } = require('../src/market');
const { nullHub } = require('../src/realtime');
const { bidIncrement, minNextBid, toCents } = require('../src/money');

function setup(opts = {}) {
  let clock = 1_800_000_000_000;
  const db = open(':memory:');
  const market = createMarket({ db, hub: nullHub(), commissionRate: 0.05, now: () => clock, randomInt: () => 0, ...opts });
  const seller = market.register({ username: 'tienda', password: 'clave-segura-1' }).user;
  const ana = market.register({ username: 'ana', password: 'clave-segura-1' }).user;
  const beto = market.register({ username: 'beto', password: 'clave-segura-1' }).user;
  const show = market.createShow(seller.id, { title: 'Show', category: 'Pokémon', shippingCost: 10000, goLive: true });
  const listing = market.createListing(seller.id, { title: 'Charizard', category: 'Pokémon', price: 50000, startBid: 10000, quantity: 1 });
  const address = { name: 'Ana', street: 'Calle 1', city: 'CDMX', state: 'CDMX', zip: '01000', phone: '5512345678' };
  return { db, market, seller, ana, beto, show, listing, address, tick: (ms) => { clock += ms; }, now: () => clock };
}

test('incrementos y conversión de dinero', () => {
  assert.equal(bidIncrement(5000), 500);
  assert.equal(bidIncrement(20000), 1000);
  assert.equal(minNextBid({ current_bid: null, start_bid: 100 }), 100);
  assert.equal(minNextBid({ current_bid: 10000, start_bid: 100 }), 11000);
  assert.equal(toCents('$1,250.50'), 125050);
  assert.equal(toCents('abc'), null);
});

test('registro, login y contraseñas', () => {
  const { market } = setup();
  assert.throws(() => market.register({ username: 'ana', password: 'clave-segura-1' }), /ya existe/);
  assert.throws(() => market.register({ username: 'x y', password: 'clave-segura-1' }), /Usuario/);
  assert.throws(() => market.login({ username: 'ana', password: 'mala-clave' }), /incorrectos/);
  const { token } = market.login({ username: 'ANA', password: 'clave-segura-1' });
  assert.equal(market.userByToken(token).username, 'ana');
  market.logout(token);
  assert.equal(market.userByToken(token), null);
});

test('subasta completa: pujas, anti-francotirador, orden y comisión', (t) => {
  const s = setup();
  t.after(() => s.market.stop());
  const a = s.market.startAuction(s.seller.id, s.show.id, { listingId: s.listing.id, duration: 20 });
  assert.equal(a.minNext, 10000);
  assert.throws(() => s.market.startAuction(s.seller.id, s.show.id, { listingId: s.listing.id }), /en curso/);
  assert.throws(() => s.market.bid(s.seller.id, a.id), /propia/);

  let r = s.market.bid(s.ana.id, a.id); // puja mínima
  assert.equal(r.currentBid, 10000);
  assert.throws(() => s.market.bid(s.ana.id, a.id), /Ya vas ganando/);
  assert.throws(() => s.market.bid(s.beto.id, a.id, 10200), /mínima/);

  s.tick(18_000); // quedan 2 s → la puja extiende a 5 s
  r = s.market.bid(s.beto.id, a.id, 15000);
  assert.equal(r.leader.username, 'beto');
  assert.equal(r.endsAt, s.now() + 5000);

  s.tick(5001);
  const done = s.market.finishAuction(a.id);
  assert.equal(done.status, 'sold');
  assert.throws(() => s.market.bid(s.ana.id, a.id, 99999), /cerró/);

  const [order] = s.market.buyerOrders(s.beto.id);
  assert.equal(order.source, 'auction');
  assert.equal(order.price, 15000);
  assert.equal(order.commission, 750); // 5 %
  assert.equal(order.status, 'pending_payment');
  assert.equal(s.market.getListing(s.listing.id).listing.status, 'sold');
});

test('muerte súbita no extiende el tiempo; sin pujas queda sin vender', (t) => {
  const s = setup();
  t.after(() => s.market.stop());
  let a = s.market.startAuction(s.seller.id, s.show.id, { listingId: s.listing.id, duration: 10, suddenDeath: true });
  s.tick(9000);
  const r = s.market.bid(s.ana.id, a.id);
  assert.equal(r.endsAt, a.endsAt);
  s.tick(1001);
  assert.equal(s.market.finishAuction(a.id).status, 'sold');

  const l2 = s.market.createListing(s.seller.id, { title: 'Booster', category: 'Pokémon', price: 20000 });
  a = s.market.startAuction(s.seller.id, s.show.id, { listingId: l2.id, duration: 5 });
  s.tick(5001);
  assert.equal(s.market.finishAuction(a.id).status, 'unsold');
  assert.equal(s.market.getListing(l2.id).listing.status, 'available');
});

test('pago con envío combinado, envío, entrega, depósito al vendedor y reseña', async (t) => {
  const s = setup();
  t.after(() => s.market.stop());
  const l2 = s.market.createListing(s.seller.id, { title: 'Sobre', category: 'Pokémon', price: 10000, quantity: 5 });
  const o1 = s.market.buyNow(s.ana.id, l2.id, { quantity: 2, showId: s.show.id });
  const o2 = s.market.buyNow(s.ana.id, l2.id, { showId: s.show.id });
  assert.equal(o1.subtotal, 20000);
  assert.equal(s.market.getListing(l2.id).listing.quantity, 2);

  const paid = await s.market.checkout(s.ana.id, { orderIds: [o1.id, o2.id], fulfillment: 'ship', address: s.address });
  assert.equal(paid.paid, true);
  assert.equal(paid.payment.amount, 30000 + 10000); // un solo envío para el show
  const o3 = s.market.buyNow(s.ana.id, l2.id, { showId: s.show.id });
  const paid2 = await s.market.checkout(s.ana.id, { orderIds: [o3.id], fulfillment: 'ship' }); // dirección guardada
  assert.equal(paid2.orders[0].shippingCost, 0); // ya pagó envío en este show

  let e = s.market.earnings(s.seller.id);
  assert.equal(e.pending, 40000 - 2000 + 10000);
  assert.equal(e.available, 0);

  await assert.rejects(s.market.deliverOrder(s.ana.id, o1.id), /aún no se envía/);
  s.market.shipOrder(s.seller.id, o1.id, { carrier: 'Estafeta', tracking: 'ABC123' });
  await s.market.deliverOrder(s.ana.id, o1.id);
  e = s.market.earnings(s.seller.id);
  assert.equal(e.available, 20000 - 1000 + 10000); // sin Stripe conectado, el saldo queda retenido
  await assert.rejects(s.market.payout(s.seller.id), /Conecta tu cuenta/);

  await s.market.connectOnboarding(s.seller.id); // en modo simulado la cuenta queda activa
  await new Promise((r) => setImmediate(r));
  // Vendedor nuevo: el depósito espera 72 h después de la entrega.
  assert.equal(s.market.earnings(s.seller.id).available, 29000);
  s.tick(72 * 60 * 60 * 1000 + 1);
  assert.equal(await s.market.releaseEligible(), 1);
  e = s.market.earnings(s.seller.id);
  assert.equal(e.available, 0);
  assert.equal(e.withdrawn, 29000);
  assert.equal(e.stripe.transfersActive, true);

  s.market.reviewOrder(s.ana.id, o1.id, { rating: 5, comment: 'Excelente' });
  assert.throws(() => s.market.reviewOrder(s.ana.id, o1.id, { rating: 4 }), /Ya calificaste/);
  assert.equal(s.market.profile('tienda').stats.rating, 5);
});

test('entrega en persona y cancelación con reposición de inventario', async (t) => {
  const s = setup();
  t.after(() => s.market.stop());
  const o = s.market.buyNow(s.ana.id, s.listing.id);
  await assert.rejects(s.market.checkout(s.ana.id, { orderIds: [o.id], fulfillment: 'pickup' }), /no ofrece/);
  s.market.updateMe(s.seller.id, { pickupLocation: 'Metro Insurgentes' });
  const p = await s.market.checkout(s.ana.id, { orderIds: [o.id], fulfillment: 'pickup' });
  assert.equal(p.payment.amount, 50000);
  // Entrega protegida: el vendedor necesita el código que solo ve el comprador.
  const code = s.market.getOrder(s.ana.id, o.id).pickupCode;
  assert.match(code, /^\d{4}$/);
  assert.equal(s.market.getOrder(s.seller.id, o.id).pickupCode, null);
  await assert.rejects(s.market.deliverOrder(s.seller.id, o.id), (e) => e.code === 'pickup_code');
  await s.market.deliverOrder(s.seller.id, o.id, { code });

  const l2 = s.market.createListing(s.seller.id, { title: 'Funko', category: 'Funko', price: 30000 });
  const o2 = s.market.buyNow(s.beto.id, l2.id);
  assert.equal(s.market.getListing(l2.id).listing.status, 'sold');
  await s.market.cancelOrder(s.beto.id, o2.id);
  const back = s.market.getListing(l2.id).listing;
  assert.equal(back.status, 'available');
  assert.equal(back.quantity, 1);
});

test('sorteos: participar sigue la tienda y el ganador recibe un pedido', (t) => {
  const s = setup();
  t.after(() => s.market.stop());
  const g = s.market.createGiveaway(s.seller.id, s.show.id, { title: 'Sobre misterioso' });
  assert.throws(() => s.market.drawGiveaway(s.seller.id, g.id), /participantes/);
  s.market.enterGiveaway(s.ana.id, g.id);
  s.market.enterGiveaway(s.ana.id, g.id); // idempotente
  assert.equal(s.market.profile('tienda', s.ana.id).isFollowing, true);
  const drawn = s.market.drawGiveaway(s.seller.id, g.id);
  assert.equal(drawn.winner.username, 'ana');
  const [o] = s.market.buyerOrders(s.ana.id);
  assert.equal(o.source, 'giveaway');
  assert.equal(o.price, 0);
});

test('permisos: solo el dueño controla su transmisión y publicaciones', async (t) => {
  const s = setup();
  t.after(() => s.market.stop());
  assert.throws(() => s.market.startAuction(s.ana.id, s.show.id, { listingId: s.listing.id }), /no es tuya/);
  assert.throws(() => s.market.updateListing(s.ana.id, s.listing.id, { price: 1 }), /no es tuya/);
  assert.throws(() => s.market.endShow(s.ana.id, s.show.id), /no es tuya/);
  const o = s.market.buyNow(s.ana.id, s.listing.id);
  await assert.rejects(s.market.checkout(s.beto.id, { orderIds: [o.id], fulfillment: 'pickup' }), /no es tuyo/);
  assert.throws(() => s.market.shipOrder(s.ana.id, o.id, { carrier: 'x', tracking: 'y' }), /no es tuyo/);
});

test('terminar el show cierra la subasta en curso y bloquea el chat', (t) => {
  const s = setup();
  t.after(() => s.market.stop());
  const a = s.market.startAuction(s.seller.id, s.show.id, { listingId: s.listing.id, duration: 60 });
  s.market.bid(s.ana.id, a.id);
  s.market.endShow(s.seller.id, s.show.id);
  assert.equal(s.market.getShow(s.show.id).auction.status, 'sold');
  assert.throws(() => s.market.chat(s.ana.id, s.show.id, 'hola'), /solo está abierto/);
});
