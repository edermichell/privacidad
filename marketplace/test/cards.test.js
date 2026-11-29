'use strict';
// Tarjeta obligatoria para pujar, cobro automático al ganar, reintento, segunda oportunidad y notas del show.
const test = require('node:test');
const assert = require('node:assert/strict');
const { open } = require('../src/db');
const { createMarket } = require('../src/market');
const { createSimulatedProvider } = require('../src/payments');

const PW = 'Clave-Fuerte-2026!';
const address = { name: 'Ana', street: 'Calle 1', city: 'CDMX', state: 'CDMX', zip: '01000', phone: '5512345678' };
const tick = () => new Promise((r) => setTimeout(r, 15));

/** Proveedor simulado donde se puede rechazar la tarjeta de ciertos clientes. */
function provider() {
  const base = createSimulatedProvider();
  const declined = new Set();
  const charges = [];
  return {
    ...base,
    declined,
    charges,
    async ensureCustomer({ userId }) { return `cus_${userId}`; },
    async chargeSaved({ payment, customer }) {
      charges.push({ customer, amount: payment.amount });
      if (declined.has(customer)) return { ok: false, code: 'insufficient_funds', message: 'Fondos insuficientes' };
      return { ok: true, paymentIntent: `pi_${payment.id}`, chargeId: `ch_${payment.id}`, amount: payment.amount, currency: 'mxn' };
    },
  };
}

function setup() {
  const payments = provider();
  const hubEvents = [];
  const hub = { toShow: (id, m) => hubEvents.push(m), toUser: () => {}, viewers: () => 0, onViewersChange() {}, close() {} };
  const db = open(':memory:');
  const market = createMarket({ db, hub, payments, requireCardToBid: true });
  const seller = market.register({ username: 'tienda', password: PW }).user;
  const show = market.createShow(seller.id, { title: 'Show', category: 'Pokémon', goLive: true, shippingCost: 9900 });
  const buyer = (name) => {
    const u = market.register({ username: name, password: PW }).user;
    market.updateMe(u.id, { address });
    return u;
  };
  const auction = (price = 100000) => {
    const l = market.createListing(seller.id, { title: 'Charizard', category: 'Pokémon', price, quantity: 1 });
    return market.startAuction(seller.id, show.id, { listingId: l.id, startBid: 10000, duration: 60 });
  };
  return { db, market, payments, seller, show, buyer, auction, hubEvents };
}

test('para pujar se necesita tarjeta guardada y dirección', async (t) => {
  const { market, auction } = setup();
  t.after(() => market.stop());
  const u = market.register({ username: 'sincard', password: PW }).user;
  const a = auction();
  assert.throws(() => market.bid(u.id, a.id), (e) => e.status === 402 && e.code === 'card_required');
  const r = await market.cardSetup(u.id);
  assert.equal(r.saved, true);
  assert.equal(r.card.last4, '4242');
  assert.equal(market.me(u.id).card.brand, 'visa');
  assert.throws(() => market.bid(u.id, a.id), (e) => e.code === 'address_required');
  market.updateMe(u.id, { address });
  assert.equal(market.bid(u.id, a.id).leader.username, 'sincard');
  // No puede quitar la tarjeta mientras va ganando
  await assert.rejects(market.cardRemove(u.id), { status: 409 });
});

test('al ganar se cobra automáticamente la tarjeta (con envío)', async (t) => {
  const { db, market, payments, buyer, auction, seller } = setup();
  t.after(() => market.stop());
  const ana = buyer('ana');
  await market.cardSetup(ana.id);
  const a = auction();
  market.bid(ana.id, a.id, 25000);
  market.finishAuction(a.id, { force: true });
  await tick();
  const o = db.get('SELECT * FROM orders WHERE buyer_id = ?', ana.id);
  assert.equal(o.status, 'paid');
  assert.equal(o.charge_status, 'paid');
  assert.equal(o.auction_id, a.id);
  assert.deepEqual(payments.charges, [{ customer: `cus_${ana.id}`, amount: 25000 + 9900 }]);
  assert.ok(market.listNotifications(ana.id).some((n) => n.body.includes('Cobramos')));
  assert.ok(market.listNotifications(seller.id).some((n) => n.body.includes('pagó')));
});

test('cobro rechazado: reintento y segunda oportunidad al siguiente postor', async (t) => {
  const { db, market, payments, buyer, auction, seller } = setup();
  t.after(() => market.stop());
  const ana = buyer('ana');
  const beto = buyer('beto');
  const caro = buyer('caro');
  for (const u of [ana, beto, caro]) await market.cardSetup(u.id);
  payments.declined.add(`cus_${ana.id}`);
  const a = auction();
  market.bid(caro.id, a.id, 15000);
  market.bid(beto.id, a.id, 20000);
  market.bid(ana.id, a.id, 30000);
  market.finishAuction(a.id, { force: true });
  await tick();
  let o = market.getOrder(seller.id, db.get('SELECT id FROM orders WHERE buyer_id = ?', ana.id).id);
  assert.equal(o.status, 'pending_payment');
  assert.equal(o.chargeStatus, 'failed');
  assert.equal(o.chargeError, 'Fondos insuficientes');
  assert.equal(o.canRetryCharge, true);
  assert.equal(o.canSecondChance, true);
  assert.ok(market.listNotifications(seller.id).some((n) => n.body.includes('siguiente postor')));

  // Reintento: no antes de 1 minuto; después sí (y vuelve a fallar)
  await assert.rejects(market.retryCharge(seller.id, o.id), { status: 429 });
  db.run('UPDATE orders SET last_charge_at = 0 WHERE id = ?', o.id);
  await assert.rejects(market.retryCharge(beto.id, o.id), { status: 404 }); // un tercero no puede
  const retry = await market.retryCharge(seller.id, o.id);
  assert.equal(retry.ok, false);
  assert.equal(retry.order.chargeAttempts, 2);

  // Segunda oportunidad: lista de postores con su puja máxima
  const opts = market.secondChanceOptions(seller.id, o.id);
  assert.deepEqual(opts.map((x) => [x.user.username, x.amount]), [['beto', 20000], ['caro', 15000]]);
  const r = await market.offerSecondChance(seller.id, o.id, { userId: beto.id });
  assert.equal(r.charge.ok, true);
  assert.equal(r.order.buyer.username, 'beto');
  assert.equal(r.order.price, 20000);
  assert.equal(r.order.status, 'paid');
  assert.equal(db.get('SELECT status FROM orders WHERE id = ?', o.id).status, 'cancelled');
  assert.equal(db.get('SELECT strikes FROM users WHERE id = ?', ana.id).strikes, 1);
  assert.ok(market.listNotifications(beto.id).some((n) => n.body.includes('Segunda oportunidad')));
  // No se puede repetir sobre el pedido ya cancelado
  await assert.rejects(market.offerSecondChance(seller.id, o.id, { userId: caro.id }), { status: 400 });
});

test('al actualizar la tarjeta se reintentan los cobros rechazados', async (t) => {
  const { db, market, payments, buyer, auction } = setup();
  t.after(() => market.stop());
  const ana = buyer('ana');
  await market.cardSetup(ana.id);
  payments.declined.add(`cus_${ana.id}`);
  const a = auction();
  market.bid(ana.id, a.id);
  market.finishAuction(a.id, { force: true });
  await tick();
  assert.equal(db.get('SELECT charge_status FROM orders WHERE buyer_id = ?', ana.id).charge_status, 'failed');
  payments.declined.clear();
  await market.cardSetup(ana.id); // tarjeta nueva
  await tick();
  assert.equal(db.get('SELECT status FROM orders WHERE buyer_id = ?', ana.id).status, 'paid');
});

test('pagar con la tarjeta guardada desde el checkout (compra directa)', async (t) => {
  const { market, payments, buyer, seller } = setup();
  t.after(() => market.stop());
  const ana = buyer('ana');
  await market.cardSetup(ana.id);
  const l = market.createListing(seller.id, { title: 'Sobre', category: 'Pokémon', price: 5000, quantity: 3 });
  const o = market.buyNow(ana.id, l.id, {});
  const r = await market.checkout(ana.id, { orderIds: [o.id], fulfillment: 'ship', useSavedCard: true });
  assert.equal(r.paid, true);
  payments.declined.add(`cus_${ana.id}`);
  const o2 = market.buyNow(ana.id, l.id, {});
  await assert.rejects(market.checkout(ana.id, { orderIds: [o2.id], fulfillment: 'ship', useSavedCard: true }), (e) => e.code === 'card_declined');
  // El pedido queda libre para pagar de otra forma
  assert.equal(market.getOrder(ana.id, o2.id).paymentPending, null);
});

test('notas del show: el vendedor las fija y se envían en vivo', (t) => {
  const { market, show, seller, buyer, hubEvents } = setup();
  t.after(() => market.stop());
  const ana = buyer('ana');
  market.setShowNotes(seller.id, show.id, { notes: '📦 Envíos martes y viernes\n🎯 Pujas desde $50' });
  assert.equal(market.getShow(show.id, ana.id).show.notes, '📦 Envíos martes y viernes\n🎯 Pujas desde $50');
  assert.ok(hubEvents.some((m) => m.type === 'notes' && m.notes.includes('martes')));
  assert.throws(() => market.setShowNotes(ana.id, show.id, { notes: 'hack' }), (e) => e.status === 403 || e.status === 404);
  assert.throws(() => market.setShowNotes(seller.id, show.id, { notes: 'x'.repeat(1001) }), { status: 400 });
});

test('Stripe: guardar tarjeta (SetupIntent) y cobro fuera de sesión con mensajes en español', async (t) => {
  const { createStripeProvider } = require('../src/payments');
  const calls = [];
  let decline = null;
  const client = {
    customers: { async create(p, o) { calls.push(['customer', p, o]); return { id: 'cus_1' }; } },
    setupIntents: {
      async create(p) { calls.push(['setup', p]); return { id: 'seti_1', client_secret: 'seti_1_secret_x' }; },
      async retrieve(id) {
        return { id, status: 'succeeded', customer: 'cus_1', metadata: { app: 'remate_live', user_id: String(this.owner || 1) },
          payment_method: { id: 'pm_1', card: { brand: 'mastercard', last4: '4444', exp_month: 3, exp_year: 2030 } } };
      },
    },
    paymentIntents: {
      async create(p, o) {
        calls.push(['pi', p, o]);
        if (decline) throw Object.assign(new Error('Your card has insufficient funds.'), { type: 'StripeCardError', code: 'card_declined', decline_code: decline });
        return { id: 'pi_9', status: 'succeeded', amount: p.amount, currency: 'mxn', latest_charge: 'ch_9' };
      },
    },
    paymentMethods: { async detach(id) { calls.push(['detach', id]); } },
  };
  const payments = createStripeProvider({ client, webhookSecret: 'whsec_x', publicUrl: 'https://remate.test' });
  const db = open(':memory:');
  const market = createMarket({ db, hub: { toShow() {}, toUser() {}, viewers: () => 0, onViewersChange() {}, close() {} }, payments });
  t.after(() => market.stop());
  const u = market.register({ username: 'ana', password: PW }).user;
  const other = market.register({ username: 'otro', password: PW }).user;
  const r = await market.cardSetup(u.id);
  assert.deepEqual(r, { setupId: 'seti_1', clientSecret: 'seti_1_secret_x' });
  const [, cust, custOpts] = calls.find((c) => c[0] === 'customer');
  assert.equal(cust.metadata.app, 'remate_live');
  assert.equal(custOpts.idempotencyKey, `remate_live-customer-${u.id}`);
  const [, setup] = calls.find((c) => c[0] === 'setup');
  assert.deepEqual(setup.payment_method_types, ['card']);
  assert.equal(setup.usage, 'off_session');
  // Otro usuario no puede apropiarse del SetupIntent ajeno
  await assert.rejects(market.cardConfirm(other.id, { setupId: 'seti_1' }), { status: 403 });
  await assert.rejects(market.cardConfirm(u.id, { setupId: '../x' }), { status: 400 });
  const card = await market.cardConfirm(u.id, { setupId: 'seti_1' });
  assert.deepEqual(card, { brand: 'mastercard', last4: '4444', exp: '2030-03', expired: false });

  const ok = await payments.chargeSaved({ payment: { id: 7, amount: 35000 }, customer: 'cus_1', paymentMethod: 'pm_1' });
  assert.equal(ok.ok, true);
  const [, pi, piOpts] = calls.find((c) => c[0] === 'pi');
  assert.equal(pi.off_session, true);
  assert.equal(pi.confirm, true);
  assert.equal(pi.transfer_group, 'payment_7');
  assert.equal(pi.metadata.app, 'remate_live');
  assert.equal(piOpts.idempotencyKey, 'remate_live-charge-7');
  decline = 'insufficient_funds';
  const bad = await payments.chargeSaved({ payment: { id: 8, amount: 35000 }, customer: 'cus_1', paymentMethod: 'pm_1' });
  assert.deepEqual(bad, { ok: false, code: 'insufficient_funds', message: 'Fondos insuficientes', requiresAction: false });
});
