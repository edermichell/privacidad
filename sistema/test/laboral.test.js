'use strict';
// Pruebas de los cálculos laborales y de nómina de México (sin servidor).
const { test } = require('node:test');
const assert = require('node:assert');
const L = require('../laboral');
const N = require('../nomina');

const CFG = { salario_minimo: '315.04', salario_minimo_frontera: '440.87', zona_frontera: '0', uma: '117.31', prima_riesgo: '0.54355', isn_tasa: '3',
  subsidio_mensual: '535.65', subsidio_tope: '11492.66', horas_dia: '8', aguinaldo_dias: '15', prima_vacacional: '25' };

test('días de descanso obligatorio (art. 74 LFT)', () => {
  const f = L.festivos(2026);
  for (const d of ['2026-01-01', '2026-02-02', '2026-03-16', '2026-05-01', '2026-09-16', '2026-11-16', '2026-12-25']) assert.ok(f.has(d), d);
  assert.equal(f.size, 7);
  assert.ok(L.festivos(2030).has('2030-10-01'), 'transmisión del Poder Ejecutivo cada 6 años');
  assert.ok(!L.festivos(2027).has('2027-10-01'));
});

test('días hábiles de vacaciones', () => {
  assert.equal(L.diasHabiles('2026-12-21', '2027-01-08'), 13, 'sin sábados, domingos, 25 dic ni 1 ene');
  assert.equal(L.diasHabiles('2026-12-21', '2027-01-08', true), 15, 'con sábados (26 dic y 2 ene)');
  assert.equal(L.diasHabiles('2026-03-16', '2026-03-16'), 0, 'festivo');
});

test('vacaciones dignas (reforma 2023) y saldo', () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6, 10, 11, 15, 16, 21].map(L.diasVacaciones), [12, 14, 16, 18, 20, 22, 22, 24, 24, 26, 28]);
  const s = L.saldoVacaciones({ fecha_ingreso: '2023-03-01' }, 10, '2026-12-07');
  assert.equal(s.anios, 3);
  assert.equal(s.ganados, 12 + 14 + 16);
  assert.equal(s.pendientes, 32);
  assert.equal(s.diasAnioEnCurso, 18);
});

test('aguinaldo, prima vacacional y PTU', () => {
  assert.equal(L.aguinaldo({ salario: 15000, fecha_ingreso: '2020-01-01' }, CFG, 2026).valor, 7500, '15 días de salario');
  assert.equal(L.aguinaldo({ salario: 15000, fecha_ingreso: '2026-07-01' }, CFG, 2026).valor, 3780.82, 'proporcional a 184 días');
  assert.equal(L.primaVacacional({ salario: 15000 }, CFG, 12).valor, 1500);

  const emps = [
    { id: 1, nombres: 'A', apellidos: 'A', salario: 10000, fecha_ingreso: '2020-01-01' },
    { id: 2, nombres: 'B', apellidos: 'B', salario: 20000, fecha_ingreso: '2020-01-01' },
    { id: 3, nombres: 'C', apellidos: 'C', salario: 20000, fecha_ingreso: '2025-12-02' },
  ];
  const r = L.ptu(emps, 1000000, 2025);
  assert.equal(r.total, 100000, '10 % de la renta gravable');
  assert.equal(r.trabajadores.length, 2, 'quien trabajó menos de 60 días no participa');
  const [a, b] = r.trabajadores;
  assert.equal(a.calculado, 41666.67);
  assert.equal(a.valor, 30000, 'tope de 3 meses de salario');
  assert.ok(a.topado);
  assert.equal(b.valor, 58333.33);
});

test('finiquito y liquidación', () => {
  const e = { salario: 30000, fecha_ingreso: '2023-12-01', tipo_contrato: 'Tiempo indeterminado' };
  const l = L.liquidacion(e, CFG, { fechaRetiro: '2026-11-30', motivo: 'Despido injustificado', vacacionesUsadas: 30 });
  assert.equal(l.sd, 1000);
  const ind = l.conceptos.find((x) => /constitucional/.test(x.concepto));
  assert.ok(Math.abs(ind.valor - 90 * l.sdi) < 1, '3 meses de salario integrado');
  const pa = l.conceptos.find((x) => /antigüedad/.test(x.concepto));
  assert.ok(Math.abs(pa.valor - 12 * l.antiguedad * 2 * 315.04) < 50, 'prima de antigüedad topada a 2 salarios mínimos');
  assert.equal(l.vacaciones.ganados, 12 + 14);

  const r = L.liquidacion(e, CFG, { fechaRetiro: '2026-11-30', motivo: 'Renuncia voluntaria' });
  assert.ok(!r.conceptos.some((x) => /Indemnización|antigüedad/.test(x.concepto)), 'renuncia con menos de 15 años');
  assert.ok(r.conceptos.some((x) => /Aguinaldo proporcional/.test(x.concepto)));
  const viejo = L.liquidacion({ ...e, fecha_ingreso: '2010-01-01' }, CFG, { fechaRetiro: '2026-11-30', motivo: 'Renuncia voluntaria' });
  assert.ok(viejo.conceptos.some((x) => /antigüedad/.test(x.concepto)), 'renuncia con 15 años o más');
});

test('ISR con la tarifa 2026 y subsidio para el empleo', () => {
  assert.equal(N.isrTarifa(30000), 4519.65);
  assert.equal(N.isrTarifa(10000), 729.02);
  const c = N.calcular({ salario: 10000, fecha_ingreso: '2020-01-01' }, {}, CFG, '2026-06');
  assert.equal(c.isr, 729.02);
  assert.equal(c.subsidio, 528.6);
  assert.equal(c.isrRetenido, 200.42);
  const alto = N.calcular({ salario: 30000, fecha_ingreso: '2020-01-01' }, {}, CFG, '2026-06');
  assert.equal(alto.subsidio, 0, 'arriba del tope no hay subsidio');
  assert.equal(alto.isrRetenido, 4519.65);
});

test('cuotas IMSS, INFONAVIT e ISN', () => {
  const c = N.calcular({ salario: 15000, fecha_ingreso: '2020-01-01' }, {}, CFG, '2026-06');
  assert.equal(c.patron.cuotaFija, Math.round(0.204 * 117.31 * 30 * 100) / 100);
  assert.equal(c.patron.infonavit, Math.round(c.sbc * 30 * 0.05 * 100) / 100);
  assert.ok(c.factor > 1.05 && c.factor < 1.06, 'factor de integración con 22 días de vacaciones');
  assert.equal(c.isn, 450, '3 % de las percepciones');
  assert.equal(c.neto, Math.round((c.percepciones - c.isrRetenido - c.imssObrero) * 100) / 100);
  assert.equal(c.pila, Math.round((c.imssObrero + c.cuotasPatron) * 100) / 100);

  const minimo = N.calcular({ salario: 315.04 * 30, fecha_ingreso: '2025-01-01' }, {}, CFG, '2026-06');
  assert.equal(minimo.isrRetenido, 0, 'el salario mínimo no tiene retención');
  assert.equal(minimo.imssObrero, 0, 'el patrón paga la cuota obrera del salario mínimo (art. 36 LSS)');

  const tope = N.calcular({ salario: 200000, fecha_ingreso: '2020-01-01' }, {}, CFG, '2026-06');
  assert.equal(tope.sbc, 25 * 117.31, 'tope de 25 UMA');

  const asim = N.calcular({ salario: 20000, fecha_ingreso: '2020-01-01', tipo_contrato: 'Asimilados a salarios' }, {}, CFG, '2026-06');
  assert.equal(asim.cuotasPatron, 0);
  assert.equal(asim.imssObrero, 0);
  assert.equal(asim.subsidio, 0);
});

test('horas extra, prima dominical y días pagados', () => {
  const c = N.calcular({ salario: 12000, fecha_ingreso: '2020-01-01' }, { he_dobles: 4, he_triples: 2, domingos: 2, dias: 15 }, CFG, '2026-06');
  assert.equal(c.sueldo, 6000);
  assert.equal(c.extrasDobles, 400, '4 h × 50 × 2');
  assert.equal(c.extrasTriples, 300, '2 h × 50 × 3');
  assert.equal(c.primaDominical, 200, '25 % de 400 por 2 domingos');
  assert.ok(c.gravable < c.percepciones, 'parte exenta de extras y prima dominical');
});

test('nómina quincenal: tarifa proporcional y suma igual al mes', () => {
  const r1 = N.rangoPeriodo('2026-07-Q1'), r2 = N.rangoPeriodo('2026-07-Q2');
  assert.deepEqual([r1.desde, r1.hasta, r1.diasCal], ['2026-07-01', '2026-07-15', 15]);
  assert.deepEqual([r2.desde, r2.hasta, r2.diasCal], ['2026-07-16', '2026-07-31', 16]);
  assert.equal(N.rangoPeriodo('2026-02-Q2').diasCal, 13);
  assert.ok(!N.RE_PERIODO.test('2026-07-Q3') && N.RE_PERIODO.test('2026-07'));
  const emp = { salario: 20000, fecha_ingreso: '2020-01-01' };
  const mes = N.calcular(emp, {}, CFG, '2026-06');
  const q1 = N.calcular(emp, {}, CFG, '2026-06-Q1'), q2 = N.calcular(emp, {}, CFG, '2026-06-Q2');
  assert.equal(mes.isr, 2383.65);
  assert.equal(q1.sueldo, 10000, 'quincena completa = medio sueldo');
  assert.equal(q1.isr, 1204.25, 'tarifa del art. 96 × 15/30.4');
  assert.ok(q1.quincenal && !mes.quincenal);
  assert.ok(Math.abs(q1.imssObrero + q2.imssObrero - mes.imssObrero) < 0.05, 'el IMSS de las dos quincenas suma el del mes');
  // Subsidio proporcional para sueldos bajos
  const bajo = N.calcular({ salario: 11000, fecha_ingreso: '2020-01-01' }, {}, CFG, '2026-06-Q1');
  assert.ok(bajo.subsidio > 0 && bajo.subsidio <= 535.65 * 15.2 / 30.4 + 0.01);
  // Ingreso a mitad de la segunda quincena
  const nuevo = N.diasDelPeriodo({ fecha_ingreso: '2026-06-21' }, '2026-06-Q2');
  assert.equal(nuevo, 10);
});
