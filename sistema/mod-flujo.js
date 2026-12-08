'use strict';
const { HONORARIOS } = require('./schema');
// Flujo de caja proyectado: parte del saldo real en bancos y suma lo que se sabe que va a entrar y salir.
module.exports = function (ctx) {
  const { db, getConfig, estado, json, readBody, HttpError, exigir, log, hoy } = ctx;
  const sumarDias = (iso, n) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const efectoCaja = (m) => (Number(m.valor) || 0) + (Number(m.iva) || 0) - (Number(m.retencion) || 0);

  function proyectar(semanas = 13, estimados = true) {
    const c = getConfig(), h = hoy();
    const fechaSaldo = c.caja_saldo_fecha || '';
    // Saldo de hoy = saldo informado + movimientos del Libro desde esa fecha
    let saldo = Number(c.caja_saldo) || 0;
    if (fechaSaldo) for (const m of db.prepare('SELECT tipo, valor, iva, retencion FROM movimientos WHERE fecha > ? AND fecha <= ?').all(fechaSaldo, h)) saldo += (m.tipo === 'Ingreso' ? 1 : -1) * efectoCaja(m);
    const fin = sumarDias(h, semanas * 7 - 1);
    const items = [];
    const add = (fecha, tipo, concepto, valor, clase, origen) => { if (valor > 0) items.push({ fecha: fecha < h ? h : fecha, vencido: fecha < h, tipo, concepto, valor: Math.round(valor), clase, origen }); };

    for (const f of db.prepare("SELECT f.*, t.nombre cli FROM facturas f LEFT JOIN terceros t ON t.id = f.tercero_id WHERE f.estado = 'Pendiente'").all()) {
      add(f.vencimiento || sumarDias(f.fecha, 30), 'entrada', `Cobro ${f.numero} — ${f.cli || 'cliente'}`, f.total, 'seguro', 'facturas');
    }
    for (const x of db.prepare("SELECT c.*, t.nombre prov FROM cuentas_pagar c LEFT JOIN terceros t ON t.id = c.tercero_id WHERE c.estado = 'Pendiente'").all()) {
      add(x.vencimiento || x.fecha, 'salida', `${x.concepto} — ${x.prov || 'proveedor'}`, x.total, 'seguro', 'cuentas_pagar');
    }
    for (const x of db.prepare("SELECT p.*, e.nombres FROM prestaciones p LEFT JOIN empleados e ON e.id = p.empleado_id WHERE p.estado = 'Pendiente'").all()) {
      add(x.fecha, 'salida', `${x.tipo} ${x.periodo} — ${x.nombres || ''}`, x.valor, 'seguro', 'prestaciones');
    }
    // Nómina: la última liquidada (o la suma de salarios si no hay ninguna)
    // Totales del último mes con nómina (suma de sus quincenas si se paga quincenal)
    const ultMes = db.prepare('SELECT substr(periodo, 1, 7) mes FROM nomina_periodos ORDER BY periodo DESC LIMIT 1').get();
    const pers = ultMes ? db.prepare('SELECT * FROM nomina_periodos WHERE periodo LIKE ?').all(ultMes.mes + '%') : [];
    const ult = pers.length ? pers[0] : null;
    const t = ult ? pers.reduce((a, x) => { const tt = JSON.parse(x.totales || '{}'); for (const k of ['neto', 'pila', 'isrRetenido', 'isn']) a[k] = (a[k] || 0) + (tt[k] || 0); return a; }, {}) : null;
    const quincenal = c.periodicidad_nomina === 'Quincenal';
    const netoMes = t && t.neto ? t.neto : db.prepare("SELECT COALESCE(SUM(salario), 0) s FROM empleados WHERE estado <> 'Retirado' AND COALESCE(tipo_contrato, '') <> ?").get(HONORARIOS).s * 0.92;
    const pilaMes = t && t.pila ? t.pila : netoMes * 0.30;        // cuotas IMSS + INFONAVIT
    const isrMes = t && t.isrRetenido !== undefined ? t.isrRetenido : netoMes * 0.10;
    const isnMes = t && t.isn !== undefined ? t.isn : netoMes * 0.03;
    const honorarios = db.prepare("SELECT COALESCE(SUM(salario), 0) s FROM empleados WHERE estado <> 'Retirado' AND tipo_contrato = ?").get(HONORARIOS).s;
    // Mes por mes dentro del horizonte
    for (let d = new Date(h.slice(0, 7) + '-01T00:00:00Z'); d.toISOString().slice(0, 10) <= fin; d.setUTCMonth(d.getUTCMonth() + 1)) {
      const mes = d.toISOString().slice(0, 7);
      const ultimo = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).toISOString().slice(0, 10);
      const pagada = (per) => db.prepare("SELECT 1 FROM nomina_periodos WHERE periodo = ? AND estado = 'Pagada'").get(per);
      const yaPagada = pagada(mes) || (pagada(`${mes}-Q1`) && pagada(`${mes}-Q2`));
      if (!yaPagada && ultimo >= h) {
        if (quincenal) {
          if (!pagada(`${mes}-Q1`)) add(`${mes}-15`, 'salida', `Nómina 1.ª quincena ${mes} (neto)`, netoMes / 2, ult ? 'seguro' : 'estimado', 'nomina');
          if (!pagada(`${mes}-Q2`)) add(ultimo, 'salida', `Nómina 2.ª quincena ${mes} (neto)`, netoMes / 2, ult ? 'seguro' : 'estimado', 'nomina');
        } else add(ultimo, 'salida', `Nómina ${mes} (neto)`, netoMes, ult ? 'seguro' : 'estimado', 'nomina');
        // Se enteran a más tardar el día 17 del mes siguiente
        const dia17 = sumarDias(ultimo, 17);
        add(dia17, 'salida', `Cuotas IMSS e INFONAVIT ${mes}`, pilaMes, ult ? 'seguro' : 'estimado', 'nomina');
        add(dia17, 'salida', `ISR retenido por salarios ${mes} (SAT)`, isrMes, ult ? 'seguro' : 'estimado', 'nomina');
        add(dia17, 'salida', `Impuesto sobre nómina ${mes} (estatal)`, isnMes, ult ? 'seguro' : 'estimado', 'nomina');
      }
      if (honorarios && ultimo >= h) add(ultimo, 'salida', `Honorarios contratistas ${mes}`, honorarios, 'estimado', 'nomina');
    }
    // Estimados por promedio de los últimos 3 meses cerrados
    const prom = { ingresos: 0, gastos: 0 };
    if (estimados) {
      const d3 = new Date(h.slice(0, 7) + '-01T00:00:00Z'); d3.setUTCMonth(d3.getUTCMonth() - 3);
      const desde = d3.toISOString().slice(0, 10), hasta = sumarDias(h.slice(0, 7) + '-01', -1);
      const r = db.prepare(`SELECT
        COALESCE(SUM(CASE WHEN tipo = 'Ingreso' AND COALESCE(origen, 'manual') IN ('unity', 'googleplay', 'stripe') THEN valor END), 0) ing,
        COALESCE(SUM(CASE WHEN tipo = 'Gasto' AND COALESCE(origen, 'manual') NOT IN ('nomina', 'prestaciones', 'cuentas_pagar') THEN valor + COALESCE(iva, 0) - COALESCE(retencion, 0) END), 0) gas
        FROM movimientos WHERE fecha BETWEEN ? AND ?`).get(desde, hasta);
      prom.ingresos = r.ing / 3; prom.gastos = r.gas / 3;
      // Las tiendas pagan el mes anterior a mediados del siguiente; los gastos se reparten por semana
      for (let d = new Date(h.slice(0, 7) + '-01T00:00:00Z'); d.toISOString().slice(0, 10) <= fin; d.setUTCMonth(d.getUTCMonth() + 1)) {
        const mes = d.toISOString().slice(0, 7);
        add(`${mes}-15`, 'entrada', `Plataformas (Unity, Google Play, Stripe) — promedio`, prom.ingresos, 'estimado', 'estimado');
      }
      for (let i = 0; i < semanas; i++) add(sumarDias(h, i * 7 + 3), 'salida', 'Gastos habituales — promedio semanal', (prom.gastos * 12) / 52, 'estimado', 'estimado');
    }
    // Semanas
    const filas = [];
    let s = saldo, primeraNegativa = null;
    for (let i = 0; i < semanas; i++) {
      const ini = sumarDias(h, i * 7), fi = sumarDias(h, i * 7 + 6);
      const its = items.filter((x) => x.fecha >= ini && x.fecha <= fi).sort((a, b) => a.fecha.localeCompare(b.fecha));
      const ent = its.filter((x) => x.tipo === 'entrada').reduce((a, x) => a + x.valor, 0), sal = its.filter((x) => x.tipo === 'salida').reduce((a, x) => a + x.valor, 0);
      const inicial = s; s += ent - sal;
      if (s < 0 && !primeraNegativa) primeraNegativa = ini;
      filas.push({ desde: ini, hasta: fi, inicial: Math.round(inicial), entradas: Math.round(ent), salidas: Math.round(sal), final: Math.round(s), items: its });
    }
    return { saldoHoy: Math.round(saldo), saldoInformado: Number(c.caja_saldo) || 0, fechaSaldo, semanas: filas, primeraNegativa, minimo: Math.min(...filas.map((f) => f.final)), promedios: prom, estimados,
      vencidos: items.filter((x) => x.vencido) };
  }

  async function rutas({ req, res, url, p, method, yo, ip, quien }) {
    if (!p.startsWith('/api/flujo')) return false;
    if (p === '/api/flujo' && method === 'GET') {
      exigir(yo, 'contabilidad', 'ver');
      const sem = Math.min(26, Math.max(4, Number(url.searchParams.get('semanas')) || 13));
      return json(res, 200, proyectar(sem, url.searchParams.get('estimados') !== '0')), true;
    }
    if (p === '/api/flujo/saldo' && method === 'PUT') {
      exigir(yo, 'contabilidad', 'editar');
      const b = await readBody(req, 2000);
      const txt = String(b.saldo ?? '').trim();
      const v = Number(txt);
      if (!txt || !Number.isFinite(v)) throw new HttpError(400, 'Escriba el saldo como número, sin puntos ni signos (por ejemplo 12500000).');
      estado('caja_saldo', String(Math.round(v))); estado('caja_saldo_fecha', hoy());
      log('editar', 'Saldo en bancos actualizado para el flujo de caja', ip, quien);
      return json(res, 200, { ok: true }), true;
    }
    return false;
  }
  return { rutas, proyectar };
};
