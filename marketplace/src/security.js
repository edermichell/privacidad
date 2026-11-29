'use strict';
const crypto = require('node:crypto');

/** Límite de tasa por clave con ventana fija (en memoria; usa Redis si escalas a varios procesos). */
function rateLimiter({ windowMs, max }) {
  const hits = new Map();
  const timer = setInterval(() => {
    const t = Date.now();
    for (const [k, v] of hits) if (v.reset <= t) hits.delete(k);
  }, Math.max(windowMs, 10_000));
  if (timer.unref) timer.unref();
  return {
    /** Devuelve los segundos a esperar si se excede el límite; 0 si está permitido. */
    hit(key) {
      const t = Date.now();
      let e = hits.get(key);
      if (!e || e.reset <= t) { e = { n: 0, reset: t + windowMs }; hits.set(key, e); }
      e.n++;
      return e.n > max ? Math.ceil((e.reset - t) / 1000) : 0;
    },
    reset(key) { hits.delete(key); },
    stop() { clearInterval(timer); },
  };
}

/** Cabeceras de seguridad para todas las respuestas. */
function securityHeaders(res, { secure }) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups'); // ventanas de Link / 3-D Secure
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  // payment: Apple Pay / Google Pay dentro del formulario de Stripe.
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=(self), geolocation=(), payment=(self "https://js.stripe.com"), usb=()');
  res.setHeader('Content-Security-Policy', [
    "default-src 'self'",
    // Stripe.js y el formulario de pago integrado: https://docs.stripe.com/security/guide#content-security-policy
    "script-src 'self' https://js.stripe.com https://*.js.stripe.com",
    "frame-src https://js.stripe.com https://*.js.stripe.com https://hooks.stripe.com https://link.com https://*.link.com",
    "style-src 'self' 'unsafe-inline'", // atributos style= generados por la app
    "img-src 'self' data: blob: https://*.stripe.com https://*.link.com",
    "media-src 'self' blob:",
    "connect-src 'self' ws: wss: https://api.stripe.com https://link.com https://*.link.com",
    "font-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "frame-ancestors 'none'",
    "form-action 'self'",
  ].join('; '));
  if (secure) res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
}

/** IP del cliente (solo confía en X-Forwarded-For detrás de un proxy propio). */
function clientIp(req, trustProxy) {
  if (trustProxy) {
    // Se usa el ÚLTIMO valor: lo agrega nuestro proxy. Los anteriores los puede inventar el cliente.
    const parts = String(req.headers['x-forwarded-for'] || '').split(',').map((x) => x.trim()).filter(Boolean);
    if (parts.length) return parts[parts.length - 1];
  }
  return req.socket.remoteAddress || 'unknown';
}

/**
 * Verifica que una petición que modifica datos venga de nuestro propio origen
 * (defensa CSRF adicional y contra secuestro de WebSocket entre sitios).
 */
function isSameOrigin(req, allowedOrigins) {
  const origin = req.headers.origin;
  if (origin) {
    if (allowedOrigins.has(origin)) return true;
    const host = req.headers.host;
    try { return !!host && new URL(origin).host === host && allowedOrigins.size === 0; } catch { return false; }
  }
  // Sin Origin (clientes antiguos / herramientas): usa Sec-Fetch-Site si existe.
  const site = req.headers['sec-fetch-site'];
  return !site || site === 'same-origin' || site === 'none';
}

/** Detecta el tipo real de una imagen por sus "magic bytes" (no confía en el tipo declarado). */
function sniffImage(buf) {
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.length >= 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  if (buf.length >= 6 && /^GIF8[79]a$/.test(buf.toString('ascii', 0, 6))) return 'image/gif';
  return null;
}

const sha256 = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');

/** Contraseñas demasiado comunes (lista corta; en producción considera la API de Have I Been Pwned). */
const COMMON_PASSWORDS = new Set([
  '12345678', '123456789', '1234567890', 'password', 'password1', 'password123', 'qwerty123', 'qwertyuiop',
  '11111111', '00000000', 'iloveyou', 'contraseña', 'contrasena', 'abc12345', 'admin123', 'pokemon1', 'futbol123',
  'mexico123', 'superman', 'whatever', 'sunshine', 'princess', '87654321', 'asdfghjk', 'letmein1', 'welcome1',
]);

module.exports = { rateLimiter, securityHeaders, clientIp, isSameOrigin, sniffImage, sha256, COMMON_PASSWORDS };
