'use strict';
// Activos fijos con depreciación fiscal (arts. 31 a 36 LISR) y reembolsos de gastos a trabajadores.
// Depreciación: monto original de la inversión (MOI) × tasa anual ÷ 12 por cada mes completo de uso,
// desde el mes siguiente a la adquisición. Automóviles: MOI deducible hasta $175,000 (art. 36 fr. II).
// Al darse de baja, lo que falte por deducir se deduce en ese mes (art. 31, párrafo 6).
const TOPE_AUTO = 175000;
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const tasaDe = (tipo) => { const m = String(tipo || '').match(/\((\d+(?:\.\d+)?) %/); return m ? Number(m[1]) : 10; };
// Meses "AAAA-MM" → índice continuo
const idx = (f) => { const [y, m] = String(f).slice(0, 7).split('-').map(Number); return y * 12 + (m - 1); };

// Depreciación acumulada al cierre del mes `hasta` (índice)
function depreciacion(a, hasta) {
  const tasa = tasaDe(a.tipo), costo = Number(a.costo) || 0;
  const moi = /^Automóviles/.test(a.tipo || '') ? Math.min(costo, TOPE_AUTO) : costo;
  const mensual = moi * tasa / 100 / 12;
  const inicio = idx(a.fecha_adquisicion) + 1;
  const baja = a.estado === 'Dado de baja' && a.fecha_baja ? idx(a.fecha_baja) : null;
  // Meses de uso: del mes siguiente a la compra hasta el mes anterior a la baja (o hasta `hasta`)
  const fin = baja !== null ? Math.min(hasta, baja - 1) : hasta;
  const meses = Math.max(0, fin - inicio + 1);
  let acumulada = Math.min(moi, mensual * meses);
  if (baja !== null && hasta >= baja) acumulada = moi; // la parte pendiente se deduce al dar de baja
  return { tasa, moi: r2(moi), noDeducible: r2(costo - moi), mensual: r2(mensual), meses, acumulada: r2(acumulada), pendiente: r2(moi - acumulada) };
}

module.exports = function (ctx) {
  const { db, json, readBody, HttpError, exigir, insertar, obtener, log, hoy, tx } = ctx;
  const V = ctx.validar;
  const uuid = (data, previo) => {
    if (data.folio_fiscal === undefined || data.folio_fiscal === null) return;
    data.folio_fiscal = V.mayus(data.folio_fiscal) || null;
    if (data.folio_fiscal && !(previo && previo.folio_fiscal === data.folio_fiscal)) { const e = V.uuidCfdi(data.folio_fiscal); if (e) throw new HttpError(400, e); }
  };

  ctx.HOOKS.activos = {
    before(data, previo) {
      uuid(data, previo);
      const m = { ...(previo || {}), ...data };
      if (m.estado === 'Dado de baja' && !m.fecha_baja) data.fecha_baja = hoy();
      if (m.fecha_baja && m.fecha_baja < m.fecha_adquisicion) throw new HttpError(400, 'La fecha de baja no puede ser anterior a la de adquisición.');
      if (data.empleado_id && (!previo || previo.empleado_id !== data.empleado_id) && !m.fecha_asignacion) data.fecha_asignacion = hoy();
    },
  };

  ctx.HOOKS.reembolsos = {
    before(data, previo) {
      uuid(data, previo);
      const m = { ...(previo || {}), ...data };
      if ((Number(m.iva) || 0) > (Number(m.monto) || 0)) throw new HttpError(400, 'El IVA no puede ser mayor que el total.');
      if (m.estado === 'Pagado' && !m.fecha_pago) data.fecha_pago = hoy();
      if (m.estado !== 'Pagado' && previo && previo.estado === 'Pagado') data.fecha_pago = null;
    },
    after(id) {
      const r = obtener('reembolsos', id);
      const e = obtener('empleados', r.empleado_id) || {};
      ctx.vincularMovimiento('reembolsos', r, r.estado === 'Pagado', () => ({
        fecha: r.fecha_pago || hoy(), tipo: 'Gasto', categoria: r.categoria,
        descripcion: `Reembolso a ${e.nombres || ''} ${e.apellidos || ''}: ${r.concepto}${r.proveedor ? ` (${r.proveedor})` : ''}`.replace(/\s+/g, ' ').slice(0, 300),
        valor: r2((Number(r.monto) || 0) - (Number(r.iva) || 0)), iva: Number(r.iva) || 0, retencion: 0,
        // Si el trabajador pagó en efectivo, el gasto queda como efectivo para la revisión de deducibilidad
        medio_pago: r.medio_pago === 'Efectivo' ? 'Efectivo' : 'Transferencia',
        comprobante: `REE-${r.id}`, folio_fiscal: r.folio_fiscal || null, documento_id: r.documento_id || null, origen: 'reembolso',
      }));
    },
    remove(row) { if (row.movimiento_id) db.prepare('DELETE FROM movimientos WHERE id = ?').run(row.movimiento_id); },
  };

  function resumen(anio) {
    const finAnio = anio * 12 + 11, finPrevio = finAnio - 12;
    const mesHoy = idx(hoy()) - 1; // meses completos hasta el mes pasado
    const filas = db.prepare(`SELECT a.*, e.nombres || ' ' || e.apellidos AS asignado FROM activos a LEFT JOIN empleados e ON e.id = a.empleado_id
      WHERE substr(a.fecha_adquisicion, 1, 4) <= ? ORDER BY a.fecha_adquisicion`).all(String(anio));
    const activos = filas.map((a) => {
      const alCierre = depreciacion(a, finAnio), previo = depreciacion(a, finPrevio), actual = depreciacion(a, Math.min(mesHoy, finAnio));
      return { id: a.id, nombre: a.nombre, tipo: a.tipo, numero_serie: a.numero_serie, fecha_adquisicion: a.fecha_adquisicion, costo: a.costo, estado: a.estado, fecha_baja: a.fecha_baja, asignado: a.asignado,
        tasa: alCierre.tasa, moi: alCierre.moi, noDeducible: alCierre.noDeducible, mensual: alCierre.mensual,
        deduccionAnio: r2(alCierre.acumulada - previo.acumulada), acumuladaAlCierre: alCierre.acumulada, pendienteAlCierre: alCierre.pendiente,
        acumuladaHoy: actual.acumulada, valorFiscalHoy: actual.pendiente };
    }).filter((a) => !(a.estado === 'Dado de baja' && a.fecha_baja && a.fecha_baja.slice(0, 4) < String(anio)));
    const tot = (k) => r2(activos.reduce((s, a) => s + (Number(a[k]) || 0), 0));
    return { anio, activos, totales: { moi: tot('moi'), deduccionAnio: tot('deduccionAnio'), acumuladaAlCierre: tot('acumuladaAlCierre'), pendienteAlCierre: tot('pendienteAlCierre'), noDeducible: tot('noDeducible') } };
  }

  async function rutas({ req, res, url, p, method, yo, ip, quien }) {
    if (p === '/api/activos/depreciacion' && method === 'GET') {
      exigir(yo, 'contabilidad', 'ver');
      const anio = Number(url.searchParams.get('anio') || hoy().slice(0, 4));
      if (!Number.isInteger(anio) || anio < 2000 || anio > 2100) throw new HttpError(400, 'Año inválido.');
      return json(res, 200, resumen(anio)), true;
    }

    // Portal del empleado: solicitar un reembolso (con su comprobante) y ver sus solicitudes
    if (p === '/api/portal/reembolsos' && (method === 'POST' || method === 'GET')) {
      if (!yo.empleado_id) throw new HttpError(404, 'Su usuario no está vinculado a un empleado.');
      const e = obtener('empleados', yo.empleado_id);
      if (!e) throw new HttpError(404, 'No se encontró su ficha de empleado.');
      if (method === 'GET') return json(res, 200, db.prepare('SELECT id, fecha, concepto, monto, iva, folio_fiscal, estado, fecha_pago, nota FROM reembolsos WHERE empleado_id = ? ORDER BY fecha DESC, id DESC').all(e.id)), true;
      const b = await readBody(req, Math.ceil(ctx.MAX_ARCHIVO * 1.4) + 20000);
      if (b.fecha && b.fecha > hoy()) throw new HttpError(400, 'La fecha del gasto no puede ser futura.');
      // Primero se valida todo y después se guarda el archivo (así no quedan archivos sueltos si algo falla)
      const data = ctx.limpiar('reembolsos', { empleado_id: e.id, fecha: b.fecha || hoy(), concepto: b.concepto, categoria: b.categoria || undefined, proveedor: b.proveedor || null, monto: b.monto, iva: b.iva || null, medio_pago: b.medio_pago || undefined, folio_fiscal: b.folio_fiscal || null, estado: 'Solicitado' });
      if (!(data.monto > 0)) throw new HttpError(400, 'Indique el total pagado.');
      ctx.HOOKS.reembolsos.before(data, null);
      data.solicitado_por = yo.usuario;
      let id;
      tx(() => {
        if (b.archivo && b.archivo.datos) data.documento_id = ctx.guardarArchivo(b.archivo, { nombre: `Comprobante de reembolso: ${data.concepto} (${e.nombres} ${e.apellidos})`.slice(0, 300), categoria: 'Contable', descripcion: `Subido desde el portal por «${yo.usuario}».` });
        id = insertar('reembolsos', data);
      });
      const r = obtener('reembolsos', id);
      log('crear', `Portal: ${e.nombres} solicitó un reembolso de ${r.monto} (${r.concepto})`, ip, quien);
      if (ctx.alertar) ctx.alertar('vacaciones', `ree:${id}`, `🧾 ${e.nombres} ${e.apellidos} pidió un reembolso de $${Number(r.monto).toFixed(2)} por «${r.concepto}». Revíselo en Contabilidad → Reembolsos.`);
      return json(res, 200, r), true;
    }
    return false;
  }

  return { rutas, depreciacion, resumen, tasaDe };
};
module.exports.depreciacion = depreciacion;
module.exports.tasaDe = tasaDe;
