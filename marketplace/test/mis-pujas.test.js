'use strict';
// "Mis pujas", calendario de shows (.ics), cerrar una sesión concreta y actividad de seguridad.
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
  const mk = (u) => market.register({ username: u, password: PW });
  const seller = mk('tienda').user;
  return { db, market, seller, ana: mk('ana'), beto: mk('beto'), tick: (ms) => { clock += ms; }, now: () => clock };
}

test('mis pujas: activas (ganando / te superaron), ganadas con su pedido y perdidas', (t) => {
  const s = setup(); const m = s.market; const ana = s.ana.user; const beto = s.beto.user;
  t.after(() => m.stop());
  const show = m.createShow(s.seller.id, { title: 'Show', category: 'Pokémon', goLive: true });
  const item = (title) => m.createListing(s.seller.id, { title, category: 'Pokémon', price: 50000, startBid: 10000, quantity: 1 });
  // A: Ana gana. B: Ana pierde contra Beto. C: sigue abierta y Beto supera a Ana.
  let au = m.startAuction(s.seller.id, show.id, { listingId: item('A').id, duration: 30 });
  m.bid(ana.id, au.id, 10000); m.finishAuction(au.id, { force: true });
  au = m.startAuction(s.seller.id, show.id, { listingId: item('B').id, duration: 30 });
  m.bid(ana.id, au.id, 10000); m.bid(beto.id, au.id, 11000); m.finishAuction(au.id, { force: true });
  const c = m.startAuction(s.seller.id, show.id, { listingId: item('C').id, duration: 60 });
  m.bid(ana.id, c.id, 10000);
  let r = m.myBids(ana.id);
  assert.equal(r.active.length, 1); assert.equal(r.active[0].state, 'winning'); assert.equal(r.active[0].link, `#/show/${show.id}`);
  assert.equal(r.won.length, 1); assert.equal(r.won[0].title, 'A'); assert.ok(r.won[0].orderId); assert.equal(r.won[0].orderStatus, 'pending_payment');
  assert.equal(r.lost.length, 1); assert.equal(r.lost[0].title, 'B');
  const cur = m.getShow(show.id, beto.id).auction;
  m.bid(beto.id, c.id, cur.minNext);
  r = m.myBids(ana.id);
  assert.equal(r.active[0].state, 'outbid'); assert.equal(r.active[0].myBid, 10000);
  // Nadie ve las pujas de otro: cada quien solo las suyas.
  assert.equal(m.myBids(s.seller.id).active.length, 0);
  // Pasados 30 días, lo terminado deja de aparecer.
  s.tick(31 * 24 * 3600 * 1000);
  r = m.myBids(ana.id);
  assert.equal(r.won.length + r.lost.length, 0);
});

test('calendario .ics: evento válido, escapado y con aviso 15 min antes', (t) => {
  const s = setup(); const m = s.market;
  t.after(() => m.stop());
  const when = s.now() + 2 * 24 * 3600 * 1000;
  const show = m.createShow(s.seller.id, { title: 'Cartas, sobres; y más\nhoy', category: 'Pokémon', scheduledAt: when, description: 'Línea 1\nLínea 2' });
  const ics = m.showCalendar(show.id, 'https://remate.example:8443');
  assert.match(ics.body, /^BEGIN:VCALENDAR\r\n/);
  assert.match(ics.body, /\r\nEND:VCALENDAR\r\n$/);
  assert.ok(ics.body.includes(`DTSTART:${new Date(when).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')}`));
  assert.ok(ics.body.includes('TRIGGER:-PT15M'));
  const unfolded = ics.body.replace(/\r\n /g, '');
  assert.ok(unfolded.includes('Cartas\\, sobres\\; y más\\nhoy'), 'texto escapado');
  assert.ok(unfolded.includes('https://remate.example:8443/s/'));
  // Ninguna línea pasa de 75 octetos (RFC 5545).
  for (const line of ics.body.split('\r\n')) assert.ok(Buffer.byteLength(line) <= 75, line);
  assert.equal(ics.filename, `remate-live-show-${show.id}.ics`);
  assert.throws(() => m.showCalendar(999999), (e) => e.status === 404);
});

test('sesiones: cerrar una concreta (solo las propias) y actividad de seguridad', (t) => {
  const s = setup(); const m = s.market;
  t.after(() => m.stop());
  const a2 = m.login({ username: 'ana', password: PW }, { ip: '10.0.0.2', userAgent: 'Celular de Ana' });
  try { m.login({ username: 'ana', password: 'mala' }, { ip: '10.0.0.9' }); } catch { /* intento fallido */ }
  const list = m.listSessions(s.ana.user.id, s.ana.token);
  assert.equal(list.length, 2);
  const other = list.find((x) => !x.current); const mine = list.find((x) => x.current);
  assert.ok(Number.isInteger(other.id));
  assert.ok(!('token' in other));
  // No se puede cerrar la sesión de otra persona ni la actual; ids raros rechazados.
  assert.throws(() => m.revokeSession(s.beto.user.id, other.id, s.beto.token), (e) => e.status === 404);
  assert.throws(() => m.revokeSession(s.ana.user.id, mine.id, s.ana.token), (e) => e.status === 400);
  for (const bad of ['1 OR 1=1', -1, 0, 1.5, 'x']) assert.throws(() => m.revokeSession(s.ana.user.id, bad, s.ana.token), (e) => e.status === 400 || e.status === 404);
  m.revokeSession(s.ana.user.id, other.id, s.ana.token);
  assert.equal(m.userByToken(a2.token), null);
  assert.equal(m.listSessions(s.ana.user.id, s.ana.token).length, 1);
  const ev = m.securityActivity(s.ana.user.id).map((e) => e.action);
  for (const a of ['session_revoked', 'login_failed', 'login']) assert.ok(ev.includes(a), a);
  assert.ok(!m.securityActivity(s.beto.user.id).some((e) => e.action === 'session_revoked'));
});

test('vistos recientemente: solo disponibles, en el orden pedido y con ids saneados', (t) => {
  const s = setup(); const m = s.market;
  t.after(() => m.stop());
  const mk = (title) => m.createListing(s.seller.id, { title, category: 'Pokémon', price: 50000, startBid: 10000, quantity: 1, allowBuyNow: true });
  const a = mk('A'); const b = mk('B'); const c = mk('C');
  s.db.run("UPDATE listings SET status = 'archived' WHERE id = ?", b.id);
  const r = m.listListings({ ids: `${c.id},${b.id},x,${a.id},-3,${a.id},1 OR 1=1` });
  assert.deepEqual(r.map((x) => x.title), ['C', 'A']);
  assert.deepEqual(m.listListings({ ids: 'nada' }), []);
});
