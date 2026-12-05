'use strict';
// Diagnóstico del relevo de video (TURN): npm run turn:check
// 1) Prueba el servidor TURN local (127.0.0.1:3478) con una credencial temporal real.
// 2) Prueba la dirección pública de TURN_URL (por internet, a través de Tailscale Funnel) igual que un celular.
const fs = require('node:fs');
const net = require('node:net');
const tls = require('node:tls');
const path = require('node:path');
const crypto = require('node:crypto');
const { turnCredentials, buildMessage, parseMessage, readXorAddress, REALM, A, METHODS } = require('../src/turn');

const envFile = path.join(__dirname, '..', '.env');
if (fs.existsSync(envFile)) process.loadEnvFile(envFile);
const ok = (m) => console.log(`✅ ${m}`);
const bad = (m) => { console.log(`❌ ${m}`); process.exitCode = 1; };

function secret() {
  if (process.env.TURN_SECRET) return process.env.TURN_SECRET;
  const f = path.join(process.env.DATA_DIR || path.join(__dirname, '..', 'data'), 'turn-secret');
  try { return fs.readFileSync(f, 'utf8').trim(); } catch { return null; }
}

/** Abre la conexión, pide una asignación con credenciales y la libera. Devuelve la dirección de relevo. */
function probe({ host, port, secure }, sec) {
  return new Promise((resolve, reject) => {
    const sock = secure ? tls.connect({ host, port, servername: host }) : net.connect(port, host);
    const timer = setTimeout(() => { sock.destroy(); reject(new Error('sin respuesta en 8 s')); }, 8000);
    let buf = Buffer.alloc(0); let step = 0; let key; let nonce;
    const { username, credential } = turnCredentials(sec, 'diagnostico', 120);
    const send = (method, attrs, k) => sock.write(buildMessage(method, 0, crypto.randomBytes(12), attrs, k));
    const alloc = (auth) => send(METHODS.ALLOCATE, [[A.REQUESTED_TRANSPORT, Buffer.from([17, 0, 0, 0])], ...(auth ? [[A.USERNAME, Buffer.from(username)], [A.REALM, Buffer.from(REALM)], [A.NONCE, Buffer.from(nonce)]] : [])], auth ? key : undefined);
    sock.on(secure ? 'secureConnect' : 'connect', () => alloc(false));
    sock.on('error', (e) => { clearTimeout(timer); reject(e); });
    sock.on('data', (d) => {
      buf = Buffer.concat([buf, d]);
      if (buf.length < 20 || buf.length < 20 + buf.readUInt16BE(2)) return;
      const m = parseMessage(buf.subarray(0, 20 + buf.readUInt16BE(2)));
      buf = buf.subarray(20 + buf.readUInt16BE(2));
      const err = m.get(A.ERROR_CODE);
      const code = err ? err[2] * 100 + err[3] : 0;
      if (step === 0) {
        if (code !== 401) { clearTimeout(timer); sock.destroy(); return reject(new Error(`respuesta inesperada (${code || 'sin desafío'})`)); }
        nonce = m.get(A.NONCE).toString();
        key = crypto.createHash('md5').update(`${username}:${REALM}:${credential}`).digest();
        step = 1; alloc(true);
      } else if (step === 1) {
        step = 2;
        clearTimeout(timer);
        if (code) { sock.destroy(); return reject(new Error(code === 401 ? 'la credencial no coincide (¿TURN_SECRET distinto?)' : `error ${code}`)); }
        const relay = readXorAddress(m.get(A.XOR_RELAYED_ADDRESS), m.tid);
        send(METHODS.REFRESH, [[A.LIFETIME, Buffer.alloc(4)], [A.USERNAME, Buffer.from(username)], [A.REALM, Buffer.from(REALM)], [A.NONCE, Buffer.from(nonce)]], key);
        setTimeout(() => sock.destroy(), 200);
        resolve(relay);
      }
    });
  });
}

(async () => {
  console.log('Diagnóstico del relevo de video (TURN)\n');
  const urls = String(process.env.TURN_URL || '').split(',').map((x) => x.trim()).filter(Boolean);
  if (!urls.length) { bad('Falta TURN_URL en .env. En Windows ejecuta: powershell -ExecutionPolicy Bypass -File scripts\\setup-turn.ps1'); return; }
  ok(`TURN_URL = ${urls.join(', ')}`);
  const sec = secret();
  if (!sec) { bad('No encuentro el secreto (TURN_SECRET o DATA_DIR/turn-secret). Inicia la app una vez para que se genere.'); return; }
  ok('Secreto de credenciales encontrado');
  const listen = process.env.TURN_LISTEN === 'off' ? null : process.env.TURN_LISTEN || '127.0.0.1:3478';
  if (listen) {
    const i = listen.lastIndexOf(':');
    try {
      const r = await probe({ host: listen.slice(0, i) || '127.0.0.1', port: Number(listen.slice(i + 1)), secure: false }, sec);
      ok(`Servidor TURN local en ${listen} responde (relevo ${r.ip}:${r.port})`);
    } catch (e) { bad(`El TURN local en ${listen} no responde: ${e.message}. ¿Está corriendo la app (tarea RemateLive) con la versión nueva?`); }
  }
  for (const u of urls) {
    const m = /^(turns?):([^:?]+):?(\d+)?/.exec(u);
    if (!m) { bad(`URL inválida: ${u}`); continue; }
    const secure = m[1] === 'turns';
    const target = { host: m[2], port: Number(m[3] || (secure ? 5349 : 3478)), secure };
    try {
      const r = await probe(target, sec);
      ok(`Desde internet: ${u} funciona (relevo ${r.ip}:${r.port}). Los espectadores con redes difíciles ya pueden ver el video.`);
    } catch (e) {
      bad(`Desde internet: ${u} falló: ${e.message}`);
      console.log('   Revisa: tailscale funnel status (debe listar el puerto ' + target.port + ' → tcp://127.0.0.1:3478)');
    }
  }
})();
