'use strict';
// Show en vivo bajo carga: pujas que llegan tarde, chat por lotes y modo lento.
const test = require('node:test');
const assert = require('node:assert/strict');
const { open } = require('../src/db');
const { createMarket } = require('../src/market');

const PW = 'Clave-Fuerte-2026!';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function setup() {
  let clock = 1_800_000_000_000;
  const events = [];
  const hub = { toShow: (id, m) => events.push(m), toUser() {}, viewers: () => 0, onViewersChange() {}, handleUpgrade() {}, close() {} };
  const db = open(':memory:');
  const market = createMarket({ db, hub, now: () => clock });
  const mk = (u) => market.register({ username: u, password: PW }).user;
  const seller = mk('tienda');
  const show = market.createShow(seller.id, { title: 'Show', category: 'Pokémon', goLive: true });
  const s = { db, market, events, seller, show, ana: mk('ana'), beto: mk('beto'), caro: mk('caro'), tick: (ms) => { clock += ms; } };
  s.auction = () => {
    const l = market.createListing(seller.id, { title: 'Charizard', category: 'Pokémon', price: 500000, quantity: 1 });
    return market.startAuction(seller.id, show.id, { listingId: l.id, startBid: 10000, duration: 60 });
  };
  return s;
}

test('puja que llega tarde: el error trae la subasta vigente para reintentar con un toque', (t) => {
  const s = setup();
  t.after(() => s.market.stop());
  const a = s.auction();
  s.market.bid(s.ana.id, a.id, 10000);
  // Beto tocó "Pujar $100" al mismo tiempo que Ana: llega tarde.
  let err;
  try { s.market.bid(s.beto.id, a.id, 10000); } catch (e) { err = e; }
  assert.equal(err.code, 'bid_too_low');
  assert.equal(err.extra.auction.id, a.id);
  assert.equal(err.extra.auction.currentBid, 10000);
  assert.ok(err.extra.auction.minNext > 10000);
  assert.match(err.message, /Alguien pujó primero/);
  // Con el monto que le mandó el servidor, su segundo intento entra.
  const r = s.market.bid(s.beto.id, a.id, err.extra.auction.minNext);
  assert.equal(r.leader.id, s.beto.id);
  // Quien ya va ganando recibe un código propio (la app lo muestra como aviso, no como error).
  assert.throws(() => s.market.bid(s.beto.id, a.id, r.minNext), (e) => e.code === 'already_leading' && e.extra.auction.leader.id === s.beto.id);
});

test('chat: tranquilo sale al instante; en ráfaga se agrupa en un solo envío', async (t) => {
  const s = setup();
  t.after(() => s.market.stop());
  await sleep(200); // deja pasar el aviso de "en vivo" del sistema
  s.events.length = 0;
  s.market.chat(s.ana.id, s.show.id, 'hola');
  assert.equal(s.events.filter((e) => e.type === 'chat').length, 1); // inmediato
  s.market.chat(s.beto.id, s.show.id, 'yo voy');
  s.market.chat(s.caro.id, s.show.id, 'qué bonita');
  s.market.chat(s.seller.id, s.show.id, 'arrancamos');
  assert.equal(s.events.filter((e) => e.type === 'chat' || e.type === 'chats').length, 1); // los demás esperan el lote
  await sleep(200);
  const batch = s.events.find((e) => e.type === 'chats');
  assert.deepEqual(batch.messages.map((m) => m.body), ['yo voy', 'qué bonita', 'arrancamos']); // en orden
  assert.equal(s.market.getShow(s.show.id).chat.filter((m) => m.kind === 'chat').length, 4); // todo quedó guardado
});

test('modo lento: solo el vendedor lo cambia, limita a espectadores y no al vendedor', async (t) => {
  const s = setup();
  t.after(() => s.market.stop());
  assert.throws(() => s.market.setSlowMode(s.ana.id, s.show.id, { seconds: 10 }), /Solo el vendedor/);
  assert.throws(() => s.market.setSlowMode(s.seller.id, s.show.id, { seconds: 7 }), /inválido/);
  assert.deepEqual(s.market.setSlowMode(s.seller.id, s.show.id, { seconds: 10 }), { slowMode: 10 });
  assert.equal(s.market.getShow(s.show.id).show.slowMode, 10);
  assert.ok(s.events.some((e) => e.type === 'show' && e.show.slowMode === 10));

  s.market.chat(s.ana.id, s.show.id, 'uno');
  s.tick(3000);
  assert.throws(() => s.market.chat(s.ana.id, s.show.id, 'dos'), (e) => e.code === 'slow_mode' && e.extra.wait === 7 && e.status === 429);
  s.tick(7000);
  s.market.chat(s.ana.id, s.show.id, 'dos'); // ya pasó el tiempo
  // El vendedor escribe sin esperar.
  s.market.chat(s.seller.id, s.show.id, 'a');
  s.tick(700);
  s.market.chat(s.seller.id, s.show.id, 'b');
  s.market.setSlowMode(s.seller.id, s.show.id, { seconds: 0 });
  s.tick(700);
  s.market.chat(s.ana.id, s.show.id, 'libre');
});
