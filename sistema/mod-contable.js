'use strict';
// Cuentas por pagar e importación de extractos bancarios.
module.exports = function (ctx) {
  const { db, json, readBody, HttpError, exigir, tx, insertar, obtener, log, hoy } = ctx;

  ctx.HOOKS.cuentas_pagar = {
    before(data, previo) {
      if (data.folio_fiscal) { data.folio_fiscal = ctx.validar.mayus(data.folio_fiscal); const e = previo && previo.folio_fiscal === data.folio_fiscal ? null : ctx.validar.uuidCfdi(data.folio_fiscal); if (e) throw new HttpError(400, e); }
      const m = { ...(previo || {}), ...data };
      data.total = Math.round(((Number(m.subtotal) || 0) + (Number(m.iva) || 0) - (Number(m.retencion) || 0)) * 100) / 100;
      if (m.estado === 'Pagada' && !m.fecha_pago) data.fecha_pago = hoy();
    },
    after(id) {
      const c = obtener('cuentas_pagar', id);
      ctx.vincularMovimiento('cuentas_pagar', c, c.estado === 'Pagada', () => ({
        fecha: c.fecha_pago || hoy(), tipo: 'Gasto', categoria: c.categoria, descripcion: `${c.concepto}${c.numero_factura ? ` (factura ${c.numero_factura})` : ''}`.slice(0, 300),
        tercero_id: c.tercero_id, valor: c.subtotal, iva: c.iva || 0, retencion: c.retencion || 0, medio_pago: c.medio_pago || 'Transferencia',
        comprobante: c.numero_factura || `CxP-${c.id}`, folio_fiscal: c.folio_fiscal || null, documento_id: c.documento_id || null, origen: 'cuentas_pagar',
      }));
    },
    remove(row) { if (row.movimiento_id) db.prepare('DELETE FROM movimientos WHERE id = ?').run(row.movimiento_id); },
  };

  async function rutas({ req, res, p, method, yo, ip, quien }) {
    if (p !== '/api/contable/banco' || method !== 'POST') return false;
    exigir(yo, 'contabilidad', 'editar');
    const b = await readBody(req, 2000000);
    const filas = Array.isArray(b.crear) ? b.crear : [], conciliar = Array.isArray(b.conciliar) ? b.conciliar.map(Number).filter(Boolean) : [];
    if (filas.length > 2000) throw new HttpError(400, 'Demasiadas filas en un solo extracto (máximo 2.000).');
    let creados = 0, conciliados = 0;
    tx(() => {
      for (const f of filas) {
        const data = ctx.limpiar('movimientos', { fecha: f.fecha, tipo: f.tipo, categoria: f.categoria, descripcion: String(f.descripcion || 'Movimiento bancario').slice(0, 300), valor: Math.abs(Number(f.valor)), medio_pago: 'Transferencia', comprobante: f.referencia || null, conciliado: true });
        data.origen = 'banco';
        insertar('movimientos', data); creados++;
      }
      const up = db.prepare('UPDATE movimientos SET conciliado = 1 WHERE id = ?');
      for (const id of conciliar) conciliados += Number(up.run(id).changes);
    });
    log('crear', `Extracto bancario: ${creados} movimiento(s) creados, ${conciliados} conciliado(s)`, ip, quien);
    return json(res, 200, { creados, conciliados }), true;
  }
  return { rutas };
};
