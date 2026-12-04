'use strict';
// Simulación de carga de un show en vivo contra una copia TEMPORAL y local de la app.
// Muchos compradores conectados por WebSocket pujan, chatean y reaccionan a la vez;
// al final se imprime cuánto tardó cada cosa y dónde hubo errores.
//
// Uso: npm run simulate                      (60 compradores, 4 subastas de 12 s)
//      npm run simulate -- --buyers 150 --auctions 6 --duration 15
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const { monitorEventLoopDelay, performance } = require('node:perf_hooks');
const { fork } = require('node:child_process');
const WebSocket = require('ws');

// El servidor corre en su propio proceso: así el retardo y la memoria medidos son solo suyos.
if (process.argv.includes('--server')) {
  const { createApp } = require('../server');
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sim-'));
  const { server, db } = createApp({ dataDir, rateLimits: true, backups: false, trustProxy: true, sellerSignup: true, captcha: false, breachCheck: false });
  const loop = monitorEventLoopDelay({ resolution: 10 });
  server.listen(0, '127.0.0.1', () => process.send({ port: server.address().port }));
  process.on('message', (m) => {
    if (m.sql) { db.run(m.sql); process.send({ ok: true }); }
    if (m.loop === 'start') { loop.reset(); loop.enable(); process.send({ ok: true }); }
    if (m.loop === 'stop') { loop.disable(); process.send({ p50: loop.percentile(50) / 1e6, p99: loop.percentile(99) / 1e6, max: loop.max / 1e6, rss: process.memoryUsage().rss, heap: process.memoryUsage().heapUsed }); }
    if (m.sql === undefined && m.loop === undefined && m.get) process.send(db.get(m.get));
    if (m.exit) process.exit(0);
  });
  return;
}

const arg = (name, def) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? Number(process.argv[i + 1]) : def; };
const BUYERS = arg('buyers', 60);
const AUCTIONS = arg('auctions', 4);
const DURATION = arg('duration', 12);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rnd = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
const pick = (xs) => xs[Math.floor(Math.random() * xs.length)];

// ── Métricas
const lat = new Map(); // ruta -> [ms]
const codes = new Map(); // ruta -> {código: n}
const record = (key, ms, status) => {
  if (!lat.has(key)) { lat.set(key, []); codes.set(key, {}); }
  lat.get(key).push(ms);
  const c = codes.get(key); c[status] = (c[status] || 0) + 1;
};
const pct = (xs, p) => { if (!xs.length) return 0; const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))]; };
const fmt = (n) => n.toFixed(n < 10 ? 1 : 0).padStart(6);

(async () => {
  const child = fork(__filename, ['--server'], { execArgv: ['--disable-warning=ExperimentalWarning'] });
  const ask = (msg) => new Promise((r) => { child.once('message', r); child.send(msg); });
  const { port } = await new Promise((r) => child.once('message', r));
  const base = `http://127.0.0.1:${port}`;
  const db = { run: (sql) => ask({ sql }), get: (sql) => ask({ get: sql }) };
  let ipSeq = 1;
  const client = (ip = `10.1.${Math.floor(ipSeq / 250)}.${(ipSeq++ % 250) + 1}`) => {
    const c = { cookie: '', ip };
    c.call = async (method, url, body, key) => {
      const t0 = performance.now();
      const res = await fetch(base + url, { method, headers: { Origin: base, 'X-Forwarded-For': c.ip, 'Content-Type': 'application/json', ...(c.cookie ? { Cookie: c.cookie } : {}) }, body: body !== undefined ? JSON.stringify(body) : undefined });
      const set = res.headers.get('set-cookie'); if (set) c.cookie = set.split(';')[0];
      const data = await res.json().catch(() => null);
      record(key || `${method} ${url.replace(/\d+/g, ':id')}`, performance.now() - t0, res.status);
      return { status: res.status, data };
    };
    return c;
  };

  console.log(`\n🎬 Simulación: ${BUYERS} compradores · ${AUCTIONS} subastas de ${DURATION} s\n`);

  // ── Vendedor con show en vivo y piezas
  const seller = client();
  await seller.call('POST', '/api/auth/register', { username: 'sim_vendedor', password: 'Clave-Fuerte-2026!' });
  await seller.call('POST', '/api/me/seller', { storeName: 'Tienda Simulada', categories: ['Pokémon'], experience: 'facebook', acceptTerms: true });
  await db.run("UPDATE users SET stripe_account_id='acct_sim', stripe_transfers_active=1, stripe_details_submitted=1, stripe_payouts_enabled=1 WHERE username='sim_vendedor'");
  const show = (await seller.call('POST', '/api/shows', { title: 'Live de simulación', category: 'Pokémon', goLive: true })).data;
  if (!show || !show.id) throw new Error('No se pudo abrir el show: ' + JSON.stringify(show));
  const items = [];
  for (let i = 0; i < AUCTIONS; i++) items.push((await seller.call('POST', '/api/listings', { title: `Pieza simulada ${i + 1}`, category: 'Pokémon', price: 50000, quantity: 1, image: '/demo/item-slab.svg' })).data);

  // ── Compradores: cuenta, WebSocket y unión a la sala
  const buyers = [];
  const wsLatency = []; // ms entre que el servidor acepta una puja y cada espectador la ve
  let wsMsgs = 0; let wsDrops = 0; let reactionMsgs = 0;
  for (let i = 0; i < BUYERS; i++) {
    const b = client(); b.name = `sim_comprador_${i}`;
    // Registro en tandas para no chocar con el límite de altas por IP (cada comprador tiene su IP).
    await b.call('POST', '/api/auth/register', { username: b.name, password: 'Clave-Fuerte-2026!' });
    buyers.push(b);
  }
  await Promise.all(buyers.map((b) => new Promise((resolve) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`, { headers: { Origin: base, Cookie: b.cookie, 'X-Forwarded-For': b.ip } });
    b.ws = ws; b.outbid = 0;
    ws.on('open', () => { ws.send(JSON.stringify({ type: 'join', showId: show.id })); resolve(); });
    ws.on('message', (raw) => {
      wsMsgs++;
      const m = JSON.parse(String(raw));
      if (m.type === 'auction' && m.auction) {
        b.minNext = m.auction.minNext; // como la app: el botón siempre muestra la puja mínima vigente
        // serverNow es la hora del servidor al armar el mensaje (misma máquina, mismo reloj).
        if (m.auction.status === 'running' && m.auction.serverNow) wsLatency.push(Date.now() - m.auction.serverNow);
      }
      if (m.type === 'reactions') reactionMsgs++;
      if (m.type === 'outbid') b.outbid++;
    });
    ws.on('close', () => { wsDrops++; });
    ws.on('error', () => resolve());
  })));
  await sleep(300);
  const viewers = (await seller.call('GET', `/api/shows/${show.id}`)).data;
  console.log(`👥 Conectados: ${BUYERS} · el show reporta ${viewers && (viewers.viewers ?? (viewers.show && viewers.show.viewers))} espectadores`);

  // ── Subastas: pujas concurrentes + chat + reacciones
  await ask({ loop: 'start' });
  const t0 = Date.now(); let accepted = 0; let rejected = 0; let retried = 0; const rejectReasons = {};
  for (let k = 0; k < AUCTIONS; k++) {
    const a = (await seller.call('POST', `/api/shows/${show.id}/auctions`, { listingId: items[k].id, startBid: 10000, duration: DURATION })).data;
    if (!a || !a.id) { console.log('  ⚠️  no se pudo abrir la subasta', a); continue; }
    const end = Date.now() + DURATION * 1000 - 400;
    const active = buyers.filter(() => Math.random() < 0.6); // no todos pujan
    // Cada comprador tiene un tope distinto para esta pieza (entre $150 y $1,800).
    for (const b of buyers) { b.minNext = a.minNext; b.max = rnd(150, 1800) * 100; }
    await Promise.all(active.map(async (b) => {
      await sleep(rnd(0, 1500));
      while (Date.now() < end) {
        const roll = Math.random();
        if (roll < 0.55 && b.minNext <= b.max) {
          // Toca "Pujar" con el monto que ve en pantalla (a veces sube un poco más).
          const amount = b.minNext + (Math.random() < 0.2 ? rnd(1, 3) * 1000 : 0);
          const r = await b.call('POST', `/api/auctions/${a.id}/bid`, { amount }, 'POST /api/auctions/:id/bid');
          if (r.status === 200) { accepted++; b.minNext = r.data.minNext; } else {
            rejected++; const why = `${r.status} ${r.data && (r.data.code || r.data.error) || ''}`.replace(/\$[\d.,]+/, '$X'); rejectReasons[why] = (rejectReasons[why] || 0) + 1;
            if (r.data && r.data.auction) { b.minNext = r.data.auction.minNext; retried++; } // el servidor manda la puja vigente
          }
        } else if (roll < 0.75) {
          await b.call('POST', `/api/shows/${show.id}/chat`, { body: pick(['¡Vamos!', 'Qué bonita 😍', 'Yo voy', '¿Cuánto el envío?', 'Subo 🔥']) }, 'POST /api/shows/:id/chat');
        } else {
          await b.call('POST', `/api/shows/${show.id}/react`, { emoji: pick(['❤️', '🔥', '👏']) }, 'POST /api/shows/:id/react');
        }
        await sleep(rnd(250, 1400));
      }
    }));
    await sleep(1500); // cierre y cobro
    const fin = await db.get(`SELECT status, current_bid, leader_id FROM auctions WHERE id = ${Number(a.id)}`);
    console.log(`  🔨 Subasta ${k + 1}: ${fin.status} en $${(fin.current_bid / 100).toFixed(2)} · ${active.length} pujadores`);
  }
  const secs = (Date.now() - t0) / 1000;
  const loop = await ask({ loop: 'stop' });

  // ── Navegación típica durante el live (lo que hace la app al entrar)
  await Promise.all(buyers.slice(0, 30).map((b) => Promise.all([
    b.call('GET', '/api/me'), b.call('GET', `/api/shows/${show.id}`), b.call('GET', '/api/shows?status=live', undefined, 'GET /api/shows?status=live'), b.call('GET', '/api/notifications'),
  ])));

  // ── Reporte
  console.log('\n📊 Latencia por ruta (ms)            n     p50    p95    máx   códigos');
  for (const [k, xs] of [...lat.entries()].sort((a, b) => b[1].length - a[1].length)) {
    console.log(`  ${k.padEnd(32)} ${String(xs.length).padStart(5)} ${fmt(pct(xs, 50))} ${fmt(pct(xs, 95))} ${fmt(Math.max(...xs))}   ${JSON.stringify(codes.get(k))}`);
  }
  console.log(`\n⚡ Pujas aceptadas ${accepted} · rechazadas ${rejected} (${(accepted / secs).toFixed(1)} pujas/s)`);
  for (const [why, n] of Object.entries(rejectReasons).sort((a, b) => b[1] - a[1]).slice(0, 6)) console.log(`     ${String(n).padStart(5)} × ${why}`);
  console.log(`📡 Difusión WS de pujas a ${BUYERS} espectadores: p50 ${pct(wsLatency, 50).toFixed(1)} ms · p95 ${pct(wsLatency, 95).toFixed(1)} ms · máx ${Math.max(0, ...wsLatency).toFixed(1)} ms`);
  console.log(`   Mensajes WS recibidos: ${wsMsgs} (${(wsMsgs / secs / BUYERS).toFixed(1)}/s por espectador) · desconexiones inesperadas: ${wsDrops}`);
  console.log(`   Mensajes de reacciones agrupadas: ${reactionMsgs} · avisos "te superaron" entregados: ${buyers.reduce((s, b) => s + b.outbid, 0)}`);
  console.log(`🫀 Retardo del event loop del servidor: p50 ${loop.p50.toFixed(1)} ms · p99 ${loop.p99.toFixed(1)} ms · máx ${loop.max.toFixed(1)} ms`);
  console.log(`🧠 Memoria del servidor: ${(loop.rss / 1048576).toFixed(0)} MB (heap ${(loop.heap / 1048576).toFixed(0)} MB)`);
  const errors = [...codes.entries()].flatMap(([k, c]) => Object.entries(c).filter(([s]) => Number(s) >= 500).map(([s, n]) => `${k} → ${s} ×${n}`));
  console.log(errors.length ? `\n🔴 Errores del servidor:\n  ${errors.join('\n  ')}` : '\n🟢 Sin errores 5xx');

  for (const b of buyers) b.ws.terminate();
  child.send({ exit: true }); setTimeout(() => process.exit(errors.length ? 1 : 0), 200);
})().catch((e) => { console.error(e); process.exit(1); });
