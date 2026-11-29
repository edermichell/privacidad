'use strict';
// Vincula a un vendedor una cuenta conectada que ya existe en Stripe (p. ej. creada desde el panel de Stripe).
// Útil si Stripe todavía no deja a la app crear cuentas por API.
// Uso, desde la carpeta "marketplace":   node scripts/vincular-stripe.js <usuario> <acct_...>
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const envFile = path.join(root, '.env');
if (fs.existsSync(envFile)) process.loadEnvFile(envFile);
const { open } = require('../src/db');

const [username, acct] = process.argv.slice(2);
const stop = (msg) => { console.error(`❌ ${msg}`); process.exit(1); };
if (!username || !/^acct_[A-Za-z0-9]+$/.test(acct || '')) stop('Uso: node scripts/vincular-stripe.js <usuario> <acct_...>');
if (!process.env.STRIPE_SECRET_KEY) stop('Falta STRIPE_SECRET_KEY en .env');

(async () => {
  const stripe = new (require('stripe'))(process.env.STRIPE_SECRET_KEY);
  const db = open(path.join(process.env.DATA_DIR || path.join(root, 'data'), 'remate.db'));
  try {
    const u = db.get('SELECT id, username, stripe_account_id FROM users WHERE username = ?', username);
    if (!u) stop(`No existe el usuario "${username}" en la app.`);
    if (u.stripe_account_id && u.stripe_account_id !== acct) stop(`@${u.username} ya tiene otra cuenta vinculada (${u.stripe_account_id}).`);
    const other = db.get('SELECT username FROM users WHERE stripe_account_id = ? AND id != ?', acct, u.id);
    if (other) stop(`Esa cuenta ya pertenece a @${other.username}.`);

    let a;
    try { a = await stripe.accounts.retrieve(acct); } catch (e) { stop(`Stripe no encontró la cuenta: ${e.message}`); }
    if (!a.controller || !a.controller.is_controller) stop('Esa cuenta no la controla tu plataforma; no se puede usar.');
    const md = a.metadata || {};
    if (md.app && md.app !== 'remate_live') stop(`Esa cuenta es de otra app (${md.app}).`);
    if (md.seller_id && md.seller_id !== String(u.id)) stop(`Esa cuenta ya está asignada a otro vendedor (id ${md.seller_id}).`);

    await stripe.accounts.update(acct, { metadata: { app: 'remate_live', seller_id: String(u.id), username: u.username.slice(0, 40) } });
    db.run('UPDATE users SET stripe_account_id = ? WHERE id = ?', acct, u.id);
    db.run('INSERT INTO audit_log (user_id, action, detail, created_at) VALUES (?, ?, ?, ?)', u.id, 'stripe_account_linked', `${acct} (CLI)`, Date.now());
    console.log(`✅ Cuenta ${acct} vinculada a @${u.username}.`);

    // Comprueba que Stripe genere el enlace de registro (no se muestra: es personal).
    const base = String(process.env.PUBLIC_URL || '').replace(/\/+$/, '');
    try {
      await stripe.accountLinks.create({
        account: acct, type: 'account_onboarding',
        refresh_url: `${base}/#/tienda/ganancias?stripe=refresh`, return_url: `${base}/#/tienda/ganancias?stripe=return`,
      });
      console.log('✅ Stripe sí genera el enlace de registro.');
      console.log('Ahora entra a la app: Mi tienda → Ganancias → Conectar con Stripe, y termina el registro con tu CLABE.');
    } catch (e) {
      console.log(`⚠️ Quedó vinculada, pero Stripe no generó el enlace de registro: ${e.message}`);
    }
  } finally { db.close(); }
})();
