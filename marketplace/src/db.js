'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const SCHEMA = `
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  display_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  avatar TEXT,
  avatar_color TEXT NOT NULL DEFAULT '#7c5cff',
  bio TEXT NOT NULL DEFAULT '',
  address TEXT,                       -- JSON con la dirección de envío por defecto
  shipping_cost INTEGER NOT NULL DEFAULT 9900, -- centavos, envío nacional por defecto del vendedor
  pickup_location TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS follows (
  follower_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  seller_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (follower_id, seller_id)
);

CREATE TABLE IF NOT EXISTS shows (
  id INTEGER PRIMARY KEY,
  seller_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL,
  cover TEXT,
  status TEXT NOT NULL DEFAULT 'scheduled', -- scheduled | live | ended
  scheduled_at INTEGER NOT NULL,
  started_at INTEGER,
  ended_at INTEGER,
  shipping_cost INTEGER NOT NULL DEFAULT 9900,
  shipping_note TEXT NOT NULL DEFAULT 'Envío nacional',
  pickup_location TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS shows_status ON shows(status, scheduled_at);

CREATE TABLE IF NOT EXISTS show_reminders (
  show_id INTEGER NOT NULL REFERENCES shows(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (show_id, user_id)
);

CREATE TABLE IF NOT EXISTS listings (
  id INTEGER PRIMARY KEY,
  seller_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL,
  condition TEXT NOT NULL DEFAULT 'Nuevo',
  image TEXT,
  price INTEGER NOT NULL,             -- precio de "Comprar ahora" (centavos)
  start_bid INTEGER NOT NULL,         -- puja inicial sugerida para subasta
  allow_buy_now INTEGER NOT NULL DEFAULT 1,
  quantity INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'available', -- available | in_auction | sold | archived
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS listings_seller ON listings(seller_id, status);

CREATE TABLE IF NOT EXISTS auctions (
  id INTEGER PRIMARY KEY,
  show_id INTEGER NOT NULL REFERENCES shows(id) ON DELETE CASCADE,
  listing_id INTEGER NOT NULL REFERENCES listings(id),
  seller_id INTEGER NOT NULL REFERENCES users(id),
  start_bid INTEGER NOT NULL,
  current_bid INTEGER,
  leader_id INTEGER REFERENCES users(id),
  bid_count INTEGER NOT NULL DEFAULT 0,
  sudden_death INTEGER NOT NULL DEFAULT 0,
  duration INTEGER NOT NULL,
  ends_at INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'running', -- running | sold | unsold
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS auctions_show ON auctions(show_id, status);

CREATE TABLE IF NOT EXISTS bids (
  id INTEGER PRIMARY KEY,
  auction_id INTEGER NOT NULL REFERENCES auctions(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id),
  amount INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS giveaways (
  id INTEGER PRIMARY KEY,
  show_id INTEGER NOT NULL REFERENCES shows(id) ON DELETE CASCADE,
  seller_id INTEGER NOT NULL REFERENCES users(id),
  title TEXT NOT NULL,
  listing_id INTEGER REFERENCES listings(id),
  status TEXT NOT NULL DEFAULT 'open', -- open | drawn | cancelled
  winner_id INTEGER REFERENCES users(id),
  created_at INTEGER NOT NULL,
  drawn_at INTEGER
);

CREATE TABLE IF NOT EXISTS giveaway_entries (
  giveaway_id INTEGER NOT NULL REFERENCES giveaways(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (giveaway_id, user_id)
);

CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY,
  buyer_id INTEGER NOT NULL REFERENCES users(id),
  seller_id INTEGER NOT NULL REFERENCES users(id),
  show_id INTEGER REFERENCES shows(id),
  listing_id INTEGER REFERENCES listings(id),
  title TEXT NOT NULL,
  image TEXT,
  source TEXT NOT NULL,                -- auction | buy_now | giveaway
  price INTEGER NOT NULL,
  quantity INTEGER NOT NULL DEFAULT 1,
  shipping_cost INTEGER NOT NULL DEFAULT 0,
  commission INTEGER NOT NULL,
  seller_net INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending_payment', -- pending_payment | paid | shipped | delivered | cancelled
  fulfillment TEXT,                    -- ship | pickup
  address TEXT,
  carrier TEXT,
  tracking TEXT,
  payment_ref TEXT,
  created_at INTEGER NOT NULL,
  paid_at INTEGER,
  shipped_at INTEGER,
  delivered_at INTEGER,
  cancelled_at INTEGER
);
CREATE INDEX IF NOT EXISTS orders_buyer ON orders(buyer_id, status);
CREATE INDEX IF NOT EXISTS orders_seller ON orders(seller_id, status);

CREATE TABLE IF NOT EXISTS reviews (
  order_id INTEGER PRIMARY KEY REFERENCES orders(id),
  seller_id INTEGER NOT NULL REFERENCES users(id),
  buyer_id INTEGER NOT NULL REFERENCES users(id),
  rating INTEGER NOT NULL,
  comment TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS withdrawals (
  id INTEGER PRIMARY KEY,
  seller_id INTEGER NOT NULL REFERENCES users(id),
  amount INTEGER NOT NULL,
  account TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'requested', -- requested | paid
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS chat_messages (
  id INTEGER PRIMARY KEY,
  show_id INTEGER NOT NULL REFERENCES shows(id) ON DELETE CASCADE,
  user_id INTEGER REFERENCES users(id),
  kind TEXT NOT NULL DEFAULT 'chat',   -- chat | system
  body TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS chat_show ON chat_messages(show_id, id);

CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  link TEXT NOT NULL DEFAULT '',
  is_read INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS notifications_user ON notifications(user_id, id);

CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY,
  from_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  to_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  is_read INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS messages_pair ON messages(from_id, to_id, id);
`;

// Migraciones incrementales (PRAGMA user_version). Nunca edites una ya publicada: agrega otra.
const MIGRATIONS = [
  `
  CREATE TABLE payments (
    id INTEGER PRIMARY KEY,
    buyer_id INTEGER NOT NULL REFERENCES users(id),
    provider TEXT NOT NULL,                -- stripe | simulated | free
    session_id TEXT UNIQUE,                -- Stripe Checkout Session
    payment_intent TEXT,
    charge_id TEXT,
    amount INTEGER NOT NULL,
    currency TEXT NOT NULL DEFAULT 'mxn',
    status TEXT NOT NULL DEFAULT 'open',   -- open | processing | paid | failed | expired | review
    fulfillment TEXT NOT NULL,
    address TEXT,
    allocations TEXT NOT NULL,             -- JSON [{ orderId, shipping }]
    disputed INTEGER NOT NULL DEFAULT 0,
    checkout_url TEXT,
    created_at INTEGER NOT NULL,
    paid_at INTEGER
  );
  CREATE INDEX payments_buyer ON payments(buyer_id, status);

  ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'user';
  ALTER TABLE users ADD COLUMN suspended_at INTEGER;
  ALTER TABLE users ADD COLUMN failed_logins INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE users ADD COLUMN locked_until INTEGER;
  ALTER TABLE users ADD COLUMN strikes INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE users ADD COLUMN stripe_account_id TEXT;
  ALTER TABLE users ADD COLUMN stripe_details_submitted INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE users ADD COLUMN stripe_payouts_enabled INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE users ADD COLUMN stripe_transfers_active INTEGER NOT NULL DEFAULT 0;

  -- Los tokens de sesión ahora se guardan como hash SHA-256: se invalidan las sesiones anteriores.
  DELETE FROM sessions;
  ALTER TABLE sessions ADD COLUMN last_seen INTEGER;
  ALTER TABLE sessions ADD COLUMN ip TEXT;
  ALTER TABLE sessions ADD COLUMN user_agent TEXT;

  ALTER TABLE orders ADD COLUMN payment_id INTEGER REFERENCES payments(id);
  ALTER TABLE orders ADD COLUMN transfer_id TEXT;
  ALTER TABLE orders ADD COLUMN transfer_status TEXT;  -- NULL | processing | done
  ALTER TABLE orders ADD COLUMN refund_id TEXT;
  CREATE INDEX orders_payment ON orders(payment_id);

  ALTER TABLE withdrawals ADD COLUMN reference TEXT;
  ALTER TABLE withdrawals ADD COLUMN orders_count INTEGER NOT NULL DEFAULT 0;

  CREATE TABLE stripe_events (
    id TEXT PRIMARY KEY,
    type TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE show_bans (
    seller_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (seller_id, user_id)
  );

  CREATE TABLE reports (
    id INTEGER PRIMARY KEY,
    reporter_id INTEGER NOT NULL REFERENCES users(id),
    target_type TEXT NOT NULL,             -- user | show | listing
    target_id INTEGER NOT NULL,
    reason TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'open',   -- open | resolved
    created_at INTEGER NOT NULL,
    resolved_at INTEGER
  );

  CREATE TABLE audit_log (
    id INTEGER PRIMARY KEY,
    user_id INTEGER,
    action TEXT NOT NULL,
    detail TEXT NOT NULL DEFAULT '',
    ip TEXT,
    created_at INTEGER NOT NULL
  );
  CREATE INDEX audit_user ON audit_log(user_id, id);
  `,
  `
  -- Verificación en dos pasos (TOTP) y eliminación de cuentas
  ALTER TABLE users ADD COLUMN totp_secret TEXT;
  ALTER TABLE users ADD COLUMN totp_enabled INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE users ADD COLUMN totp_last_step INTEGER;
  ALTER TABLE users ADD COLUMN recovery_codes TEXT;  -- JSON con hashes SHA-256 de los códigos de respaldo
  ALTER TABLE users ADD COLUMN deleted_at INTEGER;
  CREATE INDEX audit_login ON audit_log(user_id, action, ip);
  `,
  `
  -- Soporte, retención de pedidos en revisión y control de la cuenta bancaria de depósito
  ALTER TABLE orders ADD COLUMN hold INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE users ADD COLUMN stripe_bank_fp TEXT;
  ALTER TABLE users ADD COLUMN stripe_bank_label TEXT;
  CREATE TABLE tickets (
    id INTEGER PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id),
    order_id INTEGER REFERENCES orders(id),
    category TEXT NOT NULL,
    subject TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'open',   -- open | answered | closed
    resolution TEXT,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );
  CREATE INDEX tickets_user ON tickets(user_id, updated_at);
  CREATE INDEX tickets_status ON tickets(status, updated_at);
  CREATE INDEX tickets_order ON tickets(order_id);
  CREATE TABLE ticket_messages (
    id INTEGER PRIMARY KEY,
    ticket_id INTEGER NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
    user_id INTEGER REFERENCES users(id),
    is_staff INTEGER NOT NULL DEFAULT 0,
    body TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE INDEX ticket_messages_ticket ON ticket_messages(ticket_id, id);
  `,
  `
  -- Galería de fotos, portada de tienda, referidos, favoritos y ofertas relámpago
  ALTER TABLE listings ADD COLUMN images TEXT;            -- JSON con hasta 6 rutas de imagen
  ALTER TABLE users ADD COLUMN banner TEXT;
  ALTER TABLE users ADD COLUMN referred_by INTEGER REFERENCES users(id);
  CREATE TABLE favorites (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    listing_id INTEGER NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, listing_id)
  );
  CREATE TABLE flash_sales (
    id INTEGER PRIMARY KEY,
    show_id INTEGER NOT NULL REFERENCES shows(id) ON DELETE CASCADE,
    listing_id INTEGER NOT NULL REFERENCES listings(id),
    seller_id INTEGER NOT NULL REFERENCES users(id),
    price INTEGER NOT NULL,
    quantity INTEGER NOT NULL,
    sold INTEGER NOT NULL DEFAULT 0,
    ends_at INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'active',   -- active | ended
    created_at INTEGER NOT NULL
  );
  CREATE INDEX flash_show ON flash_sales(show_id, status);
  `,
  `
  -- Antifraude: evaluación de riesgo de Stripe Radar e índice para reconocer IPs de confianza
  ALTER TABLE payments ADD COLUMN risk_level TEXT;   -- normal | elevated | highest | not_assessed
  ALTER TABLE payments ADD COLUMN risk_score INTEGER;
  CREATE INDEX IF NOT EXISTS audit_user_action_ip ON audit_log(user_id, action, ip);
  CREATE INDEX IF NOT EXISTS audit_action_time ON audit_log(action, created_at);
  `,
  `
  -- Tarjeta guardada para pujar, cobro automático al ganar, segunda oportunidad y notas del show
  ALTER TABLE users ADD COLUMN stripe_customer TEXT;
  ALTER TABLE users ADD COLUMN card_pm TEXT;            -- id del método de pago en Stripe (nunca el número)
  ALTER TABLE users ADD COLUMN card_brand TEXT;
  ALTER TABLE users ADD COLUMN card_last4 TEXT;
  ALTER TABLE users ADD COLUMN card_exp TEXT;           -- AAAA-MM
  ALTER TABLE orders ADD COLUMN auction_id INTEGER REFERENCES auctions(id);
  ALTER TABLE orders ADD COLUMN charge_status TEXT;     -- charging | paid | failed | action_required
  ALTER TABLE orders ADD COLUMN charge_error TEXT;
  ALTER TABLE orders ADD COLUMN charge_attempts INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE orders ADD COLUMN last_charge_at INTEGER;
  ALTER TABLE shows ADD COLUMN notes TEXT;
  CREATE INDEX IF NOT EXISTS bids_auction_user ON bids(auction_id, user_id, amount);
  `,
  `
  -- Entregas, facturas, evidencias y antifraude de pujas
  ALTER TABLE orders ADD COLUMN ship_proof TEXT;          -- foto de la guía o del paquete
  ALTER TABLE orders ADD COLUMN pickup_code TEXT;         -- código que el comprador muestra al recoger
  ALTER TABLE orders ADD COLUMN pickup_code_fails INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE orders ADD COLUMN invoice_status TEXT;      -- requested | issued
  ALTER TABLE orders ADD COLUMN invoice_data TEXT;        -- datos fiscales del comprador (JSON) al solicitarla
  ALTER TABLE orders ADD COLUMN invoice_folio TEXT;       -- folio fiscal (UUID) del CFDI
  ALTER TABLE orders ADD COLUMN invoice_requested_at INTEGER;
  ALTER TABLE orders ADD COLUMN invoice_issued_at INTEGER;
  ALTER TABLE users ADD COLUMN tax_info TEXT;             -- RFC, razón social, régimen, C.P. y uso de CFDI (JSON)
  ALTER TABLE ticket_messages ADD COLUMN images TEXT;     -- evidencias (JSON con hasta 3 rutas)
  ALTER TABLE bids ADD COLUMN ip TEXT;
  ALTER TABLE auctions ADD COLUMN flagged INTEGER NOT NULL DEFAULT 0;
  `,
  `
  -- Ofertas, búsquedas guardadas y envío gratis desde un monto
  CREATE TABLE offers (
    id INTEGER PRIMARY KEY,
    listing_id INTEGER NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
    buyer_id INTEGER NOT NULL REFERENCES users(id),
    seller_id INTEGER NOT NULL REFERENCES users(id),
    amount INTEGER NOT NULL,                 -- centavos ofrecidos por el comprador
    counter_amount INTEGER,                  -- contraoferta del vendedor
    message TEXT,
    status TEXT NOT NULL DEFAULT 'pending',  -- pending | countered | accepted | rejected | withdrawn | expired
    order_id INTEGER REFERENCES orders(id),
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL
  );
  CREATE INDEX offers_seller ON offers(seller_id, status, updated_at);
  CREATE INDEX offers_buyer ON offers(buyer_id, status, updated_at);
  CREATE INDEX offers_listing ON offers(listing_id, status);
  CREATE TABLE saved_searches (
    id INTEGER PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    q TEXT NOT NULL,
    category TEXT,
    max_price INTEGER,
    last_notified_at INTEGER,
    created_at INTEGER NOT NULL
  );
  CREATE INDEX saved_searches_user ON saved_searches(user_id);
  ALTER TABLE users ADD COLUMN free_ship_min INTEGER;   -- envío gratis desde este subtotal (centavos)
  `,
  `
  -- Centro de soporte con equipo (roles), asistente IA y notificaciones push
  ALTER TABLE tickets ADD COLUMN channel TEXT NOT NULL DEFAULT 'human';  -- ai | human
  ALTER TABLE tickets ADD COLUMN money INTEGER NOT NULL DEFAULT 0;       -- involucra dinero: lo atiende una persona
  ALTER TABLE tickets ADD COLUMN assignee_id INTEGER REFERENCES users(id);
  ALTER TABLE tickets ADD COLUMN ai_summary TEXT;                        -- informe interno (JSON)
  ALTER TABLE tickets ADD COLUMN ai_turns INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE tickets ADD COLUMN escalated_at INTEGER;
  ALTER TABLE tickets ADD COLUMN escalation_reason TEXT;
  ALTER TABLE tickets ADD COLUMN first_response_at INTEGER;
  ALTER TABLE tickets ADD COLUMN resolved_by INTEGER REFERENCES users(id);
  ALTER TABLE ticket_messages ADD COLUMN is_ai INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE ticket_messages ADD COLUMN internal INTEGER NOT NULL DEFAULT 0;  -- nota interna: el usuario no la ve
  CREATE INDEX IF NOT EXISTS tickets_assignee ON tickets(assignee_id, status);
  CREATE TABLE push_subscriptions (
    id INTEGER PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    endpoint TEXT NOT NULL UNIQUE,
    p256dh TEXT NOT NULL,
    auth TEXT NOT NULL,
    user_agent TEXT,
    created_at INTEGER NOT NULL,
    last_ok_at INTEGER
  );
  CREATE INDEX push_user ON push_subscriptions(user_id);
  `,
  `
  -- Estadísticas del vendedor: vistas por publicación y pico de espectadores por show
  ALTER TABLE listings ADD COLUMN views INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE shows ADD COLUMN peak_viewers INTEGER NOT NULL DEFAULT 0;
  CREATE INDEX IF NOT EXISTS orders_seller_paid ON orders(seller_id, paid_at);
  CREATE INDEX IF NOT EXISTS follows_seller_time ON follows(seller_id, created_at);
  `,
  `
  -- Puja automática (proxy): el sistema puja por ti hasta tu máximo
  CREATE TABLE auto_bids (
    auction_id INTEGER NOT NULL REFERENCES auctions(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    max_amount INTEGER NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (auction_id, user_id)
  );
  ALTER TABLE bids ADD COLUMN auto INTEGER NOT NULL DEFAULT 0;
  `,
  `
  -- Rendimiento: reportes por fecha de pago y subastas por tiempo (fuera de un show)
  CREATE INDEX IF NOT EXISTS orders_paid ON orders(paid_at);
  CREATE INDEX IF NOT EXISTS orders_status_paid ON orders(status, paid_at);
  CREATE INDEX IF NOT EXISTS orders_listing ON orders(listing_id);
  CREATE INDEX IF NOT EXISTS orders_show ON orders(show_id, status);
  CREATE INDEX IF NOT EXISTS auctions_running ON auctions(status, ends_at);
  CREATE INDEX IF NOT EXISTS auctions_listing ON auctions(listing_id, status);
  `,
  `
  -- Subastas por tiempo: precio de reserva (oculto) y "Cómpralo ya"
  ALTER TABLE auctions ADD COLUMN reserve_price INTEGER;
  ALTER TABLE auctions ADD COLUMN buy_now_price INTEGER;
  `,
  `
  -- Vendedores fundadores: comisión especial por tiempo limitado con invitación
  ALTER TABLE users ADD COLUMN fee_bps INTEGER;
  ALTER TABLE users ADD COLUMN fee_until INTEGER;
  ALTER TABLE users ADD COLUMN founder_at INTEGER;
  CREATE TABLE IF NOT EXISTS seller_invites (
    code TEXT PRIMARY KEY,
    created_by INTEGER NOT NULL REFERENCES users(id),
    note TEXT NOT NULL DEFAULT '',
    fee_bps INTEGER NOT NULL DEFAULT 0,
    days INTEGER NOT NULL DEFAULT 90,
    max_uses INTEGER NOT NULL DEFAULT 1,
    uses INTEGER NOT NULL DEFAULT 0,
    expires_at INTEGER,
    revoked_at INTEGER,
    created_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS seller_invite_uses (
    code TEXT NOT NULL REFERENCES seller_invites(code),
    user_id INTEGER NOT NULL REFERENCES users(id),
    created_at INTEGER NOT NULL,
    PRIMARY KEY (code, user_id)
  );
  `,
  `
  -- Cuentas de comprador por defecto: el vendedor se activa con su alta (seller_at).
  -- Personal creado por administración: contraseña temporal que se cambia al entrar.
  ALTER TABLE users ADD COLUMN seller_at INTEGER;
  ALTER TABLE users ADD COLUMN seller_profile TEXT;
  ALTER TABLE users ADD COLUMN must_change_password INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE users ADD COLUMN created_by INTEGER;
  UPDATE users SET seller_at = created_at
    WHERE stripe_account_id IS NOT NULL OR founder_at IS NOT NULL
       OR EXISTS (SELECT 1 FROM listings l WHERE l.seller_id = users.id)
       OR EXISTS (SELECT 1 FROM shows s WHERE s.seller_id = users.id);
  `,
  `
  -- Modo lento del chat (segundos entre mensajes de cada espectador; 0 = apagado).
  ALTER TABLE shows ADD COLUMN slow_mode INTEGER NOT NULL DEFAULT 0;
  `,
  `
  -- Cola de subastas del show (ids de publicaciones en orden, JSON): botón "Siguiente" del vendedor.
  ALTER TABLE shows ADD COLUMN queue TEXT NOT NULL DEFAULT '[]';
  `,
  `
  -- Moderadores del chat de cada vendedor, silencios temporales y mensajes borrados.
  CREATE TABLE show_mods (
    seller_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (seller_id, user_id)
  );
  CREATE TABLE chat_timeouts (
    seller_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    until INTEGER NOT NULL,
    by_id INTEGER,
    PRIMARY KEY (seller_id, user_id)
  );
  ALTER TABLE chat_messages ADD COLUMN deleted_at INTEGER;
  ALTER TABLE chat_messages ADD COLUMN deleted_by INTEGER;
  `,
  `
  -- Llaves de acceso (passkeys / WebAuthn): entrar con huella, Face ID o PIN del dispositivo.
  CREATE TABLE passkeys (
    id INTEGER PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    cred_id TEXT NOT NULL UNIQUE,
    public_key TEXT NOT NULL,
    alg INTEGER NOT NULL,
    sign_count INTEGER NOT NULL DEFAULT 0,
    name TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    last_used INTEGER
  );
  CREATE INDEX passkeys_user ON passkeys(user_id);
  `,
  `
  -- Meta de ventas del mes que se pone cada vendedor (centavos; NULL = sin meta).
  ALTER TABLE users ADD COLUMN sales_goal INTEGER;
  `,
  `
  -- Cada suscripción push queda ligada a la sesión que la activó (hash del token): al cerrarse,
  -- revocarse o vencer esa sesión, el dispositivo deja de recibir avisos de la cuenta.
  ALTER TABLE push_subscriptions ADD COLUMN session TEXT;
  CREATE INDEX push_session ON push_subscriptions(session);
  CREATE TRIGGER sessions_drop_push AFTER DELETE ON sessions BEGIN
    DELETE FROM push_subscriptions WHERE session = OLD.token;
  END;
  `,
];

function migrate(raw) {
  const current = raw.prepare('PRAGMA user_version').get().user_version;
  for (let v = current; v < MIGRATIONS.length; v++) {
    raw.exec('BEGIN IMMEDIATE');
    try {
      raw.exec(MIGRATIONS[v]);
      raw.exec(`PRAGMA user_version = ${v + 1}`);
      raw.exec('COMMIT');
    } catch (e) {
      raw.exec('ROLLBACK');
      throw e;
    }
  }
}

function open(file) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const raw = new DatabaseSync(file);
  // fold(x): minúsculas y sin acentos, para buscar "pokemon" y encontrar "Pokémon".
  raw.function('fold', { deterministic: true }, (x) => (x == null ? null : String(x).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()));
  raw.exec(SCHEMA);
  migrate(raw);
  const cache = new Map();
  const stmt = (sql) => {
    let s = cache.get(sql);
    if (!s) { s = raw.prepare(sql); cache.set(sql, s); }
    return s;
  };
  const clean = (params) => params.map((p) => (p === undefined ? null : typeof p === 'boolean' ? Number(p) : p));
  let depth = 0;
  const db = {
    raw,
    get: (sql, ...p) => stmt(sql).get(...clean(p)),
    all: (sql, ...p) => stmt(sql).all(...clean(p)),
    run: (sql, ...p) => stmt(sql).run(...clean(p)),
    insert: (sql, ...p) => Number(stmt(sql).run(...clean(p)).lastInsertRowid),
    /** Ejecuta fn dentro de una transacción (anidable). */
    tx(fn) {
      if (depth > 0) return fn();
      depth++;
      raw.exec('BEGIN IMMEDIATE');
      try {
        const out = fn();
        raw.exec('COMMIT');
        return out;
      } catch (e) {
        raw.exec('ROLLBACK');
        throw e;
      } finally {
        depth--;
      }
    },
    /**
     * Copia consistente de la base (VACUUM INTO) en `dir`, conservando las `keep` más recientes.
     * Devuelve la ruta creada.
     */
    backup(dir, keep = 14) {
      fs.mkdirSync(dir, { recursive: true });
      const iso = new Date().toISOString(); // 2026-11-30T12:34:56.789Z
      const stamp = `${iso.slice(0, 10).replace(/-/g, '')}-${iso.slice(11, 19).replace(/:/g, '')}-${iso.slice(20, 23)}`;
      const target = path.join(dir, `remate-${stamp}.db`);
      raw.exec(`VACUUM INTO '${target.replace(/'/g, "''")}'`);
      const old = fs.readdirSync(dir).filter((f) => /^remate-\d{8}-\d{6}(-\d{3})?\.db$/.test(f)).sort().reverse().slice(keep);
      for (const f of old) fs.unlinkSync(path.join(dir, f));
      return target;
    },
    close: () => raw.close(),
  };
  return db;
}

module.exports = { open };
