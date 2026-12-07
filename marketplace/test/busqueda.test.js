'use strict';
// Búsqueda sin acentos y por palabras, sugerencias y meta de ventas del mes.
const test = require('node:test');
const assert = require('node:assert/strict');
const { open } = require('../src/db');
const { createMarket } = require('../src/market');

const PW = 'Clave-Fuerte-2026!';
function setup() {
  let clock = new Date(2026, 11, 15, 12).getTime();
  const hub = { toShow() {}, toUser() {}, viewers: () => 0, onViewersChange() {}, handleUpgrade() {}, close() {} };
  const db = open(':memory:');
  const market = createMarket({ db, hub, now: () => clock, sellerSignup: true });
  const seller = market.register({ username: 'cartas_mx', password: PW }).user;
  market.becomeSeller(seller.id, { storeName: 'Cartas Ñandú', categories: ['Pokémon'], experience: 'facebook', acceptTerms: true });
  const item = (title, extra = {}) => market.createListing(seller.id, { title, category: 'Pokémon', price: 50000, quantity: 1, allowBuyNow: true, ...extra });
  return { db, market, seller, item, tick: (ms) => { clock += ms; } };
}

test('búsqueda: sin acentos ni mayúsculas, por palabras y con comodines como texto', (t) => {
  const { market: m, item, db } = setup();
  t.after(() => m.stop());
  item('Pikachu Pokémon holográfica'); item('Caja sellada 100% original'); item('Charizard_ex SIR');
  assert.deepEqual(m.search('POKEMON holografica').listings.map((x) => x.title), ['Pikachu Pokémon holográfica']);
  assert.deepEqual(m.search('holografica pikachu').listings.length, 1, 'el orden de las palabras no importa');
  assert.equal(m.search('pikachu charizard').listings.length, 0, 'todas las palabras deben estar');
  assert.deepEqual(m.search('100%').listings.map((x) => x.title), ['Caja sellada 100% original']);
  assert.equal(m.search('%').listings.length, 1, '% no es comodín');
  assert.equal(m.search('_').listings.length, 1, '_ no es comodín');
  assert.equal(m.search('nandu').users[0].username, 'cartas_mx', 'tiendas por nombre sin acentos');
  // Cuentas borradas o suspendidas no aparecen
  const x = m.register({ username: 'cartas_falsas', password: PW }).user;
  assert.equal(m.search('cartas').users.length, 2);
  db.run('UPDATE users SET suspended_at = 1 WHERE id = ?', x.id);
  assert.equal(m.search('cartas').users.length, 1);
  db.run('UPDATE users SET suspended_at = NULL, deleted_at = 1 WHERE id = ?', x.id);
  assert.equal(m.search('cartas').users.length, 1);
});

test('sugerencias: categorías, tiendas y títulos sin repetir', (t) => {
  const { market: m, item } = setup();
  t.after(() => m.stop());
  item('Booster Pokémon'); item('booster pokemon'); item('Booster Yu-Gi-Oh!', { category: 'Yu-Gi-Oh!' });
  const r = m.suggest('poke');
  assert.deepEqual(r.categories, ['Pokémon']);
  assert.equal(r.titles.length, 1, 'títulos iguales (sin acentos) se juntan');
  assert.deepEqual(m.suggest('cartas').users.map((u) => u.username), ['cartas_mx']);
  assert.deepEqual(m.suggest('p'), { categories: [], users: [], titles: [] });
});

test('meta del mes: progreso, lo que falta por día y validación', (t) => {
  const { market: m, seller, db } = setup();
  t.after(() => m.stop());
  let g = m.monthGoal(seller.id);
  assert.equal(g.goal, null); assert.equal(g.month, 'diciembre'); assert.equal(g.daysLeft, 17);
  assert.throws(() => m.setSalesGoal(seller.id, { goal: 50 }), (e) => e.status === 400);
  assert.throws(() => m.setSalesGoal(seller.id, { goal: 1.5 }), (e) => e.status === 400);
  const buyer = m.register({ username: 'compradora', password: PW }).user;
  assert.throws(() => m.setSalesGoal(buyer.id, { goal: 100000 }), (e) => e.status === 403);
  g = m.setSalesGoal(seller.id, { goal: 1000000 });
  assert.equal(g.goal, 1000000); assert.equal(g.pct, 0);
  // Una venta pagada hoy cuenta; una del mes pasado no.
  const now = new Date(2026, 11, 15, 12).getTime();
  const ins = (paid, amount) => db.run(`INSERT INTO orders (buyer_id, seller_id, listing_id, title, source, price, quantity, status, created_at, paid_at, seller_net, commission)
    VALUES (?, ?, NULL, 'x', 'buy_now', ?, 1, 'paid', ?, ?, 0, 0)`, buyer.id, seller.id, amount, paid, paid);
  ins(now, 250000); ins(new Date(2026, 10, 20).getTime(), 900000);
  g = m.monthGoal(seller.id);
  assert.equal(g.revenue, 250000); assert.equal(g.pct, 25); assert.equal(g.perDay, Math.ceil(750000 / 17));
  assert.equal(g.last7[6].amount, 250000);
  assert.equal(m.setSalesGoal(seller.id, { goal: 0 }).goal, null);
});
