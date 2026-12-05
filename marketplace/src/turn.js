'use strict';
// Servidor TURN integrado (RFC 8656 / 5766) para el video en vivo cuando la conexión directa falla
// (datos móviles con NAT estricto, redes de oficina, Wi-Fi de hoteles).
//
// Diseño pensado para una PC detrás de Tailscale Funnel:
//  - Los navegadores llegan por TCP (Funnel termina el TLS en el puerto 10000 → "turns:").
//  - RELEVO CERRADO: solo se reenvían datos entre asignaciones de este mismo servidor (vendedor ↔
//    espectador, ambos conectados por TURN). Nunca se envía UDP a ninguna otra dirección, así que no
//    puede usarse como proxy abierto ni para alcanzar la red local (SSRF), y no requiere abrir puertos
//    ni reglas de firewall en Windows.
//  - Credenciales temporales estilo "TURN REST API" (las mismas que coturn con use-auth-secret):
//    usuario = "<expira_unix>:<id>", contraseña = base64(HMAC-SHA1(secreto, usuario)).
const net = require('node:net');
const os = require('node:os');
const crypto = require('node:crypto');
const zlib = require('node:zlib');

const MAGIC = 0x2112a442;
const REALM = 'rematelive';
const SOFTWARE = 'RemateLive TURN';

// Métodos
const BINDING = 0x001; const ALLOCATE = 0x003; const REFRESH = 0x004; const SEND = 0x006; const DATA = 0x007;
const CREATE_PERMISSION = 0x008; const CHANNEL_BIND = 0x009;
// Clases
const REQUEST = 0; const INDICATION = 1; const SUCCESS = 2; const ERROR = 3;
// Atributos
const A = {
  MAPPED_ADDRESS: 0x0001, USERNAME: 0x0006, MESSAGE_INTEGRITY: 0x0008, ERROR_CODE: 0x0009, CHANNEL_NUMBER: 0x000c,
  LIFETIME: 0x000d, XOR_PEER_ADDRESS: 0x0012, DATA: 0x0013, REALM: 0x0014, NONCE: 0x0015, XOR_RELAYED_ADDRESS: 0x0016,
  REQUESTED_ADDRESS_FAMILY: 0x0017, REQUESTED_TRANSPORT: 0x0019, XOR_MAPPED_ADDRESS: 0x0020, SOFTWARE: 0x8022, FINGERPRINT: 0x8028,
};
const ERR_TEXT = {
  400: 'Bad Request', 401: 'Unauthorized', 403: 'Forbidden', 437: 'Allocation Mismatch', 438: 'Stale Nonce',
  440: 'Address Family not Supported', 441: 'Wrong Credentials', 442: 'Unsupported Transport Protocol',
  486: 'Allocation Quota Reached', 508: 'Insufficient Capacity',
};
const PROXY_V2_SIG = Buffer.from('0d0a0d0a000d0a515549540a', 'hex');

const msgType = (method, cls) => (method & 0x000f) | ((method & 0x0070) << 1) | ((method & 0x0f80) << 2) | ((cls & 1) << 4) | ((cls & 2) << 7);
const parseType = (t) => ({ method: (t & 0x000f) | ((t & 0x00e0) >> 1) | ((t & 0x3e00) >> 2), cls: ((t & 0x0010) >> 4) | ((t & 0x0100) >> 7) });

/** Credencial temporal compatible con coturn (use-auth-secret). */
function turnCredentials(secret, id, ttlSeconds = 6 * 3600, nowMs = Date.now()) {
  const username = `${Math.floor(nowMs / 1000) + ttlSeconds}:${id}`;
  const credential = crypto.createHmac('sha1', secret).update(username).digest('base64');
  return { username, credential, ttl: ttlSeconds };
}

function lanIPv4() {
  for (const list of Object.values(os.networkInterfaces())) {
    for (const i of list || []) if (i.family === 'IPv4' && !i.internal) return i.address;
  }
  return '10.255.255.1';
}

// ── Codificación STUN ──
function xorAddress(ip, port, tid) {
  if (net.isIPv6(ip)) {
    const b = Buffer.alloc(20);
    b[1] = 0x02;
    b.writeUInt16BE(port ^ (MAGIC >>> 16), 2);
    const raw = ipv6Bytes(ip);
    const key = Buffer.concat([Buffer.from([0x21, 0x12, 0xa4, 0x42]), tid]);
    for (let i = 0; i < 16; i++) b[4 + i] = raw[i] ^ key[i];
    return b;
  }
  const b = Buffer.alloc(8);
  b[1] = 0x01;
  b.writeUInt16BE(port ^ (MAGIC >>> 16), 2);
  const n = ip.split('.').reduce((acc, x) => ((acc << 8) | Number(x)) >>> 0, 0);
  b.writeUInt32BE((n ^ MAGIC) >>> 0, 4);
  return b;
}
function ipv6Bytes(ip) {
  const [head, tail] = ip.split('::');
  const h = head ? head.split(':') : [];
  const t = tail !== undefined && tail ? tail.split(':') : [];
  const groups = tail !== undefined ? [...h, ...Array(8 - h.length - t.length).fill('0'), ...t] : h;
  const b = Buffer.alloc(16);
  groups.forEach((g, i) => b.writeUInt16BE(parseInt(g || '0', 16), i * 2));
  return b;
}
function readXorAddress(v, tid) {
  if (!v || v.length < 8) return null;
  const family = v[1];
  const port = v.readUInt16BE(2) ^ (MAGIC >>> 16);
  if (family === 0x01) {
    const n = (v.readUInt32BE(4) ^ MAGIC) >>> 0;
    return { family: 4, ip: [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join('.'), port };
  }
  if (family === 0x02 && v.length >= 20) {
    const key = Buffer.concat([Buffer.from([0x21, 0x12, 0xa4, 0x42]), tid]);
    const raw = Buffer.alloc(16);
    for (let i = 0; i < 16; i++) raw[i] = v[4 + i] ^ key[i];
    const parts = []; for (let i = 0; i < 16; i += 2) parts.push(raw.readUInt16BE(i).toString(16));
    return { family: 6, ip: parts.join(':'), port };
  }
  return null;
}

function parseMessage(buf) {
  const type = buf.readUInt16BE(0);
  const len = buf.readUInt16BE(2);
  const tid = buf.subarray(8, 20);
  const attrs = [];
  let off = 20;
  while (off + 4 <= 20 + len) {
    const t = buf.readUInt16BE(off); const l = buf.readUInt16BE(off + 2);
    if (off + 4 + l > 20 + len) break;
    attrs.push({ type: t, value: buf.subarray(off + 4, off + 4 + l), offset: off });
    off += 4 + l + ((4 - (l % 4)) % 4);
  }
  return { ...parseType(type), tid, attrs, raw: buf, get: (t) => { const a = attrs.find((x) => x.type === t); return a ? a.value : null; } };
}

function buildMessage(method, cls, tid, attrs, key) {
  const parts = [];
  for (const [t, v] of attrs) {
    const h = Buffer.alloc(4); h.writeUInt16BE(t, 0); h.writeUInt16BE(v.length, 2);
    parts.push(h, v, Buffer.alloc((4 - (v.length % 4)) % 4));
  }
  let body = Buffer.concat(parts);
  const header = (extra) => {
    const h = Buffer.alloc(20);
    h.writeUInt16BE(msgType(method, cls), 0); h.writeUInt16BE(body.length + extra, 2); h.writeUInt32BE(MAGIC, 4); tid.copy(h, 8);
    return h;
  };
  if (key) {
    const mac = crypto.createHmac('sha1', key).update(Buffer.concat([header(24), body])).digest();
    const h = Buffer.alloc(4); h.writeUInt16BE(A.MESSAGE_INTEGRITY, 0); h.writeUInt16BE(20, 2);
    body = Buffer.concat([body, h, mac]);
  }
  const crc = (zlib.crc32(Buffer.concat([header(8), body])) ^ 0x5354554e) >>> 0;
  const fp = Buffer.alloc(8); fp.writeUInt16BE(A.FINGERPRINT, 0); fp.writeUInt16BE(4, 2); fp.writeUInt32BE(crc, 4);
  body = Buffer.concat([body, fp]);
  return Buffer.concat([header(0), body]);
}

const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32BE(n >>> 0, 0); return b; };
const errorAttr = (code) => { const reason = Buffer.from(ERR_TEXT[code] || 'Error'); return Buffer.concat([Buffer.from([0, 0, Math.floor(code / 100), code % 100]), reason]); };

/**
 * Crea el servidor TURN.
 * @param {object} o
 * @param {string} o.secret          secreto compartido para las credenciales temporales
 * @param {string} [o.relayIp]       IP que se anuncia como dirección de relevo (solo informativa: el relevo es interno)
 * @param {number} [o.maxAllocations] asignaciones simultáneas en total
 * @param {number} [o.perUser]       asignaciones simultáneas por usuario (un comprador con varias pestañas, etc.)
 * @param {number} [o.perHost]       asignaciones simultáneas para quien transmite (credencial "h…"): una por espectador
 * @param {number} [o.maxKbps]       ancho de banda máximo por asignación (kbit/s)
 */
function createTurnServer({ secret, relayIp = lanIPv4(), maxAllocations = 300, perUser = 4, perHost = 40, maxKbps = 6000, maxConnections = 600, maxPerIp = 30, now = () => Date.now() } = {}) {
  if (!secret) throw new Error('TURN: falta el secreto');
  const allocations = new Map(); // puerto de relevo -> asignación
  const conns = new Set();
  const perIp = new Map();
  let nextPort = 49152 + crypto.randomInt(0, 8000);
  const stats = { relayedBytes: 0, relayedPackets: 0, droppedPackets: 0, authFailures: 0, allocationsTotal: 0 };
  const nonceKey = crypto.randomBytes(16);

  const makeNonce = () => { const ts = Math.floor(now() / 1000).toString(16); return `${ts}.${crypto.createHmac('sha256', nonceKey).update(ts).digest('hex').slice(0, 24)}`; };
  const nonceState = (n) => {
    const [ts, mac] = String(n).split('.');
    if (!ts || !mac || crypto.createHmac('sha256', nonceKey).update(ts).digest('hex').slice(0, 24) !== mac) return 'bad';
    return now() / 1000 - parseInt(ts, 16) > 3600 ? 'stale' : 'ok';
  };
  const freePort = () => {
    for (let i = 0; i < 20000; i++) {
      nextPort = nextPort >= 65535 ? 49152 : nextPort + 1;
      if (!allocations.has(nextPort)) return nextPort;
    }
    return 0;
  };
  const userCount = (username) => { let n = 0; for (const a of allocations.values()) if (a.username === username) n++; return n; };

  function deliver(from, toPort, peerIp, data) {
    const to = allocations.get(toPort);
    // Relevo cerrado: solo hacia otra asignación de este servidor, con su IP anunciada.
    if (!to || peerIp !== relayIp || to.expires < now()) { stats.droppedPackets++; return; }
    const perm = to.permissions.get(relayIp);
    if (!perm || perm < now()) { stats.droppedPackets++; return; }
    // Límite de ancho de banda (cubeta de fichas) y presión de envío: un espectador lento no
    // acumula memoria en el servidor; como en UDP, el paquete se descarta.
    const t = now();
    from.tokens = Math.min(from.burst, from.tokens + ((t - from.lastFill) / 1000) * from.bytesPerSec);
    from.lastFill = t;
    if (from.tokens < data.length || to.conn.sock.writableLength > 512 * 1024) { stats.droppedPackets++; return; }
    from.tokens -= data.length;
    stats.relayedBytes += data.length; stats.relayedPackets++;
    from.bytesOut += data.length;
    const ch = to.channelsByPeer.get(`${relayIp}:${from.port}`);
    if (ch && ch.expires > t) {
      const pad = (4 - (data.length % 4)) % 4;
      const h = Buffer.alloc(4); h.writeUInt16BE(ch.number, 0); h.writeUInt16BE(data.length, 2);
      to.conn.sock.write(Buffer.concat([h, data, Buffer.alloc(pad)]));
    } else {
      to.conn.sock.write(buildMessage(DATA, INDICATION, crypto.randomBytes(12), [[A.XOR_PEER_ADDRESS, xorAddress(relayIp, from.port, null)], [A.DATA, data]]));
    }
  }

  function freeAllocation(a) {
    if (!a || !allocations.has(a.port)) return;
    allocations.delete(a.port);
    if (a.conn) a.conn.allocation = null;
  }

  function handleStun(conn, buf) {
    const m = parseMessage(buf);
    const reply = (cls, attrs, key) => conn.sock.write(buildMessage(m.method, cls, m.tid, [...attrs, [A.SOFTWARE, Buffer.from(SOFTWARE)]], key));
    const error = (code, extra = [], key) => reply(ERROR, [[A.ERROR_CODE, errorAttr(code)], ...extra], key);

    if (m.cls === INDICATION) {
      if (m.method !== SEND || !conn.allocation) return;
      const pa = m.get(A.XOR_PEER_ADDRESS); const data = m.get(A.DATA);
      const peer = pa && readXorAddress(pa, m.tid);
      if (!peer || !data) return;
      const a = conn.allocation;
      const perm = a.permissions.get(peer.ip);
      if (!perm || perm < now()) { stats.droppedPackets++; return; }
      deliver(a, peer.port, peer.ip, Buffer.from(data));
      return;
    }
    if (m.cls !== REQUEST) return;
    const mapped = [A.XOR_MAPPED_ADDRESS, xorAddress(conn.ip, conn.port, m.tid)];
    if (m.method === BINDING) return reply(SUCCESS, [mapped]);

    // ── Autenticación de largo plazo con credenciales temporales
    const user = m.get(A.USERNAME); const nonce = m.get(A.NONCE); const mi = m.attrs.find((x) => x.type === A.MESSAGE_INTEGRITY);
    const challenge = () => [[A.REALM, Buffer.from(REALM)], [A.NONCE, Buffer.from(makeNonce())]];
    if (!user || !mi || !nonce) return error(401, challenge());
    const ns = nonceState(nonce.toString());
    if (ns !== 'ok') return error(ns === 'stale' ? 438 : 401, challenge());
    const username = user.toString();
    const exp = Number(username.split(':')[0]);
    const password = crypto.createHmac('sha1', secret).update(username).digest('base64');
    const key = crypto.createHash('md5').update(`${username}:${REALM}:${password}`).digest();
    const copy = Buffer.from(m.raw.subarray(0, mi.offset));
    copy.writeUInt16BE(mi.offset + 24 - 20, 2);
    const expected = crypto.createHmac('sha1', key).update(copy).digest();
    if (mi.value.length !== 20 || !crypto.timingSafeEqual(expected, mi.value)) { stats.authFailures++; return error(401, challenge()); }
    if (!(exp * 1000 > now()) || exp * 1000 > now() + 48 * 3600_000) { stats.authFailures++; return error(401, challenge()); }
    if (conn.allocation && conn.allocation.username !== username) return error(441, [], key);

    if (m.method === ALLOCATE) {
      if (conn.allocation) return error(437, [], key);
      const rt = m.get(A.REQUESTED_TRANSPORT);
      if (!rt || rt[0] !== 17) return error(442, [], key);
      const fam = m.get(A.REQUESTED_ADDRESS_FAMILY);
      if (fam && fam[0] !== 0x01) return error(440, [], key);
      if (allocations.size >= maxAllocations) return error(508, [], key);
      // Quien transmite abre una conexión por espectador: su credencial (firmada, "h<id>") tiene más cupo.
      const cap = username.slice(username.indexOf(':') + 1).startsWith('h') ? perHost : perUser;
      if (userCount(username) >= cap) return error(486, [], key);
      const port = freePort();
      if (!port) return error(508, [], key);
      const lt = m.get(A.LIFETIME);
      const life = Math.max(60, Math.min(3600, lt ? lt.readUInt32BE(0) : 600));
      const bytesPerSec = (maxKbps * 1000) / 8;
      const a = {
        port, conn, username, created: now(), expires: now() + life * 1000, permissions: new Map(),
        channels: new Map(), channelsByPeer: new Map(), bytesPerSec, burst: bytesPerSec, tokens: bytesPerSec, lastFill: now(), bytesOut: 0,
      };
      allocations.set(port, a); conn.allocation = a; stats.allocationsTotal++;
      return reply(SUCCESS, [[A.XOR_RELAYED_ADDRESS, xorAddress(relayIp, port, m.tid)], mapped, [A.LIFETIME, u32(life)]], key);
    }
    const a = conn.allocation;
    if (!a) return error(437, [], key);
    if (m.method === REFRESH) {
      const lt = m.get(A.LIFETIME);
      const life = lt ? lt.readUInt32BE(0) : 600;
      if (life === 0) { freeAllocation(a); return reply(SUCCESS, [[A.LIFETIME, u32(0)]], key); }
      const l = Math.max(60, Math.min(3600, life));
      a.expires = now() + l * 1000;
      return reply(SUCCESS, [[A.LIFETIME, u32(l)]], key);
    }
    if (m.method === CREATE_PERMISSION) {
      const peers = m.attrs.filter((x) => x.type === A.XOR_PEER_ADDRESS).map((x) => readXorAddress(x.value, m.tid));
      if (!peers.length || peers.some((p) => !p)) return error(400, [], key);
      if (a.permissions.size + peers.length > 64) return error(508, [], key);
      for (const p of peers) a.permissions.set(p.ip, now() + 300_000);
      return reply(SUCCESS, [], key);
    }
    if (m.method === CHANNEL_BIND) {
      const cn = m.get(A.CHANNEL_NUMBER); const pa = m.get(A.XOR_PEER_ADDRESS);
      const peer = pa && readXorAddress(pa, m.tid);
      const number = cn ? cn.readUInt16BE(0) : 0;
      if (!peer || number < 0x4000 || number > 0x7ffe) return error(400, [], key);
      const pk = `${peer.ip}:${peer.port}`;
      const existing = a.channels.get(number);
      if ((existing && existing.peer !== pk) || (a.channelsByPeer.has(pk) && a.channelsByPeer.get(pk).number !== number)) return error(400, [], key);
      if (!existing && a.channels.size >= 64) return error(508, [], key);
      const ch = { number, peer: pk, ip: peer.ip, port: peer.port, expires: now() + 600_000 };
      a.channels.set(number, ch); a.channelsByPeer.set(pk, ch);
      a.permissions.set(peer.ip, now() + 300_000);
      return reply(SUCCESS, [], key);
    }
    return error(400, [], key);
  }

  function handleChannelData(conn, number, data) {
    const a = conn.allocation;
    if (!a) return;
    const ch = a.channels.get(number);
    if (!ch || ch.expires < now()) { stats.droppedPackets++; return; }
    deliver(a, ch.port, ch.ip, Buffer.from(data));
  }

  function onConnection(sock) {
    if (conns.size >= maxConnections) { sock.destroy(); return; }
    const conn = { sock, ip: sock.remoteAddress ? sock.remoteAddress.replace(/^::ffff:/, '') : '0.0.0.0', port: sock.remotePort || 0, allocation: null, buf: Buffer.alloc(0), proxied: false, first: true };
    conns.add(conn);
    const countIp = (ip, d) => { const n = (perIp.get(ip) || 0) + d; if (n > 0) perIp.set(ip, n); else perIp.delete(ip); return n; };
    let ipCounted = false;
    sock.setNoDelay(true);
    // Sin asignación en 30 s → se cierra (conexiones ociosas).
    sock.setTimeout(30_000, () => { if (!conn.allocation) sock.destroy(); });
    sock.on('data', (chunk) => {
      conn.buf = conn.buf.length ? Buffer.concat([conn.buf, chunk]) : chunk;
      if (conn.buf.length > 256 * 1024) { sock.destroy(); return; }
      // PROXY protocol v2 (Tailscale Funnel con --proxy-protocol=2): trae la IP real del cliente.
      // Solo se acepta si la conexión viene de esta misma máquina (el proxy de Tailscale).
      if (conn.first) {
        if (conn.buf.length < 16) return;
        conn.first = false;
        if (conn.buf.subarray(0, 12).equals(PROXY_V2_SIG)) {
          const local = /^(127\.|::1$)/.test(conn.ip);
          const hlen = conn.buf.readUInt16BE(14);
          if (!local) { sock.destroy(); return; }
          if (conn.buf.length < 16 + hlen) { conn.first = true; return; }
          const fam = conn.buf[13];
          if (fam === 0x11 && hlen >= 12) { conn.ip = Array.from(conn.buf.subarray(16, 20)).join('.'); conn.port = conn.buf.readUInt16BE(24); }
          else if (fam === 0x21 && hlen >= 36) { const p = []; for (let i = 0; i < 16; i += 2) p.push(conn.buf.readUInt16BE(16 + i).toString(16)); conn.ip = p.join(':'); conn.port = conn.buf.readUInt16BE(48); }
          conn.proxied = true;
          conn.buf = conn.buf.subarray(16 + hlen);
        }
        // Límite de conexiones por IP (solo cuando conocemos la IP real, no la del proxy local).
        if (!/^(127\.|::1$)/.test(conn.ip)) { ipCounted = true; if (countIp(conn.ip, 1) > maxPerIp) { sock.destroy(); return; } }
      }
      while (conn.buf.length >= 4) {
        const b0 = conn.buf[0];
        if ((b0 & 0xc0) === 0x40) { // ChannelData
          // Solo tiene sentido con una asignación y un canal válido; si no, es basura (p. ej. HTTP).
          if (!conn.allocation || conn.buf.readUInt16BE(0) > 0x7ffe) { sock.destroy(); return; }
          const len = conn.buf.readUInt16BE(2);
          const total = 4 + len + ((4 - (len % 4)) % 4);
          if (conn.buf.length < total) break;
          handleChannelData(conn, conn.buf.readUInt16BE(0), conn.buf.subarray(4, 4 + len));
          conn.buf = conn.buf.subarray(total);
        } else if ((b0 & 0xc0) === 0) { // STUN
          if (conn.buf.length < 20) break;
          const len = conn.buf.readUInt16BE(2);
          if (conn.buf.readUInt32BE(4) !== MAGIC || len % 4) { sock.destroy(); return; }
          if (conn.buf.length < 20 + len) break;
          const msg = conn.buf.subarray(0, 20 + len);
          conn.buf = conn.buf.subarray(20 + len);
          try { handleStun(conn, msg); } catch { sock.destroy(); return; }
        } else { sock.destroy(); return; }
      }
    });
    sock.on('close', () => { conns.delete(conn); freeAllocation(conn.allocation); if (ipCounted) countIp(conn.ip, -1); });
    sock.on('error', () => {});
  }

  const server = net.createServer(onConnection);
  const sweep = setInterval(() => {
    const t = now();
    for (const a of allocations.values()) {
      if (a.expires < t) { freeAllocation(a); a.conn.sock.end(); continue; }
      for (const [ip, e] of a.permissions) if (e < t) a.permissions.delete(ip);
      for (const [n, ch] of a.channels) if (ch.expires < t) { a.channels.delete(n); a.channelsByPeer.delete(ch.peer); }
    }
  }, 30_000);
  sweep.unref();
  server.on('close', () => clearInterval(sweep));

  return {
    server,
    relayIp,
    listen(port, host) { return new Promise((res, rej) => { server.once('error', rej); server.listen(port, host, () => { server.off('error', rej); res(server.address()); }); }); },
    close() { clearInterval(sweep); for (const c of conns) c.sock.destroy(); server.close(); },
    stats() {
      const users = new Set([...allocations.values()].map((a) => a.username.split(':').slice(1).join(':')));
      return { ...stats, connections: conns.size, allocations: allocations.size, users: users.size };
    },
  };
}

module.exports = { createTurnServer, turnCredentials, buildMessage, parseMessage, xorAddress, readXorAddress, msgType, REALM, A, METHODS: { BINDING, ALLOCATE, REFRESH, SEND, DATA, CREATE_PERMISSION, CHANNEL_BIND } };
