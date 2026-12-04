'use strict';
// Regresiones de las pruebas de intrusión: cada caso reproduce un ataque que antes funcionaba.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const WebSocket = require('ws');
const { open } = require('../src/db');
const { createMarket } = require('../src/market');
const { nullHub } = require('../src/realtime');
const { createStripeProvider } = require('../src/payments');
const { createApp } = require('../server');
const totp = require('../src/totp');

const PW = 'Clave-Fuerte-2026!';
const address = { name: 'Ana', street: 'Calle 1', city: 'CDMX', state: 'CDMX', zip: '01000', phone: '5512345678' };
const mk = (opts = {}) => {
  const db = open(':memory:');
  const market = createMarket({ db, hub: nullHub(), ...opts });
  return { db, market };
};

test('bloqueo por intentos fallidos: frena al atacante pero no deja fuera al dueño', (t) => {
  const { market } = mk();
  t.after(() => market.stop());
  market.register({ username: 'victima', password: PW }, { ip: '1.1.1.1' });
  // 3 intentos: los dos primeros avisan cuántos quedan y el tercero bloquea
  assert.throws(() => market.login({ username: 'victima', password: 'mala-1' }, { ip: '6.6.6.6' }), { status: 401, message: /quedan 2 intentos/ });
  assert.throws(() => market.login({ username: 'victima', password: 'mala-2' }, { ip: '6.6.6.6' }), { status: 401, message: /queda 1 intento/ });
  assert.throws(() => market.login({ username: 'victima', password: 'mala-3' }, { ip: '6.6.6.6' }), { status: 429 });
  // El atacante queda bloqueado aunque adivine la contraseña, y también desde otra IP desconocida…
  assert.throws(() => market.login({ username: 'victima', password: PW }, { ip: '6.6.6.6' }), { status: 429 });
  assert.throws(() => market.login({ username: 'victima', password: PW }, { ip: '7.7.7.7' }), { status: 429 });
  // …pero la víctima entra desde su IP de siempre.
  assert.ok(market.login({ username: 'victima', password: PW }, { ip: '1.1.1.1' }).token);
  // Un usuario que no existe recibe exactamente el mismo trato (no se revela qué cuentas existen)
  assert.throws(() => market.login({ username: 'fantasma', password: 'x' }, { ip: '6.6.6.6' }), { status: 401, message: /quedan 2 intentos/ });
});

test('2FA: los códigos fallidos cuentan para el bloqueo (no se puede adivinar pidiendo tickets nuevos)', (t) => {
  const { db, market } = mk();
  t.after(() => market.stop());
  const u = market.register({ username: 'con2fa', password: PW }, { ip: '1.1.1.1' }).user;
  db.run('UPDATE users SET totp_enabled = 1, totp_secret = ? WHERE id = ?', totp.generateSecret(), u.id);
  let tried = 0;
  for (let round = 0; round < 3; round++) {
    let r;
    try { r = market.login({ username: 'con2fa', password: PW }, { ip: '6.6.6.6' }); } catch (e) { assert.equal(e.status, 429); break; }
    for (let i = 0; i < 3; i++) {
      tried++;
      assert.throws(() => market.loginTwoFactor({ ticket: r.ticket, code: '000000' }, { ip: '6.6.6.6' }));
    }
  }
  assert.ok(tried <= 6, `se probaron ${tried} códigos antes del bloqueo`);
  assert.throws(() => market.login({ username: 'con2fa', password: PW }, { ip: '6.6.6.6' }), { status: 429 });
  assert.equal(market.login({ username: 'con2fa', password: PW }, { ip: '1.1.1.1' }).twoFactor, true); // el dueño sigue
});

test('tipos inesperados en el JSON devuelven 400, nunca 500', (t) => {
  const { market } = mk();
  t.after(() => market.stop());
  const u = market.register({ username: 'normal', password: PW }).user;
  assert.throws(() => market.updateMe(u.id, { bio: { toString: 1 } }), { status: 400 });
  assert.throws(() => market.login({ username: { $ne: 1 }, password: 'x' }), { status: 400 });
});

test('cuentas nuevas: tope de compromiso para evitar pujas y compras trol', async (t) => {
  const { db, market } = mk({ newBuyerLimit: 100000 });
  t.after(() => market.stop());
  const s = market.register({ username: 'tienda', password: PW }).user;
  const b = market.register({ username: 'nuevo', password: PW }).user;
  const show = market.createShow(s.id, { title: 'Show', category: 'Pokémon', goLive: true });
  const l1 = market.createListing(s.id, { title: 'Carta cara', category: 'Pokémon', price: 50000, quantity: 5 });
  const auc = market.startAuction(s.id, show.id, { listingId: l1.id, startBid: 1000, duration: 60 });
  assert.throws(() => market.bid(b.id, auc.id, 999999), (e) => e.status === 403 && e.code === 'buyer_limit');
  market.bid(b.id, auc.id, 60000); // dentro del tope
  const l2 = market.createListing(s.id, { title: 'Otra', category: 'Pokémon', price: 50000, quantity: 5 });
  // 600 (va ganando) + 500 = 1100 > 1000
  assert.throws(() => market.buyNow(b.id, l2.id, {}), (e) => e.code === 'buyer_limit');
  // Con una compra pagada, el tope desaparece.
  db.run("INSERT INTO orders (buyer_id, seller_id, title, source, price, quantity, commission, seller_net, status, created_at, paid_at) VALUES (?, ?, 'x', 'buy_now', 100, 1, 5, 95, 'delivered', 1, 1)", b.id, s.id);
  assert.ok(market.buyNow(b.id, l2.id, { quantity: 3 }).id);
});

test('antifraude: un pago con riesgo elevado en Stripe Radar retiene los pedidos', async (t) => {
  const sessions = new Map();
  const client = {
    checkout: { sessions: {
      async create(p) { const id = `cs_${sessions.size + 1}`; const amount = p.line_items.reduce((a, i) => a + i.price_data.unit_amount * i.quantity, 0); sessions.set(id, { id, status: 'open', payment_status: 'unpaid', amount_total: amount, currency: 'mxn' }); return { id, client_secret: `${id}_secret` }; },
      async retrieve(id) { return { ...sessions.get(id), status: 'complete', payment_status: 'paid', payment_intent: { id: 'pi_1', latest_charge: 'ch_1' } }; },
      async expire() {},
    } },
    paymentIntents: { async retrieve() { return { id: 'pi_1', latest_charge: { id: 'ch_1', outcome: { risk_level: 'elevated', risk_score: 72 } } }; } },
  };
  const payments = createStripeProvider({ client, webhookSecret: 'whsec_x', publicUrl: 'https://remate.test' });
  const { db, market } = mk({ payments });
  t.after(() => market.stop());
  const s = market.register({ username: 'tienda', password: PW }).user;
  const a = market.register({ username: 'admin1', password: PW }).user;
  db.run("UPDATE users SET role = 'admin' WHERE id = ?", a.id);
  const b = market.register({ username: 'comprador', password: PW }).user;
  const l = market.createListing(s.id, { title: 'Carta', category: 'Pokémon', price: 20000, quantity: 1 });
  const o = market.buyNow(b.id, l.id, {});
  const co = await market.checkout(b.id, { orderIds: [o.id], fulfillment: 'ship', address });
  await market.syncPayment(b.id, co.paymentId);
  await new Promise((r) => setImmediate(r));
  await new Promise((r) => setImmediate(r));
  const order = db.get('SELECT status, hold FROM orders WHERE id = ?', o.id);
  assert.equal(order.status, 'paid');
  assert.equal(order.hold, 1);
  assert.equal(db.get('SELECT risk_level FROM payments WHERE id = ?', co.paymentId).risk_level, 'elevated');
  assert.ok(market.listNotifications(a.id).some((n) => n.body.includes('riesgo')));
  const sec = market.adminSecurity(a.id);
  assert.equal(sec.riskyPayments[0].level, 'elevated');
  assert.throws(() => market.adminSecurity(b.id), { status: 403 });
});

test('favoritos: aviso cuando un artículo guardado baja de precio', (t) => {
  const { market } = mk();
  t.after(() => market.stop());
  const s = market.register({ username: 'tienda', password: PW }).user;
  const b = market.register({ username: 'fan', password: PW }).user;
  const l = market.createListing(s.id, { title: 'Holo', category: 'Pokémon', price: 100000, quantity: 1 });
  market.setFavorite(b.id, l.id, true);
  market.updateListing(s.id, l.id, { price: 80000 });
  assert.ok(market.listNotifications(b.id).some((n) => n.body.startsWith('📉') && n.body.includes('20%')));
  market.updateListing(s.id, l.id, { price: 70000 }); // no se repite el mismo día
  assert.equal(market.listNotifications(b.id).filter((n) => n.body.startsWith('📉')).length, 1);
  assert.equal(market.listNotifications(s.id).filter((n) => n.body.startsWith('📉')).length, 0);
});

test('soporte: urgentes primero y desbloqueo desde administración', (t) => {
  const { db, market } = mk();
  t.after(() => market.stop());
  const a = market.register({ username: 'jefa', password: PW }).user;
  db.run("UPDATE users SET role = 'admin' WHERE id = ?", a.id);
  const u = market.register({ username: 'cliente', password: PW }, { ip: '1.1.1.1' }).user;
  market.createTicket(u.id, { category: 'otro', subject: 'Duda general', body: 'Hola, tengo una duda' });
  market.createTicket(u.id, { category: 'pago', subject: 'Me cobraron doble', body: 'Veo dos cargos en mi tarjeta' });
  const list = market.adminTickets(a.id);
  assert.equal(list[0].subject, 'Me cobraron doble');
  assert.equal(list[0].priority, 'alta');
  assert.equal(list[1].priority, 'normal');

  for (let i = 0; i < 5; i++) assert.throws(() => market.login({ username: 'cliente', password: `x-${i}` }, { ip: '9.9.9.9' }));
  assert.equal(market.adminSecurity(a.id).lockedAccounts[0].username, 'cliente');
  market.adminUnlock(a.id, u.id);
  assert.ok(market.login({ username: 'cliente', password: PW }, { ip: '9.9.9.9' }).token);
  assert.throws(() => market.adminUnlock(u.id, u.id), { status: 403 });
});

test('WebSocket: tope de conexiones por IP y corte a quien inunda el canal', async (t) => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'remate-ws-'));
  const { server } = createApp({ dataDir, rateLimits: false, backups: false });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => { server.close(); fs.rmSync(dataDir, { recursive: true, force: true }); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const url = base.replace('http', 'ws') + '/ws';
  const sockets = [];
  t.after(() => sockets.forEach((s) => s.terminate()));
  const results = await Promise.all(Array.from({ length: 25 }, () => new Promise((res) => {
    const ws = new WebSocket(url, { headers: { Origin: base } });
    sockets.push(ws);
    ws.on('open', () => res('open'));
    ws.on('error', () => res('rejected'));
    ws.on('unexpected-response', () => res('rejected'));
  })));
  assert.equal(results.filter((r) => r === 'open').length, 20);
  const ws = sockets.find((s) => s.readyState === WebSocket.OPEN);
  const closed = new Promise((res) => ws.on('close', (code) => res(code)));
  for (let i = 0; i < 100; i++) ws.send(JSON.stringify({ type: 'ping' }));
  assert.equal(await closed, 1008);
});

test('captcha: tras un fallo se exige, y una IP que prueba muchos usuarios también', (t) => {
  const { market } = mk();
  t.after(() => market.stop());
  market.register({ username: 'luz', password: PW }, { ip: '1.1.1.1' });
  const noCap = { ip: '5.5.5.5', captchaOk: false };
  // El primer intento no pide captcha
  assert.throws(() => market.login({ username: 'luz', password: 'mala' }, noCap), { status: 401 });
  // Después de fallar, sin captcha no se puede seguir probando…
  assert.throws(() => market.login({ username: 'luz', password: PW }, noCap), { status: 428, code: 'captcha_required' });
  // …y con captcha resuelto sí
  assert.ok(market.login({ username: 'luz', password: PW }, { ip: '5.5.5.5', captchaOk: true }).token);
  // Relleno de credenciales: una IP que falla con 3 usuarios distintos necesita captcha para cualquiera
  for (const u of ['a1', 'a2', 'a3']) assert.throws(() => market.login({ username: u, password: 'x' }, { ip: '8.8.8.8', captchaOk: true }), { status: 401 });
  assert.throws(() => market.login({ username: 'luz', password: PW }, { ip: '8.8.8.8', captchaOk: false }), { status: 428 });
});

test('captcha de prueba de trabajo: válido una sola vez, firmado y con caducidad', () => {
  const { createCaptcha, solve } = require('../src/captcha');
  let clock = 1_000_000;
  const cap = createCaptcha({ now: () => clock });
  const c = cap.challenge({ max: 2000 });
  const number = solve(c);
  assert.ok(number >= 0);
  assert.equal(cap.verify({ ...c, number: number === 0 ? 1 : number - 1 }), false); // número equivocado
  assert.equal(cap.verify({ ...c, number, max: 999999 }), false); // dificultad alterada: la firma no cuadra
  assert.equal(cap.verify({ ...c, number }), true);
  assert.equal(cap.verify({ ...c, number }), false); // no se puede reusar
  const c2 = cap.challenge({ max: 2000 });
  clock += 11 * 60 * 1000;
  assert.equal(cap.verify({ ...c2, number: solve(c2) }), false); // caducó
  assert.equal(createCaptcha().verify({ ...c2, number: solve(c2) }), false); // firmado por otro servidor
  assert.equal(cap.verify('basura'), false);
});
