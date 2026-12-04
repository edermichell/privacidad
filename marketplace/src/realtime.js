'use strict';
// Canal en tiempo real (WebSocket): salas por transmisión, avisos por usuario,
// conteo de espectadores y señalización WebRTC para el video en vivo.
const crypto = require('node:crypto');
const { WebSocketServer } = require('ws');

// Límites contra abuso: conexiones por IP y mensajes por segundo por conexión.
const MAX_CONNS_PER_IP = 20;
const MAX_MSGS_PER_SEC = 25;
const HEARTBEAT_MS = 30_000;

function createHub({ resolveUser, showSeller, maxConnsPerIp = MAX_CONNS_PER_IP, maxMsgsPerSec = MAX_MSGS_PER_SEC }) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 });
  const conns = new Map(); // cid -> { ws, cid, userId, showId, ip }
  const rooms = new Map(); // showId -> Set<cid>
  const perIp = new Map(); // ip -> número de conexiones abiertas
  const byUser = new Map(); // userId -> Set<cid> (avisos personales sin recorrer todas las conexiones)
  let onViewers = () => {};

  // Latido: cierra conexiones muertas (pestañas cerradas sin aviso, redes caídas).
  const heartbeat = setInterval(() => {
    for (const c of conns.values()) {
      if (!c.alive) { c.ws.terminate(); continue; }
      c.alive = false;
      try { c.ws.ping(); } catch { /* ya cerrada */ }
    }
  }, HEARTBEAT_MS);
  if (heartbeat.unref) heartbeat.unref();

  // msg puede llegar ya serializado: en una sala de cientos se convierte a texto una sola vez.
  const send = (c, msg) => {
    if (c.ws.readyState === 1) c.ws.send(typeof msg === 'string' ? msg : JSON.stringify(msg));
  };

  function viewers(showId) {
    const room = rooms.get(Number(showId));
    if (!room) return 0;
    const ids = new Set();
    for (const cid of room) {
      const c = conns.get(cid);
      ids.add(c && c.userId ? `u${c.userId}` : cid);
    }
    return ids.size;
  }

  function leave(c) {
    if (!c.showId) return;
    const room = rooms.get(c.showId);
    const showId = c.showId;
    c.showId = null;
    if (room) {
      room.delete(c.cid);
      if (!room.size) rooms.delete(showId);
    }
    announceViewers(showId);
    toShow(showId, { type: 'rtc-peer-left', cid: c.cid });
  }

  // El conteo de espectadores se anuncia a la sala como máximo una vez por segundo:
  // si 300 personas entran al empezar el live, salen ~3 avisos en vez de 45 000 mensajes.
  const viewerTimers = new Map();
  function announceViewers(showId) {
    if (viewerTimers.has(showId)) return;
    const t = setTimeout(() => {
      viewerTimers.delete(showId);
      toShow(showId, { type: 'viewers', showId, count: viewers(showId) });
      onViewers(showId);
    }, 1000);
    if (t.unref) t.unref();
    viewerTimers.set(showId, t);
  }

  function toShow(showId, msg) {
    const room = rooms.get(Number(showId));
    if (!room) return;
    msg = JSON.stringify(msg);
    for (const cid of room) {
      const c = conns.get(cid);
      if (c) send(c, msg);
    }
  }

  function toUser(userId, msg) {
    const set = byUser.get(userId);
    if (!set) return;
    for (const cid of set) { const c = conns.get(cid); if (c) send(c, msg); }
  }

  function handle(c, msg) {
    if (!msg || typeof msg !== 'object') return;
    switch (msg.type) {
      case 'join': {
        const showId = Number(msg.showId);
        if (!Number.isInteger(showId) || showSeller(showId) == null) return;
        leave(c);
        c.showId = showId;
        if (!rooms.has(showId)) rooms.set(showId, new Set());
        rooms.get(showId).add(c.cid);
        send(c, { type: 'viewers', showId, count: viewers(showId) }); // quien entra lo ve al instante
        announceViewers(showId);
        // Si el vendedor está transmitiendo, el espectador pedirá el video.
        break;
      }
      case 'leave':
        leave(c);
        break;
      case 'rtc': {
        // Señalización WebRTC entre el anfitrión y un espectador de la misma sala.
        if (!c.showId) return;
        const seller = showSeller(c.showId);
        const room = rooms.get(c.showId);
        const isHost = c.userId != null && c.userId === seller;
        const targets = [];
        if (msg.to) {
          const t = conns.get(String(msg.to));
          if (t && room.has(t.cid)) targets.push(t);
        } else if (msg.to === undefined && !isHost) {
          // Espectador → todas las conexiones del anfitrión
          for (const cid of room) {
            const t = conns.get(cid);
            if (t && t.userId === seller) targets.push(t);
          }
        } else if (isHost && msg.broadcast) {
          for (const cid of room) if (cid !== c.cid) targets.push(conns.get(cid));
        }
        const targetIsHost = (t) => t.userId === seller;
        for (const t of targets) {
          // Solo se permite señalización anfitrión <-> espectador.
          if (!isHost && !targetIsHost(t)) continue;
          send(t, { type: 'rtc', from: c.cid, fromHost: isHost, signal: msg.signal });
        }
        break;
      }
      case 'ping':
        send(c, { type: 'pong' });
        break;
      default:
    }
  }

  function handleUpgrade(req, socket, head, ip = 'unknown') {
    if ((perIp.get(ip) || 0) >= maxConnsPerIp) {
      socket.write('HTTP/1.1 429 Too Many Requests\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }
    perIp.set(ip, (perIp.get(ip) || 0) + 1);
    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      const n = (perIp.get(ip) || 1) - 1;
      if (n > 0) perIp.set(ip, n); else perIp.delete(ip);
    };
    socket.once('close', release);
    wss.handleUpgrade(req, socket, head, (ws) => {
      const user = resolveUser(req);
      const c = { ws, cid: crypto.randomBytes(8).toString('hex'), userId: user ? user.id : null, showId: null, ip, alive: true, win: 0, count: 0 };
      conns.set(c.cid, c);
      if (c.userId != null) { if (!byUser.has(c.userId)) byUser.set(c.userId, new Set()); byUser.get(c.userId).add(c.cid); }
      send(c, { type: 'hello', cid: c.cid, userId: c.userId });
      ws.on('pong', () => { c.alive = true; });
      ws.on('message', (data) => {
        // Límite de mensajes: quien inunda el canal se desconecta (código 1008 = violación de política).
        const t = Date.now();
        if (t - c.win >= 1000) { c.win = t; c.count = 0; }
        if (++c.count > maxMsgsPerSec) { ws.close(1008, 'Demasiados mensajes'); return; }
        c.alive = true;
        let msg;
        try { msg = JSON.parse(String(data)); } catch { return; }
        handle(c, msg);
      });
      ws.on('close', () => {
        leave(c);
        conns.delete(c.cid);
        const set = c.userId != null && byUser.get(c.userId);
        if (set) { set.delete(c.cid); if (!set.size) byUser.delete(c.userId); }
        release();
      });
      ws.on('error', () => {});
    });
  }

  /** Panorama para el panel de sistema: conexiones, usuarios conectados y salas. */
  function stats() {
    return {
      connections: conns.size,
      users: byUser.size,
      ips: perIp.size,
      rooms: [...rooms.keys()].map((showId) => ({ showId, viewers: viewers(showId), connections: rooms.get(showId).size })).sort((a, b) => b.viewers - a.viewers),
    };
  }

  return {
    handleUpgrade,
    stats,
    toShow,
    toUser,
    viewers,
    onViewersChange(fn) { onViewers = fn; },
    close() { clearInterval(heartbeat); for (const t of viewerTimers.values()) clearTimeout(t); for (const c of conns.values()) c.ws.terminate(); wss.close(); },
  };
}

/** Hub vacío para pruebas o uso sin WebSocket. */
function nullHub() {
  return { stats: () => ({ connections: 0, users: 0, ips: 0, rooms: [] }), toShow() {}, toUser() {}, viewers: () => 0, onViewersChange() {}, handleUpgrade() {}, close() {} };
}

module.exports = { createHub, nullHub };
