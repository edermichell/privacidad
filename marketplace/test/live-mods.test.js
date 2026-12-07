'use strict';
// Moderación del chat (moderadores, borrar, silenciar) y "Tu bolsa" del comprador en el live.
const test = require('node:test');
const assert = require('node:assert/strict');
const { open } = require('../src/db');
const { createMarket } = require('../src/market');

const PW = 'Clave-Fuerte-2026!';

function setup() {
  let clock = 1_800_000_000_000;
  const sent = [];
  const hub = { toShow(id, m) { sent.push({ show: id, ...m }); }, toUser(id, m) { sent.push({ user: id, ...m }); }, viewers: () => 3, onViewersChange() {}, handleUpgrade() {}, close() {} };
  const db = open(':memory:');
  const market = createMarket({ db, hub, now: () => clock });
  const mk = (u) => market.register({ username: u, password: PW }).user;
  const seller = mk('tienda');
  const show = market.createShow(seller.id, { title: 'Show', category: 'Pokémon', goLive: true });
  return { db, market, seller, show, sent, ana: mk('ana'), beto: mk('beto'), caro: mk('caro'), tick: (ms) => { clock += ms; } };
}
const code = (st) => (e) => e.status === st;

test('moderadores: nombrar, borrar mensajes y silenciar con límites', (t) => {
  const s = setup(); const m = s.market;
  t.after(() => m.stop());
  // Solo el vendedor nombra moderadores (por usuario), máximo 5.
  assert.deepEqual(m.setMod(s.seller.id, { username: '@ana' }).mods.map((u) => u.username), ['ana']);
  assert.ok(s.sent.some((x) => x.type === 'mods' && x.mods.includes(s.ana.id)));
  assert.throws(() => m.setMod(s.seller.id, { username: 'nadie' }), code(404));
  assert.throws(() => m.setMod(s.seller.id, { userId: s.seller.id }), code(400));
  const g = m.getShow(s.show.id, s.ana.id);
  assert.equal(g.canModerate, true); assert.deepEqual(g.mods, [s.ana.id]);
  assert.equal(m.getShow(s.show.id, s.beto.id).canModerate, false);

  // Beto escribe; un espectador cualquiera no puede borrar ni silenciar.
  s.tick(1000); const msg = m.chat(s.beto.id, s.show.id, 'spam spam');
  assert.throws(() => m.deleteChat(s.caro.id, s.show.id, msg.id), code(403));
  assert.throws(() => m.timeoutUser(s.caro.id, s.show.id, { userId: s.beto.id }), code(403));
  // La moderadora borra: desaparece para todos y del historial.
  m.deleteChat(s.ana.id, s.show.id, msg.id);
  assert.ok(s.sent.some((x) => x.type === 'chat-del' && x.ids.includes(msg.id)));
  assert.ok(!m.getShow(s.show.id, null).chat.some((c) => c.id === msg.id));
  // No puede moderar al vendedor ni a otro moderador; tampoco duraciones raras.
  s.tick(1000); const sm = m.chat(s.seller.id, s.show.id, 'Bienvenidos');
  assert.throws(() => m.deleteChat(s.ana.id, s.show.id, sm.id), code(403));
  assert.throws(() => m.timeoutUser(s.ana.id, s.show.id, { userId: s.seller.id }), code(403));
  m.setMod(s.seller.id, { username: 'caro' });
  assert.throws(() => m.timeoutUser(s.ana.id, s.show.id, { userId: s.caro.id }), code(403));
  assert.throws(() => m.timeoutUser(s.ana.id, s.show.id, { userId: s.beto.id, minutes: 9999 }), code(400));
  // Silencio de 5 min borrando sus mensajes recientes.
  s.tick(1000); m.chat(s.beto.id, s.show.id, 'más spam');
  const r = m.timeoutUser(s.ana.id, s.show.id, { userId: s.beto.id, minutes: 5, purge: true });
  assert.equal(r.deleted, 1);
  s.tick(1000);
  assert.throws(() => m.chat(s.beto.id, s.show.id, 'hola'), (e) => e.status === 403 && e.code === 'chat_timeout');
  // Silenciado puede seguir pujando/comprando: solo afecta el chat. Pasado el tiempo, vuelve a escribir.
  s.tick(5 * 60000);
  assert.equal(m.chat(s.beto.id, s.show.id, 'perdón').body, 'perdón');
  // El vendedor puede quitar el silencio antes.
  m.timeoutUser(s.seller.id, s.show.id, { userId: s.beto.id, minutes: 15 });
  m.liftTimeout(s.seller.id, s.show.id, s.beto.id);
  s.tick(1000); assert.ok(m.chat(s.beto.id, s.show.id, 'ok').id);
  // Los moderadores no tienen modo lento.
  m.setSlowMode(s.seller.id, s.show.id, { seconds: 30 });
  s.tick(1000); m.chat(s.ana.id, s.show.id, 'uno'); s.tick(1000); m.chat(s.ana.id, s.show.id, 'dos');
  // Quitar moderador: pierde los permisos.
  m.setMod(s.seller.id, { username: 'ana', on: false });
  s.tick(1000); const x = m.chat(s.caro.id, s.show.id, 'test');
  assert.throws(() => m.deleteChat(s.ana.id, s.show.id, x.id), code(403));
  // Máximo 5
  for (const u of ['mod_uno', 'mod_dos', 'mod_tres', 'mod_cuatro']) { m.register({ username: u, password: PW }); m.setMod(s.seller.id, { username: u }); }
  m.register({ username: 'mod_cinco', password: PW });
  assert.throws(() => m.setMod(s.seller.id, { username: 'mod_cinco' }), code(400));
});

test('tu bolsa: lo ganado en el show con envío combinado y envío gratis', (t) => {
  const s = setup(); const m = s.market;
  t.after(() => m.stop());
  s.db.run('UPDATE users SET free_ship_min = 100000 WHERE id = ?', s.seller.id);
  const empty = m.showBag(s.ana.id, s.show.id);
  assert.equal(empty.count, 0); assert.equal(empty.shipping, 0);
  const item = (title) => m.createListing(s.seller.id, { title, category: 'Pokémon', price: 50000, startBid: 30000, quantity: 1 });
  const win = (l, amount) => { const au = m.startAuction(s.seller.id, s.show.id, { listingId: l.id, duration: 30 }); m.bid(s.ana.id, au.id, amount); m.finishAuction(au.id, { force: true }); };
  win(item('A'), 30000);
  let b = m.showBag(s.ana.id, s.show.id);
  assert.equal(b.count, 1); assert.equal(b.subtotal, 30000);
  assert.equal(b.shipping, s.show.shippingCost);
  assert.equal(b.toFreeShip, 70000);
  assert.equal(b.pending, 1);
  return new Promise((resolve) => setImmediate(() => {
    assert.ok(s.sent.some((x) => x.user === s.ana.id && x.type === 'bag' && x.showId === s.show.id));
    win(item('B'), 80000);
    b = m.showBag(s.ana.id, s.show.id);
    assert.equal(b.count, 2); assert.equal(b.shipping, 0); assert.equal(b.toFreeShip, 0);
    assert.equal(b.pendingTotal, 110000);
    // Cada quien ve solo su bolsa.
    assert.equal(m.showBag(s.beto.id, s.show.id).count, 0);
    resolve();
  }));
});
