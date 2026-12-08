'use strict';
// Impuestos del mes (México): lo que se paga a más tardar el día 17 del mes siguiente.
// · Pago provisional de ISR de personas morales (art. 14 LISR) con el coeficiente de utilidad.
// · IVA del mes sobre flujo de efectivo (arts. 1-B y 5-D LIVA).
// · ISR retenido por salarios y retenciones a terceros (honorarios, arrendamiento).
// · Cuotas del IMSS (mensuales) y, en meses pares, RCV e INFONAVIT (bimestrales); impuesto sobre nómina estatal.
// · Revisión de deducibilidad: gastos sin CFDI y pagos en efectivo de más de $2,000 (art. 27 fr. III LISR).
// Es una guía de cálculo: el contador debe revisar y presentar las declaraciones.
const L = require('./laboral');
const { CAT } = require('./schema');

const TASA_ISR_PM = 0.30;
const LIMITE_EFECTIVO = 2000;
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

function esInhabil(f) { const w = new Date(f + 'T00:00:00Z').getUTCDay(); return w === 0 || w === 6 || L.esFestivo(f); }
function habilDesde(f) { let d = new Date(f + 'T00:00:00Z'); while (esInhabil(d.toISOString().slice(0, 10))) d = new Date(d.getTime() + 864e5); return d.toISOString().slice(0, 10); }
// Día 17 del mes siguiente, corrido al siguiente día hábil (art. 12 CFF)
function limite17(mes) {
  const [y, m] = mes.split('-').map(Number);
  return habilDesde(new Date(Date.UTC(y, m, 17)).toISOString().slice(0, 10));
}

// Gastos que no requieren CFDI propio o que se comprueban de otra forma
const SIN_REVISAR = new Set([CAT.sueldos, CAT.cuotas, CAT.isn, CAT.impuestos, CAT.financieros]);

module.exports = function (ctx) {
  const { db, getConfig, json, HttpError, exigir } = ctx;

  // Ingresos acumulables de un mes: los CFDI/notas de cobro emitidos (art. 17 LISR: se acumulan al facturar)
  // más los ingresos cobrados que no vienen de una nota de cobro (tiendas, Ads, Stripe, intereses…).
  function ingresosMes(mes) {
    const fac = db.prepare("SELECT COALESCE(SUM(subtotal), 0) s FROM facturas WHERE estado != 'Anulada' AND substr(fecha, 1, 7) = ?").get(mes).s;
    const mov = db.prepare("SELECT COALESCE(SUM(valor), 0) s FROM movimientos WHERE tipo = 'Ingreso' AND COALESCE(origen, '') != 'factura' AND substr(fecha, 1, 7) = ?").get(mes).s;
    return r2(fac + mov);
  }

  function pagoProvisional(mes, cfg) {
    const [y, m] = mes.split('-').map(Number);
    const coef = num(cfg.coeficiente_utilidad), perdidas = num(cfg.perdidas_fiscales), ptu = num(cfg.ptu_pagada);
    let acumulado = 0, pagosPrevios = 0, det = null;
    for (let k = 1; k <= m; k++) {
      const mk = `${y}-${String(k).padStart(2, '0')}`;
      acumulado = r2(acumulado + ingresosMes(mk));
      const utilidad = r2(acumulado * coef);
      // La PTU pagada en el ejercicio se resta en partes iguales de mayo a diciembre (art. 14 fr. II LISR)
      const ptuAcum = k >= 5 ? r2(ptu / 8 * (k - 4)) : 0;
      const base = r2(Math.max(0, utilidad - ptuAcum - perdidas));
      const isr = r2(base * TASA_ISR_PM);
      const pago = r2(Math.max(0, isr - pagosPrevios));
      if (k === m) det = { ingresosMes: ingresosMes(mk), ingresosAcumulados: acumulado, coeficiente: coef, utilidadEstimada: utilidad, ptu: ptuAcum, perdidas, base, tasa: TASA_ISR_PM * 100, isrCausado: isr, pagosPrevios, pago };
      pagosPrevios = r2(pagosPrevios + pago);
    }
    det.sinCoeficiente = coef <= 0;
    return det;
  }

  function nominaMes(mes) {
    const per = db.prepare("SELECT id, periodo, estado FROM nomina_periodos WHERE periodo = ? OR periodo LIKE ? ORDER BY periodo").all(mes, `${mes}-Q%`);
    const t = { periodos: per.map((p) => ({ periodo: p.periodo, estado: p.estado })), isrRetenido: 0, imssMensual: 0, rcvInfonavit: 0, isn: 0 };
    for (const p of per) {
      for (const d of db.prepare('SELECT calculo FROM nomina_detalle WHERE periodo_id = ?').all(p.id)) {
        const c = JSON.parse(d.calculo || '{}'), pa = c.patron || {}, ob = c.obrero || {};
        const bim = num(pa.retiro) + num(pa.cesantiaVejez) + num(pa.infonavit) + num(ob.cesantiaVejez);
        t.isrRetenido += num(c.isrRetenido);
        t.rcvInfonavit += bim;
        t.imssMensual += num(c.pila) - bim;
        t.isn += num(c.isn);
      }
    }
    for (const k of ['isrRetenido', 'imssMensual', 'rcvInfonavit', 'isn']) t[k] = r2(t[k]);
    return t;
  }

  function calcular(mes) {
    const cfg = getConfig();
    const [y, m] = mes.split('-').map(Number);
    const isr = pagoProvisional(mes, cfg);
    const movs = db.prepare(`SELECT m.*, t.nombre AS tercero, t.tipo_doc FROM movimientos m LEFT JOIN terceros t ON t.id = m.tercero_id
      WHERE substr(m.fecha, 1, 7) = ? ORDER BY m.fecha, m.id`).all(mes);
    const ing = movs.filter((x) => x.tipo === 'Ingreso'), gas = movs.filter((x) => x.tipo === 'Gasto');
    const sum = (arr, k) => r2(arr.reduce((a, x) => a + num(x[k]), 0));

    // Deducibilidad de los gastos del mes
    const revisar = [];
    for (const g of gas) {
      if (SIN_REVISAR.has(g.categoria) || g.origen === 'nomina') continue;
      const total = r2(num(g.valor) + num(g.iva));
      const extranjero = String(g.tipo_doc || '').startsWith('Extranjero');
      const motivos = [];
      if (!g.folio_fiscal && !extranjero) motivos.push('sin_cfdi');
      if (g.medio_pago === 'Efectivo' && total > LIMITE_EFECTIVO) motivos.push('efectivo');
      if (motivos.length) revisar.push({ id: g.id, fecha: g.fecha, descripcion: g.descripcion, tercero: g.tercero, categoria: g.categoria, valor: r2(g.valor), iva: r2(g.iva), total, medio_pago: g.medio_pago, motivos });
    }
    const noDeducible = r2(revisar.reduce((a, x) => a + x.valor, 0));
    const ivaNoAcreditable = r2(revisar.reduce((a, x) => a + x.iva, 0));

    const ivaTrasladado = sum(ing, 'iva'), ivaAcreditable = r2(sum(gas, 'iva') - ivaNoAcreditable);
    const iva = r2(ivaTrasladado - ivaAcreditable);
    const nom = nominaMes(mes);
    const retencionesTerceros = sum(gas, 'retencion');
    const bimestral = m % 2 === 0;
    const fecha = limite17(mes);

    const pagos = [
      { concepto: 'ISR: pago provisional de la empresa (persona moral)', a: 'SAT', monto: isr.pago },
      { concepto: iva >= 0 ? 'IVA a cargo del mes' : 'IVA a favor (se acredita o se pide en devolución)', a: 'SAT', monto: Math.max(0, iva), favor: iva < 0 ? r2(-iva) : 0 },
      { concepto: 'ISR retenido por sueldos y salarios', a: 'SAT', monto: nom.isrRetenido },
      { concepto: 'ISR e IVA retenidos a terceros (honorarios, arrendamiento)', a: 'SAT', monto: retencionesTerceros },
      { concepto: 'Cuotas obrero-patronales del IMSS (mensuales)', a: 'IMSS (SUA / IDSE)', monto: nom.imssMensual },
      bimestral
        ? { concepto: `Retiro, cesantía y vejez e INFONAVIT (bimestre ${MESES[m - 2]}–${MESES[m - 1]})`, a: 'IMSS / INFONAVIT (SUA)', monto: r2(nom.rcvInfonavit + nominaMes(`${y}-${String(m - 1).padStart(2, '0')}`).rcvInfonavit) }
        : { concepto: 'Retiro, cesantía y vejez e INFONAVIT (se paga junto con el mes siguiente, por bimestre)', a: 'IMSS / INFONAVIT (SUA)', monto: 0, info: true },
      { concepto: `Impuesto sobre nómina (${cfg.estado || 'estatal'})`, a: 'Gobierno del estado', monto: nom.isn },
    ];
    const total = r2(pagos.reduce((a, p) => a + (p.info ? 0 : p.monto), 0));

    return {
      mes, fechaLimite: fecha, diasRestantes: Math.round((Date.parse(fecha) - Date.parse(ctx.hoy())) / 864e5),
      isr, iva: { trasladado: ivaTrasladado, acreditable: ivaAcreditable, noAcreditable: ivaNoAcreditable, saldo: iva, retenidoPorClientes: sum(ing, 'retencion') },
      nomina: nom, retencionesTerceros, pagos, total,
      deducibilidad: { revisar, noDeducible, ivaNoAcreditable, limiteEfectivo: LIMITE_EFECTIVO },
    };
  }

  async function rutas({ url, res, p, method, yo }) {
    if (p !== '/api/impuestos' || method !== 'GET') return false;
    exigir(yo, 'contabilidad', 'ver');
    const mes = url.searchParams.get('mes') || ctx.hoy().slice(0, 7);
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mes)) throw new HttpError(400, 'Mes inválido (AAAA-MM).');
    return json(res, 200, calcular(mes)), true;
  }

  return { rutas, calcular, limite17 };
};
