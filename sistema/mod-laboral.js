'use strict';
// Vacaciones, aguinaldo, prima vacacional, PTU, finiquito y liquidación (México).
const L = require('./laboral');
const { CAT, HONORARIOS } = require('./schema');

module.exports = function (ctx) {
  const { db, getConfig, json, readBody, HttpError, exigir, tx, insertar, actualizar, obtener, log, hoy } = ctx;
  const sabado = () => getConfig().sabado_habil === '1';
  const nombre = (e) => (e ? `${e.nombres} ${e.apellidos}` : '');

  const usados = (empId, excluir = 0) => db.prepare("SELECT COALESCE(SUM(dias_habiles), 0) n FROM vacaciones WHERE empleado_id = ? AND estado IN ('Aprobada', 'Disfrutada') AND id <> ?").get(empId, excluir).n;
  const saldo = (emp) => L.saldoVacaciones(emp, usados(emp.id), hoy());

  function guardarPrestacion(tipo, periodo, emp, fecha, valor, detalle) {
    if (valor <= 0) return 0;
    const ex = db.prepare('SELECT * FROM prestaciones WHERE tipo = ? AND periodo = ? AND empleado_id = ?').get(tipo, periodo, emp.id);
    if (ex && ex.estado !== 'Pendiente') return 0;
    const datos = { tipo, periodo, empleado_id: emp.id, fecha, valor, estado: 'Pendiente', detalle: JSON.stringify(detalle) };
    if (ex) actualizar('prestaciones', ex.id, datos); else insertar('prestaciones', datos);
    return 1;
  }

  ctx.HOOKS.vacaciones = {
    before(data, previo) {
      const m = { ...(previo || {}), ...data };
      if (m.desde && m.hasta && m.hasta < m.desde) throw new HttpError(400, 'La fecha final no puede ser anterior a la inicial.');
      data.dias_habiles = L.diasHabiles(m.desde, m.hasta, sabado());
      if (!data.dias_habiles && m.tipo !== 'Pagadas en finiquito') throw new HttpError(400, 'Ese rango no tiene días laborables (solo domingos o festivos).');
    },
    // Al aprobar vacaciones se genera la prima vacacional (25 %) pendiente de pago
    after(id) {
      const v = obtener('vacaciones', id);
      const e = v && obtener('empleados', v.empleado_id);
      if (!e || v.tipo !== 'Disfrute') return;
      const periodo = `Vacaciones del ${v.desde}`;
      if (['Aprobada', 'Disfrutada'].includes(v.estado)) {
        const pv = L.primaVacacional(e, getConfig(), v.dias_habiles);
        guardarPrestacion('Prima vacacional', periodo, e, v.desde, pv.valor, pv);
      } else db.prepare("DELETE FROM prestaciones WHERE tipo = 'Prima vacacional' AND periodo = ? AND empleado_id = ? AND estado = 'Pendiente'").run(periodo, e.id);
    },
  };
  ctx.HOOKS.prestaciones = {
    before(data, previo) { const m = { ...(previo || {}), ...data }; if (m.estado === 'Pagada' && !m.fecha_pago) data.fecha_pago = hoy(); },
    after(id) {
      const p = obtener('prestaciones', id);
      ctx.vincularMovimiento('prestaciones', p, p.estado === 'Pagada', () => ({
        fecha: p.fecha_pago || hoy(), tipo: 'Gasto', categoria: CAT.sueldos,
        descripcion: `${p.tipo} ${p.periodo} — ${nombre(obtener('empleados', p.empleado_id))}`.slice(0, 300),
        valor: p.valor, medio_pago: 'Transferencia', comprobante: `PRE-${p.id}`, origen: 'prestaciones',
      }));
    },
    remove(row) { if (row.movimiento_id) db.prepare('DELETE FROM movimientos WHERE id = ?').run(row.movimiento_id); },
  };

  const empleadosNomina = () => db.prepare('SELECT * FROM empleados WHERE COALESCE(tipo_contrato, \'\') NOT IN (?, ?)').all(HONORARIOS, 'Asimilados a salarios');

  async function rutas({ req, res, url, p, method, yo, ip, quien }) {
    if (!p.startsWith('/api/laboral/')) return false;

    if (p === '/api/laboral/saldos' && method === 'GET') {
      exigir(yo, 'empleados', 'ver');
      const out = empleadosNomina().filter((e) => e.estado !== 'Retirado' && e.fecha_ingreso)
        .map((e) => ({ empleado_id: e.id, nombre: nombre(e), ingreso: e.fecha_ingreso, ...saldo(e),
          solicitudes: db.prepare("SELECT COUNT(*) n FROM vacaciones WHERE empleado_id = ? AND estado = 'Solicitada'").get(e.id).n }))
        .sort((a, b) => a.nombre.localeCompare(b.nombre));
      return json(res, 200, { sabadoHabil: sabado(), saldos: out }), true;
    }

    if (p === '/api/laboral/dias-habiles' && method === 'GET') {
      const d = url.searchParams.get('desde'), h = url.searchParams.get('hasta');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d || '') || !/^\d{4}-\d{2}-\d{2}$/.test(h || '')) throw new HttpError(400, 'Fechas no válidas.');
      if (Number(h.slice(0, 4)) - Number(d.slice(0, 4)) > 2) throw new HttpError(400, 'Rango demasiado largo.');
      const festivos = [...L.festivos(Number(d.slice(0, 4))), ...L.festivos(Number(h.slice(0, 4)))].filter((f) => f >= d && f <= h);
      return json(res, 200, { dias: L.diasHabiles(d, h, sabado()), festivos: [...new Set(festivos)].sort() }), true;
    }

    // Aguinaldo del año para toda la nómina
    if (p === '/api/laboral/generar' && method === 'POST') {
      exigir(yo, 'nomina', 'editar');
      const b = await readBody(req, 5000);
      const anio = Number(b.anio), cfg = getConfig();
      if (!(anio >= 2000 && anio <= 2100)) throw new HttpError(400, 'Año no válido.');
      if (b.tipo !== 'aguinaldo') throw new HttpError(400, 'Tipo no válido.');
      let n = 0;
      tx(() => { for (const e of empleadosNomina()) { const a = L.aguinaldo(e, cfg, anio); if (a.diasTrabajados > 0) n += guardarPrestacion('Aguinaldo', String(anio), e, `${anio}-12-20`, a.valor, a); } });
      log('nomina', `Aguinaldo ${anio}: ${n} registro(s)`, ip, quien);
      return json(res, 200, { creadas: n }), true;
    }

    // PTU: vista previa (GET) y registro (POST)
    if (p === '/api/laboral/ptu') {
      const b = method === 'GET' ? Object.fromEntries(url.searchParams) : await readBody(req, 5000);
      exigir(yo, 'nomina', method === 'GET' ? 'ver' : 'editar');
      const anio = Number(b.anio), utilidad = Number(b.utilidad);
      if (!(anio >= 2000 && anio <= 2100) || !(utilidad >= 0)) throw new HttpError(400, 'Indique el año y la renta gravable (utilidad fiscal) del ejercicio.');
      const emps = db.prepare('SELECT * FROM empleados WHERE COALESCE(tipo_contrato, \'\') NOT IN (?, ?) AND fecha_ingreso <= ? AND (fecha_retiro IS NULL OR fecha_retiro = \'\' OR fecha_retiro >= ?)')
        .all(HONORARIOS, 'Asimilados a salarios', `${anio}-12-31`, `${anio}-01-01`);
      const r = L.ptu(emps, utilidad, anio);
      if (method === 'GET') return json(res, 200, r), true;
      let n = 0;
      tx(() => { for (const x of r.trabajadores) n += guardarPrestacion('PTU', String(anio), obtener('empleados', x.id), `${anio + 1}-05-30`, x.valor, { ...x, utilidad, total: r.total }); });
      log('nomina', `PTU ${anio}: ${n} registro(s), total ${r.repartido}`, ip, quien);
      return json(res, 200, { creadas: n, repartido: r.repartido }), true;
    }

    if (p === '/api/laboral/liquidacion') {
      const b = method === 'GET' ? Object.fromEntries(url.searchParams) : await readBody(req, 5000);
      exigir(yo, 'nomina', method === 'GET' ? 'ver' : 'editar');
      const emp = obtener('empleados', Number(b.empleado_id));
      if (!emp) throw new HttpError(404, 'Empleado no encontrado.');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(b.fecha || '')) throw new HttpError(400, 'Indique la fecha de baja.');
      if (emp.fecha_ingreso && b.fecha < emp.fecha_ingreso) throw new HttpError(400, 'La fecha de baja es anterior al ingreso.');
      if (!L.MOTIVOS.includes(b.motivo)) throw new HttpError(400, 'Motivo no válido.');
      const liq = L.liquidacion(emp, getConfig(), { fechaRetiro: b.fecha, motivo: b.motivo, vacacionesUsadas: usados(emp.id) });
      const tipo = b.motivo === 'Despido injustificado' ? 'Liquidación' : 'Finiquito';
      if (method === 'GET') return json(res, 200, { tipo, empleado: { id: emp.id, nombre: nombre(emp), curp: emp.documento, rfc: emp.rfc, nss: emp.nss, cargo: emp.cargo, ingreso: emp.fecha_ingreso, tipo_contrato: emp.tipo_contrato }, motivos: L.MOTIVOS, ...liq }), true;
      if (method === 'POST') {
        tx(() => {
          guardarPrestacion(tipo, b.fecha, emp, b.fecha, liq.total, liq);
          if (b.retirar) actualizar('empleados', emp.id, { fecha_retiro: b.fecha, estado: 'Retirado' });
        });
        log('nomina', `${tipo} de ${nombre(emp)} (${b.motivo})`, ip, quien);
        return json(res, 200, { ok: true, total: liq.total }), true;
      }
    }
    return false;
  }

  return { rutas, saldo, usados };
};
