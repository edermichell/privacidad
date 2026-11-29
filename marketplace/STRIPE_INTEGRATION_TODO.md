# Stripe: pasos pendientes (Remate Live)

Este archivo es la **única referencia** de lo que falta para cobrar con Stripe. La integración usa el **formulario integrado de Stripe Checkout** (`ui_mode: "form"`) configurado en Checkout Studio.

## Values to Replace

**Ningún valor de ejemplo quedó en el código.** Ya existía una llamada a Checkout (Escenario A), así que se conservaron los valores reales de la app:

**Files containing placeholders:**
- Ninguno.

| Field | Current Value | What to Set |
|-------|--------------|-------------|
| mode | `payment` | Correcto: Remate Live cobra pagos únicos (no suscripciones). No cambiar. |
| line_items | Generados por pedido con `price_data` (título, precio en centavos MXN, cantidad) más una línea de envío por vendedor | Correcto: los artículos los crean los vendedores, así que no hay Price IDs fijos del panel. No cambiar. |

## Configured Parameters

Estos parámetros se configuraron en Checkout Studio y ya están aplicados.

**Files containing these parameters:**
- [src/payments.js](src/payments.js) (llamada `stripe.checkout.sessions.create`)

| Parameter | Value |
|-----------|-------|
| ui_mode | `form` |
| integration_identifier | `custom_embedded_web_0001` |
| billing_address_collection | `auto` |
| phone_number_collection | `{ enabled: false }` |
| automatic_tax | `{ enabled: false }` |
| submit_type | `auto` |
| payment_method_collection | No se envía: solo aplica a `mode: "subscription"` |

**Cambios respecto a la llamada anterior:**
- Se quitaron `success_url` y `cancel_url` (página alojada por Stripe). En su lugar está `return_url` → `PUBLIC_URL/#/pedidos?pago=<id>`, donde la app verifica el pago con el servidor.
- Se quitaron `locale` (ahora se pasa a Stripe.js como `es-419`) y `branding_settings` (el formulario vive dentro de la app con su propia marca).
- **Se conservaron** parámetros de los que depende la app y que Checkout Studio no configura: `metadata` y `client_reference_id` (para identificar el pago y separarlo de Mostrador), `payment_intent_data` (grupo de transferencias para pagar a vendedores y el descriptor `REMATE LIVE`), `payment_method_options.oxxo.expires_after_days` y `expires_at`. Sin ellos se rompería la confirmación de pedidos y los depósitos a vendedores.

Cliente: [public/index.html](public/index.html) carga `https://js.stripe.com/dahlia/stripe.js` y [public/app.js](public/app.js) (función `paymentFormSheet`) monta el formulario con la apariencia configurada (`theme: "stripe"`, `layout: "expanded"`). El SDK del servidor es `stripe@23.1.0` (API `2026-10-28.endive`, posterior a Dahlia), así que no hace falta ninguna cabecera de vista previa.

## Configuración

### 1. Variables de entorno

Copia [.env.example](.env.example) a `.env` en el servidor (no se sube al repositorio):

| Variable | De dónde sale |
|----------|---------------|
| `STRIPE_SECRET_KEY` | Panel → Desarrolladores → Claves de API. De preferencia una **clave restringida** (`rk_…`) con escritura en Checkout Sessions, PaymentIntents, Refunds, Transfers, Accounts, Account Links y Webhook Endpoints |
| `STRIPE_PUBLISHABLE_KEY` | Misma página (`pk_…`). Debe ser del mismo modo que la secreta (las dos de prueba o las dos reales) |
| `PUBLIC_URL` | Dirección pública con https donde publiques la app |
| `STRIPE_WEBHOOK_SECRET` y `STRIPE_CONNECT_WEBHOOK_SECRET` | Los crea `npm run stripe:setup` (paso 3) |

### 2. En el panel de Stripe (no se puede hacer por API)

- [ ] **Activar Connect** con cuentas **Express** (perfil de plataforma). Sin esto, los vendedores no pueden registrarse ni recibir depósitos.
- [ ] **Actualizar la descripción del negocio** en Configuración → Detalles de la empresa. Hoy dice que la cuenta no vende productos físicos. Debe mencionar el marketplace de coleccionables, o Stripe podría retener fondos de toda la cuenta, Mostrador incluido.
- [ ] **Métodos de pago**: confirmar que tarjeta, OXXO y Link están activos (hoy lo están).

### 3. Webhooks

```bash
npm install
npm run stripe:setup   # revisa la cuenta, crea los 2 webhooks y guarda sus secretos en .env
npm start
```

- [ ] **Mostrador también recibirá estos eventos**, porque su webhook escucha `checkout.session.completed` y `charge.dispute.created` en la misma cuenta. Su código debe ignorar los eventos cuya `metadata.app` sea `remate_live`.

## Cómo funciona

1. El comprador elige pedidos → `POST /api/orders/checkout` crea la sesión y responde `{ client_secret }` en JSON.
2. La app monta el formulario de Stripe en la hoja de pago. Al confirmar, Stripe procesa el pago (con 3-D Secure si hace falta) y regresa a `return_url`.
3. La app llama a `POST /api/payments/:id/sync`, que consulta la sesión en Stripe y marca los pedidos como pagados. El webhook `checkout.session.completed` hace lo mismo aunque el comprador cierre el navegador.
4. Con OXXO, el pedido queda "en proceso" hasta `checkout.session.async_payment_succeeded`.
5. Cuando el comprador confirma la entrega, se transfiere al vendedor su neto mediante Stripe Connect.

## Pruebas

Usa claves de **modo de prueba** de la misma cuenta (`sk_test_…` / `pk_test_…`). El conector de Stripe de esta sesión solo tiene acceso al modo real.

| Tarjeta | Resultado |
|---------|-----------|
| `4242 4242 4242 4242` | Pago aprobado |
| `4000 0025 0000 3155` | Pide 3-D Secure |
| `4000 0000 0000 9995` | Rechazada (fondos insuficientes) |

Cualquier fecha futura y cualquier CVC. Para OXXO, en modo de prueba Stripe genera una ficha que se paga sola a los pocos segundos. Para recibir webhooks en local: `stripe listen --forward-to localhost:3000/api/stripe/webhook --forward-connect-to localhost:3000/api/stripe/webhook`.

`npm test` corre 23 pruebas automáticas, incluidas las de los parámetros de Checkout Studio.

## Siguientes pasos

- Seguimiento de pedidos: ya está en la app (pagado → enviado con guía → entregado → depósito al vendedor).
- Considera si debes cobrar IVA (`automatic_tax` está desactivado por configuración). Confírmalo con tu contador.
- Antes de pasar a producción, prueba el ciclo completo en modo de prueba: pago, OXXO, alta de vendedor, depósito, reembolso y disputa.

## Recursos

- Soporte de Stripe: https://support.stripe.com
- Stripe MCP: https://docs.stripe.com/mcp
- Formulario integrado: https://docs.stripe.com/checkout/form/quickstart
- CSP para Stripe.js: https://docs.stripe.com/security/guide#content-security-policy
