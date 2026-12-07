'use strict';
const { CAT } = require('./schema');
// Ventas en línea: Stripe (dinero real) y la tienda del servidor del juego (skins, moneda virtual).
// Contabilidad: se registra lo que pasa por Stripe (ventas, reembolsos y comisiones). La tienda es analítica,
// para no contar dos veces el mismo dinero.
const crypto = require('node:crypto');

const STRIPE = process.env.STRIPE_API_URL || 'https://api.stripe.com';
// Monedas sin decimales en Stripe (el resto viene en centavos)
const SIN_DECIMALES = new Set(['bif', 'clp', 'djf', 'gnf', 'jpy', 'kmf', 'krw', 'mga', 'pyg', 'rwf', 'ugx', 'vnd', 'vuv', 'xaf', 'xof', 'xpf']);
const aUnidades = (n, moneda) => (SIN_DECIMALES.has(String(moneda).toLowerCase()) ? Number(n) : Number(n) / 100);

module.exports = function (ctx) {
  const { db, getConfig, estado, secreto, ponerSecreto, json, readBody, HttpError, exigir, exigirAdmin, tx, insertar, actualizar, log, ahora, hoy } = ctx;
  db.exec(`
    CREATE TABLE IF NOT EXISTS stripe_tx (id TEXT PRIMARY KEY, fecha TEXT, tipo TEXT, categoria TEXT, bruto REAL, comision REAL, neto REAL,
      moneda TEXT, descripcion TEXT, estado TEXT, disponible TEXT);
    CREATE TABLE IF NOT EXISTS tienda_ventas (id TEXT PRIMARY KEY, fecha TEXT, producto TEXT, categoria TEXT, cantidad INTEGER, precio REAL,
      moneda TEXT, jugador TEXT, plataforma TEXT, metodo TEXT, estado TEXT, moneda_virtual INTEGER);
    CREATE TABLE IF NOT EXISTS tienda_consumos (id TEXT PRIMARY KEY, fecha TEXT, producto TEXT, categoria TEXT, costo INTEGER, jugador TEXT);
  `);
  const ins = db.prepare('INSERT OR IGNORE INTO config (clave, valor) VALUES (?, ?)');
  ins.run('stripe_contabilizar', '1'); ins.run('tienda_url', ''); ins.run('tienda_moneda_virtual', 'monedas');
  const diaISO = (s) => new Date(Number(s) * 1000).toISOString().slice(0, 10);

  // ─── Stripe ───
  async function stripe(clave, ruta, params = {}) {
    const u = new URL(STRIPE + ruta);
    for (const [k, v] of Object.entries(params)) if (v !== undefined) u.searchParams.set(k, v);
    let r;
    try { r = await fetch(u, { headers: { Authorization: `Bearer ${clave}` }, signal: AbortSignal.timeout(30000) }); } catch { throw new Error('No se pudo conectar con Stripe.'); }
    const d = await r.json().catch(() => ({}));
    if (r.status === 401) throw new Error('Stripe rechazó la clave. Revise que esté vigente.');
    if (r.status === 403) throw new Error('La clave restringida no tiene permiso de lectura para «Balance» y «Balance transactions». Edítela en Stripe → Desarrolladores → Claves de API.');
    if (r.status === 429) throw new Error('Stripe limitó las consultas; se reintentará luego.');
    if (!r.ok) throw new Error(`Stripe respondió: ${(d.error && d.error.message) || r.status}`);
    return d;
  }

  let enCursoStripe = null;
  async function sincronizarStripe(origen = 'automática') {
    if (enCursoStripe) return enCursoStripe;
    enCursoStripe = (async () => {
      const clave = secreto('stripe_clave');
      if (!clave) return { ok: false, error: 'Falta la clave de Stripe.' };
      try {
        const desde = Math.floor(Date.now() / 1000) - 40 * 86400;
        const filas = [];
        let despues;
        for (let pag = 0; pag < 100; pag++) {
          const d = await stripe(clave, '/v1/balance_transactions', { limit: 100, 'created[gte]': desde, starting_after: despues });
          filas.push(...(d.data || []));
          if (!d.has_more || !d.data || !d.data.length) break;
          despues = d.data[d.data.length - 1].id;
        }
        const saldo = await stripe(clave, '/v1/balance');
        const cfg = getConfig(), trm = Number(cfg.trm) || 0;
        const avisos = [];
        tx(() => {
          const up = db.prepare(`INSERT INTO stripe_tx VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET estado = excluded.estado,
            disponible = excluded.disponible, categoria = excluded.categoria, descripcion = excluded.descripcion`);
          for (const t of filas) {
            up.run(t.id, diaISO(t.created), t.type, t.reporting_category || t.type, aUnidades(t.amount, t.currency), aUnidades(t.fee, t.currency), aUnidades(t.net, t.currency),
              String(t.currency || '').toUpperCase(), String(t.description || '').slice(0, 300), t.status || '', t.available_on ? diaISO(t.available_on) : '');
          }
          // Contabilidad mensual: ventas netas de reembolsos (ingreso) y comisiones de Stripe (gasto)
          if (cfg.stripe_contabilizar === '1') {
            const meses = [...new Set(filas.map((t) => diaISO(t.created).slice(0, 7)))];
            for (const mes of meses) {
              const r = db.prepare(`SELECT moneda, SUM(CASE WHEN categoria IN ('charge', 'refund', 'dispute', 'dispute_reversal', 'payment', 'payment_refund') THEN bruto ELSE 0 END) ventas,
                SUM(comision) + SUM(CASE WHEN categoria = 'fee' OR tipo = 'stripe_fee' THEN -bruto ELSE 0 END) comisiones FROM stripe_tx WHERE fecha LIKE ? GROUP BY moneda`).all(mes + '-%');
              for (const x of r) {
                const factor = x.moneda === 'MXN' ? 1 : x.moneda === 'USD' && trm > 0 ? trm : 0;
                if (!factor) { avisos.push(`Stripe ${mes} en ${x.moneda}: no se registró en Contabilidad (solo MXN y USD).`); continue; }
                const [y, m] = mes.split('-').map(Number);
                const fin = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10), fecha = fin < hoy() ? fin : hoy();
                const nota = `Generado desde Stripe (${x.moneda}${factor !== 1 ? ` × tipo de cambio ${trm}` : ''}). Se actualiza solo mientras el mes esté abierto.`;
                const upsert = (comp, datos) => { const ex = db.prepare("SELECT id FROM movimientos WHERE origen = 'stripe' AND comprobante = ?").get(comp); if (ex) actualizar('movimientos', ex.id, datos); else insertar('movimientos', { ...datos, comprobante: comp }); };
                if (x.ventas) upsert(`STRIPE-${x.moneda}-${mes}`, { fecha, tipo: 'Ingreso', categoria: CAT.iap, descripcion: `Stripe ${mes} — ventas menos reembolsos (${x.moneda} ${x.ventas.toFixed(2)})`, valor: Math.round(x.ventas * factor), medio_pago: 'Pasarela / Tienda (Play, Unity)', origen: 'stripe', notas: nota });
                if (x.comisiones) upsert(`STRIPE-FEE-${x.moneda}-${mes}`, { fecha, tipo: 'Gasto', categoria: CAT.financieros, descripcion: `Stripe ${mes} — comisiones (${x.moneda} ${x.comisiones.toFixed(2)})`, valor: Math.round(Math.abs(x.comisiones) * factor), medio_pago: 'Pasarela / Tienda (Play, Unity)', origen: 'stripe', notas: nota });
              }
            }
          }
        });
        const resumen = (lista) => (lista || []).map((b) => ({ moneda: String(b.currency).toUpperCase(), valor: aUnidades(b.amount, b.currency) }));
        estado('stripe_saldo', JSON.stringify({ disponible: resumen(saldo.available), pendiente: resumen(saldo.pending), modo: saldo.livemode === false ? 'prueba' : 'real' }));
        estado('stripe_ultima_sync', ahora()); estado('stripe_error', ''); estado('stripe_avisos', JSON.stringify(avisos));
        return { ok: true, movimientos: filas.length, avisos };
      } catch (e) {
        estado('stripe_error', `${ahora()} · ${e.message}`);
        if (ctx.alertar) ctx.alertar('errores', `stripe-error:${hoy()}`, `⚠️ Stripe no se pudo sincronizar: ${e.message}`);
        return { ok: false, error: e.message };
      }
    })();
    try { return await enCursoStripe; } finally { enCursoStripe = null; }
  }

  // ─── Tienda del servidor del juego ───
  const anonimo = (id) => (id === undefined || id === null || id === '' ? '' : crypto.createHash('sha256').update('icc-tienda:' + String(id)).digest('hex').slice(0, 16));
  const fechaValida = (s) => { const d = new Date(s); return Number.isNaN(d.getTime()) ? '' : d.toISOString(); };
  const texto = (v, n = 120) => String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);

  let enCursoTienda = null;
  async function sincronizarTienda() {
    if (enCursoTienda) return enCursoTienda;
    enCursoTienda = (async () => {
      const url = getConfig().tienda_url;
      if (!url) return { ok: false, error: 'Falta la dirección de la tienda.' };
      try {
        const u = new URL(url);
        u.searchParams.set('desde', new Date(Date.now() - 40 * 864e5).toISOString());
        u.searchParams.set('hasta', new Date().toISOString());
        const token = secreto('tienda_token');
        let r;
        try { r = await fetch(u, { headers: { Accept: 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, signal: AbortSignal.timeout(30000) }); } catch { throw new Error('No se pudo conectar con el servidor de la tienda.'); }
        if (r.status === 401 || r.status === 403) throw new Error('El servidor de la tienda rechazó la clave.');
        if (!r.ok) throw new Error(`El servidor de la tienda respondió con error ${r.status}.`);
        const largo = Number(r.headers.get('content-length') || 0);
        if (largo > 50 * 1024 * 1024) throw new Error('La respuesta de la tienda es demasiado grande (máx. 50 MB).');
        const d = await r.json().catch(() => null);
        if (!d || !Array.isArray(d.ventas)) throw new Error('La tienda no respondió con el formato esperado: { "ventas": [ … ] }.');
        if (d.moneda_virtual) estado('tienda_moneda_virtual', texto(d.moneda_virtual, 30));
        let v = 0, c = 0, malas = 0;
        tx(() => {
          const upV = db.prepare(`INSERT INTO tienda_ventas VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET estado = excluded.estado,
            precio = excluded.precio, producto = excluded.producto, categoria = excluded.categoria`);
          for (const x of d.ventas.slice(0, 200000)) {
            const f = fechaValida(x.fecha), precio = Number(x.precio);
            if (!x.id || !f || !Number.isFinite(precio)) { malas++; continue; }
            upV.run(texto(x.id, 100), f, texto(x.producto) || 'Sin nombre', texto(x.categoria, 60) || 'Otro', Math.max(1, Math.round(Number(x.cantidad) || 1)), precio,
              texto(x.moneda, 3).toUpperCase() || 'USD', anonimo(x.jugador), texto(x.plataforma, 30).toLowerCase(), texto(x.metodo, 30).toLowerCase(),
              /reemb|refund/i.test(x.estado || '') ? 'reembolsada' : 'pagada', Math.round(Number(x.moneda_virtual) || 0));
            v++;
          }
          if (Array.isArray(d.consumos)) {
            const upC = db.prepare('INSERT OR REPLACE INTO tienda_consumos VALUES (?, ?, ?, ?, ?, ?)');
            for (const x of d.consumos.slice(0, 500000)) {
              const f = fechaValida(x.fecha), costo = Math.round(Number(x.costo));
              if (!x.id || !f || !Number.isFinite(costo)) { malas++; continue; }
              upC.run(texto(x.id, 100), f, texto(x.producto) || 'Sin nombre', texto(x.categoria, 60) || 'Otro', costo, anonimo(x.jugador));
              c++;
            }
          }
          db.prepare('DELETE FROM tienda_ventas WHERE fecha < ?').run(new Date(Date.now() - 800 * 864e5).toISOString());
        });
        estado('tienda_ultima_sync', ahora()); estado('tienda_error', malas ? `${ahora()} · ${malas} registro(s) ignorados por datos incompletos (id, fecha o precio).` : '');
        return { ok: true, ventas: v, consumos: c, ignorados: malas };
      } catch (e) {
        estado('tienda_error', `${ahora()} · ${e.message}`);
        if (ctx.alertar) ctx.alertar('errores', `tienda-error:${hoy()}`, `⚠️ La tienda del juego no se pudo sincronizar: ${e.message}`);
        return { ok: false, error: e.message };
      }
    })();
    try { return await enCursoTienda; } finally { enCursoTienda = null; }
  }

  async function rutas({ req, res, url, p, method, yo, ip, quien }) {
    if (!p.startsWith('/api/ventas')) return false;
    const c = getConfig();
    const parse = (k, def) => { try { return JSON.parse(c[k] || def); } catch { return JSON.parse(def); } };
    const dias = Math.min(800, Math.max(1, Number(url.searchParams.get('dias')) || 90));
    const desde = new Date(Date.now() - dias * 864e5).toISOString().slice(0, 10);
    if (p === '/api/ventas/stripe' && method === 'GET') {
      exigir(yo, 'contabilidad', 'ver');
      return json(res, 200, { configurado: !!secreto('stripe_clave'), ultima_sync: c.stripe_ultima_sync || '', error: c.stripe_error || '', avisos: parse('stripe_avisos', '[]'),
        saldo: parse('stripe_saldo', 'null'), trm: Number(c.trm) || 0, movimientos: db.prepare('SELECT * FROM stripe_tx WHERE fecha >= ? ORDER BY fecha DESC, id DESC').all(desde) }), true;
    }
    if (p === '/api/ventas/tienda' && method === 'GET') {
      exigir(yo, 'juegos', 'ver');
      return json(res, 200, { configurado: !!c.tienda_url, ultima_sync: c.tienda_ultima_sync || '', error: c.tienda_error || '', moneda_virtual: c.tienda_moneda_virtual || 'monedas', trm: Number(c.trm) || 0,
        ventas: db.prepare('SELECT * FROM tienda_ventas WHERE fecha >= ? ORDER BY fecha').all(desde),
        consumos: db.prepare('SELECT * FROM tienda_consumos WHERE fecha >= ? ORDER BY fecha').all(desde),
        // Saldo histórico de moneda virtual: vendida (todas las fechas) menos gastada
        saldo_virtual: { vendida: db.prepare("SELECT COALESCE(SUM(moneda_virtual * cantidad), 0) n FROM tienda_ventas WHERE estado = 'pagada'").get().n, gastada: db.prepare('SELECT COALESCE(SUM(costo), 0) n FROM tienda_consumos').get().n } }), true;
    }
    exigirAdmin(yo);
    if (p === '/api/ventas/config' && method === 'GET') {
      return json(res, 200, { stripe_configurado: !!secreto('stripe_clave'), stripe_tipo: (secreto('stripe_clave') || '').slice(0, 8), stripe_contabilizar: c.stripe_contabilizar === '1', tienda_url: c.tienda_url, tienda_token: !!secreto('tienda_token') }), true;
    }
    if (p === '/api/ventas/config' && method === 'PUT') {
      const b = await readBody(req, 5000);
      if (b.stripe_clave) {
        const k = String(b.stripe_clave).trim();
        if (/^pk_/.test(k)) throw new HttpError(400, 'Esa es la clave pública (pk_). Se necesita una clave restringida (rk_) de solo lectura.');
        if (!/^(rk|sk)_(live|test)_[A-Za-z0-9]{10,250}$/.test(k)) throw new HttpError(400, 'La clave de Stripe no tiene un formato válido (debe empezar por rk_live_ o rk_test_).');
        ponerSecreto('stripe_clave', k);
      }
      if (b.borrar_stripe) { ponerSecreto('stripe_clave', ''); estado('stripe_saldo', ''); }
      if (b.stripe_contabilizar !== undefined) estado('stripe_contabilizar', b.stripe_contabilizar ? '1' : '0');
      if (b.tienda_url !== undefined) {
        const v = String(b.tienda_url || '').trim();
        if (v) { let u; try { u = new URL(v); } catch { throw new HttpError(400, 'La dirección de la tienda no es válida.'); } if (!/^https?:$/.test(u.protocol)) throw new HttpError(400, 'La dirección debe empezar por http:// o https://'); }
        estado('tienda_url', v);
      }
      if (b.tienda_token) ponerSecreto('tienda_token', String(b.tienda_token).trim().slice(0, 500));
      if (b.borrar_tienda_token) ponerSecreto('tienda_token', '');
      log('integraciones', `Ventas en línea actualizado${b.stripe_clave ? ' (nueva clave de Stripe)' : ''}`, ip, quien);
      return json(res, 200, { ok: true, aviso: b.stripe_clave && /^sk_/.test(String(b.stripe_clave)) ? 'Funciona, pero es una clave secreta con acceso TOTAL a su cuenta de Stripe. Le recomendamos cambiarla por una restringida de solo lectura.' : '' }), true;
    }
    if (p === '/api/ventas/sincronizar' && method === 'POST') {
      const [s, t] = await Promise.all([secreto('stripe_clave') ? sincronizarStripe('manual') : null, c.tienda_url ? sincronizarTienda() : null]);
      return json(res, 200, { stripe: s, tienda: t }), true;
    }
    return false;
  }

  return { rutas, periodicas: [{ cada: 30 * 60e3, primera: 5 * 60e3, fn: sincronizarStripe }, { cada: 15 * 60e3, primera: 2 * 60e3, fn: sincronizarTienda }], sincronizarStripe, sincronizarTienda };
};
