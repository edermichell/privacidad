'use strict';
// Verificación en dos pasos con códigos de 6 dígitos (TOTP, RFC 6238), compatible con
// Google Authenticator, Microsoft Authenticator, Authy, 1Password, etc.
const crypto = require('node:crypto');

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const STEP = 30; // segundos por código
const DIGITS = 6;

function base32Encode(buf) {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31];
  return out;
}

function base32Decode(str) {
  const clean = String(str).toUpperCase().replace(/[\s=-]/g, '');
  let bits = 0;
  let value = 0;
  const out = [];
  for (const ch of clean) {
    const idx = ALPHABET.indexOf(ch);
    if (idx < 0) throw new Error('Secreto inválido');
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

function hotp(secret, counter) {
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64BE(BigInt(counter));
  const h = crypto.createHmac('sha1', base32Decode(secret)).update(buf).digest();
  const off = h[h.length - 1] & 15;
  const code = (h.readUInt32BE(off) & 0x7fffffff) % 10 ** DIGITS;
  return String(code).padStart(DIGITS, '0');
}

const stepAt = (ms) => Math.floor(ms / 1000 / STEP);

/** Nuevo secreto de 160 bits en base32. */
const generateSecret = () => base32Encode(crypto.randomBytes(20));

/**
 * Verifica un código aceptando ±1 intervalo de desfase de reloj.
 * Devuelve el número de intervalo usado (para impedir que el mismo código se use dos veces) o null.
 */
function verify(secret, code, { now = Date.now(), lastStep = null, window = 1 } = {}) {
  const c = String(code || '').replace(/\s/g, '');
  if (!/^\d{6}$/.test(c)) return null;
  const cur = stepAt(now);
  for (let d = -window; d <= window; d++) {
    const s = cur + d;
    if (lastStep != null && s <= lastStep) continue; // código ya usado
    const expected = hotp(secret, s);
    if (crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(c))) return s;
  }
  return null;
}

/** URI para apps autenticadoras (al tocarla en el teléfono se agrega la cuenta). */
function otpauthUrl(secret, account, issuer = 'Remate Live') {
  const label = encodeURIComponent(`${issuer}:${account}`);
  return `otpauth://totp/${label}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=${DIGITS}&period=${STEP}`;
}

/** Códigos de respaldo de un solo uso (formato XXXX-XXXX). */
function recoveryCodes(n = 8) {
  return Array.from({ length: n }, () => {
    const raw = base32Encode(crypto.randomBytes(5)).slice(0, 8);
    return `${raw.slice(0, 4)}-${raw.slice(4)}`;
  });
}

module.exports = { base32Encode, base32Decode, hotp, verify, generateSecret, otpauthUrl, recoveryCodes, stepAt, STEP };
