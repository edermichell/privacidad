'use strict';
// Lógica de negocio del marketplace: usuarios, transmisiones, subastas, sorteos,
// publicaciones, pedidos, comisiones, ganancias, notificaciones y mensajes.
const crypto = require('node:crypto');
const { hashPassword, verifyPassword, newToken } = require('./auth');
const { commissionFor, minNextBid } = require('./money');

const CATEGORIES = [
  'Pokémon', 'Deportes', 'Yu-Gi-Oh!', 'One Piece', 'Magic', 'Lorcana', 'Funko',
  'Sneakers', 'Cómics', 'Videojuegos', 'Monedas', 'Otros',
];
const CONDITIONS = ['Nuevo', 'Sellado', 'Como nuevo', 'Usado', 'Graduado (PSA/BGS/CGC)'];
const AVATAR_COLORS = ['#7c5cff', '#ff6b4a', '#18b892', '#f5a524', '#3b82f6', '#e64980', '#12b5cb'];
const DAY = 24 * 60 * 60 * 1000;

class AppError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
const fail = (status, message) => { throw new AppError(status, message); };
const str = (v, max, field, { required = true, min = 1 } = {}) => {
  const s = typeof v === 'string' ? v.trim() : v == null ? '' : String(v).trim();
  if (required && s.length < min) fail(400, `${field}: obligatorio`);
  if (s.length > max) fail(400, `${field}: máximo ${max} caracteres`);
  return s;
};
const intIn = (v, lo, hi, field) => {
  const n = Number(v);
  if (!Number.isInteger(n) || n < lo || n > hi) fail(400, `${field}: debe estar entre ${lo} y ${hi}`);
  return n;
};
const cents = (v, field, { min = 0 } = {}) => {
  const n = Number(v);
  if (!Number.isInteger(n) || n < min || n > 1_000_000_000) fail(400, `${field}: monto inválido`);
  return n;
};
/** Solo se aceptan imágenes subidas al servidor o ilustraciones de demo incluidas. */
const imagePath = (v, field) => {
  if (!v) return null;
  const s = String(v);
  if (!/^\/(uploads|demo)\/[A-Za-z0-9_-]+\.(png|jpg|webp|gif|svg)$/.test(s)) fail(400, `${field}: imagen inválida`);
  return s;
};
const parseJson = (s) => { try { return s ? JSON.parse(s) : null; } catch { return null; } };

function createMarket({
  db,
  hub,
  commissionRate = 0.05,
  now = () => Date.now(),
  antiSnipeMs = 5000,
  autoReleaseMs = 7 * DAY,
  randomInt = crypto.randomInt,
}) {
  const timers = new Map();
  const chatRate = new Map();

  // ───────────────────────── Serializadores ─────────────────────────
  const publicUser = (u) => u && {
    id: u.id,
    username: u.username,
    displayName: u.display_name,
    avatar: u.avatar || null,
    avatarColor: u.avatar_color,
    bio: u.bio,
  };
  const userById = (id) => db.get('SELECT * FROM users WHERE id = ?', id);
  const mustUser = (id) => userById(id) || fail(404, 'Usuario no encontrado');

  const listingOut = (l) => l && {
    id: l.id,
    sellerId: l.seller_id,
    title: l.title,
    description: l.description,
    category: l.category,
    condition: l.condition,
    image: l.image,
    price: l.price,
    startBid: l.start_bid,
    allowBuyNow: !!l.allow_buy_now,
    quantity: l.quantity,
    status: l.status,
    createdAt: l.created_at,
  };

  function auctionOut(a) {
    if (!a) return null;
    const l = db.get('SELECT title, image, condition, description FROM listings WHERE id = ?', a.listing_id);
    const leader = a.leader_id ? userById(a.leader_id) : null;
    return {
      id: a.id,
      showId: a.show_id,
      listingId: a.listing_id,
      title: l ? l.title : '',
      image: l ? l.image : null,
      condition: l ? l.condition : '',
      startBid: a.start_bid,
      currentBid: a.current_bid,
      minNext: minNextBid(a),
      leader: leader ? { id: leader.id, username: leader.username } : null,
      bidCount: a.bid_count,
      suddenDeath: !!a.sudden_death,
      duration: a.duration,
      endsAt: a.ends_at,
      status: a.status,
      serverNow: now(),
    };
  }

  function giveawayOut(g, viewerId) {
    if (!g) return null;
    const entries = db.get('SELECT COUNT(*) n FROM giveaway_entries WHERE giveaway_id = ?', g.id).n;
    const entered = viewerId
      ? !!db.get('SELECT 1 FROM giveaway_entries WHERE giveaway_id = ? AND user_id = ?', g.id, viewerId)
      : false;
    const winner = g.winner_id ? userById(g.winner_id) : null;
    return {
      id: g.id, showId: g.show_id, title: g.title, status: g.status, entries, entered,
      winner: winner ? { id: winner.id, username: winner.username } : null,
    };
  }

  function showOut(s) {
    if (!s) return null;
    const g = db.get("SELECT title FROM giveaways WHERE show_id = ? AND status = 'open' ORDER BY id DESC LIMIT 1", s.id);
    const giveaways = db.get("SELECT COUNT(*) n FROM giveaways WHERE show_id = ? AND status = 'open'", s.id).n;
    return {
      id: s.id,
      seller: publicUser(userById(s.seller_id)),
      title: s.title,
      description: s.description,
      category: s.category,
      cover: s.cover,
      status: s.status,
      scheduledAt: s.scheduled_at,
      startedAt: s.started_at,
      endedAt: s.ended_at,
      shippingCost: s.shipping_cost,
      shippingNote: s.shipping_note,
      pickupLocation: s.pickup_location,
      viewers: s.status === 'live' ? hub.viewers(s.id) : 0,
      giveaway: g ? { title: g.title, more: giveaways - 1 } : null,
    };
  }

  function orderOut(o) {
    if (!o) return null;
    const buyer = userById(o.buyer_id);
    const seller = userById(o.seller_id);
    const review = db.get('SELECT rating, comment FROM reviews WHERE order_id = ?', o.id);
    const show = o.show_id ? db.get('SELECT title, pickup_location, shipping_cost FROM shows WHERE id = ?', o.show_id) : null;
    // Para pedidos por pagar: tarifa de envío y si ya se cubrió en ese show (envío combinado).
    const shippingRate = show ? show.shipping_cost : seller.shipping_cost;
    const shippingCovered = o.status === 'pending_payment' && !!o.show_id && !!db.get(
      `SELECT 1 FROM orders WHERE buyer_id = ? AND seller_id = ? AND show_id = ? AND fulfillment = 'ship'
       AND status IN ('paid','shipped','delivered') AND shipping_cost > 0`, o.buyer_id, o.seller_id, o.show_id,
    );
    return {
      id: o.id,
      buyer: publicUser(buyer),
      seller: publicUser(seller),
      showId: o.show_id,
      showTitle: show ? show.title : null,
      listingId: o.listing_id,
      title: o.title,
      image: o.image,
      source: o.source,
      price: o.price,
      quantity: o.quantity,
      subtotal: o.price * o.quantity,
      shippingCost: o.shipping_cost,
      shippingRate,
      shippingCovered,
      total: o.price * o.quantity + o.shipping_cost,
      commission: o.commission,
      sellerNet: o.seller_net,
      status: o.status,
      fulfillment: o.fulfillment,
      pickupLocation: (show && show.pickup_location) || seller.pickup_location || '',
      address: parseJson(o.address),
      carrier: o.carrier,
      tracking: o.tracking,
      paymentRef: o.payment_ref,
      createdAt: o.created_at,
      paidAt: o.paid_at,
      shippedAt: o.shipped_at,
      deliveredAt: o.delivered_at,
      review: review ? { rating: review.rating, comment: review.comment } : null,
    };
  }

  // ───────────────────────── Notificaciones ─────────────────────────
  function notify(userId, body, link = '') {
    const id = db.insert(
      'INSERT INTO notifications (user_id, body, link, created_at) VALUES (?, ?, ?, ?)',
      userId, body, link, now(),
    );
    hub.toUser(userId, { type: 'notification', notification: { id, body, link, isRead: false, createdAt: now() } });
  }

  function systemChat(showId, body) {
    const createdAt = now();
    const id = db.insert(
      "INSERT INTO chat_messages (show_id, user_id, kind, body, created_at) VALUES (?, NULL, 'system', ?, ?)",
      showId, body, createdAt,
    );
    hub.toShow(showId, { type: 'chat', message: { id, kind: 'system', body, createdAt, user: null } });
  }

  // ───────────────────────── Usuarios y sesiones ─────────────────────────
  function register({ username, password, displayName }) {
    username = str(username, 24, 'Usuario', { min: 3 });
    if (!/^[a-zA-Z0-9_.]+$/.test(username)) fail(400, 'Usuario: solo letras, números, punto y guion bajo');
    password = typeof password === 'string' ? password : '';
    if (password.length < 8) fail(400, 'La contraseña debe tener al menos 8 caracteres');
    if (password.length > 200) fail(400, 'Contraseña demasiado larga');
    displayName = str(displayName || username, 40, 'Nombre');
    if (db.get('SELECT 1 FROM users WHERE username = ?', username)) fail(409, 'Ese usuario ya existe');
    const color = AVATAR_COLORS[randomInt(AVATAR_COLORS.length)];
    const id = db.insert(
      'INSERT INTO users (username, display_name, password_hash, avatar_color, created_at) VALUES (?, ?, ?, ?, ?)',
      username, displayName, hashPassword(password), color, now(),
    );
    return { user: publicUser(userById(id)), token: createSession(id) };
  }

  function createSession(userId) {
    const token = newToken();
    db.run('INSERT INTO sessions (token, user_id, created_at) VALUES (?, ?, ?)', token, userId, now());
    return token;
  }

  function login({ username, password }) {
    const u = db.get('SELECT * FROM users WHERE username = ?', String(username || '').trim());
    if (!u || !verifyPassword(String(password || ''), u.password_hash)) fail(401, 'Usuario o contraseña incorrectos');
    return { user: publicUser(u), token: createSession(u.id) };
  }

  function userByToken(token) {
    if (!token) return null;
    const s = db.get('SELECT user_id, created_at FROM sessions WHERE token = ?', token);
    if (!s) return null;
    if (now() - s.created_at > 60 * DAY) {
      db.run('DELETE FROM sessions WHERE token = ?', token);
      return null;
    }
    return userById(s.user_id) || null;
  }

  function logout(token) {
    db.run('DELETE FROM sessions WHERE token = ?', token);
  }

  function me(userId) {
    const u = mustUser(userId);
    return {
      ...publicUser(u),
      address: parseJson(u.address),
      shippingCost: u.shipping_cost,
      pickupLocation: u.pickup_location,
      counts: {
        notifications: db.get('SELECT COUNT(*) n FROM notifications WHERE user_id = ? AND is_read = 0', userId).n,
        messages: db.get('SELECT COUNT(*) n FROM messages WHERE to_id = ? AND is_read = 0', userId).n,
        toPay: db.get("SELECT COUNT(*) n FROM orders WHERE buyer_id = ? AND status = 'pending_payment'", userId).n,
        toShip: db.get("SELECT COUNT(*) n FROM orders WHERE seller_id = ? AND status = 'paid'", userId).n,
      },
    };
  }

  function updateMe(userId, patch) {
    const u = mustUser(userId);
    const displayName = patch.displayName !== undefined ? str(patch.displayName, 40, 'Nombre') : u.display_name;
    const bio = patch.bio !== undefined ? str(patch.bio, 300, 'Bio', { required: false }) : u.bio;
    const avatar = patch.avatar !== undefined ? imagePath(patch.avatar, 'Avatar') : u.avatar;
    const shipping = patch.shippingCost !== undefined ? cents(patch.shippingCost, 'Envío') : u.shipping_cost;
    const pickup = patch.pickupLocation !== undefined
      ? str(patch.pickupLocation, 120, 'Punto de entrega', { required: false }) : u.pickup_location;
    const address = patch.address !== undefined ? (patch.address ? JSON.stringify(cleanAddress(patch.address)) : null) : u.address;
    db.run(
      'UPDATE users SET display_name = ?, bio = ?, avatar = ?, shipping_cost = ?, pickup_location = ?, address = ? WHERE id = ?',
      displayName, bio, avatar, shipping, pickup, address, userId,
    );
    return me(userId);
  }

  function cleanAddress(a) {
    if (!a || typeof a !== 'object') fail(400, 'Dirección inválida');
    return {
      name: str(a.name, 80, 'Nombre de quien recibe'),
      street: str(a.street, 160, 'Calle y número'),
      neighborhood: str(a.neighborhood, 80, 'Colonia', { required: false }),
      city: str(a.city, 80, 'Ciudad'),
      state: str(a.state, 60, 'Estado'),
      zip: str(a.zip, 10, 'Código postal', { min: 4 }),
      phone: str(a.phone, 20, 'Teléfono', { min: 7 }),
    };
  }

  function sellerStats(sellerId) {
    const r = db.get('SELECT AVG(rating) avg, COUNT(*) n FROM reviews WHERE seller_id = ?', sellerId);
    return {
      followers: db.get('SELECT COUNT(*) n FROM follows WHERE seller_id = ?', sellerId).n,
      following: db.get('SELECT COUNT(*) n FROM follows WHERE follower_id = ?', sellerId).n,
      sales: db.get("SELECT COUNT(*) n FROM orders WHERE seller_id = ? AND status IN ('paid','shipped','delivered')", sellerId).n,
      rating: r.n ? Math.round(r.avg * 10) / 10 : null,
      reviews: r.n,
    };
  }

  function profile(username, viewerId) {
    const u = db.get('SELECT * FROM users WHERE username = ?', String(username));
    if (!u) fail(404, 'Usuario no encontrado');
    return {
      user: publicUser(u),
      stats: sellerStats(u.id),
      pickupLocation: u.pickup_location,
      isFollowing: viewerId ? !!db.get('SELECT 1 FROM follows WHERE follower_id = ? AND seller_id = ?', viewerId, u.id) : false,
      shows: db.all("SELECT * FROM shows WHERE seller_id = ? AND status != 'ended' ORDER BY status = 'live' DESC, scheduled_at", u.id).map(showOut),
      listings: db.all("SELECT * FROM listings WHERE seller_id = ? AND status = 'available' AND allow_buy_now = 1 ORDER BY id DESC LIMIT 60", u.id).map(listingOut),
      reviews: db.all(
        `SELECT r.rating, r.comment, r.created_at createdAt, u.username FROM reviews r JOIN users u ON u.id = r.buyer_id
         WHERE r.seller_id = ? ORDER BY r.created_at DESC LIMIT 20`, u.id,
      ).map((r) => ({ ...r })),
    };
  }

  function follow(followerId, sellerId, on) {
    sellerId = Number(sellerId);
    mustUser(sellerId);
    if (followerId === sellerId) fail(400, 'No puedes seguirte a ti mismo');
    if (on) {
      const res = db.run('INSERT OR IGNORE INTO follows (follower_id, seller_id, created_at) VALUES (?, ?, ?)', followerId, sellerId, now());
      if (res.changes) notify(sellerId, `@${userById(followerId).username} empezó a seguirte`, `#/u/${userById(followerId).username}`);
    } else {
      db.run('DELETE FROM follows WHERE follower_id = ? AND seller_id = ?', followerId, sellerId);
    }
    return { following: !!on, followers: sellerStats(sellerId).followers };
  }

  // ───────────────────────── Transmisiones (shows) ─────────────────────────
  const mustShow = (id) => db.get('SELECT * FROM shows WHERE id = ?', Number(id)) || fail(404, 'Transmisión no encontrada');
  const ownShow = (sellerId, id) => {
    const s = mustShow(id);
    if (s.seller_id !== sellerId) fail(403, 'Esta transmisión no es tuya');
    return s;
  };

  function listShows({ status = 'live', category, q, followingOf, sellerId } = {}) {
    const where = [];
    const params = [];
    if (status === 'live') where.push("s.status = 'live'");
    else if (status === 'scheduled') where.push("s.status = 'scheduled'");
    else if (status === 'active') where.push("s.status IN ('live','scheduled')");
    if (category) { where.push('s.category = ?'); params.push(String(category)); }
    if (q) {
      where.push('(s.title LIKE ? OR s.description LIKE ? OR u.username LIKE ?)');
      const like = `%${String(q).slice(0, 60)}%`;
      params.push(like, like, like);
    }
    if (followingOf) { where.push('s.seller_id IN (SELECT seller_id FROM follows WHERE follower_id = ?)'); params.push(followingOf); }
    if (sellerId) { where.push('s.seller_id = ?'); params.push(Number(sellerId)); }
    const rows = db.all(
      `SELECT s.* FROM shows s JOIN users u ON u.id = s.seller_id
       ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
       ORDER BY s.status = 'live' DESC, CASE WHEN s.status = 'live' THEN -s.started_at ELSE s.scheduled_at END
       LIMIT 100`,
      ...params,
    );
    const out = rows.map(showOut);
    if (status === 'live') out.sort((a, b) => b.viewers - a.viewers);
    return out;
  }

  function showInput(data, base = {}) {
    const category = data.category !== undefined ? String(data.category) : base.category;
    if (!CATEGORIES.includes(category)) fail(400, 'Categoría inválida');
    const scheduledAt = data.scheduledAt !== undefined ? Number(data.scheduledAt) : base.scheduled_at;
    if (!Number.isFinite(scheduledAt)) fail(400, 'Fecha inválida');
    return {
      title: data.title !== undefined ? str(data.title, 80, 'Título') : base.title,
      description: data.description !== undefined ? str(data.description, 600, 'Descripción', { required: false }) : base.description,
      category,
      cover: data.cover !== undefined ? imagePath(data.cover, 'Portada') : base.cover,
      scheduledAt,
      shippingCost: data.shippingCost !== undefined ? cents(data.shippingCost, 'Costo de envío') : base.shipping_cost,
      shippingNote: data.shippingNote !== undefined ? str(data.shippingNote, 60, 'Nota de envío', { required: false }) : base.shipping_note,
      pickupLocation: data.pickupLocation !== undefined ? str(data.pickupLocation, 120, 'Punto de entrega', { required: false }) : base.pickup_location,
    };
  }

  function createShow(sellerId, data) {
    const seller = mustUser(sellerId);
    const v = showInput({
      shippingCost: seller.shipping_cost,
      pickupLocation: seller.pickup_location,
      shippingNote: 'Envío nacional',
      scheduledAt: now(),
      description: '',
      cover: null,
      ...data,
    });
    const id = db.insert(
      `INSERT INTO shows (seller_id, title, description, category, cover, scheduled_at, shipping_cost, shipping_note, pickup_location, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      sellerId, v.title, v.description, v.category, v.cover, v.scheduledAt, v.shippingCost, v.shippingNote || 'Envío nacional', v.pickupLocation, now(),
    );
    if (data.goLive) return startShow(sellerId, id);
    for (const f of db.all('SELECT follower_id FROM follows WHERE seller_id = ?', sellerId)) {
      notify(f.follower_id, `@${seller.username} programó "${v.title}"`, `#/show/${id}`);
    }
    return showOut(mustShow(id));
  }

  function updateShow(sellerId, id, data) {
    const s = ownShow(sellerId, id);
    if (s.status === 'ended') fail(400, 'La transmisión ya terminó');
    const v = showInput(data, s);
    db.run(
      `UPDATE shows SET title = ?, description = ?, category = ?, cover = ?, scheduled_at = ?, shipping_cost = ?, shipping_note = ?, pickup_location = ? WHERE id = ?`,
      v.title, v.description, v.category, v.cover, v.scheduledAt, v.shippingCost, v.shippingNote, v.pickupLocation, s.id,
    );
    const out = showOut(mustShow(id));
    hub.toShow(s.id, { type: 'show', show: out });
    return out;
  }

  function getShow(id, viewerId) {
    const s = mustShow(id);
    const running = db.get("SELECT * FROM auctions WHERE show_id = ? AND status = 'running' ORDER BY id DESC LIMIT 1", s.id);
    const lastAuction = running || db.get('SELECT * FROM auctions WHERE show_id = ? ORDER BY id DESC LIMIT 1', s.id);
    const chat = db.all(
      `SELECT c.id, c.kind, c.body, c.created_at createdAt, u.id uid, u.username, u.avatar_color color
       FROM chat_messages c LEFT JOIN users u ON u.id = c.user_id WHERE c.show_id = ? ORDER BY c.id DESC LIMIT 60`, s.id,
    ).reverse().map((m) => ({
      id: m.id, kind: m.kind, body: m.body, createdAt: m.createdAt,
      user: m.uid ? { id: m.uid, username: m.username, avatarColor: m.color } : null,
    }));
    const isOwner = viewerId === s.seller_id;
    return {
      show: showOut(s),
      sellerStats: sellerStats(s.seller_id),
      isFollowing: viewerId ? !!db.get('SELECT 1 FROM follows WHERE follower_id = ? AND seller_id = ?', viewerId, s.seller_id) : false,
      reminded: viewerId ? !!db.get('SELECT 1 FROM show_reminders WHERE show_id = ? AND user_id = ?', s.id, viewerId) : false,
      isOwner,
      auction: auctionOut(lastAuction),
      giveaways: db.all("SELECT * FROM giveaways WHERE show_id = ? AND status = 'open' ORDER BY id", s.id).map((g) => giveawayOut(g, viewerId)),
      chat,
      // Artículos del vendedor: compra directa para espectadores, inventario completo para el dueño.
      listings: db.all(
        `SELECT * FROM listings WHERE seller_id = ? AND status IN ('available','in_auction') ${isOwner ? '' : 'AND allow_buy_now = 1'}
         ORDER BY id DESC LIMIT 200`, s.seller_id,
      ).map(listingOut),
      sold: db.all(
        `SELECT o.title, o.price, o.source, u.username FROM orders o JOIN users u ON u.id = o.buyer_id
         WHERE o.show_id = ? AND o.status != 'cancelled' ORDER BY o.id DESC LIMIT 30`, s.id,
      ).map((r) => ({ ...r })),
    };
  }

  function startShow(sellerId, id) {
    const s = ownShow(sellerId, id);
    if (s.status === 'live') return showOut(s);
    if (s.status === 'ended') fail(400, 'La transmisión ya terminó');
    db.run("UPDATE shows SET status = 'live', started_at = ? WHERE id = ?", now(), s.id);
    const seller = userById(sellerId);
    const notified = new Set();
    const audience = db.all(
      'SELECT follower_id uid FROM follows WHERE seller_id = ? UNION SELECT user_id uid FROM show_reminders WHERE show_id = ?',
      sellerId, s.id,
    );
    for (const { uid } of audience) {
      if (notified.has(uid)) continue;
      notified.add(uid);
      notify(uid, `🔴 @${seller.username} está EN VIVO: ${s.title}`, `#/show/${s.id}`);
    }
    systemChat(s.id, '¡Bienvenidos! La transmisión empezó.');
    const out = showOut(mustShow(s.id));
    hub.toShow(s.id, { type: 'show', show: out });
    return out;
  }

  function endShow(sellerId, id) {
    const s = ownShow(sellerId, id);
    if (s.status === 'ended') return showOut(s);
    db.tx(() => {
      const running = db.get("SELECT id FROM auctions WHERE show_id = ? AND status = 'running'", s.id);
      if (running) finishAuction(running.id, { force: true });
      db.run("UPDATE giveaways SET status = 'cancelled' WHERE show_id = ? AND status = 'open'", s.id);
      db.run("UPDATE shows SET status = 'ended', ended_at = ? WHERE id = ?", now(), s.id);
    });
    systemChat(s.id, 'La transmisión terminó. ¡Gracias por acompañarnos!');
    const out = showOut(mustShow(s.id));
    hub.toShow(s.id, { type: 'show', show: out });
    return out;
  }

  function remind(userId, showId, on = true) {
    const s = mustShow(showId);
    if (on) db.run('INSERT OR IGNORE INTO show_reminders (show_id, user_id) VALUES (?, ?)', s.id, userId);
    else db.run('DELETE FROM show_reminders WHERE show_id = ? AND user_id = ?', s.id, userId);
    return { reminded: !!on };
  }

  function chat(userId, showId, body) {
    const s = mustShow(showId);
    if (s.status !== 'live') fail(400, 'El chat solo está abierto durante la transmisión');
    body = str(body, 300, 'Mensaje');
    const last = chatRate.get(userId) || 0;
    if (now() - last < 600) fail(429, 'Más despacio 🙂');
    chatRate.set(userId, now());
    const u = userById(userId);
    const createdAt = now();
    const id = db.insert(
      'INSERT INTO chat_messages (show_id, user_id, body, created_at) VALUES (?, ?, ?, ?)', s.id, userId, body, createdAt,
    );
    const message = { id, kind: 'chat', body, createdAt, user: { id: u.id, username: u.username, avatarColor: u.avatar_color } };
    hub.toShow(s.id, { type: 'chat', message });
    return message;
  }

  // ───────────────────────── Subastas ─────────────────────────
  function schedule(auction) {
    clearTimeout(timers.get(auction.id));
    const delay = Math.max(0, auction.ends_at - now());
    const t = setTimeout(() => {
      timers.delete(auction.id);
      try { finishAuction(auction.id); } catch (e) { console.error('Error al cerrar subasta', auction.id, e); }
    }, delay + 30);
    if (t.unref) t.unref();
    timers.set(auction.id, t);
  }

  function startAuction(sellerId, showId, { listingId, startBid, duration = 30, suddenDeath = false } = {}) {
    const s = ownShow(sellerId, showId);
    if (s.status !== 'live') fail(400, 'Inicia la transmisión antes de subastar');
    const out = db.tx(() => {
      if (db.get("SELECT 1 FROM auctions WHERE show_id = ? AND status = 'running'", s.id)) fail(409, 'Ya hay una subasta en curso');
      const l = db.get('SELECT * FROM listings WHERE id = ?', Number(listingId));
      if (!l || l.seller_id !== sellerId) fail(404, 'Publicación no encontrada');
      if (l.status !== 'available' || l.quantity < 1) fail(400, 'La publicación no está disponible');
      const start = startBid !== undefined && startBid !== null ? cents(startBid, 'Puja inicial', { min: 100 }) : l.start_bid;
      const dur = intIn(duration, 5, 300, 'Duración (segundos)');
      const id = db.insert(
        `INSERT INTO auctions (show_id, listing_id, seller_id, start_bid, sudden_death, duration, ends_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        s.id, l.id, sellerId, start, suddenDeath ? 1 : 0, dur, now() + dur * 1000, now(),
      );
      db.run("UPDATE listings SET status = 'in_auction' WHERE id = ?", l.id);
      return db.get('SELECT * FROM auctions WHERE id = ?', id);
    });
    schedule(out);
    const payload = auctionOut(out);
    hub.toShow(s.id, { type: 'auction', auction: payload });
    return payload;
  }

  function bid(userId, auctionId, amount) {
    const result = db.tx(() => {
      const a = db.get('SELECT * FROM auctions WHERE id = ?', Number(auctionId));
      if (!a) fail(404, 'Subasta no encontrada');
      if (a.status !== 'running' || now() >= a.ends_at) fail(400, 'La subasta ya cerró');
      if (a.seller_id === userId) fail(400, 'No puedes pujar en tu propia subasta');
      if (a.leader_id === userId) fail(400, 'Ya vas ganando esta subasta');
      const min = minNextBid(a);
      const value = amount === undefined || amount === null ? min : cents(amount, 'Puja');
      if (value < min) fail(400, `La puja mínima es $${(min / 100).toFixed(2)}`);
      db.insert('INSERT INTO bids (auction_id, user_id, amount, created_at) VALUES (?, ?, ?, ?)', a.id, userId, value, now());
      let endsAt = a.ends_at;
      if (!a.sudden_death && endsAt - now() < antiSnipeMs) endsAt = now() + antiSnipeMs; // anti-francotirador
      db.run(
        'UPDATE auctions SET current_bid = ?, leader_id = ?, bid_count = bid_count + 1, ends_at = ? WHERE id = ?',
        value, userId, endsAt, a.id,
      );
      return { prevLeader: a.leader_id, auction: db.get('SELECT * FROM auctions WHERE id = ?', a.id) };
    });
    const { auction, prevLeader } = result;
    schedule(auction);
    const payload = auctionOut(auction);
    hub.toShow(auction.show_id, { type: 'auction', auction: payload });
    if (prevLeader && prevLeader !== userId) {
      hub.toUser(prevLeader, { type: 'outbid', auctionId: auction.id, showId: auction.show_id, title: payload.title, amount: payload.currentBid });
    }
    return payload;
  }

  function finishAuction(auctionId, { force = false } = {}) {
    const done = db.tx(() => {
      const a = db.get('SELECT * FROM auctions WHERE id = ?', Number(auctionId));
      if (!a || a.status !== 'running') return null;
      if (!force && now() < a.ends_at) { schedule(a); return null; }
      const l = db.get('SELECT * FROM listings WHERE id = ?', a.listing_id);
      if (a.leader_id) {
        db.run("UPDATE auctions SET status = 'sold', ends_at = MIN(ends_at, ?) WHERE id = ?", now(), a.id);
        const qty = l.quantity - 1;
        db.run('UPDATE listings SET quantity = ?, status = ? WHERE id = ?', qty, qty > 0 ? 'available' : 'sold', l.id);
        const orderId = createOrder({
          buyerId: a.leader_id, sellerId: a.seller_id, showId: a.show_id, listing: l, price: a.current_bid, quantity: 1, source: 'auction',
        });
        return { a: db.get('SELECT * FROM auctions WHERE id = ?', a.id), orderId, l };
      }
      db.run("UPDATE auctions SET status = 'unsold', ends_at = MIN(ends_at, ?) WHERE id = ?", now(), a.id);
      db.run("UPDATE listings SET status = 'available' WHERE id = ? AND status = 'in_auction'", l.id);
      return { a: db.get('SELECT * FROM auctions WHERE id = ?', a.id), orderId: null, l };
    });
    if (!done) return null;
    clearTimeout(timers.get(done.a.id));
    timers.delete(done.a.id);
    const payload = auctionOut(done.a);
    hub.toShow(done.a.show_id, { type: 'auction', auction: payload });
    if (done.orderId) {
      const winner = userById(done.a.leader_id);
      systemChat(done.a.show_id, `🏆 @${winner.username} ganó "${done.l.title}" por $${(done.a.current_bid / 100).toFixed(2)}`);
      notify(winner.id, `¡Ganaste "${done.l.title}"! Completa tu pago.`, '#/pedidos');
      notify(done.a.seller_id, `Vendiste "${done.l.title}" a @${winner.username}`, '#/tienda/ventas');
    } else {
      systemChat(done.a.show_id, `"${done.l.title}" quedó sin pujas.`);
    }
    return payload;
  }

  function resumeAuctions() {
    for (const a of db.all("SELECT * FROM auctions WHERE status = 'running'")) schedule(a);
  }

  // ───────────────────────── Sorteos ─────────────────────────
  function createGiveaway(sellerId, showId, { title, listingId } = {}) {
    const s = ownShow(sellerId, showId);
    if (s.status !== 'live') fail(400, 'Inicia la transmisión para crear sorteos');
    let l = null;
    if (listingId) {
      l = db.get('SELECT * FROM listings WHERE id = ?', Number(listingId));
      if (!l || l.seller_id !== sellerId || l.status !== 'available') fail(400, 'Publicación no disponible');
    }
    title = str(title || (l && l.title), 80, 'Premio');
    const id = db.insert(
      'INSERT INTO giveaways (show_id, seller_id, title, listing_id, created_at) VALUES (?, ?, ?, ?, ?)',
      s.id, sellerId, title, l ? l.id : null, now(),
    );
    const g = giveawayOut(db.get('SELECT * FROM giveaways WHERE id = ?', id));
    hub.toShow(s.id, { type: 'giveaway', giveaway: g });
    systemChat(s.id, `🎁 Nuevo sorteo: ${title}. ¡Participa!`);
    return g;
  }

  function enterGiveaway(userId, giveawayId) {
    const g = db.get('SELECT * FROM giveaways WHERE id = ?', Number(giveawayId)) || fail(404, 'Sorteo no encontrado');
    if (g.status !== 'open') fail(400, 'El sorteo ya cerró');
    if (g.seller_id === userId) fail(400, 'No puedes participar en tu propio sorteo');
    db.run('INSERT OR IGNORE INTO giveaway_entries (giveaway_id, user_id) VALUES (?, ?)', g.id, userId);
    // Participar implica seguir a la tienda (práctica común en sorteos en vivo).
    db.run('INSERT OR IGNORE INTO follows (follower_id, seller_id, created_at) VALUES (?, ?, ?)', userId, g.seller_id, now());
    const out = giveawayOut(g, userId);
    hub.toShow(g.show_id, { type: 'giveaway', giveaway: { ...out, entered: undefined } });
    return out;
  }

  function drawGiveaway(sellerId, giveawayId) {
    const res = db.tx(() => {
      const g = db.get('SELECT * FROM giveaways WHERE id = ?', Number(giveawayId)) || fail(404, 'Sorteo no encontrado');
      if (g.seller_id !== sellerId) fail(403, 'Este sorteo no es tuyo');
      if (g.status !== 'open') fail(400, 'El sorteo ya cerró');
      const entries = db.all('SELECT user_id FROM giveaway_entries WHERE giveaway_id = ? ORDER BY user_id', g.id);
      if (!entries.length) fail(400, 'Aún no hay participantes');
      const winnerId = entries[randomInt(entries.length)].user_id;
      db.run("UPDATE giveaways SET status = 'drawn', winner_id = ?, drawn_at = ? WHERE id = ?", winnerId, now(), g.id);
      let listing = { id: null, title: g.title, image: null };
      if (g.listing_id) {
        const l = db.get('SELECT * FROM listings WHERE id = ?', g.listing_id);
        if (l && l.status === 'available' && l.quantity > 0) {
          const qty = l.quantity - 1;
          db.run('UPDATE listings SET quantity = ?, status = ? WHERE id = ?', qty, qty > 0 ? 'available' : 'sold', l.id);
          listing = l;
        }
      }
      createOrder({ buyerId: winnerId, sellerId, showId: g.show_id, listing: { ...listing, title: g.title }, price: 0, quantity: 1, source: 'giveaway' });
      return { g: db.get('SELECT * FROM giveaways WHERE id = ?', g.id), winnerId };
    });
    const out = giveawayOut(res.g);
    const winner = userById(res.winnerId);
    hub.toShow(res.g.show_id, { type: 'giveaway', giveaway: out });
    systemChat(res.g.show_id, `🎉 @${winner.username} ganó el sorteo: ${res.g.title}`);
    notify(winner.id, `🎉 ¡Ganaste el sorteo "${res.g.title}"! Confirma tu envío.`, '#/pedidos');
    return out;
  }

  // ───────────────────────── Publicaciones ─────────────────────────
  function listingInput(data, base = {}) {
    const category = data.category !== undefined ? String(data.category) : base.category;
    if (!CATEGORIES.includes(category)) fail(400, 'Categoría inválida');
    const condition = data.condition !== undefined ? String(data.condition) : base.condition || 'Nuevo';
    if (!CONDITIONS.includes(condition)) fail(400, 'Condición inválida');
    const price = data.price !== undefined ? cents(data.price, 'Precio', { min: 100 }) : base.price;
    const startBid = data.startBid !== undefined && data.startBid !== null
      ? cents(data.startBid, 'Puja inicial', { min: 100 }) : base.start_bid ?? price;
    return {
      title: data.title !== undefined ? str(data.title, 90, 'Título') : base.title,
      description: data.description !== undefined ? str(data.description, 2000, 'Descripción', { required: false }) : base.description,
      category,
      condition,
      image: data.image !== undefined ? imagePath(data.image, 'Imagen') : base.image,
      price,
      startBid,
      allowBuyNow: data.allowBuyNow !== undefined ? (data.allowBuyNow ? 1 : 0) : base.allow_buy_now ?? 1,
      quantity: data.quantity !== undefined ? intIn(data.quantity, 0, 10000, 'Cantidad') : base.quantity ?? 1,
    };
  }

  function createListing(sellerId, data) {
    mustUser(sellerId);
    const v = listingInput({ description: '', image: null, ...data });
    if (v.quantity < 1) fail(400, 'Cantidad: al menos 1');
    const id = db.insert(
      `INSERT INTO listings (seller_id, title, description, category, condition, image, price, start_bid, allow_buy_now, quantity, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      sellerId, v.title, v.description, v.category, v.condition, v.image, v.price, v.startBid, v.allowBuyNow, v.quantity, now(),
    );
    return listingOut(db.get('SELECT * FROM listings WHERE id = ?', id));
  }

  const ownListing = (sellerId, id) => {
    const l = db.get('SELECT * FROM listings WHERE id = ?', Number(id)) || fail(404, 'Publicación no encontrada');
    if (l.seller_id !== sellerId) fail(403, 'Esta publicación no es tuya');
    return l;
  };

  function updateListing(sellerId, id, data) {
    const l = ownListing(sellerId, id);
    if (l.status === 'in_auction') fail(409, 'No puedes editar mientras está en subasta');
    const v = listingInput(data, l);
    const status = l.status === 'archived' ? 'archived' : v.quantity > 0 ? 'available' : 'sold';
    db.run(
      `UPDATE listings SET title = ?, description = ?, category = ?, condition = ?, image = ?, price = ?, start_bid = ?,
       allow_buy_now = ?, quantity = ?, status = ? WHERE id = ?`,
      v.title, v.description, v.category, v.condition, v.image, v.price, v.startBid, v.allowBuyNow, v.quantity, status, l.id,
    );
    return listingOut(db.get('SELECT * FROM listings WHERE id = ?', l.id));
  }

  function archiveListing(sellerId, id) {
    const l = ownListing(sellerId, id);
    if (l.status === 'in_auction') fail(409, 'No puedes archivar mientras está en subasta');
    db.run("UPDATE listings SET status = 'archived' WHERE id = ?", l.id);
    return { ok: true };
  }

  function getListing(id) {
    const l = db.get('SELECT * FROM listings WHERE id = ?', Number(id)) || fail(404, 'Publicación no encontrada');
    const seller = userById(l.seller_id);
    const live = db.get("SELECT id, title FROM shows WHERE seller_id = ? AND status = 'live' LIMIT 1", l.seller_id);
    return {
      listing: listingOut(l),
      seller: publicUser(seller),
      sellerStats: sellerStats(seller.id),
      shippingCost: seller.shipping_cost,
      pickupLocation: seller.pickup_location,
      liveShow: live ? { id: live.id, title: live.title } : null,
    };
  }

  function listListings({ category, q, sellerId, mine, status } = {}) {
    const where = [];
    const params = [];
    if (mine) {
      where.push('seller_id = ?');
      params.push(mine);
      if (status) { where.push('status = ?'); params.push(String(status)); } else where.push("status != 'archived'");
    } else {
      where.push("status = 'available'", 'allow_buy_now = 1');
      if (sellerId) { where.push('seller_id = ?'); params.push(Number(sellerId)); }
    }
    if (category) { where.push('category = ?'); params.push(String(category)); }
    if (q) { where.push('(title LIKE ? OR description LIKE ?)'); const like = `%${String(q).slice(0, 60)}%`; params.push(like, like); }
    return db.all(`SELECT * FROM listings WHERE ${where.join(' AND ')} ORDER BY id DESC LIMIT 200`, ...params).map(listingOut);
  }

  function buyNow(userId, listingId, { quantity = 1, showId } = {}) {
    const order = db.tx(() => {
      const l = db.get('SELECT * FROM listings WHERE id = ?', Number(listingId)) || fail(404, 'Publicación no encontrada');
      if (l.seller_id === userId) fail(400, 'No puedes comprar tu propia publicación');
      if (l.status !== 'available' || !l.allow_buy_now) fail(400, 'No está disponible para compra directa');
      const qty = intIn(quantity, 1, 100, 'Cantidad');
      if (qty > l.quantity) fail(400, `Solo quedan ${l.quantity}`);
      let sid = null;
      if (showId) {
        const s = db.get("SELECT id FROM shows WHERE id = ? AND seller_id = ? AND status = 'live'", Number(showId), l.seller_id);
        sid = s ? s.id : null;
      }
      const left = l.quantity - qty;
      db.run('UPDATE listings SET quantity = ?, status = ? WHERE id = ?', left, left > 0 ? 'available' : 'sold', l.id);
      const id = createOrder({ buyerId: userId, sellerId: l.seller_id, showId: sid, listing: l, price: l.price, quantity: qty, source: 'buy_now' });
      return db.get('SELECT * FROM orders WHERE id = ?', id);
    });
    const buyer = userById(userId);
    notify(order.seller_id, `@${buyer.username} compró "${order.title}"`, '#/tienda/ventas');
    if (order.show_id) systemChat(order.show_id, `🛒 @${buyer.username} compró "${order.title}"`);
    return orderOut(order);
  }

  // ───────────────────────── Pedidos ─────────────────────────
  function createOrder({ buyerId, sellerId, showId, listing, price, quantity, source }) {
    const subtotal = price * quantity;
    const commission = commissionFor(subtotal, commissionRate);
    return db.insert(
      `INSERT INTO orders (buyer_id, seller_id, show_id, listing_id, title, image, source, price, quantity, commission, seller_net, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      buyerId, sellerId, showId || null, listing.id || null, listing.title, listing.image || null, source, price, quantity,
      commission, subtotal - commission, now(),
    );
  }

  const mustOrder = (id) => db.get('SELECT * FROM orders WHERE id = ?', Number(id)) || fail(404, 'Pedido no encontrado');

  function buyerOrders(userId) {
    return db.all('SELECT * FROM orders WHERE buyer_id = ? ORDER BY id DESC LIMIT 300', userId).map(orderOut);
  }

  function sellerOrders(sellerId, status) {
    const allowed = ['pending_payment', 'paid', 'shipped', 'delivered', 'cancelled'];
    if (status && !allowed.includes(status)) fail(400, 'Estado inválido');
    return db.all(
      `SELECT * FROM orders WHERE seller_id = ? ${status ? 'AND status = ?' : ''} ORDER BY id DESC LIMIT 500`,
      ...(status ? [sellerId, status] : [sellerId]),
    ).map(orderOut);
  }

  /**
   * Pago (simulado) de uno o varios pedidos. El envío se cobra una sola vez por
   * vendedor y transmisión: si ya pagaste envío en ese show, lo demás va combinado.
   */
  function payOrders(userId, { orderIds, fulfillment = 'ship', address } = {}) {
    if (!Array.isArray(orderIds) || !orderIds.length || orderIds.length > 100) fail(400, 'Selecciona pedidos a pagar');
    if (!['ship', 'pickup'].includes(fulfillment)) fail(400, 'Método de entrega inválido');
    const buyer = mustUser(userId);
    let addr = null;
    if (fulfillment === 'ship') {
      addr = cleanAddress(address || parseJson(buyer.address));
      if (!buyer.address) db.run('UPDATE users SET address = ? WHERE id = ?', JSON.stringify(addr), userId);
    }
    const paymentRef = `SIM-${crypto.randomBytes(5).toString('hex').toUpperCase()}`;
    const paid = db.tx(() => {
      const charged = new Set();
      const rows = [...new Set(orderIds.map(Number))].map((id) => {
        const o = mustOrder(id);
        if (o.buyer_id !== userId) fail(403, 'Ese pedido no es tuyo');
        if (o.status !== 'pending_payment') fail(400, `El pedido #${o.id} ya fue pagado o cancelado`);
        return o;
      });
      for (const o of rows) {
        const seller = userById(o.seller_id);
        const show = o.show_id ? db.get('SELECT * FROM shows WHERE id = ?', o.show_id) : null;
        let shipping = 0;
        if (fulfillment === 'pickup') {
          const pickup = (show && show.pickup_location) || seller.pickup_location;
          if (!pickup) fail(400, `@${seller.username} no ofrece entrega en persona`);
        } else {
          const group = `${o.seller_id}:${o.show_id || 'o' + o.id}`;
          const already = o.show_id && db.get(
            `SELECT 1 FROM orders WHERE buyer_id = ? AND seller_id = ? AND show_id = ? AND fulfillment = 'ship'
             AND status IN ('paid','shipped','delivered') AND shipping_cost > 0`, userId, o.seller_id, o.show_id,
          );
          if (!already && !charged.has(group)) {
            shipping = show ? show.shipping_cost : seller.shipping_cost;
            charged.add(group);
          }
        }
        db.run(
          `UPDATE orders SET status = 'paid', fulfillment = ?, address = ?, shipping_cost = ?, seller_net = ?, payment_ref = ?, paid_at = ?
           WHERE id = ?`,
          fulfillment, addr ? JSON.stringify(addr) : null, shipping, o.price * o.quantity - o.commission + shipping, paymentRef, now(), o.id,
        );
      }
      return rows.map((o) => db.get('SELECT * FROM orders WHERE id = ?', o.id));
    });
    const bySeller = new Map();
    for (const o of paid) bySeller.set(o.seller_id, (bySeller.get(o.seller_id) || 0) + 1);
    for (const [sid, n] of bySeller) notify(sid, `💳 @${buyer.username} pagó ${n} pedido(s). ¡Prepáralos!`, '#/tienda/ventas');
    return { paymentRef, orders: paid.map(orderOut), total: paid.reduce((t, o) => t + o.price * o.quantity + o.shipping_cost, 0) };
  }

  function shipOrder(sellerId, id, { carrier, tracking } = {}) {
    const o = mustOrder(id);
    if (o.seller_id !== sellerId) fail(403, 'Ese pedido no es tuyo');
    if (o.status !== 'paid') fail(400, 'Solo puedes enviar pedidos pagados');
    if (o.fulfillment !== 'ship') fail(400, 'Este pedido es para entrega en persona');
    carrier = str(carrier, 40, 'Paquetería');
    tracking = str(tracking, 60, 'Número de guía');
    db.run("UPDATE orders SET status = 'shipped', carrier = ?, tracking = ?, shipped_at = ? WHERE id = ?", carrier, tracking, now(), o.id);
    notify(o.buyer_id, `📦 Tu pedido "${o.title}" va en camino (${carrier} ${tracking})`, '#/pedidos');
    return orderOut(mustOrder(o.id));
  }

  function deliverOrder(userId, id) {
    const o = mustOrder(id);
    const isBuyer = o.buyer_id === userId;
    const isSeller = o.seller_id === userId;
    if (!isBuyer && !isSeller) fail(403, 'Ese pedido no es tuyo');
    if (isBuyer && o.status !== 'shipped' && !(o.status === 'paid' && o.fulfillment === 'pickup')) fail(400, 'El pedido aún no se envía');
    if (isSeller && !(o.fulfillment === 'pickup' && o.status === 'paid')) fail(400, 'El comprador debe confirmar la recepción');
    db.run("UPDATE orders SET status = 'delivered', delivered_at = ? WHERE id = ?", now(), o.id);
    notify(o.seller_id, `✅ Pedido #${o.id} entregado. Saldo liberado.`, '#/tienda/ganancias');
    if (isSeller) notify(o.buyer_id, `✅ Tu pedido "${o.title}" se marcó como entregado.`, '#/pedidos');
    return orderOut(mustOrder(o.id));
  }

  function cancelOrder(userId, id) {
    const o = mustOrder(id);
    const isBuyer = o.buyer_id === userId;
    const isSeller = o.seller_id === userId;
    if (!isBuyer && !isSeller) fail(403, 'Ese pedido no es tuyo');
    if (isBuyer && o.status !== 'pending_payment') fail(400, 'Contacta al vendedor para cancelar un pedido pagado');
    if (isSeller && !['pending_payment', 'paid'].includes(o.status)) fail(400, 'No se puede cancelar un pedido enviado');
    db.tx(() => {
      db.run("UPDATE orders SET status = 'cancelled', cancelled_at = ? WHERE id = ?", now(), o.id);
      if (o.listing_id && o.source !== 'giveaway') {
        db.run(
          "UPDATE listings SET quantity = quantity + ?, status = CASE WHEN status = 'sold' THEN 'available' ELSE status END WHERE id = ?",
          o.quantity, o.listing_id,
        );
      }
    });
    const refund = o.status === 'paid' ? ' Se reembolsó el pago.' : '';
    notify(isBuyer ? o.seller_id : o.buyer_id, `Pedido #${o.id} "${o.title}" cancelado.${refund}`, isBuyer ? '#/tienda/ventas' : '#/pedidos');
    return orderOut(mustOrder(o.id));
  }

  function reviewOrder(userId, id, { rating, comment } = {}) {
    const o = mustOrder(id);
    if (o.buyer_id !== userId) fail(403, 'Ese pedido no es tuyo');
    if (o.status !== 'delivered') fail(400, 'Califica cuando recibas tu pedido');
    if (db.get('SELECT 1 FROM reviews WHERE order_id = ?', o.id)) fail(409, 'Ya calificaste este pedido');
    const r = intIn(rating, 1, 5, 'Calificación');
    db.run(
      'INSERT INTO reviews (order_id, seller_id, buyer_id, rating, comment, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      o.id, o.seller_id, userId, r, str(comment, 400, 'Comentario', { required: false }), now(),
    );
    notify(o.seller_id, `⭐ Recibiste ${r} estrella(s) por "${o.title}"`, `#/u/${userById(o.seller_id).username}`);
    return orderOut(o);
  }

  /** Marca como entregados los envíos con más de N días sin confirmación (libera el saldo). */
  function autoRelease() {
    const stale = db.all("SELECT id, seller_id FROM orders WHERE status = 'shipped' AND shipped_at < ?", now() - autoReleaseMs);
    for (const o of stale) db.run("UPDATE orders SET status = 'delivered', delivered_at = ? WHERE id = ?", now(), o.id);
    return stale.length;
  }

  // ───────────────────────── Vendedor: tablero y ganancias ─────────────────────────
  function earnings(sellerId) {
    const sum = (sql, ...p) => db.get(sql, sellerId, ...p).n || 0;
    const pending = sum("SELECT SUM(seller_net) n FROM orders WHERE seller_id = ? AND status IN ('paid','shipped')");
    const released = sum("SELECT SUM(seller_net) n FROM orders WHERE seller_id = ? AND status = 'delivered'");
    const withdrawn = sum('SELECT SUM(amount) n FROM withdrawals WHERE seller_id = ?');
    const gross = sum("SELECT SUM(price * quantity) n FROM orders WHERE seller_id = ? AND status IN ('paid','shipped','delivered')");
    const commission = sum("SELECT SUM(commission) n FROM orders WHERE seller_id = ? AND status IN ('paid','shipped','delivered')");
    return {
      commissionRate,
      gross,
      commission,
      pending,
      available: released - withdrawn,
      withdrawn,
      withdrawals: db.all('SELECT id, amount, account, status, created_at createdAt FROM withdrawals WHERE seller_id = ? ORDER BY id DESC LIMIT 50', sellerId)
        .map((w) => ({ ...w, account: `•••• ${String(w.account).slice(-4)}` })),
    };
  }

  function withdraw(sellerId, { amount, account } = {}) {
    const value = cents(amount, 'Monto', { min: 100 });
    account = str(account, 34, 'Cuenta CLABE', { min: 10 });
    if (!/^[0-9 ]+$/.test(account)) fail(400, 'Cuenta CLABE: solo números');
    return db.tx(() => {
      const { available } = earnings(sellerId);
      if (value > available) fail(400, 'Saldo insuficiente');
      db.insert('INSERT INTO withdrawals (seller_id, amount, account, created_at) VALUES (?, ?, ?, ?)', sellerId, value, account.replace(/\s/g, ''), now());
      return earnings(sellerId);
    });
  }

  function dashboard(sellerId) {
    return {
      user: publicUser(mustUser(sellerId)),
      stats: sellerStats(sellerId),
      toShip: db.get("SELECT COUNT(*) n FROM orders WHERE seller_id = ? AND status = 'paid'", sellerId).n,
      awaitingPayment: db.get("SELECT COUNT(*) n FROM orders WHERE seller_id = ? AND status = 'pending_payment'", sellerId).n,
      listings: db.get("SELECT COUNT(*) n FROM listings WHERE seller_id = ? AND status = 'available'", sellerId).n,
      earnings: earnings(sellerId),
      upcoming: db.all("SELECT * FROM shows WHERE seller_id = ? AND status IN ('scheduled','live') ORDER BY status = 'live' DESC, scheduled_at", sellerId).map(showOut),
      pastShows: db.all(
        `SELECT s.*, (SELECT COUNT(*) FROM orders o WHERE o.show_id = s.id AND o.status != 'cancelled') sold,
         (SELECT COALESCE(SUM(price*quantity),0) FROM orders o WHERE o.show_id = s.id AND o.status IN ('paid','shipped','delivered')) revenue
         FROM shows s WHERE seller_id = ? AND status = 'ended' ORDER BY ended_at DESC LIMIT 20`, sellerId,
      ).map((s) => ({ ...showOut(s), sold: s.sold, revenue: s.revenue })),
      commissionRate,
    };
  }

  // ───────────────────────── Notificaciones y mensajes ─────────────────────────
  function listNotifications(userId) {
    return db.all('SELECT id, body, link, is_read isRead, created_at createdAt FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 100', userId)
      .map((n) => ({ ...n, isRead: !!n.isRead }));
  }
  function readNotifications(userId) {
    db.run('UPDATE notifications SET is_read = 1 WHERE user_id = ?', userId);
    return { ok: true };
  }

  function conversations(userId) {
    const rows = db.all(
      `SELECT CASE WHEN from_id = ? THEN to_id ELSE from_id END other, MAX(id) last_id
       FROM messages WHERE from_id = ? OR to_id = ? GROUP BY other ORDER BY last_id DESC LIMIT 100`,
      userId, userId, userId,
    );
    return rows.map((r) => {
      const m = db.get('SELECT body, created_at, from_id FROM messages WHERE id = ?', r.last_id);
      return {
        user: publicUser(userById(r.other)),
        last: { body: m.body, createdAt: m.created_at, mine: m.from_id === userId },
        unread: db.get('SELECT COUNT(*) n FROM messages WHERE from_id = ? AND to_id = ? AND is_read = 0', r.other, userId).n,
      };
    });
  }

  function thread(userId, otherId) {
    const other = mustUser(Number(otherId));
    db.run('UPDATE messages SET is_read = 1 WHERE from_id = ? AND to_id = ?', other.id, userId);
    const msgs = db.all(
      `SELECT id, from_id, body, created_at FROM messages WHERE (from_id = ? AND to_id = ?) OR (from_id = ? AND to_id = ?)
       ORDER BY id DESC LIMIT 200`, userId, other.id, other.id, userId,
    ).reverse().map((m) => ({ id: m.id, mine: m.from_id === userId, body: m.body, createdAt: m.created_at }));
    return { user: publicUser(other), messages: msgs };
  }

  function sendMessage(userId, toId, body) {
    const to = mustUser(Number(toId));
    if (to.id === userId) fail(400, 'No puedes escribirte a ti mismo');
    body = str(body, 1000, 'Mensaje');
    const id = db.insert('INSERT INTO messages (from_id, to_id, body, created_at) VALUES (?, ?, ?, ?)', userId, to.id, body, now());
    const from = userById(userId);
    hub.toUser(to.id, { type: 'dm', from: publicUser(from), message: { id, mine: false, body, createdAt: now() } });
    return { id, mine: true, body, createdAt: now() };
  }

  function search(q) {
    q = String(q || '').trim().slice(0, 60);
    if (!q) return { shows: [], listings: [], users: [] };
    const like = `%${q}%`;
    return {
      shows: listShows({ status: 'active', q }),
      listings: listListings({ q }),
      users: db.all('SELECT * FROM users WHERE username LIKE ? OR display_name LIKE ? LIMIT 20', like, like).map(publicUser),
    };
  }

  function config() {
    return { commissionRate, categories: CATEGORIES, conditions: CONDITIONS, currency: 'MXN', antiSnipeSeconds: antiSnipeMs / 1000 };
  }

  function stop() {
    for (const t of timers.values()) clearTimeout(t);
    timers.clear();
  }

  return {
    config, register, login, logout, userByToken, me, updateMe, profile, follow,
    listShows, createShow, updateShow, getShow, startShow, endShow, remind, chat,
    startAuction, bid, finishAuction, resumeAuctions,
    createGiveaway, enterGiveaway, drawGiveaway,
    createListing, updateListing, archiveListing, getListing, listListings, buyNow,
    buyerOrders, sellerOrders, payOrders, shipOrder, deliverOrder, cancelOrder, reviewOrder, autoRelease,
    earnings, withdraw, dashboard,
    listNotifications, readNotifications, conversations, thread, sendMessage, search, stop,
    showSeller: (id) => { const s = db.get('SELECT seller_id FROM shows WHERE id = ?', Number(id)); return s ? s.seller_id : null; },
  };
}

module.exports = { createMarket, AppError, CATEGORIES, CONDITIONS };
