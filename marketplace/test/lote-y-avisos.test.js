'use strict';
// Acciones en lote del vendedor, estado de cuenta en CSV y avisos push ligados a la sesión.
const test = require('node:test');
const assert = require('node:assert/strict');
const { open } = require('../src/db');
const { createMarket } = require('../src/market');
const { createPush } = require('../src/push');

const PW = 'Clave-Fuerte-2026!';
function setup({ push = null } = {}) {
  let clock = new Date(2026, 11, 10, 12).getTime();
  const hub = { toShow() {}, toUser() {}, viewers: () => 0, onViewersChange() {}, handleUpgrade() {}, close() {} };
  const db = open(':memory:');
  const market = createMarket({ db, hub, now: () => clock, push });
  const seller = market.register({ username: 'tienda', password: PW }).user;
  const other = market.register({ username: 'otra_tienda', password: PW }).user;
  const ana = market.register({ username: 'ana', password: PW }).user;
  const item = (sid, title, price = 50000, extra = {}) => market.createListing(sid, { title, category: 'Pokémon', price, quantity: 1, allowBuyNow: true, ...extra });
  return { db, market, seller, other, ana, item, tick: (ms) => { clock += ms; } };
}
const status = (db, id) => db.get('SELECT status FROM listings WHERE id = ?', id).status;
const price = (db, id) => db.get('SELECT price FROM listings WHERE id = ?', id).price;

test('lote: archivar, restaurar y precio en %; lo ajeno o en subasta se omite', (t) => {
  const { market: m, db, seller, other, ana, item } = setup();
  t.after(() => m.stop());
  const a = item(seller.id, 'Carta A', 50000); const b = item(seller.id, 'Carta B', 12345); const c = item(seller.id, 'Carta C', 150);
  const ajena = item(other.id, 'Ajena', 90000);
  db.run("UPDATE listings SET status = 'in_auction' WHERE id = ?", c.id);
  m.setFavorite(ana.id, a.id, true);

  let r = m.bulkListings(seller.id, { ids: [a.id, b.id, c.id, ajena.id, 999999], action: 'archive' });
  assert.deepEqual(r, { done: 2, skipped: 3 });
  assert.equal(status(db, a.id), 'archived'); assert.equal(status(db, c.id), 'in_auction'); assert.equal(status(db, ajena.id), 'available');
  r = m.bulkListings(seller.id, { ids: [a.id, b.id], action: 'restore' });
  assert.equal(r.done, 2); assert.equal(status(db, a.id), 'available');

  // -10 %: redondeado al peso; avisa a favoritos
  r = m.bulkListings(seller.id, { ids: [a.id, b.id, ajena.id], action: 'price', pct: -10 });
  assert.deepEqual(r, { done: 2, skipped: 1 });
  assert.equal(price(db, a.id), 45000); assert.equal(price(db, b.id), 11100); assert.equal(price(db, ajena.id), 90000);
  assert.ok(db.get("SELECT 1 FROM notifications WHERE user_id = ? AND body LIKE '📉%'", ana.id), 'aviso de baja de precio');
  // Nunca menos de $1
  const d = item(seller.id, 'Barata', 100);
  m.bulkListings(seller.id, { ids: [d.id], action: 'price', pct: -90 });
  assert.equal(price(db, d.id), 100);

  for (const bad of [{ ids: [], action: 'archive' }, { ids: Array(101).fill(a.id), action: 'archive' }, { ids: ['x'], action: 'archive' },
    { ids: [a.id], action: 'borrar' }, { ids: [a.id], action: 'price', pct: 0 }, { ids: [a.id], action: 'price', pct: -95 }, { ids: [a.id], action: 'price', pct: 2.5 }]) {
    assert.throws(() => m.bulkListings(seller.id, bad), { status: 400 }, JSON.stringify(bad).slice(0, 60));
  }
});

test('estado de cuenta CSV: totales, BOM y sin fórmulas de Excel', (t) => {
  const { market: m, db, seller, ana } = setup();
  t.after(() => m.stop());
  const when = new Date(2026, 11, 5).getTime();
  const ins = (title, p) => db.run(`INSERT INTO orders (buyer_id, seller_id, title, source, price, quantity, commission, seller_net, status, created_at, paid_at)
    VALUES (?, ?, ?, 'buy_now', ?, 1, ?, ?, 'paid', ?, ?)`, ana.id, seller.id, title, p, p * 0.08, p * 0.92, when, when);
  ins('=HYPERLINK("http://mal")', 10000); ins('Carta, "rara"', 25000);
  const { month, csv } = m.sellerStatementCsv(seller.id, { month: '2026-12' });
  assert.equal(month, '2026-12');
  assert.equal(csv.charCodeAt(0), 0xfeff);
  const lines = csv.slice(1).split('\r\n');
  assert.equal(lines.length, 4);
  assert.ok(lines[1].includes(`"'=HYPERLINK(""http://mal"")"`), lines[1]);
  assert.ok(lines[2].includes('"Carta, ""rara"""'));
  assert.ok(lines[3].startsWith('Totales,,,2 pedidos,,350.00,'), lines[3]);
  // Otro vendedor no ve estos pedidos
  assert.equal(m.sellerStatementCsv(ana.id, { month: '2026-12' }).csv.split('\r\n').length, 2);
});

test('push: al cerrar, revocar o vencer la sesión el aparato deja de recibir avisos', async (t) => {
  const push = createPush({ sender: async () => {} });
  const { market: m, db, ana } = setup({ push });
  t.after(() => m.stop());
  const sub = (n) => ({ endpoint: `https://fcm.googleapis.com/fcm/send/dev${n}`, keys: { p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) } });
  const devices = () => db.get('SELECT COUNT(*) n FROM push_subscriptions WHERE user_id = ?', ana.id).n;
  const t1 = m.login({ username: 'ana', password: PW }).token;
  const t2 = m.login({ username: 'ana', password: PW }).token;
  const t3 = m.login({ username: 'ana', password: PW }).token;
  m.pushSubscribe(ana.id, { subscription: sub(1), token: t1 });
  m.pushSubscribe(ana.id, { subscription: sub(2), token: t2 });
  m.pushSubscribe(ana.id, { subscription: sub(3), token: t3 });
  db.run('INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth, created_at) VALUES (?, ?, ?, ?, ?)', ana.id, 'https://fcm.googleapis.com/fcm/send/viejo', 'B'.repeat(87), 'a'.repeat(22), 1);
  assert.equal(devices(), 4);
  m.logout(t1, { userId: ana.id, endpoint: sub(1).endpoint });
  assert.equal(devices(), 3, 'cerrar sesión quita su aviso');
  // Revocar otra sesión desde la lista
  const h2 = require('node:crypto').createHash('sha256').update(t2).digest('hex');
  const s2 = db.get('SELECT rowid id FROM sessions WHERE token = ?', h2);
  m.revokeSession(ana.id, s2.id, t3);
  assert.equal(devices(), 2);
  // "Cerrar las demás": queda solo el aviso de esta sesión (las antiguas sin sesión también se quitan)
  const t4 = m.login({ username: 'ana', password: PW }).token;
  m.pushSubscribe(ana.id, { subscription: sub(2), token: t4 });
  m.logoutOthers(ana.id, t3);
  assert.deepEqual(db.all('SELECT endpoint FROM push_subscriptions WHERE user_id = ?', ana.id).map((r) => r.endpoint), [sub(3).endpoint]);
  // Cambiar de usuario en el mismo aparato: el aviso pasa al nuevo
  const tb = m.login({ username: 'tienda', password: PW }).token;
  const tienda = m.userByToken(tb);
  m.pushSubscribe(tienda.id, { subscription: sub(3), token: tb });
  assert.equal(devices(), 0);
});

test('tienda suspendida: sus publicaciones salen del catálogo, búsqueda y sugerencias; no acepta ofertas', (t) => {
  const { market: m, db, seller, ana, item } = setup();
  t.after(() => m.stop());
  const l = item(seller.id, 'Charizard suspendido', 50000);
  assert.equal(m.listListings({ q: 'charizard' }).length, 1);
  db.run('UPDATE users SET suspended_at = 1 WHERE id = ?', seller.id);
  assert.equal(m.listListings({ q: 'charizard' }).length, 0);
  assert.equal(m.listListings({ ids: String(l.id) }).length, 0, 'tampoco en "vistos recientemente"');
  assert.equal(m.search('charizard').listings.length, 0);
  assert.equal(m.suggest('charizard').titles.length, 0);
  assert.equal(m.listListings({ mine: seller.id }).length, 1, 'el vendedor sí ve su inventario');
  assert.throws(() => m.makeOffer(ana.id, l.id, { amount: 40000 }), { status: 403 });
});
