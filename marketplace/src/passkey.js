'use strict';
// Llaves de acceso (WebAuthn / passkeys): entrar con huella, Face ID o el PIN del celular.
// Verificación propia con node:crypto, sin dependencias. El navegador entrega la clave pública
// en formato SPKI (response.getPublicKey()), así que no hace falta decodificar CBOR.
const crypto = require('node:crypto');

const ALGS = { [-7]: 'ES256', [-8]: 'EdDSA', [-257]: 'RS256' };
const b64u = (buf) => Buffer.from(buf).toString('base64url');
const fromB64u = (s, what, max = 4096) => {
  if (typeof s !== 'string' || !s || s.length > max || !/^[A-Za-z0-9_-]+={0,2}$/.test(s)) throw new PasskeyError(`${what} inválido`);
  return Buffer.from(s, 'base64url');
};
class PasskeyError extends Error {}

const challenge = () => b64u(crypto.randomBytes(32));

/** Lee el reto que firmó el navegador (para buscarlo antes de verificar todo). */
function challengeOf(clientDataJSON) {
  try {
    const c = JSON.parse(fromB64u(clientDataJSON, 'clientDataJSON', 8192).toString('utf8'));
    return typeof c.challenge === 'string' && c.challenge.length <= 100 ? c.challenge : null;
  } catch { return null; }
}

/** Datos del cliente: tipo, reto y origen exactos. */
function checkClientData(clientDataJSON, { type, challenge: expected, origin }) {
  const raw = fromB64u(clientDataJSON, 'clientDataJSON', 8192);
  let c;
  try { c = JSON.parse(raw.toString('utf8')); } catch { throw new PasskeyError('clientDataJSON inválido'); }
  if (!c || c.type !== type) throw new PasskeyError('Tipo de operación incorrecto');
  const a = Buffer.from(String(c.challenge || '')); const b = Buffer.from(String(expected || ''));
  if (!expected || a.length !== b.length || !crypto.timingSafeEqual(a, b)) throw new PasskeyError('El reto no coincide o expiró');
  if (c.origin !== origin) throw new PasskeyError('Origen no permitido');
  if (c.crossOrigin === true) throw new PasskeyError('Origen no permitido');
  return raw;
}

/** authenticatorData: hash del dominio, banderas (presencia y verificación del usuario) y contador. */
function parseAuthData(buf, rpId) {
  if (buf.length < 37) throw new PasskeyError('authenticatorData incompleto');
  const rpIdHash = crypto.createHash('sha256').update(rpId).digest();
  if (!crypto.timingSafeEqual(buf.subarray(0, 32), rpIdHash)) throw new PasskeyError('La llave es de otro sitio');
  const flags = buf[32];
  if (!(flags & 0x01)) throw new PasskeyError('Falta la presencia del usuario');
  if (!(flags & 0x04)) throw new PasskeyError('Falta verificar al usuario (huella, rostro o PIN)');
  const signCount = buf.readUInt32BE(33);
  let credId = null;
  if (flags & 0x40) {
    if (buf.length < 55) throw new PasskeyError('authenticatorData incompleto');
    const len = buf.readUInt16BE(53);
    if (len < 16 || len > 1023 || buf.length < 55 + len) throw new PasskeyError('Id de credencial inválido');
    credId = buf.subarray(55, 55 + len);
  }
  return { flags, signCount, credId };
}

/**
 * Alta de una llave. `res` viene del navegador:
 * { id, clientDataJSON, authenticatorData, publicKey (SPKI), alg }, todo en base64url.
 */
function verifyRegistration(res, { challenge: expected, origin, rpId }) {
  if (!res || typeof res !== 'object') throw new PasskeyError('Respuesta inválida');
  checkClientData(res.clientDataJSON, { type: 'webauthn.create', challenge: expected, origin });
  const auth = parseAuthData(fromB64u(res.authenticatorData, 'authenticatorData', 4096), rpId);
  const id = fromB64u(res.id, 'id', 1400);
  if (!auth.credId || !auth.credId.equals(id)) throw new PasskeyError('La credencial no coincide');
  const alg = Number(res.alg);
  if (!ALGS[alg]) throw new PasskeyError('Tipo de llave no compatible');
  const spki = fromB64u(res.publicKey, 'publicKey', 2048);
  let key;
  try { key = crypto.createPublicKey({ key: spki, format: 'der', type: 'spki' }); } catch { throw new PasskeyError('Clave pública inválida'); }
  const kt = key.asymmetricKeyType;
  if ((alg === -7 && (kt !== 'ec' || key.asymmetricKeyDetails.namedCurve !== 'prime256v1')) || (alg === -257 && kt !== 'rsa') || (alg === -8 && kt !== 'ed25519')) {
    throw new PasskeyError('La clave no corresponde al algoritmo');
  }
  if (alg === -257 && key.asymmetricKeyDetails.modulusLength < 2048) throw new PasskeyError('Clave RSA demasiado corta');
  return { credId: b64u(id), publicKey: b64u(spki), alg, signCount: auth.signCount };
}

/** Inicio de sesión: verifica la firma con la clave guardada y el contador anti-clonación. */
function verifyAssertion(res, stored, { challenge: expected, origin, rpId }) {
  if (!res || typeof res !== 'object') throw new PasskeyError('Respuesta inválida');
  const clientData = checkClientData(res.clientDataJSON, { type: 'webauthn.get', challenge: expected, origin });
  const authBuf = fromB64u(res.authenticatorData, 'authenticatorData', 4096);
  const auth = parseAuthData(authBuf, rpId);
  const sig = fromB64u(res.signature, 'signature', 1024);
  const data = Buffer.concat([authBuf, crypto.createHash('sha256').update(clientData).digest()]);
  const key = crypto.createPublicKey({ key: Buffer.from(stored.publicKey, 'base64url'), format: 'der', type: 'spki' });
  let ok = false;
  try { ok = crypto.verify(stored.alg === -8 ? null : 'sha256', data, key, sig); } catch { ok = false; }
  if (!ok) throw new PasskeyError('Firma inválida');
  // Si la llave lleva contador y no avanzó, puede ser una copia clonada.
  if ((auth.signCount || stored.signCount) && auth.signCount <= stored.signCount) throw new PasskeyError('Contador de la llave inválido (posible copia)');
  return { signCount: auth.signCount };
}

module.exports = { challenge, challengeOf, verifyRegistration, verifyAssertion, PasskeyError, b64u };
