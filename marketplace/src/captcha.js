'use strict';
// Captcha anti-bots propio, sin servicios externos ni claves: "prueba de trabajo" (como ALTCHA).
// El servidor elige un número secreto y entrega su hash; el navegador lo encuentra probando
// (1–3 s en un celular). Para una persona es solo marcar "No soy un robot"; para un bot que quiere
// crear miles de cuentas o probar miles de contraseñas, cada intento cuesta tiempo de CPU.
// El reto va firmado con HMAC (no se puede inventar), caduca y solo se puede usar una vez.
const crypto = require('node:crypto');

const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

function createCaptcha({ secret = crypto.randomBytes(32), ttlMs = 10 * 60 * 1000, now = () => Date.now() } = {}) {
  const used = new Map(); // firma -> caduca (evita reusar una solución)
  const sign = (challenge, salt, max) => crypto.createHmac('sha256', secret).update(`${challenge}|${salt}|${max}`).digest('hex');

  /** Reto nuevo. `max` sube la dificultad (en promedio se prueban max/2 números). */
  function challenge({ max = 50000 } = {}) {
    max = Math.max(1000, Math.min(1_000_000, Math.floor(max)));
    const salt = `${now() + ttlMs}.${crypto.randomBytes(12).toString('hex')}`;
    const number = crypto.randomInt(0, max + 1);
    const c = sha256(salt + number);
    return { algorithm: 'SHA-256', challenge: c, salt, max, signature: sign(c, salt, max) };
  }

  /** true si la solución es válida, vigente y no se usó antes. */
  function verify(payload) {
    try {
      if (!payload || typeof payload !== 'object') return false;
      const { challenge: c, salt, max, number, signature } = payload;
      if (typeof c !== 'string' || typeof salt !== 'string' || typeof signature !== 'string') return false;
      if (!Number.isInteger(max) || !Number.isInteger(number) || number < 0 || number > max) return false;
      if (c.length !== 64 || signature.length !== 64 || salt.length > 100) return false;
      const expected = sign(c, salt, max);
      if (!crypto.timingSafeEqual(Buffer.from(signature, 'hex'), Buffer.from(expected, 'hex'))) return false;
      const exp = Number(salt.split('.')[0]);
      if (!(exp > now())) return false;
      if (sha256(salt + number) !== c) return false;
      if (used.has(signature)) return false;
      used.set(signature, exp);
      if (used.size > 20000) for (const [k, v] of used) if (v <= now()) used.delete(k);
      return true;
    } catch {
      return false;
    }
  }

  return { challenge, verify };
}

/** Resuelve un reto (para pruebas y scripts; el navegador hace lo mismo con Web Crypto). */
function solve({ challenge: c, salt, max }) {
  for (let n = 0; n <= max; n++) if (sha256(salt + n) === c) return n;
  return -1;
}

module.exports = { createCaptcha, solve };
