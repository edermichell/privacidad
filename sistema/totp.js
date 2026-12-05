'use strict';
// Códigos de verificación en dos pasos (TOTP, RFC 6238): compatibles con Google Authenticator,
// Microsoft Authenticator, Authy, etc. Códigos de 6 dígitos que cambian cada 30 segundos.
const crypto = require('node:crypto');

const ALFABETO = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function base32(buf) {
  let bits = 0, valor = 0, out = '';
  for (const b of buf) { valor = (valor << 8) | b; bits += 8; while (bits >= 5) { out += ALFABETO[(valor >>> (bits - 5)) & 31]; bits -= 5; } }
  if (bits > 0) out += ALFABETO[(valor << (5 - bits)) & 31];
  return out;
}
function desdeBase32(txt) {
  const limpio = String(txt).toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0, valor = 0; const out = [];
  for (const c of limpio) { valor = (valor << 5) | ALFABETO.indexOf(c); bits += 5; if (bits >= 8) { out.push((valor >>> (bits - 8)) & 255); bits -= 8; } }
  return Buffer.from(out);
}
const nuevoSecreto = () => base32(crypto.randomBytes(20));
function codigo(secreto, paso) {
  const b = Buffer.alloc(8); b.writeBigUInt64BE(BigInt(paso));
  const h = crypto.createHmac('sha1', desdeBase32(secreto)).update(b).digest();
  const o = h[h.length - 1] & 15;
  return String(((h.readUInt32BE(o) & 0x7fffffff) % 1e6)).padStart(6, '0');
}
const pasoActual = (ms = Date.now()) => Math.floor(ms / 30000);
// Devuelve el paso aceptado (para impedir reutilizar el mismo código) o null. Tolera ±30 s de desfase del reloj.
function verificar(secreto, cod, ultimoPaso = -1, ms = Date.now()) {
  const c = String(cod || '').replace(/\s/g, '');
  if (!/^\d{6}$/.test(c) || !secreto) return null;
  const p = pasoActual(ms);
  for (const d of [0, -1, 1]) {
    const paso = p + d;
    if (paso <= ultimoPaso) continue;
    if (crypto.timingSafeEqual(Buffer.from(codigo(secreto, paso)), Buffer.from(c))) return paso;
  }
  return null;
}
const uri = (secreto, cuenta, emisor) => `otpauth://totp/${encodeURIComponent(emisor)}:${encodeURIComponent(cuenta)}?secret=${secreto}&issuer=${encodeURIComponent(emisor)}&algorithm=SHA1&digits=6&period=30`;
const codigosRespaldo = (n = 8) => Array.from({ length: n }, () => crypto.randomBytes(5).toString('hex').toUpperCase().replace(/(.{5})/, '$1-'));
const hashRespaldo = (c) => crypto.createHash('sha256').update('icc-2fa:' + String(c).toUpperCase().replace(/[^A-F0-9]/g, '')).digest('hex');

module.exports = { nuevoSecreto, codigo, verificar, uri, codigosRespaldo, hashRespaldo, pasoActual, base32, desdeBase32 };
