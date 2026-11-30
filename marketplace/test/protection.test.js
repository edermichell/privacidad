'use strict';
// Entregas, facturas, evidencias, antifraude de pujas y dinámicas del show.
const test = require('node:test');
const assert = require('node:assert/strict');
const { open } = require('../src/db');
const { createMarket } = require('../src/market');
const { nullHub } = require('../src/realtime');

const PW = 'Clave-Fuerte-2026!';
const address = { name: 'Ana', street: 'Calle 1', city: 'CDMX', state: 'CDMX', zip: '01000', phone: '5512345678' };
const tax = { rfc: 'xaxx010101000', name: 'Ana López', zip: '06600', regime: '616', use: 'G03', email: 'ana@example.com' };

function setup() {
  const db = open(':memory:');
  const market = createMarket({ db, hub: nullHub() });
  const seller = market.register({ username: 'tienda', password: PW }, { ip: '7.7.7.7' }).user;
  const buyer = market.register({ username: 'ana', password: PW }, { ip: '1.1.1.1' }).user;
  const admin = market.register({ username: 'jefa', password: PW }).user;
  db.run("UPDATE users SET role = 'admin' WHERE id = ?", admin.id);
  const listing = market.createListing(seller.id, { title: 'Holo', category: 'Pokémon', price: 50000, quantity: 5 });
  return { db, market, seller, buyer, admin, listing };
}

test('envío con foto de la guía como comprobante', async (t) => {
  const { market, seller, buyer, listing } = setup();
  t.after(() => market.stop());
  const o = market.buyNow(buyer.id, listing.id, {});
  await market.checkout(buyer.id, { orderIds: [o.id], fulfillment: 'ship', address });
  assert.throws(() => market.shipOrder(seller.id, o.id, { carrier: 'DHL', tracking: '123', proof: 'https://evil.example/x.png' }), { status: 400 });
  const shipped = market.shipOrder(seller.id, o.id, { carrier: 'DHL', tracking: '123', proof: '/uploads/aaaaaaaaaaaaaaaaaaaaaaaa.jpg' });
  assert.equal(shipped.shipProof, '/uploads/aaaaaaaaaaaaaaaaaaaaaaaa.jpg');
});

test('entrega en persona: 5 códigos incorrectos bloquean al vendedor; el comprador puede confirmar', async (t) => {
  const { market, seller, buyer, listing } = setup();
  t.after(() => market.stop());
  market.updateMe(seller.id, { pickupLocation: 'Metro' });
  const o = market.buyNow(buyer.id, listing.id, {});
  await market.checkout(buyer.id, { orderIds: [o.id], fulfillment: 'pickup' });
  const code = market.buyerOrders(buyer.id)[0].pickupCode;
  assert.match(code, /^\d{4}$/);
  assert.equal(market.sellerOrders(seller.id)[0].pickupCode, undefined); // el vendedor no lo ve
  const wrong = code === '0000' ? '1111' : '0000';
  for (let i = 0; i < 5; i++) await assert.rejects(market.deliverOrder(seller.id, o.id, { code: wrong }), { status: 400 });
  await assert.rejects(market.deliverOrder(seller.id, o.id, { code }), { status: 429 });
  const d = await market.deliverOrder(buyer.id, o.id);
  assert.equal(d.status, 'delivered');
});

test('facturas: datos fiscales validados, solicitud y folio fiscal', async (t) => {
  const { market, seller, buyer, listing } = setup();
  t.after(() => market.stop());
  assert.throws(() => market.updateMe(buyer.id, { taxInfo: { ...tax, rfc: 'ABC123' } }), /RFC inválido/);
  assert.throws(() => market.updateMe(buyer.id, { taxInfo: { ...tax, regime: '999' } }), /régimen/);
  assert.throws(() => market.updateMe(buyer.id, { taxInfo: { ...tax, zip: '12' } }), /C\.P\./);
  const o = market.buyNow(buyer.id, listing.id, {});
  assert.throws(() => market.requestInvoice(buyer.id, o.id), { status: 400 }); // sin pagar
  await market.checkout(buyer.id, { orderIds: [o.id], fulfillment: 'ship', address });
  assert.throws(() => market.requestInvoice(buyer.id, o.id), (e) => e.code === 'tax_required');
  market.updateMe(buyer.id, { taxInfo: tax });
  assert.equal(market.me(buyer.id).taxInfo.rfc, 'XAXX010101000');
  assert.throws(() => market.requestInvoice(seller.id, o.id), { status: 404 });
  const r = market.requestInvoice(buyer.id, o.id);
  assert.equal(r.invoice.status, 'requested');
  assert.equal(r.invoice.data.rfc, 'XAXX010101000');
  assert.ok(market.listNotifications(seller.id).some((n) => n.body.includes('pidió factura')));
  assert.throws(() => market.requestInvoice(buyer.id, o.id), /Ya solicitaste/);
  assert.throws(() => market.markInvoiceIssued(seller.id, o.id, { folio: 'no-es-uuid' }), /Folio fiscal inválido/);
  assert.throws(() => market.markInvoiceIssued(buyer.id, o.id, { folio: '6F9619FF-8B86-D011-B42D-00C04FC964FF' }), { status: 404 });
  const done = market.markInvoiceIssued(seller.id, o.id, { folio: '6f9619ff-8b86-d011-b42d-00c04fc964ff' });
  assert.equal(done.invoice.status, 'issued');
  assert.equal(done.invoice.folio, '6F9619FF-8B86-D011-B42D-00C04FC964FF');
  assert.ok(market.listNotifications(buyer.id).some((n) => n.body.includes('factura del pedido')));
  // Estado de cuenta del vendedor
  const st = market.sellerStatement(seller.id, {});
  assert.equal(st.totals.orders, 1);
  assert.equal(st.totals.sales, 50000);
  assert.equal(st.totals.commission, 2500);
  assert.equal(st.orders[0].invoice, 'issued');
});

test('soporte: fotos de evidencia solo del servidor y máximo 3', (t) => {
  const { market, buyer } = setup();
  t.after(() => market.stop());
  const img = '/uploads/bbbbbbbbbbbbbbbbbbbbbbbb.jpg';
  assert.throws(() => market.createTicket(buyer.id, { category: 'otro', subject: 'Ayuda', body: 'Mi paquete llegó roto', images: [img, img, img, img] }), /Máximo 3/);
  assert.throws(() => market.createTicket(buyer.id, { category: 'otro', subject: 'Ayuda', body: 'Mi paquete llegó roto', images: ['javascript:alert(1)'] }), { status: 400 });
  const tk = market.createTicket(buyer.id, { category: 'otro', subject: 'Ayuda', body: 'Mi paquete llegó roto', images: [img] });
  assert.deepEqual(tk.messages[0].images, [img]);
  const r = market.replyTicket(buyer.id, tk.id, { body: 'Otra foto', images: [img, img] });
  assert.equal(r.messages[1].images.length, 2);
});

test('antifraude: puja desde la IP del vendedor marca la subasta y avisa a administración', (t) => {
  const { market, seller, buyer, admin } = setup();
  t.after(() => market.stop());
  const show = market.createShow(seller.id, { title: 'Show', category: 'Pokémon', goLive: true });
  const l = market.createListing(seller.id, { title: 'Carta', category: 'Pokémon', price: 10000, quantity: 1 });
  const a = market.startAuction(seller.id, show.id, { listingId: l.id, startBid: 1000, duration: 60 });
  market.bid(buyer.id, a.id, undefined, { ip: '1.1.1.1' }); // IP propia: nada
  assert.equal(market.adminSecurity(admin.id).shillSuspects.length, 0);
  const alt = market.register({ username: 'cuenta_alterna', password: PW }).user;
  market.bid(alt.id, a.id, undefined, { ip: '7.7.7.7' }); // misma IP que el vendedor
  const sec = market.adminSecurity(admin.id);
  assert.equal(sec.shillSuspects.length, 1);
  assert.deepEqual(sec.shillSuspects[0].bidders, ['cuenta_alterna']);
  assert.ok(market.listNotifications(admin.id).some((n) => n.body.includes('Posible puja del propio vendedor')));
});

test('dinámicas: ruleta del sorteo con el ganador y top del show', async (t) => {
  const { market, seller, buyer, listing } = setup();
  t.after(() => market.stop());
  const show = market.createShow(seller.id, { title: 'Show', category: 'Pokémon', goLive: true });
  const g = market.createGiveaway(seller.id, show.id, { title: 'Sobre gratis' });
  const users = [buyer, ...['bb1', 'bb2', 'bb3'].map((n) => market.register({ username: n, password: PW }).user)];
  for (const u of users) market.enterGiveaway(u.id, g.id);
  const drawn = market.drawGiveaway(seller.id, g.id);
  assert.equal(drawn.wheel.length, 4);
  assert.ok(drawn.wheel.includes(drawn.winner.username));
  market.buyNow(buyer.id, listing.id, { quantity: 2, showId: show.id });
  market.buyNow(users[1].id, listing.id, { quantity: 1, showId: show.id });
  const top = market.showLeaderboard(show.id);
  assert.deepEqual(top.map((r) => [r.user.username, r.spent]), [['ana', 100000], ['bb1', 50000]]);
});
