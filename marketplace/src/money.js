'use strict';
// Todas las cantidades se manejan en centavos (enteros) para evitar errores de redondeo.

/** Comisión de la plataforma sobre el precio del artículo (no se cobra sobre el envío). */
function commissionFor(priceCents, rate) {
  return Math.round(priceCents * rate);
}

/** Incremento mínimo de puja según el monto actual (en centavos). */
function bidIncrement(currentCents) {
  if (currentCents < 10000) return 500; //   < $100  → +$5
  if (currentCents < 50000) return 1000; //  < $500  → +$10
  if (currentCents < 100000) return 2500; // < $1000 → +$25
  if (currentCents < 500000) return 5000; // < $5000 → +$50
  return 10000; //                                  → +$100
}

/** Puja mínima aceptable para una subasta. */
function minNextBid(auction) {
  if (auction.current_bid == null) return auction.start_bid;
  return auction.current_bid + bidIncrement(auction.current_bid);
}

/** Convierte un valor del usuario ("120.50", 120.5) a centavos; null si no es válido. */
function toCents(value) {
  const n = typeof value === 'string' ? Number(value.replace(/[$,\s]/g, '')) : Number(value);
  if (!Number.isFinite(n) || n < 0 || n > 10_000_000) return null;
  return Math.round(n * 100);
}

module.exports = { commissionFor, bidIncrement, minNextBid, toCents };
