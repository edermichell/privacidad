'use strict';
// Lógica de negocio del marketplace: usuarios, transmisiones, subastas, sorteos,
// publicaciones, pedidos, comisiones, ganancias, notificaciones y mensajes.
const crypto = require('node:crypto');
const { hashPassword, verifyPassword, newToken } = require('./auth');
const { commissionFor, minNextBid, bidIncrement } = require('./money');
const { validSubscription } = require('./push');
const { createSimulatedProvider, normAccount } = require('./payments');
const { sha256, COMMON_PASSWORDS } = require('./security');
const totp = require('./totp');
const passkey = require('./passkey');

const CATEGORIES = [
  'Pokémon', 'Deportes', 'Yu-Gi-Oh!', 'One Piece', 'Magic', 'Lorcana', 'Funko',
  'Sneakers', 'Cómics', 'Videojuegos', 'Monedas', 'Otros',
];
const CONDITIONS = ['Nuevo', 'Sellado', 'Como nuevo', 'Usado', 'Graduado (PSA/BGS/CGC)'];
const AVATAR_COLORS = ['#7c5cff', '#ff6b4a', '#18b892', '#f5a524', '#3b82f6', '#e64980', '#12b5cb'];
const DAY = 24 * 60 * 60 * 1000;
const HOUR = 60 * 60 * 1000;
const SESSION_TTL = 30 * DAY; //           vida máxima de una sesión
const SESSION_IDLE = 14 * DAY; //          sin usarse este tiempo, se cierra sola
const REPORT_TARGETS = ['user', 'show', 'listing'];
const REACTIONS = ['❤️', '🔥', '😮', '👏', '💰', '😂'];
const SHIP_BY_MS = 5 * DAY; //             plazo para enviar un pedido pagado
const NEW_SELLER_HOLD_MS = 72 * HOUR; //   retención extra para vendedores nuevos
const NEW_SELLER_SALES = 3; //             ventas depositadas para dejar de ser "nuevo"
const TICKET_CATEGORIES = {
  pedido: 'Problema con un pedido',
  pago: 'Pagos y reembolsos',
  cuenta: 'Mi cuenta',
  vendedor: 'Vender en Remate Live',
  otro: 'Otro',
};
/** Regímenes fiscales y usos de CFDI más comunes (catálogos del SAT). */
const TAX_REGIMES = {
  601: 'General de Ley Personas Morales', 603: 'Personas Morales con Fines no Lucrativos', 605: 'Sueldos y Salarios',
  606: 'Arrendamiento', 612: 'Personas Físicas con Actividades Empresariales y Profesionales', 616: 'Sin obligaciones fiscales',
  621: 'Incorporación Fiscal', 625: 'Plataformas Tecnológicas', 626: 'Régimen Simplificado de Confianza',
};
const CFDI_USES = { G01: 'Adquisición de mercancías', G03: 'Gastos en general', S01: 'Sin efectos fiscales', CP01: 'Pagos' };
const RFC_RE = /^([A-ZÑ&]{3,4})(\d{6})([A-Z\d]{3})$/;
const UUID_RE = /^[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}$/;
const INVOICE_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;

/** Enlace de rastreo por paquetería (búsqueda como respaldo para las demás). */
function trackingUrl(carrier, tracking) {
  if (!tracking) return null;
  const t = encodeURIComponent(tracking);
  if (/dhl/i.test(carrier)) return `https://www.dhl.com/mx-es/home/rastreo.html?tracking-id=${t}`;
  if (/fedex/i.test(carrier)) return `https://www.fedex.com/fedextrack/?trknbr=${t}`;
  return `https://www.google.com/search?q=${encodeURIComponent(`${carrier || ''} rastreo ${tracking}`)}`;
}

class AppError extends Error {
  constructor(status, message, code, extra) {
    super(message);
    this.status = status;
    if (code) this.code = code; // código para que el cliente reaccione (p. ej. pedir el 2FA)
    if (extra) this.extra = extra; // datos frescos para que el cliente se corrija sin otra consulta
  }
}
const fail = (status, message, code, extra) => { throw new AppError(status, message, code, extra); };
const str = (v, max, field, { required = true, min = 1 } = {}) => {
  if (v != null && typeof v === 'object') fail(400, `${field}: formato inválido`);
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
/** Celda CSV segura: comillas cuando hace falta y sin fórmulas (=, +, -, @) que Excel ejecutaría. */
const csvCell = (v) => {
  let x = v == null ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(x)) x = `'${x}`;
  return /[",\n;]/.test(x) ? `"${x.replace(/"/g, '""')}"` : x;
};
const csvDoc = (head, rows) => '\ufeff' + [head, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n'); // BOM: Excel abre bien los acentos
/** Solo se aceptan imágenes subidas al servidor o ilustraciones de demo incluidas. */
const imagePath = (v, field) => {
  if (!v) return null;
  const s = String(v);
  if (!/^\/(uploads|demo)\/[A-Za-z0-9_-]+\.(png|jpg|webp|gif|svg)$/.test(s)) fail(400, `${field}: imagen inválida`);
  return s;
};
const parseJson = (s) => { try { return s ? JSON.parse(s) : null; } catch { return null; } };
/**
 * Antifraude: oculta datos de contacto (teléfonos, correos, enlaces) para que nadie saque la venta
 * fuera de la plataforma, donde el comprador pierde la protección. Devuelve { text, masked }.
 */
const CONTACT_RES = [
  [/[\w.+-]+\s*(?:@|\(at\)|\[at\]|\barroba\b)\s*[\w-]+(?:\s*(?:\.|\bpunto\b)\s*[a-z]{2,})+/gi, '[correo oculto]'],
  [/\b(?:https?:\/\/|www\.)\S+/gi, '[enlace oculto]'],
  [/\b(?:wa\.me|t\.me|bit\.ly|tinyurl\.com|chat\.whatsapp\.com|m\.me|ig\.me)\/\S*/gi, '[enlace oculto]'],
  [/\b[\w-]+\.(?:com|mx|net|org|io|me|app|store|shop|link)(?:\.[a-z]{2})?(?:\/\S*)?\b/gi, '[enlace oculto]'],
  // 8 o más dígitos con separadores (teléfonos, tarjetas, CLABE). Los precios ($1,500) no llegan a 8.
  [/(?:\+\s*)?\d(?:[\s\-.()/]{0,3}\d){7,}/g, '[número oculto]'],
];
function maskContact(text) {
  let out = String(text);
  for (const [re, label] of CONTACT_RES) out = out.replace(re, label);
  return { text: out, masked: out !== String(text) };
}

const money = (c) => `$${(c / 100).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function createMarket({
  db,
  hub,
  commissionRate = 0.05,
  now = () => Date.now(),
  antiSnipeMs = 5000,
  autoReleaseMs = 7 * DAY,
  randomInt = crypto.randomInt,
  payments = createSimulatedProvider(),
  requireSellerPayouts = false, //  exige Stripe Connect verificado para vender
  unpaidGraceMs = 48 * HOUR, //       tras este plazo, un pedido sin pagar bloquea nuevas pujas/compras
  unpaidCancelMs = 72 * HOUR, //      y tras este, se cancela automáticamente con una falta (strike)
  maxStrikes = 3,
  newSellerHoldMs = NEW_SELLER_HOLD_MS,
  requireCardToBid = null,
  ai = null, //                           asistente de soporte (src/ai.js); null = todo lo atiende el equipo
  push = null, //                         notificaciones push (src/push.js) //            null = solo con Stripe real: para pujar hay que tener tarjeta guardada
  newBuyerLimit = 500000, //              tope (centavos) de compras/pujas sin pagar para cuentas sin compras pagadas
  sellerSignup = false,
  staffTwoFactor = false, //             true: soporte y finanzas necesitan 2FA activa para usar sus permisos //               true: las cuentas nacen como comprador y se activan como vendedor con su alta
  referralZeroFee = true, //               0 % de comisión con compradores referidos por el vendedor // retención para vendedores con menos de 3 ventas depositadas
}) {
  const timers = new Map();
  const chatRate = new Map();
  const cardToBid = requireCardToBid == null ? payments.name === 'stripe' : !!requireCardToBid;
  if (hub.onViewersChange) {
    hub.onViewersChange((showId) => {
      try { db.run('UPDATE shows SET peak_viewers = MAX(peak_viewers, ?) WHERE id = ?', hub.viewers(showId), Number(showId)); } catch { /* base cerrada */ }
    });
  }
  const viewSeen = new Map(); // listingId:viewer -> última vista (no se cuenta dos veces en 30 min)
  const MAX_CHARGE_ATTEMPTS = 5;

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
    images: (() => { try { const a = JSON.parse(l.images || 'null'); if (Array.isArray(a) && a.length) return a; } catch { /* sin galería */ } return l.image ? [l.image] : []; })(),
    price: l.price,
    startBid: l.start_bid,
    allowBuyNow: !!l.allow_buy_now,
    quantity: l.quantity,
    status: l.status,
    createdAt: l.created_at,
  };

  function auctionOut(a) {
    if (!a) return null;
    const l = db.get('SELECT title, image, condition, description, category FROM listings WHERE id = ?', a.listing_id);
    const leader = a.leader_id ? userById(a.leader_id) : null;
    return {
      id: a.id,
      showId: a.show_id,
      listingId: a.listing_id,
      title: l ? l.title : '',
      image: l ? l.image : null,
      condition: l ? l.condition : '',
      category: l ? l.category : '',
      startBid: a.start_bid,
      currentBid: a.current_bid,
      minNext: minNextBid(a),
      leader: leader ? { id: leader.id, username: leader.username } : null,
      bidCount: a.bid_count,
      suddenDeath: !!a.sudden_death,
      duration: a.duration,
      endsAt: a.ends_at,
      status: a.status,
      ...(a.reserve_price ? { hasReserve: true, reserveMet: a.current_bid != null && a.current_bid >= a.reserve_price } : {}),
      ...(a.buy_now_price && a.status === 'running' && !a.bid_count ? { buyNow: a.buy_now_price } : {}),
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
      // Para la ruleta animada: hasta 40 participantes (siempre incluye al ganador).
      wheel: g.status === 'drawn' ? db.all(
        'SELECT u.username FROM giveaway_entries e JOIN users u ON u.id = e.user_id WHERE e.giveaway_id = ? ORDER BY RANDOM() LIMIT 40', g.id,
      ).map((r) => r.username) : undefined,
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
      notes: s.notes || '',
      slowMode: s.slow_mode || 0,
      viewers: s.status === 'live' ? hub.viewers(s.id) : 0,
      giveaway: g ? { title: g.title, more: giveaways - 1 } : null,
    };
  }

  function orderOut(o) {
    if (!o) return null;
    const buyer = userById(o.buyer_id);
    const seller = userById(o.seller_id);
    const review = db.get('SELECT rating, comment FROM reviews WHERE order_id = ?', o.id);
    const payment = o.payment_id ? db.get('SELECT status FROM payments WHERE id = ?', o.payment_id) : null;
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
      freeShipMin: seller.free_ship_min || null,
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
      cancelledAt: o.cancelled_at,
      review: review ? { rating: review.rating, comment: review.comment } : null,
      paymentPending: payment && ['open', 'processing'].includes(payment.status) && o.status === 'pending_payment' ? payment.status : null,
      refunded: !!o.refund_id,
      transferred: o.transfer_status === 'done',
      hold: !!o.hold,
      auctionId: o.auction_id || null,
      shipProof: o.ship_proof || null,
      pickupVerified: o.fulfillment === 'pickup' && !!o.pickup_code,
      invoice: o.invoice_status ? {
        status: o.invoice_status, folio: o.invoice_folio, requestedAt: o.invoice_requested_at, issuedAt: o.invoice_issued_at, data: parseJson(o.invoice_data),
      } : null,
      canRequestInvoice: !o.invoice_status && ['paid', 'shipped', 'delivered'].includes(o.status) && o.price > 0
        && !!o.paid_at && now() - o.paid_at < INVOICE_WINDOW_MS,
      chargeStatus: o.status === 'pending_payment' ? o.charge_status || null : null,
      chargeError: o.status === 'pending_payment' ? o.charge_error || null : null,
      chargeAttempts: o.charge_attempts || 0,
      canRetryCharge: o.status === 'pending_payment' && ['failed', 'action_required'].includes(o.charge_status) && (o.charge_attempts || 0) < MAX_CHARGE_ATTEMPTS,
      canSecondChance: o.status === 'pending_payment' && o.source === 'auction' && !!o.auction_id && !o.payment_id
        && (['failed', 'action_required'].includes(o.charge_status) || now() - o.created_at > unpaidGraceMs),
      trackingUrl: trackingUrl(o.carrier, o.tracking),
      shipBy: o.status === 'paid' && o.fulfillment === 'ship' && o.paid_at ? o.paid_at + SHIP_BY_MS : null,
      lateShipment: o.status === 'paid' && o.fulfillment === 'ship' && !!o.paid_at && now() - o.paid_at > SHIP_BY_MS,
      supportTicket: (() => { const tk = db.get('SELECT id, status FROM tickets WHERE order_id = ? ORDER BY id DESC LIMIT 1', o.id); return tk ? { id: tk.id, status: tk.status } : null; })(),
    };
  }

  // ───────────────────────── Notificaciones ─────────────────────────
  function notify(userId, body, link = '') {
    const id = db.insert(
      'INSERT INTO notifications (user_id, body, link, created_at) VALUES (?, ?, ?, ?)',
      userId, body, link, now(),
    );
    hub.toUser(userId, { type: 'notification', notification: { id, body, link, isRead: false, createdAt: now() } });
    if (push) setImmediate(() => sendPush(userId, body, link).catch(() => {}));
  }

  // ───────────────────────── Notificaciones push ─────────────────────────
  const pushRate = new Map(); // userId -> marcas de tiempo (máx. 12 por minuto por persona)
  async function sendPush(userId, body, link) {
    const subs = db.all('SELECT * FROM push_subscriptions WHERE user_id = ?', userId);
    if (!subs.length) return 0;
    const t = now();
    const recent = (pushRate.get(userId) || []).filter((x) => t - x < 60_000);
    if (recent.length >= 12) return 0;
    recent.push(t);
    pushRate.set(userId, recent);
    const payload = { title: 'Remate Live', body: String(body).slice(0, 240), link: link || '#/notificaciones' };
    let sent = 0;
    for (const s of subs) {
      const r = await push.send({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload);
      if (r === 'ok') { sent++; db.run('UPDATE push_subscriptions SET last_ok_at = ? WHERE id = ?', now(), s.id); }
      if (r === 'gone') db.run('DELETE FROM push_subscriptions WHERE id = ?', s.id);
    }
    return sent;
  }
  function pushSubscribe(userId, { subscription, userAgent, token } = {}) {
    if (!push) fail(503, 'Las notificaciones push no están disponibles');
    if (!validSubscription(subscription)) fail(400, 'Suscripción inválida');
    const { endpoint, keys } = subscription;
    db.run('DELETE FROM push_subscriptions WHERE endpoint = ?', endpoint); // si el aparato cambió de usuario
    if (db.get('SELECT COUNT(*) n FROM push_subscriptions WHERE user_id = ?', userId).n >= 10) {
      db.run('DELETE FROM push_subscriptions WHERE id = (SELECT id FROM push_subscriptions WHERE user_id = ? ORDER BY id LIMIT 1)', userId);
    }
    db.run('INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth, user_agent, created_at, session) VALUES (?, ?, ?, ?, ?, ?, ?)',
      userId, endpoint, keys.p256dh, keys.auth, String(userAgent || '').slice(0, 160), now(), token ? sha256(token) : null);
    return { ok: true, devices: db.get('SELECT COUNT(*) n FROM push_subscriptions WHERE user_id = ?', userId).n };
  }
  function pushUnsubscribe(userId, { endpoint } = {}) {
    db.run('DELETE FROM push_subscriptions WHERE user_id = ? AND endpoint = ?', userId, String(endpoint || ''));
    return { ok: true };
  }
  async function pushTest(userId) {
    if (!push) fail(503, 'Las notificaciones push no están disponibles');
    const n = await sendPush(userId, '🔔 ¡Listo! Así te avisaremos de pujas, pagos y envíos.', '#/notificaciones');
    if (!n) fail(400, 'No hay ningún celular activo para notificaciones. Actívalas de nuevo.');
    return { sent: n };
  }

  function systemChat(showId, body) {
    const createdAt = now();
    const id = db.insert(
      "INSERT INTO chat_messages (show_id, user_id, kind, body, created_at) VALUES (?, NULL, 'system', ?, ?)",
      showId, body, createdAt,
    );
    emitChat(showId, { id, kind: 'system', body, createdAt, user: null });
  }

  // ───────────────────────── Auditoría ─────────────────────────
  function audit(userId, action, detail = '', ip = null) {
    db.run('INSERT INTO audit_log (user_id, action, detail, ip, created_at) VALUES (?, ?, ?, ?, ?)',
      userId || null, action, String(detail).slice(0, 500), ip, now());
  }
  const admins = () => db.all("SELECT id FROM users WHERE role = 'admin' AND suspended_at IS NULL").map((r) => r.id);
  // Equipo: support (atiende solicitudes), finance (además resuelve temas de dinero), admin (todo).
  const STAFF_ROLES = ['support', 'finance', 'admin'];
  // Con staffTwoFactor, soporte y finanzas no tienen acceso (datos de clientes, dinero) hasta activar la verificación en dos pasos.
  const staffLocked = (u) => staffTwoFactor && u.role !== 'admin' && !u.totp_enabled;
  const isStaff = (u) => !!u && STAFF_ROLES.includes(u.role) && !u.suspended_at && !staffLocked(u);
  const canMoney = (u) => !!u && ['finance', 'admin'].includes(u.role) && !u.suspended_at && !staffLocked(u);
  const staffIds = (money = false) => db.all(
    `SELECT id FROM users WHERE role IN (${money ? "'finance','admin'" : "'support','finance','admin'"}) AND suspended_at IS NULL AND deleted_at IS NULL`,
  ).map((r) => r.id);
  const notifyStaff = (body, link, { money = false } = {}) => staffIds(money).forEach((id) => notify(id, body, link));
  const notifyAdmins = (body, link = '#/admin') => admins().forEach((id) => notify(id, body, link));

  // ───────────────────────── Usuarios y sesiones ─────────────────────────
  function checkPassword(password, username) {
    password = typeof password === 'string' ? password : '';
    if (password.length < 8) fail(400, 'La contraseña debe tener al menos 8 caracteres');
    if (password.length > 200) fail(400, 'Contraseña demasiado larga');
    const lower = password.toLowerCase();
    if (COMMON_PASSWORDS.has(lower) || (username && lower.includes(String(username).toLowerCase()))) {
      fail(400, 'Esa contraseña es demasiado fácil de adivinar');
    }
    return password;
  }

  function register({ username, password, displayName, ref }, meta = {}) {
    username = str(username, 24, 'Usuario', { min: 3 });
    if (!/^[a-zA-Z0-9_.]+$/.test(username)) fail(400, 'Usuario: solo letras, números, punto y guion bajo');
    password = checkPassword(password, username);
    displayName = str(displayName || username, 40, 'Nombre');
    if (db.get('SELECT 1 FROM users WHERE username = ?', username)) fail(409, 'Ese usuario ya existe');
    const color = AVATAR_COLORS[randomInt(AVATAR_COLORS.length)];
    const id = db.insert(
      'INSERT INTO users (username, display_name, password_hash, avatar_color, created_at, referred_by) VALUES (?, ?, ?, ?, ?, ?)',
      username, displayName, hashPassword(password), color, now(),
      ref ? ((db.get('SELECT id FROM users WHERE username = ? AND deleted_at IS NULL', String(ref).slice(0, 40)) || {}).id || null) : null,
    );
    audit(id, 'register', '', meta.ip);
    return { user: publicUser(userById(id)), token: createSession(id, meta) };
  }

  /** El token solo existe en la cookie del usuario; en la base se guarda su hash SHA-256. */
  function createSession(userId, meta = {}) {
    const token = newToken();
    db.run(
      'INSERT INTO sessions (token, user_id, created_at, last_seen, ip, user_agent) VALUES (?, ?, ?, ?, ?, ?)',
      sha256(token), userId, now(), now(), meta.ip || null, String(meta.userAgent || '').slice(0, 200),
    );
    return token;
  }

  const DUMMY_HASH = hashPassword('remate-live-dummy-password');
  // ── Intentos de inicio de sesión (por IP + usuario y por IP), en memoria ──
  // A los 3 fallos se bloquea 15 min ese usuario desde esa IP (y el tiempo se duplica si insiste).
  // Desde el primer fallo, o si la IP ya falló 3 veces con cualquier usuario, se pide el captcha.
  const MAX_TRIES = 3;
  const tries = new Map(); //   "ip|usuario" -> { n, until, locks, at }
  const ipFails = new Map(); // ip -> { n, at }
  const WINDOW = 30 * 60 * 1000;
  function pruneTries() {
    if (tries.size < 20000 && ipFails.size < 20000) return;
    for (const [k, v] of tries) if (now() - v.at > WINDOW && (!v.until || v.until < now())) tries.delete(k);
    for (const [k, v] of ipFails) if (now() - v.at > WINDOW) ipFails.delete(k);
  }
  const triesKey = (ip, username) => `${ip || '?'}|${String(username || '').trim().toLowerCase().slice(0, 40)}`;
  /** ¿Hay que pedir el captcha para este intento? */
  function loginNeedsCaptcha(ip, username) {
    const t = tries.get(triesKey(ip, username));
    const f = ipFails.get(ip || '?');
    return !!((t && t.n >= 1 && now() - t.at < WINDOW) || (f && f.n >= MAX_TRIES && now() - f.at < WINDOW));
  }
  function loginFailed(ip, username) {
    pruneTries();
    const key = triesKey(ip, username);
    const t = tries.get(key) || { n: 0, until: 0, locks: 0, at: now() };
    if (now() - t.at > WINDOW) { t.n = 0; }
    t.n++; t.at = now();
    const f = ipFails.get(ip || '?') || { n: 0, at: now() };
    if (now() - f.at > WINDOW) f.n = 0;
    f.n++; f.at = now();
    ipFails.set(ip || '?', f);
    if (t.n >= MAX_TRIES) {
      t.until = now() + 15 * 60000 * 2 ** Math.min(t.locks, 6);
      t.locks++; t.n = 0;
      tries.set(key, t);
      return 0;
    }
    tries.set(key, t);
    return MAX_TRIES - t.n;
  }

  function login({ username, password }, meta = {}) {
    if (username != null && typeof username === 'object') fail(400, 'Usuario inválido');
    const t = tries.get(triesKey(meta.ip, username));
    if (t && t.until > now()) fail(429, `Demasiados intentos fallidos. Intenta de nuevo en ${Math.ceil((t.until - now()) / 60000)} min.`);
    if (meta.captchaOk === false && loginNeedsCaptcha(meta.ip, username)) fail(428, 'Confirma que no eres un robot para continuar.', 'captcha_required');
    const u = db.get('SELECT * FROM users WHERE username = ?', String(username || '').trim().slice(0, 40));
    // El bloqueo solo frena a IPs desconocidas: así un atacante no puede dejar fuera al dueño
    // de la cuenta, que sigue entrando desde las IPs donde ya inició sesión antes.
    if (u && u.locked_until && u.locked_until > now() && !knownLoginIp(u.id, meta.ip)) {
      audit(u.id, 'login_locked', '', meta.ip);
      fail(429, `Demasiados intentos fallidos. Intenta de nuevo en ${Math.ceil((u.locked_until - now()) / 60000)} min.`);
    }
    // Siempre se ejecuta scrypt (aunque el usuario no exista) para no revelar qué cuentas existen por tiempo de respuesta.
    const valid = verifyPassword(String(password || '').slice(0, 200), u ? u.password_hash : DUMMY_HASH);
    if (!u || !valid) {
      if (u) registerFailure(u, 'login_failed', meta);
      // Mismo trato exista o no la cuenta (no revela qué usuarios existen).
      const left = loginFailed(meta.ip, username);
      if (!left) fail(429, 'Usuario o contraseña incorrectos. Llegaste a 3 intentos fallidos: por seguridad espera 15 min para volver a intentar.', 'captcha_required');
      fail(401, `Usuario o contraseña incorrectos. Te ${left === 1 ? 'queda 1 intento' : `quedan ${left} intentos`}.`, 'captcha_required');
    }
    if (u.suspended_at) fail(403, 'Esta cuenta está suspendida. Contacta a soporte.');
    if (u.deleted_at) fail(401, 'Usuario o contraseña incorrectos');
    if (u.totp_enabled) {
      // Los intentos fallidos NO se reinician hasta pasar también el 2FA: si no, quien robó la
      // contraseña podría probar códigos sin fin pidiendo tickets nuevos.
      // Contraseña correcta: falta el segundo paso. Se entrega un ticket temporal, no una sesión.
      const ticket = crypto.randomBytes(24).toString('base64url');
      for (const [k, v] of loginTickets) if (v.exp < now()) loginTickets.delete(k);
      loginTickets.set(sha256(ticket), { userId: u.id, exp: now() + 5 * 60000, attempts: 0, meta });
      audit(u.id, 'login_password_ok', 'pendiente 2FA', meta.ip);
      return { twoFactor: true, ticket };
    }
    return finishLogin(u, meta);
  }

  const loginTickets = new Map();
  const knownLoginIp = (userId, ip) => !!(ip && db.get("SELECT 1 FROM audit_log WHERE user_id = ? AND action IN ('login', 'register') AND ip = ? LIMIT 1", userId, ip));
  /** Cuenta un intento fallido (contraseña o 2FA) y bloquea de forma progresiva: 15 min, 30, 60… hasta 24 h. */
  function registerFailure(u, action, meta = {}) {
    const n = (db.get('SELECT failed_logins n FROM users WHERE id = ?', u.id).n || 0) + 1;
    const lockMin = n >= 3 ? Math.min(24 * 60, 15 * 2 ** (n - 3)) : 0;
    db.run('UPDATE users SET failed_logins = ?, locked_until = ? WHERE id = ?', n, lockMin ? now() + lockMin * 60000 : null, u.id);
    audit(u.id, action, `intento ${n}`, meta.ip);
    if (n === 3) {
      notify(u.id, '⚠️ Detectamos 3 intentos fallidos de entrar a tu cuenta. La bloqueamos temporalmente para equipos desconocidos; tú puedes seguir entrando desde tus dispositivos de siempre. Si no fuiste tú, activa la verificación en dos pasos.', '#/cuenta?seguridad=1');
      notifyAdmins(`🔐 Cuenta @${u.username} bloqueada por intentos fallidos (última IP ${meta.ip || '?'}).`, '#/admin?tab=seguridad');
    }
  }
  function finishLogin(u, meta = {}) {
    db.run('UPDATE users SET failed_logins = 0, locked_until = NULL WHERE id = ?', u.id);
    tries.delete(triesKey(meta.ip, u.username));
    // Aviso si es la primera vez que se inicia sesión desde esta IP (y no es la primera sesión de la cuenta).
    const hasHistory = db.get("SELECT 1 FROM audit_log WHERE user_id = ? AND action = 'login' LIMIT 1", u.id);
    const knownIp = meta.ip && db.get("SELECT 1 FROM audit_log WHERE user_id = ? AND action = 'login' AND ip = ? LIMIT 1", u.id, meta.ip);
    audit(u.id, 'login', String(meta.userAgent || '').slice(0, 120), meta.ip);
    if (hasHistory && meta.ip && !knownIp) {
      notify(u.id, `🔐 Nuevo inicio de sesión desde ${describeDevice(meta.userAgent)} (IP ${meta.ip}). Si no fuiste tú, cierra todas las sesiones y cambia tu contraseña.`, '#/cuenta?seguridad=1');
    }
    return { user: publicUser(u), token: createSession(u.id, meta) };
  }

  function describeDevice(ua = '') {
    const os = /iPhone|iPad/.test(ua) ? 'iPhone/iPad' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows'
      : /Mac OS/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : 'un dispositivo';
    const br = /Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : '';
    return br ? `${br} en ${os}` : os;
  }

  /** Verifica un código TOTP o un código de respaldo (que se consume). */
  function checkSecondFactor(u, code) {
    const c = String(code || '').trim().toUpperCase();
    if (/^\d{6}$/.test(c.replace(/\s/g, ''))) {
      const step = totp.verify(u.totp_secret, c, { now: now(), lastStep: u.totp_last_step });
      if (step == null) return false;
      db.run('UPDATE users SET totp_last_step = ? WHERE id = ?', step, u.id);
      return true;
    }
    const hashes = parseJson(u.recovery_codes) || [];
    const h = sha256(c.replace(/[^A-Z0-9]/g, '').replace(/^(.{4})(.{4})$/, '$1-$2'));
    if (!hashes.includes(h)) return false;
    db.run('UPDATE users SET recovery_codes = ? WHERE id = ?', JSON.stringify(hashes.filter((x) => x !== h)), u.id);
    audit(u.id, 'recovery_code_used', `${hashes.length - 1} restantes`);
    notify(u.id, `🔑 Usaste un código de respaldo. Te quedan ${hashes.length - 1}.`, '#/cuenta');
    return true;
  }

  /** Segundo paso del inicio de sesión. */
  function loginTwoFactor({ ticket, code } = {}, meta = {}) {
    const key = sha256(String(ticket || ''));
    const t = loginTickets.get(key);
    if (!t || t.exp < now()) { loginTickets.delete(key); fail(401, 'La verificación expiró. Inicia sesión de nuevo.'); }
    const u = mustUser(t.userId);
    if (u.locked_until && u.locked_until > now() && !knownLoginIp(u.id, meta.ip)) {
      loginTickets.delete(key);
      fail(429, 'Demasiados intentos fallidos. Intenta más tarde.');
    }
    if (!checkSecondFactor(u, code)) {
      t.attempts++;
      registerFailure(u, '2fa_failed', meta);
      if (t.attempts >= 5) { loginTickets.delete(key); fail(429, 'Demasiados códigos incorrectos. Inicia sesión de nuevo.'); }
      fail(401, 'Código incorrecto');
    }
    loginTickets.delete(key);
    return finishLogin(mustUser(u.id), meta);
  }

  /** Exige el código 2FA en acciones sensibles si el usuario lo tiene activado. */
  function requireSecondFactor(userId, code) {
    const u = mustUser(userId);
    if (!u.totp_enabled) return;
    if (!code) fail(403, 'Ingresa tu código de verificación en dos pasos', '2fa_required');
    if (!checkSecondFactor(u, code)) { audit(userId, '2fa_failed', 'acción sensible'); fail(403, 'Código de verificación incorrecto', '2fa_invalid'); }
  }

  function twoFactorSetup(userId) {
    const u = mustUser(userId);
    if (u.totp_enabled) fail(409, 'La verificación en dos pasos ya está activa');
    const secret = totp.generateSecret();
    db.run('UPDATE users SET totp_secret = ?, totp_last_step = NULL WHERE id = ?', secret, userId);
    return { secret, otpauthUrl: totp.otpauthUrl(secret, u.username) };
  }

  function twoFactorEnable(userId, { code } = {}) {
    const u = mustUser(userId);
    if (u.totp_enabled) fail(409, 'La verificación en dos pasos ya está activa');
    if (!u.totp_secret) fail(400, 'Primero genera la clave');
    const step = totp.verify(u.totp_secret, code, { now: now() });
    if (step == null) fail(400, 'Código incorrecto. Revisa que la hora de tu teléfono sea automática.');
    const codes = totp.recoveryCodes(8);
    db.run('UPDATE users SET totp_enabled = 1, totp_last_step = ?, recovery_codes = ? WHERE id = ?', step, JSON.stringify(codes.map(sha256)), userId);
    audit(userId, '2fa_enabled');
    notify(userId, '🛡️ Activaste la verificación en dos pasos.', '#/cuenta');
    return { recoveryCodes: codes };
  }

  function twoFactorDisable(userId, { password, code } = {}) {
    const u = mustUser(userId);
    if (!u.totp_enabled) fail(400, 'La verificación en dos pasos no está activa');
    if (!verifyPassword(String(password || '').slice(0, 200), u.password_hash)) fail(400, 'Contraseña incorrecta');
    requireSecondFactor(userId, code);
    db.run('UPDATE users SET totp_enabled = 0, totp_secret = NULL, totp_last_step = NULL, recovery_codes = NULL WHERE id = ?', userId);
    audit(userId, '2fa_disabled');
    notify(userId, '⚠️ Desactivaste la verificación en dos pasos.', '#/cuenta');
    return { ok: true };
  }

  /** Copia de los datos personales del usuario (derecho de acceso, LFPDPPP). */
  function exportData(userId) {
    const u = mustUser(userId);
    const rows = (sql, ...p) => db.all(sql, ...p).map((r) => ({ ...r }));
    return {
      exportedAt: new Date(now()).toISOString(),
      account: {
        id: u.id, username: u.username, displayName: u.display_name, bio: u.bio, createdAt: u.created_at,
        address: parseJson(u.address), shippingCost: u.shipping_cost, pickupLocation: u.pickup_location,
        twoFactor: !!u.totp_enabled, stripeConnected: !!u.stripe_account_id,
      },
      ordersAsBuyer: buyerOrders(userId),
      ordersAsSeller: rows('SELECT id, title, price, quantity, status, created_at FROM orders WHERE seller_id = ?', userId),
      listings: rows('SELECT id, title, description, category, price, quantity, status, created_at FROM listings WHERE seller_id = ?', userId),
      shows: rows('SELECT id, title, status, scheduled_at, started_at, ended_at FROM shows WHERE seller_id = ?', userId),
      messagesSent: rows('SELECT to_id, body, created_at FROM messages WHERE from_id = ?', userId),
      reviewsWritten: rows('SELECT order_id, rating, comment, created_at FROM reviews WHERE buyer_id = ?', userId),
      follows: rows('SELECT seller_id, created_at FROM follows WHERE follower_id = ?', userId),
      sessions: listSessions(userId),
      securityLog: rows('SELECT action, detail, ip, created_at FROM audit_log WHERE user_id = ? ORDER BY id DESC LIMIT 500', userId),
    };
  }

  /**
   * Elimina la cuenta (derecho de cancelación). Los pedidos se conservan por obligaciones
   * fiscales, pero se borran los datos personales y la cuenta queda anonimizada.
   */
  function deleteAccount(userId, { password, code } = {}, meta = {}) {
    const u = mustUser(userId);
    if (!verifyPassword(String(password || '').slice(0, 200), u.password_hash)) fail(400, 'Contraseña incorrecta');
    requireSecondFactor(userId, code);
    if (u.card_pm) payments.detachCard(u.card_pm).catch(() => {});
    const open = (sql) => db.get(sql, userId, userId).n;
    if (open("SELECT COUNT(*) n FROM orders WHERE (buyer_id = ? OR seller_id = ?) AND status IN ('paid','shipped')")) {
      fail(409, 'Tienes pedidos en curso. Espera a que se entreguen o cancélalos antes de eliminar tu cuenta.');
    }
    if (db.get("SELECT COUNT(*) n FROM orders WHERE seller_id = ? AND status = 'delivered' AND transfer_status IS NOT 'done' AND seller_net > 0", userId).n) {
      fail(409, 'Tienes saldo sin transferir. Transfiérelo a Stripe antes de eliminar tu cuenta.');
    }
    if (db.get("SELECT COUNT(*) n FROM shows WHERE seller_id = ? AND status = 'live'", userId).n) fail(409, 'Termina tu transmisión en vivo primero');
    db.tx(() => {
      for (const o of db.all("SELECT id FROM orders WHERE (buyer_id = ? OR seller_id = ?) AND status = 'pending_payment'", userId, userId)) {
        db.run("UPDATE orders SET status = 'cancelled', cancelled_at = ? WHERE id = ?", now(), o.id);
      }
      db.run("UPDATE listings SET status = 'archived' WHERE seller_id = ? AND status IN ('available','sold')", userId);
      db.run("UPDATE shows SET status = 'ended', ended_at = ? WHERE seller_id = ? AND status = 'scheduled'", now(), userId);
      db.run('DELETE FROM follows WHERE follower_id = ? OR seller_id = ?', userId, userId);
      db.run('DELETE FROM sessions WHERE user_id = ?', userId);
      db.run('DELETE FROM push_subscriptions WHERE user_id = ?', userId); // sin sesiones, ningún aparato recibe avisos
      db.run('DELETE FROM passkeys WHERE user_id = ?', userId);
      db.run('DELETE FROM notifications WHERE user_id = ?', userId);
      db.run('DELETE FROM messages WHERE from_id = ? OR to_id = ?', userId, userId);
      db.run(
        `UPDATE users SET username = ?, display_name = 'Cuenta eliminada', bio = '', avatar = NULL, address = NULL, pickup_location = '',
         password_hash = ?, totp_secret = NULL, totp_enabled = 0, recovery_codes = NULL, card_pm = NULL, card_brand = NULL, card_last4 = NULL, card_exp = NULL, deleted_at = ? WHERE id = ?`,
        `eliminado_${userId}`, `deleted$${crypto.randomBytes(16).toString('hex')}`, now(), userId,
      );
    });
    audit(userId, 'account_deleted', '', meta.ip);
    return { ok: true };
  }

  function hasActiveShow(userId) {
    return !!db.get("SELECT 1 FROM shows WHERE seller_id = ? AND status IN ('live','scheduled') LIMIT 1", userId);
  }

  function userByToken(token) {
    if (!token || typeof token !== 'string' || token.length > 100) return null;
    const h = sha256(token);
    const s = db.get('SELECT user_id, created_at, last_seen FROM sessions WHERE token = ?', h);
    if (!s) return null;
    // Vencida por edad o por inactividad (un celular olvidado no queda con sesión abierta un mes).
    if (now() - s.created_at > SESSION_TTL || now() - (s.last_seen || s.created_at) > SESSION_IDLE) {
      db.run('DELETE FROM sessions WHERE token = ?', h);
      return null;
    }
    const u = userById(s.user_id);
    if (!u || u.suspended_at || u.deleted_at) return null;
    if (!s.last_seen || now() - s.last_seen > 5 * 60000) db.run('UPDATE sessions SET last_seen = ? WHERE token = ?', now(), h);
    return u;
  }

  /** Borra las sesiones vencidas (por edad o inactividad). Se llama desde las tareas periódicas. */
  function purgeSessions() {
    const t = now();
    return db.run('DELETE FROM sessions WHERE created_at < ? OR COALESCE(last_seen, created_at) < ?', t - SESSION_TTL, t - SESSION_IDLE).changes;
  }

  /** Cierra la sesión; sus avisos push se borran solos (trigger). `endpoint` cubre suscripciones antiguas sin sesión. */
  function logout(token, { userId, endpoint } = {}) {
    if (token) db.run('DELETE FROM sessions WHERE token = ?', sha256(token));
    if (userId && endpoint) db.run('DELETE FROM push_subscriptions WHERE user_id = ? AND endpoint = ?', userId, String(endpoint).slice(0, 1000));
  }

  /** Cierra todas las sesiones excepto la actual (o todas si no se indica). */
  function logoutOthers(userId, keepToken) {
    const n = keepToken
      ? db.run('DELETE FROM sessions WHERE user_id = ? AND token != ?', userId, sha256(keepToken)).changes
      : db.run('DELETE FROM sessions WHERE user_id = ?', userId).changes;
    // Suscripciones antiguas (sin sesión ligada): no sabemos de qué aparato son, así que se quitan;
    // este dispositivo se vuelve a suscribir solo al abrir la app.
    db.run('DELETE FROM push_subscriptions WHERE user_id = ? AND session IS NULL', userId);
    audit(userId, 'logout_others', `${n} sesiones`);
    return { closed: n };
  }

  function listSessions(userId, currentToken) {
    const cur = currentToken ? sha256(currentToken) : null;
    return db.all('SELECT rowid id, token, created_at, last_seen, ip, user_agent FROM sessions WHERE user_id = ? ORDER BY last_seen DESC LIMIT 20', userId)
      .map((x) => ({ id: x.id, current: x.token === cur, createdAt: x.created_at, lastSeen: x.last_seen, ip: x.ip, device: x.user_agent }));
  }

  /** Cierra una sesión concreta de la propia cuenta (por ejemplo, un celular perdido). */
  function revokeSession(userId, sessionId, currentToken) {
    const id = Number(sessionId);
    if (!Number.isInteger(id) || id <= 0) fail(400, 'Sesión no válida');
    const row = db.get('SELECT rowid id, token, user_agent FROM sessions WHERE rowid = ? AND user_id = ?', id, userId);
    if (!row) fail(404, 'Esa sesión ya no existe');
    if (currentToken && row.token === sha256(currentToken)) fail(400, 'Para cerrar esta sesión usa "Cerrar sesión"');
    db.run('DELETE FROM sessions WHERE rowid = ? AND user_id = ?', id, userId);
    audit(userId, 'session_revoked', String(row.user_agent || '').slice(0, 120));
    return { ok: true };
  }

  // ── Llaves de acceso (passkeys) ──
  // Los retos son de un solo uso y caducan en 5 minutos. Dar de alta una llave pide la contraseña:
  // así, quien robe una cookie de sesión no puede dejarse una puerta trasera permanente.
  const pkChallenges = new Map(); // reto -> { kind, userId, exp }
  const MAX_PASSKEYS = 10;
  function pkIssue(kind, userId = null) {
    if (pkChallenges.size > 5000) for (const [k, v] of pkChallenges) if (v.exp < now()) pkChallenges.delete(k);
    if (pkChallenges.size > 10000) fail(429, 'Demasiadas solicitudes. Intenta en un momento.');
    const c = passkey.challenge();
    pkChallenges.set(c, { kind, userId, exp: now() + 5 * 60000 });
    return c;
  }
  function pkTake(clientDataJSON, kind, userId = null) {
    const c = passkey.challengeOf(clientDataJSON);
    const v = c && pkChallenges.get(c);
    if (c) pkChallenges.delete(c);
    if (!v || v.exp < now() || v.kind !== kind || v.userId !== userId) fail(400, 'La solicitud expiró. Intenta de nuevo.', 'passkey_expired');
    return c;
  }
  const userHandle = (id) => passkey.b64u(Buffer.from(`rl:${id}`));
  const pkOut = (r) => ({ id: r.id, name: r.name, createdAt: r.created_at, lastUsed: r.last_used });

  function passkeyRegisterOptions(userId, { password } = {}, { rpId } = {}) {
    const u = mustUser(userId);
    if (!verifyPassword(String(password || '').slice(0, 200), u.password_hash)) {
      audit(userId, 'passkey_failed', 'contraseña incorrecta al agregar llave');
      fail(403, 'Contraseña incorrecta', 'bad_password');
    }
    const mine = db.all('SELECT cred_id FROM passkeys WHERE user_id = ?', userId);
    if (mine.length >= MAX_PASSKEYS) fail(400, `Máximo ${MAX_PASSKEYS} llaves de acceso. Borra alguna que ya no uses.`);
    return {
      challenge: pkIssue('reg', userId),
      rp: { id: rpId, name: 'Remate Live' },
      user: { id: userHandle(userId), name: u.username, displayName: u.display_name || u.username },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -8 }, { type: 'public-key', alg: -257 }],
      excludeCredentials: mine.map((x) => ({ type: 'public-key', id: x.cred_id })),
      authenticatorSelection: { residentKey: 'required', requireResidentKey: true, userVerification: 'required' },
      attestation: 'none',
      timeout: 120000,
    };
  }

  function passkeyRegister(userId, body = {}, { origin, rpId, userAgent } = {}) {
    const challenge = pkTake(body.clientDataJSON, 'reg', userId);
    let v;
    try { v = passkey.verifyRegistration(body, { challenge, origin, rpId }); } catch (e) {
      if (e instanceof passkey.PasskeyError) { audit(userId, 'passkey_failed', e.message.slice(0, 80)); fail(400, `No se pudo guardar la llave: ${e.message}`); }
      throw e;
    }
    if (db.get('SELECT 1 FROM passkeys WHERE cred_id = ?', v.credId)) fail(409, 'Esa llave ya está registrada');
    if (db.get('SELECT COUNT(*) n FROM passkeys WHERE user_id = ?', userId).n >= MAX_PASSKEYS) fail(400, `Máximo ${MAX_PASSKEYS} llaves de acceso`);
    const name = String(body.name || '').trim().slice(0, 40) || `Llave en ${describeDevice(userAgent)}`;
    db.insert('INSERT INTO passkeys (user_id, cred_id, public_key, alg, sign_count, name, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      userId, v.credId, v.publicKey, v.alg, v.signCount, name, now());
    audit(userId, 'passkey_added', name);
    notify(userId, `🔑 Se agregó una llave de acceso ("${name}"). Si no fuiste tú, bórrala en Cuenta → Seguridad y cambia tu contraseña.`, '#/cuenta?seguridad=1');
    return { passkeys: listPasskeys(userId) };
  }

  function listPasskeys(userId) {
    return db.all('SELECT * FROM passkeys WHERE user_id = ? ORDER BY id DESC', userId).map(pkOut);
  }

  function removePasskey(userId, id) {
    const pid = Number(id);
    if (!Number.isInteger(pid) || pid <= 0) fail(400, 'Llave no válida');
    const row = db.get('SELECT * FROM passkeys WHERE id = ? AND user_id = ?', pid, userId) || fail(404, 'Esa llave ya no existe');
    db.run('DELETE FROM passkeys WHERE id = ? AND user_id = ?', pid, userId);
    audit(userId, 'passkey_removed', row.name);
    return { passkeys: listPasskeys(userId) };
  }

  function passkeyLoginOptions({ rpId } = {}) {
    return { challenge: pkIssue('login'), rpId, userVerification: 'required', timeout: 120000 };
  }

  /** Entrar con llave de acceso: ya verifica al usuario (huella/rostro/PIN), así que cuenta como segundo paso. */
  function passkeyLogin(body = {}, meta = {}, { origin, rpId } = {}) {
    const challenge = pkTake(body.clientDataJSON, 'login');
    const credId = typeof body.id === 'string' && /^[A-Za-z0-9_-]{16,1400}$/.test(body.id) ? body.id : null;
    const row = credId && db.get('SELECT * FROM passkeys WHERE cred_id = ?', credId);
    if (!row) fail(401, 'Esa llave de acceso no está registrada aquí. Entra con tu usuario y contraseña.');
    if (body.userHandle && body.userHandle !== userHandle(row.user_id)) fail(401, 'La llave no corresponde a la cuenta');
    let r;
    try { r = passkey.verifyAssertion(body, { publicKey: row.public_key, alg: row.alg, signCount: row.sign_count }, { challenge, origin, rpId }); } catch (e) {
      if (e instanceof passkey.PasskeyError) { audit(row.user_id, 'passkey_failed', e.message.slice(0, 80), meta.ip); fail(401, `No se pudo verificar la llave: ${e.message}`); }
      throw e;
    }
    db.run('UPDATE passkeys SET sign_count = ?, last_used = ? WHERE id = ?', r.signCount, now(), row.id);
    const u = mustUser(row.user_id);
    if (u.suspended_at) fail(403, 'Esta cuenta está suspendida. Contacta a soporte.');
    if (u.deleted_at) fail(401, 'Esa llave de acceso no está registrada aquí.');
    return finishLogin(u, meta);
  }

  /** Actividad de seguridad de la propia cuenta: entradas, intentos fallidos y cambios importantes. */
  const SECURITY_ACTIONS = ['login', 'login_failed', 'login_locked', '2fa_failed', '2fa_enabled', '2fa_disabled', 'password_changed',
    'logout_others', 'session_revoked', 'recovery_code_used', 'payout_bank_changed', 'account_unlocked', 'passkey_added', 'passkey_removed', 'passkey_failed'];
  function securityActivity(userId) {
    return db.all(`SELECT action, detail, ip, created_at FROM audit_log WHERE user_id = ? AND action IN (${SECURITY_ACTIONS.map(() => '?').join(',')})
      ORDER BY id DESC LIMIT 30`, userId, ...SECURITY_ACTIONS)
      .map((r) => ({ action: r.action, device: r.action === 'login' || r.action === 'session_revoked' ? r.detail : '', detail: /^passkey_/.test(r.action) ? r.detail : '', ip: r.ip || null, createdAt: r.created_at }));
  }

  /** "Mis pujas": subastas (en vivo y por tiempo) donde pujó la persona, con su situación. */
  function myBids(userId) {
    const rows = db.all(
      `SELECT a.*, s.status show_status, MAX(b.amount) my_max, MAX(b.created_at) last_bid
       FROM bids b JOIN auctions a ON a.id = b.auction_id JOIN shows s ON s.id = a.show_id
       WHERE b.user_id = ? GROUP BY a.id ORDER BY last_bid DESC LIMIT 80`, userId,
    );
    const since = now() - 30 * DAY;
    const out = { active: [], won: [], lost: [] };
    for (const a of rows) {
      const timed = a.show_status === 'store';
      const auto = a.status === 'running' ? db.get('SELECT max_amount FROM auto_bids WHERE auction_id = ? AND user_id = ?', a.id, userId) : null;
      const item = {
        ...auctionOut(a),
        timed,
        link: timed ? `#/p/${a.listing_id}` : `#/show/${a.show_id}`,
        myBid: a.my_max,
        myAuto: auto ? auto.max_amount : null,
        lastBid: a.last_bid,
      };
      if (a.status === 'running') { item.state = a.leader_id === userId ? 'winning' : 'outbid'; out.active.push(item); continue; }
      if (a.last_bid < since) continue;
      if (a.status === 'sold' && a.leader_id === userId) {
        const o = db.get("SELECT id, status FROM orders WHERE buyer_id = ? AND listing_id = ? AND source = 'auction' ORDER BY id DESC LIMIT 1", userId, a.listing_id);
        out.won.push({ ...item, state: 'won', orderId: o ? o.id : null, orderStatus: o ? o.status : null });
      } else out.lost.push({ ...item, state: 'lost' });
    }
    // Primero lo que termina antes.
    out.active.sort((x, y) => x.endsAt - y.endsAt);
    out.won = out.won.slice(0, 20); out.lost = out.lost.slice(0, 20);
    return out;
  }

  /** Evento de calendario (.ics) de un show programado: "Agregar a mi calendario". */
  function showCalendar(showId, publicUrl = '') {
    const s = mustShow(showId);
    if (s.status === 'store') fail(404, 'Show no encontrado');
    const seller = userById(s.seller_id);
    const t = (ms) => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
    // RFC 5545: escapar \ ; , y saltos de línea; líneas de máximo 75 octetos.
    const txt = (v) => String(v || '').replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\r?\n/g, '\\n').replace(/[\u0000-\u001f]/g, '');
    const fold = (line) => {
      const out = []; let cur = ''; let bytes = 0;
      for (const ch of line) {
        const b = Buffer.byteLength(ch);
        if (bytes + b > (out.length ? 74 : 75)) { out.push(cur); cur = ''; bytes = 0; }
        cur += ch; bytes += b;
      }
      out.push(cur);
      return out.join('\r\n ');
    };
    const start = s.started_at || s.scheduled_at;
    const link = `${String(publicUrl || '').replace(/\/+$/, '')}/s/${s.id}`;
    const lines = [
      'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Remate Live//Shows//ES', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
      'BEGIN:VEVENT',
      `UID:show-${s.id}@remate-live`,
      `DTSTAMP:${t(now())}`,
      `DTSTART:${t(start)}`,
      `DTEND:${t(start + 2 * 3600000)}`,
      `SUMMARY:${txt(`🔴 ${s.title} · @${seller.username} en Remate Live`)}`,
      `DESCRIPTION:${txt(`${s.description ? `${s.description}\n\n` : ''}Entra al live: ${link}`)}`,
      `URL:${txt(link)}`,
      'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${txt(`En 15 minutos: ${s.title}`)}`, 'TRIGGER:-PT15M', 'END:VALARM',
      'END:VEVENT', 'END:VCALENDAR',
    ];
    return { filename: `remate-live-show-${s.id}.ics`, body: lines.map(fold).join('\r\n') + '\r\n' };
  }

  function changePassword(userId, { current, next, code } = {}, keepToken, meta = {}) {
    const u = mustUser(userId);
    requireSecondFactor(userId, code);
    if (!verifyPassword(String(current || '').slice(0, 200), u.password_hash)) {
      audit(userId, 'password_change_failed', '', meta.ip);
      fail(400, 'La contraseña actual no es correcta');
    }
    const pw = checkPassword(next, u.username);
    if (verifyPassword(pw, u.password_hash)) fail(400, 'La nueva contraseña debe ser distinta de la actual');
    db.run('UPDATE users SET password_hash = ?, must_change_password = 0 WHERE id = ?', hashPassword(pw), userId);
    logoutOthers(userId, keepToken);
    audit(userId, 'password_changed', '', meta.ip);
    notify(userId, '🔐 Tu contraseña se cambió y se cerraron tus otras sesiones.', '#/cuenta');
    return { ok: true };
  }

  const stripeStatus = (u) => ({
    connected: !!u.stripe_account_id,
    detailsSubmitted: !!u.stripe_details_submitted,
    payoutsEnabled: !!u.stripe_payouts_enabled,
    transfersActive: !!u.stripe_transfers_active,
  });
  const canSell = (u) => !u.suspended_at && (!requireSellerPayouts || !!u.stripe_details_submitted);

  /** ¿La cuenta ya se activó como vendedor? (sin el alta obligatoria, todas pueden vender). */
  const isSeller = (u) => !sellerSignup || !!u.seller_at;
  function assertIsSeller(userOrId) {
    const u = typeof userOrId === 'object' ? userOrId : mustUser(userOrId);
    if (!isSeller(u)) fail(403, 'Activa tu cuenta de vendedor para vender (Cuenta → Conviértete en vendedor).', 'seller_required');
    return u;
  }

  const SELLER_EXPERIENCE = {
    nuevo: 'Empiezo a vender', facebook: 'Vendo en lives o grupos de Facebook', instagram: 'Vendo por Instagram o TikTok',
    marketplace: 'Vendo en Mercado Libre u otro marketplace', tienda: 'Tengo tienda física', otro: 'Otro',
  };
  /** Alta de vendedor: el comprador completa su perfil de tienda y acepta los términos para vendedores. */
  function becomeSeller(userId, { storeName, categories, experience, city, acceptTerms } = {}) {
    const u = mustUser(userId);
    if (u.suspended_at) fail(403, 'Tu cuenta está suspendida');
    if (u.seller_at) fail(409, 'Tu cuenta ya es de vendedor');
    if (u.strikes >= maxStrikes) fail(403, 'Tu cuenta tiene faltas por pedidos sin pagar. Contacta a soporte para vender.');
    if (acceptTerms !== true) fail(400, 'Acepta los términos para vendedores para continuar');
    const name = str(storeName, 40, 'Nombre de tu tienda', { min: 3 });
    const cats = [...new Set(Array.isArray(categories) ? categories.map(String) : [])].filter((c) => CATEGORIES.includes(c));
    if (!cats.length) fail(400, 'Elige al menos una categoría de lo que vendes');
    if (cats.length > 5) fail(400, 'Elige hasta 5 categorías');
    if (!SELLER_EXPERIENCE[experience]) fail(400, 'Cuéntanos tu experiencia vendiendo');
    const profile = { categories: cats, experience, city: str(city, 60, 'Ciudad', { required: false }) || '' };
    db.run('UPDATE users SET seller_at = ?, seller_profile = ?, display_name = ? WHERE id = ?', now(), JSON.stringify(profile), name, u.id);
    audit(u.id, 'seller_activated', `${cats.join(', ')} · ${experience}`);
    notify(u.id, '🏪 ¡Tu tienda está activa! Siguiente paso: configura tus depósitos con Stripe y publica tus primeros artículos.', '#/tienda');
    notifyAdmins(`🏪 Nuevo vendedor: @${u.username} (${cats.join(', ')} · ${SELLER_EXPERIENCE[experience]}).`, `#/u/${u.username}`);
    return me(u.id);
  }

  function assertSellerReady(sellerId, { asBuyer = false } = {}) {
    const u = mustUser(sellerId);
    if (u.suspended_at) fail(403, asBuyer ? 'Este vendedor no está disponible' : 'Tu cuenta está suspendida');
    if (!asBuyer) assertIsSeller(u);
    if (!canSell(u)) {
      fail(403, asBuyer ? 'Este vendedor aún no puede recibir pagos'
        : 'Configura tus depósitos con Stripe antes de vender (Mi tienda → Ganancias).');
    }
    return u;
  }

  /**
   * Antifraude para cuentas nuevas: hasta completar su primera compra pagada, lo que un comprador
   * debe (pedidos sin pagar + subastas que va ganando + esta operación) no puede pasar del tope.
   * Evita pujas "trol" de cuentas recién creadas que nunca pagan.
   */
  function assertBuyerLimit(userId, amount, { exceptAuction = null } = {}) {
    if (!newBuyerLimit) return;
    if (cardToBid && cardOf(mustUser(userId))) return; // con tarjeta verificada, el cobro automático es la garantía
    if (db.get('SELECT 1 FROM orders WHERE buyer_id = ? AND paid_at IS NOT NULL LIMIT 1', userId)) return;
    const pending = db.get("SELECT COALESCE(SUM(price * quantity), 0) n FROM orders WHERE buyer_id = ? AND status = 'pending_payment'", userId).n;
    const leading = db.get(
      "SELECT COALESCE(SUM(current_bid), 0) n FROM auctions WHERE leader_id = ? AND status = 'running' AND id != ?", userId, exceptAuction || 0,
    ).n;
    if (pending + leading + amount > newBuyerLimit) {
      fail(403, `Como cuenta nueva puedes comprometer hasta $${(newBuyerLimit / 100).toLocaleString('es-MX')} MXN entre pujas y pedidos sin pagar. Paga tus pedidos pendientes o completa tu primera compra para quitar el límite.`, 'buyer_limit');
    }
  }

  /** Compradores con pedidos vencidos sin pagar o con faltas no pueden pujar ni comprar. */
  function assertCanBuy(userId) {
    const u = mustUser(userId);
    if (u.suspended_at) fail(403, 'Tu cuenta está suspendida');
    if (u.strikes >= maxStrikes) fail(403, 'Tu cuenta no puede pujar ni comprar por pedidos sin pagar. Contacta a soporte.');
    const overdue = db.get(
      "SELECT COUNT(*) n FROM orders WHERE buyer_id = ? AND status = 'pending_payment' AND created_at < ?", userId, now() - unpaidGraceMs,
    ).n;
    if (overdue) fail(402, `Tienes ${overdue} pedido(s) sin pagar de hace más de ${Math.round(unpaidGraceMs / HOUR)} h. Págalos para seguir comprando.`);
    return u;
  }

  function assertNotBanned(sellerId, userId) {
    if (db.get('SELECT 1 FROM show_bans WHERE seller_id = ? AND user_id = ?', sellerId, userId)) {
      fail(403, 'El vendedor te bloqueó de sus transmisiones');
    }
  }

  function me(userId) {
    const u = mustUser(userId);
    return {
      ...publicUser(u),
      address: parseJson(u.address),
      shippingCost: u.shipping_cost,
      freeShippingMin: u.free_ship_min || null,
      pickupLocation: u.pickup_location,
      role: u.role,
      banner: u.banner || null,
      strikes: u.strikes,
      canSell: canSell(u),
      stripe: stripeStatus(u),
      twoFactor: !!u.totp_enabled,
      founder: !!u.founder_at,
      isSeller: isSeller(u),
      commissionRate: sellerRate(u.id),
      sellerSince: u.seller_at || null,
      mustChangePassword: !!u.must_change_password,
      staffNeeds2fa: ['support', 'finance'].includes(u.role) && !u.suspended_at && staffLocked(u),
      card: cardOf(u),
      taxInfo: parseJson(u.tax_info),
      staff: isStaff(u) ? { role: u.role, canMoney: canMoney(u), myOpen: db.get("SELECT COUNT(*) n FROM tickets WHERE assignee_id = ? AND status != 'closed'", u.id).n } : null,
      pushDevices: db.get('SELECT COUNT(*) n FROM push_subscriptions WHERE user_id = ?', u.id).n,
      recoveryCodesLeft: u.totp_enabled ? (parseJson(u.recovery_codes) || []).length : 0,
      counts: {
        notifications: db.get('SELECT COUNT(*) n FROM notifications WHERE user_id = ? AND is_read = 0', userId).n,
        messages: db.get('SELECT COUNT(*) n FROM messages WHERE to_id = ? AND is_read = 0', userId).n,
        toPay: db.get("SELECT COUNT(*) n FROM orders WHERE buyer_id = ? AND status = 'pending_payment'", userId).n,
        toShip: db.get("SELECT COUNT(*) n FROM orders WHERE seller_id = ? AND status = 'paid'", userId).n,
        offers: db.get("SELECT COUNT(*) n FROM offers WHERE seller_id = ? AND status = 'pending' AND expires_at > ?", userId, now()).n,
      },
    };
  }

  function updateMe(userId, patch) {
    const u = mustUser(userId);
    const displayName = patch.displayName !== undefined ? str(patch.displayName, 40, 'Nombre') : u.display_name;
    const bio = patch.bio !== undefined ? str(patch.bio, 300, 'Bio', { required: false }) : u.bio;
    const avatar = patch.avatar !== undefined ? imagePath(patch.avatar, 'Avatar') : u.avatar;
    const banner = patch.banner !== undefined ? imagePath(patch.banner, 'Portada') : u.banner;
    const shipping = patch.shippingCost !== undefined ? cents(patch.shippingCost, 'Envío') : u.shipping_cost;
    const pickup = patch.pickupLocation !== undefined
      ? str(patch.pickupLocation, 120, 'Punto de entrega', { required: false }) : u.pickup_location;
    const address = patch.address !== undefined ? (patch.address ? JSON.stringify(cleanAddress(patch.address)) : null) : u.address;
    if (patch.freeShippingMin !== undefined) {
      const v = patch.freeShippingMin ? cents(patch.freeShippingMin, 'Envío gratis desde', { min: 10000 }) : null;
      db.run('UPDATE users SET free_ship_min = ? WHERE id = ?', v, userId);
    }
    if (patch.taxInfo !== undefined) {
      db.run('UPDATE users SET tax_info = ? WHERE id = ?', patch.taxInfo ? JSON.stringify(cleanTaxInfo(patch.taxInfo)) : null, userId);
    }
    db.run(
      'UPDATE users SET display_name = ?, bio = ?, avatar = ?, banner = ?, shipping_cost = ?, pickup_location = ?, address = ? WHERE id = ?',
      displayName, bio, avatar, banner, shipping, pickup, address, userId,
    );
    return me(userId);
  }

  /** Datos fiscales para facturar (CFDI 4.0): RFC, nombre o razón social, régimen, C.P. y uso. */
  function cleanTaxInfo(t) {
    if (!t || typeof t !== 'object') fail(400, 'Datos fiscales inválidos');
    const rfc = str(t.rfc, 20, 'RFC').toUpperCase().replace(/[\s-]/g, '');
    const m = RFC_RE.exec(rfc);
    if (!m) fail(400, 'RFC inválido: revisa que tenga 12 (empresa) o 13 (persona) caracteres');
    const [yy, mm, dd] = [m[2].slice(0, 2), Number(m[2].slice(2, 4)), Number(m[2].slice(4, 6))];
    if (!yy || mm < 1 || mm > 12 || dd < 1 || dd > 31) fail(400, 'RFC inválido: la fecha no es correcta');
    const name = str(t.name, 254, 'Nombre o razón social', { min: 3 }).toUpperCase();
    const zip = str(t.zip, 5, 'C.P. fiscal', { min: 5 });
    if (!/^\d{5}$/.test(zip)) fail(400, 'C.P. fiscal inválido');
    const regime = String(t.regime || '');
    if (!TAX_REGIMES[regime]) fail(400, 'Elige tu régimen fiscal');
    const use = String(t.use || 'G03');
    if (!CFDI_USES[use]) fail(400, 'Uso de CFDI inválido');
    const email = t.email ? str(t.email, 120, 'Correo') : '';
    if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) fail(400, 'Correo inválido');
    return { rfc, name, zip, regime, regimeLabel: TAX_REGIMES[regime], use, useLabel: CFDI_USES[use], email };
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

  /** Insignias de confianza calculadas con la actividad real (no se pueden comprar ni editar). */
  function badgesOf(userId) {
    const u = userById(userId);
    if (!u || u.deleted_at) return [];
    const out = [];
    if (u.founder_at) out.push({ key: 'founder', icon: '🌟', label: 'Vendedor fundador', desc: 'De los primeros vendedores de Remate Live' });
    if (u.stripe_transfers_active) out.push({ key: 'verified', icon: '✅', label: 'Vendedor verificado', desc: 'Stripe verificó su identidad y su cuenta bancaria' });
    const ship = db.get(
      `SELECT COUNT(*) n, AVG(shipped_at - paid_at) avg FROM orders WHERE seller_id = ? AND shipped_at IS NOT NULL AND paid_at IS NOT NULL AND paid_at > ?`,
      userId, now() - 90 * DAY,
    );
    if (ship.n >= 3 && ship.avg <= 48 * HOUR) out.push({ key: 'fast', icon: '⚡', label: 'Envío rápido', desc: 'Envía en menos de 48 h en promedio' });
    const st = sellerStats(userId);
    if (st.sales >= 20 && st.reviews >= 5 && st.rating >= 4.7) out.push({ key: 'top', icon: '🏆', label: 'Top vendedor', desc: `${st.sales} ventas con ★ ${st.rating}` });
    const bought = db.get("SELECT COUNT(*) n FROM orders WHERE buyer_id = ? AND paid_at IS NOT NULL AND status != 'cancelled'", userId).n;
    if (bought >= 5 && !u.strikes) out.push({ key: 'trusted', icon: '💎', label: 'Comprador confiable', desc: `${bought} compras pagadas sin faltas` });
    return out;
  }

  function profile(username, viewerId) {
    const u = db.get('SELECT * FROM users WHERE username = ?', String(username));
    if (!u) fail(404, 'Usuario no encontrado');
    return {
      user: publicUser(u),
      banner: u.banner || null,
      stats: sellerStats(u.id),
      badges: badgesOf(u.id),
      freeShippingMin: u.free_ship_min || null,
      pickupLocation: u.pickup_location,
      isFollowing: viewerId ? !!db.get('SELECT 1 FROM follows WHERE follower_id = ? AND seller_id = ?', viewerId, u.id) : false,
      shows: db.all("SELECT * FROM shows WHERE seller_id = ? AND status IN ('live','scheduled') ORDER BY status = 'live' DESC, scheduled_at", u.id).map(showOut),
      timedAuctions: endingSoon({ sellerId: u.id, limit: 20 }),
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
  // Los contenedores internos de subastas por tiempo (status 'store') no son transmisiones: no se abren ni se controlan como show.
  const mustShow = (id) => {
    const s = db.get('SELECT * FROM shows WHERE id = ?', Number(id));
    if (!s || s.status === 'store') fail(404, 'Transmisión no encontrada');
    return s;
  };
  const ownShow = (sellerId, id) => {
    const s = mustShow(id);
    if (s.seller_id !== sellerId) fail(403, 'Esta transmisión no es tuya');
    return s;
  };

  /**
   * Búsqueda por palabras: cada palabra debe aparecer en alguna columna, sin importar acentos ni mayúsculas.
   * Los comodines de LIKE (% y _) que escriba la persona se tratan como texto.
   */
  function wordsWhere(q, cols) {
    const words = norm(String(q || '').slice(0, 60)).split(/\s+/).filter(Boolean).slice(0, 6);
    const params = [];
    const sql = words.map((w) => {
      const like = `%${w.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
      cols.forEach(() => params.push(like));
      return `(${cols.map((c) => `fold(${c}) LIKE ? ESCAPE '\\'`).join(' OR ')})`;
    }).join(' AND ');
    return { sql: sql || '1', params };
  }

  function listShows({ status = 'live', category, q, followingOf, sellerId } = {}) {
    const where = ["s.status != 'store'", 'u.suspended_at IS NULL', 'u.deleted_at IS NULL'];
    const params = [];
    if (status === 'live') where.push("s.status = 'live'");
    else if (status === 'scheduled') where.push("s.status = 'scheduled'");
    else if (status === 'active') where.push("s.status IN ('live','scheduled')");
    if (category) { where.push('s.category = ?'); params.push(String(category)); }
    if (q) {
      const w = wordsWhere(q, ['s.title', 's.description', 'u.username', 's.category']);
      where.push(w.sql); params.push(...w.params);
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
      notes: data.notes !== undefined ? str(data.notes, 1000, 'Notas', { required: false }) || null : base.notes ?? null,
    };
  }

  function createShow(sellerId, data) {
    const seller = assertIsSeller(sellerId);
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
      `INSERT INTO shows (seller_id, title, description, category, cover, scheduled_at, shipping_cost, shipping_note, pickup_location, notes, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      sellerId, v.title, v.description, v.category, v.cover, v.scheduledAt, v.shippingCost, v.shippingNote || 'Envío nacional', v.pickupLocation, v.notes, now(),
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
      `UPDATE shows SET title = ?, description = ?, category = ?, cover = ?, scheduled_at = ?, shipping_cost = ?, shipping_note = ?, pickup_location = ?, notes = ? WHERE id = ?`,
      v.title, v.description, v.category, v.cover, v.scheduledAt, v.shippingCost, v.shippingNote, v.pickupLocation, v.notes, s.id,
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
       FROM chat_messages c LEFT JOIN users u ON u.id = c.user_id WHERE c.show_id = ? AND c.deleted_at IS NULL ORDER BY c.id DESC LIMIT 60`, s.id,
    ).reverse().map((m) => ({
      id: m.id, kind: m.kind, body: m.body, createdAt: m.createdAt,
      user: m.uid ? { id: m.uid, username: m.username, avatarColor: m.color } : null,
    }));
    const isOwner = viewerId === s.seller_id;
    return {
      show: showOut(s),
      sellerStats: sellerStats(s.seller_id),
      sellerBadges: badgesOf(s.seller_id),
      isFollowing: viewerId ? !!db.get('SELECT 1 FROM follows WHERE follower_id = ? AND seller_id = ?', viewerId, s.seller_id) : false,
      reminded: viewerId ? !!db.get('SELECT 1 FROM show_reminders WHERE show_id = ? AND user_id = ?', s.id, viewerId) : false,
      isOwner,
      mods: modIds(s.seller_id),
      canModerate: !!viewerId && canModerate(viewerId, s),
      auction: auctionOut(lastAuction),
      myAutoBid: lastAuction && viewerId ? autoBidOut(lastAuction.id, viewerId) : null,
      flash: flashOut(db.get("SELECT * FROM flash_sales WHERE show_id = ? AND status = 'active' ORDER BY id DESC LIMIT 1", s.id)),
      reactions: REACTIONS,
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
    assertSellerReady(sellerId);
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
      db.run("UPDATE flash_sales SET status = 'ended' WHERE show_id = ? AND status = 'active'", s.id);
      db.run("UPDATE shows SET status = 'ended', ended_at = ? WHERE id = ?", now(), s.id);
    });
    systemChat(s.id, 'La transmisión terminó. ¡Gracias por acompañarnos!');
    const out = showOut(mustShow(s.id));
    hub.toShow(s.id, { type: 'show', show: out });
    return out;
  }

  /**
   * Borra un show programado (o vencido) que no se transmitió. Si ya tuvo ventas o subastas,
   * se marca como terminado para conservar el historial. Avisa a quienes pidieron recordatorio.
   */
  function deleteShow(sellerId, id) {
    const s = ownShow(sellerId, id);
    if (s.status === 'live') fail(400, 'Termina la transmisión antes de borrarla');
    if (s.status === 'ended') fail(400, 'Esta transmisión ya terminó; queda en tu historial');
    const fans = db.all('SELECT user_id FROM show_reminders WHERE show_id = ?', s.id).map((r) => r.user_id);
    const u = userById(sellerId);
    const used = db.get('SELECT 1 FROM orders WHERE show_id = ? LIMIT 1', s.id) || db.get('SELECT 1 FROM auctions WHERE show_id = ? LIMIT 1', s.id);
    db.tx(() => {
      if (used) db.run("UPDATE shows SET status = 'ended', ended_at = ? WHERE id = ?", now(), s.id);
      else db.run('DELETE FROM shows WHERE id = ?', s.id);
    });
    for (const uid of fans) notify(uid, `📅 @${u.username} canceló "${s.title}". Te avisaremos de su próximo show.`, `#/u/${u.username}`);
    hub.toShow(s.id, { type: 'show', show: { ...showOut(s), status: 'ended' } });
    audit(sellerId, 'show_deleted', `#${s.id} ${s.title}`);
    return { ok: true, deleted: !used };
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
    assertNotBanned(s.seller_id, userId);
    body = str(body, 300, 'Mensaje').replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e]/g, '');
    if (!body.trim()) fail(400, 'Mensaje vacío');
    const to = db.get('SELECT until FROM chat_timeouts WHERE seller_id = ? AND user_id = ? AND until > ?', s.seller_id, userId, now());
    if (to) { const mins = Math.ceil((to.until - now()) / 60000); fail(403, `Un moderador te silenció en este chat. Podrás escribir en ${mins} min.`, 'chat_timeout', { until: to.until }); }
    const privileged = canModerate(userId, s);
    const last = chatRate.get(userId) || 0;
    const gap = privileged ? 600 : Math.max(600, (s.slow_mode || 0) * 1000);
    if (now() - last < gap) {
      if (gap > 600) { const wait = Math.ceil((gap - (now() - last)) / 1000); fail(429, `Modo lento: puedes escribir en ${wait} s`, 'slow_mode', { wait }); }
      fail(429, 'Más despacio 🙂');
    }
    chatRate.set(userId, now());
    const mk = privileged ? { text: body, masked: false } : maskContact(body);
    if (mk.masked) { body = mk.text; audit(userId, 'contact_masked', `chat show #${s.id}`); }
    const u = userById(userId);
    const createdAt = now();
    const id = db.insert(
      'INSERT INTO chat_messages (show_id, user_id, body, created_at) VALUES (?, ?, ?, ?)', s.id, userId, body, createdAt,
    );
    const message = { id, kind: 'chat', body, createdAt, user: { id: u.id, username: u.username, avatarColor: u.avatar_color } };
    emitChat(s.id, message);
    return mk.masked ? { ...message, masked: true } : message;
  }

  /**
   * Difusión del chat. Si el chat va tranquilo, cada mensaje sale al instante; si se acelera
   * (un live con cientos escribiendo), los mensajes se juntan cada 150 ms en un solo envío
   * para no saturar los celulares de los espectadores.
   */
  const chatQueues = new Map();
  const CHAT_BATCH_MS = 150;
  function emitChat(showId, message) {
    showId = Number(showId);
    let q = chatQueues.get(showId);
    if (!q) { q = { last: 0, msgs: [], timer: null }; chatQueues.set(showId, q); }
    const t = Date.now();
    if (!q.timer && t - q.last >= CHAT_BATCH_MS) { q.last = t; hub.toShow(showId, { type: 'chat', message }); return; }
    q.msgs.push(message);
    if (q.timer) return;
    q.timer = setTimeout(() => {
      const msgs = q.msgs;
      q.msgs = []; q.timer = null; q.last = Date.now();
      hub.toShow(showId, msgs.length === 1 ? { type: 'chat', message: msgs[0] } : { type: 'chats', messages: msgs });
    }, Math.max(10, CHAT_BATCH_MS - (t - q.last)));
    if (q.timer.unref) q.timer.unref();
  }

  // ───────────────────────── Moderación del chat ─────────────────────────
  const MODS_MAX = 5;
  const modIds = (sellerId) => db.all('SELECT user_id FROM show_mods WHERE seller_id = ? ORDER BY created_at', sellerId).map((r) => r.user_id);
  const isMod = (sellerId, userId) => !!db.get('SELECT 1 FROM show_mods WHERE seller_id = ? AND user_id = ?', sellerId, userId);
  /** Vendedor, moderador elegido por él o equipo de Remate Live. */
  function canModerate(userId, s) {
    if (!userId) return false;
    if (s.seller_id === userId) return true;
    const u = userById(userId);
    if (!u || u.suspended_at) return false;
    return isStaff(u) || isMod(s.seller_id, userId);
  }
  const announceMods = (sellerId) => {
    const mods = modIds(sellerId);
    for (const sh of db.all("SELECT id FROM shows WHERE seller_id = ? AND status = 'live'", sellerId)) hub.toShow(sh.id, { type: 'mods', showId: sh.id, mods });
  };

  function listMods(sellerId) {
    return db.all('SELECT u.* FROM show_mods m JOIN users u ON u.id = m.user_id WHERE m.seller_id = ? ORDER BY m.created_at', sellerId).map(publicUser);
  }

  function setMod(sellerId, { userId, username, on = true } = {}) {
    if (on) assertIsSeller(sellerId);
    const target = userId != null
      ? db.get('SELECT * FROM users WHERE id = ? AND deleted_at IS NULL', Number(userId))
      : db.get('SELECT * FROM users WHERE username = ? AND deleted_at IS NULL', String(username || '').trim().replace(/^@/, '').slice(0, 40));
    if (!target) fail(404, 'No encontramos esa cuenta');
    if (target.id === sellerId) fail(400, 'Tú ya moderas tus shows');
    if (on) {
      if (target.suspended_at) fail(400, 'Esa cuenta está suspendida');
      if (db.get('SELECT 1 FROM show_bans WHERE seller_id = ? AND user_id = ?', sellerId, target.id)) fail(400, 'Esa cuenta está bloqueada de tus shows');
      if (!isMod(sellerId, target.id) && modIds(sellerId).length >= MODS_MAX) fail(400, `Máximo ${MODS_MAX} moderadores`);
      db.run('INSERT OR IGNORE INTO show_mods (seller_id, user_id, created_at) VALUES (?, ?, ?)', sellerId, target.id, now());
      notify(target.id, `🛡️ @${mustUser(sellerId).username} te nombró moderador de su chat: puedes borrar mensajes y silenciar a quien moleste.`, `#/u/${mustUser(sellerId).username}`);
    } else db.run('DELETE FROM show_mods WHERE seller_id = ? AND user_id = ?', sellerId, target.id);
    audit(sellerId, on ? 'mod_added' : 'mod_removed', `@${target.username}`);
    announceMods(sellerId);
    return { mods: listMods(sellerId) };
  }

  /** Un moderador no puede actuar contra el vendedor, otro moderador ni el equipo. */
  function assertModTarget(actorId, s, targetId) {
    if (!canModerate(actorId, s)) fail(403, 'Solo el vendedor y sus moderadores');
    if (targetId === actorId) fail(400, 'No puedes hacerlo contigo');
    if (targetId === s.seller_id) fail(403, 'No puedes moderar al vendedor');
    if (actorId !== s.seller_id && !isStaff(userById(actorId)) && (isMod(s.seller_id, targetId) || isStaff(userById(targetId)))) fail(403, 'No puedes moderar a otro moderador');
  }

  function deleteChat(actorId, showId, messageId) {
    const s = mustShow(showId);
    const m = db.get('SELECT * FROM chat_messages WHERE id = ? AND show_id = ?', Number(messageId), s.id) || fail(404, 'Mensaje no encontrado');
    if (m.deleted_at) return { ok: true, ids: [m.id] };
    if (!m.user_id) { if (!canModerate(actorId, s)) fail(403, 'Solo el vendedor y sus moderadores'); } else assertModTarget(actorId, s, m.user_id);
    db.run('UPDATE chat_messages SET deleted_at = ?, deleted_by = ? WHERE id = ?', now(), actorId, m.id);
    audit(actorId, 'chat_deleted', `show #${s.id}: ${String(m.body).slice(0, 80)}`);
    hub.toShow(s.id, { type: 'chat-del', ids: [m.id] });
    return { ok: true, ids: [m.id] };
  }

  const TIMEOUTS = [5, 15, 60];
  function timeoutUser(actorId, showId, { userId, minutes = 5, purge = false } = {}) {
    const s = mustShow(showId);
    const target = mustUser(Number(userId));
    assertModTarget(actorId, s, target.id);
    minutes = Number(minutes);
    if (!TIMEOUTS.includes(minutes)) fail(400, 'Duración no válida');
    const until = now() + minutes * 60000;
    db.run(`INSERT INTO chat_timeouts (seller_id, user_id, until, by_id) VALUES (?, ?, ?, ?)
      ON CONFLICT (seller_id, user_id) DO UPDATE SET until = excluded.until, by_id = excluded.by_id`, s.seller_id, target.id, until, actorId);
    let ids = [];
    if (purge) {
      ids = db.all('SELECT id FROM chat_messages WHERE show_id = ? AND user_id = ? AND deleted_at IS NULL AND created_at > ?', s.id, target.id, now() - 30 * 60000).map((r) => r.id);
      if (ids.length) {
        db.run(`UPDATE chat_messages SET deleted_at = ?, deleted_by = ? WHERE id IN (${ids.map(() => '?').join(',')})`, now(), actorId, ...ids);
        hub.toShow(s.id, { type: 'chat-del', ids });
      }
    }
    audit(actorId, 'chat_timeout', `@${target.username} ${minutes} min en show #${s.id}${ids.length ? ` (${ids.length} mensajes borrados)` : ''}`);
    hub.toUser(target.id, { type: 'chat-timeout', showId: s.id, until });
    return { ok: true, until, deleted: ids.length };
  }

  function liftTimeout(actorId, showId, userId) {
    const s = mustShow(showId);
    if (!canModerate(actorId, s)) fail(403, 'Solo el vendedor y sus moderadores');
    db.run('DELETE FROM chat_timeouts WHERE seller_id = ? AND user_id = ?', s.seller_id, Number(userId));
    return { ok: true };
  }

  /** "Tu bolsa": lo que el comprador ganó o compró en este show, con el envío combinado y el envío gratis. */
  function showBag(userId, showId) {
    const s = mustShow(showId);
    const rows = db.all("SELECT * FROM orders WHERE buyer_id = ? AND show_id = ? AND status != 'cancelled' ORDER BY id DESC", userId, s.id);
    const seller = userById(s.seller_id);
    const subtotal = rows.reduce((a, o) => a + o.price * o.quantity, 0);
    const pending = rows.filter((o) => o.status === 'pending_payment');
    const shipPaid = rows.some((o) => o.status !== 'pending_payment' && o.fulfillment === 'ship' && o.shipping_cost > 0);
    const freeMin = seller.free_ship_min || 0;
    const freeShip = !!freeMin && subtotal >= freeMin;
    const shipping = shipPaid || freeShip || !rows.length ? 0 : s.shipping_cost;
    return {
      items: rows.map((o) => ({ id: o.id, title: o.title, image: o.image, price: o.price, quantity: o.quantity, source: o.source, status: o.status })),
      count: rows.reduce((a, o) => a + o.quantity, 0),
      subtotal,
      shipping,
      shippingCovered: shipPaid,
      freeShipMin: freeMin || null,
      toFreeShip: freeMin && !freeShip && !shipPaid ? freeMin - subtotal : 0,
      pending: pending.length,
      pendingTotal: pending.reduce((a, o) => a + o.price * o.quantity, 0) + (pending.length ? shipping : 0),
    };
  }

  // ───────────────────────── Cola de subastas del show ─────────────────────────
  const QUEUE_MAX = 200;
  const readQueue = (s) => { try { const q = JSON.parse(s.queue || '[]'); return Array.isArray(q) ? q.filter((x) => Number.isInteger(x) && x > 0) : []; } catch { return []; } };
  const writeQueue = (showId, q) => db.run('UPDATE shows SET queue = ? WHERE id = ?', JSON.stringify(q.slice(0, QUEUE_MAX)), Number(showId));
  /** Cola con los datos de cada artículo (solo los que siguen disponibles o en subasta). */
  function queueOut(s) {
    const ids = readQueue(s);
    if (!ids.length) return [];
    const rows = new Map(db.all(`SELECT * FROM listings WHERE seller_id = ? AND id IN (${ids.map(() => '?').join(',')})`, s.seller_id, ...ids).map((l) => [l.id, l]));
    return ids.map((id) => rows.get(id)).filter((l) => l && (l.status === 'available' || l.status === 'in_auction') && l.quantity > 0).map(listingOut);
  }
  const interestOf = (ids) => {
    if (!ids.length) return new Map();
    return new Map(db.all(`SELECT listing_id id, COUNT(*) n FROM favorites WHERE listing_id IN (${ids.map(() => '?').join(',')}) GROUP BY listing_id`, ...ids).map((r) => [r.id, r.n]));
  };
  function getQueue(sellerId, showId) {
    const queue = queueOut(ownShow(sellerId, showId));
    const fav = interestOf(queue.map((l) => l.id));
    return { queue: queue.map((l) => ({ ...l, interested: fav.get(l.id) || 0 })) };
  }
  /**
   * "Próximos en este show" para los espectadores: lo que el vendedor tiene en cola (sin lo que se
   * está subastando), con cuántas personas lo marcaron "Me interesa".
   */
  function upcomingItems(showId, viewerId) {
    const s = mustShow(showId);
    if (s.status === 'ended') return { items: [] };
    const list = queueOut(s).filter((l) => l.status === 'available').slice(0, 12);
    const ids = list.map((l) => l.id);
    const fav = interestOf(ids);
    const mine = viewerId && ids.length
      ? new Set(db.all(`SELECT listing_id id FROM favorites WHERE user_id = ? AND listing_id IN (${ids.map(() => '?').join(',')})`, viewerId, ...ids).map((r) => r.id)) : new Set();
    return {
      items: list.map((l) => ({
        id: l.id, title: l.title, image: l.image, category: l.category, condition: l.condition,
        startBid: l.startBid ?? l.price, quantity: l.quantity, interested: fav.get(l.id) || 0, mine: mine.has(l.id),
      })),
    };
  }
  function setQueue(sellerId, showId, { listingIds } = {}) {
    const s = ownShow(sellerId, showId);
    if (s.status === 'ended') fail(400, 'La transmisión ya terminó');
    if (!Array.isArray(listingIds) || listingIds.length > QUEUE_MAX) fail(400, `La cola admite hasta ${QUEUE_MAX} artículos`);
    const ids = [];
    for (const v of listingIds) {
      if (!Number.isInteger(v) || v <= 0) fail(400, 'Artículo inválido en la cola');
      if (!ids.includes(v)) ids.push(v);
    }
    if (ids.length) {
      const mine = db.all(`SELECT id FROM listings WHERE seller_id = ? AND id IN (${ids.map(() => '?').join(',')})`, sellerId, ...ids);
      if (mine.length !== ids.length) fail(404, 'Publicación no encontrada');
    }
    writeQueue(s.id, ids);
    return getQueue(sellerId, showId);
  }
  /** Al cerrar una subasta: si se agotó sale de la cola; si nadie pujó, pasa al final para otro intento. */
  function settleQueue(showId, listingId, outcome) {
    const s = db.get('SELECT * FROM shows WHERE id = ?', Number(showId));
    if (!s) return;
    const q = readQueue(s);
    const i = q.indexOf(listingId);
    if (i < 0) return;
    const l = db.get('SELECT status, quantity FROM listings WHERE id = ?', listingId);
    q.splice(i, 1);
    if (l && l.status === 'available' && l.quantity > 0) {
      if (outcome === 'sold') q.splice(i, 0, listingId); // quedan piezas: sigue en su lugar
      else q.push(listingId);
    }
    writeQueue(s.id, q);
  }

  /** Panel del vendedor durante el show: lo vendido, compradores, pujas y audiencia. */
  function hostStats(sellerId, showId) {
    const s = ownShow(sellerId, showId);
    const o = db.get(`SELECT COUNT(*) n, COALESCE(SUM(price * quantity), 0) total, COUNT(DISTINCT buyer_id) buyers
      FROM orders WHERE show_id = ? AND status != 'cancelled'`, s.id);
    const b = db.get(`SELECT COUNT(*) n, COUNT(DISTINCT user_id) bidders FROM bids WHERE auction_id IN (SELECT id FROM auctions WHERE show_id = ?)`, s.id);
    const a = db.get(`SELECT COUNT(*) n, SUM(status = 'sold') sold, SUM(status = 'unsold') unsold FROM auctions WHERE show_id = ? AND status != 'running'`, s.id);
    const since = s.started_at || s.created_at;
    const follows = db.get('SELECT COUNT(*) n FROM follows WHERE seller_id = ? AND created_at >= ?', s.seller_id, since);
    const fee = db.get(`SELECT COALESCE(SUM(price * quantity - commission), 0) net FROM orders WHERE show_id = ? AND status != 'cancelled'`, s.id);
    return {
      revenue: o.total, orders: o.n, buyers: o.buyers, net: fee.net,
      bids: b.n, bidders: b.bidders, auctions: a.n || 0, sold: a.sold || 0, unsold: a.unsold || 0,
      viewers: hub.viewers(s.id), peakViewers: Math.max(s.peak_viewers || 0, hub.viewers(s.id)), newFollowers: follows.n,
      startedAt: s.started_at, queue: readQueue(s).length,
    };
  }

  const SLOW_MODES = [0, 5, 10, 30, 60];
  /** Modo lento: el vendedor (o soporte) limita cada cuánto puede escribir cada espectador. */
  function setSlowMode(userId, showId, { seconds } = {}) {
    const s = mustShow(showId);
    if (s.seller_id !== userId && !isStaff(userById(userId))) fail(403, 'Solo el vendedor puede cambiar el chat');
    if (s.status === 'ended') fail(400, 'La transmisión ya terminó');
    const v = typeof seconds === 'number' ? seconds : typeof seconds === 'string' && /^\d{1,3}$/.test(seconds) ? Number(seconds) : NaN;
    if (!SLOW_MODES.includes(v)) fail(400, 'Modo lento inválido');
    db.run('UPDATE shows SET slow_mode = ? WHERE id = ?', v, s.id);
    hub.toShow(s.id, { type: 'show', show: { slowMode: v } });
    if (s.status === 'live') systemChat(s.id, v ? `🐢 Modo lento activado: un mensaje cada ${v} s por persona` : '💬 Modo lento desactivado');
    return { slowMode: v };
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
    assertSellerReady(sellerId);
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
    // A quien marcó "Me interesa" (favoritos) le avisamos que ya se está subastando: una vez por show.
    const key = `${s.id}:${out.listing_id}`;
    if (!liveFavNotified.has(key)) {
      liveFavNotified.add(key);
      if (liveFavNotified.size > 5000) liveFavNotified.clear();
      const seller = userById(sellerId);
      for (const f of db.all('SELECT user_id FROM favorites WHERE listing_id = ? AND user_id != ? LIMIT 500', out.listing_id, sellerId)) {
        notify(f.user_id, `🔨 ¡Ya se subasta "${payload.title}"! Entra al live de @${seller.username}: ${out.duration} s, desde ${money(out.start_bid)}.`, `#/show/${s.id}`);
      }
    }
    return payload;
  }
  const liveFavNotified = new Set();

  // ───────────────────────── Puja automática (proxy) ─────────────────────────
  /** Registra una puja y aplica el anti-francotirador. Debe llamarse dentro de db.tx. */
  function placeBidRow(a, userId, value, { ip = null, auto = false } = {}) {
    db.insert('INSERT INTO bids (auction_id, user_id, amount, created_at, ip, auto) VALUES (?, ?, ?, ?, ?, ?)', a.id, userId, value, now(), ip, auto ? 1 : 0);
    let endsAt = a.ends_at;
    // Anti-francotirador: en vivo unos segundos; en subastas por tiempo (duran horas) 2 minutos, como las casas de subastas.
    const snipe = a.duration > 300 ? 120000 : antiSnipeMs;
    if (!a.sudden_death && endsAt - now() < snipe) endsAt = now() + snipe;
    db.run('UPDATE auctions SET current_bid = ?, leader_id = ?, bid_count = bid_count + 1, ends_at = ? WHERE id = ?', value, userId, endsAt, a.id);
    return db.get('SELECT * FROM auctions WHERE id = ?', a.id);
  }
  const proxyCanBid = (uid, a) => {
    try { assertNotBanned(a.seller_id, uid); assertCanBuy(uid); if (cardToBid) assertCardReady(uid); return true; } catch { return false; }
  };
  /**
   * Resuelve las pujas automáticas como eBay: quien tiene el máximo más alto queda arriba pagando
   * solo un incremento sobre el segundo máximo. Debe llamarse dentro de db.tx.
   * Devuelve los usuarios cuyo máximo fue superado.
   */
  function resolveProxies(auctionId) {
    const exhausted = new Set();
    for (let i = 0; i < 40; i++) {
      let a = db.get('SELECT * FROM auctions WHERE id = ?', auctionId);
      if (a.status !== 'running' || now() >= a.ends_at) break;
      const min = minNextBid(a);
      const proxies = db.all('SELECT * FROM auto_bids WHERE auction_id = ? ORDER BY max_amount DESC, created_at ASC', a.id);
      const challenger = proxies.find((p) => p.user_id !== a.leader_id && p.max_amount >= min && proxyCanBid(p.user_id, a));
      if (!challenger) break;
      const lp = proxies.find((p) => p.user_id === a.leader_id && proxyCanBid(p.user_id, a));
      if (!lp || challenger.max_amount > lp.max_amount) {
        // El retador toma la delantera con lo mínimo necesario.
        const amount = lp ? Math.max(min, Math.min(challenger.max_amount, lp.max_amount + bidIncrement(lp.max_amount))) : min;
        if (lp && lp.max_amount > a.current_bid) a = placeBidRow(a, lp.user_id, lp.max_amount, { auto: true });
        placeBidRow(a, challenger.user_id, Math.max(amount, a.current_bid + 1), { auto: true });
        if (lp) exhausted.add(lp.user_id);
      } else {
        // El máximo del líder alcanza: el retador llega a su tope y el líder responde por encima.
        a = placeBidRow(a, challenger.user_id, challenger.max_amount, { auto: true });
        const resp = Math.min(lp.max_amount, challenger.max_amount + bidIncrement(challenger.max_amount));
        if (resp > a.current_bid || (resp === a.current_bid && lp.created_at < challenger.created_at)) {
          placeBidRow(a, lp.user_id, Math.max(resp, a.current_bid), { auto: true });
          exhausted.add(challenger.user_id);
        }
      }
    }
    const a = db.get('SELECT * FROM auctions WHERE id = ?', auctionId);
    if (a.reserve_price && a.status === 'running' && a.leader_id && a.current_bid < a.reserve_price) {
      const lp = db.get('SELECT max_amount FROM auto_bids WHERE auction_id = ? AND user_id = ?', a.id, a.leader_id);
      if (lp && lp.max_amount >= a.reserve_price) placeBidRow(a, a.leader_id, a.reserve_price, { auto: true });
    }
    return [...exhausted];
  }
  function autoBidOut(auctionId, userId) {
    const p = userId ? db.get('SELECT max_amount FROM auto_bids WHERE auction_id = ? AND user_id = ?', auctionId, userId) : null;
    return p ? { max: p.max_amount } : null;
  }
  /** Avisos después de pujar: a quien perdió el primer lugar y a quien se le acabó su máximo. */
  function afterBids(auction, prevLeader, exhausted, actorId) {
    schedule(auction);
    const payload = auctionOut(auction);
    hub.toShow(auction.show_id, { type: 'auction', auction: payload });
    const timed = isTimed(auction);
    const link = timed ? `#/p/${auction.listing_id}` : `#/show/${auction.show_id}`;
    const losers = new Set(exhausted);
    if (prevLeader && prevLeader !== auction.leader_id) losers.add(prevLeader);
    for (const uid of losers) {
      if (uid === auction.leader_id || uid === actorId) continue;
      hub.toUser(uid, { type: 'outbid', auctionId: auction.id, showId: auction.show_id, title: payload.title, amount: payload.currentBid });
      const proxy = db.get('SELECT max_amount FROM auto_bids WHERE auction_id = ? AND user_id = ?', auction.id, uid);
      if (exhausted.includes(uid) || (proxy && proxy.max_amount < minNextBid(auction))) {
        notify(uid, `⚡ Tu puja automática por "${payload.title}" llegó a su máximo: ya van ${money(payload.currentBid)}. Sube tu máximo si lo quieres.`, link);
      } else if (timed) {
        notify(uid, `🔔 Te superaron en "${payload.title}": ahora va en ${money(payload.currentBid)}. Termina el ${new Date(auction.ends_at).toLocaleString('es-MX', { timeZone: 'America/Mexico_City', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`, link);
      }
    }
    return payload;
  }

  /** Activa o sube tu puja automática: pujas ya lo mínimo y el sistema sigue por ti hasta `max`. */
  // ───────────────────────── Subastas por tiempo (sin transmisión) ─────────────────────────
  const TIMED_HOURS = [1, 6, 24, 72, 168];
  const isTimed = (a) => !!db.get("SELECT 1 FROM shows WHERE id = ? AND status = 'store'", a.show_id);
  /** "Tienda de subastas" del vendedor: un contenedor interno que nunca se muestra como show. */
  function storeShow(sellerId) {
    const s = db.get("SELECT * FROM shows WHERE seller_id = ? AND status = 'store' LIMIT 1", sellerId);
    if (s) return s;
    const u = mustUser(sellerId);
    const id = db.insert(
      `INSERT INTO shows (seller_id, title, description, category, scheduled_at, shipping_cost, shipping_note, pickup_location, status, created_at)
       VALUES (?, ?, '', 'Otros', ?, ?, 'Envío nacional', ?, 'store', ?)`,
      sellerId, `Subastas de @${u.username}`, now(), u.shipping_cost, u.pickup_location || '', now(),
    );
    return db.get('SELECT * FROM shows WHERE id = ?', id);
  }

  /** Pone una publicación en subasta de 1 hora a 7 días; termina sola y cobra al ganador como cualquier subasta. */
  function startTimedAuction(sellerId, listingId, { startBid, hours = 24, reserve, buyNow } = {}) {
    assertSellerReady(sellerId);
    const h = Number(hours);
    if (!TIMED_HOURS.includes(h)) fail(400, 'Duración inválida (1 h, 6 h, 1, 3 o 7 días)');
    const out = db.tx(() => {
      const l = db.get('SELECT * FROM listings WHERE id = ?', Number(listingId));
      if (!l || l.seller_id !== sellerId) fail(404, 'Publicación no encontrada');
      if (l.status !== 'available' || l.quantity < 1) fail(400, 'La publicación no está disponible');
      if (db.get("SELECT 1 FROM auctions WHERE listing_id = ? AND status = 'running'", l.id)) fail(409, 'Ese artículo ya está en subasta');
      if (db.get("SELECT COUNT(*) n FROM auctions a JOIN shows s ON s.id = a.show_id WHERE a.seller_id = ? AND a.status = 'running' AND s.status = 'store'", sellerId).n >= 50) {
        fail(429, 'Máximo 50 subastas por tiempo activas a la vez');
      }
      const start = startBid !== undefined && startBid !== null ? cents(startBid, 'Puja inicial', { min: 100 }) : l.start_bid;
      const res = reserve ? cents(reserve, 'Precio de reserva', { min: 100 }) : null;
      if (res !== null && res <= start) fail(400, 'El precio de reserva debe ser mayor que la puja inicial');
      const bn = buyNow ? cents(buyNow, 'Precio de Cómpralo ya', { min: 100 }) : null;
      if (bn !== null && bn <= Math.max(start, res || 0)) fail(400, 'El precio de Cómpralo ya debe ser mayor que la puja inicial y la reserva');
      const show = storeShow(sellerId);
      const id = db.insert(
        `INSERT INTO auctions (show_id, listing_id, seller_id, start_bid, sudden_death, duration, ends_at, created_at, reserve_price, buy_now_price)
         VALUES (?, ?, ?, ?, 0, ?, ?, ?, ?, ?)`,
        show.id, l.id, sellerId, start, h * 3600, now() + h * 3600 * 1000, now(), res, bn,
      );
      db.run("UPDATE listings SET status = 'in_auction' WHERE id = ?", l.id);
      return db.get('SELECT * FROM auctions WHERE id = ?', id);
    });
    schedule(out);
    audit(sellerId, 'timed_auction', `#${out.id} (${h} h)`);
    // Aviso a quien tenga el artículo en favoritos
    const l = db.get('SELECT title FROM listings WHERE id = ?', out.listing_id);
    for (const f of db.all('SELECT user_id FROM favorites WHERE listing_id = ? AND user_id != ? LIMIT 500', out.listing_id, sellerId)) {
      notify(f.user_id, `⏳ "${l.title}" que guardaste entró a subasta desde ${money(out.start_bid)}.`, `#/p/${out.listing_id}`);
    }
    return auctionOut(out);
  }

  /** "Cómpralo ya": cierra la subasta al instante a ese precio, mientras nadie haya pujado. */
  function buyNowAuction(userId, auctionId, meta = {}) {
    db.tx(() => {
      const a = db.get('SELECT * FROM auctions WHERE id = ?', Number(auctionId));
      if (!a) fail(404, 'Subasta no encontrada');
      if (a.status !== 'running' || now() >= a.ends_at) fail(400, 'La subasta ya cerró');
      if (!a.buy_now_price) fail(400, 'Esta subasta no tiene Cómpralo ya');
      if (a.bid_count) fail(409, 'Ya hay pujas: Cómpralo ya dejó de estar disponible');
      if (a.seller_id === userId) fail(400, 'No puedes comprar tu propia subasta');
      assertNotBanned(a.seller_id, userId);
      assertCanBuy(userId);
      if (cardToBid) assertCardReady(userId);
      assertBuyerLimit(userId, a.buy_now_price, { exceptAuction: a.id });
      placeBidRow(a, userId, a.buy_now_price, { ip: meta.ip || null });
    });
    audit(userId, 'auction_buy_now', `#${auctionId}`);
    return finishAuction(Number(auctionId), { force: true });
  }

  /** Subastas por tiempo que terminan pronto (para Explorar y el perfil del vendedor). */
  function endingSoon({ sellerId, category, limit = 12 } = {}) {
    const where = ["a.status = 'running'", "s.status = 'store'", 'a.ends_at > ?'];
    const args = [now()];
    if (sellerId) { where.push('a.seller_id = ?'); args.push(Number(sellerId)); }
    if (category) { where.push('l.category = ?'); args.push(String(category)); }
    return db.all(
      `SELECT a.* FROM auctions a JOIN shows s ON s.id = a.show_id JOIN listings l ON l.id = a.listing_id JOIN users u ON u.id = a.seller_id
       WHERE ${where.join(' AND ')} AND u.suspended_at IS NULL ORDER BY a.ends_at LIMIT ?`, ...args, Math.min(50, Number(limit) || 12),
    ).map((a) => ({ ...auctionOut(a), seller: publicUser(userById(a.seller_id)) }));
  }

  function setAutoBid(userId, auctionId, { max } = {}, meta = {}) {
    const r = db.tx(() => {
      let a = db.get('SELECT * FROM auctions WHERE id = ?', Number(auctionId)) || fail(404, 'Subasta no encontrada');
      if (a.status !== 'running' || now() >= a.ends_at) fail(400, 'La subasta ya cerró');
      if (a.seller_id === userId) fail(400, 'No puedes pujar en tu propia subasta');
      assertNotBanned(a.seller_id, userId);
      assertCanBuy(userId);
      if (cardToBid) assertCardReady(userId);
      const value = cents(max, 'Puja máxima', { min: 100 });
      const leading = a.leader_id === userId;
      const floor = leading ? a.current_bid + bidIncrement(a.current_bid) : minNextBid(a);
      if (value < floor) fail(400, `Tu máximo debe ser de al menos $${(floor / 100).toFixed(2)}`);
      assertBuyerLimit(userId, value, { exceptAuction: a.id });
      db.run(
        `INSERT INTO auto_bids (auction_id, user_id, max_amount, created_at, updated_at) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(auction_id, user_id) DO UPDATE SET max_amount = excluded.max_amount, updated_at = excluded.updated_at`,
        a.id, userId, value, now(), now(),
      );
      const prevLeader = a.leader_id;
      if (!leading) a = placeBidRow(a, userId, minNextBid(a), { ip: meta.ip || null, auto: true });
      const exhausted = resolveProxies(a.id);
      return { prevLeader, auction: db.get('SELECT * FROM auctions WHERE id = ?', a.id), exhausted };
    });
    if (meta.ip) checkShillBid(r.auction, userId, meta.ip);
    const payload = afterBids(r.auction, r.prevLeader, r.exhausted, userId);
    return { auction: payload, autoBid: autoBidOut(r.auction.id, userId) };
  }

  function cancelAutoBid(userId, auctionId) {
    db.run('DELETE FROM auto_bids WHERE auction_id = ? AND user_id = ?', Number(auctionId), userId);
    return { ok: true };
  }

  function bid(userId, auctionId, amount, meta = {}) {
    const result = db.tx(() => {
      const a = db.get('SELECT * FROM auctions WHERE id = ?', Number(auctionId));
      if (!a) fail(404, 'Subasta no encontrada');
      // En un live muchos tocan "Pujar" al mismo tiempo: el que llega tarde recibe la subasta vigente
      // para que su pantalla se ponga al día al instante y pueda volver a pujar con un toque.
      if (a.status !== 'running' || now() >= a.ends_at) fail(400, 'La subasta ya cerró', 'auction_closed', { auction: auctionOut(a) });
      if (a.seller_id === userId) fail(400, 'No puedes pujar en tu propia subasta');
      assertNotBanned(a.seller_id, userId);
      assertCanBuy(userId);
      if (a.leader_id === userId) fail(400, 'Ya vas ganando esta subasta', 'already_leading', { auction: auctionOut(a) });
      if (cardToBid) assertCardReady(userId);
      const min = minNextBid(a);
      const value = amount === undefined || amount === null ? min : cents(amount, 'Puja');
      if (value < min) fail(400, `Alguien pujó primero: la puja mínima ahora es $${(min / 100).toFixed(2)}`, 'bid_too_low', { auction: auctionOut(a) });
      assertBuyerLimit(userId, value, { exceptAuction: a.id });
      placeBidRow(a, userId, value, { ip: meta.ip || null });
      // Las pujas automáticas de los demás responden al instante.
      const exhausted = resolveProxies(a.id);
      return { prevLeader: a.leader_id, auction: db.get('SELECT * FROM auctions WHERE id = ?', a.id), exhausted };
    });
    const { auction, prevLeader, exhausted } = result;
    if (meta.ip) checkShillBid(auction, userId, meta.ip);
    if (auction.leader_id !== userId) hub.toUser(userId, { type: 'outbid', auctionId: auction.id, showId: auction.show_id, title: '', amount: auction.current_bid });
    return afterBids(auction, prevLeader, exhausted, userId);
  }

  /**
   * Antifraude: una puja desde una IP que el vendedor usa para entrar podría ser el vendedor inflando
   * su propia subasta con otra cuenta. No se bloquea (redes compartidas y datos móviles comparten IP),
   * pero la subasta se marca y administración recibe el aviso para revisarla.
   */
  function checkShillBid(a, bidderId, ip) {
    if (a.flagged) return;
    const sellerIp = db.get("SELECT 1 FROM audit_log WHERE user_id = ? AND action IN ('login','register') AND ip = ? LIMIT 1", a.seller_id, ip);
    if (!sellerIp) return;
    db.run('UPDATE auctions SET flagged = 1 WHERE id = ?', a.id);
    const bidder = userById(bidderId);
    const seller = userById(a.seller_id);
    audit(bidderId, 'shill_suspect', `subasta #${a.id} de @${seller.username}: misma IP que el vendedor (${ip})`, ip);
    notifyAdmins(`🕵️ Posible puja del propio vendedor: @${bidder.username} pujó en la subasta de @${seller.username} desde la misma IP. Revísalo.`, '#/admin?tab=seguridad');
  }

  function finishAuction(auctionId, { force = false } = {}) {
    const done = db.tx(() => {
      const a = db.get('SELECT * FROM auctions WHERE id = ?', Number(auctionId));
      if (!a || a.status !== 'running') return null;
      if (!force && now() < a.ends_at) { schedule(a); return null; }
      const l = db.get('SELECT * FROM listings WHERE id = ?', a.listing_id);
      if (a.leader_id && a.reserve_price && a.current_bid < a.reserve_price) {
        db.run("UPDATE auctions SET status = 'unsold', ends_at = MIN(ends_at, ?) WHERE id = ?", now(), a.id);
        db.run("UPDATE listings SET status = 'available' WHERE id = ? AND status = 'in_auction'", l.id);
        return { a: db.get('SELECT * FROM auctions WHERE id = ?', a.id), orderId: null, l, reserveMissed: true };
      }
      if (a.leader_id) {
        db.run("UPDATE auctions SET status = 'sold', ends_at = MIN(ends_at, ?) WHERE id = ?", now(), a.id);
        const qty = l.quantity - 1;
        db.run('UPDATE listings SET quantity = ?, status = ? WHERE id = ?', qty, qty > 0 ? 'available' : 'sold', l.id);
        const orderId = createOrder({
          buyerId: a.leader_id, sellerId: a.seller_id, showId: a.show_id, listing: l, price: a.current_bid, quantity: 1, source: 'auction',
        });
        db.run('UPDATE orders SET auction_id = ? WHERE id = ?', a.id, orderId);
        return { a: db.get('SELECT * FROM auctions WHERE id = ?', a.id), orderId, l };
      }
      db.run("UPDATE auctions SET status = 'unsold', ends_at = MIN(ends_at, ?) WHERE id = ?", now(), a.id);
      db.run("UPDATE listings SET status = 'available' WHERE id = ? AND status = 'in_auction'", l.id);
      return { a: db.get('SELECT * FROM auctions WHERE id = ?', a.id), orderId: null, l };
    });
    if (!done) return null;
    try { settleQueue(done.a.show_id, done.a.listing_id, done.orderId ? 'sold' : 'unsold'); } catch (e) { console.error('Cola del show', e); }
    db.run('DELETE FROM auto_bids WHERE auction_id = ?', done.a.id);
    clearTimeout(timers.get(done.a.id));
    timers.delete(done.a.id);
    const payload = auctionOut(done.a);
    hub.toShow(done.a.show_id, { type: 'auction', auction: payload });
    const timed = isTimed(done.a);
    if (done.orderId) {
      const winner = userById(done.a.leader_id);
      if (!timed) systemChat(done.a.show_id, `🏆 @${winner.username} ganó "${done.l.title}" por $${(done.a.current_bid / 100).toFixed(2)}`);
      notify(done.a.seller_id, `Vendiste "${done.l.title}" a @${winner.username}`, '#/tienda/ventas');
      if (winner.card_pm) {
        // Cobro automático a la tarjeta guardada (fuera de la transacción y sin frenar la subasta).
        setImmediate(() => autoCharge(done.orderId).catch((e) => console.error('Cobro automático', done.orderId, e && e.message)));
      } else {
        notify(winner.id, `¡Ganaste "${done.l.title}"! Completa tu pago.`, '#/pedidos');
      }
    } else if (done.reserveMissed) {
      const top = userById(done.a.leader_id);
      notify(done.a.seller_id, `⏳ "${done.l.title}" no alcanzó tu precio de reserva. La mejor puja fue ${money(done.a.current_bid)} de @${top.username}: puedes escribirle o volver a subastarlo.`, `#/p/${done.l.id}`);
      notify(top.id, `La subasta de "${done.l.title}" terminó sin alcanzar el precio de reserva del vendedor, así que no se vendió. No se te cobró nada.`, `#/p/${done.l.id}`);
    } else if (timed) {
      notify(done.a.seller_id, `⏳ La subasta de "${done.l.title}" terminó sin pujas. Puedes volver a subastarlo o dejarlo a precio fijo.`, `#/p/${done.l.id}`);
    } else {
      systemChat(done.a.show_id, `"${done.l.title}" quedó sin pujas.`);
    }
    return payload;
  }

  // ───────────────────────── Reacciones en vivo ─────────────────────────
  const reactRate = new Map();
  function react(userId, showId, emoji) {
    const s = mustShow(showId);
    if (s.status !== 'live') fail(400, 'La transmisión no está en vivo');
    if (!REACTIONS.includes(emoji)) fail(400, 'Reacción inválida');
    const r = reactRate.get(userId) || { n: 0, t: 0 };
    if (now() - r.t > 1000) { r.n = 0; r.t = now(); }
    if (++r.n > 6) fail(429, 'Más despacio 🙂');
    reactRate.set(userId, r);
    // Con cientos de espectadores, mandar cada corazón por separado satura el canal:
    // se juntan durante 250 ms y sale un solo mensaje con el conteo por emoji.
    let batch = reactBatches.get(s.id);
    if (!batch) {
      batch = {};
      reactBatches.set(s.id, batch);
      const t = setTimeout(() => { reactBatches.delete(s.id); hub.toShow(s.id, { type: 'reactions', counts: batch }); }, 250);
      if (t.unref) t.unref();
    }
    batch[emoji] = (batch[emoji] || 0) + 1;
    return { ok: true };
  }
  const reactBatches = new Map();

  // ───────────────────────── Ofertas relámpago ─────────────────────────
  const flashTimers = new Map();
  function flashOut(f) {
    if (!f) return null;
    const l = db.get('SELECT * FROM listings WHERE id = ?', f.listing_id);
    return {
      id: f.id, showId: f.show_id, listingId: f.listing_id, title: l ? l.title : '', image: l ? l.image : null,
      price: f.price, originalPrice: l ? l.price : f.price, quantity: f.quantity, sold: f.sold, left: f.quantity - f.sold,
      endsAt: f.ends_at, status: f.status, serverNow: now(),
    };
  }
  function scheduleFlash(f) {
    clearTimeout(flashTimers.get(f.id));
    const t = setTimeout(() => endFlash(f.id), Math.max(0, f.ends_at - now()) + 30);
    if (t.unref) t.unref();
    flashTimers.set(f.id, t);
  }
  function endFlash(id) {
    const r = db.run("UPDATE flash_sales SET status = 'ended' WHERE id = ? AND status = 'active'", id);
    clearTimeout(flashTimers.get(id));
    flashTimers.delete(id);
    if (r.changes) {
      const f = db.get('SELECT * FROM flash_sales WHERE id = ?', id);
      hub.toShow(f.show_id, { type: 'flash', flash: flashOut(f) });
    }
  }
  function startFlash(sellerId, showId, { listingId, price, duration = 60, quantity = 1 } = {}) {
    const s = ownShow(sellerId, showId);
    if (s.status !== 'live') fail(400, 'Inicia la transmisión antes de lanzar una oferta');
    assertSellerReady(sellerId);
    const f = db.tx(() => {
      if (db.get("SELECT 1 FROM flash_sales WHERE show_id = ? AND status = 'active'", s.id)) fail(409, 'Ya hay una oferta relámpago activa');
      const l = db.get('SELECT * FROM listings WHERE id = ?', Number(listingId));
      if (!l || l.seller_id !== sellerId || l.status !== 'available') fail(400, 'Publicación no disponible');
      const qty = intIn(quantity, 1, 1000, 'Unidades');
      if (qty > l.quantity) fail(400, `Solo tienes ${l.quantity} en inventario`);
      const p = cents(price, 'Precio de oferta', { min: 100 });
      const dur = intIn(duration, 10, 600, 'Duración (segundos)');
      const id = db.insert(
        'INSERT INTO flash_sales (show_id, listing_id, seller_id, price, quantity, ends_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        s.id, l.id, sellerId, p, qty, now() + dur * 1000, now(),
      );
      return db.get('SELECT * FROM flash_sales WHERE id = ?', id);
    });
    scheduleFlash(f);
    const out = flashOut(f);
    hub.toShow(s.id, { type: 'flash', flash: out });
    systemChat(s.id, `⚡ ¡Oferta relámpago! ${out.title} a $${(out.price / 100).toFixed(2)} · ${out.quantity} disponibles`);
    return out;
  }
  function buyFlash(userId, flashId) {
    const res = db.tx(() => {
      const f = db.get('SELECT * FROM flash_sales WHERE id = ?', Number(flashId)) || fail(404, 'Oferta no encontrada');
      if (f.status !== 'active' || now() >= f.ends_at) fail(400, 'La oferta ya terminó');
      if (f.sold >= f.quantity) fail(400, 'Se agotó la oferta');
      if (f.seller_id === userId) fail(400, 'No puedes comprar tu propia oferta');
      assertCanBuy(userId);
      assertNotBanned(f.seller_id, userId);
      assertBuyerLimit(userId, f.price);
      const l = db.get('SELECT * FROM listings WHERE id = ?', f.listing_id);
      if (!l || l.quantity < 1) fail(400, 'Se agotó la oferta');
      const left = l.quantity - 1;
      db.run('UPDATE listings SET quantity = ?, status = ? WHERE id = ?', left, left > 0 ? l.status : 'sold', l.id);
      db.run('UPDATE flash_sales SET sold = sold + 1 WHERE id = ?', f.id);
      const oid = createOrder({ buyerId: userId, sellerId: f.seller_id, showId: f.show_id, listing: l, price: f.price, quantity: 1, source: 'buy_now' });
      return { f: db.get('SELECT * FROM flash_sales WHERE id = ?', f.id), order: db.get('SELECT * FROM orders WHERE id = ?', oid) };
    });
    const buyer = userById(userId);
    if (res.f.sold >= res.f.quantity) endFlash(res.f.id);
    else hub.toShow(res.f.show_id, { type: 'flash', flash: flashOut(res.f) });
    systemChat(res.f.show_id, `⚡ @${buyer.username} aprovechó la oferta relámpago`);
    notify(res.f.seller_id, `⚡ @${buyer.username} compró "${res.order.title}" en oferta relámpago`, '#/tienda/ventas');
    return orderOut(res.order);
  }

  function resumeAuctions() {
    for (const f of db.all("SELECT * FROM flash_sales WHERE status = 'active'")) scheduleFlash(f);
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
    assertNotBanned(g.seller_id, userId);
    if (mustUser(userId).suspended_at) fail(403, 'Tu cuenta está suspendida');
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
      image: data.images !== undefined ? (Array.isArray(data.images) && data.images.length ? imagePath(data.images[0], 'Imagen') : null)
        : data.image !== undefined ? imagePath(data.image, 'Imagen') : base.image,
      images: data.images !== undefined ? (() => {
        if (!Array.isArray(data.images)) fail(400, 'Fotos inválidas');
        if (data.images.length > 6) fail(400, 'Máximo 6 fotos por publicación');
        return JSON.stringify(data.images.map((x) => imagePath(x, 'Imagen')));
      })() : data.image !== undefined ? (data.image ? JSON.stringify([imagePath(data.image, 'Imagen')]) : null) : base.images ?? null,
      price,
      startBid,
      allowBuyNow: data.allowBuyNow !== undefined ? (data.allowBuyNow ? 1 : 0) : base.allow_buy_now ?? 1,
      quantity: data.quantity !== undefined ? intIn(data.quantity, 0, 10000, 'Cantidad') : base.quantity ?? 1,
    };
  }

  function createListing(sellerId, data) {
    assertIsSeller(sellerId);
    const v = listingInput({ description: '', image: null, ...data });
    if (v.quantity < 1) fail(400, 'Cantidad: al menos 1');
    const id = db.insert(
      `INSERT INTO listings (seller_id, title, description, category, condition, image, images, price, start_bid, allow_buy_now, quantity, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      sellerId, v.title, v.description, v.category, v.condition, v.image, v.images, v.price, v.startBid, v.allowBuyNow, v.quantity, now(),
    );
    const created = db.get('SELECT * FROM listings WHERE id = ?', id);
    if (created.allow_buy_now) setImmediate(() => { try { matchSavedSearches(created); } catch (e) { console.error('Búsquedas guardadas', e); } });
    return listingOut(created);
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
      `UPDATE listings SET title = ?, description = ?, category = ?, condition = ?, image = ?, images = ?, price = ?, start_bid = ?,
       allow_buy_now = ?, quantity = ?, status = ? WHERE id = ?`,
      v.title, v.description, v.category, v.condition, v.image, v.images, v.price, v.startBid, v.allowBuyNow, v.quantity, status, l.id,
    );
    // Bajó de precio: aviso a quienes lo guardaron en favoritos (máx. una vez por día por artículo).
    if (status === 'available' && v.allowBuyNow && v.price < l.price) {
      const pct = Math.round((1 - v.price / l.price) * 100);
      const recent = db.get("SELECT 1 FROM notifications WHERE link = ? AND body LIKE '📉%' AND created_at > ? LIMIT 1", `#/p/${l.id}`, now() - DAY);
      if (pct >= 1 && !recent) {
        for (const f of db.all('SELECT user_id FROM favorites WHERE listing_id = ? AND user_id != ? LIMIT 500', l.id, sellerId)) {
          notify(f.user_id, `📉 "${v.title}" bajó ${pct}%: ahora $${(v.price / 100).toLocaleString('es-MX', { minimumFractionDigits: 2 })}. ¡Corre antes de que se agote!`, `#/p/${l.id}`);
        }
      }
    }
    return listingOut(db.get('SELECT * FROM listings WHERE id = ?', l.id));
  }

  /**
   * Acciones en lote sobre publicaciones propias: archivar, restaurar o cambiar el precio en %.
   * Lo que no es tuyo, no existe o está en subasta se omite (no revela si existe).
   * El cambio de precio pasa por updateListing, así avisa a favoritos si bajó.
   */
  function bulkListings(sellerId, { ids, action, pct } = {}) {
    assertIsSeller(sellerId);
    if (!Array.isArray(ids) || !ids.length || ids.length > 100) fail(400, 'Selecciona de 1 a 100 publicaciones');
    const list = [...new Set(ids.map(Number))];
    if (list.some((x) => !Number.isInteger(x) || x <= 0)) fail(400, 'Publicaciones inválidas');
    if (!['archive', 'restore', 'price'].includes(action)) fail(400, 'Acción inválida');
    const p = action === 'price' ? Number(pct) : 0;
    if (action === 'price' && (!Number.isInteger(p) || p === 0 || p < -90 || p > 200)) fail(400, 'El cambio de precio debe ser de -90% a +200%');
    let done = 0;
    db.tx(() => {
      for (const id of list) {
        const l = db.get('SELECT * FROM listings WHERE id = ? AND seller_id = ?', id, sellerId);
        if (!l || l.status === 'in_auction') continue;
        if (action === 'archive') {
          if (l.status === 'archived') continue;
          db.run("UPDATE listings SET status = 'archived' WHERE id = ?", l.id);
        } else if (action === 'restore') {
          if (l.status !== 'archived') continue;
          db.run('UPDATE listings SET status = ? WHERE id = ?', l.quantity > 0 ? 'available' : 'sold', l.id);
        } else {
          // Redondeado al peso; nunca menos de $1.
          const price = Math.max(100, Math.round((l.price * (100 + p)) / 100 / 100) * 100);
          if (price === l.price) continue;
          updateListing(sellerId, l.id, { price });
        }
        done++;
      }
    });
    if (done) audit(sellerId, 'listings_bulk', `${action}${action === 'price' ? ` ${p}%` : ''} · ${done}`);
    return { done, skipped: list.length - done };
  }

  function archiveListing(sellerId, id) {
    const l = ownListing(sellerId, id);
    if (l.status === 'in_auction') fail(409, 'No puedes archivar mientras está en subasta');
    db.run("UPDATE listings SET status = 'archived' WHERE id = ?", l.id);
    return { ok: true };
  }

  function getListing(id, viewerId, { viewKey } = {}) {
    const l = db.get('SELECT * FROM listings WHERE id = ?', Number(id)) || fail(404, 'Publicación no encontrada');
    if (viewerId !== l.seller_id) {
      const k = `${l.id}:${viewerId || viewKey || 'anon'}`;
      const last = viewSeen.get(k);
      if (!last || now() - last > 30 * 60000) {
        viewSeen.set(k, now());
        if (viewSeen.size > 50000) viewSeen.clear();
        db.run('UPDATE listings SET views = views + 1 WHERE id = ?', l.id);
      }
    }
    const seller = userById(l.seller_id);
    const live = db.get("SELECT id, title FROM shows WHERE seller_id = ? AND status = 'live' LIMIT 1", l.seller_id);
    return {
      listing: listingOut(l),
      seller: publicUser(seller),
      sellerStats: sellerStats(seller.id),
      sellerBadges: badgesOf(seller.id),
      shippingCost: seller.shipping_cost,
      freeShippingMin: seller.free_ship_min || null,
      pickupLocation: seller.pickup_location,
      auction: (() => {
        const a = db.get("SELECT * FROM auctions WHERE listing_id = ? AND status = 'running' ORDER BY id DESC LIMIT 1", l.id);
        return a ? { ...auctionOut(a), timed: isTimed(a) } : null;
      })(),
      myAutoBid: (() => {
        const a = viewerId && db.get("SELECT id FROM auctions WHERE listing_id = ? AND status = 'running' LIMIT 1", l.id);
        return a ? autoBidOut(a.id, viewerId) : null;
      })(),
      myOffer: viewerId ? offerOut(db.get("SELECT * FROM offers WHERE listing_id = ? AND buyer_id = ? AND status IN ('pending','countered') AND expires_at > ? ORDER BY id DESC LIMIT 1", l.id, viewerId, now())) : null,
      pendingOffers: viewerId === l.seller_id ? db.get("SELECT COUNT(*) n FROM offers WHERE listing_id = ? AND status = 'pending' AND expires_at > ?", l.id, now()).n : 0,
      liveShow: live ? { id: live.id, title: live.title } : null,
      favorited: viewerId ? !!db.get('SELECT 1 FROM favorites WHERE user_id = ? AND listing_id = ?', viewerId, l.id) : false,
      favorites: db.get('SELECT COUNT(*) n FROM favorites WHERE listing_id = ?', l.id).n,
    };
  }

  // ───────────────────────── Favoritos ─────────────────────────
  function setFavorite(userId, listingId, on = true) {
    const l = db.get('SELECT id FROM listings WHERE id = ?', Number(listingId)) || fail(404, 'Publicación no encontrada');
    if (on) {
      if (db.get('SELECT COUNT(*) n FROM favorites WHERE user_id = ?', userId).n >= 500) fail(400, 'Tienes demasiados favoritos');
      db.run('INSERT OR IGNORE INTO favorites (user_id, listing_id, created_at) VALUES (?, ?, ?)', userId, l.id, now());
    } else db.run('DELETE FROM favorites WHERE user_id = ? AND listing_id = ?', userId, l.id);
    return { favorited: !!on, favorites: db.get('SELECT COUNT(*) n FROM favorites WHERE listing_id = ?', l.id).n };
  }
  function listFavorites(userId) {
    return db.all(
      `SELECT l.* FROM favorites f JOIN listings l ON l.id = f.listing_id WHERE f.user_id = ? AND l.status != 'archived' ORDER BY f.created_at DESC LIMIT 200`, userId,
    ).map(listingOut);
  }

  // Lo público solo muestra tiendas activas: un vendedor suspendido o borrado desaparece del catálogo.
  const ACTIVE_SELLER = 'seller_id IN (SELECT id FROM users WHERE suspended_at IS NULL AND deleted_at IS NULL)';
  function listListings({ category, q, sellerId, mine, status, ids } = {}) {
    const where = [];
    const params = [];
    if (ids) {
      // "Vistos recientemente": hasta 20 ids, solo publicaciones disponibles, en el orden pedido.
      const list = [...new Set(String(ids).split(',').map(Number).filter((n) => Number.isInteger(n) && n > 0))].slice(0, 20);
      if (!list.length) return [];
      const rows = db.all(`SELECT * FROM listings WHERE status = 'available' AND ${ACTIVE_SELLER} AND id IN (${list.map(() => '?').join(',')})`, ...list);
      const byId = new Map(rows.map((r) => [r.id, r]));
      return list.map((id) => byId.get(id)).filter(Boolean).map(listingOut);
    }
    if (mine) {
      where.push('seller_id = ?');
      params.push(mine);
      if (status) { where.push('status = ?'); params.push(String(status)); } else where.push("status != 'archived'");
    } else {
      where.push("status = 'available'", 'allow_buy_now = 1', ACTIVE_SELLER);
      if (sellerId) { where.push('seller_id = ?'); params.push(Number(sellerId)); }
    }
    if (category) { where.push('category = ?'); params.push(String(category)); }
    if (q) { const w = wordsWhere(q, ['title', 'description', 'category', 'condition']); where.push(w.sql); params.push(...w.params); }
    return db.all(`SELECT * FROM listings WHERE ${where.join(' AND ')} ORDER BY id DESC LIMIT 200`, ...params).map(listingOut);
  }

  function buyNow(userId, listingId, { quantity = 1, showId } = {}) {
    const order = db.tx(() => {
      const l = db.get('SELECT * FROM listings WHERE id = ?', Number(listingId)) || fail(404, 'Publicación no encontrada');
      if (l.seller_id === userId) fail(400, 'No puedes comprar tu propia publicación');
      assertCanBuy(userId);
      assertNotBanned(l.seller_id, userId);
      assertSellerReady(l.seller_id, { asBuyer: true });
      if (l.status !== 'available' || !l.allow_buy_now) fail(400, 'No está disponible para compra directa');
      const qty = intIn(quantity, 1, 100, 'Cantidad');
      if (qty > l.quantity) fail(400, `Solo quedan ${l.quantity}`);
      assertBuyerLimit(userId, l.price * qty);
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

  /** Comisión vigente del vendedor: la especial de fundador mientras dure, si no la general. */
  function sellerRate(sellerId) {
    const u = userById(sellerId);
    if (u && u.fee_bps != null && u.fee_until && u.fee_until > now()) return u.fee_bps / 10000;
    return commissionRate;
  }

  // ───────────────────────── Pedidos ─────────────────────────
  function createOrder({ buyerId, sellerId, showId, listing, price, quantity, source }) {
    const subtotal = price * quantity;
    // Como Palmstreet: sin comisión en ventas a compradores que el vendedor trajo con su enlace.
    const referred = referralZeroFee && (userById(buyerId) || {}).referred_by === sellerId;
    const commission = referred ? 0 : commissionFor(subtotal, sellerRate(sellerId));
    // "Tu bolsa" del comprador en el live se actualiza sola (después de que la transacción termine).
    if (showId) setImmediate(() => hub.toUser(buyerId, { type: 'bag', showId: Number(showId) }));
    return db.insert(
      `INSERT INTO orders (buyer_id, seller_id, show_id, listing_id, title, image, source, price, quantity, commission, seller_net, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      buyerId, sellerId, showId || null, listing.id || null, listing.title, listing.image || null, source, price, quantity,
      commission, subtotal - commission, now(),
    );
  }

  const mustOrder = (id) => db.get('SELECT * FROM orders WHERE id = ?', Number(id)) || fail(404, 'Pedido no encontrado');

  const buyerOut = (o) => ({ ...orderOut(o), pickupCode: o.status === 'paid' ? o.pickup_code || null : null });
  /** Grupos de "Mis pedidos". Los que piden acción (pagar) se devuelven completos; el historial va por páginas. */
  const BUYER_GROUPS = {
    pay: ['pending_payment'], active: ['paid', 'shipped'], done: ['delivered'], cancelled: ['cancelled'],
  };
  const pageArgs = (opts, def) => ({
    before: Number.isInteger(Number(opts.before)) && Number(opts.before) > 0 ? Number(opts.before) : null,
    limit: Math.min(100, Math.max(1, Number(opts.limit) || def)),
  });

  function buyerOrders(userId, opts) {
    if (!opts) return db.all('SELECT * FROM orders WHERE buyer_id = ? ORDER BY id DESC LIMIT 300', userId).map(buyerOut);
    const st = BUYER_GROUPS[opts.group];
    if (!st) fail(400, 'Grupo inválido');
    const counts = {};
    for (const r of db.all('SELECT status, COUNT(*) AS n FROM orders WHERE buyer_id = ? GROUP BY status', userId)) {
      for (const [g, list] of Object.entries(BUYER_GROUPS)) if (list.includes(r.status)) counts[g] = (counts[g] || 0) + r.n;
    }
    const { before, limit } = opts.group === 'pay' ? { before: null, limit: 300 } : pageArgs(opts, 30);
    const rows = db.all(
      `SELECT * FROM orders WHERE buyer_id = ? AND status IN (${st.map(() => '?').join(',')}) ${before ? 'AND id < ?' : ''} ORDER BY id DESC LIMIT ?`,
      userId, ...st, ...(before ? [before] : []), limit + 1,
    );
    return { items: rows.slice(0, limit).map(buyerOut), more: rows.length > limit, counts };
  }

  function sellerOrders(sellerId, status, opts) {
    const allowed = ['pending_payment', 'paid', 'shipped', 'delivered', 'cancelled'];
    if (status && !allowed.includes(status)) fail(400, 'Estado inválido');
    if (!opts) {
      return db.all(
        `SELECT * FROM orders WHERE seller_id = ? ${status ? 'AND status = ?' : ''} ORDER BY id DESC LIMIT 500`,
        ...(status ? [sellerId, status] : [sellerId]),
      ).map(orderOut);
    }
    // "Por preparar" se agrupa en paquetes, así que va completo; el resto, por páginas.
    const { before, limit } = status === 'paid' ? { before: null, limit: 500 } : pageArgs(opts, 30);
    const rows = db.all(
      `SELECT * FROM orders WHERE seller_id = ? ${status ? 'AND status = ?' : ''} ${before ? 'AND id < ?' : ''} ORDER BY id DESC LIMIT ?`,
      sellerId, ...(status ? [status] : []), ...(before ? [before] : []), limit + 1,
    );
    const counts = Object.fromEntries(db.all('SELECT status, COUNT(*) AS n FROM orders WHERE seller_id = ? GROUP BY status', sellerId).map((r) => [r.status, r.n]));
    return { items: rows.slice(0, limit).map(orderOut), more: rows.length > limit, counts };
  }

  // ───────────────────────── Pagos (Stripe Checkout) ─────────────────────────
  const mustPayment = (id) => db.get('SELECT * FROM payments WHERE id = ?', Number(id)) || fail(404, 'Pago no encontrado');
  const paymentOut = (p) => p && { id: p.id, status: p.status, amount: p.amount, provider: p.provider, createdAt: p.created_at, paidAt: p.paid_at };

  /** Libera los pedidos de un pago que no se completó para que puedan pagarse de nuevo. */
  function releasePayment(paymentId, status) {
    db.tx(() => {
      const r = db.run("UPDATE payments SET status = ? WHERE id = ? AND status IN ('open','processing')", status, paymentId);
      if (r.changes) db.run("UPDATE orders SET payment_id = NULL WHERE payment_id = ? AND status = 'pending_payment'", paymentId);
    });
  }

  /**
   * Consulta a Stripe el estado real de un pago abierto y lo aplica. Se usa al volver
   * de Checkout (por si el webhook aún no llega) y antes de reemplazar un pago abierto.
   */
  async function reconcile(p) {
    if (!p.session_id || !['open', 'processing'].includes(p.status)) return mustPayment(p.id);
    const s = await payments.retrieveCheckout(p.session_id);
    if (s.paymentStatus === 'paid') {
      completePayment(p.id, { amountTotal: s.amountTotal, currency: s.currency, paymentIntent: s.paymentIntent, chargeId: s.chargeId });
    } else if (s.status === 'expired') {
      releasePayment(p.id, 'expired');
    } else if (s.status === 'complete') {
      db.run("UPDATE payments SET status = 'processing', payment_intent = COALESCE(?, payment_intent) WHERE id = ? AND status = 'open'", s.paymentIntent, p.id);
    }
    return mustPayment(p.id);
  }

  /**
   * Inicia el pago de uno o varios pedidos. El envío se cobra una sola vez por
   * vendedor y transmisión: si ya pagaste envío en ese show, lo demás va combinado.
   * Con Stripe devuelve { client_secret } para montar el formulario de pago integrado.
   */
  /** Crea el registro de pago (con envío combinado) y aparta los pedidos. Debe llamarse dentro de db.tx. */
  function preparePayment(userId, ids, fulfillment, addr) {
    const charged = new Set();
    const rows = ids.map((id) => {
      const o = mustOrder(id);
      if (o.buyer_id !== userId) fail(403, 'Ese pedido no es tuyo');
      if (o.status !== 'pending_payment') fail(400, `El pedido #${o.id} ya fue pagado o cancelado`);
      if (o.payment_id) fail(409, `El pedido #${o.id} tiene un pago en proceso`);
      return o;
    });
    const allocations = [];
    const items = [];
    const shippingBySeller = new Map();
    // Envío gratis: si lo que se paga de un vendedor (por show) llega a su mínimo, el envío no se cobra.
    const groupTotals = new Map();
    for (const o of rows) {
      const g = `${o.seller_id}:${o.show_id || 'o' + o.id}`;
      groupTotals.set(g, (groupTotals.get(g) || 0) + o.price * o.quantity);
    }
    for (const o of rows) {
      const seller = userById(o.seller_id);
      if (seller.suspended_at) fail(403, `@${seller.username} no está disponible; cancela ese pedido`);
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
          const free = seller.free_ship_min && groupTotals.get(group) >= seller.free_ship_min;
          shipping = free ? 0 : show ? show.shipping_cost : seller.shipping_cost;
          charged.add(group);
        }
      }
      allocations.push({ orderId: o.id, shipping });
      if (o.price > 0) items.push({ name: o.title, description: `Pedido #${o.id} · @${seller.username}`, unitAmount: o.price, quantity: o.quantity });
      if (shipping) shippingBySeller.set(seller.username, (shippingBySeller.get(seller.username) || 0) + shipping);
    }
    for (const [username, amount] of shippingBySeller) items.push({ name: `Envío · @${username}`, unitAmount: amount, quantity: 1 });
    const amount = rows.reduce((t, o) => t + o.price * o.quantity, 0) + allocations.reduce((t, a) => t + a.shipping, 0);
    const provider = amount === 0 ? 'free' : payments.name;
    if (amount > 0 && amount < payments.minCharge) {
      fail(400, `El pago mínimo con tarjeta es ${(payments.minCharge / 100).toFixed(2)} MXN. Junta más pedidos o elige entrega en persona.`);
    }
    const paymentId = db.insert(
      `INSERT INTO payments (buyer_id, provider, amount, fulfillment, address, allocations, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      userId, provider, amount, fulfillment, addr ? JSON.stringify(addr) : null, JSON.stringify(allocations), now(),
    );
    db.run(`UPDATE orders SET payment_id = ? WHERE id IN (${ids.map(() => '?').join(',')})`, paymentId, ...ids);
    return { paymentId, amount, items, provider };
  }

  async function checkout(userId, { orderIds, fulfillment = 'ship', address, useSavedCard = false } = {}) {
    if (!Array.isArray(orderIds) || !orderIds.length || orderIds.length > 100) fail(400, 'Selecciona pedidos a pagar');
    if (!['ship', 'pickup'].includes(fulfillment)) fail(400, 'Método de entrega inválido');
    const ids = [...new Set(orderIds.map(Number))];
    if (ids.some((x) => !Number.isInteger(x))) fail(400, 'Pedido inválido');
    const buyer = mustUser(userId);
    if (buyer.suspended_at) fail(403, 'Tu cuenta está suspendida');
    let addr = null;
    if (fulfillment === 'ship') {
      addr = cleanAddress(address || parseJson(buyer.address));
      if (!buyer.address) db.run('UPDATE users SET address = ? WHERE id = ?', JSON.stringify(addr), userId);
    }

    // Si algún pedido tiene un pago abierto anterior, se verifica con Stripe y se cancela.
    const previous = new Set();
    for (const id of ids) {
      const o = mustOrder(id);
      if (o.buyer_id !== userId) fail(403, 'Ese pedido no es tuyo');
      if (o.payment_id) previous.add(o.payment_id);
    }
    for (const pid of previous) {
      const p = await reconcile(mustPayment(pid));
      if (p.status === 'processing') fail(409, 'Tienes un pago en proceso (por ejemplo, OXXO) para estos pedidos. Espera a que se confirme.');
      if (p.status === 'open') {
        if (p.session_id) await payments.expireCheckout(p.session_id);
        releasePayment(p.id, 'expired');
      }
    }

    const prep = db.tx(() => preparePayment(userId, ids, fulfillment, addr));

    if (prep.provider === 'free') {
      completePayment(prep.paymentId, { amountTotal: 0, currency: 'mxn' });
      return { paid: true, payment: paymentOut(mustPayment(prep.paymentId)), orders: buyerOrders(userId).filter((o) => ids.includes(o.id)) };
    }
    if (useSavedCard) {
      const r = await chargeWithCard(prep.paymentId, buyer);
      if (!r.ok) fail(402, `No se pudo cobrar tu tarjeta: ${r.message}. Prueba con otra tarjeta.`, 'card_declined');
      return { paid: true, payment: paymentOut(mustPayment(prep.paymentId)), orders: buyerOrders(userId).filter((o) => ids.includes(o.id)) };
    }
    let res;
    try {
      res = await payments.createCheckout({ payment: { id: prep.paymentId, amount: prep.amount }, items: prep.items, buyer: { id: userId, username: buyer.username } });
    } catch (e) {
      releasePayment(prep.paymentId, 'failed');
      if (e && e.status === 503) fail(503, e.message);
      console.error('Error al crear Checkout:', e && e.message);
      fail(502, 'No se pudo iniciar el pago. Intenta de nuevo en un momento.');
    }
    db.run('UPDATE payments SET session_id = ? WHERE id = ?', res.sessionId, prep.paymentId);
    if (res.immediate) {
      completePayment(prep.paymentId, res.immediate);
      return { paid: true, payment: paymentOut(mustPayment(prep.paymentId)), orders: buyerOrders(userId).filter((o) => ids.includes(o.id)) };
    }
    return { paymentId: prep.paymentId, client_secret: res.clientSecret, amount: prep.amount };
  }

  /** Marca como pagados los pedidos de un pago confirmado. Idempotente. */
  function completePayment(paymentId, { amountTotal, currency, paymentIntent, chargeId } = {}) {
    const res = db.tx(() => {
      const p = db.get('SELECT * FROM payments WHERE id = ?', paymentId);
      if (!p || p.status === 'paid' || p.status === 'review') return null;
      const mismatch = amountTotal != null && (amountTotal !== p.amount || String(currency || 'mxn').toLowerCase() !== p.currency);
      if (mismatch || !['open', 'processing'].includes(p.status)) {
        // Cobro que no cuadra o que llegó tarde: no se entregan pedidos; requiere revisión manual (y reembolso).
        db.run("UPDATE payments SET status = 'review', payment_intent = COALESCE(?, payment_intent) WHERE id = ?", paymentIntent || null, p.id);
        audit(p.buyer_id, 'payment_review', `pago #${p.id}: esperado ${p.amount}, cobrado ${amountTotal}, estado ${p.status}`);
        return { review: p };
      }
      const ref = paymentIntent || `#${p.id}`;
      const paid = [];
      const skipped = [];
      for (const a of JSON.parse(p.allocations)) {
        const o = db.get('SELECT * FROM orders WHERE id = ?', a.orderId);
        if (!o || o.status !== 'pending_payment' || o.payment_id !== p.id) { skipped.push(a.orderId); continue; }
        db.run(
          `UPDATE orders SET status = 'paid', fulfillment = ?, address = ?, shipping_cost = ?, seller_net = ?, payment_ref = ?, paid_at = ? WHERE id = ?`,
          p.fulfillment, p.address, a.shipping, o.price * o.quantity - o.commission + a.shipping, ref, now(), o.id,
        );
        // Entrega en persona: el comprador muestra este código al recoger; así el vendedor demuestra que entregó.
        if (p.fulfillment === 'pickup') db.run('UPDATE orders SET pickup_code = ? WHERE id = ?', String(randomInt(10000)).padStart(4, '0'), o.id);
        paid.push(o);
      }
      db.run(
        "UPDATE payments SET status = 'paid', payment_intent = COALESCE(?, payment_intent), charge_id = COALESCE(?, charge_id), paid_at = ? WHERE id = ?",
        paymentIntent || null, chargeId || null, now(), p.id,
      );
      if (skipped.length) audit(p.buyer_id, 'payment_orders_skipped', `pago #${p.id}: pedidos ${skipped.join(',')}`);
      return { p, paid };
    });
    if (!res) return null;
    if (res.review) {
      notifyAdmins(`⚠️ El pago #${res.review.id} requiere revisión manual (monto o estado no coinciden).`);
      notify(res.review.buyer_id, 'Tu pago está en revisión. Te contactaremos si es necesario.', '#/pedidos');
      return null;
    }
    if (payments.chargeRisk && res.p.provider === 'stripe') {
      assessRisk(res.p.id).catch((e) => console.error('No se pudo evaluar el riesgo del pago', res.p.id, e && e.message));
    }
    const buyer = userById(res.p.buyer_id);
    const bySeller = new Map();
    for (const o of res.paid) bySeller.set(o.seller_id, (bySeller.get(o.seller_id) || 0) + 1);
    for (const [sid, n] of bySeller) notify(sid, `💳 @${buyer.username} pagó ${n} pedido(s). ¡Prepáralos!`, '#/tienda/ventas');
    if (res.p.provider !== 'simulated' && res.p.provider !== 'free') notify(buyer.id, `✅ Pago confirmado: ${res.paid.length} pedido(s).`, '#/pedidos');
    return paymentOut(mustPayment(res.p.id));
  }

  /**
   * Antifraude: consulta la evaluación de Stripe Radar del cargo. Si el riesgo es elevado, los
   * pedidos quedan retenidos (no se deposita al vendedor) hasta que administración los revise.
   */
  async function assessRisk(paymentId) {
    const p = mustPayment(paymentId);
    if (!p.payment_intent) return null;
    const r = await payments.chargeRisk(p.payment_intent);
    if (!r) return null;
    db.run('UPDATE payments SET risk_level = ?, risk_score = ? WHERE id = ?', r.level || null, r.score ?? null, p.id);
    if (!['elevated', 'highest'].includes(r.level)) return r;
    const ids = JSON.parse(p.allocations).map((a) => a.orderId);
    db.tx(() => ids.forEach((id) => db.run("UPDATE orders SET hold = 1 WHERE id = ? AND status IN ('paid','shipped','delivered') AND transfer_status IS NULL", id)));
    audit(p.buyer_id, 'payment_risk', `pago #${p.id}: riesgo ${r.level}${r.score != null ? ` (${r.score})` : ''}`);
    notifyAdmins(`🚨 Pago #${p.id} con riesgo ${r.level === 'highest' ? 'MUY ALTO' : 'elevado'} según Stripe. Sus pedidos quedan retenidos hasta que los revises.`, '#/admin?tab=retenidos');
    return r;
  }

  // ───────────────────────── Tarjeta guardada y cobro automático ─────────────────────────
  const cardOf = (u) => (u && u.card_pm ? { brand: u.card_brand, last4: u.card_last4, exp: u.card_exp, expired: cardExpired(u.card_exp) } : null);
  function cardExpired(exp) {
    if (!exp) return false;
    const d = new Date(now());
    return exp < `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  }
  function assertCardReady(userId) {
    const u = mustUser(userId);
    if (!u.card_pm) fail(402, 'Para pujar necesitas guardar una tarjeta. Solo se cobra si ganas.', 'card_required');
    if (cardExpired(u.card_exp)) fail(402, 'Tu tarjeta guardada está vencida. Actualízala para seguir pujando.', 'card_required');
    if (!u.address) fail(402, 'Agrega tu dirección de envío para pujar: si ganas, te cobramos y el vendedor te lo envía.', 'address_required');
  }

  /** Paso 1: prepara el formulario seguro de Stripe para guardar una tarjeta. */
  async function cardSetup(userId) {
    const u = mustUser(userId);
    if (u.suspended_at) fail(403, 'Tu cuenta está suspendida');
    let customer = u.stripe_customer;
    if (!customer) {
      customer = await payments.ensureCustomer({ userId, username: u.username });
      db.run('UPDATE users SET stripe_customer = ? WHERE id = ?', customer, userId);
    }
    const si = await payments.createCardSetup({ customer, userId });
    if (si.simulated) return { saved: true, card: await cardConfirm(userId, { setupId: si.id }) };
    return { setupId: si.id, clientSecret: si.clientSecret };
  }

  /** Paso 2: el navegador confirmó la tarjeta con Stripe; se verifica con Stripe y se guarda la referencia. */
  async function cardConfirm(userId, { setupId } = {}) {
    if (typeof setupId !== 'string' || !/^seti_[A-Za-z0-9_]+$/.test(setupId)) fail(400, 'Referencia de tarjeta inválida');
    const u = mustUser(userId);
    const si = await payments.retrieveCardSetup(setupId);
    if (payments.name !== 'simulated' && (si.customer !== u.stripe_customer || si.userId !== String(userId))) fail(403, 'Esa tarjeta no es tuya');
    if (si.status !== 'succeeded' || !si.card) fail(400, 'Stripe aún no confirma la tarjeta. Intenta de nuevo.');
    const c = si.card;
    const exp = `${c.expYear}-${String(c.expMonth).padStart(2, '0')}`;
    const old = u.card_pm;
    db.run('UPDATE users SET card_pm = ?, card_brand = ?, card_last4 = ?, card_exp = ? WHERE id = ?', c.pm, c.brand, c.last4, exp, userId);
    if (old && old !== c.pm) payments.detachCard(old).catch(() => {});
    audit(userId, 'card_saved', `${c.brand} •••• ${c.last4}`);
    notify(userId, `💳 Guardaste tu tarjeta ${String(c.brand).toUpperCase()} •••• ${c.last4}. Solo se cobra cuando ganas una subasta.`, '#/cuenta');
    // Si tenía cobros rechazados, se reintentan con la tarjeta nueva.
    for (const o of db.all("SELECT id FROM orders WHERE buyer_id = ? AND status = 'pending_payment' AND charge_status IN ('failed','action_required') AND payment_id IS NULL", userId)) {
      setImmediate(() => autoCharge(o.id, { reason: 'tarjeta actualizada' }).catch(() => {}));
    }
    return cardOf(mustUser(userId));
  }

  async function cardRemove(userId) {
    const u = mustUser(userId);
    if (!u.card_pm) return { ok: true };
    if (db.get("SELECT 1 FROM auctions WHERE leader_id = ? AND status = 'running'", userId)) {
      fail(409, 'Vas ganando una subasta: no puedes quitar tu tarjeta hasta que termine.');
    }
    await payments.detachCard(u.card_pm);
    db.run('UPDATE users SET card_pm = NULL, card_brand = NULL, card_last4 = NULL, card_exp = NULL WHERE id = ?', userId);
    audit(userId, 'card_removed');
    return { ok: true };
  }

  /** Cobra un pago ya preparado con la tarjeta guardada del comprador. */
  async function chargeWithCard(paymentId, buyer) {
    const p = mustPayment(paymentId);
    if (!buyer.card_pm) { releasePayment(p.id, 'failed'); return { ok: false, code: 'no_card', message: 'No tienes tarjeta guardada' }; }
    let r;
    try {
      r = await payments.chargeSaved({ payment: { id: p.id, amount: p.amount }, customer: buyer.stripe_customer, paymentMethod: buyer.card_pm });
    } catch (e) {
      console.error('Error al cobrar tarjeta guardada', p.id, e && e.message);
      r = { ok: false, code: 'error', message: 'Stripe no respondió; intenta de nuevo en un momento' };
    }
    if (r.ok) {
      completePayment(p.id, { amountTotal: r.amount, currency: r.currency, paymentIntent: r.paymentIntent, chargeId: r.chargeId });
      return { ok: true };
    }
    releasePayment(p.id, 'failed');
    if (r.paymentIntent) db.run('UPDATE payments SET payment_intent = ? WHERE id = ?', r.paymentIntent, p.id);
    return r;
  }

  /**
   * Cobro automático de un pedido ganado en subasta con la tarjeta guardada.
   * Si falla, el comprador puede actualizar su tarjeta o pagar a mano, y el vendedor
   * puede reintentar o dárselo al siguiente postor (segunda oportunidad).
   */
  async function autoCharge(orderId, { by = null, reason = 'subasta ganada' } = {}) {
    const claimed = db.run(
      `UPDATE orders SET charge_status = 'charging', charge_attempts = charge_attempts + 1, last_charge_at = ?
       WHERE id = ? AND status = 'pending_payment' AND payment_id IS NULL AND (charge_status IS NULL OR charge_status != 'charging')`,
      now(), Number(orderId),
    ).changes;
    if (!claimed) return { ok: false, code: 'busy', message: 'El pedido ya se está cobrando o no está pendiente' };
    const o = mustOrder(orderId);
    const buyer = mustUser(o.buyer_id);
    const failWith = (code, message, requiresAction = false) => {
      db.run('UPDATE orders SET charge_status = ?, charge_error = ? WHERE id = ?', requiresAction ? 'action_required' : 'failed', message, o.id);
      audit(o.buyer_id, 'charge_failed', `pedido #${o.id}: ${code} ${message}`);
      notify(o.buyer_id, `❌ No pudimos cobrar "${o.title}" (${money(o.price)}): ${message}. Actualiza tu tarjeta o paga desde tu pedido para no perderlo.`, `#/pedido/${o.id}`);
      notify(o.seller_id, `⚠️ El cobro de "${o.title}" a @${buyer.username} falló (${message}). Puedes reintentar o dárselo al siguiente postor.`, `#/pedido/${o.id}`);
      hub.toUser(o.seller_id, { type: 'charge', orderId: o.id, ok: false });
      return { ok: false, code, message };
    };
    let addr;
    try { addr = cleanAddress(parseJson(buyer.address)); } catch { return failWith('address', 'Falta tu dirección de envío', true); }
    let prep;
    try {
      prep = db.tx(() => preparePayment(buyer.id, [o.id], 'ship', addr));
    } catch (e) {
      return failWith('prepare', e instanceof AppError ? e.message : 'No se pudo preparar el cobro');
    }
    if (prep.provider === 'free') { completePayment(prep.paymentId, { amountTotal: 0, currency: 'mxn' }); return { ok: true }; }
    const r = await chargeWithCard(prep.paymentId, buyer);
    if (!r.ok) return failWith(r.code, r.message, !!r.requiresAction);
    db.run("UPDATE orders SET charge_status = 'paid', charge_error = NULL WHERE id = ?", o.id);
    audit(o.buyer_id, 'charge_ok', `pedido #${o.id} (${reason})${by ? ` por #${by}` : ''}`);
    notify(o.buyer_id, `✅ ¡Es tuyo! Cobramos ${money(prep.amount)} a tu tarjeta •••• ${buyer.card_last4} por "${o.title}".`, `#/pedido/${o.id}`);
    hub.toUser(o.seller_id, { type: 'charge', orderId: o.id, ok: true });
    return { ok: true, amount: prep.amount };
  }

  /** Reintento manual del cobro (vendedor, comprador o administración). */
  async function retryCharge(userId, orderId) {
    const o = mustOrder(orderId);
    const u = mustUser(userId);
    if (o.buyer_id !== userId && o.seller_id !== userId && u.role !== 'admin') fail(404, 'Pedido no encontrado');
    if (o.status !== 'pending_payment' || !['failed', 'action_required'].includes(o.charge_status)) fail(400, 'Este pedido no tiene un cobro rechazado');
    if ((o.charge_attempts || 0) >= MAX_CHARGE_ATTEMPTS) fail(429, 'Se alcanzó el máximo de intentos. Ofrécelo a otro postor o pide al comprador pagar a mano.');
    if (o.last_charge_at && now() - o.last_charge_at < 60_000) fail(429, 'Espera un minuto antes de reintentar el cobro.');
    if (!mustUser(o.buyer_id).card_pm) fail(409, 'El comprador ya no tiene tarjeta guardada; puede pagar desde su pedido.');
    const r = await autoCharge(o.id, { by: userId, reason: 'reintento' });
    return { ...r, order: orderOut(mustOrder(o.id)) };
  }

  /** Postores que pueden recibir el artículo si el ganador no paga (su puja más alta en esa subasta). */
  function secondChanceOptions(sellerId, orderId) {
    const o = mustOrder(orderId);
    if (o.seller_id !== sellerId) fail(404, 'Pedido no encontrado');
    if (!o.auction_id) return [];
    return db.all(
      `SELECT b.user_id, MAX(b.amount) amount FROM bids b WHERE b.auction_id = ? AND b.user_id != ?
       GROUP BY b.user_id ORDER BY amount DESC LIMIT 5`, o.auction_id, o.buyer_id,
    ).map((r) => {
      const u = userById(r.user_id);
      const banned = db.get('SELECT 1 FROM show_bans WHERE seller_id = ? AND user_id = ?', sellerId, r.user_id);
      const eligible = !!u && !u.suspended_at && !u.deleted_at && u.strikes < maxStrikes && !banned && (!cardToBid || (!!u.card_pm && !cardExpired(u.card_exp)));
      return { user: publicUser(u), amount: r.amount, hasCard: !!(u && u.card_pm), eligible };
    });
  }

  /** Segunda oportunidad: el pedido pasa al postor elegido por su puja máxima y se le cobra. */
  async function offerSecondChance(sellerId, orderId, { userId } = {}) {
    const o = mustOrder(orderId);
    if (o.seller_id !== sellerId) fail(404, 'Pedido no encontrado');
    const out = orderOut(o);
    if (!out.canSecondChance) fail(400, 'Solo puedes ofrecerlo a otro postor si el cobro al ganador falló o no pagó a tiempo.');
    const pick = secondChanceOptions(sellerId, o.id).find((c) => c.user && c.user.id === Number(userId));
    if (!pick) fail(404, 'Ese postor no participó en la subasta');
    if (!pick.eligible) fail(400, 'Ese postor no puede comprar ahora (sin tarjeta, suspendido o bloqueado).');
    const newId = db.tx(() => {
      const r = db.run("UPDATE orders SET status = 'cancelled', cancelled_at = ?, charge_error = 'Pasó al siguiente postor' WHERE id = ? AND status = 'pending_payment' AND payment_id IS NULL", now(), o.id);
      if (!r.changes) fail(409, 'El comprador está pagando en este momento; espera un minuto.');
      db.run('UPDATE users SET strikes = strikes + 1 WHERE id = ?', o.buyer_id);
      const id = createOrder({
        buyerId: pick.user.id, sellerId, showId: o.show_id, listing: { id: o.listing_id, title: o.title, image: o.image },
        price: pick.amount, quantity: 1, source: 'auction',
      });
      db.run('UPDATE orders SET auction_id = ? WHERE id = ?', o.auction_id, id);
      return id;
    });
    audit(sellerId, 'second_chance', `pedido #${o.id} de @${out.buyer.username} → #${newId} para @${pick.user.username} por ${pick.amount}`);
    audit(o.buyer_id, 'strike', `cobro no completado en pedido #${o.id}`);
    notify(o.buyer_id, `Tu pedido #${o.id} "${o.title}" se canceló porque no se pudo cobrar, y pasó a otro postor. Esto cuenta como una falta.`, '#/pedidos');
    notify(pick.user.id, `🎉 ¡Segunda oportunidad! "${o.title}" es tuyo por tu puja de ${money(pick.amount)}.`, `#/pedido/${newId}`);
    const buyer = mustUser(pick.user.id);
    const charge = buyer.card_pm ? await autoCharge(newId, { by: sellerId, reason: 'segunda oportunidad' }) : { ok: false, code: 'manual', message: 'El comprador pagará a mano' };
    return { order: orderOut(mustOrder(newId)), charge };
  }

  /** El comprador solicita factura de un pedido pagado (con sus datos fiscales guardados). */
  function requestInvoice(buyerId, orderId) {
    const o = mustOrder(orderId);
    if (o.buyer_id !== buyerId) fail(404, 'Pedido no encontrado');
    if (!orderOut(o).canRequestInvoice) fail(400, o.invoice_status ? 'Ya solicitaste factura de este pedido' : 'Solo puedes pedir factura de pedidos pagados en los últimos 30 días');
    const tax = parseJson(mustUser(buyerId).tax_info);
    if (!tax) fail(400, 'Primero guarda tus datos fiscales en Cuenta → Datos fiscales', 'tax_required');
    db.run("UPDATE orders SET invoice_status = 'requested', invoice_data = ?, invoice_requested_at = ? WHERE id = ?", JSON.stringify(tax), now(), o.id);
    notify(o.seller_id, `🧾 @${mustUser(buyerId).username} pidió factura del pedido #${o.id} (RFC ${tax.rfc}).`, `#/pedido/${o.id}`);
    audit(buyerId, 'invoice_requested', `pedido #${o.id}`);
    return orderOut(mustOrder(o.id));
  }

  /** El vendedor registra el folio fiscal (UUID) del CFDI que emitió y envió al comprador. */
  function markInvoiceIssued(sellerId, orderId, { folio } = {}) {
    const o = mustOrder(orderId);
    if (o.seller_id !== sellerId) fail(404, 'Pedido no encontrado');
    if (o.invoice_status !== 'requested') fail(400, 'Este pedido no tiene una solicitud de factura pendiente');
    const f = String(folio || '').trim().toUpperCase();
    if (!UUID_RE.test(f)) fail(400, 'Folio fiscal inválido: es el UUID de 36 caracteres que aparece en tu CFDI');
    db.run("UPDATE orders SET invoice_status = 'issued', invoice_folio = ?, invoice_issued_at = ? WHERE id = ?", f, now(), o.id);
    const t = parseJson(o.invoice_data) || {};
    notify(o.buyer_id, `🧾 Tu factura del pedido #${o.id} está lista (folio ${f.slice(0, 8)}…). Revisa ${t.email || 'tu correo'} o pídela por mensaje al vendedor.`, `#/pedido/${o.id}`);
    audit(sellerId, 'invoice_issued', `pedido #${o.id} folio ${f}`);
    return orderOut(mustOrder(o.id));
  }

  /** Estado de cuenta mensual del vendedor (para su contabilidad): ventas, comisiones y neto. */
  function sellerStatement(sellerId, { month } = {}) {
    const u = mustUser(sellerId);
    const m = /^(\d{4})-(\d{2})$/.exec(String(month || ''));
    const d = new Date(now());
    const [y, mo] = m ? [Number(m[1]), Number(m[2]) - 1] : [d.getFullYear(), d.getMonth()];
    const from = new Date(y, mo, 1).getTime();
    const to = new Date(y, mo + 1, 1).getTime();
    const rows = db.all(
      `SELECT o.*, b.username buyer FROM orders o JOIN users b ON b.id = o.buyer_id
       WHERE o.seller_id = ? AND o.paid_at >= ? AND o.paid_at < ? ORDER BY o.paid_at`, sellerId, from, to,
    );
    const live = rows.filter((o) => !o.refund_id);
    const sum = (f) => live.reduce((t, o) => t + f(o), 0);
    return {
      seller: { username: u.username, displayName: u.display_name, taxInfo: parseJson(u.tax_info) },
      month: `${y}-${String(mo + 1).padStart(2, '0')}`,
      label: new Date(y, mo, 1).toLocaleDateString('es-MX', { month: 'long', year: 'numeric' }),
      totals: {
        orders: live.length, sales: sum((o) => o.price * o.quantity), shipping: sum((o) => o.shipping_cost),
        commission: sum((o) => o.commission), net: sum((o) => o.seller_net),
        refunded: rows.filter((o) => o.refund_id).reduce((t, o) => t + o.price * o.quantity + o.shipping_cost, 0),
        invoicesPending: rows.filter((o) => o.invoice_status === 'requested').length,
      },
      orders: rows.map((o) => ({
        id: o.id, paidAt: o.paid_at, buyer: o.buyer, title: o.title, quantity: o.quantity, subtotal: o.price * o.quantity,
        shipping: o.shipping_cost, commission: o.commission, net: o.seller_net, refunded: !!o.refund_id, invoice: o.invoice_status || null,
      })),
    };
  }

  /** El estado de cuenta del mes en CSV (Excel / Google Sheets) para la contabilidad del vendedor. */
  function sellerStatementCsv(sellerId, opts) {
    const d = sellerStatement(sellerId, opts);
    const mxn = (c) => (c / 100).toFixed(2);
    const t = d.totals;
    audit(sellerId, 'statement_export', `${d.month} · ${d.orders.length} pedidos`);
    return {
      month: d.month,
      csv: csvDoc(
        ['Pedido', 'Fecha de pago', 'Comprador', 'Artículo', 'Cantidad', 'Venta', 'Envío', 'Comisión', 'Neto', 'Reembolsado', 'Factura'],
        [
          ...d.orders.map((o) => [o.id, new Date(o.paidAt).toISOString().slice(0, 10), o.buyer, o.title, o.quantity, mxn(o.subtotal), mxn(o.shipping),
            mxn(o.commission), mxn(o.net), o.refunded ? 'sí' : 'no', o.invoice || '']),
          ['Totales', '', '', `${t.orders} pedidos`, '', mxn(t.sales), mxn(t.shipping), mxn(t.commission), mxn(t.net), mxn(t.refunded), ''],
        ],
      ),
    };
  }

  /** Los que más han comprado en este show (dinámica de "Top del show"). */
  function showLeaderboard(showId) {
    const s = mustShow(showId);
    return db.all(
      `SELECT u.id, u.username, u.avatar, u.avatar_color, COUNT(*) items, SUM(o.price * o.quantity) spent FROM orders o JOIN users u ON u.id = o.buyer_id
       WHERE o.show_id = ? AND o.status != 'cancelled' AND o.source != 'giveaway' GROUP BY u.id ORDER BY spent DESC LIMIT 10`, s.id,
    ).map((r) => ({ user: publicUser(userById(r.id)), items: r.items, spent: r.spent }));
  }

  /** Notas fijadas del show (reglas, envíos, horarios): se actualizan en vivo para todos. */
  function setShowNotes(sellerId, showId, { notes } = {}) {
    const s = ownShow(sellerId, showId);
    if (s.status === 'ended') fail(400, 'La transmisión ya terminó');
    const v = str(notes, 1000, 'Notas', { required: false });
    db.run('UPDATE shows SET notes = ? WHERE id = ?', v || null, s.id);
    hub.toShow(s.id, { type: 'notes', showId: s.id, notes: v });
    return { notes: v };
  }

  /** Al volver de Stripe Checkout: confirma el estado real del pago. */
  async function syncPayment(userId, paymentId) {
    const p = mustPayment(paymentId);
    if (p.buyer_id !== userId) fail(403, 'Ese pago no es tuyo');
    return paymentOut(await reconcile(p));
  }

  /** El comprador abandonó Checkout: se expira la sesión y se liberan sus pedidos. */
  async function cancelPayment(userId, paymentId) {
    let p = mustPayment(paymentId);
    if (p.buyer_id !== userId) fail(403, 'Ese pago no es tuyo');
    p = await reconcile(p);
    if (p.status === 'open') {
      if (p.session_id) await payments.expireCheckout(p.session_id);
      releasePayment(p.id, 'expired');
    }
    return paymentOut(mustPayment(p.id));
  }

  /** Procesa un evento de webhook de Stripe (ya verificado por firma). Idempotente. */
  async function handleStripeEvent(event) {
    const fresh = db.run('INSERT OR IGNORE INTO stripe_events (id, type, created_at) VALUES (?, ?, ?)', event.id, event.type, now()).changes;
    if (!fresh) return { duplicate: true };
    try {
      const obj = event.data && event.data.object ? event.data.object : {};
      const bySession = () => (obj.id ? db.get('SELECT * FROM payments WHERE session_id = ?', obj.id) : null);
      switch (event.type) {
        case 'checkout.session.completed':
        case 'checkout.session.async_payment_succeeded': {
          const p = bySession();
          if (!p) break;
          if (obj.payment_status === 'paid') {
            completePayment(p.id, { amountTotal: obj.amount_total, currency: obj.currency, paymentIntent: obj.payment_intent });
          } else {
            db.run("UPDATE payments SET status = 'processing', payment_intent = COALESCE(?, payment_intent) WHERE id = ? AND status = 'open'", obj.payment_intent || null, p.id);
            notify(p.buyer_id, '🧾 Tu pago está pendiente. Se confirmará en cuanto lo recibamos (OXXO puede tardar hasta 1 día hábil).', '#/pedidos');
          }
          break;
        }
        case 'checkout.session.async_payment_failed': {
          const p = bySession();
          if (p) { releasePayment(p.id, 'failed'); notify(p.buyer_id, '❌ Tu pago no se completó. Puedes intentarlo de nuevo.', '#/pedidos'); }
          break;
        }
        case 'checkout.session.expired': {
          const p = bySession();
          if (p) releasePayment(p.id, 'expired');
          break;
        }
        case 'account.updated':
          applyAccount(normAccount(obj));
          break;
        case 'charge.dispute.created':
        case 'charge.dispute.closed': {
          const p = obj.payment_intent ? db.get('SELECT * FROM payments WHERE payment_intent = ?', obj.payment_intent) : null;
          if (!p) break;
          const disputed = event.type === 'charge.dispute.created' || obj.status !== 'won';
          db.run('UPDATE payments SET disputed = ? WHERE id = ?', disputed ? 1 : 0, p.id);
          audit(p.buyer_id, 'dispute', `pago #${p.id}: ${obj.status} (${obj.reason || ''})`);
          if (event.type === 'charge.dispute.created') {
            const sellers = db.all('SELECT DISTINCT seller_id FROM orders WHERE payment_id = ?', p.id);
            for (const { seller_id: sid } of sellers) notify(sid, `⚠️ El comprador abrió una disputa por el pago #${p.id}. Los depósitos de esos pedidos quedan retenidos.`, '#/tienda/ventas');
            notifyAdmins(`⚠️ Disputa abierta en el pago #${p.id} (${obj.reason || 'sin motivo'}).`);
          }
          break;
        }
        default:
      }
      return { ok: true };
    } catch (e) {
      // Se borra el registro para que Stripe reintente el evento.
      db.run('DELETE FROM stripe_events WHERE id = ?', event.id);
      throw e;
    }
  }

  /** Compatibilidad: pagar = iniciar checkout. */
  const payOrders = checkout;

  function shipOrder(sellerId, id, { carrier, tracking, proof } = {}) {
    const o = mustOrder(id);
    if (o.seller_id !== sellerId) fail(403, 'Ese pedido no es tuyo');
    if (o.status !== 'paid') fail(400, 'Solo puedes enviar pedidos pagados');
    if (o.fulfillment !== 'ship') fail(400, 'Este pedido es para entrega en persona');
    carrier = str(carrier, 40, 'Paquetería');
    tracking = str(tracking, 60, 'Número de guía');
    const photo = proof ? imagePath(proof, 'Foto de la guía') : null;
    db.run("UPDATE orders SET status = 'shipped', carrier = ?, tracking = ?, shipped_at = ?, ship_proof = ? WHERE id = ?", carrier, tracking, now(), photo, o.id);
    notify(o.buyer_id, `📦 Tu pedido "${o.title}" va en camino (${carrier} ${tracking})`, '#/pedidos');
    return orderOut(mustOrder(o.id));
  }

  async function deliverOrder(userId, id, { code } = {}) {
    const o = mustOrder(id);
    const isBuyer = o.buyer_id === userId;
    const isSeller = o.seller_id === userId;
    if (!isBuyer && !isSeller) fail(403, 'Ese pedido no es tuyo');
    if (isBuyer && o.status !== 'shipped' && !(o.status === 'paid' && o.fulfillment === 'pickup')) fail(400, 'El pedido aún no se envía');
    if (isSeller && !(o.fulfillment === 'pickup' && o.status === 'paid')) fail(400, 'El comprador debe confirmar la recepción');
    if (isSeller && o.pickup_code) {
      if (o.pickup_code_fails >= 5) fail(429, 'Demasiados códigos incorrectos. Pide al comprador que confirme la entrega desde su app.');
      if (String(code || '').trim() !== o.pickup_code) {
        db.run('UPDATE orders SET pickup_code_fails = pickup_code_fails + 1 WHERE id = ?', o.id);
        fail(400, 'Código de entrega incorrecto. Pídele al comprador el código de 4 dígitos de su pedido.', 'pickup_code');
      }
    }
    const r = db.run("UPDATE orders SET status = 'delivered', delivered_at = ? WHERE id = ? AND status = ?", now(), o.id, o.status);
    if (!r.changes) fail(409, 'El pedido cambió; recarga la página');
    if (isSeller) notify(o.buyer_id, `✅ Tu pedido "${o.title}" se marcó como entregado.`, '#/pedidos');
    await releaseFunds(o.id);
    return orderOut(mustOrder(o.id));
  }

  /** Intenta depositar al vendedor; si aún no puede recibir, el saldo queda disponible. */
  async function releaseFunds(orderId) {
    const o = mustOrder(orderId);
    try {
      const t = await transferOrder(orderId);
      if (t && t.amount > 0) notify(o.seller_id, `💸 Depositamos $${(t.amount / 100).toFixed(2)} del pedido #${o.id} a tu cuenta de Stripe.`, '#/tienda/ganancias');
      else if (t) notify(o.seller_id, `✅ Pedido #${o.id} entregado.`, '#/tienda/ganancias');
    } catch (e) {
      notify(o.seller_id, `✅ Pedido #${o.id} entregado. Saldo disponible: ${e.message}`, '#/tienda/ganancias');
    }
  }

  /** Transfiere el neto de un pedido entregado a la cuenta Stripe Connect del vendedor. */
  async function transferOrder(orderId) {
    const claim = db.run(
      "UPDATE orders SET transfer_status = 'processing' WHERE id = ? AND status = 'delivered' AND transfer_status IS NULL", orderId,
    );
    if (!claim.changes) return null;
    try {
      const o = mustOrder(orderId);
      const seller = userById(o.seller_id);
      const p = o.payment_id ? db.get('SELECT * FROM payments WHERE id = ?', o.payment_id) : null;
      if (p && p.disputed) throw new AppError(409, 'el pago está en disputa');
      if (o.hold) throw new AppError(409, 'el pedido está en revisión de soporte');
      const deposited = db.get("SELECT COUNT(*) n FROM orders WHERE seller_id = ? AND transfer_status = 'done' AND seller_net > 0", o.seller_id).n;
      if (deposited < NEW_SELLER_SALES && o.delivered_at && now() - o.delivered_at < newSellerHoldMs) {
        throw new AppError(409, 'protección para vendedores nuevos: se deposita 72 h después de la entrega');
      }
      if (o.seller_net <= 0) {
        db.run("UPDATE orders SET transfer_status = 'done', transfer_id = 'sin_monto' WHERE id = ?", o.id);
        return { orderId: o.id, amount: 0, transferId: null };
      }
      if (!seller.stripe_account_id || !seller.stripe_transfers_active) throw new AppError(409, 'conecta tu cuenta de Stripe para recibir depósitos');
      let charge = p ? p.charge_id : null;
      if (p && !charge && p.payment_intent && p.provider === payments.name) {
        charge = await payments.chargeForIntent(p.payment_intent);
        if (charge) db.run('UPDATE payments SET charge_id = ? WHERE id = ?', charge, p.id);
      }
      const t = await payments.transfer({
        amount: o.seller_net,
        destination: seller.stripe_account_id,
        sourceTransaction: p && p.provider === payments.name ? charge : undefined,
        transferGroup: p ? `payment_${p.id}` : `order_${o.id}`,
        idempotencyKey: `transfer-order-${o.id}`,
        metadata: { order_id: String(o.id), seller_id: String(seller.id) },
      });
      db.run("UPDATE orders SET transfer_status = 'done', transfer_id = ? WHERE id = ?", t.id, o.id);
      audit(seller.id, 'transfer', `pedido #${o.id}: ${o.seller_net} → ${t.id}`);
      return { orderId: o.id, amount: o.seller_net, transferId: t.id };
    } catch (e) {
      db.run("UPDATE orders SET transfer_status = NULL WHERE id = ? AND transfer_status = 'processing'", orderId);
      throw e instanceof AppError ? e : new AppError(502, 'Stripe no respondió; se reintentará');
    }
  }

  async function cancelOrder(userId, id) {
    const o = mustOrder(id);
    const isBuyer = o.buyer_id === userId;
    const isSeller = o.seller_id === userId;
    if (!isBuyer && !isSeller) fail(403, 'Ese pedido no es tuyo');
    const lateShipment = o.status === 'paid' && o.fulfillment === 'ship' && !!o.paid_at && now() - o.paid_at > SHIP_BY_MS;
    if (isBuyer && o.status !== 'pending_payment' && !lateShipment) fail(400, 'Contacta al vendedor para cancelar un pedido pagado');
    if (isBuyer && lateShipment) audit(o.seller_id, 'late_shipment', `pedido #${o.id} cancelado por el comprador`);
    if (isSeller && !['pending_payment', 'paid'].includes(o.status)) fail(400, 'No se puede cancelar un pedido enviado');
    if (o.status === 'pending_payment' && o.payment_id) {
      const p = await reconcile(mustPayment(o.payment_id));
      if (['open', 'processing'].includes(p.status)) fail(409, 'Hay un pago en proceso para este pedido. Espera a que termine o expire.');
      if (p.status === 'paid') fail(409, 'Este pedido acaba de pagarse; recarga la página');
    }
    // Reembolso: artículo + envío (si nadie más del mismo envío combinado sigue activo).
    let refundAmount = 0;
    let moveShippingTo = null;
    let refundId = null;
    const p = o.status === 'paid' && o.payment_id ? mustPayment(o.payment_id) : null;
    if (o.status === 'paid') {
      refundAmount = o.price * o.quantity;
      if (o.shipping_cost > 0) {
        const sibling = db.get(
          `SELECT id FROM orders WHERE payment_id IS ? AND seller_id = ? AND show_id IS ? AND id != ? AND status IN ('paid','shipped','delivered') ORDER BY id LIMIT 1`,
          o.payment_id, o.seller_id, o.show_id, o.id,
        );
        if (sibling) moveShippingTo = sibling.id; else refundAmount += o.shipping_cost;
      }
      if (p && p.disputed) fail(409, 'El pago está en disputa; Stripe resolverá el reembolso');
      if (p && !['free'].includes(p.provider) && refundAmount > 0) {
        if (!p.payment_intent && p.provider === 'stripe') fail(409, 'El pago aún no tiene referencia de Stripe; intenta en unos minutos');
        const r = await payments.refund({
          paymentIntent: p.payment_intent, amount: refundAmount, idempotencyKey: `refund-order-${o.id}`,
          metadata: { order_id: String(o.id) },
        });
        refundId = r.id;
      }
    }
    db.tx(() => {
      const r = db.run("UPDATE orders SET status = 'cancelled', cancelled_at = ?, refund_id = ? WHERE id = ? AND status = ?", now(), refundId, o.id, o.status);
      if (!r.changes) {
        if (refundId) audit(userId, 'refund_race', `pedido #${o.id} cambió de estado tras reembolso ${refundId}`);
        fail(409, 'El pedido cambió; recarga la página');
      }
      if (moveShippingTo) {
        db.run('UPDATE orders SET shipping_cost = shipping_cost + ?, seller_net = seller_net + ? WHERE id = ?', o.shipping_cost, o.shipping_cost, moveShippingTo);
      }
      if (o.listing_id && o.source !== 'giveaway') {
        db.run(
          "UPDATE listings SET quantity = quantity + ?, status = CASE WHEN status = 'sold' THEN 'available' ELSE status END WHERE id = ?",
          o.quantity, o.listing_id,
        );
      }
    });
    if (refundId || o.status === 'paid') audit(userId, 'refund', `pedido #${o.id}: ${refundAmount} (${refundId || 'sin cargo'})`);
    const refundTxt = o.status === 'paid' ? ` Se reembolsaron $${(refundAmount / 100).toFixed(2)} a tu método de pago.` : '';
    notify(isBuyer ? o.seller_id : o.buyer_id, `Pedido #${o.id} "${o.title}" cancelado.${isBuyer ? '' : refundTxt}`, isBuyer ? '#/tienda/ventas' : '#/pedidos');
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

  /** Marca como entregados los envíos con más de N días sin confirmación y deposita al vendedor. */
  function autoRelease() {
    const stale = db.all("SELECT id FROM orders WHERE status = 'shipped' AND shipped_at < ?", now() - autoReleaseMs);
    for (const o of stale) {
      db.run("UPDATE orders SET status = 'delivered', delivered_at = ? WHERE id = ? AND status = 'shipped'", now(), o.id);
      releaseFunds(o.id).catch(() => {});
    }
    return stale.length;
  }

  /** Cancela pedidos sin pagar vencidos, repone el inventario y suma una falta al comprador. */
  function cancelUnpaid() {
    const rows = db.all(
      `SELECT o.* FROM orders o LEFT JOIN payments p ON p.id = o.payment_id
       WHERE o.status = 'pending_payment' AND o.created_at < ? AND (p.id IS NULL OR p.status NOT IN ('open','processing'))`,
      now() - unpaidCancelMs,
    );
    const struck = new Set();
    for (const o of rows) {
      db.tx(() => {
        db.run("UPDATE orders SET status = 'cancelled', cancelled_at = ? WHERE id = ? AND status = 'pending_payment'", now(), o.id);
        if (o.listing_id && o.source !== 'giveaway') {
          db.run("UPDATE listings SET quantity = quantity + ?, status = CASE WHEN status = 'sold' THEN 'available' ELSE status END WHERE id = ?", o.quantity, o.listing_id);
        }
        if (!struck.has(o.buyer_id)) { db.run('UPDATE users SET strikes = strikes + 1 WHERE id = ?', o.buyer_id); struck.add(o.buyer_id); }
      });
      notify(o.seller_id, `Pedido #${o.id} cancelado por falta de pago. El artículo regresó a tu inventario.`, '#/tienda/listados');
      notify(o.buyer_id, `Tu pedido #${o.id} "${o.title}" se canceló por falta de pago. Esto cuenta como una falta.`, '#/pedidos');
    }
    for (const uid of struck) audit(uid, 'strike', 'pedido sin pagar cancelado');
    return rows.length;
  }

  // ───────────────────────── Vendedor: ganancias y Stripe Connect ─────────────────────────
  function earnings(sellerId) {
    const sum = (sql) => db.get(sql, sellerId).n || 0;
    const live = "('paid','shipped','delivered')";
    const u = mustUser(sellerId);
    return {
      commissionRate: sellerRate(sellerId),
      provider: payments.name,
      stripe: stripeStatus(u),
      gross: sum(`SELECT SUM(price * quantity) n FROM orders WHERE seller_id = ? AND status IN ${live}`),
      commission: sum(`SELECT SUM(commission) n FROM orders WHERE seller_id = ? AND status IN ${live}`),
      pending: sum("SELECT SUM(seller_net) n FROM orders WHERE seller_id = ? AND status IN ('paid','shipped')"),
      available: sum("SELECT SUM(seller_net) n FROM orders WHERE seller_id = ? AND status = 'delivered' AND transfer_status IS NOT 'done'"),
      withdrawn: sum("SELECT SUM(seller_net) n FROM orders WHERE seller_id = ? AND status = 'delivered' AND transfer_status = 'done'"),
      withdrawals: db.all('SELECT id, amount, status, orders_count ordersCount, created_at createdAt FROM withdrawals WHERE seller_id = ? ORDER BY id DESC LIMIT 50', sellerId)
        .map((w) => ({ ...w })),
    };
  }

  /** Transfiere a Stripe todo el saldo liberado que aún no se haya depositado. */
  async function payout(sellerId, { code } = {}) {
    requireSecondFactor(sellerId, code);
    let seller = mustUser(sellerId);
    if (seller.suspended_at) fail(403, 'Tu cuenta está suspendida');
    if (!seller.stripe_account_id) fail(409, 'Conecta tu cuenta de Stripe primero');
    if (!seller.stripe_transfers_active) {
      applyAccount(await payments.retrieveAccount(seller.stripe_account_id));
      seller = mustUser(sellerId);
      if (!seller.stripe_transfers_active) fail(409, 'Stripe aún está verificando tu cuenta. Revisa tu panel de Stripe.');
    }
    const pendingIds = db.all("SELECT id FROM orders WHERE seller_id = ? AND status = 'delivered' AND transfer_status IS NULL", sellerId);
    if (!pendingIds.length) fail(400, 'No tienes saldo disponible para transferir');
    let total = 0;
    const ids = [];
    const errors = [];
    for (const { id } of pendingIds) {
      try {
        const t = await transferOrder(id);
        if (t) { total += t.amount; if (t.transferId) ids.push(t.transferId); }
      } catch (e) { errors.push(`#${id}: ${e.message}`); }
    }
    if (ids.length) {
      db.insert(
        "INSERT INTO withdrawals (seller_id, amount, account, status, reference, orders_count, created_at) VALUES (?, ?, ?, 'paid', ?, ?, ?)",
        sellerId, total, seller.stripe_account_id, ids.join(',').slice(0, 1000), ids.length, now(),
      );
    }
    return { transferred: total, count: ids.length, errors, earnings: earnings(sellerId) };
  }
  const withdraw = (sellerId, opts) => payout(sellerId, opts);

  function applyAccount(a) {
    const u = db.get('SELECT * FROM users WHERE stripe_account_id = ?', a.id);
    if (!u) return;
    db.run(
      'UPDATE users SET stripe_details_submitted = ?, stripe_payouts_enabled = ?, stripe_transfers_active = ? WHERE id = ?',
      a.detailsSubmitted ? 1 : 0, a.payoutsEnabled ? 1 : 0, a.transfersActive ? 1 : 0, u.id,
    );
    if (a.bank && a.bank.fingerprint) {
      const label = `${a.bank.name} •••• ${a.bank.last4}`;
      if (u.stripe_bank_fp && u.stripe_bank_fp !== a.bank.fingerprint) {
        audit(u.id, 'payout_bank_changed', `${u.stripe_bank_label || '?'} → ${label}`);
        notify(u.id, `🏦 Tu cuenta de depósito cambió a ${label}. Si no fuiste tú, contacta a soporte de inmediato.`, '#/ayuda');
        notifyAdmins(`🏦 @${u.username} cambió su cuenta de depósito (${u.stripe_bank_label || '?'} → ${label}).`, '#/admin');
      }
      if (u.stripe_bank_fp !== a.bank.fingerprint) db.run('UPDATE users SET stripe_bank_fp = ?, stripe_bank_label = ? WHERE id = ?', a.bank.fingerprint, label, u.id);
    }
    if (!u.stripe_transfers_active && a.transfersActive) {
      audit(u.id, 'stripe_ready', a.id);
      notify(u.id, '✅ Tu cuenta de Stripe está lista: ya puedes vender en vivo y recibir depósitos.', '#/tienda/ganancias');
      const owed = db.get("SELECT COUNT(*) n FROM orders WHERE seller_id = ? AND status = 'delivered' AND transfer_status IS NULL", u.id).n;
      if (owed) payout(u.id).catch(() => {});
    }
  }

  /** Crea (si hace falta) la cuenta Stripe Connect Express del vendedor y devuelve el enlace de alta. */
  async function connectOnboarding(sellerId, meta = {}) {
    const u = mustUser(sellerId);
    if (u.suspended_at) fail(403, 'Tu cuenta está suspendida');
    assertIsSeller(u);
    let acct = u.stripe_account_id;
    // Errores de Stripe (p. ej. Connect sin perfil de plataforma): mensaje claro al vendedor y detalle a administración.
    const stripeFail = (e, step) => {
      if (e instanceof AppError) throw e;
      const detail = String((e && e.message) || e).slice(0, 300);
      console.error(`Stripe Connect (${step}) @${u.username}:`, detail);
      audit(sellerId, 'stripe_connect_error', `${step}: ${detail}`, meta.ip);
      notifyAdmins(`⚠️ Stripe Connect no pudo ${step} para @${u.username}: ${detail}`, '#/admin?tab=bitacora');
      fail(503, 'No pudimos abrir el registro de Stripe en este momento. Ya avisamos al equipo; intenta más tarde.');
    };
    if (!acct) {
      try { acct = (await payments.createAccount({ sellerId, username: u.username })).id; } catch (e) { stripeFail(e, 'crear la cuenta'); }
      db.run('UPDATE users SET stripe_account_id = ? WHERE id = ? AND stripe_account_id IS NULL', acct, sellerId);
      acct = mustUser(sellerId).stripe_account_id;
      audit(sellerId, 'stripe_account_created', acct, meta.ip);
    }
    let url;
    try { url = await payments.accountLink(acct); } catch (e) { stripeFail(e, 'generar el enlace de registro'); }
    if (payments.name === 'simulated') applyAccount(await payments.retrieveAccount(acct));
    return { url };
  }

  async function connectStatus(sellerId) {
    const u = mustUser(sellerId);
    let a = null;
    if (u.stripe_account_id) { a = await payments.retrieveAccount(u.stripe_account_id); applyAccount(a); }
    const deposited = db.get("SELECT COUNT(*) n FROM orders WHERE seller_id = ? AND transfer_status = 'done' AND seller_net > 0", sellerId).n;
    return {
      ...stripeStatus(mustUser(sellerId)),
      bank: a && a.bank ? { name: a.bank.name, last4: a.bank.last4 } : null,
      payoutSchedule: a ? a.payoutSchedule : null,
      requirementsDue: a ? a.requirementsDue : 0,
      newSeller: deposited < NEW_SELLER_SALES,
    };
  }

  /** Reintenta los depósitos pendientes (vendedores listos, sin retención). Se ejecuta periódicamente. */
  async function releaseEligible() {
    const rows = db.all(
      `SELECT o.id FROM orders o JOIN users u ON u.id = o.seller_id
       WHERE o.status = 'delivered' AND o.transfer_status IS NULL AND o.hold = 0 AND o.seller_net > 0
       AND u.stripe_transfers_active = 1 AND u.suspended_at IS NULL ORDER BY o.delivered_at LIMIT 50`,
    );
    let done = 0;
    for (const { id } of rows) {
      try {
        const t = await transferOrder(id);
        if (t && t.amount > 0) {
          done++;
          notify(mustOrder(id).seller_id, `💸 Depositamos $${(t.amount / 100).toFixed(2)} del pedido #${id} a tu cuenta de Stripe.`, '#/tienda/ganancias');
        }
      } catch { /* sigue retenido; se reintenta en la siguiente ronda */ }
    }
    return done;
  }

  // ───────────────────────── Detalle de pedido ─────────────────────────
  function getOrder(userId, id) {
    const o = mustOrder(id);
    const u = mustUser(userId);
    if (o.buyer_id !== userId && o.seller_id !== userId && !isStaff(u)) fail(404, 'Pedido no encontrado');
    const viewerRole = o.buyer_id === userId ? 'buyer' : o.seller_id === userId ? 'seller' : 'admin';
    return { ...orderOut(o), viewerRole, pickupCode: viewerRole === 'buyer' && o.status === 'paid' ? o.pickup_code || null : null };
  }

  // ───────────────────────── Soporte ─────────────────────────
  function ticketOut(t) {
    const o = t.order_id ? db.get('SELECT id, title, status, hold FROM orders WHERE id = ?', t.order_id) : null;
    // Prioridad alta: dinero de por medio (pagos, pedidos retenidos) o más de 24 h sin respuesta.
    const urgent = t.status === 'open' && (['pago', 'pedido'].includes(t.category) || (o && o.hold) || now() - t.updated_at > DAY);
    return {
      id: t.id, category: t.category, categoryLabel: TICKET_CATEGORIES[t.category] || t.category, subject: t.subject,
      status: t.status, resolution: t.resolution, createdAt: t.created_at, updatedAt: t.updated_at,
      priority: urgent || (t.money && t.status === 'open') ? 'alta' : 'normal',
      channel: t.channel || 'human', money: !!t.money,
      assignee: t.assignee_id ? publicUser(userById(t.assignee_id)) : null,
      escalationReason: t.escalation_reason || null,
      firstResponseAt: t.first_response_at || null,
      user: publicUser(userById(t.user_id)),
      order: o ? { id: o.id, title: o.title, status: o.status, hold: !!o.hold } : null,
    };
  }
  const mustTicket = (userId, id) => {
    const t = db.get('SELECT * FROM tickets WHERE id = ?', Number(id));
    if (!t || (t.user_id !== userId && !isStaff(mustUser(userId)))) fail(404, 'Solicitud no encontrada');
    return t;
  };

  const evidence = (images) => {
    if (images === undefined || images === null) return null;
    if (!Array.isArray(images)) fail(400, 'Fotos inválidas');
    if (images.length > 3) fail(400, 'Máximo 3 fotos por mensaje');
    return images.length ? JSON.stringify(images.map((x) => imagePath(x, 'Foto'))) : null;
  };

  function createTicket(userId, { category, subject, body, orderId, images } = {}) {
    if (!TICKET_CATEGORIES[category]) fail(400, 'Elige una categoría');
    subject = str(subject, 120, 'Asunto', { min: 3 });
    body = str(body, 4000, 'Mensaje', { min: 5 });
    const open = db.get("SELECT COUNT(*) n FROM tickets WHERE user_id = ? AND status != 'closed'", userId).n;
    if (open >= 5) fail(429, 'Tienes 5 solicitudes abiertas. Espera respuesta antes de abrir otra.');
    let o = null;
    if (orderId) {
      o = mustOrder(orderId);
      if (o.buyer_id !== userId && o.seller_id !== userId) fail(403, 'Ese pedido no es tuyo');
    }
    let held = false;
    const photos = evidence(images);
    const id = db.tx(() => {
      const tid = db.insert(
        'INSERT INTO tickets (user_id, order_id, category, subject, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
        userId, o ? o.id : null, category, subject, now(), now(),
      );
      db.insert('INSERT INTO ticket_messages (ticket_id, user_id, body, created_at, images) VALUES (?, ?, ?, ?, ?)', tid, userId, body, now(), photos);
      // Protección al comprador: el depósito al vendedor se pausa mientras soporte revisa.
      if (o && category === 'pedido' && o.buyer_id === userId && ['paid', 'shipped', 'delivered'].includes(o.status) && o.transfer_status !== 'done') {
        db.run('UPDATE orders SET hold = 1 WHERE id = ?', o.id);
        held = true;
      }
      return tid;
    });
    if (held) notify(o.seller_id, `🛟 El comprador reportó un problema con el pedido #${o.id}. El depósito queda en pausa mientras soporte lo revisa.`, `#/pedido/${o.id}`);
    // Temas de dinero → equipo humano (con informe); lo demás lo contesta primero el asistente IA.
    const money = category === 'pago' || MONEY_RE.test(`${subject} ${body}`);
    const channel = ai && !money ? 'ai' : 'human';
    db.run('UPDATE tickets SET money = ?, channel = ? WHERE id = ?', money ? 1 : 0, channel, id);
    if (channel === 'ai') {
      setImmediate(() => aiTurn(id).catch((e) => console.error('Asistente IA', id, e && e.message)));
    } else {
      notifyStaff(`${money ? '💰' : '🛟'} Nueva solicitud #${id}${money ? ' (dinero)' : ''}: ${subject}`, `#/soporte/${id}`, { money });
      if (ai) setImmediate(() => aiReport(id).catch(() => {}));
    }
    audit(userId, 'ticket_created', `#${id}${held ? ' (pedido retenido)' : ''}`);
    return getTicket(userId, id);
  }

  function getTicket(userId, id) {
    const t = mustTicket(userId, id);
    const staffView = isStaff(mustUser(userId)) && t.user_id !== userId;
    const messages = db.all(
      `SELECT m.id, m.body, m.is_staff, m.is_ai, m.internal, m.user_id, m.created_at, m.images, u.username FROM ticket_messages m LEFT JOIN users u ON u.id = m.user_id
       WHERE m.ticket_id = ? ${staffView ? '' : 'AND m.internal = 0'} ORDER BY m.id`, t.id,
    ).map((m) => ({
      id: m.id, body: m.body, isStaff: !!m.is_staff, isAi: !!m.is_ai, internal: !!m.internal, mine: m.user_id === userId,
      author: m.is_ai ? 'Asistente Remate Live (IA)' : m.is_staff ? (staffView && m.username ? `Soporte · @${m.username}` : 'Soporte Remate Live') : `@${m.username}`,
      createdAt: m.created_at, images: parseJson(m.images) || [],
    }));
    const viewer = mustUser(userId);
    return {
      ...ticketOut(t), messages, canStaff: staffView, canMoney: canMoney(viewer),
      aiReport: staffView ? parseJson(t.ai_summary) : null,
      canAskHuman: !staffView && t.channel === 'ai' && t.status !== 'closed',
    };
  }

  function listTickets(userId) {
    return db.all('SELECT * FROM tickets WHERE user_id = ? ORDER BY updated_at DESC LIMIT 100', userId).map(ticketOut);
  }

  function replyTicket(userId, id, { body, images } = {}) {
    const t = mustTicket(userId, id);
    if (t.status === 'closed') fail(400, 'La solicitud está cerrada; abre una nueva si lo necesitas');
    body = str(body, 4000, 'Mensaje', { min: 2 });
    const staff = t.user_id !== userId; // solo un admin puede responder una solicitud ajena
    db.insert('INSERT INTO ticket_messages (ticket_id, user_id, is_staff, body, created_at, images) VALUES (?, ?, ?, ?, ?, ?)', t.id, userId, staff ? 1 : 0, body, now(), evidence(images));
    db.run('UPDATE tickets SET status = ?, updated_at = ? WHERE id = ?', staff ? 'answered' : 'open', now(), t.id);
    if (staff) {
      // Una persona tomó el caso: la IA deja de contestar y queda asignado a quien respondió.
      db.run("UPDATE tickets SET channel = 'human', first_response_at = COALESCE(first_response_at, ?), assignee_id = COALESCE(assignee_id, ?) WHERE id = ?", now(), userId, t.id);
      notify(t.user_id, `💬 Soporte respondió tu solicitud #${t.id}: ${t.subject}`, `#/soporte/${t.id}`);
    } else if (t.channel === 'ai' && ai) {
      setImmediate(() => aiTurn(t.id).catch((e) => console.error('Asistente IA', t.id, e && e.message)));
    } else if (t.assignee_id) {
      notify(t.assignee_id, `💬 @${mustUser(userId).username} respondió en la solicitud #${t.id}`, `#/soporte/${t.id}`);
    } else {
      notifyStaff(`💬 Nueva respuesta en la solicitud #${t.id}`, `#/soporte/${t.id}`, { money: !!t.money });
    }
    return getTicket(userId, t.id);
  }

  async function closeTicket(userId, id, { resolution } = {}) {
    const t = mustTicket(userId, id);
    if (t.status === 'closed') return getTicket(userId, t.id);
    const note = str(resolution || (t.user_id === userId ? 'Cerrada por el usuario' : 'Resuelta por soporte'), 300, 'Resolución', { required: false });
    db.run("UPDATE tickets SET status = 'closed', resolution = ?, updated_at = ?, resolved_by = ? WHERE id = ?", note, now(), t.user_id === userId ? null : userId, t.id);
    // Si el comprador cierra su propia solicitud, el depósito del pedido se reanuda.
    if (t.order_id && t.user_id === userId) {
      const o = mustOrder(t.order_id);
      const otherOpen = db.get("SELECT 1 FROM tickets WHERE order_id = ? AND status != 'closed'", o.id);
      if (o.hold && !otherOpen) {
        db.run('UPDATE orders SET hold = 0 WHERE id = ?', o.id);
        notify(o.seller_id, `✅ El comprador cerró su reporte del pedido #${o.id}. El depósito se reanuda.`, `#/pedido/${o.id}`);
        if (o.status === 'delivered') await releaseFunds(o.id);
      }
    }
    if (t.user_id !== userId) notify(t.user_id, `✅ Tu solicitud #${t.id} se cerró: ${note}`, `#/soporte/${t.id}`);
    return getTicket(userId, t.id);
  }


  // ───────────────────────── Asistente IA y equipo de soporte ─────────────────────────
  const MONEY_RE = /reembols|devoluci[oó]n|devu[eé]lv|cobr|cargo|me descontaron|pago|pagu[eé]|dinero|tarjeta|dep[oó]sito|retiro|transferencia|clabe|disputa|contracargo|fraude|estafa/i;
  const MAX_AI_TURNS = 4;
  const MAX_AI_PER_DAY = 20;

  /** Contexto para la IA: solo datos de quien pregunta (nunca de otros usuarios). */
  function aiContext(t) {
    const u = mustUser(t.user_id);
    const st = (o) => ({ pending_payment: 'por pagar', paid: 'pagado', shipped: 'enviado', delivered: 'entregado', cancelled: 'cancelado' }[o.status] || o.status);
    const orders = db.all('SELECT * FROM orders WHERE buyer_id = ? OR seller_id = ? ORDER BY (id = ?) DESC, id DESC LIMIT 10', u.id, u.id, t.order_id || 0).map((o) => [
      `Pedido #${o.id} (${o.buyer_id === u.id ? 'compra' : 'venta'}): "${o.title}", ${money(o.price * o.quantity)} + envío ${money(o.shipping_cost)}, ${st(o)}`,
      o.paid_at ? `pagado ${new Date(o.paid_at).toLocaleDateString('es-MX')}` : '',
      o.shipped_at ? `enviado ${new Date(o.shipped_at).toLocaleDateString('es-MX')} por ${o.carrier} guía ${o.tracking}` : '',
      o.delivered_at ? `entregado ${new Date(o.delivered_at).toLocaleDateString('es-MX')}` : '',
      o.hold ? 'en revisión de soporte' : '', o.refund_id ? 'reembolsado' : '',
      o.fulfillment === 'pickup' ? 'entrega en persona' : '',
    ].filter(Boolean).join(', '));
    return [
      `Usuario @${u.username}, cuenta desde ${new Date(u.created_at).toLocaleDateString('es-MX')}, faltas: ${u.strikes}, verificación en dos pasos: ${u.totp_enabled ? 'sí' : 'no'}, tarjeta para pujar: ${u.card_pm ? 'sí' : 'no'}, vende con Stripe: ${u.stripe_transfers_active ? 'activo' : u.stripe_account_id ? 'pendiente' : 'no'}.`,
      `Solicitud #${t.id}, tema: ${TICKET_CATEGORIES[t.category] || t.category}, asunto: "${t.subject}"${t.order_id ? `, sobre el pedido #${t.order_id}` : ''}.`,
      orders.length ? `Pedidos recientes:\n- ${orders.join('\n- ')}` : 'Sin pedidos.',
    ].join('\n');
  }
  const aiMessages = (t) => db.all('SELECT * FROM ticket_messages WHERE ticket_id = ? AND internal = 0 ORDER BY id', t.id)
    .map((m) => ({ fromUser: m.user_id === t.user_id && !m.is_staff, isAi: !!m.is_ai, body: m.body }));

  function escalate(t, reason, { money: isMoney = false, summary = '' } = {}) {
    const r = db.run(
      "UPDATE tickets SET channel = 'human', escalated_at = COALESCE(escalated_at, ?), escalation_reason = ?, money = MAX(money, ?), status = 'open', updated_at = ? WHERE id = ? AND channel = 'ai'",
      now(), String(reason || '').slice(0, 200), isMoney ? 1 : 0, now(), t.id,
    );
    if (!r.changes) return;
    if (summary) db.run('UPDATE tickets SET ai_summary = COALESCE(ai_summary, ?) WHERE id = ?', JSON.stringify({ summary, recommendation: '', facts: [], risks: [], customerAsks: '' }), t.id);
    audit(t.user_id, 'ticket_escalated', `#${t.id}: ${reason}`);
    notifyStaff(`${isMoney ? '💰' : '🙋'} La solicitud #${t.id} pasó a una persona: ${reason}`, `#/soporte/${t.id}`, { money: isMoney });
    if (ai) setImmediate(() => aiReport(t.id).catch(() => {}));
  }

  /** Un turno del asistente IA: responde o pasa el caso al equipo humano. */
  async function aiTurn(ticketId) {
    let t = db.get('SELECT * FROM tickets WHERE id = ?', ticketId);
    if (!ai || !t || t.channel !== 'ai' || t.status === 'closed') return null;
    const today = db.get("SELECT COUNT(*) n FROM ticket_messages m JOIN tickets k ON k.id = m.ticket_id WHERE k.user_id = ? AND m.is_ai = 1 AND m.created_at > ?", t.user_id, now() - DAY).n;
    if (t.ai_turns >= MAX_AI_TURNS || today >= MAX_AI_PER_DAY) { escalate(t, 'El asistente ya respondió varias veces sin resolverlo'); return null; }
    let out;
    try {
      out = await ai.respond({ context: aiContext(t), messages: aiMessages(t) });
    } catch (e) {
      console.error('Asistente IA (error de API)', ticketId, e && e.message);
      escalate(t, 'El asistente no está disponible');
      return null;
    }
    t = db.get('SELECT * FROM tickets WHERE id = ?', ticketId);
    if (t.channel !== 'ai' || t.status === 'closed') return null; // una persona lo tomó mientras tanto
    const reply = String(out.reply || '').trim().slice(0, 2000);
    if (reply) {
      db.insert('INSERT INTO ticket_messages (ticket_id, user_id, is_staff, is_ai, body, created_at) VALUES (?, NULL, 1, 1, ?, ?)', t.id, reply, now());
      db.run("UPDATE tickets SET ai_turns = ai_turns + 1, status = 'answered', updated_at = ?, first_response_at = COALESCE(first_response_at, ?) WHERE id = ?", now(), now(), t.id);
      notify(t.user_id, `🤖 El asistente respondió tu solicitud #${t.id}: ${t.subject}`, `#/soporte/${t.id}`);
    }
    if (out.escalate || out.money) escalate(t, out.reason || (out.money ? 'Tema de dinero' : 'Requiere una persona'), { money: !!out.money, summary: out.summary });
    return out;
  }

  /** Informe interno (IA) para casos que atiende una persona. Se guarda en el ticket. */
  async function aiReport(ticketId) {
    const t = db.get('SELECT * FROM tickets WHERE id = ?', ticketId);
    if (!ai || !t) return null;
    const r = await ai.report({ context: `${aiContext(t)}\n\n${reportFacts(t)}`, messages: aiMessages(t) });
    if (r) db.run('UPDATE tickets SET ai_summary = ? WHERE id = ?', JSON.stringify(r), t.id);
    return r;
  }

  /** Datos de pagos para el informe (montos, referencias de Stripe, riesgo, disputas). */
  function reportFacts(t) {
    const ps = db.all('SELECT * FROM payments WHERE buyer_id = ? ORDER BY id DESC LIMIT 8', t.user_id);
    return ps.length ? `Pagos recientes:\n- ${ps.map((p) => `Pago #${p.id}: ${money(p.amount)}, estado ${p.status}${p.payment_intent ? `, ref ${p.payment_intent}` : ''}${p.risk_level ? `, riesgo ${p.risk_level}` : ''}${p.disputed ? ', EN DISPUTA' : ''}, ${new Date(p.created_at).toLocaleDateString('es-MX')}`).join('\n- ')}` : 'Sin pagos.';
  }

  /** La persona pide hablar con alguien del equipo. */
  function requestHuman(userId, ticketId) {
    const t = mustTicket(userId, ticketId);
    if (t.user_id !== userId) fail(404, 'Solicitud no encontrada');
    if (t.channel !== 'ai') return getTicket(userId, t.id);
    db.insert('INSERT INTO ticket_messages (ticket_id, user_id, is_staff, is_ai, body, created_at) VALUES (?, NULL, 1, 1, ?, ?)', t.id, 'Listo, pasé tu caso a una persona del equipo. Te responderá aquí mismo.', now());
    escalate(t, 'La persona pidió hablar con alguien del equipo', { money: !!t.money || MONEY_RE.test(t.subject) });
    return getTicket(userId, t.id);
  }

  function assertStaff(userId) {
    const u = mustUser(userId);
    if (['support', 'finance'].includes(u.role) && staffLocked(u)) fail(403, 'Activa la verificación en dos pasos para usar el centro de soporte (Cuenta → Seguridad).', 'staff_2fa_required');
    if (!isStaff(u)) fail(403, 'Solo el equipo de soporte');
    return u;
  }

  /** Consola del equipo: colas de trabajo. */
  function staffQueue(staffId, { queue = 'mine' } = {}) {
    const me = assertStaff(staffId);
    const W = {
      mine: ["t.assignee_id = ? AND t.status != 'closed'", [me.id]],
      unassigned: ["t.assignee_id IS NULL AND t.channel = 'human' AND t.status != 'closed'", []],
      money: ["t.money = 1 AND t.status != 'closed'", []],
      ai: ["t.channel = 'ai' AND t.status != 'closed'", []],
      closed: ["t.status = 'closed'", []],
      all: ["t.status != 'closed'", []],
    };
    const [where, args] = W[queue] || W.mine;
    const counts = Object.fromEntries(Object.entries(W).map(([k, [w, a]]) => [k, db.get(`SELECT COUNT(*) n FROM tickets t WHERE ${w}`, ...a).n]));
    const rank = (x) => (x.status === 'open' ? (x.priority === 'alta' ? 0 : 1) : x.status === 'answered' ? 2 : 3);
    const list = db.all(`SELECT * FROM tickets t WHERE ${where} ORDER BY t.updated_at DESC LIMIT 200`, ...args).map(ticketOut)
      .sort((a, b) => rank(a) - rank(b) || (a.status === 'open' ? a.updatedAt - b.updatedAt : b.updatedAt - a.updatedAt));
    return { me: { id: me.id, role: me.role, canMoney: canMoney(me) }, counts, tickets: list };
  }

  function assignTicket(staffId, ticketId, { to } = {}) {
    const me = assertStaff(staffId);
    const t = mustTicket(staffId, ticketId);
    let target = null;
    if (to === 'me') target = me.id;
    else if (to) { const u = mustUser(Number(to)); if (!isStaff(u)) fail(400, 'Esa persona no es del equipo'); target = u.id; }
    db.run("UPDATE tickets SET assignee_id = ?, channel = CASE WHEN ? IS NOT NULL THEN 'human' ELSE channel END, updated_at = ? WHERE id = ?", target, target, now(), t.id);
    audit(staffId, 'ticket_assigned', `#${t.id} → ${target ? `#${target}` : 'sin asignar'}`);
    if (target && target !== me.id) notify(target, `📌 @${me.username} te asignó la solicitud #${t.id}: ${t.subject}`, `#/soporte/${t.id}`);
    return getTicket(staffId, t.id);
  }

  function addInternalNote(staffId, ticketId, { body } = {}) {
    assertStaff(staffId);
    const t = mustTicket(staffId, ticketId);
    const text = str(body, 2000, 'Nota', { min: 2 });
    db.insert('INSERT INTO ticket_messages (ticket_id, user_id, is_staff, internal, body, created_at) VALUES (?, ?, 1, 1, ?, ?)', t.id, staffId, text, now());
    return getTicket(staffId, t.id);
  }

  /** Informe completo del caso para el equipo (datos reales + resumen de la IA si existe). */
  function ticketReport(staffId, ticketId) {
    const me = assertStaff(staffId);
    const t = mustTicket(staffId, ticketId);
    const u = mustUser(t.user_id);
    const n = (sql, ...p) => db.get(sql, ...p).n || 0;
    const orders = db.all('SELECT * FROM orders WHERE buyer_id = ? OR seller_id = ? ORDER BY (id = ?) DESC, id DESC LIMIT 12', u.id, u.id, t.order_id || 0).map((o) => {
      const p = o.payment_id ? db.get('SELECT * FROM payments WHERE id = ?', o.payment_id) : null;
      return {
        ...orderOut(o), role: o.buyer_id === u.id ? 'compra' : 'venta',
        payment: p ? { id: p.id, amount: p.amount, status: p.status, provider: p.provider, intent: p.payment_intent, charge: p.charge_id, risk: p.risk_level, disputed: !!p.disputed } : null,
        transferId: o.transfer_id, refundId: o.refund_id,
      };
    });
    const flags = [];
    if (now() - u.created_at < 7 * DAY) flags.push('Cuenta creada hace menos de 7 días');
    if (u.strikes) flags.push(`${u.strikes} falta(s) por no pagar`);
    if (u.suspended_at) flags.push('Cuenta suspendida');
    if (!u.totp_enabled) flags.push('Sin verificación en dos pasos');
    const risky = n("SELECT COUNT(*) n FROM payments WHERE buyer_id = ? AND risk_level IN ('elevated','highest')", u.id);
    if (risky) flags.push(`${risky} pago(s) con riesgo de fraude según Stripe`);
    const disputes = n('SELECT COUNT(*) n FROM payments WHERE buyer_id = ? AND disputed = 1', u.id);
    if (disputes) flags.push(`${disputes} disputa(s) con el banco`);
    if (db.get("SELECT 1 FROM audit_log WHERE user_id = ? AND action = 'payout_bank_changed' AND created_at > ?", u.id, now() - 14 * DAY)) flags.push('Cambió su cuenta de depósito en los últimos 14 días');
    if (db.get("SELECT 1 FROM audit_log WHERE user_id = ? AND action = 'shill_suspect'", u.id)) flags.push('Marcado por posible puja del propio vendedor');
    const prev = db.all('SELECT * FROM tickets WHERE user_id = ? AND id != ? ORDER BY id DESC LIMIT 5', u.id, t.id).map(ticketOut);
    audit(staffId, 'ticket_report', `#${t.id}`);
    return {
      generatedAt: now(), generatedBy: me.username, ticket: ticketOut(t), aiReport: parseJson(t.ai_summary),
      user: {
        ...publicUser(u), createdAt: u.created_at, role: u.role, strikes: u.strikes, suspended: !!u.suspended_at, twoFactor: !!u.totp_enabled,
        card: cardOf(u), stripe: stripeStatus(u), bank: u.stripe_bank_label, badges: badgesOf(u.id),
        purchases: n("SELECT COUNT(*) n FROM orders WHERE buyer_id = ? AND paid_at IS NOT NULL", u.id),
        sales: n("SELECT COUNT(*) n FROM orders WHERE seller_id = ? AND paid_at IS NOT NULL", u.id),
        previousTickets: n('SELECT COUNT(*) n FROM tickets WHERE user_id = ?', u.id) - 1,
      },
      flags, orders, previousTickets: prev,
      activity: db.all('SELECT action, detail, ip, created_at FROM audit_log WHERE user_id = ? ORDER BY id DESC LIMIT 20', u.id)
        .map((a) => ({ action: a.action, detail: a.detail, ip: a.ip, createdAt: a.created_at })),
      canMoney: canMoney(me),
    };
  }

  async function regenerateReport(staffId, ticketId) {
    assertStaff(staffId);
    const t = mustTicket(staffId, ticketId);
    if (!ai) fail(503, 'El asistente IA no está configurado (falta ANTHROPIC_API_KEY)');
    const r = await aiReport(t.id);
    if (!r) fail(502, 'El asistente no pudo generar el resumen; intenta de nuevo');
    return ticketReport(staffId, t.id);
  }

  /** Administración: equipo, roles y desempeño. */
  function adminTeam(adminId) {
    assertAdmin(adminId);
    const since = now() - 30 * DAY;
    const team = db.all("SELECT * FROM users WHERE role IN ('support','finance','admin') AND deleted_at IS NULL ORDER BY role, username").map((u) => {
      const r = db.get(
        `SELECT COUNT(*) n, AVG(first_response_at - created_at) frt FROM tickets WHERE resolved_by = ? AND updated_at > ?`, u.id, since,
      );
      return {
        ...staffOut(u),
        open: db.get("SELECT COUNT(*) n FROM tickets WHERE assignee_id = ? AND status != 'closed'", u.id).n,
        resolved30d: r.n, avgFirstResponseMin: r.frt ? Math.round(r.frt / 60000) : null,
      };
    });
    const total = db.get('SELECT COUNT(*) n FROM tickets WHERE created_at > ?', since).n;
    const aiOnly = db.get("SELECT COUNT(*) n FROM tickets WHERE created_at > ? AND status = 'closed' AND channel = 'ai'", since).n;
    const frt = db.get('SELECT AVG(first_response_at - created_at) v FROM tickets WHERE created_at > ? AND first_response_at IS NOT NULL', since).v;
    return {
      team, aiEnabled: !!ai, aiModel: ai ? ai.model : null,
      stats: {
        tickets30d: total, resolvedByAi: aiOnly, aiPct: total ? Math.round((aiOnly / total) * 100) : 0,
        avgFirstResponseMin: frt ? Math.round(frt / 60000) : null,
        open: db.get("SELECT COUNT(*) n FROM tickets WHERE status != 'closed'").n,
        money: db.get("SELECT COUNT(*) n FROM tickets WHERE money = 1 AND status != 'closed'").n,
        unassigned: db.get("SELECT COUNT(*) n FROM tickets WHERE assignee_id IS NULL AND channel = 'human' AND status != 'closed'").n,
      },
    };
  }

  /** Contraseña temporal legible (sin 0/O ni 1/l/I): xxxx-xxxx-xxxx. */
  function tempPassword() {
    const A = 'ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
    const b = crypto.randomBytes(12);
    let out = '';
    for (let i = 0; i < 12; i++) out += (i && i % 4 === 0 ? '-' : '') + A[b[i] % A.length];
    return out;
  }
  const STAFF_LABELS = { support: 'Soporte', finance: 'Finanzas' };
  function staffOut(u) {
    const last = db.get("SELECT MAX(created_at) t FROM audit_log WHERE user_id = ? AND action = 'login'", u.id).t;
    const by = u.created_by ? userById(u.created_by) : null;
    return {
      ...publicUser(u), role: u.role, twoFactor: !!u.totp_enabled, suspended: !!u.suspended_at,
      mustChangePassword: !!u.must_change_password, lastLoginAt: last || null, createdAt: u.created_at,
      createdBy: by ? by.username : null,
    };
  }
  /**
   * Administración crea una cuenta de personal (soporte o finanzas) con usuario y contraseña.
   * Si no se da contraseña se genera una temporal; en ambos casos se pide cambiarla al primer inicio.
   */
  function createStaffAccount(adminId, { username, displayName, role, password, code } = {}) {
    assertAdmin(adminId);
    requireSecondFactor(adminId, code);
    if (!STAFF_LABELS[role]) fail(400, 'Rol inválido (soporte o finanzas)');
    username = str(username, 24, 'Usuario', { min: 3 });
    if (!/^[a-zA-Z0-9_.]+$/.test(username)) fail(400, 'Usuario: solo letras, números, punto y guion bajo');
    if (db.get('SELECT 1 FROM users WHERE username = ?', username)) fail(409, 'Ese usuario ya existe');
    const pw = password ? checkPassword(password, username) : tempPassword();
    const id = db.insert(
      `INSERT INTO users (username, display_name, password_hash, avatar_color, created_at, role, must_change_password, created_by)
       VALUES (?, ?, ?, ?, ?, ?, 1, ?)`,
      username, str(displayName || username, 40, 'Nombre'), hashPassword(pw), AVATAR_COLORS[randomInt(AVATAR_COLORS.length)], now(), role, adminId,
    );
    audit(adminId, 'staff_created', `@${username} (${STAFF_LABELS[role]})`);
    notify(id, `🎧 Bienvenido al equipo de Remate Live (${STAFF_LABELS[role]}). Activa la verificación en dos pasos en Cuenta → Seguridad.`, '#/equipo');
    return { user: staffOut(userById(id)), password: pw };
  }
  /** Restablece la contraseña de alguien del personal: cierra sus sesiones y le pide cambiarla al entrar. */
  function resetStaffPassword(adminId, userId, { password, code } = {}) {
    const admin = assertAdmin(adminId);
    requireSecondFactor(adminId, code);
    const u = mustUser(Number(userId));
    if (!STAFF_LABELS[u.role]) fail(400, 'Solo puedes restablecer contraseñas del personal (soporte o finanzas)');
    if (u.id === admin.id) fail(400, 'Cambia tu propia contraseña en Cuenta → Seguridad');
    const pw = password ? checkPassword(password, u.username) : tempPassword();
    db.run('UPDATE users SET password_hash = ?, must_change_password = 1, failed_logins = 0, locked_until = NULL WHERE id = ?', hashPassword(pw), u.id);
    db.run('DELETE FROM sessions WHERE user_id = ?', u.id);
    db.run('DELETE FROM push_subscriptions WHERE user_id = ?', u.id); // sin sesiones, ningún aparato recibe avisos
    for (const [k] of tries) if (k.endsWith(`|${u.username.toLowerCase()}`)) tries.delete(k);
    audit(adminId, 'staff_password_reset', `@${u.username}`);
    notify(u.id, '🔐 Administración restableció tu contraseña. Al entrar te pediremos una nueva.', '#/cuenta');
    return { ok: true, password: pw };
  }
  /** Cambia el nombre visible de alguien del personal. */
  function updateStaff(adminId, userId, { displayName } = {}) {
    assertAdmin(adminId);
    const u = mustUser(Number(userId));
    if (!STAFF_LABELS[u.role]) fail(400, 'Solo se edita al personal');
    db.run('UPDATE users SET display_name = ? WHERE id = ?', str(displayName, 40, 'Nombre', { min: 2 }), u.id);
    audit(adminId, 'staff_updated', `@${u.username}`);
    return staffOut(userById(u.id));
  }

  /** Asigna un rol del equipo. "admin" solo se da desde el servidor (npm run admin). */
  function adminSetRole(adminId, userId, { role, code } = {}) {
    const admin = assertAdmin(adminId);
    requireSecondFactor(adminId, code);
    if (!['user', 'support', 'finance'].includes(role)) fail(400, 'Rol inválido (usuario, soporte o finanzas)');
    const u = mustUser(Number(userId));
    if (u.role === 'admin') fail(400, 'Un administrador solo se cambia desde el servidor');
    if (u.id === admin.id) fail(400, 'No puedes cambiar tu propio rol');
    db.run('UPDATE users SET role = ? WHERE id = ?', role, u.id);
    if (role === 'user') db.run("UPDATE tickets SET assignee_id = NULL WHERE assignee_id = ? AND status != 'closed'", u.id);
    audit(adminId, 'role_changed', `@${u.username}: ${u.role} → ${role}`);
    const label = { user: 'usuario', support: 'soporte', finance: 'finanzas' }[role];
    notify(u.id, role === 'user' ? 'Tu acceso al equipo de soporte se retiró.' : `🎧 Ahora eres parte del equipo de Remate Live (${label}). Entra a Cuenta → Centro de soporte. Activa la verificación en dos pasos.`, role === 'user' ? '#/' : '#/equipo');
    return { ok: true, role };
  }

  async function connectDashboard(sellerId, { code } = {}) {
    requireSecondFactor(sellerId, code);
    const u = mustUser(sellerId);
    if (!u.stripe_account_id) fail(409, 'Conecta tu cuenta de Stripe primero');
    const url = await payments.loginLink(u.stripe_account_id);
    if (!url) fail(400, 'El panel de Stripe no está disponible en modo de prueba');
    return { url };
  }

  // ───────────────────────── Moderación y administración ─────────────────────────
  function banUser(sellerId, userId, on = true) {
    userId = Number(userId);
    if (userId === sellerId) fail(400, 'No puedes bloquearte a ti mismo');
    const target = mustUser(userId);
    if (on) db.run('INSERT OR IGNORE INTO show_bans (seller_id, user_id, created_at) VALUES (?, ?, ?)', sellerId, userId, now());
    else db.run('DELETE FROM show_bans WHERE seller_id = ? AND user_id = ?', sellerId, userId);
    audit(sellerId, on ? 'ban' : 'unban', `@${target.username}`);
    return { banned: !!on, user: publicUser(target) };
  }

  function listBans(sellerId) {
    return db.all('SELECT u.* FROM show_bans b JOIN users u ON u.id = b.user_id WHERE b.seller_id = ? ORDER BY b.created_at DESC', sellerId).map(publicUser);
  }

  function report(userId, { targetType, targetId, reason } = {}) {
    if (!REPORT_TARGETS.includes(targetType)) fail(400, 'Tipo de reporte inválido');
    const id = Number(targetId);
    const table = { user: 'users', show: 'shows', listing: 'listings' }[targetType];
    if (!db.get(`SELECT 1 FROM ${table} WHERE id = ?`, id)) fail(404, 'No encontrado');
    reason = str(reason, 500, 'Motivo', { min: 3 });
    const recent = db.get('SELECT COUNT(*) n FROM reports WHERE reporter_id = ? AND created_at > ?', userId, now() - DAY).n;
    if (recent >= 20) fail(429, 'Has enviado demasiados reportes hoy');
    const rid = db.insert('INSERT INTO reports (reporter_id, target_type, target_id, reason, created_at) VALUES (?, ?, ?, ?, ?)', userId, targetType, id, reason, now());
    notifyAdmins(`🚩 Nuevo reporte #${rid} (${targetType})`);
    return { id: rid };
  }

  function assertAdmin(userId) {
    const u = mustUser(userId);
    if (u.role !== 'admin') fail(403, 'Solo administradores');
    return u;
  }

  function adminOverview(adminId) {
    assertAdmin(adminId);
    const n = (sql, ...p) => db.get(sql, ...p).n || 0;
    return {
      users: n('SELECT COUNT(*) n FROM users'),
      suspended: n('SELECT COUNT(*) n FROM users WHERE suspended_at IS NOT NULL'),
      liveShows: n("SELECT COUNT(*) n FROM shows WHERE status = 'live'"),
      gmv: n("SELECT SUM(price * quantity) n FROM orders WHERE status IN ('paid','shipped','delivered')"),
      commission: n("SELECT SUM(commission) n FROM orders WHERE status IN ('paid','shipped','delivered')"),
      ordersByStatus: Object.fromEntries(db.all('SELECT status, COUNT(*) n FROM orders GROUP BY status').map((r) => [r.status, r.n])),
      openReports: n("SELECT COUNT(*) n FROM reports WHERE status = 'open'"),
      paymentsInReview: db.all("SELECT id, buyer_id buyerId, amount, payment_intent paymentIntent, created_at createdAt FROM payments WHERE status = 'review' ORDER BY id DESC LIMIT 50").map((r) => ({ ...r })),
      disputed: db.all('SELECT id, buyer_id buyerId, amount, payment_intent paymentIntent FROM payments WHERE disputed = 1 ORDER BY id DESC LIMIT 50').map((r) => ({ ...r })),
      provider: payments.name,
      newUsers7d: n('SELECT COUNT(*) n FROM users WHERE created_at > ?', now() - 7 * DAY),
      openTickets: n("SELECT COUNT(*) n FROM tickets WHERE status = 'open'"),
      heldOrders: n('SELECT COUNT(*) n FROM orders WHERE hold = 1'),
      lockedAccounts: n('SELECT COUNT(*) n FROM users WHERE locked_until > ?', now()),
      failedCharges: n("SELECT COUNT(*) n FROM orders WHERE status = 'pending_payment' AND charge_status IN ('failed','action_required')"),
      pendingDeposits: n("SELECT COUNT(*) n FROM orders WHERE status = 'delivered' AND transfer_status IS NULL AND seller_net > 0 AND hold = 0 AND delivered_at < ?", now() - 4 * DAY),
      urgentTickets: n("SELECT COUNT(*) n FROM tickets WHERE status = 'open' AND (category IN ('pago','pedido') OR updated_at < ?)", now() - DAY),
      riskyPayments: n("SELECT COUNT(*) n FROM payments WHERE risk_level IN ('elevated','highest') AND created_at > ?", now() - 30 * DAY),
      failedLogins24h: n("SELECT COUNT(*) n FROM audit_log WHERE action IN ('login_failed','2fa_failed') AND created_at > ?", now() - DAY),
      lateShipments: n("SELECT COUNT(*) n FROM orders WHERE status = 'paid' AND fulfillment = 'ship' AND paid_at < ?", now() - SHIP_BY_MS),
      salesByDay: (() => {
        const start = new Date(now());
        start.setHours(0, 0, 0, 0);
        start.setDate(start.getDate() - 13);
        const rows = db.all(
          "SELECT paid_at, price * quantity amount FROM orders WHERE paid_at >= ? AND status IN ('paid','shipped','delivered')", start.getTime(),
        );
        const days = Array.from({ length: 14 }, (_, i) => { const d = new Date(start); d.setDate(d.getDate() + i); return { day: d.getTime(), amount: 0, orders: 0 }; });
        for (const r of rows) {
          const i = days.findIndex((d, k) => r.paid_at >= d.day && (k === 13 || r.paid_at < days[k + 1].day));
          if (i >= 0) { days[i].amount += r.amount; days[i].orders++; }
        }
        return days;
      })(),
    };
  }

  function adminUsers(adminId, q = '') {
    assertAdmin(adminId);
    const like = `%${String(q || '').trim().slice(0, 40)}%`;
    return db.all(
      `SELECT u.*, (SELECT COUNT(*) FROM orders o WHERE o.seller_id = u.id AND o.status IN ('paid','shipped','delivered')) sales,
       (SELECT COUNT(*) FROM orders o WHERE o.buyer_id = u.id AND o.status IN ('paid','shipped','delivered')) purchases
       FROM users u WHERE u.deleted_at IS NULL AND (u.username LIKE ? OR u.display_name LIKE ?) ORDER BY u.id DESC LIMIT 50`, like, like,
    ).map((u) => ({
      ...publicUser(u), role: u.role, suspended: !!u.suspended_at, strikes: u.strikes, createdAt: u.created_at,
      sales: u.sales, purchases: u.purchases, stripe: stripeStatus(u), twoFactor: !!u.totp_enabled, bank: u.stripe_bank_label,
    }));
  }

  function adminResetStrikes(adminId, userId) {
    assertAdmin(adminId);
    const u = mustUser(Number(userId));
    db.run('UPDATE users SET strikes = 0 WHERE id = ?', u.id);
    audit(adminId, 'strikes_reset', `@${u.username}`);
    return { ok: true };
  }

  function adminTickets(adminId, status) {
    assertAdmin(adminId);
    const where = status && ['open', 'answered', 'closed'].includes(status) ? 'WHERE status = ?' : '';
    const rank = (t) => (t.status === 'open' ? (t.priority === 'alta' ? 0 : 1) : t.status === 'answered' ? 2 : 3);
    return db.all(`SELECT * FROM tickets ${where} ORDER BY updated_at DESC LIMIT 200`, ...(where ? [status] : [])).map(ticketOut)
      // Abiertas urgentes primero; dentro de cada grupo, la que lleva más tiempo esperando.
      .sort((a, b) => rank(a) - rank(b) || (a.status === 'open' ? a.updatedAt - b.updatedAt : b.updatedAt - a.updatedAt));
  }

  /** Centro de seguridad: cuentas bloqueadas, ataques recientes, pagos riesgosos y cambios sensibles. */
  function adminSecurity(adminId) {
    assertAdmin(adminId);
    const since = now() - DAY;
    const failures = db.all(
      "SELECT a.ip, COUNT(*) n, COUNT(DISTINCT a.user_id) users, MAX(a.created_at) last FROM audit_log a WHERE a.action IN ('login_failed','2fa_failed') AND a.created_at > ? GROUP BY a.ip ORDER BY n DESC LIMIT 10", since,
    );
    const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
    const sellers = db.get("SELECT COUNT(*) n, SUM(totp_enabled) f FROM users WHERE deleted_at IS NULL AND id IN (SELECT DISTINCT seller_id FROM listings)");
    return {
      failedLogins24h: db.get("SELECT COUNT(*) n FROM audit_log WHERE action IN ('login_failed','2fa_failed') AND created_at > ?", since).n,
      lockedAccounts: db.all('SELECT id, username, failed_logins, locked_until FROM users WHERE locked_until > ? ORDER BY locked_until DESC LIMIT 50', now())
        .map((u) => ({ id: u.id, username: u.username, failedLogins: u.failed_logins, lockedUntil: u.locked_until })),
      suspiciousIps: failures.map((r) => ({ ip: r.ip || '?', attempts: r.n, accounts: r.users, last: r.last })),
      twoFactor: {
        adminsWithout: db.all("SELECT username FROM users WHERE role = 'admin' AND totp_enabled = 0 AND deleted_at IS NULL").map((r) => r.username),
        sellersPct: pct(sellers.f || 0, sellers.n),
      },
      shillSuspects: db.all(
        `SELECT a.id, a.created_at, s.username seller, l.title FROM auctions a JOIN users s ON s.id = a.seller_id LEFT JOIN listings l ON l.id = a.listing_id
         WHERE a.flagged = 1 ORDER BY a.id DESC LIMIT 20`,
      ).map((r) => ({
        auctionId: r.id, seller: r.seller, title: r.title, createdAt: r.created_at,
        bidders: db.all("SELECT DISTINCT u.username FROM audit_log al JOIN users u ON u.id = al.user_id WHERE al.action = 'shill_suspect' AND al.detail LIKE ?", `subasta #${r.id} %`).map((x) => x.username),
      })),
      riskyPayments: db.all("SELECT id, buyer_id, amount, risk_level, risk_score, created_at FROM payments WHERE risk_level IN ('elevated','highest') ORDER BY id DESC LIMIT 30")
        .map((p) => ({ id: p.id, buyer: (publicUser(userById(p.buyer_id)) || {}).username, amount: p.amount, level: p.risk_level, score: p.risk_score, createdAt: p.created_at })),
      sensitive: db.all(
        `SELECT a.action, a.detail, a.ip, a.created_at, u.username FROM audit_log a LEFT JOIN users u ON u.id = a.user_id
         WHERE a.action IN ('payout_bank_changed','password_changed','2fa_disabled','recovery_code_used','payment_risk','payment_review','stripe_account_linked','account_unlocked','suspend')
         ORDER BY a.id DESC LIMIT 40`,
      ).map((a) => ({ action: a.action, detail: a.detail, ip: a.ip, createdAt: a.created_at, username: a.username })),
    };
  }

  function adminUnlock(adminId, userId) {
    assertAdmin(adminId);
    const u = mustUser(Number(userId));
    db.run('UPDATE users SET failed_logins = 0, locked_until = NULL WHERE id = ?', u.id);
    const suffix = `|${u.username.toLowerCase()}`;
    for (const k of tries.keys()) if (k.endsWith(suffix)) tries.delete(k);
    audit(adminId, 'account_unlocked', `@${u.username}`);
    notify(u.id, '🔓 Soporte desbloqueó tu cuenta. Si no reconoces los intentos fallidos, cambia tu contraseña.', '#/cuenta?seguridad=1');
    return { ok: true };
  }

  function adminHeldOrders(adminId) {
    if (!canMoney(mustUser(adminId))) fail(403, 'Solo finanzas o administración');
    return db.all('SELECT * FROM orders WHERE hold = 1 ORDER BY id DESC LIMIT 100').map(orderOut);
  }

  /** Resuelve un pedido en revisión: liberar el depósito al vendedor o reembolsar al comprador. */
  async function adminResolveOrder(adminId, orderId, { action, note, code } = {}) {
    if (!canMoney(mustUser(adminId))) fail(403, 'Solo finanzas o administración pueden mover dinero');
    requireSecondFactor(adminId, code); // mover dinero pide el código 2FA si la cuenta lo tiene
    const o = mustOrder(orderId);
    const text = str(note, 300, 'Nota', { required: false });
    if (action === 'release') {
      db.run('UPDATE orders SET hold = 0 WHERE id = ?', o.id);
      audit(adminId, 'order_released', `pedido #${o.id}`);
      notify(o.seller_id, `✅ Soporte liberó el pedido #${o.id}.${text ? ` ${text}` : ''}`, `#/pedido/${o.id}`);
      notify(o.buyer_id, `Soporte revisó tu reporte del pedido #${o.id} y lo cerró a favor del vendedor.${text ? ` ${text}` : ''}`, `#/pedido/${o.id}`);
      if (o.status === 'delivered') await releaseFunds(o.id);
    } else if (action === 'refund') {
      if (!['paid', 'shipped', 'delivered'].includes(o.status)) fail(400, 'Solo se reembolsan pedidos pagados');
      const p = o.payment_id ? mustPayment(o.payment_id) : null;
      const amount = o.price * o.quantity + o.shipping_cost;
      let refundId = null;
      if (p && p.provider !== 'free' && amount > 0) {
        if (p.disputed) fail(409, 'El pago está en disputa: se resuelve en Stripe');
        refundId = (await payments.refund({
          paymentIntent: p.payment_intent, amount, idempotencyKey: `refund-order-${o.id}`, metadata: { order_id: String(o.id), by: 'support' },
        })).id;
      }
      db.run("UPDATE orders SET status = 'cancelled', cancelled_at = ?, refund_id = ?, hold = 0 WHERE id = ?", now(), refundId, o.id);
      if (o.transfer_status === 'done') audit(adminId, 'refund_after_transfer', `pedido #${o.id}: ya se había depositado al vendedor; la plataforma absorbe $${(amount / 100).toFixed(2)}`);
      audit(adminId, 'order_refunded', `pedido #${o.id}: ${amount} (${refundId || 'sin cargo'})`);
      notify(o.buyer_id, `↩︎ Soporte reembolsó $${(amount / 100).toFixed(2)} del pedido #${o.id}.${text ? ` ${text}` : ''}`, `#/pedido/${o.id}`);
      notify(o.seller_id, `Soporte reembolsó al comprador el pedido #${o.id}.${text ? ` ${text}` : ''}`, `#/pedido/${o.id}`);
    } else {
      fail(400, 'Acción inválida');
    }
    db.run("UPDATE tickets SET status = 'closed', resolution = ?, updated_at = ? WHERE order_id = ? AND status != 'closed'",
      text || (action === 'refund' ? 'Reembolsado por soporte' : 'Resuelto a favor del vendedor'), now(), o.id);
    return orderOut(mustOrder(o.id));
  }

  function adminReports(adminId) {
    assertAdmin(adminId);
    return db.all(
      `SELECT r.*, u.username reporter FROM reports r JOIN users u ON u.id = r.reporter_id
       ORDER BY r.status = 'open' DESC, r.id DESC LIMIT 200`,
    ).map((r) => {
      let target = null;
      if (r.target_type === 'user') { const t = userById(r.target_id); target = t && { id: t.id, label: `@${t.username}`, link: `#/u/${t.username}`, userId: t.id, suspended: !!t.suspended_at }; }
      if (r.target_type === 'show') { const t = db.get('SELECT * FROM shows WHERE id = ?', r.target_id); const su = t && userById(t.seller_id); target = t && { id: t.id, label: t.title, link: `#/show/${t.id}`, userId: t.seller_id, suspended: !!(su && su.suspended_at) }; }
      if (r.target_type === 'listing') { const t = db.get('SELECT * FROM listings WHERE id = ?', r.target_id); const su = t && userById(t.seller_id); target = t && { id: t.id, label: t.title, link: `#/p/${t.id}`, userId: t.seller_id, suspended: !!(su && su.suspended_at) }; }
      return { id: r.id, type: r.target_type, reason: r.reason, status: r.status, reporter: r.reporter, createdAt: r.created_at, target };
    });
  }

  function resolveReport(adminId, reportId) {
    assertAdmin(adminId);
    db.run("UPDATE reports SET status = 'resolved', resolved_at = ? WHERE id = ?", now(), Number(reportId));
    audit(adminId, 'report_resolved', `#${reportId}`);
    return { ok: true };
  }

  function suspendUser(adminId, userId, on = true, { code } = {}) {
    const admin = assertAdmin(adminId);
    requireSecondFactor(adminId, code);
    const u = mustUser(Number(userId));
    if (u.id === admin.id) fail(400, 'No puedes suspenderte a ti mismo');
    if (u.role === 'admin' && on) fail(400, 'No puedes suspender a otro administrador');
    db.run('UPDATE users SET suspended_at = ? WHERE id = ?', on ? now() : null, u.id);
    if (on) {
      db.run('DELETE FROM sessions WHERE user_id = ?', u.id);
      db.run('DELETE FROM push_subscriptions WHERE user_id = ?', u.id); // sin sesiones, ningún aparato recibe avisos
      for (const s of db.all("SELECT id FROM shows WHERE seller_id = ? AND status = 'live'", u.id)) endShow(u.id, s.id);
      hub.toUser(u.id, { type: 'suspended' });
    }
    audit(adminId, on ? 'suspend' : 'unsuspend', `@${u.username}`);
    return { suspended: !!on };
  }

  // ───────────────────────── Administración: pedidos, usuarios, finanzas y avisos ─────────────────────────
  const ADMIN_ORDER_FILTERS = {
    todos: '1 = 1',
    por_pagar: "o.status = 'pending_payment'",
    cobro_rechazado: "o.status = 'pending_payment' AND o.charge_status IN ('failed','action_required')",
    por_enviar: "o.status = 'paid'",
    atrasados: `o.status = 'paid' AND o.fulfillment = 'ship' AND o.paid_at < ${'?'}`,
    retenidos: 'o.hold = 1',
    por_depositar: "o.status = 'delivered' AND o.transfer_status IS NULL AND o.seller_net > 0",
    reembolsados: 'o.refund_id IS NOT NULL',
    cancelados: "o.status = 'cancelled'",
  };
  function adminOrders(adminId, { q = '', filter = 'todos' } = {}) {
    assertAdmin(adminId);
    const where = ADMIN_ORDER_FILTERS[filter] || ADMIN_ORDER_FILTERS.todos;
    const args = filter === 'atrasados' ? [now() - SHIP_BY_MS] : [];
    const term = String(q || '').trim().replace(/^[#@]/, '').slice(0, 60);
    let search = '';
    if (term) {
      if (/^\d+$/.test(term)) { search = ' AND o.id = ?'; args.push(Number(term)); } else {
        search = ' AND (o.title LIKE ? OR b.username LIKE ? OR s.username LIKE ?)';
        args.push(`%${term}%`, `%${term}%`, `%${term}%`);
      }
    }
    const counts = Object.fromEntries(Object.entries(ADMIN_ORDER_FILTERS).map(([k, w]) => [k,
      db.get(`SELECT COUNT(*) n FROM orders o WHERE ${w}`, ...(k === 'atrasados' ? [now() - SHIP_BY_MS] : [])).n]));
    const rows = db.all(
      `SELECT o.* FROM orders o JOIN users b ON b.id = o.buyer_id JOIN users s ON s.id = o.seller_id
       WHERE ${where}${search} ORDER BY o.id DESC LIMIT 100`, ...args,
    );
    return { counts, orders: rows.map(orderOut) };
  }

  function adminUserDetail(adminId, userId) {
    assertAdmin(adminId);
    const u = mustUser(Number(userId));
    const n = (sql, ...p) => db.get(sql, ...p).n || 0;
    const ok = "('paid','shipped','delivered')";
    return {
      ...publicUser(u), role: u.role, createdAt: u.created_at, suspended: !!u.suspended_at, strikes: u.strikes,
      locked: !!(u.locked_until && u.locked_until > now()), failedLogins: u.failed_logins,
      twoFactor: !!u.totp_enabled, card: cardOf(u), stripe: stripeStatus(u), bank: u.stripe_bank_label, address: parseJson(u.address),
      stats: {
        purchases: n(`SELECT COUNT(*) n FROM orders WHERE buyer_id = ? AND status IN ${ok}`, u.id),
        spent: n(`SELECT SUM(price * quantity + shipping_cost) n FROM orders WHERE buyer_id = ? AND status IN ${ok}`, u.id),
        sales: n(`SELECT COUNT(*) n FROM orders WHERE seller_id = ? AND status IN ${ok}`, u.id),
        sold: n(`SELECT SUM(price * quantity) n FROM orders WHERE seller_id = ? AND status IN ${ok}`, u.id),
        unpaid: n("SELECT COUNT(*) n FROM orders WHERE buyer_id = ? AND status = 'pending_payment'", u.id),
        refunds: n('SELECT COUNT(*) n FROM orders WHERE (buyer_id = ? OR seller_id = ?) AND refund_id IS NOT NULL', u.id, u.id),
        reportsAgainst: n("SELECT COUNT(*) n FROM reports WHERE target_type = 'user' AND target_id = ?", u.id),
        sessions: n('SELECT COUNT(*) n FROM sessions WHERE user_id = ?', u.id),
        followers: n('SELECT COUNT(*) n FROM follows WHERE seller_id = ?', u.id),
      },
      ips: db.all("SELECT ip, MAX(created_at) last, COUNT(*) n FROM audit_log WHERE user_id = ? AND action IN ('login','register') AND ip IS NOT NULL GROUP BY ip ORDER BY last DESC LIMIT 5", u.id)
        .map((r) => ({ ip: r.ip, last: r.last, count: r.n })),
      orders: db.all('SELECT * FROM orders WHERE buyer_id = ? OR seller_id = ? ORDER BY id DESC LIMIT 12', u.id, u.id).map(orderOut),
      activity: db.all('SELECT action, detail, ip, created_at FROM audit_log WHERE user_id = ? ORDER BY id DESC LIMIT 25', u.id)
        .map((a) => ({ action: a.action, detail: a.detail, ip: a.ip, createdAt: a.created_at })),
    };
  }

  /** Cierra todas las sesiones de un usuario (p. ej. si reporta que le robaron la cuenta). */
  function adminLogoutUser(adminId, userId) {
    assertAdmin(adminId);
    const u = mustUser(Number(userId));
    const r = db.run('DELETE FROM sessions WHERE user_id = ?', u.id);
    db.run('DELETE FROM push_subscriptions WHERE user_id = ?', u.id); // sin sesiones, ningún aparato recibe avisos
    hub.toUser(u.id, { type: 'suspended' });
    audit(adminId, 'admin_logout_user', `@${u.username}: ${r.changes} sesiones`);
    notify(u.id, '🔐 Soporte cerró tus sesiones por seguridad. Vuelve a entrar y, si no reconoces algún acceso, cambia tu contraseña.', '#/cuenta?seguridad=1');
    return { closed: r.changes };
  }

  /** Finanzas: este mes contra el anterior, depósitos pendientes y mejores vendedores. */
  function adminFinance(adminId) {
    assertAdmin(adminId);
    const d = new Date(now());
    const monthStart = new Date(d.getFullYear(), d.getMonth(), 1).getTime();
    const prevStart = new Date(d.getFullYear(), d.getMonth() - 1, 1).getTime();
    const period = (from, to) => {
      const r = db.get(
        `SELECT COUNT(*) orders, COALESCE(SUM(price * quantity), 0) gmv, COALESCE(SUM(commission), 0) commission,
         COALESCE(SUM(shipping_cost), 0) shipping FROM orders WHERE paid_at >= ? AND paid_at < ? AND status IN ('paid','shipped','delivered')`, from, to,
      );
      const refunds = db.get("SELECT COUNT(*) n, COALESCE(SUM(price * quantity + shipping_cost), 0) amount FROM orders WHERE refund_id IS NOT NULL AND cancelled_at >= ? AND cancelled_at < ?", from, to);
      return { orders: r.orders, gmv: r.gmv, commission: r.commission, shipping: r.shipping, avgTicket: r.orders ? Math.round(r.gmv / r.orders) : 0, refunds: refunds.n, refunded: refunds.amount };
    };
    const n = (sql, ...p) => db.get(sql, ...p).n || 0;
    return {
      month: period(monthStart, now() + 1),
      prev: period(prevStart, monthStart),
      monthLabel: d.toLocaleDateString('es-MX', { month: 'long', year: 'numeric' }),
      pendingDeposits: { count: n("SELECT COUNT(*) n FROM orders WHERE status = 'delivered' AND transfer_status IS NULL AND seller_net > 0"), amount: n("SELECT SUM(seller_net) n FROM orders WHERE status = 'delivered' AND transfer_status IS NULL AND seller_net > 0") },
      inTransit: { count: n("SELECT COUNT(*) n FROM orders WHERE status IN ('paid','shipped')"), amount: n("SELECT SUM(seller_net) n FROM orders WHERE status IN ('paid','shipped')") },
      held: { count: n('SELECT COUNT(*) n FROM orders WHERE hold = 1'), amount: n("SELECT SUM(price * quantity + shipping_cost) n FROM orders WHERE hold = 1 AND status != 'cancelled'") },
      deposited: n("SELECT SUM(seller_net) n FROM orders WHERE transfer_status = 'done'"),
      topSellers: db.all(
        `SELECT u.id, u.username, COUNT(*) orders, SUM(o.price * o.quantity) gmv, SUM(o.commission) commission FROM orders o JOIN users u ON u.id = o.seller_id
         WHERE o.paid_at >= ? AND o.status IN ('paid','shipped','delivered') GROUP BY u.id ORDER BY gmv DESC LIMIT 5`, monthStart,
      ).map((r) => ({ username: r.username, orders: r.orders, gmv: r.gmv, commission: r.commission })),
    };
  }

  /** CSV de ventas pagadas para contabilidad (protegido contra inyección de fórmulas en Excel). */
  function adminExportCsv(adminId, { from, to } = {}) {
    assertAdmin(adminId);
    const start = Number(from) || 0;
    const end = Number(to) || now() + 1;
    const rows = db.all(
      `SELECT o.*, b.username buyer, s.username seller FROM orders o JOIN users b ON b.id = o.buyer_id JOIN users s ON s.id = o.seller_id
       WHERE o.paid_at >= ? AND o.paid_at < ? ORDER BY o.paid_at`, start, end,
    );
    const cell = (v) => {
      let x = v == null ? '' : String(v);
      if (/^[=+\-@\t\r]/.test(x)) x = `'${x}`;
      return /[",\n;]/.test(x) ? `"${x.replace(/"/g, '""')}"` : x;
    };
    const mxn = (c) => (c / 100).toFixed(2);
    const head = ['Pedido', 'Fecha de pago', 'Comprador', 'Vendedor', 'Artículo', 'Cantidad', 'Precio unitario', 'Subtotal', 'Envío', 'Comisión', 'Neto vendedor', 'Estado', 'Referencia de pago', 'Depositado', 'Reembolso'];
    const lines = rows.map((o) => [
      o.id, new Date(o.paid_at).toISOString().replace('T', ' ').slice(0, 19), o.buyer, o.seller, o.title, o.quantity, mxn(o.price),
      mxn(o.price * o.quantity), mxn(o.shipping_cost), mxn(o.commission), mxn(o.seller_net), o.status, o.payment_ref || '',
      o.transfer_status === 'done' ? 'sí' : 'no', o.refund_id ? 'sí' : '',
    ].map(cell).join(','));
    audit(adminId, 'admin_export', `${rows.length} pedidos`);
    return '﻿' + [head.join(','), ...lines].join('\r\n'); // BOM: Excel abre bien los acentos
  }

  /** Aviso a todos (o solo vendedores / compradores): llega como notificación. Máx. 5 por día. */
  function adminBroadcast(adminId, { body, link = '', audience = 'all', code } = {}) {
    assertAdmin(adminId);
    requireSecondFactor(adminId, code);
    body = str(body, 220, 'Mensaje', { min: 5 });
    const l = str(link, 120, 'Enlace', { required: false });
    if (l && !/^#\/[\w\-/?=&.%]*$/.test(l)) fail(400, 'El enlace debe ser una sección de la app (empieza con #/)');
    if (!['all', 'sellers', 'buyers'].includes(audience)) fail(400, 'Audiencia inválida');
    const today = db.get("SELECT COUNT(*) n FROM audit_log WHERE action = 'admin_broadcast' AND created_at > ?", now() - DAY).n;
    if (today >= 5) fail(429, 'Ya enviaste 5 avisos hoy. Evita saturar a los usuarios.');
    const sql = {
      all: 'SELECT id FROM users WHERE deleted_at IS NULL AND suspended_at IS NULL',
      sellers: 'SELECT id FROM users WHERE deleted_at IS NULL AND suspended_at IS NULL AND id IN (SELECT DISTINCT seller_id FROM listings)',
      buyers: 'SELECT id FROM users WHERE deleted_at IS NULL AND suspended_at IS NULL AND id IN (SELECT DISTINCT buyer_id FROM orders)',
    }[audience];
    const ids = db.all(sql).map((r) => r.id);
    db.tx(() => ids.forEach((id) => notify(id, `📣 ${body}`, l || '#/')));
    audit(adminId, 'admin_broadcast', `${audience} (${ids.length}): ${body.slice(0, 120)}`);
    return { sent: ids.length };
  }

  function adminAudit(adminId, limit = 100) {
    assertAdmin(adminId);
    return db.all(
      'SELECT a.id, a.action, a.detail, a.ip, a.created_at createdAt, u.username FROM audit_log a LEFT JOIN users u ON u.id = a.user_id ORDER BY a.id DESC LIMIT ?',
      Math.min(500, Number(limit) || 100),
    ).map((r) => ({ ...r }));
  }

  /** Estadísticas del vendedor para un periodo (7, 30 o 90 días) comparado con el periodo anterior. */
  function sellerAnalytics(sellerId, { days = 30 } = {}) {
    mustUser(sellerId);
    const d = [7, 30, 90].includes(Number(days)) ? Number(days) : 30;
    const end = now();
    const start = end - d * DAY;
    const prevStart = start - d * DAY;
    const OK = "status IN ('paid','shipped','delivered')";
    const period = (from, to) => db.get(
      `SELECT COUNT(*) orders, COALESCE(SUM(price * quantity), 0) revenue, COALESCE(SUM(quantity), 0) items,
       COUNT(DISTINCT buyer_id) buyers, COALESCE(SUM(seller_net), 0) net FROM orders WHERE seller_id = ? AND ${OK} AND paid_at >= ? AND paid_at < ?`,
      sellerId, from, to,
    );
    const cur = period(start, end + 1);
    const prev = period(prevStart, start);
    const repeat = db.get(
      `SELECT COUNT(*) n FROM (SELECT buyer_id FROM orders WHERE seller_id = ? AND ${OK} AND paid_at >= ? GROUP BY buyer_id HAVING COUNT(*) >= 2)`, sellerId, start,
    ).n;
    // Ventas por día
    const day0 = new Date(start);
    day0.setHours(0, 0, 0, 0);
    const byDay = Array.from({ length: d }, (_, i) => { const x = new Date(day0); x.setDate(x.getDate() + i + 1); return { day: x.getTime(), amount: 0, orders: 0 }; });
    for (const r of db.all(`SELECT paid_at, price * quantity amount FROM orders WHERE seller_id = ? AND ${OK} AND paid_at >= ?`, sellerId, start)) {
      for (let i = byDay.length - 1; i >= 0; i--) if (r.paid_at >= byDay[i].day) { byDay[i].amount += r.amount; byDay[i].orders++; break; }
    }
    const SRC = { auction: 'Subastas', buy_now: 'Compra directa', offer: 'Ofertas', giveaway: 'Sorteos' };
    return {
      days: d,
      totals: {
        revenue: cur.revenue, net: cur.net, orders: cur.orders, items: cur.items, buyers: cur.buyers, repeatBuyers: repeat,
        avgTicket: cur.orders ? Math.round(cur.revenue / cur.orders) : 0,
        newFollowers: db.get('SELECT COUNT(*) n FROM follows WHERE seller_id = ? AND created_at >= ?', sellerId, start).n,
        followers: db.get('SELECT COUNT(*) n FROM follows WHERE seller_id = ?', sellerId).n,
        views: db.get("SELECT COALESCE(SUM(views), 0) n FROM listings WHERE seller_id = ? AND status != 'archived'", sellerId).n,
      },
      prev: { revenue: prev.revenue, orders: prev.orders, buyers: prev.buyers },
      byDay,
      bySource: db.all(`SELECT source, COUNT(*) n, SUM(price * quantity) amount FROM orders WHERE seller_id = ? AND ${OK} AND paid_at >= ? GROUP BY source ORDER BY amount DESC`, sellerId, start)
        .map((r) => ({ source: r.source, label: SRC[r.source] || r.source, orders: r.n, amount: r.amount })),
      topListings: db.all(
        `SELECT l.id, l.title, l.image, l.views, COUNT(o.id) orders, COALESCE(SUM(o.price * o.quantity), 0) amount
         FROM listings l LEFT JOIN orders o ON o.listing_id = l.id AND o.${OK} AND o.paid_at >= ?
         WHERE l.seller_id = ? GROUP BY l.id HAVING orders > 0 OR l.views > 0 ORDER BY amount DESC, l.views DESC LIMIT 8`, start, sellerId,
      ).map((r) => ({ id: r.id, title: r.title, image: r.image, views: r.views, orders: r.orders, amount: r.amount })),
      shows: db.all(
        `SELECT s.id, s.title, s.started_at, s.ended_at, s.peak_viewers,
         (SELECT COUNT(*) FROM orders o WHERE o.show_id = s.id AND o.${OK}) sold,
         (SELECT COALESCE(SUM(price * quantity), 0) FROM orders o WHERE o.show_id = s.id AND o.${OK}) revenue,
         (SELECT COUNT(DISTINCT buyer_id) FROM orders o WHERE o.show_id = s.id AND o.${OK}) buyers
         FROM shows s WHERE s.seller_id = ? AND s.started_at IS NOT NULL ORDER BY s.started_at DESC LIMIT 10`, sellerId,
      ).map((r) => ({
        id: r.id, title: r.title, startedAt: r.started_at, minutes: r.ended_at && r.started_at ? Math.round((r.ended_at - r.started_at) / 60000) : null,
        peakViewers: r.peak_viewers, sold: r.sold, revenue: r.revenue, buyers: r.buyers,
      })),
    };
  }

  /** Copia una publicación (mismos datos y fotos) para no capturarla de nuevo. */
  function duplicateListing(sellerId, id) {
    const l = ownListing(sellerId, id);
    const nid = db.insert(
      `INSERT INTO listings (seller_id, title, description, category, condition, image, images, price, start_bid, allow_buy_now, quantity, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      sellerId, l.title, l.description, l.category, l.condition, l.image, l.images, l.price, l.start_bid, l.allow_buy_now, Math.max(1, l.quantity || 1), now(),
    );
    return listingOut(db.get('SELECT * FROM listings WHERE id = ?', nid));
  }

  /** CSV → filas (acepta coma o punto y coma, comillas dobles y saltos de línea dentro de comillas). */
  function parseCsv(text) {
    const src = String(text || '').replace(/^﻿/, '');
    const first = src.split(/\r?\n/, 1)[0] || '';
    const sep = (first.match(/;/g) || []).length > (first.match(/,/g) || []).length ? ';' : ',';
    const rows = [];
    let row = [];
    let cell = '';
    let q = false;
    for (let i = 0; i < src.length; i++) {
      const c = src[i];
      if (q) {
        if (c === '"' && src[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c;
      } else if (c === '"') q = true;
      else if (c === sep) { row.push(cell); cell = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && src[i + 1] === '\n') i++;
        row.push(cell); rows.push(row); row = []; cell = '';
      } else cell += c;
    }
    if (cell || row.length) { row.push(cell); rows.push(row); }
    return rows.filter((r) => r.some((x) => x.trim()));
  }

  /**
   * Importa publicaciones desde CSV (exportado de Excel o Google Sheets).
   * Columnas: titulo, categoria, condicion, precio, cantidad, descripcion, puja_inicial, compra_directa.
   * Con dryRun solo valida y devuelve la vista previa. Máx. 300 filas.
   */
  function importListings(sellerId, { csv, dryRun = false } = {}) {
    assertIsSeller(sellerId);
    if (typeof csv !== 'string' || !csv.trim()) fail(400, 'Sube o pega un archivo CSV');
    if (csv.length > 500000) fail(413, 'El archivo es demasiado grande (máx. 500 KB)');
    const rows = parseCsv(csv);
    if (rows.length < 2) fail(400, 'El archivo necesita una fila de encabezados y al menos un artículo');
    const key = (h) => norm(h).replace(/[^a-z_]/g, '');
    const head = rows[0].map(key);
    const col = (names) => head.findIndex((h) => names.includes(h));
    const C = {
      title: col(['titulo', 'title', 'nombre', 'articulo']), category: col(['categoria', 'category']), condition: col(['condicion', 'condition', 'estado']),
      price: col(['precio', 'price']), quantity: col(['cantidad', 'quantity', 'stock']), description: col(['descripcion', 'description']),
      startBid: col(['puja_inicial', 'pujainicial', 'start_bid']), buyNow: col(['compra_directa', 'compradirecta', 'buy_now']),
    };
    if (C.title < 0 || C.price < 0) fail(400, 'Faltan columnas obligatorias: "titulo" y "precio"');
    const data = rows.slice(1);
    if (data.length > 300) fail(400, 'Máximo 300 artículos por archivo');
    const findCat = (v) => CATEGORIES.find((c) => norm(c) === norm(v)) || (v ? null : 'Otros');
    const findCond = (v) => CONDITIONS.find((c) => norm(c).startsWith(norm(v))) || (v ? null : 'Nuevo');
    const pesos = (v) => { const n = Number(String(v || '').replace(/[$\s,]/g, '')); return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : NaN; };
    const ok = [];
    const errors = [];
    data.forEach((r, i) => {
      const get = (k) => (C[k] >= 0 ? String(r[C[k]] || '').trim() : '');
      try {
        const category = findCat(get('category'));
        if (!category) throw new AppError(400, `Categoría "${get('category')}" no existe. Usa: ${CATEGORIES.join(', ')}`);
        const condition = findCond(get('condition'));
        if (!condition) throw new AppError(400, `Condición "${get('condition')}" no existe. Usa: ${CONDITIONS.join(', ')}`);
        const price = pesos(get('price'));
        if (!Number.isInteger(price)) throw new AppError(400, 'Precio inválido');
        const sb = get('startBid') ? pesos(get('startBid')) : undefined;
        if (sb !== undefined && !Number.isInteger(sb)) throw new AppError(400, 'Puja inicial inválida');
        const v = listingInput({
          title: get('title'), category, condition, price, description: get('description'), image: null,
          quantity: get('quantity') ? Number(get('quantity')) : 1, ...(sb !== undefined ? { startBid: sb } : {}),
          allowBuyNow: get('buyNow') ? !/^(no|n|0|false)$/i.test(get('buyNow')) : true,
        });
        if (v.quantity < 1) throw new AppError(400, 'Cantidad: al menos 1');
        ok.push({ row: i + 2, ...v });
      } catch (e) {
        errors.push({ row: i + 2, title: get('title').slice(0, 60), error: e instanceof AppError ? e.message : 'Fila inválida' });
      }
    });
    if (dryRun || !ok.length) {
      return { dryRun: true, valid: ok.length, errors, preview: ok.slice(0, 10).map((v) => ({ row: v.row, title: v.title, category: v.category, price: v.price, quantity: v.quantity })) };
    }
    db.tx(() => {
      for (const v of ok) {
        db.insert(
          `INSERT INTO listings (seller_id, title, description, category, condition, image, images, price, start_bid, allow_buy_now, quantity, created_at)
           VALUES (?, ?, ?, ?, ?, NULL, NULL, ?, ?, ?, ?, ?)`,
          sellerId, v.title, v.description || '', v.category, v.condition, v.price, v.startBid, v.allowBuyNow, v.quantity, now(),
        );
      }
    });
    audit(sellerId, 'listings_imported', `${ok.length} artículos`);
    return { dryRun: false, created: ok.length, errors };
  }

  /** Datos mínimos para la vista previa al compartir un enlace (WhatsApp, Facebook…). Solo información pública. */
  function sharePreview(kind, id) {
    if (kind === 'show') {
      const s = db.get('SELECT * FROM shows WHERE id = ?', Number(id));
      if (!s || s.status === 'store') return null;
      const u = userById(s.seller_id);
      return { title: s.status === 'live' ? `🔴 EN VIVO: ${s.title}` : s.title, description: `${s.description || 'Subastas en vivo de coleccionables'} · @${u.username} en Remate Live`, image: s.cover, hash: `#/show/${s.id}` };
    }
    if (kind === 'listing') {
      const l = db.get('SELECT * FROM listings WHERE id = ?', Number(id));
      if (!l || l.status === 'archived') return null;
      const u = userById(l.seller_id);
      return { title: `${l.title} · ${money(l.price)}`, description: `${l.condition} · ${l.category} · vendido por @${u.username} en Remate Live`, image: l.image, hash: `#/p/${l.id}` };
    }
    if (kind === 'store') {
      const u = db.get('SELECT * FROM users WHERE username = ? AND deleted_at IS NULL', String(id));
      if (!u) return null;
      const st = sellerStats(u.id);
      return { title: `${u.display_name} (@${u.username}) en Remate Live`, description: `${u.bio || 'Coleccionables en vivo'} · ${st.sales} ventas${st.rating ? ` · ★ ${st.rating}` : ''}`, image: u.banner || u.avatar, hash: `#/u/${u.username}`, username: u.username };
    }
    return null;
  }

  // ───────────────────────── Invitaciones de vendedor fundador ─────────────────────────
  function inviteOut(r) {
    return {
      code: r.code, note: r.note, feePct: r.fee_bps / 100, days: r.days, maxUses: r.max_uses, uses: r.uses,
      expiresAt: r.expires_at, revoked: !!r.revoked_at, createdAt: r.created_at,
      active: !r.revoked_at && r.uses < r.max_uses && (!r.expires_at || r.expires_at > now()),
    };
  }
  /** Administración crea una invitación: comisión especial (p. ej. 0%) durante N días. */
  function createSellerInvite(adminId, { note = '', feePct = 0, days = 90, maxUses = 1, validDays = 30, code: otp } = {}) {
    assertAdmin(adminId);
    requireSecondFactor(adminId, otp);
    const fee = Number(feePct);
    if (!(fee >= 0 && fee <= commissionRate * 100)) fail(400, `La comisión especial debe estar entre 0% y ${commissionRate * 100}%`);
    const d = intIn(days, 1, 365, 'Días con la comisión especial');
    const max = intIn(maxUses, 1, 500, 'Usos');
    const valid = intIn(validDays, 1, 365, 'Vigencia de la invitación');
    const code = crypto.randomBytes(6).toString('base64url').replace(/[-_]/g, 'x').toUpperCase().slice(0, 8);
    db.run(
      'INSERT INTO seller_invites (code, created_by, note, fee_bps, days, max_uses, expires_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      code, adminId, str(note, 80, 'Nota', { required: false }) || '', Math.round(fee * 100), d, max, now() + valid * DAY, now(),
    );
    audit(adminId, 'seller_invite_created', `${code} ${fee}% ${d} días x${max}`);
    return inviteOut(db.get('SELECT * FROM seller_invites WHERE code = ?', code));
  }
  function listSellerInvites(adminId) {
    assertAdmin(adminId);
    return db.all('SELECT * FROM seller_invites ORDER BY created_at DESC LIMIT 100').map(inviteOut);
  }
  function revokeSellerInvite(adminId, code) {
    assertAdmin(adminId);
    db.run('UPDATE seller_invites SET revoked_at = ? WHERE code = ? AND revoked_at IS NULL', now(), String(code));
    return { ok: true };
  }
  /** Vista pública de una invitación (para la página "Vende en Remate Live"). */
  function sellerInviteInfo(code) {
    const r = db.get('SELECT * FROM seller_invites WHERE code = ?', String(code || '').toUpperCase().slice(0, 12));
    if (!r) return { valid: false };
    const o = inviteOut(r);
    return { valid: o.active, feePct: o.feePct, days: o.days, baseFeePct: commissionRate * 100 };
  }
  /** El vendedor canjea su invitación: queda como fundador con la comisión especial. */
  function redeemSellerInvite(userId, code) {
    const u = mustUser(userId);
    const out = db.tx(() => {
      const r = db.get('SELECT * FROM seller_invites WHERE code = ?', String(code || '').toUpperCase().slice(0, 12));
      if (!r || !inviteOut(r).active) fail(400, 'La invitación no es válida o ya se usó');
      if (db.get('SELECT 1 FROM seller_invite_uses WHERE user_id = ?', u.id)) fail(409, 'Tu cuenta ya usó una invitación de vendedor');
      db.run('INSERT INTO seller_invite_uses (code, user_id, created_at) VALUES (?, ?, ?)', r.code, u.id, now());
      db.run('UPDATE seller_invites SET uses = uses + 1 WHERE code = ?', r.code);
      const until = now() + r.days * DAY;
      db.run('UPDATE users SET fee_bps = ?, fee_until = ?, founder_at = COALESCE(founder_at, ?) WHERE id = ?', r.fee_bps, until, now(), u.id);
      return { feePct: r.fee_bps / 100, until };
    });
    audit(u.id, 'seller_invite_redeemed', String(code));
    notify(u.id, `🌟 ¡Bienvenido como vendedor fundador! Tu comisión es de ${out.feePct}% hasta el ${new Date(out.until).toLocaleDateString('es-MX', { timeZone: 'America/Mexico_City', day: 'numeric', month: 'long', year: 'numeric' })}.`, '#/tienda');
    notifyAdmins(`🌟 @${u.username} se unió como vendedor fundador (${out.feePct}%).`, `#/u/${u.username}`);
    return out;
  }

  function dashboard(sellerId) {
    const u = assertIsSeller(sellerId);
    return {
      user: publicUser(u),
      stripe: stripeStatus(u),
      canSell: canSell(u),
      requireSellerPayouts,
      provider: payments.name,
      stats: sellerStats(sellerId),
      toShip: db.get("SELECT COUNT(*) n FROM orders WHERE seller_id = ? AND status = 'paid'", sellerId).n,
      awaitingPayment: db.get("SELECT COUNT(*) n FROM orders WHERE seller_id = ? AND status = 'pending_payment'", sellerId).n,
      listings: db.get("SELECT COUNT(*) n FROM listings WHERE seller_id = ? AND status = 'available'", sellerId).n,
      earnings: earnings(sellerId),
      referral: {
        zeroFee: referralZeroFee,
        buyers: db.get('SELECT COUNT(*) n FROM users WHERE referred_by = ?', sellerId).n,
        saved: db.get(
          "SELECT COALESCE(SUM(o.price * o.quantity), 0) n FROM orders o JOIN users b ON b.id = o.buyer_id WHERE o.seller_id = ? AND b.referred_by = ? AND o.status IN ('paid','shipped','delivered')",
          sellerId, sellerId,
        ).n,
      },
      upcoming: db.all("SELECT * FROM shows WHERE seller_id = ? AND status IN ('scheduled','live') ORDER BY status = 'live' DESC, scheduled_at", sellerId).map(showOut),
      pastShows: db.all(
        `SELECT s.*, (SELECT COUNT(*) FROM orders o WHERE o.show_id = s.id AND o.status != 'cancelled') sold,
         (SELECT COALESCE(SUM(price*quantity),0) FROM orders o WHERE o.show_id = s.id AND o.status IN ('paid','shipped','delivered')) revenue
         FROM shows s WHERE seller_id = ? AND status = 'ended' ORDER BY ended_at DESC LIMIT 20`, sellerId,
      ).map((s) => ({ ...showOut(s), sold: s.sold, revenue: s.revenue })),
      commissionRate: sellerRate(sellerId),
      goal: monthGoal(sellerId),
      baseCommissionRate: commissionRate,
      founder: u.founder_at ? { since: u.founder_at, feeUntil: u.fee_until && u.fee_until > now() ? u.fee_until : null } : null,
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

  const dmRate = new Map();
  function sendMessage(userId, toId, body) {
    const to = mustUser(Number(toId));
    if (to.id === userId) fail(400, 'No puedes escribirte a ti mismo');
    body = str(body, 1000, 'Mensaje').replace(/[\u0000-\u0009\u000b-\u001f\u007f\u200b-\u200f\u202a-\u202e]/g, '');
    if (!body.trim()) fail(400, 'Mensaje vacío');
    // Máximo 20 mensajes por minuto (anti-spam)
    const t = now();
    const recent = (dmRate.get(userId) || []).filter((x) => t - x < 60000);
    if (recent.length >= 20) fail(429, 'Estás enviando demasiados mensajes. Espera un minuto.');
    recent.push(t);
    dmRate.set(userId, recent);
    if (dmRate.size > 5000) for (const [k, v] of dmRate) if (!v.length || t - v[v.length - 1] > 60000) dmRate.delete(k);
    // Con una compra pagada entre ambos pueden coordinar la entrega; si no, se ocultan los datos de contacto.
    const me = userById(userId);
    const dealt = isStaff(me) || isStaff(to) || db.get(
      `SELECT 1 FROM orders WHERE ((buyer_id = ? AND seller_id = ?) OR (buyer_id = ? AND seller_id = ?))
       AND status IN ('paid','shipped','delivered') LIMIT 1`, userId, to.id, to.id, userId,
    );
    let masked = false;
    if (!dealt) {
      const mk = maskContact(body);
      if (mk.masked) { body = mk.text; masked = true; audit(userId, 'contact_masked', `dm a #${to.id}`); }
    }
    const id = db.insert('INSERT INTO messages (from_id, to_id, body, created_at) VALUES (?, ?, ?, ?)', userId, to.id, body, now());
    const from = userById(userId);
    hub.toUser(to.id, { type: 'dm', from: publicUser(from), message: { id, mine: false, body, createdAt: now() } });
    return { id, mine: true, body, createdAt: now(), ...(masked ? { masked: true } : {}) };
  }

  // ───────────────────────── Búsquedas guardadas ─────────────────────────
  const norm = (x) => String(x || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const MAX_SAVED = 10;
  function savedSearchOut(r) {
    return { id: r.id, q: r.q, category: r.category, maxPrice: r.max_price, createdAt: r.created_at };
  }
  function saveSearch(userId, { q, category, maxPrice } = {}) {
    q = str(q, 60, 'Búsqueda', { min: 2 });
    const cat = category ? String(category) : null;
    if (cat && !CATEGORIES.includes(cat)) fail(400, 'Categoría inválida');
    const max = maxPrice ? cents(maxPrice, 'Precio máximo', { min: 100 }) : null;
    if (db.get('SELECT COUNT(*) n FROM saved_searches WHERE user_id = ?', userId).n >= MAX_SAVED) fail(400, `Máximo ${MAX_SAVED} búsquedas guardadas. Borra alguna para agregar otra.`);
    if (db.get('SELECT 1 FROM saved_searches WHERE user_id = ? AND lower(q) = lower(?) AND IFNULL(category, \'\') = IFNULL(?, \'\')', userId, q, cat)) fail(409, 'Ya tienes guardada esa búsqueda');
    const id = db.insert('INSERT INTO saved_searches (user_id, q, category, max_price, created_at) VALUES (?, ?, ?, ?, ?)', userId, q, cat, max, now());
    return savedSearchOut(db.get('SELECT * FROM saved_searches WHERE id = ?', id));
  }
  function listSavedSearches(userId) {
    return db.all('SELECT * FROM saved_searches WHERE user_id = ? ORDER BY id DESC', userId).map(savedSearchOut);
  }
  function deleteSavedSearch(userId, id) {
    db.run('DELETE FROM saved_searches WHERE id = ? AND user_id = ?', Number(id), userId);
    return { ok: true };
  }
  /** Al publicar: avisa a quien tenga una búsqueda guardada que coincida (máx. 1 aviso cada 10 min por búsqueda). */
  function matchSavedSearches(l) {
    const title = norm(`${l.title} ${l.description || ''}`);
    const seller = userById(l.seller_id);
    let sent = 0;
    for (const r of db.all('SELECT * FROM saved_searches WHERE user_id != ? LIMIT 5000', l.seller_id)) {
      if (r.category && r.category !== l.category) continue;
      if (r.max_price && l.price > r.max_price) continue;
      if (!norm(r.q).split(/\s+/).filter(Boolean).every((w) => title.includes(w))) continue;
      if (r.last_notified_at && now() - r.last_notified_at < 10 * 60000) continue;
      if (db.get('SELECT 1 FROM show_bans WHERE seller_id = ? AND user_id = ?', l.seller_id, r.user_id)) continue;
      db.run('UPDATE saved_searches SET last_notified_at = ? WHERE id = ?', now(), r.id);
      notify(r.user_id, `🔔 Nuevo para "${r.q}": ${l.title} por ${money(l.price)} (@${seller.username})`, `#/p/${l.id}`);
      sent++;
    }
    return sent;
  }

  // ───────────────────────── Ofertas ("haz una oferta") ─────────────────────────
  const OFFER_TTL = 48 * HOUR;
  const OFFER_MIN_PCT = 0.4;
  function offerOut(o) {
    if (!o) return null;
    const l = db.get('SELECT id, title, image, price, status, quantity FROM listings WHERE id = ?', o.listing_id);
    const expired = ['pending', 'countered'].includes(o.status) && o.expires_at <= now();
    return {
      id: o.id, amount: o.amount, counterAmount: o.counter_amount, message: o.message, status: expired ? 'expired' : o.status,
      orderId: o.order_id, createdAt: o.created_at, updatedAt: o.updated_at, expiresAt: o.expires_at,
      listing: l ? { id: l.id, title: l.title, image: l.image, price: l.price, available: l.status === 'available' && l.quantity > 0 } : null,
      buyer: publicUser(userById(o.buyer_id)), seller: publicUser(userById(o.seller_id)),
    };
  }
  const mustOffer = (id) => db.get('SELECT * FROM offers WHERE id = ?', Number(id)) || fail(404, 'Oferta no encontrada');
  const liveOffer = (o) => {
    if (!['pending', 'countered'].includes(o.status) || o.expires_at <= now()) fail(400, 'Esta oferta ya no está activa');
  };

  function makeOffer(buyerId, listingId, { amount, message } = {}) {
    const l = db.get('SELECT * FROM listings WHERE id = ?', Number(listingId)) || fail(404, 'Publicación no encontrada');
    if (l.seller_id === buyerId) fail(400, 'No puedes ofertar en tu propia publicación');
    if (l.status !== 'available' || !l.allow_buy_now || l.quantity < 1) fail(400, 'Esta publicación no acepta ofertas ahora');
    if (mustUser(l.seller_id).suspended_at) fail(403, 'Este vendedor no está disponible');
    assertCanBuy(buyerId);
    assertNotBanned(l.seller_id, buyerId);
    const value = cents(amount, 'Oferta', { min: 100 });
    if (value >= l.price) fail(400, 'Tu oferta es igual o mayor al precio: mejor cómpralo directo');
    if (value < Math.ceil(l.price * OFFER_MIN_PCT)) fail(400, `La oferta mínima es ${money(Math.ceil(l.price * OFFER_MIN_PCT))} (40% del precio)`);
    assertBuyerLimit(buyerId, value);
    if (db.get("SELECT COUNT(*) n FROM offers WHERE buyer_id = ? AND created_at > ?", buyerId, now() - DAY).n >= 20) fail(429, 'Llegaste al máximo de 20 ofertas por día');
    const msg = str(message, 200, 'Mensaje', { required: false }) || null;
    // Una oferta activa por artículo: la nueva reemplaza a la anterior.
    db.run("UPDATE offers SET status = 'withdrawn', updated_at = ? WHERE listing_id = ? AND buyer_id = ? AND status IN ('pending','countered')", now(), l.id, buyerId);
    const id = db.insert(
      'INSERT INTO offers (listing_id, buyer_id, seller_id, amount, message, created_at, updated_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      l.id, buyerId, l.seller_id, value, msg, now(), now(), now() + OFFER_TTL,
    );
    const buyer = userById(buyerId);
    notify(l.seller_id, `💬 @${buyer.username} ofrece ${money(value)} por "${l.title}" (precio ${money(l.price)}).`, '#/ofertas?tab=recibidas');
    return offerOut(mustOffer(id));
  }

  /** Crea el pedido de una oferta aceptada (aparta el artículo) y lanza el cobro si hay tarjeta guardada. */
  function acceptInto(o, price) {
    const orderId = db.tx(() => {
      const l = db.get('SELECT * FROM listings WHERE id = ?', o.listing_id);
      if (!l || l.status !== 'available' || l.quantity < 1) fail(409, 'El artículo ya no está disponible');
      const left = l.quantity - 1;
      db.run('UPDATE listings SET quantity = ?, status = ? WHERE id = ?', left, left > 0 ? 'available' : 'sold', l.id);
      const id = createOrder({ buyerId: o.buyer_id, sellerId: o.seller_id, showId: null, listing: l, price, quantity: 1, source: 'offer' });
      db.run("UPDATE offers SET status = 'accepted', order_id = ?, updated_at = ? WHERE id = ?", id, now(), o.id);
      // Si se agotó, las demás ofertas por ese artículo se cierran.
      if (left === 0) db.run("UPDATE offers SET status = 'rejected', updated_at = ? WHERE listing_id = ? AND id != ? AND status IN ('pending','countered')", now(), l.id, o.id);
      return id;
    });
    const buyer = userById(o.buyer_id);
    if (buyer.card_pm) setImmediate(() => autoCharge(orderId, { reason: 'oferta aceptada' }).catch(() => {}));
    return orderId;
  }

  function respondOffer(sellerId, offerId, { action, amount } = {}) {
    const o = mustOffer(offerId);
    if (o.seller_id !== sellerId) fail(404, 'Oferta no encontrada');
    if (o.status !== 'pending' || o.expires_at <= now()) fail(400, 'Esta oferta ya no está pendiente');
    const l = db.get('SELECT title, price FROM listings WHERE id = ?', o.listing_id);
    if (action === 'accept') {
      const orderId = acceptInto(o, o.amount);
      notify(o.buyer_id, `🎉 @${userById(sellerId).username} aceptó tu oferta de ${money(o.amount)} por "${l.title}". ${userById(o.buyer_id).card_pm ? 'Cobramos a tu tarjeta guardada.' : 'Completa tu pago.'}`, `#/pedido/${orderId}`);
    } else if (action === 'reject') {
      db.run("UPDATE offers SET status = 'rejected', updated_at = ? WHERE id = ?", now(), o.id);
      notify(o.buyer_id, `@${userById(sellerId).username} no aceptó tu oferta por "${l.title}". Puedes ofrecer otra cantidad.`, `#/p/${o.listing_id}`);
    } else if (action === 'counter') {
      const value = cents(amount, 'Contraoferta', { min: 100 });
      if (value <= o.amount || value >= l.price) fail(400, `La contraoferta debe estar entre ${money(o.amount)} y ${money(l.price)}`);
      db.run("UPDATE offers SET status = 'countered', counter_amount = ?, updated_at = ?, expires_at = ? WHERE id = ?", value, now(), now() + OFFER_TTL, o.id);
      notify(o.buyer_id, `↩️ @${userById(sellerId).username} te contraofrece ${money(value)} por "${l.title}". Tienes 48 h para aceptarla.`, '#/ofertas?tab=enviadas');
    } else fail(400, 'Acción inválida');
    return offerOut(mustOffer(o.id));
  }

  function buyerOfferAction(buyerId, offerId, { action } = {}) {
    const o = mustOffer(offerId);
    if (o.buyer_id !== buyerId) fail(404, 'Oferta no encontrada');
    liveOffer(o);
    if (action === 'withdraw') {
      db.run("UPDATE offers SET status = 'withdrawn', updated_at = ? WHERE id = ?", now(), o.id);
    } else if (action === 'accept') {
      if (o.status !== 'countered') fail(400, 'No hay contraoferta que aceptar');
      assertCanBuy(buyerId);
      const orderId = acceptInto(o, o.counter_amount);
      notify(o.seller_id, `🤝 @${userById(buyerId).username} aceptó tu contraoferta de ${money(o.counter_amount)}.`, `#/pedido/${orderId}`);
    } else fail(400, 'Acción inválida');
    return offerOut(mustOffer(o.id));
  }

  function listOffers(userId, { role = 'received' } = {}) {
    const col = role === 'sent' ? 'buyer_id' : 'seller_id';
    return db.all(`SELECT * FROM offers WHERE ${col} = ? ORDER BY (status IN ('pending','countered') AND expires_at > ?) DESC, updated_at DESC LIMIT 100`, userId, now()).map(offerOut);
  }

  function search(q) {
    q = String(q || '').trim().slice(0, 60);
    if (!q) return { shows: [], listings: [], users: [] };
    const w = wordsWhere(q, ['username', 'display_name']);
    return {
      shows: listShows({ status: 'active', q }),
      listings: listListings({ q }),
      // Solo cuentas activas (nunca borradas ni suspendidas); primero vendedores.
      users: db.all(`SELECT * FROM users WHERE deleted_at IS NULL AND suspended_at IS NULL AND (${w.sql})
        ORDER BY seller_at IS NULL, username LIMIT 20`, ...w.params).map(publicUser),
    };
  }

  /** Sugerencias mientras se escribe: categorías, tiendas y títulos de artículos disponibles. */
  function suggest(q) {
    q = String(q || '').trim().slice(0, 40);
    if (q.length < 2) return { categories: [], users: [], titles: [] };
    const nq = norm(q);
    const w = wordsWhere(q, ['title']);
    const titles = [];
    for (const r of db.all(`SELECT title FROM listings WHERE status = 'available' AND ${ACTIVE_SELLER} AND ${w.sql} ORDER BY id DESC LIMIT 30`, ...w.params)) {
      if (!titles.some((t) => norm(t) === norm(r.title))) titles.push(r.title);
      if (titles.length >= 5) break;
    }
    const u = wordsWhere(q, ['username', 'display_name']);
    return {
      categories: CATEGORIES.filter((c) => norm(c).includes(nq)).slice(0, 3),
      users: db.all(`SELECT * FROM users WHERE deleted_at IS NULL AND suspended_at IS NULL AND seller_at IS NOT NULL AND (${u.sql}) ORDER BY username LIMIT 3`, ...u.params).map(publicUser),
      titles,
    };
  }

  /** Meta de ventas del mes: lo vendido (pagado) desde el día 1, la meta y cuánto falta por día. */
  function monthGoal(sellerId) {
    const u = mustUser(sellerId);
    const d = new Date(now());
    const start = new Date(d.getFullYear(), d.getMonth(), 1).getTime();
    const next = new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime();
    const OK = "status IN ('paid','shipped','delivered')";
    const r = db.get(`SELECT COUNT(*) orders, COALESCE(SUM(price * quantity), 0) revenue FROM orders WHERE seller_id = ? AND ${OK} AND paid_at >= ? AND paid_at < ?`, sellerId, start, next);
    const daysLeft = Math.max(1, Math.ceil((next - now()) / DAY));
    const goal = u.sales_goal || null;
    const day0 = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    const last7 = Array.from({ length: 7 }, (_, i) => ({ day: day0 - (6 - i) * DAY, amount: 0 }));
    for (const o of db.all(`SELECT paid_at, price * quantity amount FROM orders WHERE seller_id = ? AND ${OK} AND paid_at >= ?`, sellerId, last7[0].day)) {
      for (let i = 6; i >= 0; i--) if (o.paid_at >= last7[i].day) { last7[i].amount += o.amount; break; }
    }
    return {
      month: d.toLocaleDateString('es-MX', { month: 'long' }), monthKey: `${d.getFullYear()}-${d.getMonth() + 1}`,
      revenue: r.revenue, orders: r.orders, goal, daysLeft,
      perDay: goal && goal > r.revenue ? Math.ceil((goal - r.revenue) / daysLeft) : 0,
      pct: goal ? Math.round((r.revenue / goal) * 100) : null, last7,
    };
  }
  function setSalesGoal(sellerId, { goal } = {}) {
    assertIsSeller(sellerId);
    const g = goal == null || goal === '' || Number(goal) === 0 ? null : Number(goal);
    if (g != null && (!Number.isInteger(g) || g < 10000 || g > 10_000_000_00)) fail(400, 'La meta debe ser entre $100 y $10,000,000');
    db.run('UPDATE users SET sales_goal = ? WHERE id = ?', g, sellerId);
    return monthGoal(sellerId);
  }

  function config() {
    return {
      commissionRate, categories: CATEGORIES, conditions: CONDITIONS, currency: 'MXN', antiSnipeSeconds: antiSnipeMs / 1000,
      payments: payments.name, minCharge: payments.minCharge, requireSellerPayouts, unpaidGraceHours: unpaidGraceMs / HOUR,
      newBuyerLimit,
      cardToBid,
      taxRegimes: TAX_REGIMES,
      pushKey: push ? push.publicKey : null,
      aiSupport: !!ai,
      cfdiUses: CFDI_USES,
      sellerSignup,
      staffTwoFactor,
      sellerExperience: SELLER_EXPERIENCE,
    };
  }

  function stop() {
    for (const t of timers.values()) clearTimeout(t);
    timers.clear();
    for (const t of flashTimers.values()) clearTimeout(t);
    flashTimers.clear();
  }

  return {
    config, register, login, logout, userByToken, me, updateMe, profile, follow,
    listShows, createShow, updateShow, getShow, startShow, endShow, remind, chat,
    startAuction, bid, finishAuction, resumeAuctions,
    createGiveaway, enterGiveaway, drawGiveaway,
    createListing, updateListing, archiveListing, bulkListings, getListing, listListings, buyNow,
    setFavorite, listFavorites, react, startFlash, buyFlash, endFlash,
    purgeSessions,
    sellerStatementCsv,
    buyerOrders, sellerOrders, payOrders, checkout, completePayment, syncPayment, cancelPayment, handleStripeEvent,
    shipOrder, deliverOrder, cancelOrder, reviewOrder, autoRelease, cancelUnpaid,
    earnings, withdraw, payout, transferOrder, dashboard, connectOnboarding, connectStatus, connectDashboard,
    changePassword, logoutOthers, listSessions, audit,
    loginTwoFactor, twoFactorSetup, twoFactorEnable, twoFactorDisable, exportData, deleteAccount,
    suggest, monthGoal, setSalesGoal,
    passkeyRegisterOptions, passkeyRegister, listPasskeys, removePasskey, passkeyLoginOptions, passkeyLogin,
    getOrder, releaseEligible, createTicket, getTicket, listTickets, replyTicket, closeTicket,
    adminUsers, adminResetStrikes, adminTickets, adminHeldOrders, adminResolveOrder, adminSecurity, adminUnlock,
    adminOrders, adminUserDetail, adminLogoutUser, adminFinance, adminExportCsv, adminBroadcast,
    pushSubscribe, pushUnsubscribe, pushTest, sendPush, aiTurn, aiReport, requestHuman, staffQueue, assignTicket,
    addInternalNote, ticketReport, regenerateReport, adminTeam, adminSetRole,
    sellerAnalytics, duplicateListing, importListings, sharePreview, setAutoBid, cancelAutoBid, startTimedAuction, endingSoon, buyNowAuction,
    becomeSeller, createStaffAccount, resetStaffPassword, updateStaff,
    deleteShow, createSellerInvite, listSellerInvites, revokeSellerInvite, sellerInviteInfo, redeemSellerInvite,
    requestInvoice, markInvoiceIssued, sellerStatement, showLeaderboard, badgesOf,
    makeOffer, respondOffer, buyerOfferAction, listOffers, saveSearch, listSavedSearches, deleteSavedSearch, matchSavedSearches,
    cardSetup, cardConfirm, cardRemove, autoCharge, retryCharge, secondChanceOptions, offerSecondChance, setShowNotes, setSlowMode, assertAdmin, getQueue, setQueue, hostStats, upcomingItems, hasActiveShow, listMods, setMod, deleteChat, timeoutUser, liftTimeout, showBag, revokeSession, securityActivity, myBids, showCalendar,
    banUser, listBans, report, adminOverview, adminReports, resolveReport, suspendUser, adminAudit,
    listNotifications, readNotifications, conversations, thread, sendMessage, search, stop,
    showSeller: (id) => { const s = db.get('SELECT seller_id FROM shows WHERE id = ?', Number(id)); return s ? s.seller_id : null; },
  };
}

module.exports = { maskContact, createMarket, AppError, CATEGORIES, CONDITIONS, TICKET_CATEGORIES, trackingUrl };
