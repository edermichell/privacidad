'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { setupStripe, PLATFORM_EVENTS } = require('../scripts/stripe-setup');

function fakeAccount() {
  const endpoints = [{
    id: 'we_mostrador', url: 'https://mostrador.example/api/billing/webhook/stripe', status: 'enabled', metadata: {},
    description: 'Mostrador: activa la cuenta', enabled_events: ['invoice.paid', 'checkout.session.completed', 'charge.refunded', 'charge.dispute.created'],
  }];
  let n = 0;
  return {
    endpoints,
    accounts: {
      async retrieve() {
        return { id: 'acct_x', country: 'MX', default_currency: 'mxn', charges_enabled: true, settings: { dashboard: { display_name: 'Impulso' } },
          capabilities: { card_payments: 'active', oxxo_payments: 'active', transfers: 'active' }, business_profile: { product_description: 'SaaS' } };
      },
      async list() { return { data: [] }; },
    },
    webhookEndpoints: {
      async list() { return { data: endpoints.map((e) => ({ ...e })) }; },
      async create(p) { const e = { id: `we_${++n}`, status: 'enabled', secret: `whsec_${n}`, ...p }; endpoints.push(e); return e; },
      async update(id, p) { Object.assign(endpoints.find((e) => e.id === id), p); return {}; },
    },
  };
}

test('stripe:setup crea los webhooks una sola vez, guarda secretos y avisa de Mostrador', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'remate-setup-'));
  const envPath = path.join(dir, '.env');
  fs.writeFileSync(envPath, 'PUBLIC_URL=https://remate.example\nSTRIPE_WEBHOOK_SECRET=viejo\n');
  const stripe = fakeAccount();
  const quiet = () => {};
  const r1 = await setupStripe({ stripe, publicUrl: 'https://remate.example', envPath, apiVersion: '2026-10-28.endive', log: quiet });
  assert.equal(r1.created.length, 2);
  const [platform, connect] = stripe.endpoints.slice(1);
  assert.equal(platform.url, 'https://remate.example/api/stripe/webhook');
  assert.deepEqual(platform.enabled_events, PLATFORM_EVENTS);
  assert.equal(platform.connect, false);
  assert.equal(connect.connect, true);
  assert.deepEqual(connect.enabled_events, ['account.updated']);
  assert.equal(platform.api_version, '2026-10-28.endive');
  const env = fs.readFileSync(envPath, 'utf8');
  assert.match(env, /^STRIPE_WEBHOOK_SECRET=whsec_1$/m);
  assert.match(env, /^STRIPE_CONNECT_WEBHOOK_SECRET=whsec_2$/m);
  assert.match(env, /^PUBLIC_URL=https:\/\/remate\.example$/m);
  assert.ok(r1.warnings.some((w) => w.includes('we_mostrador') && w.includes('app=remate_live')));
  assert.ok(r1.warnings.some((w) => w.includes('descripción del negocio')));

  const r2 = await setupStripe({ stripe, publicUrl: 'https://remate.example', envPath, env: { STRIPE_WEBHOOK_SECRET: 'x', STRIPE_CONNECT_WEBHOOK_SECRET: 'y' }, log: quiet });
  assert.equal(r2.created.length, 0);
  assert.equal(stripe.endpoints.length, 3);
  // Cambio de PC: los webhooks de Remate Live se mueven a la URL nueva (sin duplicar); el de Mostrador no se toca.
  const mostrador = JSON.stringify(stripe.endpoints[0]);
  const r3 = await setupStripe({ stripe, publicUrl: 'https://pc-nueva.example:8443', envPath, env: { STRIPE_WEBHOOK_SECRET: 'x', STRIPE_CONNECT_WEBHOOK_SECRET: 'y' }, log: quiet });
  assert.equal(r3.created.length, 0);
  assert.deepEqual(r3.updated, ['we_1', 'we_2']);
  assert.equal(stripe.endpoints.length, 3);
  assert.ok(stripe.endpoints.slice(1).every((e) => e.url === 'https://pc-nueva.example:8443/api/stripe/webhook'));
  assert.equal(JSON.stringify(stripe.endpoints[0]), mostrador);
  // PC nueva sin los secretos de los webhooks: se crean nuevos y los viejos de Remate Live se desactivan.
  const r4 = await setupStripe({ stripe, publicUrl: 'https://otra-pc.example:8443', envPath, env: {}, log: quiet });
  assert.equal(r4.created.length, 2);
  assert.deepEqual(r4.disabled, ['we_1', 'we_2']);
  assert.ok(stripe.endpoints.filter((e) => e.disabled).every((e) => e.metadata.app === 'remate_live'));
  assert.equal(JSON.stringify(stripe.endpoints[0]), mostrador);
  assert.match(fs.readFileSync(envPath, 'utf8'), /^STRIPE_WEBHOOK_SECRET=whsec_3$/m);
  await assert.rejects(setupStripe({ stripe, publicUrl: 'http://localhost:3000', envPath, log: quiet }), /https/);
  fs.rmSync(dir, { recursive: true, force: true });
});
