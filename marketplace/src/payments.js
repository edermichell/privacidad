'use strict';
// Proveedores de pago. Ambos exponen la misma interfaz para que la lógica del
// marketplace no dependa de Stripe directamente:
//
//   createCheckout({ payment, items, buyer })  → { sessionId, url } | { sessionId, immediate: {...} }
//   retrieveCheckout(sessionId)                → sesión normalizada
//   expireCheckout(sessionId)
//   refund({ paymentIntent, amount, idempotencyKey, metadata }) → { id }
//   transfer({ amount, destination, sourceTransaction, transferGroup, idempotencyKey, metadata }) → { id }
//   chargeForIntent(paymentIntent)             → id del cargo (para source_transaction)
//   ensureCustomer({ userId, username })       → id del cliente de Stripe (para guardar tarjetas)
//   createCardSetup({ customer, userId })      → { id, clientSecret } del SetupIntent (formulario de tarjeta)
//   retrieveCardSetup(id)                      → { status, customer, userId, card: { pm, brand, last4, expMonth, expYear } }
//   chargeSaved({ payment, customer, paymentMethod, description }) → { ok, paymentIntent, chargeId, amount, currency } | { ok: false, code, message, requiresAction }
//   detachCard(paymentMethod)
//   createAccount({ sellerId, username })      → { id }
//   accountLink(accountId)                     → url de onboarding (Stripe Connect Express)
//   retrieveAccount(accountId)                 → estado normalizado de la cuenta conectada
//   loginLink(accountId)                       → url del panel Express del vendedor
//   parseWebhook(rawBody, signature)           → evento verificado (lanza si la firma no es válida)
//
// Modelo de dinero (Stripe Connect, "separate charges and transfers"):
//   1. El comprador paga en Stripe Checkout; el cargo queda en la cuenta de la plataforma.
//   2. Cuando el pedido se entrega, se transfiere `seller_net` (precio − comisión + envío)
//      a la cuenta conectada del vendedor usando `source_transaction` (no requiere saldo previo).
//   3. Stripe deposita a la cuenta bancaria del vendedor según su calendario de pagos.
//   La comisión se queda en la plataforma. Reembolsos y disputas se cobran a la plataforma.

const crypto = require('node:crypto');

const CURRENCY = 'mxn';
// Etiqueta para distinguir los objetos de esta app cuando la cuenta de Stripe se comparte con otro negocio.
const APP_TAG = 'remate_live';
const MIN_CHARGE = 1000; // Stripe exige un mínimo de $10.00 MXN por cargo.

function createStripeProvider({
  secretKey, webhookSecret, publicUrl, client, country = 'MX',
  brandName = 'Remate Live', statementSuffix = 'REMATE',
}) {
  if (!client && !secretKey) throw new Error('Falta STRIPE_SECRET_KEY');
  // eslint-disable-next-line global-require
  const stripe = client || new (require('stripe'))(secretKey, {
    maxNetworkRetries: 2,
    timeout: 20000,
    appInfo: { name: 'Remate Live' },
  });
  const base = String(publicUrl || '').replace(/\/+$/, '');
  // Las llaves de idempotencia son por cuenta de Stripe; la cuenta se comparte con otra app,
  // así que se prefijan para que nunca choquen con las suyas.
  const key = (k) => `${APP_TAG}-${k}`;
  // Busca una cuenta conectada que ya pertenezca a este vendedor (solo lectura, primeras 100).
  const findAccount = async (sellerId) => {
    try {
      const list = await stripe.accounts.list({ limit: 100 });
      const hit = (list.data || []).find((a) => a.metadata && a.metadata.app === APP_TAG && a.metadata.seller_id === String(sellerId));
      return hit ? hit.id : null;
    } catch { return null; }
  };

  const normSession = (s) => {
    const pi = s.payment_intent;
    return {
      id: s.id,
      status: s.status, //            open | complete | expired
      paymentStatus: s.payment_status, // paid | unpaid | no_payment_required
      amountTotal: s.amount_total,
      currency: s.currency,
      paymentIntent: pi && typeof pi === 'object' ? pi.id : pi || null,
      chargeId: pi && typeof pi === 'object' && pi.latest_charge
        ? (typeof pi.latest_charge === 'object' ? pi.latest_charge.id : pi.latest_charge) : null,
      metadata: s.metadata || {},
    };
  };

  return {
    name: 'stripe',
    minCharge: MIN_CHARGE,

    async createCheckout({ payment, items, buyer }) {
      const session = await stripe.checkout.sessions.create({
        // Configurado en Checkout Studio: formulario de pago integrado en la app.
        ui_mode: 'form',
        integration_identifier: 'custom_embedded_web_0001',
        billing_address_collection: 'auto',
        phone_number_collection: { enabled: false },
        automatic_tax: { enabled: false },
        submit_type: 'auto',
        mode: 'payment',
        client_reference_id: String(payment.id),
        metadata: { app: APP_TAG, payment_id: String(payment.id), buyer_id: String(buyer.id) },
        // La ficha de OXXO vence antes de que el pedido se cancele por falta de pago (72 h).
        payment_method_options: { oxxo: { expires_after_days: 2 } },
        line_items: items.map((i) => ({
          quantity: i.quantity,
          price_data: {
            currency: CURRENCY,
            unit_amount: i.unitAmount,
            product_data: { name: i.name.slice(0, 250), ...(i.description ? { description: i.description.slice(0, 500) } : {}) },
          },
        })),
        payment_intent_data: {
          transfer_group: `payment_${payment.id}`,
          description: `${brandName} · pago #${payment.id}`,
          // Estado de cuenta: "<PREFIJO de 10>* REMATE". Un sufijo de 10 caracteres o menos siempre cabe en los 22.
          ...(statementSuffix ? { statement_descriptor_suffix: statementSuffix.slice(0, 22) } : {}),
          metadata: { app: APP_TAG, payment_id: String(payment.id) },
        },
        // Tras confirmar (o tras 3-D Secure), Stripe regresa aquí y la app verifica el pago.
        return_url: `${base}/#/pedidos?pago=${payment.id}`,
        expires_at: Math.floor(Date.now() / 1000) + 60 * 60, // 1 h
      }, { idempotencyKey: key(`checkout-${payment.id}`) });
      return { sessionId: session.id, clientSecret: session.client_secret };
    },

    async retrieveCheckout(sessionId) {
      return normSession(await stripe.checkout.sessions.retrieve(sessionId, { expand: ['payment_intent'] }));
    },

    async expireCheckout(sessionId) {
      try {
        await stripe.checkout.sessions.expire(sessionId);
      } catch (e) {
        // Ya expirada o completada: no es un error para nosotros.
        if (!(e && e.type === 'StripeInvalidRequestError')) throw e;
      }
    },

    // ── Tarjetas guardadas (para pujar y cobro automático al ganar) ──
    async ensureCustomer({ userId, username }) {
      const c = await stripe.customers.create({
        description: `Remate Live · @${String(username).slice(0, 40)}`,
        metadata: { app: APP_TAG, user_id: String(userId), username: String(username).slice(0, 40) },
      }, { idempotencyKey: key(`customer-${userId}`) });
      return c.id;
    },

    async createCardSetup({ customer, userId }) {
      const si = await stripe.setupIntents.create({
        customer,
        payment_method_types: ['card'], // OXXO no se puede cobrar después sin el comprador
        usage: 'off_session',
        metadata: { app: APP_TAG, user_id: String(userId) },
      });
      return { id: si.id, clientSecret: si.client_secret };
    },

    async retrieveCardSetup(id) {
      const si = await stripe.setupIntents.retrieve(id, { expand: ['payment_method'] });
      const pm = si.payment_method && typeof si.payment_method === 'object' ? si.payment_method : null;
      return {
        status: si.status,
        customer: typeof si.customer === 'object' && si.customer ? si.customer.id : si.customer,
        userId: si.metadata && si.metadata.user_id,
        app: si.metadata && si.metadata.app,
        card: pm && pm.card ? { pm: pm.id, brand: pm.card.brand, last4: pm.card.last4, expMonth: pm.card.exp_month, expYear: pm.card.exp_year } : null,
      };
    },

    /** Cobro sin el comprador presente (al ganar una subasta) con su tarjeta guardada. */
    async chargeSaved({ payment, customer, paymentMethod, description }) {
      try {
        const pi = await stripe.paymentIntents.create({
          amount: payment.amount,
          currency: CURRENCY,
          customer,
          payment_method: paymentMethod,
          payment_method_types: ['card'],
          off_session: true,
          confirm: true,
          description: description || `${brandName} · pago #${payment.id}`,
          transfer_group: `payment_${payment.id}`,
          ...(statementSuffix ? { statement_descriptor_suffix: statementSuffix } : {}),
          metadata: { app: APP_TAG, payment_id: String(payment.id), kind: 'saved_card' },
        }, { idempotencyKey: key(`charge-${payment.id}`) });
        if (pi.status !== 'succeeded') {
          return { ok: false, code: pi.status, message: 'Tu banco pide confirmar el pago', requiresAction: true, paymentIntent: pi.id };
        }
        return {
          ok: true, paymentIntent: pi.id, amount: pi.amount, currency: pi.currency,
          chargeId: typeof pi.latest_charge === 'object' && pi.latest_charge ? pi.latest_charge.id : pi.latest_charge,
        };
      } catch (e) {
        if (!e || (e.type !== 'StripeCardError' && e.code !== 'authentication_required')) throw e;
        const d = declineMessage(e);
        return { ok: false, ...d, requiresAction: e.code === 'authentication_required' };
      }
    },

    async detachCard(paymentMethod) {
      try { await stripe.paymentMethods.detach(paymentMethod); } catch { /* ya no estaba asociada */ }
    },

    /** Evaluación antifraude de Stripe Radar del cargo de un pago: { level, score } o null. */
    async chargeRisk(paymentIntent) {
      const pi = await stripe.paymentIntents.retrieve(paymentIntent, { expand: ['latest_charge'] });
      const ch = pi.latest_charge && typeof pi.latest_charge === 'object' ? pi.latest_charge : null;
      const out = ch && ch.outcome;
      if (!out) return null;
      return { level: out.risk_level || null, score: Number.isInteger(out.risk_score) ? out.risk_score : null };
    },

    async chargeForIntent(paymentIntent) {
      const pi = await stripe.paymentIntents.retrieve(paymentIntent);
      return typeof pi.latest_charge === 'object' && pi.latest_charge ? pi.latest_charge.id : pi.latest_charge;
    },

    async refund({ paymentIntent, amount, idempotencyKey, metadata }) {
      const r = await stripe.refunds.create({ payment_intent: paymentIntent, amount, metadata: { app: APP_TAG, ...metadata } }, { idempotencyKey: idempotencyKey && key(idempotencyKey) });
      return { id: r.id };
    },

    async transfer({ amount, destination, sourceTransaction, transferGroup, idempotencyKey, metadata }) {
      const t = await stripe.transfers.create({
        amount,
        currency: CURRENCY,
        destination,
        ...(sourceTransaction ? { source_transaction: sourceTransaction } : {}),
        transfer_group: transferGroup,
        metadata: { app: APP_TAG, ...metadata },
      }, { idempotencyKey: idempotencyKey && key(idempotencyKey) });
      return { id: t.id };
    },

    /**
     * Cuenta conectada del vendedor con "controller properties" (lo que Stripe recomienda en lugar
     * de type: 'express'). Equivale a Express: Stripe hace el alta, verifica la identidad y captura
     * la CLABE en su propio formulario; el vendedor tiene el panel Express; la plataforma cubre pérdidas.
     */
    async createAccount({ sellerId, username }) {
      const params = {
        country,
        controller: {
          fees: { payer: 'application' },
          losses: { payments: 'application' },
          requirement_collection: 'stripe',
          stripe_dashboard: { type: 'express' },
        },
        // Sin business_profile.url: Stripe puede rechazar URLs con puerto o "#"; el vendedor la confirma en el alta.
        business_profile: { product_description: 'Venta de coleccionables en vivo' },
        metadata: { app: APP_TAG, seller_id: String(sellerId), username: String(username).slice(0, 40) },
      };
      // Si un intento anterior sí creó la cuenta (p. ej. se cortó la conexión), se reutiliza en vez de duplicarla.
      const existing = await findAccount(sellerId);
      if (existing) return { id: existing };
      // La llave de idempotencia incluye una huella de los parámetros: si cambian, Stripe no la rechaza por "misma llave, otros datos".
      const create = (caps, tag) => {
        const body = { ...params, capabilities: caps };
        const fp = crypto.createHash('sha256').update(JSON.stringify(body)).digest('hex').slice(0, 12);
        return stripe.accounts.create(body, { idempotencyKey: key(`account-${sellerId}-${tag}-${fp}`) });
      };
      try {
        // Solo se pide recibir transferencias: es lo único que necesita (menos requisitos de alta).
        const a = await create({ transfers: { requested: true } }, 't');
        return { id: a.id };
      } catch (e) {
        // Si en el país del vendedor Stripe exige también card_payments, se reintenta con ambas capacidades.
        if (!(e && e.type === 'StripeInvalidRequestError' && /card_payments/.test(String(e.message)))) throw e;
        const a = await create({ transfers: { requested: true }, card_payments: { requested: true } }, 'tc');
        return { id: a.id };
      }
    },

    async accountLink(accountId) {
      const link = await stripe.accountLinks.create({
        account: accountId,
        type: 'account_onboarding',
        refresh_url: `${base}/#/tienda/ganancias?stripe=refresh`,
        return_url: `${base}/#/tienda/ganancias?stripe=return`,
      });
      return link.url;
    },

    async retrieveAccount(accountId) {
      return normAccount(await stripe.accounts.retrieve(accountId));
    },

    async loginLink(accountId) {
      return (await stripe.accounts.createLoginLink(accountId)).url;
    },

    /** Acepta varios secretos: el del endpoint de la plataforma y el del endpoint de Connect. */
    parseWebhook(rawBody, signature) {
      const secrets = [].concat(webhookSecret || []).flatMap((x) => String(x).split(',')).map((x) => x.trim()).filter(Boolean);
      if (!secrets.length) throw new Error('Falta STRIPE_WEBHOOK_SECRET');
      let lastError;
      for (const secret of secrets) {
        try { return stripe.webhooks.constructEvent(rawBody, signature, secret); } catch (e) { lastError = e; }
      }
      throw lastError;
    },
  };
}

/** Traduce los rechazos de tarjeta de Stripe a mensajes claros para el comprador. */
const DECLINES = {
  insufficient_funds: 'Fondos insuficientes',
  card_declined: 'El banco rechazó el cargo',
  expired_card: 'La tarjeta está vencida',
  incorrect_cvc: 'El código de seguridad es incorrecto',
  lost_card: 'La tarjeta fue reportada como perdida',
  stolen_card: 'La tarjeta fue reportada como robada',
  do_not_honor: 'El banco no autorizó el cargo',
  processing_error: 'Error del banco al procesar; intenta de nuevo',
  authentication_required: 'Tu banco pide confirmar el pago (3-D Secure)',
  fraudulent: 'El banco bloqueó el cargo por seguridad',
  card_velocity_exceeded: 'Superaste el límite de cargos de tu tarjeta',
};
function declineMessage(e) {
  const code = (e && (e.decline_code || e.code)) || 'card_declined';
  return { code, message: DECLINES[code] || DECLINES[e && e.code] || 'No se pudo cobrar la tarjeta' };
}

function normAccount(a) {
  return {
    id: a.id,
    detailsSubmitted: !!a.details_submitted,
    payoutsEnabled: !!a.payouts_enabled,
    transfersActive: !!(a.capabilities && a.capabilities.transfers === 'active'),
    requirementsDue: (a.requirements && a.requirements.currently_due ? a.requirements.currently_due.length : 0),
    bank: bankOf(a),
    payoutSchedule: a.settings && a.settings.payouts && a.settings.payouts.schedule
      ? { interval: a.settings.payouts.schedule.interval, delayDays: a.settings.payouts.schedule.delay_days } : null,
  };
}

/** Cuenta bancaria (o tarjeta) predeterminada a la que Stripe deposita al vendedor. */
function bankOf(a) {
  const list = a.external_accounts && Array.isArray(a.external_accounts.data) ? a.external_accounts.data : [];
  const ext = list.find((x) => x.default_for_currency) || list[0];
  if (!ext) return null;
  return { name: ext.bank_name || (ext.brand ? `Tarjeta ${ext.brand}` : 'Cuenta'), last4: ext.last4 || '', fingerprint: ext.fingerprint || ext.id };
}

/**
 * Prelanzamiento: la app pública funciona, pero no cobra ni paga hasta configurar Stripe.
 * Nunca aprueba pagos (a diferencia del simulado), así que es seguro en una URL pública.
 */
function createDisabledProvider() {
  const off = async () => { const e = new Error('Los pagos aún no están activados en Remate Live. Intenta más tarde.'); e.status = 503; throw e; };
  return {
    name: 'disabled',
    minCharge: 0,
    createCheckout: off,
    retrieveCheckout: off,
    expireCheckout: async () => {},
    chargeForIntent: off,
    ensureCustomer: off,
    createCardSetup: off,
    retrieveCardSetup: off,
    chargeSaved: off,
    detachCard: async () => {},
    refund: off,
    transfer: off,
    createAccount: off,
    accountLink: off,
    retrieveAccount: off,
    loginLink: off,
    parseWebhook() { throw new Error('Pagos no configurados'); },
  };
}

/**
 * Proveedor simulado para desarrollo y demos: aprueba todo al instante.
 * El servidor se niega a usarlo en producción salvo que se autorice explícitamente.
 */
function createSimulatedProvider({ publicUrl = '' } = {}) {
  const id = (p) => `${p}_sim_${crypto.randomBytes(6).toString('hex')}`;
  const base = String(publicUrl).replace(/\/+$/, '');
  return {
    name: 'simulated',
    minCharge: 0,
    async createCheckout({ payment }) {
      return { sessionId: id('cs'), immediate: { paymentIntent: id('pi'), chargeId: id('ch'), amountTotal: payment.amount, currency: CURRENCY } };
    },
    async retrieveCheckout(sessionId) { return { id: sessionId, status: 'complete', paymentStatus: 'paid', metadata: {} }; },
    async expireCheckout() {},
    async chargeForIntent() { return id('ch'); },
    async refund() { return { id: id('re') }; },
    async transfer() { return { id: id('tr') }; },
    async ensureCustomer() { return id('cus'); },
    // En modo simulado la tarjeta se guarda al instante (Visa de prueba).
    async createCardSetup() { return { id: id('seti'), clientSecret: null, simulated: true }; },
    async retrieveCardSetup() { return { status: 'succeeded', customer: null, userId: null, card: { pm: id('pm'), brand: 'visa', last4: '4242', expMonth: 12, expYear: new Date().getFullYear() + 3 } }; },
    async chargeSaved({ payment }) { return { ok: true, paymentIntent: id('pi'), chargeId: id('ch'), amount: payment.amount, currency: CURRENCY }; },
    async detachCard() {},
    async createAccount() { return { id: id('acct') }; },
    async accountLink() { return `${base}/#/tienda/ganancias?stripe=return`; },
    async retrieveAccount(accountId) {
      return {
        id: accountId, detailsSubmitted: true, payoutsEnabled: true, transfersActive: true, requirementsDue: 0,
        bank: { name: 'Banco de prueba', last4: '0000', fingerprint: 'sim' }, payoutSchedule: { interval: 'daily', delayDays: 2 },
      };
    },
    async loginLink() { return null; },
    parseWebhook() { throw new Error('Webhooks no disponibles en modo simulado'); },
  };
}

module.exports = { createStripeProvider, createSimulatedProvider, createDisabledProvider, normAccount, CURRENCY, MIN_CHARGE, APP_TAG };
