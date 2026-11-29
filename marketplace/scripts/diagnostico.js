'use strict';
// Diagnóstico de la conexión con Stripe. Solo LEE: no crea ni cambia nada, y nunca muestra claves completas.
// Uso, desde la carpeta "marketplace":   node scripts/diagnostico.js
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const envFile = path.join(root, '.env');
if (fs.existsSync(envFile)) process.loadEnvFile(envFile);
const env = process.env;
const hide = (s) => String(s || '').replace(/\b(sk|rk|pk|whsec)_(live|test)?_?[A-Za-z0-9]{6,}/g, (m) => `${m.slice(0, 12)}…(oculta)`);
const line = (t) => console.log(`\n=== ${t} ===`);

(async () => {
  line('Configuración');
  console.log('Node:', process.version);
  console.log('PUBLIC_URL:', env.PUBLIC_URL || '(falta)');
  const key = env.STRIPE_SECRET_KEY || '';
  console.log('Clave secreta:', key ? `${key.slice(0, 8)}… (${key.startsWith('rk_') ? 'RESTRINGIDA' : 'estándar'}, ${key.includes('_live_') ? 'real' : 'prueba'})` : '(falta)');
  console.log('Clave publicable:', env.STRIPE_PUBLISHABLE_KEY ? `${env.STRIPE_PUBLISHABLE_KEY.slice(0, 8)}…` : '(falta)');
  console.log('Secreto webhook plataforma:', env.STRIPE_WEBHOOK_SECRET ? 'sí' : 'NO');
  console.log('Secreto webhook Connect:', env.STRIPE_CONNECT_WEBHOOK_SECRET ? 'sí' : 'NO');

  line('Errores de Stripe registrados por la app');
  try {
    const { DatabaseSync } = require('node:sqlite');
    const dbFile = path.join(env.DATA_DIR || path.join(root, 'data'), 'remate.db');
    const db = new DatabaseSync(dbFile, { readOnly: true });
    const rows = db.prepare(
      "SELECT created_at, action, detail FROM audit_log WHERE action LIKE 'stripe%' ORDER BY id DESC LIMIT 8",
    ).all();
    if (!rows.length) console.log('(ninguno en la bitácora)');
    for (const r of rows) console.log(new Date(r.created_at).toLocaleString('es-MX'), '|', r.action, '|', hide(r.detail));
    db.close();
  } catch (e) { console.log('No se pudo leer la base:', e.message); }

  line('Últimos errores en data\\server.log');
  try {
    const log = fs.readFileSync(path.join(env.DATA_DIR || path.join(root, 'data'), 'server.log'), 'utf8').split(/\r?\n/);
    const hits = log.filter((l) => /stripe|Error|error|rror:|permission|platform|Connect/i.test(l)).slice(-25);
    console.log(hits.length ? hits.map(hide).join('\n') : '(sin errores)');
  } catch (e) { console.log('No se pudo leer server.log:', e.message); }

  line('Prueba de permisos (solo lectura)');
  if (!key) { console.log('Sin clave: no se puede probar.'); return; }
  const stripe = new (require('stripe'))(key);
  const probe = async (name, fn) => {
    try { await fn(); console.log(`✅ ${name}`); } catch (e) { console.log(`❌ ${name}: ${hide(e.message)}`); }
  };
  await probe('Leer la cuenta de la plataforma', () => stripe.accounts.retrieve());
  await probe('Listar cuentas de vendedores (Connect)', () => stripe.accounts.list({ limit: 1 }));
  await probe('Listar webhooks', () => stripe.webhookEndpoints.list({ limit: 1 }));
  await probe('Leer transferencias', () => stripe.transfers.list({ limit: 1 }));
  await probe('Leer sesiones de Checkout', () => stripe.checkout.sessions.list({ limit: 1 }));
  console.log('\nCopia todo lo de arriba y envíaselo a Claude (las claves aparecen ocultas).');
})();
