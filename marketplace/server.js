'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { open } = require('./src/db');
const { createMarket, AppError } = require('./src/market');
const { createHub } = require('./src/realtime');
const { parseCookies } = require('./src/auth');

const PUBLIC_DIR = path.join(__dirname, 'public');
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.ico': 'image/x-icon',
};
const IMAGE_TYPES = { 'image/png': '.png', 'image/jpeg': '.jpg', 'image/webp': '.webp', 'image/gif': '.gif' };
const SESSION_COOKIE = 'rl_session';

function createApp({ dataDir = path.join(__dirname, 'data'), dbFile, commissionRate, secureCookies = false } = {}) {
  const uploadsDir = path.join(dataDir, 'uploads');
  fs.mkdirSync(uploadsDir, { recursive: true });
  const db = open(dbFile || path.join(dataDir, 'remate.db'));

  let market;
  const hub = createHub({
    resolveUser: (req) => market.userByToken(parseCookies(req.headers.cookie)[SESSION_COOKIE]),
    showSeller: (id) => market.showSeller(id),
  });
  market = createMarket({ db, hub, commissionRate });
  market.resumeAuctions();
  market.autoRelease();
  const releaseTimer = setInterval(() => market.autoRelease(), 60 * 60 * 1000);
  releaseTimer.unref();

  // ───────────────────────── Rutas ─────────────────────────
  const routes = [];
  const route = (method, pattern, handler, { auth = true } = {}) => {
    const keys = [];
    const re = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '$');
    routes.push({ method, re, keys, handler, auth });
  };
  const pub = { auth: false };

  route('GET', '/api/config', () => market.config(), pub);
  route('POST', '/api/auth/register', ({ body, res }) => withSession(res, market.register(body)), pub);
  route('POST', '/api/auth/login', ({ body, res }) => withSession(res, market.login(body)), pub);
  route('POST', '/api/auth/logout', ({ token, res }) => {
    if (token) market.logout(token);
    res.setHeader('Set-Cookie', cookie('', 0));
    return { ok: true };
  }, pub);
  route('GET', '/api/me', ({ user }) => (user ? market.me(user.id) : null), pub);
  route('PATCH', '/api/me', ({ user, body }) => market.updateMe(user.id, body));
  route('POST', '/api/uploads', ({ body }) => ({ url: saveImage(body && body.dataUrl) }));

  route('GET', '/api/search', ({ query }) => market.search(query.get('q')), pub);
  route('GET', '/api/users/:username', ({ user, params }) => market.profile(params.username, user && user.id), pub);
  route('POST', '/api/users/:id/follow', ({ user, params }) => market.follow(user.id, params.id, true));
  route('DELETE', '/api/users/:id/follow', ({ user, params }) => market.follow(user.id, params.id, false));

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
  route('POST', '/api/shows/:id/start', ({ user, params }) => market.startShow(user.id, params.id));
  route('POST', '/api/shows/:id/end', ({ user, params }) => market.endShow(user.id, params.id));
  route('POST', '/api/shows/:id/remind', ({ user, params, body }) => market.remind(user.id, params.id, body.on !== false));
  route('POST', '/api/shows/:id/chat', ({ user, params, body }) => market.chat(user.id, params.id, body.body));
  route('POST', '/api/shows/:id/auctions', ({ user, params, body }) => market.startAuction(user.id, params.id, body));
  route('POST', '/api/auctions/:id/bid', ({ user, params, body }) => market.bid(user.id, params.id, body.amount));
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
  }), pub);
  route('POST', '/api/listings', ({ user, body }) => market.createListing(user.id, body));
  route('GET', '/api/listings/:id', ({ params }) => market.getListing(params.id), pub);
  route('PATCH', '/api/listings/:id', ({ user, params, body }) => market.updateListing(user.id, params.id, body));
  route('DELETE', '/api/listings/:id', ({ user, params }) => market.archiveListing(user.id, params.id));
  route('POST', '/api/listings/:id/buy', ({ user, params, body }) => market.buyNow(user.id, params.id, body));

  route('GET', '/api/orders', ({ user }) => market.buyerOrders(user.id));
  route('POST', '/api/orders/pay', ({ user, body }) => market.payOrders(user.id, body));
  route('POST', '/api/orders/:id/ship', ({ user, params, body }) => market.shipOrder(user.id, params.id, body));
  route('POST', '/api/orders/:id/deliver', ({ user, params }) => market.deliverOrder(user.id, params.id));
  route('POST', '/api/orders/:id/cancel', ({ user, params }) => market.cancelOrder(user.id, params.id));
  route('POST', '/api/orders/:id/review', ({ user, params, body }) => market.reviewOrder(user.id, params.id, body));

  route('GET', '/api/seller/dashboard', ({ user }) => market.dashboard(user.id));
  route('GET', '/api/seller/orders', ({ user, query }) => market.sellerOrders(user.id, query.get('status') || undefined));
  route('GET', '/api/seller/earnings', ({ user }) => market.earnings(user.id));
  route('POST', '/api/seller/withdraw', ({ user, body }) => market.withdraw(user.id, body));

  route('GET', '/api/notifications', ({ user }) => market.listNotifications(user.id));
  route('POST', '/api/notifications/read', ({ user }) => market.readNotifications(user.id));
  route('GET', '/api/messages', ({ user }) => market.conversations(user.id));
  route('GET', '/api/messages/:userId', ({ user, params }) => market.thread(user.id, params.userId));
  route('POST', '/api/messages/:userId', ({ user, params, body }) => market.sendMessage(user.id, params.userId, body.body));

  // ───────────────────────── Utilidades HTTP ─────────────────────────
  function cookie(value, maxAge) {
    return `${SESSION_COOKIE}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secureCookies ? '; Secure' : ''}`;
  }
  function withSession(res, { user, token }) {
    res.setHeader('Set-Cookie', cookie(token, 60 * 24 * 60 * 60));
    return { user };
  }

  function saveImage(dataUrl) {
    const m = /^data:(image\/(?:png|jpeg|webp|gif));base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ''));
    if (!m) throw new AppError(400, 'Imagen inválida (usa PNG, JPG, WEBP o GIF)');
    const buf = Buffer.from(m[2], 'base64');
    if (buf.length > 4 * 1024 * 1024) throw new AppError(413, 'La imagen supera 4 MB');
    const name = crypto.randomBytes(12).toString('hex') + IMAGE_TYPES[m[1]];
    fs.writeFileSync(path.join(uploadsDir, name), buf);
    return `/uploads/${name}`;
  }

  function readBody(req, limit = 6 * 1024 * 1024) {
    return new Promise((resolve, reject) => {
      let size = 0;
      const chunks = [];
      req.on('data', (c) => {
        size += c.length;
        if (size > limit) { reject(new AppError(413, 'Solicitud demasiado grande')); req.destroy(); return; }
        chunks.push(c);
      });
      req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
      req.on('error', reject);
    });
  }

  function sendJson(res, status, data) {
    const body = JSON.stringify(data === undefined ? null : data);
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(body);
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

  async function handleApi(req, res, url) {
    const r = routes.find((x) => x.method === req.method && x.re.test(url.pathname));
    if (!r) return sendJson(res, 404, { error: 'Ruta no encontrada' });
    const m = r.re.exec(url.pathname);
    const params = {};
    r.keys.forEach((k, i) => { params[k] = decodeURIComponent(m[i + 1]); });
    const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
    const user = market.userByToken(token);
    if (r.auth && !user) return sendJson(res, 401, { error: 'Inicia sesión para continuar' });
    let body = {};
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      // Exigir JSON evita envíos de formularios entre sitios (CSRF).
      if (!String(req.headers['content-type'] || '').startsWith('application/json')) {
        return sendJson(res, 415, { error: 'Content-Type debe ser application/json' });
      }
      const raw = await readBody(req);
      try { body = raw ? JSON.parse(raw) : {}; } catch { return sendJson(res, 400, { error: 'JSON inválido' }); }
      if (!body || typeof body !== 'object' || Array.isArray(body)) body = {};
    }
    const out = await r.handler({ req, res, params, query: url.searchParams, body, user, token });
    sendJson(res, 200, out);
  }

  const server = http.createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    let url;
    try { url = new URL(req.url, 'http://localhost'); } catch { res.writeHead(400); res.end(); return; }
    try {
      if (url.pathname.startsWith('/api/')) return await handleApi(req, res, url);
      if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); res.end(); return; }
      if (url.pathname.startsWith('/uploads/')) {
        const name = path.basename(url.pathname);
        if (!/^[a-f0-9]{24}\.(png|jpg|webp|gif)$/.test(name)) { res.writeHead(404); res.end(); return; }
        return serveFile(res, path.join(uploadsDir, name), 'public, max-age=31536000, immutable');
      }
      const rel = path.normalize(decodeURIComponent(url.pathname)).replace(/^([/\\])+/, '');
      const file = path.join(PUBLIC_DIR, rel || 'index.html');
      if (!file.startsWith(PUBLIC_DIR)) { res.writeHead(403); res.end(); return; }
      const target = fs.existsSync(file) && fs.statSync(file).isFile() ? file : path.join(PUBLIC_DIR, 'index.html');
      return serveFile(res, target, target.endsWith('index.html') ? 'no-cache' : 'public, max-age=300');
    } catch (e) {
      if (e instanceof AppError) return sendJson(res, e.status, { error: e.message });
      console.error(e);
      if (!res.headersSent) sendJson(res, 500, { error: 'Error interno' });
    }
  });

  server.on('upgrade', (req, socket, head) => {
    if (new URL(req.url, 'http://localhost').pathname !== '/ws') return socket.destroy();
    hub.handleUpgrade(req, socket, head);
  });

  server.on('close', () => {
    market.stop();
    hub.close();
    clearInterval(releaseTimer);
    db.close();
  });

  return { server, market, db, hub };
}

if (require.main === module) {
  const port = Number(process.env.PORT) || 3000;
  const rate = process.env.COMMISSION_RATE !== undefined ? Number(process.env.COMMISSION_RATE) : 0.05;
  if (!(rate >= 0 && rate < 1)) throw new Error('COMMISSION_RATE debe estar entre 0 y 1 (ej. 0.05)');
  const { server } = createApp({
    dataDir: process.env.DATA_DIR || path.join(__dirname, 'data'),
    commissionRate: rate,
    secureCookies: process.env.SECURE_COOKIES === '1',
  });
  server.listen(port, () => console.log(`Remate Live escuchando en http://localhost:${port} · comisión ${(rate * 100).toFixed(1)}%`));
}

module.exports = { createApp };
