'use strict';
// Cálculos laborales de Colombia: festivos, días hábiles, vacaciones, prima, cesantías,
// liquidación final y retención en la fuente (procedimiento 1).
// Herramienta de apoyo: valide siempre con su contador.

const r = (n) => Math.round(Number(n) || 0);
const iso = (d) => d.toISOString().slice(0, 10);
const fecha = (s) => new Date(s + 'T00:00:00Z');
const sumarDias = (d, n) => new Date(d.getTime() + n * 864e5);

// ─── Festivos de Colombia (Ley 51 de 1983, "Ley Emiliani") ───
function pascua(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31), dia = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(y, mes - 1, dia));
}
const lunesSiguiente = (d) => { const w = d.getUTCDay(); return w === 1 ? d : sumarDias(d, (8 - w) % 7); };
const cacheFestivos = {};
function festivos(y) {
  if (cacheFestivos[y]) return cacheFestivos[y];
  const f = (m, d) => new Date(Date.UTC(y, m - 1, d));
  const p = pascua(y);
  const lista = [
    f(1, 1), f(5, 1), f(7, 20), f(8, 7), f(12, 8), f(12, 25),
    ...[[1, 6], [3, 19], [6, 29], [8, 15], [10, 12], [11, 1], [11, 11]].map(([m, d]) => lunesSiguiente(f(m, d))),
    sumarDias(p, -3), sumarDias(p, -2), sumarDias(p, 43), sumarDias(p, 64), sumarDias(p, 71),
  ];
  return (cacheFestivos[y] = new Set(lista.map(iso)));
}
const esFestivo = (s) => festivos(Number(s.slice(0, 4))).has(s);

// Días hábiles entre dos fechas (incluidas). Domingos y festivos no cuentan; sábados según la empresa.
function diasHabiles(desde, hasta, sabadoHabil = false) {
  if (!desde || !hasta || hasta < desde) return 0;
  let n = 0;
  for (let d = fecha(desde); iso(d) <= hasta; d = sumarDias(d, 1)) {
    const w = d.getUTCDay();
    if (w === 0 || (w === 6 && !sabadoHabil) || esFestivo(iso(d))) continue;
    n++;
  }
  return n;
}

// Días entre fechas con meses comerciales de 30 días (base 360), ambos extremos incluidos.
function dias360(desde, hasta) {
  if (!desde || !hasta || hasta < desde) return 0;
  const [y1, m1, d1] = desde.split('-').map(Number), [y2, m2, d2] = hasta.split('-').map(Number);
  const fin = (y, m, d) => (d === new Date(Date.UTC(y, m, 0)).getUTCDate() ? 30 : Math.min(d, 30));
  return (y2 - y1) * 360 + (m2 - m1) * 30 + (fin(y2, m2, d2) - Math.min(d1, 30)) + 1;
}
const mayor = (a, b) => (a > b ? a : b), menor = (a, b) => (a < b ? a : b);

function basePrestaciones(emp, cfg) {
  const smmlv = Number(cfg.smmlv) || 1, aux = Number(cfg.aux_transporte) || 0, sal = Number(emp.salario) || 0;
  return sal + (!emp.salario_integral && sal <= 2 * smmlv ? aux : 0);
}

// ─── Vacaciones: 15 días hábiles por año trabajado ───
function saldoVacaciones(emp, usados, corte) {
  const dias = dias360(emp.fecha_ingreso, menor(corte, emp.fecha_retiro || corte));
  const ganados = Math.round((dias * 15 / 360) * 100) / 100;
  return { diasTrabajados: dias, ganados, usados, pendientes: Math.round((ganados - usados) * 100) / 100 };
}

// ─── Prima de servicios (semestral) ───
function prima(emp, cfg, anio, semestre) {
  if (emp.salario_integral) return { dias: 0, base: 0, valor: 0, nota: 'Salario integral: no causa prima.' };
  const ini = semestre === 1 ? `${anio}-01-01` : `${anio}-07-01`, fin = semestre === 1 ? `${anio}-06-30` : `${anio}-12-31`;
  const desde = mayor(ini, emp.fecha_ingreso || ini), hasta = menor(fin, emp.fecha_retiro || fin);
  const dias = dias360(desde, hasta), base = basePrestaciones(emp, cfg);
  return { desde, hasta, dias, base, valor: r((base * dias) / 360) };
}

// ─── Cesantías e intereses (anuales) ───
function cesantias(emp, cfg, anio, corte) {
  if (emp.salario_integral) return { dias: 0, base: 0, cesantias: 0, intereses: 0, nota: 'Salario integral: no causa cesantías.' };
  const fin = corte || `${anio}-12-31`;
  const desde = mayor(`${anio}-01-01`, emp.fecha_ingreso || `${anio}-01-01`), hasta = menor(fin, emp.fecha_retiro || fin);
  const dias = dias360(desde, hasta), base = basePrestaciones(emp, cfg);
  const ces = r((base * dias) / 360);
  return { desde, hasta, dias, base, cesantias: ces, intereses: r((ces * dias * 0.12) / 360) };
}

// ─── Liquidación final ───
const MOTIVOS = ['Renuncia voluntaria', 'Terminación con justa causa', 'Terminación sin justa causa', 'Mutuo acuerdo', 'Vencimiento del término'];
function liquidacion(emp, cfg, { fechaRetiro, motivo, fechaFinContrato, vacacionesUsadas = 0 }) {
  const sal = Number(emp.salario) || 0, smmlv = Number(cfg.smmlv) || 1;
  const anio = Number(fechaRetiro.slice(0, 4)), sem = Number(fechaRetiro.slice(5, 7)) <= 6 ? 1 : 2;
  const e = { ...emp, fecha_retiro: fechaRetiro };
  const c = cesantias(e, cfg, anio, fechaRetiro);
  const p = prima(e, cfg, anio, sem);
  const v = saldoVacaciones(e, vacacionesUsadas, fechaRetiro);
  const vacaciones = r(Math.max(0, v.pendientes) * (sal / 30));
  let indem = 0, notaIndem = '';
  if (motivo === 'Terminación sin justa causa') {
    const diario = sal / 30;
    const tipo = emp.tipo_contrato || '';
    if (tipo === 'Término fijo' || tipo === 'Obra o labor') {
      const faltan = fechaFinContrato && fechaFinContrato > fechaRetiro ? dias360(iso(sumarDias(fecha(fechaRetiro), 1)), fechaFinContrato) : 0;
      const dias = tipo === 'Obra o labor' ? Math.max(15, faltan) : faltan;
      indem = r(diario * dias);
      notaIndem = tipo === 'Obra o labor' ? `Salarios del tiempo faltante (mínimo 15 días): ${dias} días.` : `Salarios del tiempo faltante del contrato: ${dias} días.`;
      if (!fechaFinContrato && tipo === 'Término fijo') notaIndem = 'Indique la fecha de terminación pactada del contrato para calcular la indemnización.';
    } else {
      const anios = dias360(emp.fecha_ingreso, fechaRetiro) / 360;
      const [primero, siguientes] = sal < 10 * smmlv ? [30, 20] : [20, 15];
      const dias = anios <= 1 ? primero : primero + (anios - 1) * siguientes;
      indem = r(diario * dias);
      notaIndem = `Art. 64 CST: ${primero} días por el primer año y ${siguientes} por cada año adicional (proporcional) = ${Math.round(dias * 100) / 100} días.`;
    }
  }
  const conceptos = [
    { concepto: `Cesantías ${anio} (${c.dias} días)`, valor: c.cesantias },
    { concepto: `Intereses sobre cesantías ${anio}`, valor: c.intereses },
    { concepto: `Prima de servicios proporcional (${p.dias} días)`, valor: p.valor },
    { concepto: `Vacaciones pendientes compensadas (${Math.max(0, v.pendientes)} días)`, valor: vacaciones },
  ];
  if (indem) conceptos.push({ concepto: 'Indemnización por terminación sin justa causa', valor: indem });
  return { fechaRetiro, motivo, base: basePrestaciones(emp, cfg), salario: sal, cesantias: c, prima: p, vacaciones: v, notaIndem,
    conceptos, total: conceptos.reduce((a, x) => a + x.valor, 0),
    nota: 'No incluye el salario de los últimos días trabajados (se paga en la nómina del mes) ni cesantías de años anteriores, que se suponen consignadas al fondo.' };
}

// ─── Retención en la fuente, procedimiento 1 (art. 383 E.T.) ───
const TABLA_383 = [[95, 0, 0], [150, 0.19, 0], [360, 0.28, 10], [640, 0.33, 69], [945, 0.35, 162], [2300, 0.37, 268], [Infinity, 0.39, 770]];
function retencionFuente({ ingresos, aportesObligatorios, dependientes, interesesVivienda, medicinaPrepagada, uvt }) {
  uvt = Number(uvt) || 0;
  if (!uvt || ingresos <= 0) return { base: 0, baseUVT: 0, valor: 0 };
  const neto = Math.max(0, ingresos - aportesObligatorios);
  const ded = Math.min(dependientes ? ingresos * 0.1 : 0, 32 * uvt) + Math.min(Number(interesesVivienda) || 0, 100 * uvt) + Math.min(Number(medicinaPrepagada) || 0, 16 * uvt);
  const exenta = Math.min(0.25 * Math.max(0, neto - ded), (790 / 12) * uvt);
  const totalDed = Math.min(ded + exenta, 0.4 * neto, (1340 / 12) * uvt);
  const base = Math.max(0, neto - totalDed), bu = base / uvt;
  let prev = 0, ret = 0;
  for (const [hasta, tasa, fijo] of TABLA_383) {
    if (bu <= hasta) { ret = tasa ? ((bu - prev) * tasa + fijo) * uvt : 0; break; }
    prev = hasta;
  }
  return { neto: r(neto), deducciones: r(ded), exenta: r(exenta), base: r(base), baseUVT: Math.round(bu * 100) / 100, valor: Math.round(ret / 1000) * 1000 };
}

module.exports = { festivos, esFestivo, diasHabiles, dias360, saldoVacaciones, prima, cesantias, liquidacion, retencionFuente, MOTIVOS, basePrestaciones };
