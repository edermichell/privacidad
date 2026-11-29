'use strict';
// Panel de administración: pedidos, detalle de usuario, finanzas, exportación CSV y avisos.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { open } = require('../src/db');
const { createMarket } = require('../src/market');
const { nullHub } = require('../src/realtime');
const { createApp } = require('../server');

const PW = 'Clave-Fuerte-2026!';
const address = { name: 'Ana', street: 'Calle 1', city: 'CDMX', state: 'CDMX', zip: '01000', phone: '5512345678' };

async function scenario() {
  const db = open(':memory:');
  const market = createMarket({ db, hub: nullHub() });
  const admin = market.register({ username: 'jefa', password: PW }).user;
  db.run("UPDATE users SET role = 'admin' WHERE id = ?", admin.id);
  const seller = market.register({ username: 'tienda', password: PW }).user;
  const buyer = market.register({ username: 'ana', password: PW }, { ip: '1.2.3.4' }).user;
  const l = market.createListing(seller.id, { title: '=HYPERLINK("http://evil")', category: 'Pokémon', price: 20000, quantity: 5 });
  const paid = market.buyNow(buyer.id, l.id, {});
  await market.checkout(buyer.id, { orderIds: [paid.id], fulfillment: 'ship', address });
  const unpaid = market.buyNow(buyer.id, l.id, {});
  return { db, market, admin, seller, buyer, paid, unpaid };
}

test('admin: pedidos con filtros y búsqueda', async (t) => {
  const { db, market, admin, buyer, paid, unpaid } = await scenario();
  t.after(() => market.stop());
  const all = market.adminOrders(admin.id);
  assert.equal(all.counts.todos, 2);
  assert.equal(all.counts.por_pagar, 1);
  assert.equal(all.counts.por_enviar, 1);
  assert.deepEqual(market.adminOrders(admin.id, { filter: 'por_pagar' }).orders.map((o) => o.id), [unpaid.id]);
  assert.deepEqual(market.adminOrders(admin.id, { q: `#${paid.id}` }).orders.map((o) => o.id), [paid.id]);
  assert.equal(market.adminOrders(admin.id, { q: '@ana' }).orders.length, 2);
  assert.equal(market.adminOrders(admin.id, { q: "' OR 1=1 --" }).orders.length, 0);
  db.run("UPDATE orders SET charge_status = 'failed' WHERE id = ?", unpaid.id);
  assert.equal(market.adminOrders(admin.id).counts.cobro_rechazado, 1);
  assert.equal(market.adminOverview(admin.id).failedCharges, 1);
  assert.throws(() => market.adminOrders(buyer.id), { status: 403 });
});

test('admin: detalle de usuario y cerrar sus sesiones', async (t) => {
  const { db, market, admin, buyer } = await scenario();
  t.after(() => market.stop());
  const d = market.adminUserDetail(admin.id, buyer.id);
  assert.equal(d.username, 'ana');
  assert.equal(d.stats.purchases, 1);
  assert.equal(d.stats.unpaid, 1);
  assert.equal(d.ips[0].ip, '1.2.3.4');
  assert.equal(d.orders.length, 2);
  assert.ok(db.get('SELECT COUNT(*) n FROM sessions WHERE user_id = ?', buyer.id).n > 0);
  assert.ok(market.adminLogoutUser(admin.id, buyer.id).closed > 0);
  assert.equal(db.get('SELECT COUNT(*) n FROM sessions WHERE user_id = ?', buyer.id).n, 0);
  assert.throws(() => market.adminUserDetail(buyer.id, admin.id), { status: 403 });
});

test('admin: finanzas del mes y CSV protegido contra fórmulas', async (t) => {
  const { market, admin, buyer } = await scenario();
  t.after(() => market.stop());
  const f = market.adminFinance(admin.id);
  assert.equal(f.month.orders, 1);
  assert.equal(f.month.gmv, 20000);
  assert.equal(f.month.commission, 1000);
  assert.equal(f.inTransit.count, 1);
  assert.equal(f.topSellers[0].username, 'tienda');
  const csv = market.adminExportCsv(admin.id, {});
  assert.ok(csv.startsWith('﻿Pedido,Fecha de pago'));
  const lines = csv.split('\r\n');
  assert.equal(lines.length, 2); // encabezado + el pedido pagado (el no pagado no entra)
  assert.ok(lines[1].includes(`"'=HYPERLINK(""http://evil"")"`)); // la fórmula queda como texto
  assert.ok(lines[1].includes('200.00,'));
  assert.throws(() => market.adminExportCsv(buyer.id, {}), { status: 403 });
});

test('admin: avisos generales con audiencia, enlace seguro y límite diario', async (t) => {
  const { market, admin, seller, buyer } = await scenario();
  t.after(() => market.stop());
  assert.equal(market.adminBroadcast(admin.id, { body: 'Sábado maratón de subastas', audience: 'sellers' }).sent, 1);
  assert.ok(market.listNotifications(seller.id).some((n) => n.body === '📣 Sábado maratón de subastas'));
  assert.ok(!market.listNotifications(buyer.id).some((n) => n.body.startsWith('📣')));
  assert.throws(() => market.adminBroadcast(admin.id, { body: 'Hola a todos', link: 'javascript:alert(1)' }), { status: 400 });
  assert.throws(() => market.adminBroadcast(admin.id, { body: 'Hola a todos', link: 'https://evil.example' }), { status: 400 });
  assert.throws(() => market.adminBroadcast(buyer.id, { body: 'Soy admin' }), { status: 403 });
  for (let i = 0; i < 4; i++) market.adminBroadcast(admin.id, { body: `Aviso número ${i}`, link: '#/explorar' });
  assert.throws(() => market.adminBroadcast(admin.id, { body: 'Uno más' }), { status: 429 });
});

test('admin: el CSV se descarga por HTTP solo para administradores', async (t) => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'remate-admin-'));
  const { server, db } = createApp({ dataDir, rateLimits: false, backups: false });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => { server.close(); fs.rmSync(dataDir, { recursive: true, force: true }); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const reg = await fetch(`${base}/api/auth/register`, { method: 'POST', headers: { Origin: base, 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'jefa', password: PW }) });
  const cookie = reg.headers.get('set-cookie').split(';')[0];
  const denied = await fetch(`${base}/api/admin/export.csv`, { headers: { Cookie: cookie } });
  assert.equal(denied.status, 403);
  db.run("UPDATE users SET role = 'admin' WHERE username = 'jefa'");
  const res = await fetch(`${base}/api/admin/export.csv`, { headers: { Cookie: cookie } });
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /^text\/csv/);
  assert.match(res.headers.get('content-disposition'), /attachment; filename="remate-live-ventas-/);
  assert.ok((await res.text()).includes('Pedido,Fecha de pago'));
});
