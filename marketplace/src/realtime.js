'use strict';
// Canal en tiempo real (WebSocket): salas por transmisión, avisos por usuario,
// conteo de espectadores y señalización WebRTC para el video en vivo.
const crypto = require('node:crypto');
const { WebSocketServer } = require('ws');

function createHub({ resolveUser, showSeller }) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 });
  const conns = new Map(); // cid -> { ws, cid, userId, showId }
  const rooms = new Map(); // showId -> Set<cid>
  let onViewers = () => {};

  const send = (c, msg) => {
    if (c.ws.readyState === 1) c.ws.send(JSON.stringify(msg));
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
    toShow(showId, { type: 'viewers', showId, count: viewers(showId) });
    toShow(showId, { type: 'rtc-peer-left', cid: c.cid });
    onViewers(showId);
  }

  function toShow(showId, msg) {
    const room = rooms.get(Number(showId));
    if (!room) return;
    for (const cid of room) {
      const c = conns.get(cid);
      if (c) send(c, msg);
    }
  }

  function toUser(userId, msg) {
    for (const c of conns.values()) if (c.userId === userId) send(c, msg);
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
        const count = viewers(showId);
        toShow(showId, { type: 'viewers', showId, count });
        onViewers(showId);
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

  function handleUpgrade(req, socket, head) {
    wss.handleUpgrade(req, socket, head, (ws) => {
      const user = resolveUser(req);
      const c = { ws, cid: crypto.randomBytes(8).toString('hex'), userId: user ? user.id : null, showId: null };
      conns.set(c.cid, c);
      send(c, { type: 'hello', cid: c.cid, userId: c.userId });
      ws.on('message', (data) => {
        let msg;
        try { msg = JSON.parse(String(data)); } catch { return; }
        handle(c, msg);
      });
      ws.on('close', () => {
        leave(c);
        conns.delete(c.cid);
      });
      ws.on('error', () => {});
    });
  }

  return {
    handleUpgrade,
    toShow,
    toUser,
    viewers,
    onViewersChange(fn) { onViewers = fn; },
    close() { for (const c of conns.values()) c.ws.terminate(); wss.close(); },
  };
}

/** Hub vacío para pruebas o uso sin WebSocket. */
function nullHub() {
  return { toShow() {}, toUser() {}, viewers: () => 0, onViewersChange() {}, handleUpgrade() {}, close() {} };
}

module.exports = { createHub, nullHub };
