'use strict';
// Subastas por tiempo: el vendedor subasta sin transmitir; terminan solas y se cobran como cualquier subasta.
const test = require('node:test');
const assert = require('node:assert/strict');
const { open } = require('../src/db');
const { createMarket } = require('../src/market');
const { nullHub } = require('../src/realtime');

const PW = 'Clave-Fuerte-2026!';
const H = 3600 * 1000;

function setup() {
  const db = open(':memory:');
  let t = Date.parse('2026-12-01T12:00:00Z');
  const clock = { now: () => t, add: (ms) => { t += ms; } };
  const market = createMarket({ db, hub: nullHub(), now: clock.now });
  const seller = market.register({ username: 'tienda', password: PW }).user;
  const [ana, beto] = ['ana', 'beto'].map((n) => market.register({ username: n, password: PW }).user);
  const listing = market.createListing(seller.id, { title: 'Charizard', category: 'Pokémon', price: 500000, quantity: 1 });
  return { db, market, clock, seller, ana, beto, listing };
}

test('subasta por tiempo: se crea sin show, no aparece como transmisión y avisa a favoritos', (t) => {
  const s = setup();
  t.after(() => s.market.stop());
  s.market.setFavorite(s.ana.id, s.listing.id, true);
  const a = s.market.startTimedAuction(s.seller.id, s.listing.id, { startBid: 10000, hours: 24 });
  assert.equal(a.status, 'running');
  assert.equal(a.endsAt - a.serverNow, 24 * H);
  // No se puede repetir ni usar una duración arbitraria
  assert.throws(() => s.market.startTimedAuction(s.seller.id, s.listing.id, { hours: 24 }), /no está disponible|ya está en subasta/);
  const l2 = s.market.createListing(s.seller.id, { title: 'Pikachu', category: 'Pokémon', price: 10000 });
  assert.throws(() => s.market.startTimedAuction(s.seller.id, l2.id, { hours: 5 }), /Duración inválida/);
  assert.throws(() => s.market.startTimedAuction(s.ana.id, l2.id, { hours: 1 }), /no encontrada/);
  // El contenedor interno nunca se ve como transmisión ni se puede controlar como show
  assert.equal(s.market.listShows({ status: 'active' }).length, 0);
  assert.equal(s.market.profile('tienda').shows.length, 0);
  assert.equal(s.market.profile('tienda').timedAuctions.length, 1);
  assert.throws(() => s.market.getShow(a.showId), /no encontrada/);
  assert.throws(() => s.market.startShow(s.seller.id, a.showId), /no encontrada/);
  // Aparece en "Terminan pronto" y en la página del artículo
  assert.equal(s.market.endingSoon().length, 1);
  assert.equal(s.market.endingSoon({ category: 'Música' }).length, 0);
  const d = s.market.getListing(s.listing.id, s.ana.id);
  assert.equal(d.auction.id, a.id);
  assert.equal(d.auction.timed, true);
  assert.ok(s.market.listNotifications(s.ana.id).some((n) => n.body.includes('entró a subasta') && n.link === `#/p/${s.listing.id}`));
});

test('subasta por tiempo: avisos al artículo, anti-francotirador de 2 min y cierre con pedido', (t) => {
  const s = setup();
  t.after(() => s.market.stop());
  const a = s.market.startTimedAuction(s.seller.id, s.listing.id, { startBid: 10000, hours: 1 });
  s.market.bid(s.ana.id, a.id, 10000);
  s.market.bid(s.beto.id, a.id, 12000);
  const n = s.market.listNotifications(s.ana.id).find((x) => x.body.includes('Te superaron'));
  assert.ok(n, 'Ana recibe aviso de que la superaron');
  assert.equal(n.link, `#/p/${s.listing.id}`);
  // Puja en los últimos segundos: se alarga 2 minutos
  s.clock.add(H - 10000);
  const late = s.market.bid(s.ana.id, a.id, 15000);
  assert.equal(late.endsAt, s.clock.now() + 120000);
  // Termina: el ganador recibe su pedido y no se escribe en ningún chat
  s.clock.add(121000);
  const done = s.market.finishAuction(a.id);
  assert.equal(done.status, 'sold');
  assert.equal(done.leader.username, 'ana');
  assert.equal(s.db.get('SELECT COUNT(*) n FROM chat_messages').n, 0);
  const o = s.db.get('SELECT * FROM orders WHERE auction_id = ?', a.id);
  assert.equal(o.buyer_id, s.ana.id);
  assert.equal(o.price, 15000);
  assert.equal(s.market.endingSoon().length, 0);
});

test('subasta por tiempo sin pujas: el artículo vuelve a la tienda y se avisa al vendedor', (t) => {
  const s = setup();
  t.after(() => s.market.stop());
  const a = s.market.startTimedAuction(s.seller.id, s.listing.id, { hours: 6 });
  assert.equal(s.db.get('SELECT status FROM listings WHERE id = ?', s.listing.id).status, 'in_auction');
  s.clock.add(6 * H + 1000);
  assert.equal(s.market.finishAuction(a.id).status, 'unsold');
  assert.equal(s.db.get('SELECT status FROM listings WHERE id = ?', s.listing.id).status, 'available');
  assert.ok(s.market.listNotifications(s.seller.id).some((n) => n.body.includes('terminó sin pujas')));
  // Se puede volver a subastar
  assert.equal(s.market.startTimedAuction(s.seller.id, s.listing.id, { hours: 1 }).status, 'running');
});

test('antifraude: oculta teléfonos, correos y enlaces en chat y mensajes, salvo con compra pagada', (t) => {
  const s = setup();
  t.after(() => s.market.stop());
  const { maskContact } = require('../src/market');
  assert.equal(maskContact('Te lo dejo en $1,500').masked, false);
  assert.equal(maskContact('Escríbeme al 55 1234 5678').text, 'Escríbeme al [número oculto]');
  assert.equal(maskContact('ana@gmail.com').text, '[correo oculto]');
  assert.equal(maskContact('paga en wa.me/5215512345678').text, 'paga en [enlace oculto]');
  // Chat del show
  const show = s.market.createShow(s.seller.id, { title: 'Show', category: 'Pokémon', goLive: true });
  const c = s.market.chat(s.ana.id, show.id, 'mándame whats 5512345678');
  assert.equal(c.masked, true);
  assert.equal(c.body, 'mándame whats [número oculto]');
  // Mensajes directos sin compra: se ocultan
  const m = s.market.sendMessage(s.ana.id, s.seller.id, 'mi correo ana@gmail.com');
  assert.equal(m.masked, true);
  assert.equal(m.body, 'mi correo [correo oculto]');
  // Con una compra pagada entre ambos ya pueden coordinar la entrega
  const o = s.market.buyNow(s.ana.id, s.listing.id, { quantity: 1 });
  s.db.run("UPDATE orders SET status = 'paid', paid_at = ? WHERE id = ?", Date.now(), o.orderId || o.id || o.order.id);
  assert.equal(s.market.sendMessage(s.ana.id, s.seller.id, 'mi cel 5512345678').body, 'mi cel 5512345678');
  // Anti-spam: máximo 20 por minuto
  assert.throws(() => { for (let i = 0; i < 25; i++) s.market.sendMessage(s.beto.id, s.seller.id, `hola ${i}`); }, /demasiados mensajes/);
});

test('reserva: oculta, la puja automática sube hasta ella y sin alcanzarla no se vende', (t) => {
  const s = setup();
  t.after(() => s.market.stop());
  assert.throws(() => s.market.startTimedAuction(s.seller.id, s.listing.id, { startBid: 10000, reserve: 5000, hours: 1 }), /reserva debe ser mayor/);
  const a = s.market.startTimedAuction(s.seller.id, s.listing.id, { startBid: 10000, reserve: 50000, hours: 1 });
  assert.equal(a.hasReserve, true);
  assert.equal(a.reserveMet, false);
  assert.equal(JSON.stringify(a).includes('50000'), false, 'el monto de la reserva nunca se expone');
  // Puja manual por debajo de la reserva
  const b = s.market.bid(s.beto.id, a.id, 20000);
  assert.equal(b.reserveMet, false);
  // Ana deja un máximo que alcanza la reserva: la puja sube justo a la reserva
  const r = s.market.setAutoBid(s.ana.id, a.id, { max: 80000 });
  assert.equal(r.auction.leader.username, 'ana');
  assert.equal(r.auction.currentBid, 50000);
  assert.equal(r.auction.reserveMet, true);
  s.clock.add(2 * H);
  assert.equal(s.market.finishAuction(a.id).status, 'sold');

  // Otra subasta que no alcanza la reserva
  const l2 = s.market.createListing(s.seller.id, { title: 'Blastoise', category: 'Pokémon', price: 90000 });
  const a2 = s.market.startTimedAuction(s.seller.id, l2.id, { startBid: 10000, reserve: 90000, hours: 1 });
  s.market.bid(s.beto.id, a2.id, 30000);
  s.clock.add(2 * H);
  assert.equal(s.market.finishAuction(a2.id).status, 'unsold');
  assert.equal(s.db.get('SELECT COUNT(*) n FROM orders WHERE auction_id = ?', a2.id).n, 0);
  assert.equal(s.db.get('SELECT status FROM listings WHERE id = ?', l2.id).status, 'available');
  assert.ok(s.market.listNotifications(s.beto.id).some((n) => n.body.includes('sin alcanzar el precio de reserva')));
  assert.ok(s.market.listNotifications(s.seller.id).some((n) => n.body.includes('no alcanzó tu precio de reserva')));
});

test('Cómpralo ya: cierra al instante y desaparece con la primera puja', (t) => {
  const s = setup();
  t.after(() => s.market.stop());
  assert.throws(() => s.market.startTimedAuction(s.seller.id, s.listing.id, { startBid: 10000, buyNow: 9000, hours: 24 }), /Cómpralo ya debe ser mayor/);
  const a = s.market.startTimedAuction(s.seller.id, s.listing.id, { startBid: 10000, buyNow: 40000, hours: 24 });
  assert.equal(a.buyNow, 40000);
  assert.throws(() => s.market.buyNowAuction(s.seller.id, a.id), /propia subasta/);
  const done = s.market.buyNowAuction(s.ana.id, a.id);
  assert.equal(done.status, 'sold');
  assert.equal(done.leader.username, 'ana');
  const o = s.db.get('SELECT * FROM orders WHERE auction_id = ?', a.id);
  assert.equal(o.price, 40000);
  assert.equal(o.buyer_id, s.ana.id);
  assert.throws(() => s.market.buyNowAuction(s.beto.id, a.id), /ya cerró/);

  const l2 = s.market.createListing(s.seller.id, { title: 'Venusaur', category: 'Pokémon', price: 90000 });
  const a2 = s.market.startTimedAuction(s.seller.id, l2.id, { startBid: 10000, buyNow: 40000, hours: 24 });
  const b = s.market.bid(s.beto.id, a2.id, 10000);
  assert.equal(b.buyNow, undefined);
  assert.throws(() => s.market.buyNowAuction(s.ana.id, a2.id), /Ya hay pujas/);
});
