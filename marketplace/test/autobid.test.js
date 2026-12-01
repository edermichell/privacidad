'use strict';
// Puja automática (proxy) y verificación en dos pasos para acciones de dinero/administración.
const test = require('node:test');
const assert = require('node:assert/strict');
const { open } = require('../src/db');
const { createMarket } = require('../src/market');
const { nullHub } = require('../src/realtime');
const totp = require('../src/totp');

const PW = 'Clave-Fuerte-2026!';

function setup() {
  const db = open(':memory:');
  const market = createMarket({ db, hub: nullHub() });
  const seller = market.register({ username: 'tienda', password: PW }).user;
  const [ana, beto, caro] = ['ana', 'beto', 'caro'].map((n) => market.register({ username: n, password: PW }).user);
  const show = market.createShow(seller.id, { title: 'Show', category: 'Pokémon', goLive: true });
  const auction = (startBid = 10000) => {
    const l = market.createListing(seller.id, { title: 'Charizard', category: 'Pokémon', price: 500000, quantity: 1 });
    return market.startAuction(seller.id, show.id, { listingId: l.id, startBid, duration: 60 });
  };
  return { db, market, seller, ana, beto, caro, auction };
}

test('puja automática: entra con lo mínimo y responde sola hasta su máximo', (t) => {
  const s = setup();
  t.after(() => s.market.stop());
  const a = s.auction(10000); // $100, incremento $10 hasta $500
  const r = s.market.setAutoBid(s.ana.id, a.id, { max: 30000 });
  assert.equal(r.auction.currentBid, 10000); // entra con la puja inicial, no con su máximo
  assert.equal(r.auction.leader.username, 'ana');
  assert.deepEqual(r.autoBid, { max: 30000 });
  // Beto puja a mano: la automática de Ana responde con un incremento
  const b = s.market.bid(s.beto.id, a.id, 15000);
  assert.equal(b.leader.username, 'ana');
  assert.equal(b.currentBid, 16000);
  // Beto supera el máximo de Ana: queda arriba y Ana recibe el aviso
  const c = s.market.bid(s.beto.id, a.id, 31000);
  assert.equal(c.leader.username, 'beto');
  assert.ok(s.market.listNotifications(s.ana.id).some((n) => n.body.includes('llegó a su máximo')));
});

test('dos pujas automáticas: gana el máximo más alto pagando un incremento sobre el segundo', (t) => {
  const s = setup();
  t.after(() => s.market.stop());
  const a = s.auction(10000);
  s.market.setAutoBid(s.ana.id, a.id, { max: 25000 });
  const r = s.market.setAutoBid(s.beto.id, a.id, { max: 40000 });
  assert.equal(r.auction.leader.username, 'beto');
  assert.equal(r.auction.currentBid, 26000); // 25,000 + incremento de 1,000
  // Ana sube su máximo por encima: ahora ella gana pagando 40,000 + incremento
  const r2 = s.market.setAutoBid(s.ana.id, a.id, { max: 60000 });
  assert.equal(r2.auction.leader.username, 'ana');
  assert.equal(r2.auction.currentBid, 41000); // 40,000 + 1,000 (incremento entre $100 y $500)
  // Empate de máximos: gana quien lo puso primero
  s.market.finishAuction(a.id, { force: true });
  const b = s.auction(10000);
  s.market.setAutoBid(s.caro.id, b.id, { max: 20000 });
  const tie = s.market.setAutoBid(s.beto.id, b.id, { max: 20000 });
  assert.equal(tie.auction.leader.username, 'caro');
  assert.equal(tie.auction.currentBid, 20000);
});

test('puja automática: validaciones, quitarla y se borra al cerrar', (t) => {
  const s = setup();
  t.after(() => s.market.stop());
  const a = s.auction(10000);
  assert.throws(() => s.market.setAutoBid(s.seller.id, a.id, { max: 50000 }), /propia/);
  assert.throws(() => s.market.setAutoBid(s.ana.id, a.id, { max: 5000 }), /al menos/);
  s.market.setAutoBid(s.ana.id, a.id, { max: 20000 });
  assert.deepEqual(s.market.getShow(a.showId, s.ana.id).myAutoBid, { max: 20000 });
  s.market.cancelAutoBid(s.ana.id, a.id);
  assert.equal(s.market.getShow(a.showId, s.ana.id).myAutoBid, null);
  s.market.bid(s.beto.id, a.id);
  assert.equal(s.market.getShow(a.showId, s.beto.id).auction.leader.username, 'beto'); // Ana ya no responde
  s.market.setAutoBid(s.caro.id, a.id, { max: 30000 });
  s.market.finishAuction(a.id, { force: true });
  assert.equal(s.db.get('SELECT COUNT(*) n FROM auto_bids').n, 0);
  assert.ok(s.db.get('SELECT COUNT(*) n FROM bids WHERE auto = 1').n > 0); // el historial marca las automáticas
});

test('2FA para mover dinero y cambios de administración', (t) => {
  const s = setup();
  t.after(() => s.market.stop());
  const admin = s.market.register({ username: 'jefa', password: PW }).user;
  const secret = totp.generateSecret();
  s.db.run("UPDATE users SET role = 'admin', totp_enabled = 1, totp_secret = ? WHERE id = ?", secret, admin.id);
  assert.throws(() => s.market.adminSetRole(admin.id, s.ana.id, { role: 'support' }), (e) => e.code === '2fa_required');
  assert.throws(() => s.market.adminBroadcast(admin.id, { body: 'Hola a todos' }), (e) => e.code === '2fa_required');
  assert.throws(() => s.market.suspendUser(admin.id, s.ana.id, true, { code: '000000' }), (e) => e.code === '2fa_invalid');
  const code = totp.hotp(secret, Math.floor(Date.now() / 30000));
  assert.equal(s.market.adminSetRole(admin.id, s.ana.id, { role: 'support', code }).role, 'support');
});
