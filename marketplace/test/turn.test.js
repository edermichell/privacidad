'use strict';
// Servidor TURN integrado: autenticación, asignaciones, relevo cerrado entre asignaciones y límites.
const test = require('node:test');
const assert = require('node:assert/strict');
const net = require('node:net');
const crypto = require('node:crypto');
const { createTurnServer, turnCredentials, buildMessage, parseMessage, xorAddress, readXorAddress, REALM, A, METHODS } = require('../src/turn');

const SECRET = 'secreto-de-prueba';
const { ALLOCATE, REFRESH, SEND, DATA, CREATE_PERMISSION, CHANNEL_BIND, BINDING } = METHODS;

/** Cliente TURN mínimo sobre TCP (lo que hace el navegador). */
function client(port, { proxyHeader } = {}) {
  const sock = net.connect(port, '127.0.0.1');
  let buf = Buffer.alloc(0);
  const waiting = [];
  const inbox = [];
  sock.on('data', (d) => {
    buf = Buffer.concat([buf, d]);
    while (buf.length >= 4) {
      if ((buf[0] & 0xc0) === 0x40) {
        const len = buf.readUInt16BE(2); const total = 4 + len + ((4 - (len % 4)) % 4);
        if (buf.length < total) break;
        inbox.push({ channel: buf.readUInt16BE(0), data: buf.subarray(4, 4 + len) }); buf = buf.subarray(total);
      } else {
        if (buf.length < 20) break;
        const len = buf.readUInt16BE(2); if (buf.length < 20 + len) break;
        const m = parseMessage(Buffer.from(buf.subarray(0, 20 + len))); buf = buf.subarray(20 + len);
        const w = waiting.findIndex((x) => x.tid.equals(m.tid));
        if (w >= 0) waiting.splice(w, 1)[0].res(m); else inbox.push(m);
      }
    }
  });
  const ready = new Promise((r) => sock.once('connect', () => { if (proxyHeader) sock.write(proxyHeader); r(); }));
  const c = {
    sock, inbox, closed: new Promise((r) => sock.once('close', r)),
    async req(method, attrs, key) {
      await ready;
      const tid = crypto.randomBytes(12);
      const p = new Promise((res) => waiting.push({ tid, res }));
      sock.write(buildMessage(method, 0, tid, attrs(tid), key));
      return Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('sin respuesta')), 1500))]);
    },
    async auth(username, password) {
      const first = await c.req(ALLOCATE, () => [[A.REQUESTED_TRANSPORT, Buffer.from([17, 0, 0, 0])]]);
      c.nonce = first.get(A.NONCE).toString();
      c.username = username;
      c.key = crypto.createHash('md5').update(`${username}:${REALM}:${password}`).digest();
      return first;
    },
    authed(method, extra = () => []) {
      return c.req(method, (tid) => [...extra(tid), [A.USERNAME, Buffer.from(c.username)], [A.REALM, Buffer.from(REALM)], [A.NONCE, Buffer.from(c.nonce)]], c.key);
    },
    allocate() { return c.authed(ALLOCATE, () => [[A.REQUESTED_TRANSPORT, Buffer.from([17, 0, 0, 0])]]); },
    send(ip, port, data) { sock.write(buildMessage(SEND, 1, crypto.randomBytes(12), [[A.XOR_PEER_ADDRESS, xorAddress(ip, port, null)], [A.DATA, data]])); },
    close() { sock.destroy(); },
  };
  return c;
}
const errCode = (m) => { const v = m.get(A.ERROR_CODE); return v ? v[2] * 100 + v[3] : 0; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const relayed = (m) => readXorAddress(m.get(A.XOR_RELAYED_ADDRESS), m.tid);

async function setup(t, opts = {}) {
  const turn = createTurnServer({ secret: SECRET, relayIp: '10.0.0.5', ...opts });
  const { port } = await turn.listen(0, '127.0.0.1');
  t.after(() => turn.close());
  return { turn, port };
}

test('TURN: desafío 401, credenciales temporales y asignación', async (t) => {
  const { port } = await setup(t);
  const c = client(port); t.after(() => c.close());
  const b = await c.req(BINDING, () => []);
  assert.equal(b.cls, 2); // Binding sin credenciales: permitido
  const { username, credential } = turnCredentials(SECRET, 'u7');
  const first = await c.auth(username, credential);
  assert.equal(errCode(first), 401);
  assert.equal(first.get(A.REALM).toString(), REALM);
  const ok = await c.allocate();
  assert.equal(ok.cls, 2, `error ${errCode(ok)}`);
  assert.deepEqual(relayed(ok).ip, '10.0.0.5');
  assert.equal(ok.get(A.LIFETIME).readUInt32BE(0), 600);
  assert.ok(ok.get(A.MESSAGE_INTEGRITY)); // la respuesta va firmada
  // Segunda asignación en la misma conexión → 437
  assert.equal(errCode(await c.allocate()), 437);
  // Refresh con LIFETIME 0 libera
  const r = await c.authed(REFRESH, () => [[A.LIFETIME, Buffer.from([0, 0, 0, 0])]]);
  assert.equal(r.cls, 2);
});

test('TURN: contraseña equivocada, credencial vencida o ajena son rechazadas', async (t) => {
  const { turn, port } = await setup(t);
  const bad = client(port); t.after(() => bad.close());
  const { username } = turnCredentials(SECRET, 'u1');
  await bad.auth(username, 'adivinanza');
  assert.equal(errCode(await bad.allocate()), 401);
  const expired = client(port); t.after(() => expired.close());
  const old = turnCredentials(SECRET, 'u1', -60);
  await expired.auth(old.username, old.credential);
  assert.equal(errCode(await expired.allocate()), 401);
  const other = client(port); t.after(() => other.close());
  const forged = turnCredentials('otro-secreto', 'u1');
  await other.auth(forged.username, forged.credential);
  assert.equal(errCode(await other.allocate()), 401);
  assert.equal(turn.stats().allocations, 0);
  assert.ok(turn.stats().authFailures >= 3);
});

test('TURN: relevo entre dos asignaciones (indicaciones y canales)', async (t) => {
  const { turn, port } = await setup(t);
  const host = client(port); const viewer = client(port);
  t.after(() => { host.close(); viewer.close(); });
  const h = turnCredentials(SECRET, 'u1'); const v = turnCredentials(SECRET, 'g-abc');
  await host.auth(h.username, h.credential); await viewer.auth(v.username, v.credential);
  const ha = relayed(await host.allocate()); const va = relayed(await viewer.allocate());
  // Sin permiso del receptor, nada pasa.
  assert.equal((await host.authed(CREATE_PERMISSION, (tid) => [[A.XOR_PEER_ADDRESS, xorAddress(va.ip, va.port, tid)]])).cls, 2);
  host.send(va.ip, va.port, Buffer.from('hola-1'));
  await sleep(100);
  assert.equal(viewer.inbox.length, 0);
  // Con permiso en ambos lados, llega como indicación DATA con la dirección de relevo del vendedor.
  assert.equal((await viewer.authed(CREATE_PERMISSION, (tid) => [[A.XOR_PEER_ADDRESS, xorAddress(ha.ip, ha.port, tid)]])).cls, 2);
  host.send(va.ip, va.port, Buffer.from('hola-2'));
  await sleep(100);
  const d = viewer.inbox.shift();
  assert.equal(d.method, DATA);
  assert.equal(d.get(A.DATA).toString(), 'hola-2');
  assert.deepEqual(readXorAddress(d.get(A.XOR_PEER_ADDRESS), d.tid), { family: 4, ip: ha.ip, port: ha.port });
  // Canal: el espectador enlaza el canal 0x4001 al vendedor y recibe ChannelData.
  assert.equal((await viewer.authed(CHANNEL_BIND, (tid) => [[A.CHANNEL_NUMBER, Buffer.from([0x40, 0x01, 0, 0])], [A.XOR_PEER_ADDRESS, xorAddress(ha.ip, ha.port, tid)]])).cls, 2);
  host.send(va.ip, va.port, Buffer.from('video!'));
  await sleep(100);
  assert.deepEqual(viewer.inbox.shift(), { channel: 0x4001, data: Buffer.from('video!') });
  // Y el espectador responde por el canal (con relleno a 4 bytes).
  const pkt = Buffer.from('ok'); const fr = Buffer.alloc(8); fr.writeUInt16BE(0x4001, 0); fr.writeUInt16BE(2, 2); pkt.copy(fr, 4);
  viewer.sock.write(fr);
  await sleep(100);
  const back = host.inbox.shift();
  assert.equal(back.get(A.DATA).toString(), 'ok');
  assert.ok(turn.stats().relayedPackets >= 3);
});

test('TURN: relevo cerrado (no reenvía a internet ni a la red local) y límites', async (t) => {
  const { turn, port } = await setup(t, { perUser: 2, perHost: 3, maxKbps: 8 }); // 1 KB/s por asignación
  const a = client(port); t.after(() => a.close());
  const cred = turnCredentials(SECRET, 'u5');
  await a.auth(cred.username, cred.credential);
  await a.allocate();
  for (const ip of ['127.0.0.1', '192.168.1.1', '8.8.8.8', '169.254.169.254']) {
    await a.authed(CREATE_PERMISSION, (tid) => [[A.XOR_PEER_ADDRESS, xorAddress(ip, 53, tid)]]);
    a.send(ip, 53, Buffer.from('ataque'));
  }
  await sleep(100);
  assert.equal(turn.stats().relayedPackets, 0);
  assert.equal(turn.stats().droppedPackets, 4);
  // Máximo de asignaciones por usuario
  const b = client(port); const c = client(port);
  t.after(() => { b.close(); c.close(); });
  await b.auth(cred.username, cred.credential); await c.auth(cred.username, cred.credential);
  assert.equal((await b.allocate()).cls, 2);
  assert.equal(errCode(await c.allocate()), 486);
  // Quien transmite (credencial "h…", firmada por el servidor) tiene más cupo: una por espectador.
  const hc = turnCredentials(SECRET, 'h5'); const hs = [];
  for (let i = 0; i < 4; i++) { const h = client(port); hs.push(h); t.after(() => h.close()); await h.auth(hc.username, hc.credential); }
  assert.deepEqual((await Promise.all(hs.slice(0, 3).map((h) => h.allocate()))).map((m) => m.cls), [2, 2, 2]);
  assert.equal(errCode(await hs[3].allocate()), 486);
  // Cambiar "u" por "h" en una credencial propia no sirve: la firma ya no coincide.
  const fake = client(port); t.after(() => fake.close());
  await fake.auth(cred.username.replace(':u', ':h'), cred.credential);
  assert.equal(errCode(await fake.allocate()), 401);
  // Ancho de banda: de 10 paquetes de 400 B a 1 KB/s, la mayoría se descarta.
  const r = client(port); t.after(() => r.close());
  const rc = turnCredentials(SECRET, 'u6');
  await r.auth(rc.username, rc.credential);
  const ra = relayed(await r.allocate());
  await r.authed(CREATE_PERMISSION, (tid) => [[A.XOR_PEER_ADDRESS, xorAddress('10.0.0.5', 1, tid)]]);
  const before = turn.stats().relayedPackets;
  assert.equal((await b.authed(CREATE_PERMISSION, (tid) => [[A.XOR_PEER_ADDRESS, xorAddress('10.0.0.5', ra.port, tid)]])).cls, 2);
  for (let i = 0; i < 10; i++) b.send('10.0.0.5', ra.port, Buffer.alloc(400));
  await sleep(150);
  const passed = turn.stats().relayedPackets - before;
  assert.ok(passed >= 1 && passed <= 3, `pasaron ${passed}`);
});

test('TURN: PROXY protocol v2 de Tailscale trae la IP real; basura cierra la conexión', async (t) => {
  const { port } = await setup(t);
  const hdr = Buffer.concat([Buffer.from('0d0a0d0a000d0a515549540a', 'hex'), Buffer.from([0x21, 0x11, 0, 12]), Buffer.from([201, 141, 7, 9, 127, 0, 0, 1]), Buffer.from([0x1f, 0x90, 0x27, 0x10])]);
  const c = client(port, { proxyHeader: hdr }); t.after(() => c.close());
  const b = await c.req(BINDING, () => []);
  assert.deepEqual(readXorAddress(b.get(A.XOR_MAPPED_ADDRESS), b.tid), { family: 4, ip: '201.141.7.9', port: 8080 });
  const junk = net.connect(port, '127.0.0.1');
  junk.on('error', () => {});
  junk.write('GET / HTTP/1.1\r\nHost: x\r\n\r\n');
  await new Promise((r) => junk.once('close', r));
});

test('API: /api/rtc/ice entrega credenciales temporales válidas y la configuración se valida', async (t) => {
  const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
  const { createApp, configFromEnv } = require('../server');
  // Sin TURN: solo STUN
  const d0 = fs.mkdtempSync(path.join(os.tmpdir(), 'turn-'));
  const a0 = createApp({ dataDir: d0, rateLimits: false, backups: false, push: null });
  await new Promise((r) => a0.server.listen(0, r));
  const r0 = await (await fetch(`http://127.0.0.1:${a0.server.address().port}/api/rtc/ice`)).json();
  assert.equal(r0.relay, false);
  assert.ok(r0.iceServers.every((x) => !x.username));
  a0.server.close();
  // Con TURN integrado
  const d1 = fs.mkdtempSync(path.join(os.tmpdir(), 'turn-'));
  const a1 = createApp({ dataDir: d1, rateLimits: false, backups: false, push: null, turn: { urls: ['turns:pc.ts.net:10000?transport=tcp'], listen: '127.0.0.1:0' } });
  await new Promise((r) => a1.server.listen(0, r));
  t.after(() => { a1.server.close(); fs.rmSync(d0, { recursive: true, force: true }); fs.rmSync(d1, { recursive: true, force: true }); });
  const r1 = await (await fetch(`http://127.0.0.1:${a1.server.address().port}/api/rtc/ice`)).json();
  assert.equal(r1.relay, true);
  const tcfg = r1.iceServers.find((x) => x.username);
  assert.deepEqual(tcfg.urls, ['turns:pc.ts.net:10000?transport=tcp']);
  const secret = fs.readFileSync(path.join(d1, 'turn-secret'), 'utf8').trim();
  assert.equal(tcfg.credential, crypto.createHmac('sha1', secret).update(tcfg.username).digest('base64'));
  // La credencial entregada sirve en el TURN integrado
  await new Promise((r) => setTimeout(r, 50));
  const c = client(a1.turn.server.address().port); t.after(() => c.close());
  await c.auth(tcfg.username, tcfg.credential);
  assert.equal((await c.allocate()).cls, 2);
  // Cupo de anfitrión solo para quien tiene un show en vivo o programado
  const reg = await fetch(`http://127.0.0.1:${a1.server.address().port}/api/auth/register`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'host_turn', password: 'Clave-Fuerte-2026!' }) });
  const cookie = reg.headers.get('set-cookie').split(';')[0];
  const idFor = async () => (await (await fetch(`http://127.0.0.1:${a1.server.address().port}/api/rtc/ice?role=host`, { headers: { cookie } })).json()).iceServers.find((x) => x.username).username.split(':')[1];
  assert.match(await idFor(), /^u\d+$/);
  a1.db.run("INSERT INTO shows (seller_id, title, category, status, scheduled_at, created_at) SELECT id, 'Show', 'Pokémon', 'scheduled', 0, 0 FROM users WHERE username = 'host_turn'");
  assert.match(await idFor(), /^h\d+$/);
  // Validación de TURN_URL
  assert.throws(() => configFromEnv({ TURN_URL: 'https://pc.ts.net:10000' }), /turn: o turns:/);
  const cfg = configFromEnv({ TURN_URL: 'turns:pc.ts.net:10000?transport=tcp', TURN_LISTEN: 'off' });
  assert.equal(cfg.turn.listen, null);
  assert.equal(configFromEnv({}).turn, null);
});
