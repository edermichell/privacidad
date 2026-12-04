'use strict';
// Cuentas de comprador con alta de vendedor, y cuentas de personal creadas por administración.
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

function setup() {
  const db = open(':memory:');
  const market = createMarket({ db, hub: nullHub(), sellerSignup: true });
  const [ana, jefa] = ['ana', 'jefa'].map((n) => market.register({ username: n, password: PW }).user);
  db.run("UPDATE users SET role = 'admin' WHERE id = ?", jefa.id);
  return { db, market, ana, jefa };
}
const ALTA = { storeName: 'Cartas de Ana', categories: ['Pokémon', 'Funko'], experience: 'facebook', city: 'Puebla', acceptTerms: true };

test('las cuentas nacen como comprador y el alta de vendedor desbloquea vender', (t) => {
  const s = setup();
  t.after(() => s.market.stop());
  const me0 = s.market.me(s.ana.id);
  assert.equal(me0.isSeller, false);
  assert.equal(s.market.config().sellerSignup, true);
  // Sin alta no puede publicar, programar, importar, abrir su tablero ni conectar Stripe
  const blocked = { code: 'seller_required', status: 403 };
  assert.throws(() => s.market.createListing(s.ana.id, { title: 'Carta', category: 'Pokémon', price: 10000 }), blocked);
  assert.throws(() => s.market.createShow(s.ana.id, { title: 'Show', category: 'Pokémon' }), blocked);
  assert.throws(() => s.market.importListings(s.ana.id, { csv: 'titulo,precio\nA,10' }), blocked);
  assert.throws(() => s.market.dashboard(s.ana.id), blocked);
  // Validaciones del alta
  assert.throws(() => s.market.becomeSeller(s.ana.id, { ...ALTA, acceptTerms: false }), /Acepta los términos/);
  assert.throws(() => s.market.becomeSeller(s.ana.id, { ...ALTA, categories: [] }), /al menos una categoría/);
  assert.throws(() => s.market.becomeSeller(s.ana.id, { ...ALTA, categories: ['Inventada'] }), /al menos una categoría/);
  assert.throws(() => s.market.becomeSeller(s.ana.id, { ...ALTA, experience: 'x' }), /experiencia/);
  assert.throws(() => s.market.becomeSeller(s.ana.id, { ...ALTA, storeName: 'A' }), /Nombre de tu tienda/);
  const me = s.market.becomeSeller(s.ana.id, ALTA);
  assert.equal(me.isSeller, true);
  assert.equal(me.displayName, 'Cartas de Ana');
  assert.deepEqual(JSON.parse(s.db.get('SELECT seller_profile p FROM users WHERE id = ?', s.ana.id).p), { categories: ['Pokémon', 'Funko'], experience: 'facebook', city: 'Puebla' });
  assert.throws(() => s.market.becomeSeller(s.ana.id, ALTA), /ya es de vendedor/);
  assert.ok(s.market.createListing(s.ana.id, { title: 'Carta', category: 'Pokémon', price: 10000 }).id);
  assert.ok(s.market.createShow(s.ana.id, { title: 'Show', category: 'Pokémon' }).id);
  assert.ok(s.market.listNotifications(s.jefa.id).some((n) => n.body.includes('Nuevo vendedor: @ana')));
});

test('migración: quien ya vendía queda como vendedor automáticamente', () => {
  const sql = fs.readFileSync(path.join(__dirname, '..', 'src', 'db.js'), 'utf8');
  assert.match(sql, /UPDATE users SET seller_at = created_at/);
});

test('personal: administración crea cuentas con contraseña temporal y la puede restablecer', (t) => {
  const s = setup();
  t.after(() => s.market.stop());
  assert.throws(() => s.market.createStaffAccount(s.ana.id, { username: 'x.sop', role: 'support' }), /Solo administradores/);
  assert.throws(() => s.market.createStaffAccount(s.jefa.id, { username: 'x.sop', role: 'admin' }), /Rol inválido/);
  assert.throws(() => s.market.createStaffAccount(s.jefa.id, { username: 'ana', role: 'support' }), /ya existe/);
  const r = s.market.createStaffAccount(s.jefa.id, { username: 'luis.soporte', displayName: 'Luis Pérez', role: 'support' });
  assert.match(r.password, /^[A-Za-z2-9]{4}-[A-Za-z2-9]{4}-[A-Za-z2-9]{4}$/);
  assert.equal(r.user.role, 'support');
  assert.equal(r.user.mustChangePassword, true);
  assert.equal(r.user.createdBy, 'jefa');
  // Con contraseña elegida por el admin
  const r2 = s.market.createStaffAccount(s.jefa.id, { username: 'fer.finanzas', role: 'finance', password: 'Temporal-Fer-2026' });
  assert.equal(r2.password, 'Temporal-Fer-2026');
  assert.throws(() => s.market.createStaffAccount(s.jefa.id, { username: 'otro', role: 'support', password: '123' }), /al menos 8/);

  // Entra con la temporal y debe cambiarla (no puede repetirla)
  const { token } = s.market.login({ username: 'luis.soporte', password: r.password });
  const luis = s.market.userByToken(token);
  assert.equal(s.market.me(luis.id).mustChangePassword, true);
  assert.equal(s.market.me(luis.id).staff.role, 'support');
  assert.throws(() => s.market.changePassword(luis.id, { current: r.password, next: r.password }, token), /distinta/);
  s.market.changePassword(luis.id, { current: r.password, next: 'Mi-Clave-Propia-99' }, token);
  assert.equal(s.market.me(luis.id).mustChangePassword, false);

  // Restablecer: cierra sesiones y vuelve a pedir cambio
  assert.throws(() => s.market.resetStaffPassword(s.jefa.id, s.ana.id), /Solo puedes restablecer/);
  assert.throws(() => s.market.resetStaffPassword(s.jefa.id, s.jefa.id), /Solo puedes restablecer|propia/);
  const rp = s.market.resetStaffPassword(s.jefa.id, luis.id);
  assert.equal(s.market.userByToken(token), null);
  assert.throws(() => s.market.login({ username: 'luis.soporte', password: 'Mi-Clave-Propia-99' }), /incorrectos/);
  s.market.login({ username: 'luis.soporte', password: rp.password });
  assert.equal(s.market.me(luis.id).mustChangePassword, true);
  // Editar nombre y lista del equipo
  assert.equal(s.market.updateStaff(s.jefa.id, luis.id, { displayName: 'Luis P.' }).displayName, 'Luis P.');
  const team = s.market.adminTeam(s.jefa.id).team;
  assert.ok(team.find((u) => u.username === 'luis.soporte').lastLoginAt);
  assert.ok(s.db.get("SELECT 1 x FROM audit_log WHERE action = 'staff_password_reset'"));
});

test('API: con contraseña temporal solo se puede cambiarla o salir', async (t) => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'remate-roles-'));
  const { server, market, db } = createApp({ dataDir, rateLimits: false, backups: false, sellerSignup: true });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => { server.close(); market.stop(); fs.rmSync(dataDir, { recursive: true, force: true }); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = (method, url, body, cookie) => fetch(base + url, { method, headers: { Origin: base, 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const reg = await call('POST', '/api/auth/register', { username: 'jefa', password: PW });
  const jefa = reg.headers.get('set-cookie').split(';')[0];
  db.run("UPDATE users SET role = 'admin' WHERE username = 'jefa'");
  const created = await (await call('POST', '/api/admin/staff', { username: 'mia.sop', displayName: 'Mía', role: 'support' }, jefa)).json();
  assert.ok(created.password);
  const login = await call('POST', '/api/auth/login', { username: 'mia.sop', password: created.password });
  assert.equal(login.status, 200);
  const mia = login.headers.get('set-cookie').split(';')[0];
  assert.equal((await (await call('GET', '/api/me', null, mia)).json()).mustChangePassword, true);
  const denied = await call('GET', '/api/staff/queue', null, mia);
  assert.equal(denied.status, 403);
  assert.equal((await denied.json()).code, 'password_change_required');
  assert.equal((await call('POST', '/api/me/password', { current: created.password, next: 'Clave-De-Mia-2026' }, mia)).status, 200);
  assert.equal((await call('GET', '/api/notifications', null, mia)).status, 200);
  // El comprador recién registrado no puede publicar hasta darse de alta como vendedor
  const ana = (await call('POST', '/api/auth/register', { username: 'ana', password: PW })).headers.get('set-cookie').split(';')[0];
  assert.equal((await call('GET', '/api/me', null, ana).then((r) => r.json())).isSeller, false);
  assert.equal((await call('POST', '/api/listings', { title: 'Carta', category: 'Pokémon', price: 10000 }, ana)).status, 403);
  assert.equal((await call('POST', '/api/me/seller', ALTA, ana)).status, 200);
  assert.equal((await call('POST', '/api/listings', { title: 'Carta', category: 'Pokémon', price: 10000 }, ana)).status, 200);
});

test('personal con 2FA obligatoria: sin verificación en dos pasos no ve datos de clientes', (t) => {
  const { generateSecret } = require('../src/totp');
  const db = open(':memory:');
  const market = createMarket({ db, hub: nullHub(), staffTwoFactor: true });
  t.after(() => market.stop());
  const jefa = market.register({ username: 'jefa', password: PW }).user;
  db.run("UPDATE users SET role = 'admin' WHERE id = ?", jefa.id);
  const ana = market.register({ username: 'ana', password: PW }).user;
  const r = market.createStaffAccount(jefa.id, { username: 'sop', role: 'support' });
  const me = market.me(r.user.id);
  assert.equal(me.staffNeeds2fa, true);
  assert.equal(me.staff, null);
  assert.throws(() => market.staffQueue(r.user.id, {}), { code: 'staff_2fa_required' });
  // El admin no queda bloqueado (es el dueño) aunque no tenga 2FA
  assert.ok(market.staffQueue(jefa.id, {}));
  // Con 2FA activa recupera el acceso
  const secret = generateSecret();
  db.run('UPDATE users SET totp_enabled = 1, totp_secret = ? WHERE id = ?', secret, r.user.id);
  assert.equal(market.me(r.user.id).staffNeeds2fa, false);
  assert.equal(market.me(r.user.id).staff.role, 'support');
  assert.ok(market.staffQueue(r.user.id, {}));
  // Los clientes siguen igual
  assert.equal(market.me(ana.id).staffNeeds2fa, false);
});
