'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { monitorEventLoopDelay } = require('node:perf_hooks');
const crypto = require('node:crypto');
const zlib = require('node:zlib');
const { open } = require('./src/db');
const { createTurnServer, turnCredentials } = require('./src/turn');
const { createMarket, AppError } = require('./src/market');
const { createBreachCheck } = require('./src/breach');
const { createCaptcha } = require('./src/captcha');
const { createHub } = require('./src/realtime');
const { parseCookies } = require('./src/auth');
const { createStripeProvider, createSimulatedProvider, createDisabledProvider } = require('./src/payments');
const { createPush } = require('./src/push');
const { rateLimiter, securityHeaders, clientIp, isSameOrigin, sniffImage } = require('./src/security');

const PUBLIC_DIR = path.join(__dirname, 'public');

/** Versión instalada (commit corto de git), leída de .git sin ejecutar comandos. */
function gitVersion(start = __dirname) {
  try {
    let dir = start;
    while (!fs.existsSync(path.join(dir, '.git'))) {
      const up = path.dirname(dir);
      if (up === dir) return null;
      dir = up;
    }
    const git = path.join(dir, '.git');
    const head = fs.readFileSync(path.join(git, 'HEAD'), 'utf8').trim();
    if (!head.startsWith('ref: ')) return head.slice(0, 7);
    const ref = head.slice(5);
    const loose = path.join(git, ref);
    if (fs.existsSync(loose)) return fs.readFileSync(loose, 'utf8').trim().slice(0, 7);
    const packed = fs.readFileSync(path.join(git, 'packed-refs'), 'utf8').split('\n').find((l) => l.endsWith(` ${ref}`));
    return packed ? packed.slice(0, 7) : null;
  } catch { return null; }
}
const VERSION = gitVersion();
// Versión de los archivos de la interfaz (commit, o la hora de arranque si no hay git).
const ASSET_VERSION = VERSION || Date.now().toString(36);
const STARTED_AT = Date.now();
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.ico': 'image/x-icon',
};
const IMAGE_EXT = { 'image/png': '.png', 'image/jpeg': '.jpg', 'image/webp': '.webp', 'image/gif': '.gif' };
const JSON_LIMIT = 64 * 1024;
const UPLOAD_LIMIT = 7 * 1024 * 1024; // imagen de 4 MB + miniatura, en base64
const WEBHOOK_LIMIT = 1024 * 1024;

/** Quita los segmentos APP1 (EXIF/XMP, incluida la ubicación GPS) de un JPEG. */
function stripJpegMetadata(buf) {
  if (buf[0] !== 0xff || buf[1] !== 0xd8) return buf;
  const parts = [buf.subarray(0, 2)];
  let i = 2;
  while (i + 4 <= buf.length && buf[i] === 0xff) {
    const marker = buf[i + 1];
    if (marker === 0xda) break; // inicio de los datos de imagen
    const len = buf.readUInt16BE(i + 2);
    if (len < 2 || i + 2 + len > buf.length) return buf;
    if (marker !== 0xe1) parts.push(buf.subarray(i, i + 2 + len));
    i += 2 + len;
  }
  parts.push(buf.subarray(i));
  return Buffer.concat(parts);
}

function createApp({
  dataDir = path.join(__dirname, 'data'),
  dbFile,
  commissionRate = 0.05,
  publicUrl = '',
  extraOrigins = [], // otros dominios que también sirven la app (ej. el link anterior mientras se cambia de dominio)
  secureCookies = false,
  trustProxy = false,
  payments,
  stripePublishableKey = null,
  requireSellerPayouts = false,
  staffTwoFactor = false, // soporte y finanzas necesitan 2FA activa
  sellerSignup = false, // las cuentas nacen como comprador; vender requiere el alta de vendedor
  rateLimits = true,
  captcha = false, //  captcha anti-bots (prueba de trabajo) en registro y tras fallos de inicio de sesión
  breachCheck = false, // revisar contraseñas filtradas (Have I Been Pwned); en producción se activa desde configFromEnv
  backups = true,
  newSellerHoldMs = null,
  requireCardToBid = null,
  ai = null,
  push = undefined, // por defecto: push con claves VAPID en DATA_DIR; null lo desactiva
  // Video en vivo cuando la conexión directa falla: { urls: ['turns:host:10000?transport=tcp'], listen: '127.0.0.1:3478', secret?, relayIp? }
  turn = null,
} = {}) {
  const uploadsDir = path.join(dataDir, 'uploads');
  fs.mkdirSync(uploadsDir, { recursive: true });
  const db = open(dbFile || path.join(dataDir, 'remate.db'));
  const provider = payments || createSimulatedProvider({ publicUrl });
  // Con HTTPS se usa el prefijo __Host-: el navegador exige Secure, Path=/ y sin Domain.
  const SESSION_COOKIE = secureCookies ? '__Host-rl_session' : 'rl_session';
  const allowedOrigins = new Set(publicUrl ? [new URL(publicUrl).origin, ...extraOrigins] : []);
  const ipOf = (req) => clientIp(req, trustProxy);
  const cap = captcha ? createCaptcha() : null;
  /** true si el captcha no está activo o la solución enviada es válida. */
  const captchaOk = (body) => !cap || cap.verify(body && body.captcha);
  const breachCount = typeof breachCheck === 'function' ? breachCheck : createBreachCheck({ enabled: !!breachCheck });
  async function assertNotBreached(password) {
    const n = await breachCount(password);
    if (n > 0) {
      throw new AppError(400, `Esa contraseña apareció ${n.toLocaleString('es-MX')} ${n === 1 ? 'vez' : 'veces'} en filtraciones de otros sitios y es de las primeras que prueban los atacantes. Elige otra.`, 'breached_password');
    }
  }

  let market;
  const hub = createHub({
    resolveUser: (req) => {
      const u = market.userByToken(parseCookies(req.headers.cookie)[SESSION_COOKIE]);
      return u && !u.must_change_password ? u : null; // con contraseña temporal entra como anónimo
    },
    showSeller: (id) => market.showSeller(id),
  });
  let pushProvider = push;
  if (pushProvider === undefined) {
    try { pushProvider = createPush({ dataDir, subject: publicUrl || undefined }); } catch (e) { console.error('Push no disponible:', e.message); pushProvider = null; }
  }
  market = createMarket({
    db, hub, commissionRate, payments: provider, requireSellerPayouts, requireCardToBid, ai, push: pushProvider, sellerSignup, staffTwoFactor,
    ...(newSellerHoldMs != null ? { newSellerHoldMs } : {}),
  });
  market.resumeAuctions();
  // ── TURN: relevo de video para quien no logra conexión directa (NAT estricto, redes de oficina).
  // El secreto firma credenciales temporales; se genera una vez y queda en DATA_DIR (o TURN_SECRET).
  let turnSecret = null; let turnServer = null;
  const turnUrls = turn && Array.isArray(turn.urls) ? turn.urls.filter(Boolean) : [];
  if (turnUrls.length) {
    turnSecret = turn.secret;
    if (!turnSecret) {
      const f = path.join(dataDir, 'turn-secret');
      try { turnSecret = fs.readFileSync(f, 'utf8').trim(); } catch { /* aún no existe */ }
      if (!turnSecret) { turnSecret = crypto.randomBytes(32).toString('base64url'); fs.writeFileSync(f, turnSecret, { mode: 0o600 }); }
    }
    if (turn.listen) {
      const [host, port] = String(turn.listen).includes(':') ? [turn.listen.slice(0, turn.listen.lastIndexOf(':')), Number(turn.listen.slice(turn.listen.lastIndexOf(':') + 1))] : ['127.0.0.1', Number(turn.listen)];
      turnServer = createTurnServer({ secret: turnSecret, ...(turn.relayIp ? { relayIp: turn.relayIp } : {}), ...(turn.maxKbps ? { maxKbps: turn.maxKbps } : {}) });
      turnServer.listen(port, host).catch((e) => { console.error(`TURN: no se pudo abrir ${host}:${port}:`, e.message); turnServer = null; });
    }
  }
  const STUN = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }];
  // ── Salud del servidor (Administración → Sistema): retardo del event loop, peticiones y errores recientes.
  const startedAt = Date.now();
  const loopDelay = monitorEventLoopDelay({ resolution: 20 });
  loopDelay.enable();
  const metrics = { requests: 0, errors5xx: 0, slow: 0, recentErrors: [], loop: null, windowStart: Date.now() };
  const loopTimer = setInterval(() => {
    // Ventana de 1 minuto: lo que se ve en el panel es el último minuto, no el promedio histórico.
    metrics.loop = { p50: loopDelay.percentile(50) / 1e6, p99: loopDelay.percentile(99) / 1e6, max: loopDelay.max / 1e6 };
    loopDelay.reset();
  }, 60_000);
  loopTimer.unref();
  const noteError = (where, e) => {
    metrics.errors5xx++;
    metrics.recentErrors.unshift({ at: Date.now(), where, message: String((e && e.message) || e).slice(0, 160) });
    metrics.recentErrors.length = Math.min(metrics.recentErrors.length, 15);
  };
  // Respaldo diario de la base de datos (se conservan 14 días) en DATA_DIR/backups.
  const backupDir = path.join(dataDir, 'backups');
  let lastBackup = 0;
  try {
    const latest = fs.existsSync(backupDir) ? fs.readdirSync(backupDir).filter((f) => f.endsWith('.db')).sort().pop() : null;
    if (latest) lastBackup = fs.statSync(path.join(backupDir, latest)).mtimeMs;
  } catch { /* sin respaldos previos */ }
  const sweep = () => {
    try { market.autoRelease(); market.cancelUnpaid(); market.purgeSessions(); } catch (e) { console.error('Error en tareas periódicas', e); }
    market.releaseEligible().catch((e) => console.error('Error al reintentar depósitos', e));
    if (backups && Date.now() - lastBackup > 24 * 60 * 60 * 1000) {
      try { db.backup(backupDir); lastBackup = Date.now(); } catch (e) { console.error('Error al respaldar la base de datos', e); }
    }
  };
  sweep();
  const sweepTimer = setInterval(sweep, 15 * 60 * 1000);
  sweepTimer.unref();

  // ───────────────────────── Límites de tasa ─────────────────────────
  const limits = {
    api: rateLimiter({ windowMs: 60_000, max: 600 }), //            por IP
    auth: rateLimiter({ windowMs: 15 * 60_000, max: 20 }), //      por IP (login + registro)
    upload: rateLimiter({ windowMs: 60 * 60_000, max: 40 }), //    por usuario
    pay: rateLimiter({ windowMs: 10 * 60_000, max: 20 }), //       por usuario
    bid: rateLimiter({ windowMs: 10_000, max: 15 }), //            por usuario
    dm: rateLimiter({ windowMs: 60_000, max: 30 }), //             por usuario
    sensitive: rateLimiter({ windowMs: 60 * 60_000, max: 20 }), // contraseña, retiros, alta en Stripe
  };
  const limit = (name, key) => {
    if (!rateLimits) return;
    const wait = limits[name].hit(key);
    if (wait) { const e = new AppError(429, `Demasiadas solicitudes. Intenta en ${wait} s.`); e.retryAfter = wait; throw e; }
  };

  // ───────────────────────── Rutas ─────────────────────────
  const routes = [];
  const route = (method, pattern, handler, { auth = true, rate } = {}) => {
    const keys = [];
    const re = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '$');
    routes.push({ method, re, keys, handler, auth, rate });
  };
  const pub = { auth: false };
  const PENDING_PW_OK = new Set(['GET /api/me', 'POST /api/me/password', 'POST /api/auth/logout', 'GET /api/config', 'GET /api/captcha', 'GET /api/health']);
  const meta = (req) => ({ ip: ipOf(req), userAgent: String(req.headers['user-agent'] || '') });

  route('GET', '/api/health', () => ({ ok: true, version: VERSION }), pub);
  route('GET', '/api/config', () => ({ ...market.config(), stripePublishableKey }), pub);
  route('GET', '/api/captcha', ({ req }) => {
    limit('api', `cap:${ipOf(req)}`);
    return cap ? cap.challenge({ max: 50000 }) : { off: true };
  }, pub);
  route('POST', '/api/auth/register', async ({ body, res, req }) => {
    limit('auth', ipOf(req));
    // Trampa para bots: campo invisible que una persona nunca llena.
    if (body && body.website) throw new AppError(400, 'No pudimos crear la cuenta. Intenta de nuevo.');
    if (!captchaOk(body)) throw new AppError(428, 'Confirma que no eres un robot para crear tu cuenta.', 'captcha_required');
    await assertNotBreached(body && body.password);
    return withSession(res, market.register(body, meta(req)));
  }, pub);
  route('POST', '/api/auth/login', ({ body, res, req }) => {
    limit('auth', ipOf(req));
    const r = market.login(body, { ...meta(req), captchaOk: !cap || (body && body.captcha ? cap.verify(body.captcha) : false) });
    return r.twoFactor ? { twoFactor: true, ticket: r.ticket } : withSession(res, r);
  }, pub);
  // Llaves de acceso: el dominio (rpId) y el origen salen de PUBLIC_URL; sin él, del propio servidor.
  const webauthnCtx = (req) => {
    const o = publicUrl ? new URL(publicUrl) : new URL(`http://${req.headers.host || 'localhost'}`);
    return { origin: o.origin, rpId: o.hostname, userAgent: String(req.headers['user-agent'] || '') };
  };
  route('POST', '/api/auth/passkey/options', ({ req }) => { limit('auth', `pk:${ipOf(req)}`); return market.passkeyLoginOptions(webauthnCtx(req)); }, pub);
  route('POST', '/api/auth/passkey', ({ body, res, req }) => { limit('auth', ipOf(req)); return withSession(res, market.passkeyLogin(body, meta(req), webauthnCtx(req))); }, pub);
  route('GET', '/api/me/passkeys', ({ user }) => ({ passkeys: market.listPasskeys(user.id) }));
  route('POST', '/api/me/passkeys/options', ({ user, body, req }) => market.passkeyRegisterOptions(user.id, body, webauthnCtx(req)), { rate: 'sensitive' });
  route('POST', '/api/me/passkeys', ({ user, body, req }) => market.passkeyRegister(user.id, body, webauthnCtx(req)), { rate: 'sensitive' });
  route('DELETE', '/api/me/passkeys/:id', ({ user, params }) => market.removePasskey(user.id, params.id), { rate: 'sensitive' });
  route('POST', '/api/auth/2fa', ({ body, res, req }) => { limit('auth', ipOf(req)); return withSession(res, market.loginTwoFactor(body, meta(req))); }, pub);
  route('POST', '/api/auth/logout', ({ token, res, user, body }) => {
    market.logout(token, { userId: user && user.id, endpoint: body && typeof body.endpoint === 'string' ? body.endpoint : undefined });
    res.setHeader('Set-Cookie', cookie('', 0));
    return { ok: true };
  }, pub);
  route('GET', '/api/me', ({ user }) => (user ? market.me(user.id) : null), pub);
  route('PATCH', '/api/me', ({ user, body }) => market.updateMe(user.id, body));
  route('POST', '/api/me/password', async ({ user, body, token, req }) => {
    await assertNotBreached(body && body.next);
    return market.changePassword(user.id, body, token, meta(req));
  }, { rate: 'sensitive' });
  route('POST', '/api/me/logout-others', ({ user, token }) => market.logoutOthers(user.id, token));
  route('GET', '/api/me/sessions', ({ user, token }) => market.listSessions(user.id, token));
  route('DELETE', '/api/me/sessions/:id', ({ user, params, token }) => market.revokeSession(user.id, params.id, token), { rate: 'sensitive' });
  route('GET', '/api/me/security', ({ user }) => ({ events: market.securityActivity(user.id) }));
  route('GET', '/api/me/bids', ({ user }) => market.myBids(user.id));
  route('GET', '/api/shows/:id/calendar.ics', ({ params, req, res }) => {
    limit('api', `ics:${ipOf(req)}`);
    const origin = publicUrl ? new URL(publicUrl).origin : `http://${req.headers.host || 'localhost'}`;
    const ics = market.showCalendar(params.id, origin);
    res.writeHead(200, {
      'Content-Type': 'text/calendar; charset=utf-8',
      'Content-Disposition': `attachment; filename="${ics.filename}"`,
      'Cache-Control': 'no-store',
    });
    res.end(ics.body);
    return undefined;
  }, pub);
  route('POST', '/api/me/2fa/setup', ({ user }) => market.twoFactorSetup(user.id), { rate: 'sensitive' });
  route('POST', '/api/me/2fa/enable', ({ user, body }) => market.twoFactorEnable(user.id, body), { rate: 'sensitive' });
  route('POST', '/api/me/2fa/disable', ({ user, body }) => market.twoFactorDisable(user.id, body), { rate: 'sensitive' });
  route('GET', '/api/me/export', ({ user, res }) => {
    res.setHeader('Content-Disposition', `attachment; filename="remate-live-mis-datos-${user.id}.json"`);
    return market.exportData(user.id);
  }, { rate: 'sensitive' });
  route('POST', '/api/me/delete', ({ user, body, req, res }) => {
    const r = market.deleteAccount(user.id, body, meta(req));
    res.setHeader('Set-Cookie', cookie('', 0));
    return r;
  }, { rate: 'sensitive' });
  route('POST', '/api/me/card/setup', ({ user }) => market.cardSetup(user.id), { rate: 'sensitive' });
  route('POST', '/api/me/card/confirm', ({ user, body }) => market.cardConfirm(user.id, body), { rate: 'sensitive' });
  route('DELETE', '/api/me/card', ({ user }) => market.cardRemove(user.id), { rate: 'sensitive' });
  route('POST', '/api/push/subscribe', ({ user, body, req, token }) => market.pushSubscribe(user.id, { subscription: body.subscription, userAgent: req.headers['user-agent'], token }));
  route('POST', '/api/push/unsubscribe', ({ user, body }) => market.pushUnsubscribe(user.id, body));
  route('POST', '/api/push/test', ({ user }) => market.pushTest(user.id), { rate: 'dm' });
  route('POST', '/api/uploads', ({ body }) => ({ url: saveImage(body && body.dataUrl, body && body.thumb) }), { rate: 'upload' });

  route('GET', '/api/search', ({ query }) => market.search(query.get('q')), pub);
  route('GET', '/api/search/suggest', ({ query }) => market.suggest(query.get('q')), pub);
  route('PATCH', '/api/seller/goal', ({ user, body }) => market.setSalesGoal(user.id, body));
  route('GET', '/api/users/:username', ({ user, params }) => market.profile(params.username, user && user.id), pub);
  route('POST', '/api/users/:id/follow', ({ user, params }) => market.follow(user.id, params.id, true));
  route('DELETE', '/api/users/:id/follow', ({ user, params }) => market.follow(user.id, params.id, false));
  route('POST', '/api/reports', ({ user, body }) => market.report(user.id, body));

  route('GET', '/api/shows', ({ user, query }) => market.listShows({
    status: query.get('status') || 'live',
    category: query.get('category') || undefined,
    q: query.get('q') || undefined,
    followingOf: query.get('following') && user ? user.id : undefined,
    sellerId: query.get('seller') || undefined,
  }), pub);
  route('POST', '/api/shows', ({ user, body }) => market.createShow(user.id, body));
  route('GET', '/api/shows/:id', ({ user, params }) => market.getShow(params.id, user && user.id), pub);
  route('PATCH', '/api/shows/:id', ({ user, params, body }) => market.updateShow(user.id, params.id, body));
  route('PUT', '/api/shows/:id/notes', ({ user, params, body }) => market.setShowNotes(user.id, params.id, body));
  route('PUT', '/api/shows/:id/slow-mode', ({ user, params, body }) => market.setSlowMode(user.id, params.id, body));
  route('GET', '/api/shows/:id/queue', ({ user, params }) => market.getQueue(user.id, params.id));
  route('PUT', '/api/shows/:id/queue', ({ user, params, body }) => market.setQueue(user.id, params.id, body));
  route('GET', '/api/shows/:id/host-stats', ({ user, params }) => market.hostStats(user.id, params.id));
  route('GET', '/api/shows/:id/upcoming', ({ user, params }) => market.upcomingItems(params.id, user && user.id), pub);
  route('DELETE', '/api/shows/:id', ({ user, params }) => market.deleteShow(user.id, params.id));
  route('GET', '/api/seller-invites/:code', ({ params }) => market.sellerInviteInfo(params.code), pub);
  route('POST', '/api/seller-invites/redeem', ({ user, body }) => market.redeemSellerInvite(user.id, body && body.code), { rate: 'sensitive' });
  route('GET', '/api/admin/seller-invites', ({ user }) => market.listSellerInvites(user.id));
  route('POST', '/api/admin/seller-invites', ({ user, body }) => market.createSellerInvite(user.id, body));
  route('DELETE', '/api/admin/seller-invites/:code', ({ user, params }) => market.revokeSellerInvite(user.id, params.code));
  route('POST', '/api/shows/:id/start', ({ user, params }) => market.startShow(user.id, params.id));
  route('POST', '/api/shows/:id/end', ({ user, params }) => market.endShow(user.id, params.id));
  route('POST', '/api/shows/:id/remind', ({ user, params, body }) => market.remind(user.id, params.id, body.on !== false));
  route('POST', '/api/shows/:id/chat', ({ user, params, body }) => market.chat(user.id, params.id, body.body));
  route('POST', '/api/shows/:id/auctions', ({ user, params, body }) => market.startAuction(user.id, params.id, body));
  route('PUT', '/api/auctions/:id/auto', ({ user, params, body, req }) => market.setAutoBid(user.id, params.id, body, meta(req)), { rate: 'bid' });
  route('DELETE', '/api/auctions/:id/auto', ({ user, params }) => market.cancelAutoBid(user.id, params.id));
  route('POST', '/api/auctions/:id/bid', ({ user, params, body, req }) => market.bid(user.id, params.id, body.amount, meta(req)), { rate: 'bid' });
  route('POST', '/api/auctions/:id/finish', ({ user, params }) => {
    const a = db.get('SELECT seller_id FROM auctions WHERE id = ?', Number(params.id));
    if (!a || a.seller_id !== user.id) throw new AppError(403, 'No autorizado');
    return market.finishAuction(params.id, { force: true });
  });
  route('POST', '/api/shows/:id/giveaways', ({ user, params, body }) => market.createGiveaway(user.id, params.id, body));
  route('POST', '/api/giveaways/:id/enter', ({ user, params }) => market.enterGiveaway(user.id, params.id));
  route('POST', '/api/giveaways/:id/draw', ({ user, params }) => market.drawGiveaway(user.id, params.id));

  route('GET', '/api/listings', ({ user, query }) => market.listListings({
    category: query.get('category') || undefined,
    q: query.get('q') || undefined,
    sellerId: query.get('seller') || undefined,
    mine: query.get('mine') && user ? user.id : undefined,
    status: query.get('status') || undefined,
    ids: query.get('ids') || undefined,
  }), pub);
  route('POST', '/api/listings', ({ user, body }) => market.createListing(user.id, body));
  route('GET', '/api/listings/:id', ({ params, user, req }) => market.getListing(params.id, user && user.id, { viewKey: ipOf(req) }), pub);
  route('POST', '/api/listings/:id/timed-auction', ({ user, params, body }) => market.startTimedAuction(user.id, params.id, body));
  route('POST', '/api/auctions/:id/buy-now', ({ user, params, req }) => market.buyNowAuction(user.id, params.id, { ip: ipOf(req) }), { rate: 'bid' });
  route('GET', '/api/auctions/ending', ({ query }) => market.endingSoon({ category: query.get('category') || undefined, limit: query.get('limit') }), pub);
  route('POST', '/api/listings/:id/duplicate', ({ user, params }) => market.duplicateListing(user.id, params.id));
  route('POST', '/api/listings/import', ({ user, body }) => market.importListings(user.id, body), { rate: 'upload' });
  route('POST', '/api/listings/:id/favorite', ({ user, params, body }) => market.setFavorite(user.id, params.id, body.on !== false));
  route('GET', '/api/favorites', ({ user }) => market.listFavorites(user.id));
  route('POST', '/api/shows/:id/react', ({ user, params, body }) => market.react(user.id, params.id, body.emoji));
  route('POST', '/api/shows/:id/flash', ({ user, params, body }) => market.startFlash(user.id, params.id, body));
  route('POST', '/api/flash/:id/buy', ({ user, params }) => market.buyFlash(user.id, params.id), { rate: 'bid' });
  route('POST', '/api/flash/:id/end', ({ user, params }) => {
    const f = db.get('SELECT seller_id FROM flash_sales WHERE id = ?', Number(params.id));
    if (!f || f.seller_id !== user.id) throw new AppError(403, 'No autorizado');
    market.endFlash(Number(params.id));
    return { ok: true };
  });
  route('PATCH', '/api/listings/:id', ({ user, params, body }) => market.updateListing(user.id, params.id, body));
  route('DELETE', '/api/listings/:id', ({ user, params }) => market.archiveListing(user.id, params.id));
  route('POST', '/api/listings/bulk', ({ user, body }) => market.bulkListings(user.id, body));
  route('POST', '/api/listings/:id/offers', ({ user, params, body }) => market.makeOffer(user.id, params.id, body), { rate: 'bid' });
  route('GET', '/api/offers', ({ user, query }) => market.listOffers(user.id, { role: query.get('role') || 'received' }));
  route('POST', '/api/offers/:id/respond', ({ user, params, body }) => market.respondOffer(user.id, params.id, body), { rate: 'bid' });
  route('POST', '/api/offers/:id/action', ({ user, params, body }) => market.buyerOfferAction(user.id, params.id, body), { rate: 'bid' });
  route('GET', '/api/saved-searches', ({ user }) => market.listSavedSearches(user.id));
  route('POST', '/api/saved-searches', ({ user, body }) => market.saveSearch(user.id, body));
  route('DELETE', '/api/saved-searches/:id', ({ user, params }) => market.deleteSavedSearch(user.id, params.id));
  route('POST', '/api/listings/:id/buy', ({ user, params, body }) => market.buyNow(user.id, params.id, body), { rate: 'bid' });

  route('GET', '/api/orders', ({ user, query }) => market.buyerOrders(user.id, query.get('group') ? { group: query.get('group'), before: query.get('before'), limit: query.get('limit') } : undefined));
  route('GET', '/api/orders/:id', ({ user, params }) => market.getOrder(user.id, params.id));
  route('GET', '/api/support/tickets', ({ user }) => market.listTickets(user.id));
  route('POST', '/api/support/tickets', ({ user, body }) => market.createTicket(user.id, body), { rate: 'dm' });
  route('GET', '/api/support/tickets/:id', ({ user, params }) => market.getTicket(user.id, params.id));
  route('POST', '/api/support/tickets/:id/reply', ({ user, params, body }) => market.replyTicket(user.id, params.id, body), { rate: 'dm' });
  route('POST', '/api/support/tickets/:id/human', ({ user, params }) => market.requestHuman(user.id, params.id), { rate: 'dm' });
  route('GET', '/api/staff/queue', ({ user, query }) => market.staffQueue(user.id, { queue: query.get('queue') || 'mine' }));
  route('POST', '/api/staff/tickets/:id/assign', ({ user, params, body }) => market.assignTicket(user.id, params.id, body));
  route('POST', '/api/staff/tickets/:id/note', ({ user, params, body }) => market.addInternalNote(user.id, params.id, body), { rate: 'dm' });
  route('GET', '/api/staff/tickets/:id/report', ({ user, params }) => market.ticketReport(user.id, params.id));
  route('POST', '/api/staff/tickets/:id/report', ({ user, params }) => market.regenerateReport(user.id, params.id), { rate: 'sensitive' });
  route('POST', '/api/support/tickets/:id/close', ({ user, params, body }) => market.closeTicket(user.id, params.id, body));
  route('POST', '/api/orders/checkout', ({ user, body }) => market.checkout(user.id, body), { rate: 'pay' });
  route('POST', '/api/orders/pay', ({ user, body }) => market.checkout(user.id, body), { rate: 'pay' });
  route('POST', '/api/payments/:id/sync', ({ user, params }) => market.syncPayment(user.id, params.id), { rate: 'pay' });
  route('POST', '/api/payments/:id/cancel', ({ user, params }) => market.cancelPayment(user.id, params.id), { rate: 'pay' });
  route('POST', '/api/orders/:id/ship', ({ user, params, body }) => market.shipOrder(user.id, params.id, body));
  route('POST', '/api/orders/:id/deliver', ({ user, params, body }) => market.deliverOrder(user.id, params.id, body));
  route('POST', '/api/orders/:id/invoice', ({ user, params }) => market.requestInvoice(user.id, params.id));
  route('POST', '/api/orders/:id/invoice/issued', ({ user, params, body }) => market.markInvoiceIssued(user.id, params.id, body));
  route('GET', '/api/seller/statement', ({ user, query }) => market.sellerStatement(user.id, { month: query.get('month') }));
  route('GET', '/api/seller/statement.csv', ({ user, query, res }) => {
    const { month, csv } = market.sellerStatementCsv(user.id, { month: query.get('month') });
    res.writeHead(200, {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="remate-live-estado-${month}.csv"`,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    res.end(csv);
    return undefined;
  });
  route('GET', '/api/shows/:id/top', ({ params }) => market.showLeaderboard(params.id), pub);
  route('POST', '/api/orders/:id/cancel', ({ user, params }) => market.cancelOrder(user.id, params.id));
  route('POST', '/api/orders/:id/retry-charge', ({ user, params }) => market.retryCharge(user.id, params.id), { rate: 'pay' });
  route('GET', '/api/orders/:id/second-chance', ({ user, params }) => market.secondChanceOptions(user.id, params.id));
  route('POST', '/api/orders/:id/second-chance', ({ user, params, body }) => market.offerSecondChance(user.id, params.id, body), { rate: 'pay' });
  route('POST', '/api/orders/:id/review', ({ user, params, body }) => market.reviewOrder(user.id, params.id, body));

  route('GET', '/api/seller/dashboard', ({ user }) => market.dashboard(user.id));
  route('GET', '/api/seller/orders', ({ user, query }) => market.sellerOrders(user.id, query.get('status') || undefined, query.get('paged') ? { before: query.get('before'), limit: query.get('limit') } : undefined));
  route('GET', '/api/seller/analytics', ({ user, query }) => market.sellerAnalytics(user.id, { days: query.get('days') }));
  route('GET', '/api/seller/earnings', ({ user }) => market.earnings(user.id));
  route('POST', '/api/seller/payout', ({ user, body }) => market.payout(user.id, body), { rate: 'sensitive' });
  route('POST', '/api/seller/withdraw', ({ user, body }) => market.payout(user.id, body), { rate: 'sensitive' });
  route('POST', '/api/seller/stripe/onboard', ({ user, req }) => market.connectOnboarding(user.id, meta(req)), { rate: 'sensitive' });
  route('GET', '/api/seller/stripe/status', ({ user }) => market.connectStatus(user.id));
  route('POST', '/api/seller/stripe/dashboard', ({ user, body }) => market.connectDashboard(user.id, body), { rate: 'sensitive' });
  route('GET', '/api/seller/mods', ({ user }) => ({ mods: market.listMods(user.id) }));
  route('POST', '/api/seller/mods', ({ user, body }) => market.setMod(user.id, { userId: body.userId, username: body.username, on: body.on !== false }));
  route('DELETE', '/api/shows/:id/chat/:mid', ({ user, params }) => market.deleteChat(user.id, params.id, params.mid));
  route('POST', '/api/shows/:id/timeout', ({ user, params, body }) => market.timeoutUser(user.id, params.id, body || {}));
  route('DELETE', '/api/shows/:id/timeout/:uid', ({ user, params }) => market.liftTimeout(user.id, params.id, params.uid));
  route('GET', '/api/shows/:id/bag', ({ user, params }) => market.showBag(user.id, params.id));
  route('GET', '/api/seller/bans', ({ user }) => market.listBans(user.id));
  route('POST', '/api/seller/bans', ({ user, body }) => market.banUser(user.id, body.userId, body.on !== false));

  route('GET', '/api/notifications', ({ user }) => market.listNotifications(user.id));
  route('POST', '/api/notifications/read', ({ user }) => market.readNotifications(user.id));
  route('GET', '/api/messages', ({ user }) => market.conversations(user.id));
  route('GET', '/api/messages/:userId', ({ user, params }) => market.thread(user.id, params.userId));
  route('POST', '/api/messages/:userId', ({ user, params, body }) => market.sendMessage(user.id, params.userId, body.body), { rate: 'dm' });

  route('GET', '/api/admin/overview', ({ user }) => market.adminOverview(user.id));
  // Servidores ICE para el video. Con TURN, cada quien recibe credenciales temporales (6 h) ligadas
  // a su cuenta o, si no inició sesión, a una huella de su IP: así se aplican los límites por usuario.
  route('GET', '/api/rtc/ice', ({ user, req, query }) => {
    limit('api', `ice:${ipOf(req)}`);
    if (!turnSecret) return { iceServers: STUN, relay: false };
    // Credencial de anfitrión (más asignaciones) solo para quien tiene un show en vivo o programado.
    const host = user && query.get('role') === 'host' && market.hasActiveShow(user.id);
    const id = user ? `${host ? 'h' : 'u'}${user.id}` : `g${crypto.createHash('sha256').update(`${ipOf(req)}|${turnSecret}`).digest('hex').slice(0, 12)}`;
    const c = turnCredentials(turnSecret, id);
    return { iceServers: [...STUN, { urls: turnUrls, username: c.username, credential: c.credential }], ttl: c.ttl, relay: true };
  }, pub);
  route('GET', '/api/admin/system', ({ user }) => {
    market.assertAdmin(user.id);
    const mem = process.memoryUsage();
    let dbSize = 0; let backupsCount = 0;
    try { dbSize = fs.statSync(dbFile || path.join(dataDir, 'remate.db')).size; } catch { /* en memoria */ }
    try { backupsCount = fs.existsSync(backupDir) ? fs.readdirSync(backupDir).filter((f) => f.endsWith('.db')).length : 0; } catch { /* sin acceso */ }
    const loop = metrics.loop || { p50: loopDelay.percentile(50) / 1e6, p99: loopDelay.percentile(99) / 1e6, max: loopDelay.max / 1e6 };
    return {
      version: VERSION, node: process.version, startedAt, uptime: Date.now() - startedAt,
      memory: { rss: mem.rss, heapUsed: mem.heapUsed, heapTotal: mem.heapTotal },
      loop, requests: metrics.requests, errors5xx: metrics.errors5xx, recentErrors: metrics.recentErrors,
      realtime: hub.stats(), turn: turnSecret ? { urls: turnUrls, builtIn: !!turnServer, external: !turn.listen, ...(turnServer ? turnServer.stats() : {}) } : null, db: { size: dbSize, backups: backupsCount, lastBackup: lastBackup || null, backupsEnabled: !!backups },
      health: loop.p99 > 200 ? 'bad' : loop.p99 > 60 ? 'warn' : 'ok',
    };
  });
  route('GET', '/api/admin/reports', ({ user }) => market.adminReports(user.id));
  route('POST', '/api/admin/reports/:id/resolve', ({ user, params }) => market.resolveReport(user.id, params.id));
  route('POST', '/api/admin/users/:id/suspend', ({ user, params, body }) => market.suspendUser(user.id, params.id, body.on !== false, { code: body.code }));
  route('GET', '/api/admin/users', ({ user, query }) => market.adminUsers(user.id, query.get('q')));
  route('POST', '/api/admin/users/:id/strikes/reset', ({ user, params }) => market.adminResetStrikes(user.id, params.id));
  route('GET', '/api/admin/tickets', ({ user, query }) => market.adminTickets(user.id, query.get('status') || undefined));
  route('GET', '/api/admin/held', ({ user }) => market.adminHeldOrders(user.id));
  route('GET', '/api/admin/security', ({ user }) => market.adminSecurity(user.id));
  route('GET', '/api/admin/team', ({ user }) => market.adminTeam(user.id));
  route('POST', '/api/admin/staff', async ({ user, body }) => {
    if (body && body.password) await assertNotBreached(body.password);
    return market.createStaffAccount(user.id, body);
  }, { rate: 'sensitive' });
  route('POST', '/api/admin/staff/:id/password', async ({ user, params, body }) => {
    if (body && body.password) await assertNotBreached(body.password);
    return market.resetStaffPassword(user.id, params.id, body);
  }, { rate: 'sensitive' });
  route('PATCH', '/api/admin/staff/:id', ({ user, params, body }) => market.updateStaff(user.id, params.id, body));
  route('POST', '/api/me/seller', ({ user, body }) => market.becomeSeller(user.id, body), { rate: 'sensitive' });
  route('POST', '/api/admin/users/:id/role', ({ user, params, body }) => market.adminSetRole(user.id, params.id, body), { rate: 'sensitive' });
  route('GET', '/api/admin/version', ({ user }) => { market.adminOverview(user.id); return { version: VERSION, startedAt: STARTED_AT }; });
  route('GET', '/api/admin/orders', ({ user, query }) => market.adminOrders(user.id, { q: query.get('q'), filter: query.get('filter') }));
  route('GET', '/api/admin/users/:id', ({ user, params }) => market.adminUserDetail(user.id, params.id));
  route('POST', '/api/admin/users/:id/logout', ({ user, params }) => market.adminLogoutUser(user.id, params.id), { rate: 'sensitive' });
  route('GET', '/api/admin/finance', ({ user }) => market.adminFinance(user.id));
  route('POST', '/api/admin/broadcast', ({ user, body }) => market.adminBroadcast(user.id, body), { rate: 'sensitive' });
  route('GET', '/api/admin/export.csv', ({ user, query, res }) => {
    const csv = market.adminExportCsv(user.id, { from: query.get('from'), to: query.get('to') });
    res.writeHead(200, {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="remate-live-ventas-${new Date().toISOString().slice(0, 10)}.csv"`,
      'Cache-Control': 'no-store',
    });
    res.end(csv);
    return undefined;
  }, { rate: 'sensitive' });
  route('POST', '/api/admin/users/:id/unlock', ({ user, params }) => market.adminUnlock(user.id, params.id));
  route('POST', '/api/admin/orders/:id/resolve', ({ user, params, body }) => market.adminResolveOrder(user.id, params.id, body), { rate: 'sensitive' });
  route('GET', '/api/admin/audit', ({ user, query }) => market.adminAudit(user.id, query.get('limit')));

  // ───────────────────────── Utilidades HTTP ─────────────────────────
  function cookie(value, maxAge) {
    return `${SESSION_COOKIE}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secureCookies ? '; Secure' : ''}`;
  }
  function withSession(res, { user, token }) {
    res.setHeader('Set-Cookie', cookie(token, 30 * 24 * 60 * 60));
    return { user };
  }

  function decodeImage(dataUrl, maxBytes) {
    const m = /^data:(image\/(?:png|jpeg|webp|gif));base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ''));
    if (!m) throw new AppError(400, 'Imagen inválida (usa PNG, JPG, WEBP o GIF)');
    let buf = Buffer.from(m[2], 'base64');
    if (buf.length > maxBytes) throw new AppError(413, `La imagen supera ${Math.round(maxBytes / 1048576) || 1} MB`);
    const real = sniffImage(buf); // el tipo declarado no se usa: se verifica el contenido
    if (!real) throw new AppError(400, 'El archivo no es una imagen válida');
    if (real === 'image/jpeg') buf = stripJpegMetadata(buf);
    return { buf, real };
  }
  /**
   * Guarda la imagen. Si el navegador manda también una miniatura (≈480 px), se guarda junto como
   * <nombre>.t.<ext>: las tarjetas y listas la usan y bajan ~10 veces menos datos.
   */
  function saveImage(dataUrl, thumbUrl) {
    const { buf, real } = decodeImage(dataUrl, 4 * 1024 * 1024);
    let thumb = null;
    if (thumbUrl !== undefined && thumbUrl !== null) {
      thumb = decodeImage(thumbUrl, 512 * 1024);
      if (thumb.real !== real) throw new AppError(400, 'La miniatura debe ser del mismo formato que la imagen');
    }
    const id = crypto.randomBytes(12).toString('hex');
    const name = id + IMAGE_EXT[real];
    fs.writeFileSync(path.join(uploadsDir, name), buf, { flag: 'wx' });
    if (thumb) fs.writeFileSync(path.join(uploadsDir, `${id}.t${IMAGE_EXT[real]}`), thumb.buf, { flag: 'wx' });
    return `/uploads/${name}`;
  }

  function readBody(req, limitBytes) {
    return new Promise((resolve, reject) => {
      const declared = Number(req.headers['content-length'] || 0);
      if (declared > limitBytes) { reject(new AppError(413, 'Solicitud demasiado grande')); req.resume(); return; }
      let size = 0;
      const chunks = [];
      req.on('data', (c) => {
        size += c.length;
        if (size > limitBytes) { reject(new AppError(413, 'Solicitud demasiado grande')); req.destroy(); return; }
        chunks.push(c);
      });
      req.on('end', () => resolve(Buffer.concat(chunks)));
      req.on('error', reject);
    });
  }

  function sendJson(res, status, data) {
    const body = JSON.stringify(data === undefined ? null : data);
    const headers = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', Vary: 'Accept-Encoding' };
    // Respuestas grandes (listas de pedidos, publicaciones…) viajan comprimidas: ~10 veces menos datos móviles.
    if (res.acceptGzip && body.length > 1400) {
      const gz = zlib.gzipSync(body, { level: 5 });
      res.writeHead(status, { ...headers, 'Content-Encoding': 'gzip', 'Content-Length': gz.length });
      res.end(gz);
      return;
    }
    res.writeHead(status, headers);
    res.end(body);
  }

  // ── Archivos de la interfaz comprimidos (brotli / gzip) y con ETag, guardados en memoria ──
  const COMPRESSIBLE = new Set(['.html', '.js', '.css', '.svg', '.json', '.webmanifest']);
  const staticCache = new Map(); // ruta -> { mtime, etag, raw, br, gz, type }
  function loadStatic(file) {
    const st = fs.statSync(file);
    const hit = staticCache.get(file);
    if (hit && hit.mtime === st.mtimeMs) return hit;
    let raw = fs.readFileSync(file);
    // index.html: los recursos llevan la versión para poder guardarlos en caché sin riesgo.
    if (file.endsWith('index.html')) {
      raw = Buffer.from(raw.toString('utf8').replace(/(href|src)="\/(app\.js|styles\.css|theme\.js)"/g, `$1="/$2?v=${ASSET_VERSION}"`));
    }
    const entry = {
      mtime: st.mtimeMs, raw, type: MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
      etag: `W/"${crypto.createHash('sha1').update(raw).digest('base64url').slice(0, 20)}"`,
      br: zlib.brotliCompressSync(raw, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11 } }),
      gz: zlib.gzipSync(raw, { level: 9 }),
    };
    staticCache.set(file, entry);
    return entry;
  }
  function serveStatic(req, res, file, cache) {
    if (!COMPRESSIBLE.has(path.extname(file).toLowerCase())) return serveFile(res, file, cache);
    let e;
    try { e = loadStatic(file); } catch { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('No encontrado'); return; }
    const headers = { 'Content-Type': e.type, 'Cache-Control': cache, ETag: e.etag, Vary: 'Accept-Encoding' };
    if (req.headers['if-none-match'] === e.etag) { res.writeHead(304, headers); res.end(); return; }
    const accept = String(req.headers['accept-encoding'] || '');
    let body = e.raw;
    if (/\bbr\b/.test(accept)) { body = e.br; headers['Content-Encoding'] = 'br'; } else if (/\bgzip\b/.test(accept)) { body = e.gz; headers['Content-Encoding'] = 'gzip'; }
    headers['Content-Length'] = body.length;
    res.writeHead(200, headers);
    res.end(req.method === 'HEAD' ? undefined : body);
  }

  function serveFile(res, file, cache) {
    fs.stat(file, (err, st) => {
      if (err || !st.isFile()) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('No encontrado');
        return;
      }
      res.writeHead(200, {
        'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
        'Content-Length': st.size,
        'Cache-Control': cache,
      });
      fs.createReadStream(file).pipe(res);
    });
  }

  /** Vista previa de "Vende en Remate Live" (con la oferta de fundador si trae código de invitación). */
  function sellerPitch(code) {
    const info = code ? market.sellerInviteInfo(code) : { valid: false };
    const base = (commissionRate * 100).toLocaleString('es-MX', { maximumFractionDigits: 1 });
    return {
      title: info.valid ? `Te invitan a vender en Remate Live: ${info.feePct}% de comisión por ${info.days} días` : `Vende en vivo en Remate Live: ${base}% de comisión`,
      description: 'Subastas en vivo con cobro automático a tarjeta: sin apartados que no pagan, sin mensualidades y con depósitos directos a tu banco.',
      hash: `#/vender${info.valid ? `?code=${encodeURIComponent(String(code).toUpperCase())}` : ''}`,
      image: null,
    };
  }
  /** Página mínima con etiquetas Open Graph que redirige a la app (sin scripts: solo meta refresh). */
  function sharePage(req, res, kind, id, query) {
    const data = kind === 'v' ? sellerPitch(id) : market.sharePreview({ s: 'show', a: 'listing', t: 'store' }[kind], id);
    const origin = publicUrl ? new URL(publicUrl).origin : `http://${req.headers.host || 'localhost'}`;
    let hash = data ? data.hash : '#/';
    // Enlace de invitación de una tienda: /t/<usuario>?invita=1 → registro con referido
    if (data && kind === 't' && query.get('invita') === '1') {
      hash = `#/entrar?ref=${encodeURIComponent(data.username)}&next=${encodeURIComponent(data.hash)}`;
    }
    const raster = data && data.image && /\.(jpg|png|webp|gif)$/.test(data.image) ? `${origin}${data.image}` : `${origin}/og-default.jpg`;
    const e = (x) => String(x == null ? '' : x).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const title = data ? data.title : 'Remate Live';
    const desc = data ? data.description : 'Subastas en vivo de coleccionables con la comisión más baja.';
    const target = `${origin}/${hash}`;
    const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${e(title)}</title>
<meta name="description" content="${e(desc).slice(0, 300)}">
<meta property="og:type" content="website"><meta property="og:site_name" content="Remate Live">
<meta property="og:title" content="${e(title)}"><meta property="og:description" content="${e(desc).slice(0, 300)}">
<meta property="og:image" content="${e(raster)}"><meta property="og:url" content="${e(`${origin}${url(req)}`)}">
<meta name="twitter:card" content="summary_large_image">
<meta http-equiv="refresh" content="0;url=${e(target)}">
<link rel="canonical" href="${e(target)}">
<style>body{font:16px system-ui;background:#09090e;color:#fff;display:grid;place-items:center;min-height:100vh;margin:0}a{color:#b9a6ff}</style></head>
<body><p><a href="${e(target)}">Abrir en Remate Live</a></p></body></html>`;
    res.writeHead(data ? 200 : 404, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=300' });
    res.end(html);
  }
  const url = (req) => { try { return new URL(req.url, 'http://x').pathname; } catch { return '/'; } };

  async function handleWebhook(req, res) {
    const raw = await readBody(req, WEBHOOK_LIMIT);
    let event;
    try {
      event = provider.parseWebhook(raw, req.headers['stripe-signature']);
    } catch (e) {
      return sendJson(res, 400, { error: 'Firma de webhook inválida' });
    }
    try {
      await market.handleStripeEvent(event);
      return sendJson(res, 200, { received: true });
    } catch (e) {
      console.error('Error procesando webhook', event.type, e);
      return sendJson(res, 500, { error: 'Error procesando el evento' }); // Stripe lo reintentará
    }
  }

  async function handleApi(req, res, url) {
    if (rateLimits) {
      const wait = limits.api.hit(ipOf(req));
      if (wait) { res.setHeader('Retry-After', wait); return sendJson(res, 429, { error: 'Demasiadas solicitudes' }); }
    }
    if (req.method === 'POST' && url.pathname === '/api/stripe/webhook') return handleWebhook(req, res);
    const r = routes.find((x) => x.method === req.method && x.re.test(url.pathname));
    if (!r) return sendJson(res, 404, { error: 'Ruta no encontrada' });
    const m = r.re.exec(url.pathname);
    const params = {};
    try {
      r.keys.forEach((k, i) => { params[k] = decodeURIComponent(m[i + 1]); });
    } catch { return sendJson(res, 400, { error: 'Ruta inválida' }); }
    const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
    const user = market.userByToken(token);
    let body = {};
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      // Defensa CSRF: solo JSON y solo desde nuestro propio origen.
      if (!isSameOrigin(req, allowedOrigins)) return sendJson(res, 403, { error: 'Origen no permitido' });
      if (!String(req.headers['content-type'] || '').startsWith('application/json')) {
        return sendJson(res, 415, { error: 'Content-Type debe ser application/json' });
      }
      const raw = (await readBody(req, (url.pathname === '/api/uploads' || url.pathname === '/api/listings/import') ? UPLOAD_LIMIT : JSON_LIMIT)).toString('utf8');
      try { body = raw ? JSON.parse(raw) : {}; } catch { return sendJson(res, 400, { error: 'JSON inválido' }); }
      if (!body || typeof body !== 'object' || Array.isArray(body)) body = {};
    }
    if (r.auth && !user) return sendJson(res, 401, { error: 'Inicia sesión para continuar' });
    // Contraseña temporal (personal creado por administración): solo puede cambiarla o salir.
    if (user && user.must_change_password && !PENDING_PW_OK.has(`${req.method} ${url.pathname}`)) {
      return sendJson(res, 403, { error: 'Cambia tu contraseña temporal para continuar', code: 'password_change_required' });
    }
    if (r.rate && user) limit(r.rate, user.id);
    metrics.requests++;
    const out = await r.handler({ req, res, params, query: url.searchParams, body, user, token });
    if (!res.headersSent) sendJson(res, 200, out); // algunas rutas (CSV) responden por su cuenta
  }

  const server = http.createServer(async (req, res) => {
    securityHeaders(res, { secure: secureCookies });
    res.acceptGzip = /\bgzip\b/.test(String(req.headers['accept-encoding'] || ''));
    let url;
    try { url = new URL(req.url, 'http://localhost'); } catch { res.writeHead(400); res.end(); return; }
    try {
      if (url.pathname.startsWith('/api/')) return await handleApi(req, res, url);
      if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); res.end(); return; }
      // Enlaces para compartir con vista previa (WhatsApp, Facebook, X…): /s/<show>, /a/<artículo>, /t/<tienda>
      const share = /^\/(s|a|t)\/([A-Za-z0-9_.]{1,40})\/?$/.exec(url.pathname);
      if (share) return sharePage(req, res, share[1], share[2], url.searchParams);
      const pitch = /^\/vender(?:\/([A-Za-z0-9]{4,12}))?\/?$/.exec(url.pathname);
      if (pitch) return sharePage(req, res, 'v', pitch[1] || '', url.searchParams);
      if (url.pathname.startsWith('/uploads/')) {
        const name = path.basename(url.pathname);
        const um = /^([a-f0-9]{24})(\.t)?\.(png|jpg|webp|gif)$/.exec(name);
        if (!um) { res.writeHead(404); res.end(); return; }
        res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self'; sandbox");
        // Miniatura: si la imagen es de antes (sin miniatura) se entrega la original.
        const file = path.join(uploadsDir, name);
        if (um[2] && !fs.existsSync(file)) return serveFile(res, path.join(uploadsDir, `${um[1]}.${um[3]}`), 'public, max-age=86400');
        return serveFile(res, file, 'public, max-age=31536000, immutable');
      }
      let rel;
      try { rel = path.normalize(decodeURIComponent(url.pathname)).replace(/^([/\\])+/, ''); } catch { res.writeHead(400); res.end(); return; }
      const file = path.join(PUBLIC_DIR, rel || 'index.html');
      if (!file.startsWith(PUBLIC_DIR + path.sep) && file !== PUBLIC_DIR) { res.writeHead(403); res.end(); return; }
      const target = fs.existsSync(file) && fs.statSync(file).isFile() ? file : path.join(PUBLIC_DIR, 'index.html');
      // Con ?v=<versión> el archivo nunca cambia: el celular lo guarda un año y solo lo vuelve a bajar al actualizar.
      const versioned = url.searchParams.get('v') && url.searchParams.get('v') === ASSET_VERSION;
      return serveStatic(req, res, target, target.endsWith('index.html') ? 'no-cache' : versioned ? 'public, max-age=31536000, immutable' : 'public, max-age=300');
    } catch (e) {
      if (e instanceof AppError) {
        if (e.retryAfter) res.setHeader('Retry-After', e.retryAfter);
        return sendJson(res, e.status, { ...(e.extra || {}), error: e.message, ...(e.code ? { code: e.code } : {}) });
      }
      if (e && e.status === 503 && !res.headersSent) return sendJson(res, 503, { error: e.message }); // pagos en prelanzamiento
      console.error(e);
      noteError(`${req.method} ${url.pathname.replace(/\/\d+/g, '/:id')}`, e);
      if (!res.headersSent) sendJson(res, 500, { error: 'Error interno' });
    }
  });
  server.requestTimeout = 30_000;
  server.headersTimeout = 15_000;

  server.on('upgrade', (req, socket, head) => {
    let pathname = '';
    try { pathname = new URL(req.url, 'http://localhost').pathname; } catch { /* inválida */ }
    // Evita el secuestro de WebSocket entre sitios: la cookie viaja sola, así que se exige nuestro origen.
    if (pathname !== '/ws' || !req.headers.origin || !isSameOrigin(req, allowedOrigins)) return socket.destroy();
    hub.handleUpgrade(req, socket, head, ipOf(req));
  });

  server.on('close', () => {
    if (turnServer) turnServer.close();
    market.stop();
    hub.close();
    clearInterval(sweepTimer);
    Object.values(limits).forEach((l) => l.stop());
    db.close();
  });

  return { server, market, db, hub, turn: turnServer };
}

/** Lee y valida la configuración del entorno. Falla al arrancar si algo inseguro queda mal configurado. */
function configFromEnv(env = process.env) {
  const prod = env.NODE_ENV === 'production';
  const publicUrl = (env.PUBLIC_URL || '').replace(/\/+$/, '');
  const rate = env.COMMISSION_RATE !== undefined ? Number(env.COMMISSION_RATE) : 0.05;
  if (!(rate >= 0 && rate < 1)) throw new Error('COMMISSION_RATE debe estar entre 0 y 1 (ej. 0.05)');
  if (publicUrl) new URL(publicUrl); // valida formato
  if (prod && !publicUrl.startsWith('https://')) throw new Error('En producción define PUBLIC_URL con https:// (ej. https://remate.mx)');
  // Dominios adicionales (separados por coma) desde los que también se puede usar la app.
  const extraOrigins = String(env.EXTRA_ORIGINS || '').split(',').map((x) => x.trim()).filter(Boolean).map((x) => {
    let u;
    try { u = new URL(x); } catch { throw new Error(`EXTRA_ORIGINS: "${x}" no es una URL válida`); }
    if (u.protocol !== 'https:' && !(u.protocol === 'http:' && !prod)) throw new Error(`EXTRA_ORIGINS: "${x}" debe usar https://`);
    return u.origin;
  });

  let payments;
  const key = env.STRIPE_SECRET_KEY || '';
  if (key) {
    if (!/^(sk|rk)_(test|live)_/.test(key)) throw new Error('STRIPE_SECRET_KEY no parece una clave secreta de Stripe (sk_… o rk_…)');
    if (key.includes('_live_') && !prod) console.warn('⚠️  Usando una clave LIVE de Stripe fuera de producción.');
    if (!publicUrl) throw new Error('Define PUBLIC_URL: Stripe necesita URLs de regreso absolutas');
    const pk = env.STRIPE_PUBLISHABLE_KEY || '';
    if (!/^pk_(test|live)_/.test(pk)) throw new Error('Define STRIPE_PUBLISHABLE_KEY (pk_…): el formulario de pago la necesita en el navegador');
    if (pk.includes('_live_') !== key.includes('_live_')) throw new Error('STRIPE_PUBLISHABLE_KEY y STRIPE_SECRET_KEY deben ser ambas de prueba o ambas reales');
    if (!env.STRIPE_WEBHOOK_SECRET) {
      if (prod) throw new Error('En producción define STRIPE_WEBHOOK_SECRET (whsec_…)');
      console.warn('⚠️  Sin STRIPE_WEBHOOK_SECRET: los pagos se confirman al volver de Checkout, pero no llegarán eventos (OXXO, disputas, cuentas).');
    }
    payments = createStripeProvider({
      secretKey: key,
      webhookSecret: [env.STRIPE_WEBHOOK_SECRET, env.STRIPE_CONNECT_WEBHOOK_SECRET].filter(Boolean),
      publicUrl,
      country: env.STRIPE_COUNTRY || 'MX',
      statementSuffix: env.STRIPE_STATEMENT_SUFFIX !== undefined ? env.STRIPE_STATEMENT_SUFFIX : 'REMATE',
    });
  } else {
    if (prod && env.ALLOW_SIMULATED_PAYMENTS !== '1') {
      // Prelanzamiento: la URL pública funciona, pero sin cobrar nada hasta poner las claves de Stripe.
      console.warn('⚠️  Sin STRIPE_SECRET_KEY: pagos DESACTIVADOS (prelanzamiento). Configura Stripe para cobrar.');
      payments = createDisabledProvider();
    } else {
      payments = createSimulatedProvider({ publicUrl });
    }
  }
  return {
    port: Number(env.PORT) || 3000,
    // En una PC detrás de Tailscale usa HOST=127.0.0.1 para que solo se llegue a la app por el proxy.
    host: env.HOST || '0.0.0.0',
    dataDir: env.DATA_DIR || path.join(__dirname, 'data'),
    commissionRate: rate,
    publicUrl,
    extraOrigins,
    secureCookies: env.SECURE_COOKIES ? env.SECURE_COOKIES === '1' : publicUrl.startsWith('https://'),
    trustProxy: env.TRUST_PROXY === '1',
    // Rechaza contraseñas filtradas (activo por defecto; BREACH_CHECK=0 lo apaga si la PC no tiene internet)
    breachCheck: env.BREACH_CHECK !== '0',
    captcha: env.CAPTCHA !== '0',
    stripePublishableKey: payments.name === 'stripe' ? env.STRIPE_PUBLISHABLE_KEY : null,
    // Cuentas de comprador por defecto con alta de vendedor (SELLER_SIGNUP=0 deja vender a todos)
    sellerSignup: env.SELLER_SIGNUP !== '0',
    // El personal de soporte/finanzas debe tener verificación en dos pasos (STAFF_2FA=0 lo apaga)
    staffTwoFactor: env.STAFF_2FA !== '0',
    requireSellerPayouts: env.REQUIRE_SELLER_PAYOUTS ? env.REQUIRE_SELLER_PAYOUTS === '1' : payments.name === 'stripe',
    // Tarjeta guardada obligatoria para pujar (por defecto: sí con Stripe real).
    requireCardToBid: env.REQUIRE_CARD_TO_BID ? env.REQUIRE_CARD_TO_BID === '1' : null,
    // Asistente de soporte con Claude: se activa al poner ANTHROPIC_API_KEY en .env.
    ai: env.ANTHROPIC_API_KEY && env.AI_SUPPORT !== '0'
      ? require('./src/ai').createAiSupport({ apiKey: env.ANTHROPIC_API_KEY, model: env.AI_SUPPORT_MODEL || undefined })
      : null,
    payments,
    // TURN para el video: TURN_URL=turns:mi-pc.ts.net:10000?transport=tcp (ver scripts/setup-turn.ps1).
    // TURN_LISTEN=off usa un TURN externo (coturn con use-auth-secret y el mismo TURN_SECRET).
    turn: env.TURN_URL ? {
      urls: String(env.TURN_URL).split(',').map((x) => x.trim()).filter(Boolean).map((u) => {
        if (!/^turns?:[^\s]+$/.test(u)) throw new Error(`TURN_URL: "${u}" debe empezar con turn: o turns:`);
        return u;
      }),
      secret: env.TURN_SECRET || undefined,
      listen: env.TURN_LISTEN === 'off' ? null : env.TURN_LISTEN || '127.0.0.1:3478',
      relayIp: env.TURN_RELAY_IP || undefined,
      maxKbps: env.TURN_MAX_KBPS ? Number(env.TURN_MAX_KBPS) : undefined,
    } : null,
  };
}

if (require.main === module) {
  // Registro con fecha y hora (solo ASCII: el log de Windows no maneja bien los acentos).
  const stamp = () => new Date().toISOString().replace('T', ' ').slice(0, 19);
  const log = (msg) => console.log(`[${stamp()}] ${msg}`);
  process.on('uncaughtException', (e) => {
    console.error(`[${stamp()}] ERROR NO CONTROLADO, la app se reinicia:`, e && e.stack ? e.stack : e);
    process.exit(1); // la tarea programada la vuelve a iniciar
  });
  process.on('unhandledRejection', (e) => {
    console.error(`[${stamp()}] Promesa rechazada sin manejar:`, e && e.stack ? e.stack : e);
  });
  // Detector de bloqueos: si el proceso se congela más de 2 s, queda registrado con la hora.
  let lastBeat = Date.now();
  setInterval(() => {
    const lag = Date.now() - lastBeat - 1000;
    if (lag > 2000) log(`AVISO: el proceso estuvo bloqueado ${Math.round(lag / 1000)} s`);
    lastBeat = Date.now();
  }, 1000).unref();

  const envFile = path.join(__dirname, '.env');
  if (fs.existsSync(envFile)) process.loadEnvFile(envFile);
  const cfg = configFromEnv();
  const { server, hub } = createApp(cfg);
  server.on('error', (e) => { console.error(`[${stamp()}] No se pudo abrir el puerto ${cfg.port}:`, e.message); process.exit(1); });
  server.listen(cfg.port, cfg.host, () => {
    log(`Remate Live iniciado (version ${VERSION || '?'}) en ${cfg.publicUrl || `http://localhost:${cfg.port}`} - comision ${(cfg.commissionRate * 100).toFixed(1)}% - pagos: ${cfg.payments.name}`);
  });
  // Apagado en máximo 3 s: se cortan las conexiones abiertas (video y chat en vivo) para no quedar
  // "a medio cerrar" sin contestar, que impedía que Windows la reiniciara.
  let closing = false;
  const shutdown = (why) => {
    if (closing) return;
    closing = true;
    log(`Apagando (${why})`);
    setTimeout(() => process.exit(0), 3000).unref();
    try { hub.close(); } catch { /* ya cerrado */ }
    server.close(() => process.exit(0));
    if (server.closeAllConnections) server.closeAllConnections();
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('Ctrl+C'));
  process.on('SIGHUP', () => shutdown('se cerro la ventana'));
  process.on('SIGBREAK', () => shutdown('Ctrl+Break'));
}

module.exports = { createApp, configFromEnv, stripJpegMetadata, gitVersion };
