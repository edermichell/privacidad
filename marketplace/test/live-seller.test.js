'use strict';
// Vendedor en vivo: cola de subastas ("Siguiente") y panel del show.
const test = require('node:test');
const assert = require('node:assert/strict');
const { open } = require('../src/db');
const { createMarket } = require('../src/market');

const PW = 'Clave-Fuerte-2026!';

function setup() {
  let clock = 1_800_000_000_000;
  const hub = { toShow() {}, toUser() {}, viewers: () => 3, onViewersChange() {}, handleUpgrade() {}, close() {} };
  const db = open(':memory:');
  const market = createMarket({ db, hub, now: () => clock });
  const mk = (u) => market.register({ username: u, password: PW }).user;
  const seller = mk('tienda');
  const show = market.createShow(seller.id, { title: 'Show', category: 'Pokémon', goLive: true });
  const item = (title, quantity = 1) => market.createListing(seller.id, { title, category: 'Pokémon', price: 50000, startBid: 10000, quantity });
  return { db, market, seller, show, item, ana: mk('ana'), beto: mk('beto'), tick: (ms) => { clock += ms; } };
}

test('cola de subastas: orden, validación y avance al cerrar cada subasta', (t) => {
  const s = setup();
  t.after(() => s.market.stop());
  const [a, b, c] = [s.item('A'), s.item('B', 2), s.item('C')];
  const ids = (r) => r.queue.map((l) => l.id);
  assert.deepEqual(ids(s.market.setQueue(s.seller.id, s.show.id, { listingIds: [b.id, a.id, c.id, a.id] })), [b.id, a.id, c.id]); // sin repetidos
  // Solo el dueño, solo sus artículos y con tipos estrictos.
  assert.throws(() => s.market.getQueue(s.ana.id, s.show.id), (e) => e.status === 403 || e.status === 404);
  assert.throws(() => s.market.setQueue(s.ana.id, s.show.id, { listingIds: [] }), (e) => e.status === 403 || e.status === 404);
  const ajeno = s.market.createListing(s.ana.id, { title: 'Ajeno', category: 'Pokémon', price: 50000, quantity: 1 });
  assert.throws(() => s.market.setQueue(s.seller.id, s.show.id, { listingIds: [ajeno.id] }), (e) => e.status === 404);
  for (const bad of [['1'], [1.5], [-1], [null], 'x', null, Array(201).fill(a.id)]) {
    assert.throws(() => s.market.setQueue(s.seller.id, s.show.id, { listingIds: bad }), (e) => e.status === 400, JSON.stringify(bad).slice(0, 30));
  }
  // B tiene 2 piezas: se vende una y sigue primero.
  let au = s.market.startAuction(s.seller.id, s.show.id, { listingId: b.id, duration: 30 });
  s.market.bid(s.ana.id, au.id, 10000);
  s.market.finishAuction(au.id, { force: true });
  assert.deepEqual(ids(s.market.getQueue(s.seller.id, s.show.id)), [b.id, a.id, c.id]);
  // Se agota: sale de la cola.
  au = s.market.startAuction(s.seller.id, s.show.id, { listingId: b.id, duration: 30 });
  s.market.bid(s.beto.id, au.id, 10000);
  s.market.finishAuction(au.id, { force: true });
  assert.deepEqual(ids(s.market.getQueue(s.seller.id, s.show.id)), [a.id, c.id]);
  // Sin pujas: pasa al final para otro intento.
  au = s.market.startAuction(s.seller.id, s.show.id, { listingId: a.id, duration: 30 });
  s.market.finishAuction(au.id, { force: true });
  assert.deepEqual(ids(s.market.getQueue(s.seller.id, s.show.id)), [c.id, a.id]);
  // Un artículo archivado desaparece de la cola.
  s.market.archiveListing(s.seller.id, c.id);
  assert.deepEqual(ids(s.market.getQueue(s.seller.id, s.show.id)), [a.id]);
});

test('panel del show: vendido, compradores, pujas y audiencia (solo el vendedor)', (t) => {
  const s = setup();
  t.after(() => s.market.stop());
  const a = s.item('A');
  const au = s.market.startAuction(s.seller.id, s.show.id, { listingId: a.id, duration: 30 });
  s.market.bid(s.ana.id, au.id, 10000);
  s.market.bid(s.beto.id, au.id, 12000);
  s.market.finishAuction(au.id, { force: true });
  s.market.follow(s.ana.id, s.seller.id, true);
  const st = s.market.hostStats(s.seller.id, s.show.id);
  assert.equal(st.revenue, 12000);
  assert.equal(st.orders, 1);
  assert.equal(st.buyers, 1);
  assert.equal(st.bids, 2);
  assert.equal(st.bidders, 2);
  assert.equal(st.sold, 1);
  assert.equal(st.viewers, 3);
  assert.ok(st.net > 0 && st.net < 12000);
  assert.equal(st.newFollowers, 1);
  assert.throws(() => s.market.hostStats(s.ana.id, s.show.id), (e) => e.status === 403 || e.status === 404);
});

test('próximos en el show: públicos, sin lo que se subasta y con "Me interesa" que avisa al salir', (t) => {
  const s = setup();
  t.after(() => s.market.stop());
  const [a, b] = [s.item('Charizard'), s.item('Pikachu')];
  s.market.setQueue(s.seller.id, s.show.id, { listingIds: [a.id, b.id] });
  s.market.setFavorite(s.ana.id, b.id, true);
  s.market.setFavorite(s.beto.id, b.id, true);
  let up = s.market.upcomingItems(s.show.id, s.ana.id).items;
  assert.deepEqual(up.map((x) => x.title), ['Charizard', 'Pikachu']);
  assert.equal(up[1].interested, 2);
  assert.equal(up[1].mine, true);
  assert.equal(up[0].mine, false);
  // Sin datos privados: ni descripción ni vendedor ni estado interno.
  assert.deepEqual(Object.keys(up[0]).sort(), ['category', 'condition', 'id', 'image', 'interested', 'mine', 'quantity', 'startBid', 'title']);
  assert.equal(s.market.upcomingItems(s.show.id, null).items[1].mine, false);
  // El vendedor ve cuántos interesados tiene cada artículo de su cola.
  assert.equal(s.market.getQueue(s.seller.id, s.show.id).queue[1].interested, 2);
  // Al subastarse sale de "próximos" y a quienes les interesa les llega el aviso (una vez por show).
  const before = s.market.listNotifications(s.ana.id).length;
  const au = s.market.startAuction(s.seller.id, s.show.id, { listingId: b.id, duration: 30 });
  up = s.market.upcomingItems(s.show.id, s.ana.id).items;
  assert.deepEqual(up.map((x) => x.title), ['Charizard']);
  const notes = s.market.listNotifications(s.ana.id);
  assert.equal(notes.length, before + 1);
  assert.match(notes[0].body, /Ya se subasta "Pikachu"/);
  s.market.finishAuction(au.id, { force: true });
  s.market.startAuction(s.seller.id, s.show.id, { listingId: b.id, duration: 30 });
  assert.equal(s.market.listNotifications(s.ana.id).length, before + 1);
});
