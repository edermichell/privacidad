'use strict';
// Cálculos laborales de México (Ley Federal del Trabajo): días festivos, vacaciones (reforma 2023),
// aguinaldo, prima vacacional, PTU, finiquito y liquidación. Herramienta de apoyo: valide con su contador o abogado laboral.

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const iso = (d) => d.toISOString().slice(0, 10);
const fecha = (s) => new Date(s + 'T00:00:00Z');
const sumarDias = (d, n) => new Date(d.getTime() + n * 864e5);
const num = (v, d = 0) => (v !== '' && v !== null && v !== undefined && Number.isFinite(Number(v)) ? Number(v) : d);

// ─── Días de descanso obligatorio (art. 74 LFT) — también son días inhábiles para el SAT (art. 12 CFF) ───
const nEsimoLunes = (y, m, n) => { const d = new Date(Date.UTC(y, m - 1, 1)); const w = d.getUTCDay(); return new Date(Date.UTC(y, m - 1, 1 + ((8 - w) % 7) + (n - 1) * 7)); };
const cacheFestivos = {};
function festivos(y) {
  if (cacheFestivos[y]) return cacheFestivos[y];
  const f = (m, d) => new Date(Date.UTC(y, m - 1, d));
  const lista = [f(1, 1), nEsimoLunes(y, 2, 1), nEsimoLunes(y, 3, 3), f(5, 1), f(9, 16), nEsimoLunes(y, 11, 3), f(12, 25)];
  if ((y - 2024) % 6 === 0) lista.push(f(10, 1)); // transmisión del Poder Ejecutivo Federal (cada seis años)
  return (cacheFestivos[y] = new Set(lista.map(iso)));
}
const esFestivo = (s) => festivos(Number(s.slice(0, 4))).has(s);

// Días laborables entre dos fechas (incluidas): sin domingos ni festivos; sábados según la empresa.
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

// Años completos de servicio a una fecha
function aniosCumplidos(ingreso, corte) {
  if (!ingreso || !corte || corte < ingreso) return 0;
  const [y1, m1, d1] = ingreso.split('-').map(Number), [y2, m2, d2] = corte.split('-').map(Number);
  let a = y2 - y1;
  if (m2 < m1 || (m2 === m1 && d2 < d1)) a--;
  return Math.max(0, a);
}
const diasEntre = (a, b) => Math.round((fecha(b) - fecha(a)) / 864e5) + 1;

// ─── Vacaciones (art. 76 LFT, reforma «vacaciones dignas» 2023) ───
// Año de servicio n (1 = primer año): 12, 14, 16, 18, 20 y luego +2 por cada cinco años.
function diasVacaciones(n) {
  if (n < 1) return 0;
  if (n <= 5) return 10 + 2 * n;
  return 20 + 2 * Math.ceil((n - 5) / 5);
}
function saldoVacaciones(emp, usados, corte) {
  const hasta = emp.fecha_retiro && emp.fecha_retiro < corte ? emp.fecha_retiro : corte;
  const anios = aniosCumplidos(emp.fecha_ingreso, hasta);
  let ganados = 0;
  for (let k = 1; k <= anios; k++) ganados += diasVacaciones(k);
  // Parte proporcional del año en curso (se paga solo si la relación termina)
  const inicioAnio = (() => { const [y, m, d] = emp.fecha_ingreso.split('-').map(Number); return iso(new Date(Date.UTC(y + anios, m - 1, d))); })();
  const proporcional = r2(diasVacaciones(anios + 1) * Math.min(1, Math.max(0, diasEntre(inicioAnio, hasta) - 1) / 365));
  return { anios, ganados, usados, pendientes: r2(ganados - usados), proporcional, diasAnioEnCurso: diasVacaciones(anios + 1) };
}

// ─── Aguinaldo (art. 87 LFT): mínimo 15 días, a más tardar el 20 de diciembre; proporcional si no trabajó todo el año ───
function aguinaldo(emp, cfg, anio, corte) {
  const fin = corte || `${anio}-12-31`;
  const desde = emp.fecha_ingreso > `${anio}-01-01` ? emp.fecha_ingreso : `${anio}-01-01`;
  const hasta = emp.fecha_retiro && emp.fecha_retiro < fin ? emp.fecha_retiro : fin;
  if (hasta < desde) return { dias: 0, sd: 0, valor: 0 };
  const diasTrab = diasEntre(desde, hasta), diasAnio = diasEntre(`${anio}-01-01`, `${anio}-12-31`);
  const sd = num(emp.salario) / 30, diasAg = num(cfg.aguinaldo_dias, 15);
  const valor = r2(sd * diasAg * Math.min(diasTrab, diasAnio) / diasAnio);
  return { desde, hasta, diasTrabajados: diasTrab, diasAguinaldo: diasAg, sd: r2(sd), valor, exento: r2(30 * num(cfg.uma, 117.31)) };
}

// ─── Prima vacacional (art. 80 LFT): mínimo 25 % del salario de los días de vacaciones ───
function primaVacacional(emp, cfg, dias) {
  const sd = num(emp.salario) / 30, pct = num(cfg.prima_vacacional, 25);
  return { dias, sd: r2(sd), porcentaje: pct, valor: r2(sd * dias * pct / 100), exento: r2(15 * num(cfg.uma, 117.31)) };
}

// ─── PTU (arts. 117-131 LFT): 10 % de la renta gravable; 50 % según días trabajados y 50 % según salarios;
// tope individual de 3 meses de salario (o el promedio de los 3 años anteriores, si es mayor). Se paga a más tardar el 30 de mayo. ───
function ptu(empleados, utilidad, anio, promedios = {}) {
  const total = r2(num(utilidad) * 0.10);
  const lista = empleados.map((e) => {
    const desde = e.fecha_ingreso > `${anio}-01-01` ? e.fecha_ingreso : `${anio}-01-01`;
    const hasta = e.fecha_retiro && e.fecha_retiro < `${anio}-12-31` ? e.fecha_retiro : `${anio}-12-31`;
    const dias = hasta >= desde ? diasEntre(desde, hasta) : 0;
    return { id: e.id, nombre: `${e.nombres} ${e.apellidos}`, dias, salarios: r2(num(e.salario) / 30 * dias), salario: num(e.salario) };
  }).filter((x) => x.dias >= 60); // los trabajadores eventuales necesitan al menos 60 días en el año
  const sumDias = lista.reduce((a, x) => a + x.dias, 0), sumSal = lista.reduce((a, x) => a + x.salarios, 0);
  for (const x of lista) {
    const porDias = sumDias ? total / 2 * x.dias / sumDias : 0, porSal = sumSal ? total / 2 * x.salarios / sumSal : 0;
    const tope = Math.max(x.salario * 3, num(promedios[x.id]));
    x.calculado = r2(porDias + porSal);
    x.valor = r2(Math.min(x.calculado, tope));
    x.topado = x.valor < x.calculado;
  }
  return { utilidad: num(utilidad), total, repartido: r2(lista.reduce((a, x) => a + x.valor, 0)), trabajadores: lista };
}

// ─── Finiquito y liquidación ───
const MOTIVOS = ['Renuncia voluntaria', 'Despido justificado (art. 47 LFT)', 'Despido injustificado', 'Mutuo acuerdo', 'Terminación de contrato por tiempo determinado u obra'];
function liquidacion(emp, cfg, { fechaRetiro, motivo, vacacionesUsadas = 0 }) {
  const sm = cfg.zona_frontera === '1' ? num(cfg.salario_minimo_frontera, 440.87) : num(cfg.salario_minimo, 315.04);
  const sd = num(emp.salario) / 30;
  const e = { ...emp, fecha_retiro: fechaRetiro };
  const anioExacto = (diasEntre(emp.fecha_ingreso, fechaRetiro)) / 365;
  const anioServ = aniosCumplidos(emp.fecha_ingreso, fechaRetiro) + 1;
  const factor = (365 + num(cfg.aguinaldo_dias, 15) + diasVacaciones(anioServ) * num(cfg.prima_vacacional, 25) / 100) / 365;
  const sdi = sd * factor;
  const ag = aguinaldo(e, cfg, Number(fechaRetiro.slice(0, 4)), fechaRetiro);
  const vac = saldoVacaciones(e, vacacionesUsadas, fechaRetiro);
  const diasVac = r2(Math.max(0, vac.pendientes) + vac.proporcional);
  const conceptos = [
    { concepto: `Aguinaldo proporcional (${ag.diasTrabajados} días del año)`, valor: ag.valor },
    { concepto: `Vacaciones no disfrutadas (${diasVac} días: ${Math.max(0, vac.pendientes)} pendientes + ${vac.proporcional} proporcionales)`, valor: r2(diasVac * sd) },
    { concepto: `Prima vacacional (${num(cfg.prima_vacacional, 25)} %)`, valor: r2(diasVac * sd * num(cfg.prima_vacacional, 25) / 100) },
  ];
  const notas = [];
  const despido = /Despido/.test(motivo);
  if (despido || (motivo === 'Renuncia voluntaria' && anioExacto >= 15)) {
    const base = Math.min(sd, 2 * sm);
    conceptos.push({ concepto: `Prima de antigüedad (art. 162 LFT: 12 días por año × ${r2(anioExacto)} años, salario topado a 2 salarios mínimos)`, valor: r2(12 * anioExacto * base) });
  }
  if (motivo === 'Despido injustificado') {
    conceptos.push({ concepto: 'Indemnización constitucional (3 meses de salario integrado, art. 48 y 50 LFT)', valor: r2(90 * sdi) });
    conceptos.push({ concepto: `20 días de salario integrado por año de servicio (art. 50 fr. II LFT, × ${r2(anioExacto)} años)`, valor: r2(20 * anioExacto * sdi) });
    notas.push('Los 20 días por año proceden cuando el patrón se niega a reinstalar o en los casos del art. 49 LFT; revíselo con su abogado. No incluye salarios caídos.');
  }
  if (motivo === 'Renuncia voluntaria' && anioExacto < 15) notas.push('Por renuncia con menos de 15 años de servicio no se paga prima de antigüedad.');
  return {
    fechaRetiro, motivo, salario: num(emp.salario), sd: r2(sd), sdi: r2(sdi), antiguedad: r2(anioExacto), conceptos,
    total: r2(conceptos.reduce((a, x) => a + x.valor, 0)), aguinaldo: ag, vacaciones: vac, notaIndem: notas.join(' '),
    nota: 'No incluye el salario de los últimos días trabajados (va en la nómina del periodo). El ISR del finiquito se calcula al timbrar el CFDI (partes exentas: aguinaldo 30 UMA, prima vacacional 15 UMA, indemnizaciones 90 UMA por año; art. 93 y 95 LISR).',
  };
}

module.exports = { festivos, esFestivo, diasHabiles, aniosCumplidos, diasVacaciones, saldoVacaciones, aguinaldo, primaVacacional, ptu, liquidacion, MOTIVOS };
