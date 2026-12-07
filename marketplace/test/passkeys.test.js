'use strict';
// Llaves de acceso (WebAuthn) con un autenticador simulado que firma igual que un celular.
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { open } = require('../src/db');
const { createMarket } = require('../src/market');

const PW = 'Clave-Fuerte-2026!';
const CTX = { origin: 'https://remate.example:8443', rpId: 'remate.example', userAgent: 'Mozilla/5.0 (iPhone) Safari/604.1' };
const b64u = (b) => Buffer.from(b).toString('base64url');

/** Autenticador de mentira: guarda su llave privada y un contador. */
function authenticator({ alg = -7, counter = true } = {}) {
  const kp = alg === -8 ? crypto.generateKeyPairSync('ed25519') : alg === -257 ? crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }) : crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const credId = crypto.randomBytes(32);
  let count = 0;
  const authData = (rpId, { at = false, flags = 0x05 } = {}) => {
    const head = Buffer.alloc(37);
    crypto.createHash('sha256').update(rpId).digest().copy(head, 0);
    head[32] = flags | (at ? 0x40 : 0);
    head.writeUInt32BE(counter ? ++count : 0, 33);
    if (!at) return head;
    const len = Buffer.alloc(2); len.writeUInt16BE(credId.length);
    return Buffer.concat([head, Buffer.alloc(16), len, credId]);
  };
  const client = (type, challenge, origin) => Buffer.from(JSON.stringify({ type, challenge, origin, crossOrigin: false }));
  return {
    credId: b64u(credId),
    create(opts, { origin = CTX.origin, rpId = opts.rp.id, flags } = {}) {
      return { id: b64u(credId), clientDataJSON: b64u(client('webauthn.create', opts.challenge, origin)), authenticatorData: b64u(authData(rpId, { at: true, flags })),
        publicKey: b64u(kp.publicKey.export({ type: 'spki', format: 'der' })), alg };
    },
    get(opts, { origin = CTX.origin, rpId = opts.rpId, flags, tamper = false, userHandle } = {}) {
      const cd = client('webauthn.get', opts.challenge, origin);
      const ad = authData(rpId, { flags });
      const data = Buffer.concat([ad, crypto.createHash('sha256').update(cd).digest()]);
      const sig = crypto.sign(alg === -8 ? null : 'sha256', data, kp.privateKey);
      if (tamper) sig[sig.length - 1] ^= 1;
      return { id: b64u(credId), clientDataJSON: b64u(cd), authenticatorData: b64u(ad), signature: b64u(sig), userHandle };
    },
    resetCounter() { count = 0; },
  };
}

function setup() {
  const db = open(':memory:');
  const notes = [];
  const hub = { toShow() {}, toUser(id, m) { if (m.type === 'notification') notes.push(m); }, viewers: () => 0, onViewersChange() {}, handleUpgrade() {}, close() {} };
  const market = createMarket({ db, hub });
  const ana = market.register({ username: 'ana', password: PW }).user;
  const beto = market.register({ username: 'beto', password: PW }).user;
  return { db, market, ana, beto, notes };
}

test('llave de acceso: alta con contraseña y entrada con huella (ES256, EdDSA y RS256)', (t) => {
  const { market: m, ana } = setup();
  t.after(() => m.stop());
  assert.throws(() => m.passkeyRegisterOptions(ana.id, { password: 'mala' }, CTX), (e) => e.status === 403);
  for (const alg of [-7, -8, -257]) {
    const key = authenticator({ alg });
    const opts = m.passkeyRegisterOptions(ana.id, { password: PW }, CTX);
    assert.equal(opts.rp.id, 'remate.example');
    assert.equal(opts.authenticatorSelection.userVerification, 'required');
    const r = m.passkeyRegister(ana.id, key.create(opts), CTX);
    assert.ok(r.passkeys.some((p) => /iPhone/.test(p.name)));
    const lo = m.passkeyLoginOptions(CTX);
    const s = m.passkeyLogin(key.get(lo), { ip: '10.0.0.1' }, CTX);
    assert.equal(s.user.id, ana.id);
    assert.ok(s.token);
    assert.equal(m.userByToken(s.token).id, ana.id);
  }
  assert.equal(m.listPasskeys(ana.id).length, 3);
  assert.ok(m.listPasskeys(ana.id).every((p) => p.lastUsed));
  const ev = m.securityActivity(ana.id).map((e) => e.action);
  assert.ok(ev.includes('passkey_added'));
});

test('llave de acceso: rechaza otro sitio, otro origen, reto reusado, firma alterada, sin verificación y copias clonadas', (t) => {
  const { market: m, ana } = setup();
  t.after(() => m.stop());
  const key = authenticator();
  // Alta desde otro origen o para otro dominio
  let opts = m.passkeyRegisterOptions(ana.id, { password: PW }, CTX);
  assert.throws(() => m.passkeyRegister(ana.id, key.create(opts, { origin: 'https://evil.example' }), CTX), (e) => e.status === 400);
  opts = m.passkeyRegisterOptions(ana.id, { password: PW }, CTX);
  assert.throws(() => m.passkeyRegister(ana.id, key.create(opts, { rpId: 'evil.example' }), CTX), (e) => e.status === 400);
  // Sin verificar al usuario (solo tocar la llave, sin huella/PIN)
  opts = m.passkeyRegisterOptions(ana.id, { password: PW }, CTX);
  assert.throws(() => m.passkeyRegister(ana.id, key.create(opts, { flags: 0x01 }), CTX), (e) => /verificar/.test(e.message));
  // Reto de otra persona: no sirve
  const optsBeto = m.passkeyRegisterOptions(2, { password: PW }, CTX);
  assert.throws(() => m.passkeyRegister(ana.id, key.create(optsBeto), CTX), (e) => e.code === 'passkey_expired');
  opts = m.passkeyRegisterOptions(ana.id, { password: PW }, CTX);
  const reg = key.create(opts);
  m.passkeyRegister(ana.id, reg, CTX);
  // El mismo reto no se puede usar dos veces
  assert.throws(() => m.passkeyRegister(ana.id, reg, CTX), (e) => e.code === 'passkey_expired');

  let lo = m.passkeyLoginOptions(CTX);
  const good = key.get(lo);
  m.passkeyLogin(good, {}, CTX);
  assert.throws(() => m.passkeyLogin(good, {}, CTX), (e) => e.code === 'passkey_expired');
  lo = m.passkeyLoginOptions(CTX);
  assert.throws(() => m.passkeyLogin(key.get(lo, { tamper: true }), {}, CTX), (e) => e.status === 401);
  lo = m.passkeyLoginOptions(CTX);
  assert.throws(() => m.passkeyLogin(key.get(lo, { origin: 'https://evil.example' }), {}, CTX), (e) => e.status === 400 || e.status === 401);
  lo = m.passkeyLoginOptions(CTX);
  assert.throws(() => m.passkeyLogin(key.get(lo, { flags: 0x01 }), {}, CTX), (e) => e.status === 401);
  lo = m.passkeyLoginOptions(CTX);
  assert.throws(() => m.passkeyLogin(key.get(lo, { userHandle: b64u('rl:2') }), {}, CTX), (e) => e.status === 401);
  // Copia clonada: el contador vuelve a empezar
  key.resetCounter();
  lo = m.passkeyLoginOptions(CTX);
  assert.throws(() => m.passkeyLogin(key.get(lo), {}, CTX), (e) => /Contador/.test(e.message));
  // Llave desconocida y basura
  lo = m.passkeyLoginOptions(CTX);
  assert.throws(() => m.passkeyLogin(authenticator().get(lo), {}, CTX), (e) => e.status === 401);
  for (const junk of [{}, { clientDataJSON: 'x' }, { clientDataJSON: '$$$', id: "' OR 1=1" }, null]) {
    assert.throws(() => m.passkeyLogin(junk || undefined, {}, CTX), (e) => e.status >= 400 && e.status < 500);
  }
  assert.ok(m.securityActivity(ana.id).some((e) => e.action === 'passkey_failed'));
});

test('llave de acceso: cada quien borra solo las suyas; cuenta suspendida no entra', (t) => {
  const { market: m, db, ana, beto } = setup();
  t.after(() => m.stop());
  const key = authenticator();
  m.passkeyRegister(ana.id, key.create(m.passkeyRegisterOptions(ana.id, { password: PW }, CTX)), CTX);
  const [pk] = m.listPasskeys(ana.id);
  assert.throws(() => m.removePasskey(beto.id, pk.id), (e) => e.status === 404);
  assert.throws(() => m.removePasskey(ana.id, '1 OR 1=1'), (e) => e.status === 400);
  db.run('UPDATE users SET suspended_at = 1 WHERE id = ?', ana.id);
  assert.throws(() => m.passkeyLogin(key.get(m.passkeyLoginOptions(CTX)), {}, CTX), (e) => e.status === 403);
  db.run('UPDATE users SET suspended_at = NULL WHERE id = ?', ana.id);
  m.removePasskey(ana.id, pk.id);
  assert.equal(m.listPasskeys(ana.id).length, 0);
  assert.throws(() => m.passkeyLogin(key.get(m.passkeyLoginOptions(CTX)), {}, CTX), (e) => e.status === 401);
  // Sin la contraseña no se puede agregar una llave (una cookie robada no basta).
  assert.throws(() => m.passkeyRegisterOptions(ana.id, {}, CTX), (e) => e.status === 403);
});
