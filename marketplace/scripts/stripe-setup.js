'use strict';
// Configura Stripe para Remate Live con la clave del servidor:
//   1. Revisa la cuenta (cobros, transferencias, OXXO, Connect).
//   2. Crea (o actualiza) los dos webhooks: plataforma y Connect. Si cambió PUBLIC_URL (otra PC), los mueve.
//   3. Guarda sus secretos en .env.
//   4. Avisa si otros webhooks de la misma cuenta (p. ej. Mostrador) también recibirán estos eventos.
// Uso: npm run stripe:setup        (requiere STRIPE_SECRET_KEY y PUBLIC_URL en .env)
const fs = require('node:fs');
const path = require('node:path');

const PLATFORM_EVENTS = [
  'checkout.session.completed',
  'checkout.session.async_payment_succeeded',
  'checkout.session.async_payment_failed',
  'checkout.session.expired',
  'charge.dispute.created',
  'charge.dispute.closed',
];
const CONNECT_EVENTS = ['account.updated'];

function setEnvVar(envPath, key, value) {
  const text = fs.existsSync(envPath) ? fs.readFileSync(envPath, 'utf8') : '';
  const line = `${key}=${value}`;
  const re = new RegExp(`^${key}=.*$`, 'm');
  const next = re.test(text) ? text.replace(re, line) : `${text}${text && !text.endsWith('\n') ? '\n' : ''}${line}\n`;
  fs.writeFileSync(envPath, next, { mode: 0o600 });
}

async function setupStripe({ stripe, publicUrl, envPath, env = {}, apiVersion, log = console.log }) {
  if (!/^https:\/\//.test(publicUrl || '')) throw new Error('PUBLIC_URL debe ser una URL https pública (Stripe no envía webhooks a localhost).');
  const url = `${publicUrl.replace(/\/+$/, '')}/api/stripe/webhook`;
  const report = { warnings: [], created: [], updated: [], disabled: [] };

  // 1. Cuenta
  const acct = await stripe.accounts.retrieve();
  const caps = acct.capabilities || {};
  log(`Cuenta: ${acct.settings?.dashboard?.display_name || acct.id} (${acct.country}, ${acct.default_currency})`);
  log(`  Cobros: ${acct.charges_enabled ? 'sí' : 'NO'} · Tarjeta: ${caps.card_payments || '—'} · OXXO: ${caps.oxxo_payments || '—'} · Transferencias: ${caps.transfers || '—'}`);
  if (!acct.charges_enabled) report.warnings.push('La cuenta no puede cobrar todavía: completa la verificación en el panel de Stripe.');
  if (caps.oxxo_payments !== 'active') report.warnings.push('OXXO no está activo: actívalo en Configuración → Métodos de pago si lo quieres.');
  const desc = String(acct.business_profile?.product_description || '');
  if (!/remate|marketplace|coleccionable|subasta/i.test(desc)) {
    report.warnings.push('La descripción del negocio en Stripe no menciona Remate Live: actualízala en Configuración → Detalles de la empresa para que coincida con lo que vendes.');
  }

  // 2. Connect
  try {
    await stripe.accounts.list({ limit: 1 });
    log('  Connect: disponible');
  } catch (e) {
    report.warnings.push(`Connect no está habilitado (${e.message}). Actívalo en dashboard.stripe.com/connect antes de recibir vendedores.`);
  }

  // 3. Webhooks
  const existing = (await stripe.webhookEndpoints.list({ limit: 100 })).data;
  for (const spec of [
    { connect: false, events: PLATFORM_EVENTS, envKey: 'STRIPE_WEBHOOK_SECRET', label: 'plataforma' },
    { connect: true, events: CONNECT_EVENTS, envKey: 'STRIPE_CONNECT_WEBHOOK_SECRET', label: 'Connect' },
  ]) {
    const found = existing.find((w) => w.url === url && w.metadata?.app === 'remate_live' && w.metadata?.scope === (spec.connect ? 'connect' : 'platform'));
    if (found) {
      const missing = spec.events.filter((e) => !found.enabled_events.includes(e));
      if (missing.length || found.status !== 'enabled') {
        await stripe.webhookEndpoints.update(found.id, { enabled_events: spec.events, disabled: false });
        report.updated.push(found.id);
      }
      log(`  Webhook ${spec.label}: ya existe (${found.id})`);
      if (!env[spec.envKey]) {
        report.warnings.push(`Falta ${spec.envKey} en .env y Stripe solo muestra el secreto al crearlo: en el panel abre el webhook ${found.id} → "Revelar secreto" y cópialo.`);
      }
      continue;
    }
    // Cambio de PC o de dirección: el webhook de Remate Live se mueve a la URL nueva (conserva su
    // secreto, así que el .env sigue sirviendo). Solo los marcados app=remate_live; nunca los de otra app.
    const moved = existing.find((w) => w.url !== url && w.metadata?.app === 'remate_live' && w.metadata?.scope === (spec.connect ? 'connect' : 'platform'));
    // Solo se mueve si tenemos su secreto (Stripe solo lo muestra al crearlo). Si no, se crea uno
    // nuevo y el viejo de Remate Live se desactiva (no se borra: se puede reactivar en el panel).
    if (moved && env[spec.envKey]) {
      await stripe.webhookEndpoints.update(moved.id, { url, enabled_events: spec.events, disabled: false });
      report.updated.push(moved.id);
      log(`  Webhook ${spec.label}: movido de ${moved.url} a ${url} (${moved.id})`);
      continue;
    }
    const created = await stripe.webhookEndpoints.create({
      url,
      enabled_events: spec.events,
      connect: spec.connect,
      description: `Remate Live · ${spec.label}`,
      metadata: { app: 'remate_live', scope: spec.connect ? 'connect' : 'platform' },
      ...(apiVersion ? { api_version: apiVersion } : {}),
    });
    setEnvVar(envPath, spec.envKey, created.secret);
    report.created.push(created.id);
    log(`  Webhook ${spec.label}: creado (${created.id}); secreto guardado en .env como ${spec.envKey}`);
    if (moved && moved.status !== 'disabled') {
      await stripe.webhookEndpoints.update(moved.id, { disabled: true });
      report.disabled.push(moved.id);
      log(`  Webhook ${spec.label} anterior (${moved.url}) desactivado: ${moved.id}`);
    }
  }

  // 4. Otros webhooks de la cuenta que recibirán eventos de Remate Live
  const ours = new Set([...report.created]);
  const shared = existing.filter((w) => !ours.has(w.id) && w.metadata?.app !== 'remate_live'
    && (w.enabled_events.includes('*') || w.enabled_events.some((e) => PLATFORM_EVENTS.includes(e))));
  for (const w of shared) {
    report.warnings.push(`El webhook ${w.id} (${w.url}${w.description ? ` · ${w.description}` : ''}) también recibirá los cobros de Remate Live. Su código debe ignorar los eventos cuya metadata tenga app=remate_live.`);
  }

  for (const w of report.warnings) log(`⚠️  ${w}`);
  return report;
}

if (require.main === module) {
  const root = path.join(__dirname, '..');
  const envPath = path.join(root, '.env');
  if (fs.existsSync(envPath)) process.loadEnvFile(envPath);
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) { console.error('Falta STRIPE_SECRET_KEY en .env'); process.exit(1); }
  // eslint-disable-next-line global-require
  const Stripe = require('stripe');
  const stripe = new Stripe(key);
  setupStripe({
    stripe, publicUrl: process.env.PUBLIC_URL, envPath, env: process.env, apiVersion: Stripe.API_VERSION,
  }).then((r) => {
    console.log(`Listo. Creados: ${r.created.length}, actualizados: ${r.updated.length}, avisos: ${r.warnings.length}. Reinicia el servidor para cargar los secretos.`);
  }).catch((e) => { console.error(`Error: ${e.message}`); process.exit(1); });
}

module.exports = { setupStripe, PLATFORM_EVENTS, CONNECT_EVENTS };
