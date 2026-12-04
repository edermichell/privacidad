'use strict';
// Borrar shows programados e invitaciones de vendedor fundador (comisión especial por tiempo limitado).
const test = require('node:test');
const assert = require('node:assert/strict');
const { open } = require('../src/db');
const { createMarket } = require('../src/market');
const { nullHub } = require('../src/realtime');

const PW = 'Clave-Fuerte-2026!';
const DAY = 24 * 3600 * 1000;

function setup() {
  const db = open(':memory:');
  let t = Date.parse('2026-12-01T12:00:00Z');
  const clock = { now: () => t, add: (ms) => { t += ms; } };
  const market = createMarket({ db, hub: nullHub(), now: clock.now, commissionRate: 0.05 });
  const [seller, ana, admin] = ['tienda', 'ana', 'jefa'].map((n) => market.register({ username: n, password: PW }).user);
  db.run("UPDATE users SET role = 'admin' WHERE id = ?", admin.id);
  return { db, market, clock, seller, ana, admin };
}

test('borrar show programado: desaparece, avisa a quien pidió recordatorio y solo lo puede hacer el dueño', (t) => {
  const s = setup();
  t.after(() => s.market.stop());
  const sh = s.market.createShow(s.seller.id, { title: 'Show de prueba', category: 'Pokémon', scheduledAt: s.clock.now() + DAY });
  s.market.remind(s.ana.id, sh.id, true);
  assert.throws(() => s.market.deleteShow(s.ana.id, sh.id), /no es tuya|no encontrad/i);
  const r = s.market.deleteShow(s.seller.id, sh.id);
  assert.deepEqual(r, { ok: true, deleted: true });
  assert.equal(s.db.get('SELECT 1 x FROM shows WHERE id = ?', sh.id), undefined);
  assert.ok(s.market.listNotifications(s.ana.id).some((n) => n.body.includes('canceló') && n.body.includes('Show de prueba')));
  assert.equal(s.market.dashboard(s.seller.id).upcoming.length, 0);
});

test('borrar show: no se puede en vivo ni terminado; con movimientos se cancela sin perder historial', (t) => {
  const s = setup();
  t.after(() => s.market.stop());
  const live = s.market.createShow(s.seller.id, { title: 'En vivo', category: 'Pokémon', goLive: true });
  assert.throws(() => s.market.deleteShow(s.seller.id, live.id), /Termina la transmisión/);
  s.market.endShow(s.seller.id, live.id);
  assert.throws(() => s.market.deleteShow(s.seller.id, live.id), /ya terminó/);
  // Programado con un pedido ligado (p. ej. compra directa anticipada): se marca terminado
  const sh = s.market.createShow(s.seller.id, { title: 'Con venta', category: 'Pokémon', scheduledAt: s.clock.now() + DAY });
  const l = s.market.createListing(s.seller.id, { title: 'Carta', category: 'Pokémon', price: 10000, quantity: 2 });
  s.market.buyNow(s.ana.id, l.id, { quantity: 1 });
  s.db.run('UPDATE orders SET show_id = ?', sh.id);
  const r = s.market.deleteShow(s.seller.id, sh.id);
  assert.deepEqual(r, { ok: true, deleted: false });
  assert.equal(s.db.get('SELECT status FROM shows WHERE id = ?', sh.id).status, 'ended');
});

test('invitación de fundador: solo admin, se canjea una vez y aplica la comisión especial mientras dura', (t) => {
  const s = setup();
  t.after(() => s.market.stop());
  assert.throws(() => s.market.createSellerInvite(s.seller.id, { feePct: 0 }), /administrador|permiso|autorizad/i);
  assert.throws(() => s.market.createSellerInvite(s.admin.id, { feePct: 8 }), /entre 0% y 5%/);
  const inv = s.market.createSellerInvite(s.admin.id, { feePct: 1, days: 30, maxUses: 1, note: 'Juan' });
  assert.match(inv.code, /^[A-Z0-9]{8}$/);
  assert.equal(inv.active, true);
  assert.deepEqual(s.market.sellerInviteInfo(inv.code.toLowerCase()), { valid: true, feePct: 1, days: 30, baseFeePct: 5 });
  assert.equal(s.market.sellerInviteInfo('NOEXISTE').valid, false);

  // Antes de canjear: 5%
  const l = s.market.createListing(s.seller.id, { title: 'Carta', category: 'Pokémon', price: 100000, quantity: 5 });
  s.market.buyNow(s.ana.id, l.id, { quantity: 1 });
  assert.equal(s.db.get('SELECT commission FROM orders ORDER BY id DESC LIMIT 1').commission, 5000);

  const r = s.market.redeemSellerInvite(s.seller.id, inv.code);
  assert.equal(r.feePct, 1);
  assert.equal(r.until, s.clock.now() + 30 * DAY);
  assert.throws(() => s.market.redeemSellerInvite(s.ana.id, inv.code), /no es válida|ya se usó/);
  assert.equal(s.market.sellerInviteInfo(inv.code).valid, false);
  assert.ok(s.market.badgesOf(s.seller.id).some((b) => b.key === 'founder'));
  assert.equal(s.market.me(s.seller.id).founder, true);
  const d = s.market.dashboard(s.seller.id);
  assert.equal(d.commissionRate, 0.01);
  assert.equal(d.baseCommissionRate, 0.05);
  assert.equal(d.founder.feeUntil, r.until);

  // Con la invitación: 1%
  s.market.buyNow(s.ana.id, l.id, { quantity: 1 });
  assert.equal(s.db.get('SELECT commission FROM orders ORDER BY id DESC LIMIT 1').commission, 1000);
  // Al vencer vuelve la comisión normal, pero conserva la insignia
  s.clock.add(31 * DAY);
  s.db.run("UPDATE orders SET status = 'paid', paid_at = 1");
  s.market.buyNow(s.ana.id, l.id, { quantity: 1 });
  assert.equal(s.db.get('SELECT commission FROM orders ORDER BY id DESC LIMIT 1').commission, 5000);
  assert.equal(s.market.dashboard(s.seller.id).founder.feeUntil, null);
  assert.ok(s.market.badgesOf(s.seller.id).some((b) => b.key === 'founder'));
});

test('invitación: varios usos, una por cuenta, revocar y vencimiento', (t) => {
  const s = setup();
  t.after(() => s.market.stop());
  const inv = s.market.createSellerInvite(s.admin.id, { feePct: 0, days: 90, maxUses: 3, validDays: 7 });
  s.market.redeemSellerInvite(s.seller.id, inv.code);
  assert.throws(() => s.market.redeemSellerInvite(s.seller.id, inv.code), /ya usó una invitación/);
  const inv2 = s.market.createSellerInvite(s.admin.id, { feePct: 0 });
  assert.throws(() => s.market.redeemSellerInvite(s.seller.id, inv2.code), /ya usó una invitación/);
  s.market.revokeSellerInvite(s.admin.id, inv2.code);
  assert.throws(() => s.market.redeemSellerInvite(s.ana.id, inv2.code), /no es válida/);
  s.clock.add(8 * 24 * 3600 * 1000);
  assert.throws(() => s.market.redeemSellerInvite(s.ana.id, inv.code), /no es válida/);
  const list = s.market.listSellerInvites(s.admin.id);
  assert.equal(list.length, 2);
  assert.ok(list.every((v) => !v.active));
  assert.throws(() => s.market.listSellerInvites(s.seller.id));
});
