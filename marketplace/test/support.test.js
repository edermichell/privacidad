'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { open } = require('../src/db');
const { createMarket, trackingUrl } = require('../src/market');
const { nullHub } = require('../src/realtime');

const DAY = 24 * 60 * 60 * 1000;

function setup(opts = {}) {
  let clock = 1_800_000_000_000;
  const db = open(':memory:');
  const refunds = [];
  const transfers = [];
  let bank = { name: 'BBVA', last4: '1111', fingerprint: 'fp1' };
  const payments = {
    name: 'simulated', minCharge: 0,
    async createCheckout({ payment }) { return { sessionId: `cs_${payment.id}`, immediate: { paymentIntent: `pi_${payment.id}`, chargeId: `ch_${payment.id}`, amountTotal: payment.amount, currency: 'mxn' } }; },
    async retrieveCheckout() { return {}; }, async expireCheckout() {}, async chargeForIntent() { return 'ch'; },
    async refund(r) { refunds.push(r); return { id: `re_${refunds.length}` }; },
    async transfer(t) { transfers.push(t); return { id: `tr_${transfers.length}` }; },
    async createAccount() { return { id: 'acct_1' }; }, async accountLink() { return 'x'; },
    async retrieveAccount(id) { return { id, detailsSubmitted: true, payoutsEnabled: true, transfersActive: true, requirementsDue: 0, bank, payoutSchedule: { interval: 'daily', delayDays: 2 } }; },
    async loginLink() { return null; }, parseWebhook() { throw new Error('x'); },
  };
  const market = createMarket({ db, hub: nullHub(), now: () => clock, payments, ...opts });
  const mk = (u) => market.register({ username: u, password: 'clave-segura-1' }).user;
  const s = { db, market, refunds, transfers, seller: mk('tienda'), buyer: mk('ana'), admin: mk('soporte'), tick: (ms) => { clock += ms; }, setBank: (b) => { bank = b; } };
  db.run("UPDATE users SET role = 'admin' WHERE id = ?", s.admin.id);
  s.market.updateMe(s.seller.id, { pickupLocation: 'Metro Centro' });
  return s;
}

async function paidOrder(s, price = 40000) {
  const l = s.market.createListing(s.seller.id, { title: 'Carta rara', category: 'Pokémon', price });
  const o = s.market.buyNow(s.buyer.id, l.id);
  await s.market.checkout(s.buyer.id, { orderIds: [o.id], fulfillment: 'ship', address: { name: 'Ana', street: 'Calle 1', city: 'CDMX', state: 'CDMX', zip: '01000', phone: '5512345678' } });
  return o;
}

test('enlaces de rastreo por paquetería', () => {
  assert.match(trackingUrl('DHL', '123'), /dhl\.com.*tracking-id=123/);
  assert.match(trackingUrl('FedEx', '9'), /fedex\.com.*trknbr=9/);
  assert.match(trackingUrl('Estafeta', 'AB 1'), /google\.com\/search\?q=Estafeta%20rastreo%20AB%201/);
  assert.equal(trackingUrl('DHL', ''), null);
});

test('reporte del comprador retiene el depósito; soporte responde y lo libera', async (t) => {
  const s = setup({ newSellerHoldMs: 0 });
  t.after(() => s.market.stop());
  await s.market.connectOnboarding(s.seller.id);
  const o = await paidOrder(s);
  s.market.shipOrder(s.seller.id, o.id, { carrier: 'DHL', tracking: 'X1' });

  const tk = s.market.createTicket(s.buyer.id, { category: 'pedido', subject: 'Llegó dañado', body: 'La carta viene doblada', orderId: o.id });
  assert.equal(tk.order.hold, true);
  assert.equal(s.market.getOrder(s.buyer.id, o.id).supportTicket.id, tk.id);
  assert.throws(() => s.market.getTicket(s.seller.id, tk.id), /no encontrada/); // solo dueño y soporte
  assert.throws(() => s.market.createTicket(s.seller.id, { category: 'nada', subject: 'x', body: 'y' }), /categoría/);

  await s.market.deliverOrder(s.buyer.id, o.id);
  assert.equal(s.transfers.length, 0); // retenido por soporte

  const replied = s.market.replyTicket(s.admin.id, tk.id, { body: '¿Puedes mandar fotos?' });
  assert.equal(replied.status, 'answered');
  assert.equal(replied.messages.at(-1).isStaff, true);
  assert.ok(s.market.listNotifications(s.buyer.id).some((n) => n.body.includes('Soporte respondió')));

  await s.market.adminResolveOrder(s.admin.id, o.id, { action: 'release', note: 'Fotos revisadas' });
  assert.equal(s.transfers.length, 1);
  assert.equal(s.market.getTicket(s.buyer.id, tk.id).status, 'closed');
  assert.ok(s.market.adminAudit(s.admin.id).some((a) => a.action === 'order_released'));
});

test('soporte reembolsa un pedido retenido', async (t) => {
  const s = setup();
  t.after(() => s.market.stop());
  const o = await paidOrder(s, 30000);
  s.market.createTicket(s.buyer.id, { category: 'pedido', subject: 'Nunca llegó', body: 'Ya pasaron semanas', orderId: o.id });
  assert.equal(s.market.adminHeldOrders(s.admin.id).length, 1);
  await assert.rejects(s.market.adminResolveOrder(s.buyer.id, o.id, { action: 'refund' }), /Solo finanzas o administración/);
  const r = await s.market.adminResolveOrder(s.admin.id, o.id, { action: 'refund' });
  assert.equal(r.status, 'cancelled');
  assert.equal(r.refunded, true);
  assert.equal(s.refunds[0].amount, 30000 + 9900);
  assert.equal(s.market.adminHeldOrders(s.admin.id).length, 0);
});

test('si el vendedor no envía en 5 días, el comprador puede cancelar con reembolso', async (t) => {
  const s = setup();
  t.after(() => s.market.stop());
  const o = await paidOrder(s);
  await assert.rejects(s.market.cancelOrder(s.buyer.id, o.id), /Contacta al vendedor/);
  assert.equal(s.market.getOrder(s.buyer.id, o.id).lateShipment, false);
  s.tick(5 * DAY + 1000);
  assert.equal(s.market.getOrder(s.buyer.id, o.id).lateShipment, true);
  const c = await s.market.cancelOrder(s.buyer.id, o.id);
  assert.equal(c.status, 'cancelled');
  assert.equal(s.refunds[0].amount, 40000 + 9900);
  assert.equal(s.market.adminOverview(s.admin.id).lateShipments, 0);
});

test('cambio de cuenta bancaria de depósito: aviso al vendedor y a administración', async (t) => {
  const s = setup();
  t.after(() => s.market.stop());
  await s.market.connectOnboarding(s.seller.id);
  let st = await s.market.connectStatus(s.seller.id);
  assert.deepEqual(st.bank, { name: 'BBVA', last4: '1111' });
  assert.equal(st.newSeller, true);
  assert.equal(s.market.listNotifications(s.seller.id).filter((n) => n.body.includes('cuenta de depósito cambió')).length, 0);
  s.setBank({ name: 'Banco Raro', last4: '9999', fingerprint: 'fp2' });
  st = await s.market.connectStatus(s.seller.id);
  assert.equal(st.bank.last4, '9999');
  assert.ok(s.market.listNotifications(s.seller.id).some((n) => n.body.includes('Banco Raro •••• 9999')));
  assert.ok(s.market.listNotifications(s.admin.id).some((n) => n.body.includes('cambió su cuenta de depósito')));
  assert.ok(s.market.adminUsers(s.admin.id, 'tienda')[0].bank.includes('9999'));
});

test('panel admin: búsqueda de usuarios, faltas y ventas por día', async (t) => {
  const s = setup();
  t.after(() => s.market.stop());
  await paidOrder(s, 25000);
  s.db.run('UPDATE users SET strikes = 2 WHERE id = ?', s.buyer.id);
  const [u] = s.market.adminUsers(s.admin.id, 'ana');
  assert.equal(u.strikes, 2);
  assert.equal(u.purchases, 1);
  s.market.adminResetStrikes(s.admin.id, s.buyer.id);
  assert.equal(s.market.adminUsers(s.admin.id, 'ana')[0].strikes, 0);
  const ov = s.market.adminOverview(s.admin.id);
  assert.equal(ov.salesByDay.length, 14);
  assert.equal(ov.salesByDay.at(-1).amount, 25000);
  assert.throws(() => s.market.adminUsers(s.buyer.id, ''), /Solo administradores/);
});
