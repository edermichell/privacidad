'use strict';
// Integración con Stripe usando un cliente falso con la misma forma que el SDK.
// Las firmas de webhook son reales (las genera y verifica el SDK oficial de Stripe).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Stripe = require('stripe');
const { createApp } = require('../server');
const { createStripeProvider } = require('../src/payments');
const { open } = require('../src/db');
const { createMarket } = require('../src/market');
const { nullHub } = require('../src/realtime');

const WHSEC = 'whsec_test_secreto';
const WHSEC_CONNECT = 'whsec_test_connect';
const PUBLIC = 'https://remate.test';

function fakeStripe() {
  const calls = [];
  const sessions = new Map();
  let n = 0;
  const accts = [];
  const invalid = (msg) => Object.assign(new Error(msg), { type: 'StripeInvalidRequestError' });
  const sdk = new Stripe('sk_test_fake');
  return {
    calls,
    sessions,
    call: (name) => calls.filter((c) => c[0] === name),
    /** Simula que el comprador paga en Checkout (tarjeta) o genera un voucher (OXXO). */
    pay(id, { async = false } = {}) {
      const s = sessions.get(id);
      Object.assign(s, { status: 'complete', payment_status: async ? 'unpaid' : 'paid', payment_intent: `pi_${id}` });
      return s;
    },
    checkout: {
      sessions: {
        async create(params, opts) {
          calls.push(['checkout', params, opts]);
          const id = `cs_test_${++n}`;
          const amount = params.line_items.reduce((t, i) => t + i.price_data.unit_amount * i.quantity, 0);
          const s = { id, client_secret: `${id}_secret_abc`, status: 'open', payment_status: 'unpaid', amount_total: amount, currency: 'mxn', metadata: params.metadata, payment_intent: null };
          sessions.set(id, s);
          return { ...s };
        },
        async retrieve(id) {
          const s = sessions.get(id);
          if (!s) throw invalid('No such session');
          return { ...s, payment_intent: s.payment_intent ? { id: s.payment_intent, latest_charge: `ch_${s.payment_intent}` } : null };
        },
        async expire(id) {
          calls.push(['expire', id]);
          const s = sessions.get(id);
          if (s.status !== 'open') throw invalid('Session is not open');
          s.status = 'expired';
          return { ...s };
        },
      },
    },
    paymentIntents: { async retrieve(id) { return { id, latest_charge: `ch_${id}` }; } },
    refunds: { async create(p, o) { calls.push(['refund', p, o]); return { id: `re_${++n}` }; } },
    transfers: { async create(p, o) { calls.push(['transfer', p, o]); return { id: `tr_${++n}` }; } },
    accounts: {
      async create(p, o) { calls.push(['account', p, o]); const a = { id: `acct_${++n}`, metadata: p.metadata }; accts.push(a); return a; },
      async list() { return { data: accts.slice() }; },
      async retrieve(id) { return { id, details_submitted: false, payouts_enabled: false, capabilities: { transfers: 'inactive' }, requirements: { currently_due: ['external_account'] } }; },
      async createLoginLink() { return { url: 'https://connect.stripe.com/express/login' }; },
    },
    accountLinks: { async create(p) { calls.push(['accountLink', p]); return { url: 'https://connect.stripe.com/setup/e/abc' }; } },
    webhooks: sdk.webhooks,
  };
}

const address = { name: 'Ana', street: 'Calle 1', city: 'CDMX', state: 'CDMX', zip: '01000', phone: '5512345678' };
const event = (type, object, id = `evt_${Math.random().toString(36).slice(2)}`) => ({ id, object: 'event', type, data: { object } });

test('Stripe de punta a punta por HTTP: Connect, Checkout, webhook firmado, depósito y reembolso', async (t) => {
  const fake = fakeStripe();
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'remate-stripe-'));
  const payments = createStripeProvider({ client: fake, webhookSecret: [WHSEC, WHSEC_CONNECT], publicUrl: PUBLIC });
  const { server, market } = createApp({ dataDir, payments, publicUrl: PUBLIC, requireSellerPayouts: true, rateLimits: false, newSellerHoldMs: 0 });
  await new Promise((r) => server.listen(0, r));
  t.after(() => { server.close(); fs.rmSync(dataDir, { recursive: true, force: true }); });
  const base = `http://127.0.0.1:${server.address().port}`;

  const client = () => {
    let cookie = '';
    return async (method, url, body) => {
      const res = await fetch(base + url, {
        method,
        headers: { Origin: PUBLIC, ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}) },
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
      const set = res.headers.get('set-cookie');
      if (set) cookie = set.split(';')[0];
      return { status: res.status, data: await res.json().catch(() => null) };
    };
  };
  const webhook = async (evt, secret = WHSEC) => {
    const payload = JSON.stringify(evt);
    const header = fake.webhooks.generateTestHeaderString({ payload, secret });
    const res = await fetch(`${base}/api/stripe/webhook`, { method: 'POST', headers: { 'Stripe-Signature': header, 'Content-Type': 'application/json' }, body: payload });
    return res.status;
  };

  const seller = client();
  const buyer = client();
  const s = (await seller('POST', '/api/auth/register', { username: 'tienda', password: 'clave-segura-1' })).data.user;
  await buyer('POST', '/api/auth/register', { username: 'ana', password: 'clave-segura-1' });

  // Sin alta en Stripe no se puede transmitir.
  const show = (await seller('POST', '/api/shows', { title: 'Show', category: 'Pokémon', shippingCost: 9900 })).data;
  const blocked = await seller('POST', `/api/shows/${show.id}/start`, {});
  assert.equal(blocked.status, 403);
  assert.match(blocked.data.error, /Stripe/);

  // Alta en Stripe Connect Express
  const onboard = await seller('POST', '/api/seller/stripe/onboard', {});
  assert.equal(onboard.data.url, 'https://connect.stripe.com/setup/e/abc');
  const [acctCall] = fake.call('account');
  assert.equal(acctCall[1].type, undefined); // formato recomendado: controller en lugar de type
  assert.deepEqual(acctCall[1].controller, {
    fees: { payer: 'application' }, losses: { payments: 'application' }, requirement_collection: 'stripe', stripe_dashboard: { type: 'express' },
  });
  assert.equal(acctCall[1].country, 'MX');
  assert.deepEqual(acctCall[1].capabilities, { transfers: { requested: true } });
  assert.equal(fake.call('accountLink')[0][1].return_url, `${PUBLIC}/#/tienda/ganancias?stripe=return`);
  const acct = market.dashboard(s.id).stripe;
  assert.equal(acct.connected, true);
  assert.equal(acct.transfersActive, false);

  // Webhook con firma inválida → 400; válido → cuenta activa
  const acctId = fake.calls.find((c) => c[0] === 'account') && `acct_1`;
  const accountEvt = event('account.updated', { id: acctId, details_submitted: true, payouts_enabled: true, capabilities: { transfers: 'active' }, requirements: { currently_due: [] } });
  assert.equal(await webhook(accountEvt, 'whsec_otro'), 400);
  assert.equal(await webhook(accountEvt, WHSEC_CONNECT), 200); // llega por el endpoint de Connect
  assert.equal(market.dashboard(s.id).stripe.transfersActive, true);
  assert.equal((await seller('POST', `/api/shows/${show.id}/start`, {})).status, 200);

  // Compra y Checkout
  const listing = (await seller('POST', '/api/listings', { title: 'Booster', category: 'Pokémon', price: 45000, quantity: 3 })).data;
  const order = (await buyer('POST', `/api/listings/${listing.id}/buy`, { quantity: 2, showId: show.id })).data;
  const co = await buyer('POST', '/api/orders/checkout', { orderIds: [order.id], fulfillment: 'ship', address });
  assert.equal(co.status, 200);
  assert.match(co.data.client_secret, /^cs_test_\d+_secret_abc$/); // JSON para el formulario integrado, no una redirección
  assert.equal(co.data.checkoutUrl, undefined);
  const [, params, opts] = fake.call('checkout')[0];
  assert.equal(params.mode, 'payment');
  assert.equal(params.return_url, `${PUBLIC}/#/pedidos?pago=${co.data.paymentId}`);
  // Valores fijados en Checkout Studio
  assert.equal(params.ui_mode, 'form');
  assert.equal(params.integration_identifier, 'custom_embedded_web_0001');
  assert.equal(params.billing_address_collection, 'auto');
  assert.deepEqual(params.phone_number_collection, { enabled: false });
  assert.deepEqual(params.automatic_tax, { enabled: false });
  assert.equal(params.submit_type, 'auto');
  assert.equal(params.payment_method_collection, undefined); // solo aplica a suscripciones
  for (const k of ['success_url', 'cancel_url', 'branding_settings', 'locale']) assert.equal(params[k], undefined, k);
  assert.equal(params.payment_intent_data.transfer_group, `payment_${co.data.paymentId}`);
  assert.deepEqual(params.line_items.map((i) => [i.price_data.unit_amount, i.quantity]), [[45000, 2], [9900, 1]]);
  assert.equal(opts.idempotencyKey, `remate_live-checkout-${co.data.paymentId}`);
  // Identidad propia aunque la cuenta de Stripe se comparta con otro negocio.
  assert.equal(params.metadata.app, 'remate_live');
  assert.equal(params.payment_intent_data.statement_descriptor_suffix, 'REMATE');
  assert.equal(params.payment_method_options.oxxo.expires_after_days, 2);

  // El pedido sigue por pagar hasta que Stripe confirme.
  let mine = (await buyer('GET', '/api/orders')).data;
  assert.equal(mine[0].status, 'pending_payment');
  assert.equal(mine[0].paymentPending, 'open');
  assert.equal((await buyer('POST', `/api/orders/${order.id}/cancel`, {})).status, 409);

  const session = fake.pay(fake.call('checkout')[0][1] && [...fake.sessions.keys()][0]);
  const paidEvt = event('checkout.session.completed', session, 'evt_pago_1');
  assert.equal(await webhook(paidEvt), 200);
  assert.equal(await webhook(paidEvt), 200); // reintento duplicado: idempotente
  mine = (await buyer('GET', '/api/orders')).data;
  assert.equal(mine[0].status, 'paid');
  assert.equal(mine[0].shippingCost, 9900);
  assert.equal(mine[0].paymentRef, session.payment_intent);

  // Envío, entrega y depósito al vendedor con source_transaction
  assert.equal((await seller('POST', `/api/orders/${order.id}/ship`, { carrier: 'DHL', tracking: 'X1' })).status, 200);
  assert.equal((await buyer('POST', `/api/orders/${order.id}/deliver`, {})).status, 200);
  const [, tr, trOpts] = fake.call('transfer')[0];
  assert.equal(tr.amount, 90000 - 4500 + 9900); // precio − 5 % + envío
  assert.equal(tr.destination, acctId);
  assert.equal(tr.currency, 'mxn');
  assert.equal(tr.source_transaction, `ch_${session.payment_intent}`);
  assert.equal(trOpts.idempotencyKey, `remate_live-transfer-order-${order.id}`);
  assert.equal(tr.metadata.app, 'remate_live');
  const earn = (await seller('GET', '/api/seller/earnings')).data;
  assert.equal(earn.withdrawn, 95400);
  assert.equal(earn.available, 0);

  // Reembolso: el vendedor cancela un pedido pagado
  const o2 = (await buyer('POST', `/api/listings/${listing.id}/buy`, { showId: show.id })).data;
  const co2 = await buyer('POST', '/api/orders/checkout', { orderIds: [o2.id], fulfillment: 'ship' });
  assert.equal(fake.call('checkout')[1][1].line_items.length, 1); // envío ya cubierto en este show
  const s2 = fake.pay([...fake.sessions.keys()][1]);
  // Sin webhook: el comprador vuelve de Checkout y la app consulta a Stripe.
  const sync = await buyer('POST', `/api/payments/${co2.data.paymentId}/sync`, {});
  assert.equal(sync.data.status, 'paid');
  const cancel = await seller('POST', `/api/orders/${o2.id}/cancel`, {});
  assert.equal(cancel.data.status, 'cancelled');
  assert.equal(cancel.data.refunded, true);
  const [, refund, refundOpts] = fake.call('refund')[0];
  assert.deepEqual([refund.payment_intent, refund.amount], [s2.payment_intent, 45000]);
  assert.equal(refundOpts.idempotencyKey, `remate_live-refund-order-${o2.id}`);
});

function marketWithStripe() {
  const fake = fakeStripe();
  const db = open(':memory:');
  const payments = createStripeProvider({ client: fake, webhookSecret: WHSEC, publicUrl: PUBLIC });
  const market = createMarket({ db, hub: nullHub(), payments });
  const seller = market.register({ username: 'tienda', password: 'clave-segura-1' }).user;
  const ana = market.register({ username: 'ana', password: 'clave-segura-1' }).user;
  const show = market.createShow(seller.id, { title: 'Show', category: 'Pokémon', shippingCost: 10000, goLive: true });
  const listing = market.createListing(seller.id, { title: 'Carta', category: 'Pokémon', price: 50000, quantity: 5 });
  return { fake, db, market, seller, ana, show, listing };
}

test('OXXO (pago asíncrono): queda en proceso, bloquea un segundo cobro y se confirma después', async (t) => {
  const { fake, market, ana, show, listing } = marketWithStripe();
  t.after(() => market.stop());
  const o = market.buyNow(ana.id, listing.id, { showId: show.id });
  const co = await market.checkout(ana.id, { orderIds: [o.id], address });
  const sess = fake.pay([...fake.sessions.keys()][0], { async: true });
  await market.handleStripeEvent(event('checkout.session.completed', sess));
  assert.equal(market.buyerOrders(ana.id)[0].paymentPending, 'processing');
  await assert.rejects(market.checkout(ana.id, { orderIds: [o.id], address }), /pago en proceso/);
  await assert.rejects(market.cancelOrder(ana.id, o.id), /pago en proceso/);
  sess.payment_status = 'paid';
  await market.handleStripeEvent(event('checkout.session.async_payment_succeeded', sess));
  assert.equal(market.buyerOrders(ana.id)[0].status, 'paid');
  assert.ok(co.paymentId);
});

test('reintentar el pago expira la sesión anterior; si expira, el pedido vuelve a estar libre', async (t) => {
  const { fake, market, ana, listing } = marketWithStripe();
  t.after(() => market.stop());
  const o = market.buyNow(ana.id, listing.id);
  await market.checkout(ana.id, { orderIds: [o.id], address });
  await market.checkout(ana.id, { orderIds: [o.id], address }); // segundo intento
  assert.equal(fake.call('expire').length, 1);
  const second = fake.sessions.get([...fake.sessions.keys()][1]);
  second.status = 'expired';
  await market.handleStripeEvent(event('checkout.session.expired', second));
  const [order] = market.buyerOrders(ana.id);
  assert.equal(order.status, 'pending_payment');
  assert.equal(order.paymentPending, null);
});

test('un cobro con monto distinto no marca pedidos como pagados (revisión manual)', async (t) => {
  const { fake, db, market, ana, listing } = marketWithStripe();
  t.after(() => market.stop());
  const o = market.buyNow(ana.id, listing.id);
  await market.checkout(ana.id, { orderIds: [o.id], address });
  const sess = fake.pay([...fake.sessions.keys()][0]);
  await market.handleStripeEvent(event('checkout.session.completed', { ...sess, amount_total: 100 }));
  assert.equal(market.buyerOrders(ana.id)[0].status, 'pending_payment');
  assert.equal(db.get('SELECT status FROM payments').status, 'review');
  assert.equal(db.get("SELECT COUNT(*) n FROM audit_log WHERE action = 'payment_review'").n, 1);
});

test('una disputa retiene el depósito al vendedor', async (t) => {
  const { fake, market, seller, ana, listing } = marketWithStripe();
  t.after(() => market.stop());
  await market.connectOnboarding(seller.id);
  await market.handleStripeEvent(event('account.updated', { id: 'acct_1', details_submitted: true, payouts_enabled: true, capabilities: { transfers: 'active' } }));
  const o = market.buyNow(ana.id, listing.id);
  await market.checkout(ana.id, { orderIds: [o.id], address });
  const sess = fake.pay([...fake.sessions.keys()][0]);
  await market.handleStripeEvent(event('checkout.session.completed', sess));
  await market.handleStripeEvent(event('charge.dispute.created', { id: 'dp_1', payment_intent: sess.payment_intent, status: 'needs_response', reason: 'fraudulent' }));
  market.shipOrder(seller.id, o.id, { carrier: 'DHL', tracking: 'Z' });
  await market.deliverOrder(ana.id, o.id);
  assert.equal(fake.call('transfer').length, 0);
  assert.equal(market.earnings(seller.id).available, 50000 - 2500 + 9900);
  await assert.rejects(market.cancelOrder(seller.id, o.id), /No se puede cancelar/);
});

test('mínimo de cobro de Stripe ($10 MXN) y pedidos gratis sin pasar por Stripe', async (t) => {
  const { fake, market, seller, ana, show } = marketWithStripe();
  t.after(() => market.stop());
  const cheap = market.createListing(seller.id, { title: 'Sticker', category: 'Otros', price: 500 });
  const o = market.buyNow(ana.id, cheap.id);
  market.updateMe(seller.id, { pickupLocation: 'Metro Centro' });
  await assert.rejects(market.checkout(ana.id, { orderIds: [o.id], fulfillment: 'pickup' }), /mínimo/);
  const g = market.createGiveaway(seller.id, show.id, { title: 'Premio' });
  market.enterGiveaway(ana.id, g.id);
  market.drawGiveaway(seller.id, g.id);
  const prize = market.buyerOrders(ana.id).find((x) => x.source === 'giveaway');
  const r = await market.checkout(ana.id, { orderIds: [prize.id], fulfillment: 'pickup' });
  assert.equal(r.paid, true);
  assert.equal(fake.call('checkout').length, 0);
});

test('alta de vendedor: reintento con card_payments y mensaje claro si Connect no está listo', async (t) => {
  // 1) Stripe exige card_payments: se reintenta con ambas capacidades (otra llave de idempotencia)
  const fake = fakeStripe();
  let first = true;
  fake.accounts.create = async (p, o) => {
    fake.calls.push(['account', p, o]);
    if (first) { first = false; throw Object.assign(new Error('You must also request the card_payments capability'), { type: 'StripeInvalidRequestError' }); }
    return { id: 'acct_cp' };
  };
  const db = open(':memory:');
  const market = createMarket({ db, hub: nullHub(), payments: createStripeProvider({ client: fake, webhookSecret: WHSEC, publicUrl: PUBLIC }) });
  t.after(() => market.stop());
  const seller = market.register({ username: 'tienda', password: 'clave-segura-1' }).user;
  await market.connectOnboarding(seller.id);
  const [a1, a2] = fake.call('account');
  assert.deepEqual(Object.keys(a1[1].capabilities), ['transfers']);
  assert.deepEqual(Object.keys(a2[1].capabilities).sort(), ['card_payments', 'transfers']);
  assert.notEqual(a1[2].idempotencyKey, a2[2].idempotencyKey);
  assert.equal(market.dashboard(seller.id).stripe.connected, true);

  // 2) Connect sin perfil de plataforma: el vendedor ve un mensaje claro y el admin recibe el detalle
  const fake2 = fakeStripe();
  fake2.accounts.create = async () => { throw Object.assign(new Error('You must complete your platform profile to use Connect.'), { type: 'StripeInvalidRequestError' }); };
  const db2 = open(':memory:');
  const m2 = createMarket({ db: db2, hub: nullHub(), payments: createStripeProvider({ client: fake2, webhookSecret: WHSEC, publicUrl: PUBLIC }) });
  t.after(() => m2.stop());
  const s2 = m2.register({ username: 'vende', password: 'clave-segura-1' }).user;
  const admin = m2.register({ username: 'jefa', password: 'clave-segura-1' }).user;
  db2.run("UPDATE users SET role = 'admin' WHERE id = ?", admin.id);
  await assert.rejects(m2.connectOnboarding(s2.id), (e) => e.status === 503 && /registro de Stripe/.test(e.message));
  assert.ok(m2.listNotifications(admin.id).some((n) => n.body.includes('platform profile')));
  assert.equal(m2.dashboard(s2.id).stripe.connected, false);
});

test('alta de vendedor: llaves de idempotencia con prefijo y huella, y reutiliza la cuenta si ya existe', async (t) => {
  const fake = fakeStripe();
  // Stripe real: misma llave con otros parámetros => error. El fake lo imita.
  const seen = new Map();
  const create = fake.accounts.create;
  fake.accounts.create = async (p, o) => {
    const body = JSON.stringify(p);
    if (seen.has(o.idempotencyKey) && seen.get(o.idempotencyKey) !== body) {
      throw Object.assign(new Error('Keys for idempotent requests can only be used with the same parameters'), { type: 'StripeIdempotencyError' });
    }
    seen.set(o.idempotencyKey, body);
    return create(p, o);
  };
  // La versión anterior de la app usó la llave "account-1" con otros datos:
  seen.set('account-1', '{"viejo":true}');
  const db = open(':memory:');
  const market = createMarket({ db, hub: nullHub(), payments: createStripeProvider({ client: fake, webhookSecret: WHSEC, publicUrl: PUBLIC }) });
  t.after(() => market.stop());
  const seller = market.register({ username: 'tienda', password: 'clave-segura-1' }).user;
  await market.connectOnboarding(seller.id);
  const [[, , opts]] = fake.call('account');
  assert.match(opts.idempotencyKey, /^remate_live-account-\d+-t-[0-9a-f]{12}$/);

  // Si la cuenta ya existe en Stripe pero la base local la perdió, no se crea otra.
  db.run('UPDATE users SET stripe_account_id = NULL WHERE id = ?', seller.id);
  await market.connectOnboarding(seller.id);
  assert.equal(fake.call('account').length, 1);
  assert.equal(market.dashboard(seller.id).stripe.connected, true);
});
