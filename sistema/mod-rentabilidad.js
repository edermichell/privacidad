'use strict';
const { CAT, HONORARIOS } = require('./schema');
// Rentabilidad por juego: ingresos por fuente, costos directos, marketing y costo del personal
// repartido según las horas registradas. Reglas para no contar dos veces:
//  - Ingresos de Unity, Google Play y la tienda se toman de sus estadísticas (por juego); los movimientos
//    automáticos de esas fuentes (unity, googleplay, stripe) no se suman otra vez.
//  - Marketing se toma de las campañas; los gastos «5195 Publicidad y marketing» del Libro no se suman otra vez.
//  - Personal se toma de las nóminas liquidadas; los movimientos de nómina y prestaciones no se suman otra vez.
module.exports = function (ctx) {
  const { db, getConfig, estado, json, readBody, HttpError, exigir, log } = ctx;
  db.prepare("INSERT OR IGNORE INTO config (clave, valor) VALUES ('tienda_juego_id', '')").run();
  const existe = (t) => !!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(t);
  const aCOP = (v, m, trm) => (m === 'MXN' ? v : m === 'USD' && trm ? v * trm : 0); // a pesos mexicanos

  function meses(desde, hasta) {
    const out = []; let [y, m] = desde.split('-').map(Number); const [y2, m2] = hasta.split('-').map(Number);
    while (y < y2 || (y === y2 && m <= m2)) { out.push(`${y}-${String(m).padStart(2, '0')}`); m++; if (m > 12) { m = 1; y++; } if (out.length > 36) break; }
    return out;
  }

  function calcular(desde, hasta) {
    const cfg = getConfig(), trm = Number(cfg.trm) || 0;
    const ms = meses(desde, hasta);
    const ini = `${ms[0]}-01`, fin = `${ms[ms.length - 1]}-31`;
    const juegos = db.prepare('SELECT id, nombre, unity_game_id, paquete FROM juegos ORDER BY nombre').all();
    const fila = (id, nombre) => ({ id, nombre, ingresos: { manual: 0, unity: 0, play: 0, tienda: 0 }, costos: { directos: 0, marketing: 0, personal: 0 }, horas: 0 });
    const res = Object.fromEntries(juegos.map((j) => [j.id, fila(j.id, j.nombre)]));
    const general = fila(0, 'General / sin asignar');
    const de = (id) => (id && res[id]) || general;
    const avisos = [];

    // Ingresos y gastos del Libro con juego asignado
    for (const m of db.prepare(`SELECT tipo, categoria, juego_id, valor, origen FROM movimientos WHERE fecha BETWEEN ? AND ?
      AND COALESCE(origen, 'manual') NOT IN ('unity', 'googleplay', 'stripe', 'nomina', 'prestaciones')`).all(ini, fin)) {
      if (m.tipo === 'Ingreso') de(m.juego_id).ingresos.manual += m.valor;
      else if (!String(m.categoria).startsWith(CAT.marketing.slice(0, 4))) de(m.juego_id).costos.directos += m.valor;
    }
    // Unity Ads por Game ID
    if (existe('unity_stats')) {
      for (const u of db.prepare('SELECT game_id, SUM(ingresos) usd FROM unity_stats WHERE fecha BETWEEN ? AND ? GROUP BY game_id').all(ini, fin)) {
        const j = juegos.find((x) => String(x.unity_game_id || '').trim() === u.game_id);
        if (!j && u.usd > 0) avisos.push(`Unity: hay ingresos del Game ID ${u.game_id} que no está asignado a ningún juego (escríbalo en el Portafolio).`);
        de(j && j.id).ingresos.unity += u.usd * trm;
      }
    }
    // Google Play: ventas dentro de la app por paquete (montos brutos, antes de la comisión de Google)
    if (existe('play_ventas')) {
      for (const v of db.prepare('SELECT paquete, moneda, SUM(monto) t FROM play_ventas WHERE fecha BETWEEN ? AND ? GROUP BY paquete, moneda').all(ini, fin)) {
        const j = juegos.find((x) => String(x.paquete || '').trim() === v.paquete);
        de(j && j.id).ingresos.play += aCOP(v.t, v.moneda, trm);
      }
    }
    // Tienda del servidor (asignada a un juego)
    if (existe('tienda_ventas')) {
      const jt = Number(cfg.tienda_juego_id) || null;
      const t = db.prepare("SELECT moneda, SUM(precio * cantidad) t FROM tienda_ventas WHERE estado = 'pagada' AND substr(fecha, 1, 10) BETWEEN ? AND ? GROUP BY moneda").all(ini, fin);
      const total = t.reduce((a, x) => a + aCOP(x.t, x.moneda, trm), 0);
      if (total && !jt) avisos.push('La tienda del servidor tiene ventas pero no está asignada a un juego (elíjalo abajo).');
      de(jt).ingresos.tienda += total;
    }
    // Marketing: campañas que empezaron en el periodo
    for (const c of db.prepare('SELECT juego_id, COALESCE(gastado, 0) g FROM campanas WHERE fecha_inicio BETWEEN ? AND ?').all(ini, fin)) de(c.juego_id).costos.marketing += c.g;

    // Personal: costo de cada nómina liquidada repartido según las horas de ese mes
    let sinNomina = 0, sinHoras = 0;
    for (const mes of ms) {
      const pers = db.prepare('SELECT id FROM nomina_periodos WHERE periodo = ? OR periodo LIKE ?').all(mes, mes + '-Q%');
      const costos = {};
      for (const per of pers) for (const d of db.prepare('SELECT empleado_id, calculo FROM nomina_detalle WHERE periodo_id = ?').all(per.id)) costos[d.empleado_id] = (costos[d.empleado_id] || 0) + ((JSON.parse(d.calculo || '{}').costoTotal) || 0);
      if (!pers.length) sinNomina++;
      // Contratistas: su honorario mensual también es costo de personal
      for (const e of db.prepare("SELECT id, salario FROM empleados WHERE tipo_contrato = ? AND fecha_ingreso <= ? AND (fecha_retiro IS NULL OR fecha_retiro = '' OR fecha_retiro >= ?)").all(HONORARIOS, `${mes}-31`, `${mes}-01`)) costos[e.id] = e.salario || 0;
      const horas = db.prepare('SELECT empleado_id, juego_id, SUM(horas) h FROM horas WHERE fecha LIKE ? GROUP BY empleado_id, juego_id').all(mes + '-%');
      const totalEmp = {};
      for (const h of horas) totalEmp[h.empleado_id] = (totalEmp[h.empleado_id] || 0) + h.h;
      for (const h of horas) { de(h.juego_id).horas += h.h; if (costos[h.empleado_id]) de(h.juego_id).costos.personal += costos[h.empleado_id] * (h.h / totalEmp[h.empleado_id]); }
      for (const [emp, c] of Object.entries(costos)) if (!totalEmp[emp] && c) { general.costos.personal += c; sinHoras++; }
    }
    if (sinNomina) avisos.push(`${sinNomina} mes(es) del periodo no tienen nómina liquidada: el costo de personal de esos meses solo incluye contratistas.`);
    if (sinHoras) avisos.push('Algunas personas no registraron horas: su costo quedó en «General / sin asignar». Pídales que registren sus horas en «Mi portal».');

    const filas = [...Object.values(res), general].map((f) => {
      const ing = Object.values(f.ingresos).reduce((a, b) => a + b, 0), cos = Object.values(f.costos).reduce((a, b) => a + b, 0);
      return { ...f, totalIngresos: Math.round(ing), totalCostos: Math.round(cos), utilidad: Math.round(ing - cos), margen: ing ? (ing - cos) / ing : null, costoHora: f.horas ? f.costos.personal / f.horas : 0 };
    }).filter((f) => f.id !== 0 || f.totalIngresos || f.totalCostos || f.horas);
    return { desde: ms[0], hasta: ms[ms.length - 1], trm, filas, avisos, tienda_juego_id: Number(cfg.tienda_juego_id) || null };
  }

  async function rutas({ req, res, url, p, method, yo, ip, quien }) {
    if (!p.startsWith('/api/rentabilidad')) return false;
    if (p === '/api/rentabilidad' && method === 'GET') {
      exigir(yo, 'contabilidad', 'ver');
      const d = url.searchParams.get('desde') || '', h = url.searchParams.get('hasta') || '';
      if (!/^\d{4}-\d{2}$/.test(d) || !/^\d{4}-\d{2}$/.test(h) || h < d) throw new HttpError(400, 'Periodo no válido.');
      return json(res, 200, calcular(d, h)), true;
    }
    if (p === '/api/rentabilidad/config' && method === 'PUT') {
      exigir(yo, 'contabilidad', 'editar');
      const b = await readBody(req, 2000);
      const id = b.tienda_juego_id ? Number(b.tienda_juego_id) : '';
      if (id && !db.prepare('SELECT 1 FROM juegos WHERE id = ?').get(id)) throw new HttpError(400, 'Juego no válido.');
      estado('tienda_juego_id', String(id));
      log('configuracion', 'Tienda asignada a un juego para la rentabilidad', ip, quien);
      return json(res, 200, { ok: true }), true;
    }
    return false;
  }
  return { rutas, calcular };
};
