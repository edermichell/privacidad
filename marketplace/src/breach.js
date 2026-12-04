'use strict';
// Contraseñas filtradas: consulta la base pública de Have I Been Pwned con k-anonimato.
// Solo viajan los primeros 5 caracteres del hash SHA-1; la contraseña nunca sale del servidor.
// Si el servicio no responde a tiempo, NO se bloquea el registro (falla abierta).
const crypto = require('node:crypto');

function createBreachCheck({ enabled = true, timeoutMs = 2500, fetchImpl = globalThis.fetch } = {}) {
  const cache = new Map(); // prefijo -> { at, body }  (máx. 500, 6 h)
  return async function breachCount(password) {
    if (!enabled || typeof password !== 'string' || password.length < 6 || !fetchImpl) return 0;
    const sha1 = crypto.createHash('sha1').update(password, 'utf8').digest('hex').toUpperCase();
    const prefix = sha1.slice(0, 5);
    const suffix = sha1.slice(5);
    try {
      let hit = cache.get(prefix);
      if (!hit || Date.now() - hit.at > 6 * 3600 * 1000) {
        const r = await fetchImpl(`https://api.pwnedpasswords.com/range/${prefix}`, {
          headers: { 'Add-Padding': 'true', 'User-Agent': 'password-breach-check' },
          signal: AbortSignal.timeout(timeoutMs),
        });
        if (!r.ok) return 0;
        hit = { at: Date.now(), body: await r.text() };
        if (cache.size >= 500) cache.delete(cache.keys().next().value);
        cache.set(prefix, hit);
      }
      for (const line of hit.body.split('\n')) {
        const [suf, count] = line.trim().split(':');
        if (suf === suffix) return Number(count) || 0; // el relleno (Add-Padding) trae conteo 0
      }
      return 0;
    } catch {
      return 0;
    }
  };
}

module.exports = { createBreachCheck };
