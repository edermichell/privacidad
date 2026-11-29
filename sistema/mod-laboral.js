'use strict';
// Vacaciones, prima, cesantías, intereses y liquidación final.
const L = require('./laboral');

module.exports = function (ctx) {
  const { db, getConfig, json, readBody, HttpError, exigir, tx, insertar, actualizar, obtener, log, hoy } = ctx;
  const sabado = () => getConfig().sabado_habil === '1';
  const nombre = (e) => (e ? `${e.nombres} ${e.apellidos}` : '');

  // Días de vacaciones ya tomados (aprobados o disfrutados)
  const usados = (empId, excluir = 0) => db.prepare("SELECT COALESCE(SUM(dias_habiles), 0) n FROM vacaciones WHERE empleado_id = ? AND estado IN ('Aprobada', 'Disfrutada') AND id <> ?").get(empId, excluir).n;
  const saldo = (emp) => L.saldoVacaciones(emp, usados(emp.id), hoy());

  // Reglas de negocio de los registros genéricos
  ctx.HOOKS.vacaciones = {
    before(data, previo) {
      const m = { ...(previo || {}), ...data };
      if (m.desde && m.hasta && m.hasta < m.desde) throw new HttpError(400, 'La fecha final no puede ser anterior a la inicial.');
      data.dias_habiles = L.diasHabiles(m.desde, m.hasta, sabado());
      if (!data.dias_habiles && m.tipo !== 'Compensadas en dinero') throw new HttpError(400, 'Ese rango no tiene días hábiles (solo domingos o festivos).');
    },
  };
  ctx.HOOKS.prestaciones = {
    before(data, previo) { const m = { ...(previo || {}), ...data }; if (m.estado === 'Pagada' && !m.fecha_pago) data.fecha_pago = hoy(); },
    after(id) {
      const p = obtener('prestaciones', id);
      ctx.vincularMovimiento('prestaciones', p, p.estado === 'Pagada', () => ({
        fecha: p.fecha_pago || hoy(), tipo: 'Gasto', categoria: '5105 Gastos de personal (nómina)',
        descripcion: `${p.tipo} ${p.periodo} — ${nombre(obtener('empleados', p.empleado_id))}`.slice(0, 300),
        valor: p.valor, medio_pago: 'Transferencia', comprobante: `PRE-${p.id}`, origen: 'prestaciones',
      }));
    },
    remove(row) { if (row.movimiento_id) db.prepare('DELETE FROM movimientos WHERE id = ?').run(row.movimiento_id); },
  };

  function guardarPrestacion(tipo, periodo, emp, fecha, valor, detalle) {
    if (valor <= 0) return 0;
    const ex = db.prepare('SELECT * FROM prestaciones WHERE tipo = ? AND periodo = ? AND empleado_id = ?').get(tipo, periodo, emp.id);
    if (ex && ex.estado !== 'Pendiente') return 0;
    const datos = { tipo, periodo, empleado_id: emp.id, fecha, valor, estado: 'Pendiente', detalle: JSON.stringify(detalle) };
    if (ex) actualizar('prestaciones', ex.id, datos); else insertar('prestaciones', datos);
    return 1;
  }
  const empleadosNomina = () => db.prepare("SELECT * FROM empleados WHERE COALESCE(tipo_contrato, '') <> 'Prestación de servicios'").all();

  async function rutas({ req, res, url, p, method, yo, ip, quien }) {
    if (!p.startsWith('/api/laboral/')) return false;

    if (p === '/api/laboral/saldos' && method === 'GET') {
      exigir(yo, 'empleados', 'ver');
      const out = db.prepare("SELECT * FROM empleados WHERE estado <> 'Retirado' AND fecha_ingreso IS NOT NULL ORDER BY nombres").all()
        .filter((e) => e.tipo_contrato !== 'Prestación de servicios')
        .map((e) => ({ empleado_id: e.id, nombre: nombre(e), ingreso: e.fecha_ingreso, ...saldo(e),
          solicitudes: db.prepare("SELECT COUNT(*) n FROM vacaciones WHERE empleado_id = ? AND estado = 'Solicitada'").get(e.id).n }));
      return json(res, 200, { sabadoHabil: sabado(), saldos: out }), true;
    }

    if (p === '/api/laboral/dias-habiles' && method === 'GET') {
      const d = url.searchParams.get('desde'), h = url.searchParams.get('hasta');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d || '') || !/^\d{4}-\d{2}-\d{2}$/.test(h || '')) throw new HttpError(400, 'Fechas no válidas.');
      if (Number(h.slice(0, 4)) - Number(d.slice(0, 4)) > 2) throw new HttpError(400, 'Rango demasiado largo.');
      const festivos = [...L.festivos(Number(d.slice(0, 4))), ...L.festivos(Number(h.slice(0, 4)))].filter((f) => f >= d && f <= h);
      return json(res, 200, { dias: L.diasHabiles(d, h, sabado()), festivos: [...new Set(festivos)].sort() }), true;
    }

    if (p === '/api/laboral/generar' && method === 'POST') {
      exigir(yo, 'nomina', 'editar');
      const b = await readBody(req, 5000);
      const anio = Number(b.anio), cfg = getConfig();
      if (!(anio >= 2000 && anio <= 2100)) throw new HttpError(400, 'Año no válido.');
      let n = 0;
      tx(() => {
        for (const e of empleadosNomina()) {
          if (b.tipo === 'prima') {
            const sem = Number(b.semestre) === 2 ? 2 : 1;
            const c = L.prima(e, cfg, anio, sem);
            if (c.dias > 0) n += guardarPrestacion('Prima de servicios', `${anio}-S${sem}`, e, sem === 1 ? `${anio}-06-30` : `${anio}-12-20`, c.valor, c);
          } else if (b.tipo === 'cesantias') {
            const c = L.cesantias(e, cfg, anio);
            if (c.dias > 0) {
              n += guardarPrestacion('Cesantías', String(anio), e, `${anio + 1}-02-14`, c.cesantias, c);
              n += guardarPrestacion('Intereses sobre cesantías', String(anio), e, `${anio + 1}-01-31`, c.intereses, c);
            }
          } else throw new HttpError(400, 'Tipo no válido.');
        }
      });
      log('nomina', `Generadas ${n} prestaciones (${b.tipo} ${anio}${b.semestre ? ' S' + b.semestre : ''})`, ip, quien);
      return json(res, 200, { creadas: n }), true;
    }

    if (p === '/api/laboral/liquidacion') {
      const b = method === 'GET' ? Object.fromEntries(url.searchParams) : await readBody(req, 5000);
      exigir(yo, 'nomina', method === 'GET' ? 'ver' : 'editar');
      const emp = obtener('empleados', Number(b.empleado_id));
      if (!emp) throw new HttpError(404, 'Empleado no encontrado.');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(b.fecha || '')) throw new HttpError(400, 'Indique la fecha de retiro.');
      if (emp.fecha_ingreso && b.fecha < emp.fecha_ingreso) throw new HttpError(400, 'La fecha de retiro es anterior al ingreso.');
      if (!L.MOTIVOS.includes(b.motivo)) throw new HttpError(400, 'Motivo no válido.');
      const liq = L.liquidacion(emp, getConfig(), { fechaRetiro: b.fecha, motivo: b.motivo, fechaFinContrato: b.fecha_fin || null, vacacionesUsadas: usados(emp.id) });
      if (method === 'GET') return json(res, 200, { empleado: { id: emp.id, nombre: nombre(emp), documento: emp.documento, tipo_doc: emp.tipo_doc, cargo: emp.cargo, ingreso: emp.fecha_ingreso, tipo_contrato: emp.tipo_contrato }, motivos: L.MOTIVOS, ...liq }), true;
      if (method === 'POST') {
        tx(() => {
          guardarPrestacion('Liquidación final', b.fecha, emp, b.fecha, liq.total, liq);
          if (b.retirar) actualizar('empleados', emp.id, { fecha_retiro: b.fecha, estado: 'Retirado' });
        });
        log('nomina', `Liquidación final de ${nombre(emp)} (${b.motivo})`, ip, quien);
        return json(res, 200, { ok: true, total: liq.total }), true;
      }
    }
    return false;
  }

  return { rutas, saldo, usados };
};
