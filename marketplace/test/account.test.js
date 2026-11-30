'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { open } = require('../src/db');
const { createMarket } = require('../src/market');
const { nullHub } = require('../src/realtime');
const totp = require('../src/totp');

function setup() {
  let clock = 1_800_000_000_000;
  const db = open(':memory:');
  const market = createMarket({ db, hub: nullHub(), now: () => clock });
  const mk = (u) => market.register({ username: u, password: 'clave-segura-1' }, { ip: '10.0.0.1' }).user;
  return { db, market, ana: mk('ana'), tienda: mk('tienda'), tick: (ms) => { clock += ms; }, now: () => clock };
}

test('TOTP cumple los vectores de prueba del RFC 6238', () => {
  const secret = totp.base32Encode(Buffer.from('12345678901234567890'));
  assert.equal(totp.hotp(secret, 1), '287082');
  assert.equal(totp.hotp(secret, Math.floor(1111111109 / 30)), '081804');
  assert.equal(totp.hotp(secret, Math.floor(2000000000 / 30)), '279037');
});

test('2FA: activar, iniciar sesión en dos pasos, impedir reuso y usar código de respaldo', (t) => {
  const s = setup();
  t.after(() => s.market.stop());
  const { secret, otpauthUrl } = s.market.twoFactorSetup(s.ana.id);
  assert.match(otpauthUrl, /^otpauth:\/\/totp\/Remate%20Live%3Aana\?secret=/);
  assert.throws(() => s.market.twoFactorEnable(s.ana.id, { code: '000000' }), /incorrecto/);
  const { recoveryCodes } = s.market.twoFactorEnable(s.ana.id, { code: totp.hotp(secret, totp.stepAt(s.now())) });
  assert.equal(recoveryCodes.length, 8);
  assert.equal(s.market.me(s.ana.id).twoFactor, true);

  // La contraseña sola ya no abre sesión.
  s.tick(31_000);
  const step1 = s.market.login({ username: 'ana', password: 'clave-segura-1' });
  assert.equal(step1.twoFactor, true);
  assert.equal(step1.token, undefined);
  assert.throws(() => s.market.loginTwoFactor({ ticket: step1.ticket, code: '123456' }), /incorrecto/);
  const code = totp.hotp(secret, totp.stepAt(s.now()));
  const ok = s.market.loginTwoFactor({ ticket: step1.ticket, code });
  assert.ok(ok.token);
  assert.equal(s.market.userByToken(ok.token).username, 'ana');

  // El mismo código no sirve dos veces (protección contra repetición).
  const again = s.market.login({ username: 'ana', password: 'clave-segura-1' });
  assert.throws(() => s.market.loginTwoFactor({ ticket: again.ticket, code }), /incorrecto/);
  // Código de respaldo: funciona una sola vez y en cualquier formato.
  assert.ok(s.market.loginTwoFactor({ ticket: again.ticket, code: recoveryCodes[0].toLowerCase().replace('-', ' ') }).token);
  const third = s.market.login({ username: 'ana', password: 'clave-segura-1' });
  assert.throws(() => s.market.loginTwoFactor({ ticket: third.ticket, code: recoveryCodes[0] }), /incorrecto/);
  assert.equal(s.market.me(s.ana.id).recoveryCodesLeft, 7);

  // Ticket expirado
  const fourth = s.market.login({ username: 'ana', password: 'clave-segura-1' });
  s.tick(6 * 60_000);
  assert.throws(() => s.market.loginTwoFactor({ ticket: fourth.ticket, code: totp.hotp(secret, totp.stepAt(s.now())) }), /expiró/);
});

test('2FA protege acciones sensibles y se desactiva solo con contraseña y código', async (t) => {
  const s = setup();
  t.after(() => s.market.stop());
  const { secret } = s.market.twoFactorSetup(s.tienda.id);
  s.market.twoFactorEnable(s.tienda.id, { code: totp.hotp(secret, totp.stepAt(s.now())) });
  s.tick(31_000);
  await assert.rejects(s.market.payout(s.tienda.id), (e) => e.code === '2fa_required');
  await assert.rejects(s.market.payout(s.tienda.id, { code: '111111' }), (e) => e.code === '2fa_invalid');
  assert.throws(() => s.market.changePassword(s.tienda.id, { current: 'clave-segura-1', next: 'otra-clave-larga' }), (e) => e.code === '2fa_required');
  assert.throws(() => s.market.twoFactorDisable(s.tienda.id, { password: 'mala', code: totp.hotp(secret, totp.stepAt(s.now())) }), /Contraseña/);
  s.market.twoFactorDisable(s.tienda.id, { password: 'clave-segura-1', code: totp.hotp(secret, totp.stepAt(s.now())) });
  assert.equal(s.market.me(s.tienda.id).twoFactor, false);
});

test('aviso de inicio de sesión desde una IP nueva', (t) => {
  const s = setup();
  t.after(() => s.market.stop());
  s.market.login({ username: 'ana', password: 'clave-segura-1' }, { ip: '10.0.0.1', userAgent: 'Mozilla/5.0 (Windows NT 10.0) Chrome/150' });
  s.market.login({ username: 'ana', password: 'clave-segura-1' }, { ip: '10.0.0.1' });
  assert.equal(s.market.listNotifications(s.ana.id).filter((n) => n.body.includes('Nuevo inicio')).length, 0);
  s.market.login({ username: 'ana', password: 'clave-segura-1' }, { ip: '203.0.113.9', userAgent: 'Mozilla/5.0 (iPhone) Safari/605' });
  const alert = s.market.listNotifications(s.ana.id).find((n) => n.body.includes('Nuevo inicio'));
  assert.match(alert.body, /Safari en iPhone\/iPad.*203\.0\.113\.9/);
});

test('exportar datos y eliminar cuenta (con reglas que protegen pedidos y saldo)', async (t) => {
  const s = setup();
  t.after(() => s.market.stop());
  const l = s.market.createListing(s.tienda.id, { title: 'Carta', category: 'Pokémon', price: 20000, quantity: 3 });
  const o = s.market.buyNow(s.ana.id, l.id);
  const data = s.market.exportData(s.ana.id);
  assert.equal(data.account.username, 'ana');
  assert.equal(data.ordersAsBuyer.length, 1);
  assert.equal(JSON.stringify(data).includes('password'), false);

  s.market.updateMe(s.tienda.id, { pickupLocation: 'Metro' });
  await s.market.checkout(s.ana.id, { orderIds: [o.id], fulfillment: 'pickup' });
  assert.throws(() => s.market.deleteAccount(s.ana.id, { password: 'clave-segura-1' }), /pedidos en curso/);
  assert.throws(() => s.market.deleteAccount(s.ana.id, { password: 'incorrecta' }), /Contraseña/);
  await s.market.deliverOrder(s.tienda.id, o.id, { code: s.market.getOrder(s.ana.id, o.id).pickupCode });

  const { token } = s.market.login({ username: 'ana', password: 'clave-segura-1' });
  s.market.deleteAccount(s.ana.id, { password: 'clave-segura-1' });
  assert.equal(s.market.userByToken(token), null);
  assert.throws(() => s.market.login({ username: 'ana', password: 'clave-segura-1' }), /incorrectos/);
  const row = s.db.get('SELECT username, display_name, address, deleted_at FROM users WHERE id = ?', s.ana.id);
  assert.equal(row.username, `eliminado_${s.ana.id}`);
  assert.equal(row.address, null);
  assert.ok(row.deleted_at);
  // El pedido se conserva (contabilidad del vendedor).
  assert.equal(s.market.sellerOrders(s.tienda.id).length, 1);
  // El nombre de usuario queda libre.
  assert.ok(s.market.register({ username: 'ana', password: 'clave-segura-1' }).user);
});

test('respaldo diario de la base de datos con rotación', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'remate-bk-'));
  const db = open(path.join(dir, 'remate.db'));
  db.run("INSERT INTO users (username, display_name, password_hash, created_at) VALUES ('x', 'x', 'h', 1)");
  const bdir = path.join(dir, 'backups');
  const file = db.backup(bdir, 2);
  const copy = open(file);
  assert.equal(copy.get('SELECT username FROM users').username, 'x');
  copy.close();
  fs.writeFileSync(path.join(bdir, 'remate-20000101-000000.db'), '');
  fs.writeFileSync(path.join(bdir, 'remate-20000102-000000.db'), '');
  db.backup(bdir, 2);
  const left = fs.readdirSync(bdir).filter((f) => f.endsWith('.db'));
  assert.equal(left.length, 2);
  assert.ok(!left.includes('remate-20000101-000000.db'));
  db.close();
  fs.rmSync(dir, { recursive: true, force: true });
});
