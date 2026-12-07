'use strict';
// Tareas que se repiten y calendario de obligaciones de México (SAT, IMSS, INFONAVIT, ISN, LFT).
// Si un plazo vence en día inhábil (sábado, domingo o festivo, art. 12 CFF) se corre al siguiente día hábil.
const L = require('./laboral');
const { HONORARIOS } = require('./schema');

const MESES_REP = { Mensual: 1, Bimestral: 2, Trimestral: 3, Cuatrimestral: 4, Semestral: 6, Anual: 12 };
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

const iso = (y, m, d) => new Date(Date.UTC(y, m - 1, d)).toISOString().slice(0, 10);
const ultimoDia = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
function esInhabil(f) { const w = new Date(f + 'T00:00:00Z').getUTCDay(); return w === 0 || w === 6 || L.esFestivo(f); }
function habilDesde(f) { let d = new Date(f + 'T00:00:00Z'); while (esInhabil(d.toISOString().slice(0, 10))) d = new Date(d.getTime() + 864e5); return d.toISOString().slice(0, 10); }
function sumarMeses(f, n) {
  const [y, m, d] = f.split('-').map(Number);
  const x = new Date(Date.UTC(y, m - 1 + n, 1));
  x.setUTCDate(Math.min(d, ultimoDia(x.getUTCFullYear(), x.getUTCMonth() + 1)));
  return x.toISOString().slice(0, 10);
}

module.exports = function (ctx) {
  const { db, getConfig, json, readBody, HttpError, exigir, tx, insertar, obtener, log } = ctx;

  // Al marcar como «Hecha» una tarea que se repite, se crea la siguiente
  ctx.HOOKS.tareas = {
    after(id) {
      const t = obtener('tareas', id);
      const n = MESES_REP[t.repetir];
      if (!n || t.estado !== 'Hecha' || t.siguiente_id || !t.fecha_limite) return;
      const sig = insertar('tareas', { titulo: t.titulo, categoria: t.categoria, fecha_limite: sumarMeses(t.fecha_limite, n), responsable_id: t.responsable_id, prioridad: t.prioridad, estado: 'Pendiente', repetir: t.repetir, detalle: t.detalle });
      db.prepare('UPDATE tareas SET siguiente_id = ? WHERE id = ?').run(sig, id);
    },
  };

  function propuestas(anio, incluir) {
    const out = [];
    const add = (titulo, categoria, fecha, detalle, prioridad = 'Alta') => out.push({ titulo, categoria, fecha_limite: habilDesde(fecha), detalle, prioridad });
    const hayNomina = db.prepare("SELECT COUNT(*) n FROM empleados WHERE estado <> 'Retirado' AND COALESCE(tipo_contrato, '') <> ?").get(HONORARIOS).n > 0;
    const estado = getConfig().estado || 'su estado';
    for (let m = 1; m <= 12; m++) {
      const per = m === 1 ? `diciembre ${anio - 1}` : `${MESES[m - 2]} ${anio}`; // lo que vence en el mes m corresponde al mes anterior
      if (incluir.sat) {
        add(`Declaración mensual SAT de ${per} (ISR, IVA y retenciones)`, 'Fiscal (SAT)', iso(anio, m, 17), 'Pagos provisionales de ISR e IVA y entero de retenciones (sueldos, honorarios, IVA retenido). Plazo: día 17 del mes siguiente (art. 14 LIVA, 14 LISR); si es inhábil, el siguiente día hábil.');
        add(`DIOT de ${per}`, 'Fiscal (SAT)', iso(anio, m, ultimoDia(anio, m)), 'Declaración Informativa de Operaciones con Terceros: a más tardar el último día del mes siguiente.', 'Media');
      }
      if (incluir.contabilidad) add(`Contabilidad electrónica: balanza de comprobación de ${m <= 2 ? `${MESES[m + 9]} ${anio - 1}` : `${MESES[m - 3]} ${anio}`}`, 'Fiscal (SAT)', iso(anio, m, 3),
        'Personas morales obligadas: envío de la balanza mensual a más tardar el día 3 del segundo mes posterior. Su contador la genera con el catálogo y el código agrupador.', 'Media');
      if (incluir.imss && hayNomina) {
        add(`Cuotas IMSS de ${per}`, 'Laboral (IMSS / INFONAVIT)', iso(anio, m, 17), 'Cuotas obrero-patronales mensuales (enfermedad y maternidad, invalidez y vida, riesgos de trabajo, guarderías). Plazo: día 17 del mes siguiente (art. 39 LSS). Se pagan con el SUA o el SIPARE.');
        if (m % 2 === 1) add(`Retiro, cesantía y vejez e INFONAVIT del bimestre ${m === 1 ? `noviembre-diciembre ${anio - 1}` : `${MESES[m - 3]}-${MESES[m - 2]} ${anio}`}`, 'Laboral (IMSS / INFONAVIT)', iso(anio, m, 17),
          'Aportaciones bimestrales (RCV y 5 % INFONAVIT, más descuentos de créditos): día 17 de enero, marzo, mayo, julio, septiembre y noviembre.');
        add(`Impuesto sobre nómina (ISN) de ${per}`, 'Fiscal (SAT)', iso(anio, m, 17), `Impuesto estatal de ${estado}. El plazo usual es el día 17 del mes siguiente, pero cambia según el estado: confírmelo con la secretaría de finanzas estatal.`);
      }
    }
    if (incluir.sat) add(`Declaración anual de personas morales ${anio - 1}`, 'Fiscal (SAT)', iso(anio, 3, 31), 'Plazo: a más tardar el 31 de marzo (art. 76 LISR). De ahí sale la renta gravable para calcular la PTU.');
    if (incluir.prestaciones && hayNomina) {
      add(`Pagar PTU del ejercicio ${anio - 1}`, 'Laboral (IMSS / INFONAVIT)', iso(anio, 5, 30), 'Reparto de utilidades: dentro de los 60 días siguientes a la fecha límite de la declaración anual (para personas morales, a más tardar el 30 de mayo; art. 122 LFT). Calcúlela en Nómina → Prestaciones.');
      add(`Pagar aguinaldo ${anio}`, 'Laboral (IMSS / INFONAVIT)', iso(anio, 12, 20), 'Mínimo 15 días de salario, antes del 20 de diciembre (art. 87 LFT). Calcúlelo en Nómina → Prestaciones.');
      if (incluir.imss) add('Determinación anual de la prima de riesgo de trabajo (si aplica)', 'Laboral (IMSS / INFONAVIT)', iso(anio, 2, ultimoDia(anio, 2)), 'Las empresas obligadas presentan en febrero la determinación de la prima del seguro de riesgos de trabajo (art. 74 LSS). Actualice después la prima en Configuración → Parámetros de nómina.', 'Media');
    }
    return out.filter((x) => x.fecha_limite.startsWith(String(anio))).sort((a, b) => a.fecha_limite.localeCompare(b.fecha_limite));
  }

  async function rutas({ req, res, url, p, method, yo, ip, quien }) {
    if (!p.startsWith('/api/obligaciones')) return false;
    if (p === '/api/obligaciones' && method === 'GET') {
      exigir(yo, 'tareas', 'ver');
      const anio = Number(url.searchParams.get('anio')) || new Date().getFullYear();
      return json(res, 200, { anio, estado: getConfig().estado || '', propuestas: propuestas(anio, { sat: 1, imss: 1, prestaciones: 1, contabilidad: 1 }) }), true;
    }
    if (p === '/api/obligaciones/generar' && method === 'POST') {
      exigir(yo, 'tareas', 'editar');
      const b = await readBody(req, 3000);
      const anio = Number(b.anio);
      if (!(anio >= 2020 && anio <= 2100)) throw new HttpError(400, 'Año no válido.');
      let creadas = 0;
      tx(() => {
        for (const x of propuestas(anio, b.incluir || {})) {
          if (db.prepare('SELECT 1 FROM tareas WHERE titulo = ? AND fecha_limite = ?').get(x.titulo, x.fecha_limite)) continue;
          insertar('tareas', { ...x, estado: 'Pendiente', repetir: 'No se repite' });
          creadas++;
        }
      });
      log('crear', `Calendario de obligaciones ${anio}: ${creadas} tarea(s)`, ip, quien);
      return json(res, 200, { creadas }), true;
    }
    return false;
  }
  return { rutas, habilDesde, esInhabil, sumarMeses };
};
