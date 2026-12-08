'use strict';
// Nómina mensual en México (Ley Federal del Trabajo, Ley del Seguro Social, Ley del ISR).
// Valores 2026 verificados: tarifa mensual del art. 96 LISR (Anexo 8 RMF 2026, DOF 28-dic-2025),
// subsidio para el empleo (DOF 31-dic-2025), cuotas IMSS por ramo y cesantía y vejez patronal 2026.
// Los parámetros que cambian cada año (salario mínimo, UMA, subsidio, prima de riesgo, ISN) se ajustan en Configuración.
// Herramienta de apoyo: valide con su contador antes de timbrar la nómina y pagar al IMSS y al SAT.

const { HONORARIOS, ASIMILADOS } = require('./schema');
const { diasVacaciones, aniosCumplidos } = require('./laboral');

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const num = (v, d = 0) => (v !== '' && v !== null && v !== undefined && Number.isFinite(Number(v)) ? Number(v) : d);

// Tarifa mensual ISR 2026 (art. 96 LISR): [límite inferior, cuota fija, % sobre excedente]
const TARIFA_ISR_2026 = [
  [0.01, 0, 1.92], [844.60, 16.22, 6.40], [7168.52, 420.95, 10.88], [12598.03, 1011.68, 16.00], [14644.65, 1339.14, 17.92],
  [17533.65, 1856.84, 21.36], [35362.84, 5665.16, 23.52], [55736.69, 10457.09, 30.00], [106410.51, 25659.23, 32.00],
  [141880.67, 37009.69, 34.00], [425642.00, 133488.54, 35.00],
];
// f = 1 para la tarifa mensual; f = 15 / 30.4 para la quincenal (las tarifas por periodo del Anexo 8 se derivan de la mensual)
function isrTarifa(base, f = 1) {
  if (base <= 0) return 0;
  let fila = TARIFA_ISR_2026[0];
  for (const x of TARIFA_ISR_2026) if (base >= r2(x[0] * f)) fila = x;
  return r2(fila[1] * f + (base - fila[0] * f) * fila[2] / 100);
}

// Cesantía y vejez patronal 2026 según el salario base de cotización (reforma de 2020, tabla vigente en 2026)
function tasaCyVPatronal(sbc, uma, sm) {
  if (sbc <= sm) return 3.150;
  const v = sbc / uma;
  if (v <= 1.5) return 3.676;
  if (v <= 2.0) return 4.851;
  if (v <= 2.5) return 5.556;
  if (v <= 3.0) return 6.026;
  if (v <= 3.5) return 6.361;
  if (v <= 4.0) return 6.613;
  return 7.513;
}

// Periodos: 'AAAA-MM' (mensual) o 'AAAA-MM-Q1' / 'AAAA-MM-Q2' (quincenas del 1 al 15 y del 16 al fin de mes)
const RE_PERIODO = /^(\d{4})-(0[1-9]|1[0-2])(?:-Q([12]))?$/;
function rangoPeriodo(periodo) {
  const m = RE_PERIODO.exec(String(periodo || ''));
  if (!m) return null;
  const y = Number(m[1]), mm = Number(m[2]), q = m[3] ? Number(m[3]) : 0;
  const ultimo = new Date(Date.UTC(y, mm, 0)).getUTCDate();
  const d1 = q === 2 ? 16 : 1, d2 = q === 1 ? 15 : ultimo;
  const iso = (d) => `${m[1]}-${m[2]}-${String(d).padStart(2, '0')}`;
  return { y, m: mm, mes: `${m[1]}-${m[2]}`, quincena: q, desde: iso(d1), hasta: iso(d2), diasCal: d2 - d1 + 1, ultimo };
}
const diasEntre = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 864e5) + 1;

// Días del periodo que la persona estuvo contratada (calendario)
function diasDelPeriodo(emp, periodo) {
  const r = rangoPeriodo(periodo);
  if (!r) return 0;
  let desde = r.desde, hasta = r.hasta;
  if (emp.fecha_ingreso) { if (emp.fecha_ingreso > hasta) return 0; if (emp.fecha_ingreso > desde) desde = emp.fecha_ingreso; }
  if (emp.fecha_retiro) { if (emp.fecha_retiro < desde) return 0; if (emp.fecha_retiro < hasta) hasta = emp.fecha_retiro; }
  return Math.max(0, diasEntre(desde, hasta));
}
const diasDelMes = (periodo) => rangoPeriodo(periodo).ultimo;

function salarioMinimo(cfg) { return cfg.zona_frontera === '1' ? num(cfg.salario_minimo_frontera, 440.87) : num(cfg.salario_minimo, 315.04); }

// Factor de integración del SBC con las prestaciones mínimas de ley (aguinaldo y prima vacacional)
function factorIntegracion(anioServicio, cfg) {
  const vac = diasVacaciones(Math.max(1, anioServicio));
  return (365 + num(cfg.aguinaldo_dias, 15) + vac * num(cfg.prima_vacacional, 25) / 100) / 365;
}

function calcular(emp, nov, cfg, periodo) {
  periodo = periodo || new Date().toISOString().slice(0, 7);
  const uma = num(cfg.uma, 117.31), sm = salarioMinimo(cfg);
  const rp = rangoPeriodo(periodo) || rangoPeriodo(new Date().toISOString().slice(0, 7));
  const quincenal = rp.quincena > 0;
  const dMes = rp.diasCal;                                   // días calendario del periodo
  const dias = Math.max(0, Math.min(dMes, num(nov.dias, dMes)));
  const ft = quincenal ? 15 / 30.4 : 1;                      // factor de la tarifa de ISR del periodo
  const asimilado = emp.tipo_contrato === ASIMILADOS;
  const mensual = num(emp.salario);
  const sd = mensual / 30;                                   // salario diario
  const finMes = rp.hasta;
  const anio = aniosCumplidos(emp.fecha_ingreso, finMes) + 1; // año de servicio en curso
  const factor = asimilado ? 1 : factorIntegracion(anio, cfg);
  const sbc = Math.min(Math.max(sd * factor, sm), 25 * uma);  // salario base de cotización diario

  // ─── Percepciones ───
  const sueldo = r2(dias === dMes ? (quincenal ? mensual / 2 : mensual) : sd * dias);
  const hora = sd / num(cfg.horas_dia, 8);
  const extrasDobles = r2(hora * 2 * num(nov.he_dobles));
  const extrasTriples = r2(hora * 3 * num(nov.he_triples));
  const primaDominical = r2(sd * 0.25 * num(nov.domingos));
  const comisiones = r2(nov.comisiones), bonos = r2(nov.bonos ?? nov.bonificacion);
  const percepciones = r2(sueldo + extrasDobles + extrasTriples + primaDominical + comisiones + bonos);

  // Exentos de ISR (art. 93 LISR): 50 % de las horas extra dobles hasta 5 UMA por semana (todas si gana el mínimo) y prima dominical hasta 1 UMA por domingo
  const ganaMinimo = sd <= sm + 0.01;
  const exentoExtras = ganaMinimo ? extrasDobles : Math.min(extrasDobles * 0.5, 5 * uma * (dias / 7));
  const exentoDominical = Math.min(primaDominical, uma * num(nov.domingos));
  const gravable = r2(percepciones - exentoExtras - exentoDominical);

  // ─── ISR con subsidio para el empleo ───
  let isr = 0, subsidio = 0;
  if (!(ganaMinimo && gravable <= sueldo + 0.01)) { // quien solo gana el salario mínimo no tiene retención (art. 96 LISR)
    isr = isrTarifa(gravable, ft);
    if (!asimilado && gravable <= num(cfg.subsidio_tope, 11492.66) * ft) subsidio = r2(num(cfg.subsidio_mensual, 535.65) * Math.min(dias, quincenal ? 15.2 : 30.4) / 30.4);
  }
  const isrRetenido = r2(Math.max(0, isr - subsidio));

  // ─── IMSS (cuotas obrero-patronales por ramo) e INFONAVIT ───
  const c = (pct, base = sbc) => r2(base * dias * pct / 100);
  const excedente = Math.max(0, sbc - 3 * uma);
  const patron = asimilado ? {} : {
    riesgoTrabajo: c(num(cfg.prima_riesgo, 0.54355)),
    cuotaFija: c(20.40, uma),
    excedente: c(1.10, excedente),
    prestacionesDinero: c(0.70),
    gastosMedicos: c(1.05),
    invalidezVida: c(1.75),
    guarderias: c(1.00),
    retiro: c(2.00),
    cesantiaVejez: c(tasaCyVPatronal(sbc, uma, sm)),
    infonavit: c(5.00),
  };
  const obrero = asimilado ? {} : {
    excedente: c(0.40, excedente), prestacionesDinero: c(0.25), gastosMedicos: c(0.375), invalidezVida: c(0.625), cesantiaVejez: c(1.125),
  };
  let imssObrero = r2(Object.values(obrero).reduce((a, b) => a + b, 0));
  let cuotasPatron = r2(Object.values(patron).reduce((a, b) => a + b, 0));
  if (ganaMinimo && !asimilado) { cuotasPatron = r2(cuotasPatron + imssObrero); imssObrero = 0; } // art. 36 LSS: el patrón paga la parte del trabajador de salario mínimo
  const isn = r2(percepciones * num(cfg.isn_tasa, 3) / 100);

  // ─── Deducciones y neto ───
  const creditoInfonavit = r2(nov.credito_infonavit), otrasDed = r2(nov.otras_deducciones);
  const deducciones = r2(isrRetenido + imssObrero + creditoInfonavit + otrasDed);
  const neto = r2(percepciones - deducciones);

  // ─── Provisiones (se pagan después: aguinaldo en diciembre, prima vacacional al tomar vacaciones) ───
  const provisiones = asimilado ? { aguinaldo: 0, primaVacacional: 0 } : {
    aguinaldo: r2(sd * num(cfg.aguinaldo_dias, 15) / 365 * dias),
    primaVacacional: r2(sd * diasVacaciones(Math.max(1, anio)) / 365 * dias * num(cfg.prima_vacacional, 25) / 100),
  };
  const totalProv = r2(provisiones.aguinaldo + provisiones.primaVacacional);
  const aportes = r2(cuotasPatron + isn);

  return {
    dias, diasMes: dMes, quincenal, salario: mensual, sd: r2(sd), sbc: r2(sbc), factor: Math.round(factor * 10000) / 10000, asimilado,
    sueldo, extrasDobles, extrasTriples, primaDominical, comisiones, bonos, percepciones, gravable,
    isr, subsidio, isrRetenido, imssObrero, obrero, creditoInfonavit, otrasDed, deducciones, neto,
    patron, cuotasPatron, isn, aportes, provisionesDet: provisiones, provisiones: totalProv,
    costoTotal: r2(percepciones + aportes + totalProv),
    cuotasImss: r2(imssObrero + cuotasPatron - (patron.infonavit || 0)), infonavit: patron.infonavit || 0,
    pila: r2(imssObrero + cuotasPatron), // total a pagar al IMSS e INFONAVIT (obrero + patronal)
  };
}

function totales(detalles) {
  const t = { empleados: 0, percepciones: 0, deducciones: 0, neto: 0, aportes: 0, provisiones: 0, costoTotal: 0, pila: 0, isrRetenido: 0, isn: 0, imssObrero: 0, cuotasPatron: 0 };
  for (const d of detalles) {
    const c = d.calculo; t.empleados++;
    for (const k of Object.keys(t)) if (k !== 'empleados') t[k] = r2(t[k] + (c[k] || 0));
  }
  t.devengado = t.percepciones; // compatibilidad con pantallas y reportes
  return t;
}
const esDeNomina = (e) => e.tipo_contrato !== HONORARIOS;

module.exports = { calcular, totales, diasDelPeriodo, diasDelMes, rangoPeriodo, RE_PERIODO, isrTarifa, tasaCyVPatronal, factorIntegracion, salarioMinimo, esDeNomina, TARIFA_ISR_2026 };
