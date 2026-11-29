'use strict';
// Jugadores: Google Analytics 4 / Firebase (usuarios activos y retención) y estado del servidor multijugador.
const gplay = require('./googleplay');

const GA_URL = process.env.GOOGLE_ANALYTICS_URL || 'https://analyticsdata.googleapis.com';

module.exports = function (ctx) {
  const { db, getConfig, estado, secreto, ponerSecreto, json, readBody, HttpError, exigir, exigirAdmin, tx, log, ahora, hoy } = ctx;
  db.exec(`
    CREATE TABLE IF NOT EXISTS ga_diario (fecha TEXT PRIMARY KEY, activos INTEGER, nuevos INTEGER, sesiones INTEGER, duracion REAL);
    CREATE TABLE IF NOT EXISTS ga_retencion (cohorte TEXT PRIMARY KEY, d0 INTEGER, d1 INTEGER, d7 INTEGER);
    CREATE TABLE IF NOT EXISTS servidor_muestras (ts INTEGER PRIMARY KEY, en_linea INTEGER, datos TEXT);
  `);
  const ins = db.prepare('INSERT OR IGNORE INTO config (clave, valor) VALUES (?, ?)');
  ins.run('ga4_propiedad', ''); ins.run('servidor_url', '');

  const diaISO = (n) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);

  async function ga(cuenta, propiedad, cuerpo) {
    const token = await gplay.obtenerToken(cuenta);
    let r;
    try {
      r = await fetch(`${GA_URL}/v1beta/properties/${encodeURIComponent(propiedad)}:runReport`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo), signal: AbortSignal.timeout(30000) });
    } catch { throw new Error('No se pudo conectar con Google Analytics.'); }
    const d = await r.json().catch(() => ({}));
    if (r.status === 403 || r.status === 401) throw new Error('La cuenta de servicio no tiene acceso a la propiedad de Google Analytics. Agréguela como «Lector» en Analytics → Administrar → Gestión de acceso a la propiedad, y active la «Google Analytics Data API» en Google Cloud.');
    if (r.status === 404) throw new Error('No existe esa propiedad de Google Analytics. Revise el ID de propiedad (solo números).');
    if (!r.ok) throw new Error(`Google Analytics respondió: ${(d.error && d.error.message) || r.status}`);
    return d.rows || [];
  }

  let enCurso = null;
  async function sincronizarGA(origen = 'automática') {
    if (enCurso) return enCurso;
    enCurso = (async () => {
      const c = getConfig(), cuentaTxt = secreto('play_cuenta');
      if (!c.ga4_propiedad || !cuentaTxt) return { ok: false, error: 'Falta el ID de propiedad de Google Analytics o la cuenta de servicio de Google (se configura en la sección de Google Play).' };
      try {
        const cuenta = JSON.parse(cuentaTxt);
        const diario = await ga(cuenta, c.ga4_propiedad, {
          dateRanges: [{ startDate: '90daysAgo', endDate: 'yesterday' }], dimensions: [{ name: 'date' }],
          metrics: [{ name: 'activeUsers' }, { name: 'newUsers' }, { name: 'sessions' }, { name: 'averageSessionDuration' }], limit: 400,
        });
        // 12 cohortes diarias que ya cumplieron 7 días: personas que abrieron el juego por primera vez ese día
        const cohortes = Array.from({ length: 12 }, (_, i) => diaISO(8 + i)).map((f) => ({ name: `c${f.replace(/-/g, '')}`, dimension: 'firstSessionDate', dateRange: { startDate: f, endDate: f } }));
        const ret = await ga(cuenta, c.ga4_propiedad, {
          dimensions: [{ name: 'cohort' }, { name: 'cohortNthDay' }], metrics: [{ name: 'cohortActiveUsers' }],
          cohortSpec: { cohorts: cohortes, cohortsRange: { granularity: 'DAILY', startOffset: 0, endOffset: 7 } },
        });
        const porCohorte = {};
        for (const row of ret) {
          const [nom, nth] = row.dimensionValues.map((v) => v.value);
          const k = nom.replace(/^c(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3');
          const o = (porCohorte[k] ||= { d0: 0, d1: 0, d7: 0 });
          const v = Number(row.metricValues[0].value) || 0;
          if (Number(nth) === 0) o.d0 = v; else if (Number(nth) === 1) o.d1 = v; else if (Number(nth) === 7) o.d7 = v;
        }
        tx(() => {
          const up = db.prepare('INSERT INTO ga_diario VALUES (?, ?, ?, ?, ?) ON CONFLICT(fecha) DO UPDATE SET activos = excluded.activos, nuevos = excluded.nuevos, sesiones = excluded.sesiones, duracion = excluded.duracion');
          for (const row of diario) {
            const f = row.dimensionValues[0].value.replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3');
            const [a, n, s, d] = row.metricValues.map((m) => Number(m.value) || 0);
            up.run(f, a, n, s, Math.round(d * 10) / 10);
          }
          const upR = db.prepare('INSERT INTO ga_retencion VALUES (?, ?, ?, ?) ON CONFLICT(cohorte) DO UPDATE SET d0 = excluded.d0, d1 = excluded.d1, d7 = excluded.d7');
          for (const [k, o] of Object.entries(porCohorte)) if (o.d0) upR.run(k, o.d0, o.d1, o.d7);
        });
        estado('ga_ultima_sync', ahora()); estado('ga_error', '');
        return { ok: true, dias: diario.length, cohortes: Object.keys(porCohorte).length };
      } catch (e) {
        estado('ga_error', `${ahora()} · ${e.message}`);
        if (ctx.alertar) ctx.alertar('errores', `ga-error:${hoy()}`, `⚠️ Google Analytics no se pudo sincronizar: ${e.message}`);
        return { ok: false, error: e.message };
      }
    })();
    try { return await enCurso; } finally { enCurso = null; }
  }

  // Servidor multijugador: GET a la URL configurada; se guardan los campos numéricos de la respuesta JSON.
  async function sondearServidor() {
    const url = getConfig().servidor_url;
    if (!url) return { ok: false, error: 'Sin configurar' };
    const token = secreto('servidor_token');
    let datos = null, error = '';
    try {
      const r = await fetch(url, { headers: { Accept: 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, signal: AbortSignal.timeout(10000) });
      if (r.status === 401 || r.status === 403) error = 'El servidor rechazó la clave (token).';
      else if (!r.ok) error = `El servidor respondió con error ${r.status}.`;
      else {
        const j = await r.json().catch(() => null);
        if (!j || typeof j !== 'object') error = 'El servidor no respondió en formato JSON.';
        else {
          datos = {};
          for (const [k, v] of Object.entries(j).slice(0, 30)) if (typeof v === 'number' && Number.isFinite(v) && /^[A-Za-z0-9_]{1,40}$/.test(k)) datos[k] = v;
        }
      }
    } catch (e) { error = e.name === 'TimeoutError' ? 'El servidor no respondió en 10 segundos.' : 'No se pudo conectar con el servidor del juego.'; }
    const ts = Date.now();
    db.prepare('INSERT OR REPLACE INTO servidor_muestras VALUES (?, ?, ?)').run(ts, datos ? 1 : 0, JSON.stringify(datos || {}));
    db.prepare('DELETE FROM servidor_muestras WHERE ts < ?').run(ts - 30 * 864e5);
    estado('servidor_error', error ? `${ahora()} · ${error}` : '');
    // Aviso si el servidor lleva caído 3 revisiones seguidas (unos 15 minutos)
    const ult = db.prepare('SELECT en_linea FROM servidor_muestras ORDER BY ts DESC LIMIT 3').all();
    if (ult.length === 3 && ult.every((x) => !x.en_linea) && ctx.alertar) ctx.alertar('errores', `servidor-caido:${new Date().toISOString().slice(0, 13)}`, `🔴 El servidor multijugador no responde desde hace unos 15 minutos: ${error}`);
    return { ok: !error, error, datos };
  }

  async function rutas({ req, res, url, p, method, yo, ip, quien }) {
    if (!p.startsWith('/api/analitica')) return false;
    if (p === '/api/analitica' && method === 'GET') {
      exigir(yo, 'juegos', 'ver');
      const c = getConfig();
      const muestras = db.prepare('SELECT ts, en_linea, datos FROM servidor_muestras WHERE ts >= ? ORDER BY ts').all(Date.now() - 48 * 3600e3).map((m) => ({ ...m, datos: JSON.parse(m.datos || '{}') }));
      return json(res, 200, {
        ga: { configurado: !!(c.ga4_propiedad && secreto('play_cuenta')), ultima_sync: c.ga_ultima_sync || '', error: c.ga_error || '',
          diario: db.prepare('SELECT * FROM ga_diario ORDER BY fecha').all(), retencion: db.prepare('SELECT * FROM ga_retencion ORDER BY cohorte').all() },
        servidor: { configurado: !!c.servidor_url, error: c.servidor_error || '', muestras },
      }), true;
    }
    exigirAdmin(yo);
    if (p === '/api/analitica/config' && method === 'GET') {
      const c = getConfig();
      return json(res, 200, { ga4_propiedad: c.ga4_propiedad, servidor_url: c.servidor_url, token_guardado: !!secreto('servidor_token'), cuenta_google: !!secreto('play_cuenta') }), true;
    }
    if (p === '/api/analitica/config' && method === 'PUT') {
      const b = await readBody(req, 5000);
      if (b.ga4_propiedad !== undefined) {
        const v = String(b.ga4_propiedad || '').trim().replace(/^properties\//, '');
        if (v && !/^\d{5,15}$/.test(v)) throw new HttpError(400, 'El ID de propiedad de Google Analytics son solo números (por ejemplo 412345678).');
        estado('ga4_propiedad', v);
      }
      if (b.servidor_url !== undefined) {
        const v = String(b.servidor_url || '').trim();
        if (v) { let u; try { u = new URL(v); } catch { throw new HttpError(400, 'La dirección del servidor no es válida.'); } if (!/^https?:$/.test(u.protocol)) throw new HttpError(400, 'La dirección debe empezar por http:// o https://'); }
        estado('servidor_url', v);
      }
      if (b.servidor_token) ponerSecreto('servidor_token', String(b.servidor_token).trim().slice(0, 500));
      if (b.borrar_token) ponerSecreto('servidor_token', '');
      log('integraciones', 'Analítica de jugadores / servidor actualizado', ip, quien);
      return json(res, 200, { ok: true }), true;
    }
    if (p === '/api/analitica/sincronizar' && method === 'POST') {
      const [g, sv] = await Promise.all([getConfig().ga4_propiedad ? sincronizarGA('manual') : null, getConfig().servidor_url ? sondearServidor() : null]);
      return json(res, 200, { ga: g, servidor: sv }), true;
    }
    return false;
  }

  return { rutas, periodicas: [{ cada: 3 * 3600e3, primera: 4 * 60e3, fn: sincronizarGA }, { cada: 5 * 60e3, primera: 30e3, fn: sondearServidor }], sincronizarGA, sondearServidor };
};
