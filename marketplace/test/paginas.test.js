'use strict';
// Pedidos y ventas por páginas (cursor "before") y sesiones que vencen por inactividad.
const test = require('node:test');
const assert = require('node:assert/strict');
const { open } = require('../src/db');
const { createMarket } = require('../src/market');

const PW = 'Clave-Fuerte-2026!';
const DAY = 24 * 60 * 60 * 1000;
function setup() {
  let clock = new Date(2026, 11, 1, 12).getTime();
  const hub = { toShow() {}, toUser() {}, viewers: () => 0, onViewersChange() {}, handleUpgrade() {}, close() {} };
  const db = open(':memory:');
  const market = createMarket({ db, hub, now: () => clock });
  const seller = market.register({ username: 'tienda', password: PW }).user;
  const buyer = market.register({ username: 'ana', password: PW }).user;
  const order = (status) => db.run(`INSERT INTO orders (buyer_id, seller_id, title, source, price, quantity, commission, seller_net, status, created_at, paid_at)
    VALUES (?, ?, 'x', 'buy_now', 100, 1, 5, 95, ?, ?, ?)`, buyer.id, seller.id, status, clock, clock);
  return { db, market, seller, buyer, order, tick: (ms) => { clock += ms; } };
}

test('mis pedidos: grupos con conteo y páginas sin huecos ni repetidos', (t) => {
  const { market: m, buyer, order } = setup();
  t.after(() => m.stop());
  for (let i = 0; i < 75; i++) order('delivered');
  for (let i = 0; i < 4; i++) order('pending_payment');
  order('shipped'); order('paid'); order('cancelled');

  const p1 = m.buyerOrders(buyer.id, { group: 'done' });
  assert.deepEqual(p1.counts, { done: 75, pay: 4, active: 2, cancelled: 1 });
  assert.equal(p1.items.length, 30); assert.equal(p1.more, true);
  const seen = new Set(p1.items.map((o) => o.id));
  let page = p1;
  while (page.more) {
    page = m.buyerOrders(buyer.id, { group: 'done', before: page.items[page.items.length - 1].id });
    page.items.forEach((o) => { assert.ok(!seen.has(o.id), 'sin repetidos'); seen.add(o.id); });
  }
  assert.equal(seen.size, 75, 'llegan todos');
  assert.ok([...seen].every((id, i, a) => !i || a[i - 1] > id), 'del más nuevo al más viejo');
  // "Por pagar" se entrega completo (se agrupa para el envío combinado)
  assert.equal(m.buyerOrders(buyer.id, { group: 'pay', limit: 1 }).items.length, 4);
  assert.equal(m.buyerOrders(buyer.id, { group: 'active' }).items.length, 2);
  assert.equal(m.buyerOrders(buyer.id, { group: 'done', limit: 500 }).items.length, 75, 'el límite máximo es 100');
  assert.equal(m.buyerOrders(buyer.id, { group: 'done', limit: 500, before: 'x; DROP' }).items.length, 75, 'cursor inválido se ignora');
  assert.throws(() => m.buyerOrders(buyer.id, { group: 'todo' }), /Grupo inválido/);
  // Sin opciones: el arreglo de siempre
  assert.ok(Array.isArray(m.buyerOrders(buyer.id)));
});

test('mis ventas: páginas por estado; "por preparar" completo; cada quien ve lo suyo', (t) => {
  const { market: m, seller, buyer, order } = setup();
  t.after(() => m.stop());
  for (let i = 0; i < 45; i++) order('delivered');
  for (let i = 0; i < 40; i++) order('paid');
  const d = m.sellerOrders(seller.id, 'delivered', {});
  assert.equal(d.items.length, 30); assert.equal(d.more, true);
  assert.equal(d.counts.delivered, 45); assert.equal(d.counts.paid, 40);
  const d2 = m.sellerOrders(seller.id, 'delivered', { before: d.items[29].id });
  assert.equal(d2.items.length, 15); assert.equal(d2.more, false);
  assert.equal(m.sellerOrders(seller.id, 'paid', { limit: 5 }).items.length, 40, 'por preparar va completo');
  assert.equal(m.sellerOrders(buyer.id, 'delivered', {}).items.length, 0, 'el comprador no ve ventas ajenas');
  assert.throws(() => m.sellerOrders(seller.id, 'robado', {}), /Estado inválido/);
});

test('sesiones: se cierran tras 14 días sin uso y se purgan', (t) => {
  const { market: m, tick, db } = setup();
  t.after(() => m.stop());
  const a = m.login({ username: 'ana', password: PW }).token;
  const b = m.login({ username: 'tienda', password: PW }).token;
  // Usar la sesión cada 10 días la mantiene viva (hasta el máximo de 30 días)
  tick(10 * DAY); assert.ok(m.userByToken(a));
  tick(10 * DAY); assert.ok(m.userByToken(a));
  // La otra no se usó en 20 días: ya venció
  assert.equal(m.userByToken(b), null);
  tick(9 * DAY); assert.ok(m.userByToken(a), 'día 29: sigue');
  tick(2 * DAY); assert.equal(m.userByToken(a), null, 'día 31: vence por edad');
  // La purga periódica borra las vencidas sin esperar a que alguien las use
  m.login({ username: 'ana', password: PW });
  m.login({ username: 'tienda', password: PW });
  tick(15 * DAY);
  m.login({ username: 'ana', password: PW });
  assert.equal(m.purgeSessions(), 4, 'las 2 del registro y las 2 sin uso');
  assert.equal(db.get('SELECT COUNT(*) n FROM sessions').n, 1);
});
