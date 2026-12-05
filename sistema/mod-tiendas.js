'use strict';
// Estadísticas de otras tiendas (Microsoft Store, Steam, App Store…) importadas desde sus informes CSV.
const TIENDAS = ['Microsoft Store', 'Steam', 'App Store', 'Epic Games Store', 'itch.io', 'Amazon Appstore', 'Huawei AppGallery', 'Otra'];

module.exports = function (ctx) {
  const { db, json, readBody, HttpError, exigir, tx, log } = ctx;
  db.exec(`CREATE TABLE IF NOT EXISTS tiendas_stats (tienda TEXT, juego_id INTEGER, fecha TEXT, pais TEXT, adquisiciones INTEGER, activos INTEGER,
    ingresos REAL, moneda TEXT, PRIMARY KEY (tienda, juego_id, fecha, pais))`);

  async function rutas({ req, res, url, p, method, yo, ip, quien }) {
    if (!p.startsWith('/api/tiendas')) return false;
    if (p === '/api/tiendas' && method === 'GET') {
      exigir(yo, 'juegos', 'ver');
      const dias = Math.min(800, Math.max(1, Number(url.searchParams.get('dias')) || 90));
      const desde = new Date(Date.now() - dias * 864e5).toISOString().slice(0, 10);
      const filas = db.prepare(`SELECT tienda, juego_id, fecha, SUM(adquisiciones) adquisiciones, SUM(activos) activos, moneda, SUM(ingresos) ingresos
        FROM tiendas_stats WHERE fecha >= ? GROUP BY tienda, juego_id, fecha, moneda ORDER BY fecha`).all(desde);
      const paises = db.prepare('SELECT tienda, pais, SUM(adquisiciones) adquisiciones FROM tiendas_stats WHERE fecha >= ? AND pais <> \'\' GROUP BY tienda, pais ORDER BY adquisiciones DESC LIMIT 30').all(desde);
      const play = db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'play_stats'").get()
        ? db.prepare('SELECT fecha, SUM(instalaciones) adquisiciones FROM play_stats WHERE fecha >= ? GROUP BY fecha').all(desde) : [];
      const ultimas = db.prepare('SELECT tienda, juego_id, MIN(fecha) desde, MAX(fecha) hasta, COUNT(*) n FROM tiendas_stats GROUP BY tienda, juego_id').all();
      return json(res, 200, { tiendas: TIENDAS, filas, paises, play, importaciones: ultimas }), true;
    }
    if (p === '/api/tiendas/importar' && method === 'POST') {
      exigir(yo, 'juegos', 'editar');
      const b = await readBody(req, 8 * 1024 * 1024);
      if (!TIENDAS.includes(b.tienda)) throw new HttpError(400, 'Elija la tienda.');
      const jid = b.juego_id ? Number(b.juego_id) : 0; // 0 = sin juego (NULL no sirve en la clave primaria)
      if (jid && !db.prepare('SELECT 1 FROM juegos WHERE id = ?').get(jid)) throw new HttpError(400, 'Juego no válido.');
      const filas = Array.isArray(b.filas) ? b.filas : [];
      if (!filas.length) throw new HttpError(400, 'No hay filas para importar.');
      if (filas.length > 100000) throw new HttpError(400, 'Demasiadas filas (máximo 100.000 por archivo).');
      // Se agrupan por fecha y país por si el informe trae varias filas del mismo día (por ejemplo, por dispositivo)
      const agr = {};
      for (const f of filas) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(f.fecha || '')) continue;
        const pais = String(f.pais || '').trim().slice(0, 40), mon = String(f.moneda || '').trim().toUpperCase().slice(0, 3);
        const k = `${f.fecha}|${pais}`;
        const a = (agr[k] ||= { fecha: f.fecha, pais, adquisiciones: 0, activos: 0, ingresos: 0, moneda: mon });
        a.adquisiciones += Math.max(0, Math.round(Number(f.adquisiciones) || 0));
        a.activos += Math.max(0, Math.round(Number(f.activos) || 0));
        a.ingresos += Number(f.ingresos) || 0;
        if (!a.moneda && mon) a.moneda = mon;
      }
      const lista = Object.values(agr);
      if (!lista.length) throw new HttpError(400, 'Ninguna fila tiene una fecha válida.');
      tx(() => {
        const up = db.prepare(`INSERT INTO tiendas_stats VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(tienda, juego_id, fecha, pais) DO UPDATE SET
          adquisiciones = excluded.adquisiciones, activos = excluded.activos, ingresos = excluded.ingresos, moneda = excluded.moneda`);
        for (const a of lista) up.run(b.tienda, jid, a.fecha, a.pais, a.adquisiciones, a.activos, Math.round(a.ingresos * 100) / 100, a.moneda);
      });
      log('crear', `Estadísticas de ${b.tienda}: ${lista.length} día(s)/país(es) importados`, ip, quien);
      return json(res, 200, { importadas: lista.length, desde: lista.map((x) => x.fecha).sort()[0], hasta: lista.map((x) => x.fecha).sort().pop() }), true;
    }
    return false;
  }
  return { rutas };
};
