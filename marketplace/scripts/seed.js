'use strict';
// Crea datos de demostración: vendedores, transmisiones en vivo y programadas,
// inventario, chat y sorteos. Uso: npm run seed  (borra data/remate.db si pasas --reset)
const fs = require('node:fs');
const path = require('node:path');
const { open } = require('../src/db');
const { createMarket } = require('../src/market');
const { nullHub } = require('../src/realtime');

const ROOT = path.join(__dirname, '..');
const dataDir = process.env.DATA_DIR || path.join(ROOT, 'data');
const dbFile = path.join(dataDir, 'remate.db');
if (process.argv.includes('--reset')) for (const f of ['', '-wal', '-shm']) fs.rmSync(dbFile + f, { force: true });

// ── Ilustraciones de demo (SVG originales) ──
const demoDir = path.join(ROOT, 'public', 'demo');
fs.mkdirSync(demoDir, { recursive: true });
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
function poster(name, [a, b], lines, emoji) {
  const text = lines.map((l, i) => `<text x="270" y="${430 + i * 92}" text-anchor="middle" font-family="Impact,Arial Black,sans-serif" font-size="86" fill="#fff" stroke="#000" stroke-opacity=".25" stroke-width="4" paint-order="stroke">${esc(l)}</text>`).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 540 960"><defs><linearGradient id="g" x1="0" y1="0" x2=".6" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>
<radialGradient id="r" cx=".5" cy=".3" r=".7"><stop offset="0" stop-color="#fff" stop-opacity=".35"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient></defs>
<rect width="540" height="960" fill="url(#g)"/><rect width="540" height="960" fill="url(#r)"/>
${Array.from({ length: 14 }, (_, i) => `<circle cx="${(i * 97) % 540}" cy="${(i * 173) % 960}" r="${6 + (i % 4) * 5}" fill="#fff" opacity=".12"/>`).join('')}
<text x="270" y="300" text-anchor="middle" font-size="170">${emoji}</text>${text}</svg>`;
  fs.writeFileSync(path.join(demoDir, `${name}.svg`), svg);
  return `/demo/${name}.svg`;
}
function item(name, [a, b], label, emoji) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs>
<rect width="600" height="600" fill="#1b1b22"/><rect x="150" y="70" width="300" height="420" rx="22" fill="url(#g)" stroke="#fff" stroke-opacity=".6" stroke-width="8"/>
<rect x="180" y="110" width="240" height="190" rx="10" fill="#000" opacity=".18"/><text x="300" y="250" text-anchor="middle" font-size="130">${emoji}</text>
<text x="300" y="370" text-anchor="middle" font-family="Arial Black,sans-serif" font-size="34" fill="#fff">${esc(label)}</text>
<rect x="190" y="400" width="220" height="14" rx="7" fill="#fff" opacity=".45"/><rect x="190" y="428" width="160" height="14" rx="7" fill="#fff" opacity=".3"/></svg>`;
  fs.writeFileSync(path.join(demoDir, `${name}.svg`), svg);
  return `/demo/${name}.svg`;
}

const db = open(dbFile);
if (db.get('SELECT COUNT(*) n FROM users').n > 0) {
  console.log('La base ya tiene datos. Usa "npm run seed -- --reset" para empezar de cero.');
  process.exit(0);
}
const market = createMarket({ db, hub: nullHub(), commissionRate: Number(process.env.COMMISSION_RATE || 0.05) });
const PASS = 'coleccion-2026';
const mk = (username, displayName, bio, extra = {}) => {
  const { user } = market.register({ username, password: PASS, displayName });
  market.updateMe(user.id, { bio, ...extra });
  return user;
};

const sellers = {
  cartas: mk('cartas_del_norte', 'Cartas del Norte', 'Pokémon y One Piece sellado. Subastas desde $1 todas las noches.', { pickupLocation: 'Monterrey, Metro Cuauhtémoc', shippingCost: 9900 }),
  fut: mk('futbol_slabs', 'Fútbol Slabs', 'Tarjetas de fútbol y Mundial 2026. Breaks de cajas.', { pickupLocation: 'Zapopan, Plaza Andares', shippingCost: 12000 }),
  retro: mk('retro_pixel', 'Retro Pixel', 'Videojuegos retro y consolas probadas.', { shippingCost: 14900 }),
  vinyl: mk('vinyl_toys_mx', 'Vinyl Toys MX', 'Funko, figuras y exclusivas de convención.', { pickupLocation: 'CDMX, Metro Insurgentes', shippingCost: 9900 }),
  dragon: mk('dragon_tcg', 'Dragon TCG', 'Yu-Gi-Oh! y Magic: singles y producto sellado.', { shippingCost: 8900 }),
};
for (const s of Object.values(sellers)) db.run('UPDATE users SET seller_at = created_at WHERE id = ?', s.id);
const buyers = ['demo', 'lucia_cards', 'mau_collect', 'sofi_pkmn', 'el_pibe', 'karla.tcg'].map((u) => mk(u, u.replace(/[._]/g, ' '), ''));

const covers = {
  cartas: poster('show-cartas', ['#ff7a18', '#af002d'], ['SORTEO', 'MYSTERY', 'PACK'], '⚡'),
  fut: poster('show-fut', ['#1e3c72', '#2a5298'], ['BREAK', 'MUNDIAL', '2026'], '⚽'),
  retro: poster('show-retro', ['#11998e', '#38ef7d'], ['RETRO', 'NIGHT', 'DESDE $1'], '🎮'),
  vinyl: poster('show-vinyl', ['#da22ff', '#9733ee'], ['FUNKO', 'FRIDAY'], '🧸'),
  dragon: poster('show-dragon', ['#141e30', '#7b2ff7'], ['DUELO', 'DE', 'SUBASTAS'], '🃏'),
  cartas2: poster('show-cartas2', ['#f7971e', '#ffd200'], ['CAJAS', 'SELLADAS'], '📦'),
};
const art = {
  booster: item('item-booster', ['#ff9a00', '#ff3d00'], 'BOOSTER', '⚡'),
  etb: item('item-etb', ['#8e2de2', '#4a00e0'], 'ELITE BOX', '🎁'),
  slab: item('item-slab', ['#bdc3c7', '#2c3e50'], 'GRADED 10', '🏆'),
  fut: item('item-fut', ['#2193b0', '#6dd5ed'], 'ROOKIE', '⚽'),
  game: item('item-game', ['#56ab2f', '#a8e063'], 'CARTUCHO', '🎮'),
  funko: item('item-funko', ['#f953c6', '#b91d73'], 'EXCLUSIVO', '🧸'),
  ygo: item('item-ygo', ['#3a1c71', '#d76d77'], 'ULTRA RARE', '🃏'),
  op: item('item-op', ['#cb2d3e', '#ef473a'], 'ONE PIECE', '🏴‍☠️'),
};

const L = (seller, title, category, price, startBid, image, extra = {}) =>
  market.createListing(seller.id, { title, category, price: price * 100, startBid: startBid * 100, image, ...extra });

const inv = {
  cartas: [
    L(sellers.cartas, 'Booster Prismatic Evolutions (inglés)', 'Pokémon', 450, 1, art.booster, { quantity: 12, condition: 'Sellado', images: [art.booster, art.etb, art.slab] }),
    L(sellers.cartas, 'Elite Trainer Box Surging Sparks', 'Pokémon', 1650, 300, art.etb, { quantity: 3, condition: 'Sellado' }),
    L(sellers.cartas, 'Charizard ex SIR PSA 10', 'Pokémon', 7800, 1000, art.slab, { condition: 'Graduado (PSA/BGS/CGC)', images: [art.slab, art.booster] }),
    L(sellers.cartas, 'Booster One Piece OP-09', 'One Piece', 320, 1, art.op, { quantity: 20, condition: 'Sellado' }),
    L(sellers.cartas, 'Mystery Pack (garantiza hit)', 'Pokémon', 299, 1, art.booster, { quantity: 30, allowBuyNow: false }),
  ],
  fut: [
    L(sellers.fut, 'Sobre Prizm World Cup 2026', 'Deportes', 380, 20, art.fut, { quantity: 25, condition: 'Sellado' }),
    L(sellers.fut, 'Rookie Auto numerada /99', 'Deportes', 2400, 200, art.fut),
    L(sellers.fut, 'Caja Hobby Mundial 2026', 'Deportes', 9500, 2000, art.etb, { condition: 'Sellado' }),
  ],
  retro: [
    L(sellers.retro, 'Cartucho original de plataforma 16-bit', 'Videojuegos', 850, 50, art.game, { condition: 'Usado' }),
    L(sellers.retro, 'Control retro inalámbrico', 'Videojuegos', 499, 1, art.game, { quantity: 6 }),
  ],
  vinyl: [
    L(sellers.vinyl, 'Funko exclusivo de convención', 'Funko', 1200, 100, art.funko, { condition: 'Nuevo' }),
    L(sellers.vinyl, 'Funko Chase edición limitada', 'Funko', 1800, 200, art.funko),
  ],
  dragon: [
    L(sellers.dragon, 'Starlight Rare de colección', 'Yu-Gi-Oh!', 3200, 300, art.ygo, { condition: 'Como nuevo' }),
    L(sellers.dragon, 'Booster Box sellada (24 sobres)', 'Yu-Gi-Oh!', 2100, 500, art.ygo, { condition: 'Sellado' }),
    L(sellers.dragon, 'Mythic foil para Commander', 'Magic', 950, 50, art.ygo),
  ],
};

const H = 60 * 60 * 1000;
const S = (seller, title, category, cover, opts = {}) => market.createShow(seller.id, { title, category, cover, ...opts });
const live = [
  S(sellers.cartas, 'Sorteo mystery pack // Subastas desde $1', 'Pokémon', covers.cartas, { goLive: true, description: 'Sorteo cada 15 minutos. Envío combinado.' }),
  S(sellers.fut, 'Singles y cajas desde $20', 'Deportes', covers.fut, { goLive: true, shippingNote: 'Envío nacional' }),
  S(sellers.dragon, 'Duelo de subastas: Yu-Gi-Oh! + Magic', 'Yu-Gi-Oh!', covers.dragon, { goLive: true }),
];
S(sellers.retro, 'Retro Night: cartuchos desde $1', 'Videojuegos', covers.retro, { scheduledAt: Date.now() + 3 * H });
S(sellers.vinyl, 'Funko Friday con sorteos', 'Funko', covers.vinyl, { scheduledAt: Date.now() + 26 * H });
S(sellers.cartas, 'Abriendo cajas selladas en vivo', 'Pokémon', covers.cartas2, { scheduledAt: Date.now() + 50 * H });

// Seguidores, chat y sorteos
for (const b of buyers) for (const s of [sellers.cartas, sellers.fut]) market.follow(b.id, s.id, true);
const lines = ['¡Buenas noches! 🔥', '¿Cuánto el envío a Guadalajara?', 'Vamos por ese Charizard', 'Saludos desde Puebla 👋', '¿Combinan envío?', 'Ya llegó mi pedido, todo perfecto ⭐'];
let n = 0;
const sleepless = () => new Promise((r) => setTimeout(r, 620));
(async () => {
  for (const show of live) {
    for (let i = 0; i < 4; i++) {
      market.chat(buyers[(n++) % buyers.length].id, show.id, lines[(n + i) % lines.length]);
      await sleepless();
    }
  }
  const g1 = market.createGiveaway(sellers.cartas.id, live[0].id, { title: 'Sorteo mystery pack', listingId: inv.cartas[4].id });
  market.createGiveaway(sellers.fut.id, live[1].id, { title: 'Sobre Prizm WC' });
  for (const b of buyers.slice(1)) market.enterGiveaway(b.id, g1.id);

  // Los vendedores de demo completan su alta (simulada) en Stripe Connect.
  for (const s of Object.values(sellers)) await market.connectOnboarding(s.id);
  // Portadas de tienda
  market.updateMe(sellers.cartas.id, { banner: covers.cartas2 });
  market.updateMe(sellers.fut.id, { banner: covers.fut });
  market.updateMe(sellers.dragon.id, { banner: covers.dragon });
  const mod = mk('moderador', 'Moderación', 'Cuenta de administración de demo');
  db.run("UPDATE users SET role = 'admin' WHERE id = ?", mod.id);

  // Historial: una venta entregada con reseña para que los perfiles tengan reputación
  const o = market.buyNow(buyers[1].id, inv.cartas[0].id, { quantity: 2 });
  await market.checkout(buyers[1].id, { orderIds: [o.id], fulfillment: 'ship', address: { name: 'Lucía', street: 'Av. Juárez 100', city: 'Guadalajara', state: 'Jalisco', zip: '44100', phone: '3312345678' } });
  market.shipOrder(sellers.cartas.id, o.id, { carrier: 'Estafeta', tracking: 'EST123456789' });
  await market.deliverOrder(buyers[1].id, o.id);
  market.reviewOrder(buyers[1].id, o.id, { rating: 5, comment: 'Llegó rapidísimo y bien protegido.' });

  market.stop();
  db.close();
  console.log('Datos de demo listos.');
  console.log(`  Comprador: demo / ${PASS}`);
  console.log(`  Vendedor:  cartas_del_norte / ${PASS}  (tiene una transmisión en vivo)`);
  console.log(`  Admin:     moderador / ${PASS}`);
})();
