'use strict';
// Pruebas de los cálculos laborales (sin servidor).
const { test } = require('node:test');
const assert = require('node:assert');
const L = require('../laboral');
const { calcular } = require('../nomina');

test('festivos de Colombia 2026 (incluye los trasladados a lunes y los de Semana Santa)', () => {
  const f = L.festivos(2026);
  for (const d of ['2026-01-01', '2026-01-12', '2026-03-23', '2026-04-02', '2026-04-03', '2026-05-01', '2026-05-18', '2026-06-08', '2026-06-15', '2026-06-29', '2026-07-20', '2026-08-07', '2026-08-17', '2026-10-12', '2026-11-02', '2026-11-16', '2026-12-08', '2026-12-25']) assert.ok(f.has(d), d);
  assert.equal(f.size, 18);
});

test('días hábiles de vacaciones', () => {
  // 21 dic 2026 (lunes) a 8 ene 2027: sin sábados, domingos, 25 dic, 1 ene ni 11 ene (Reyes trasladado no cae aquí)
  assert.equal(L.diasHabiles('2026-12-21', '2027-01-08'), 13);
  assert.equal(L.diasHabiles('2026-12-21', '2027-01-08', true), 15, 'con sábados (26 dic y 2 ene)');
  assert.equal(L.diasHabiles('2026-03-23', '2026-03-23'), 0, 'festivo');
});

test('base 360, prima, cesantías e intereses', () => {
  const cfg = { smmlv: 1750905, aux_transporte: 249095 };
  assert.equal(L.dias360('2026-02-01', '2026-02-28'), 30);
  assert.equal(L.dias360('2026-01-01', '2026-12-31'), 360);
  const e = { salario: 1750905, fecha_ingreso: '2026-04-01' };
  const p = L.prima(e, cfg, 2026, 1);
  assert.equal(p.dias, 90);
  assert.equal(p.valor, Math.round((1750905 + 249095) * 90 / 360));
  const c = L.cesantias({ salario: 4000000, fecha_ingreso: '2020-01-01' }, cfg, 2026);
  assert.equal(c.cesantias, 4000000, 'sin auxilio por ganar más de 2 SMMLV');
  assert.equal(c.intereses, 480000);
  assert.equal(L.prima({ salario: 30000000, salario_integral: 1, fecha_ingreso: '2020-01-01' }, cfg, 2026, 1).valor, 0, 'integral no causa prima');
});

test('liquidación con indemnización (art. 64 CST)', () => {
  const cfg = { smmlv: 1750905, aux_transporte: 249095 };
  const e = { salario: 3000000, fecha_ingreso: '2023-12-01', tipo_contrato: 'Término indefinido' };
  const l = L.liquidacion(e, cfg, { fechaRetiro: '2026-11-30', motivo: 'Terminación sin justa causa', vacacionesUsadas: 30 });
  const ind = l.conceptos.find((x) => /Indemnización/.test(x.concepto));
  assert.equal(ind.valor, Math.round(100000 * (30 + 2 * 20)), '3 años: 30 + 20 + 20 días');
  assert.equal(l.vacaciones.ganados, 45);
  const r = L.liquidacion(e, cfg, { fechaRetiro: '2026-11-30', motivo: 'Renuncia voluntaria' });
  assert.ok(!r.conceptos.some((x) => /Indemnización/.test(x.concepto)), 'renuncia no tiene indemnización');
  const fijo = L.liquidacion({ ...e, tipo_contrato: 'Término fijo' }, cfg, { fechaRetiro: '2026-06-30', motivo: 'Terminación sin justa causa', fechaFinContrato: '2026-09-30' });
  assert.equal(fijo.conceptos.find((x) => /Indemnización/.test(x.concepto)).valor, 9000000, '3 meses faltantes');
});

test('retención en la fuente procedimiento 1', () => {
  const uvt = 52374;
  assert.equal(L.retencionFuente({ ingresos: 3500000, aportesObligatorios: 280000, uvt }).valor, 0, 'salario medio no retiene');
  const alto = L.retencionFuente({ ingresos: 20000000, aportesObligatorios: 1600000, uvt });
  assert.ok(alto.valor > 2000000 && alto.valor < 3000000, String(alto.valor));
  assert.equal(alto.valor % 1000, 0, 'redondeado a miles');
  const conDed = L.retencionFuente({ ingresos: 20000000, aportesObligatorios: 1600000, dependientes: true, medicinaPrepagada: 500000, uvt });
  assert.ok(conDed.valor < alto.valor, 'las deducciones reducen la retención');
  // En la nómina: automática por defecto, manual si se escribe en novedades
  const cfg = { smmlv: 1750905, aux_transporte: 249095, uvt };
  const emp = { salario: 20000000, riesgo_arl: '1' };
  assert.equal(calcular(emp, { dias: 30 }, cfg).retencion, calcular(emp, { dias: 30 }, cfg).retDetalle.valor);
  assert.ok(calcular(emp, { dias: 30 }, cfg).retencion > 0);
  assert.equal(calcular(emp, { dias: 30, retencion: 1000 }, cfg).retencion, 1000);
});
