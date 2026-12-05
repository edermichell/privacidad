'use strict';
// Tareas que se repiten y calendario de obligaciones legales (PILA, Cámara de Comercio, prima, cesantías, dotación).
const L = require('./laboral');

const MESES_REP = { Mensual: 1, Bimestral: 2, Trimestral: 3, Cuatrimestral: 4, Semestral: 6, Anual: 12 };
// Decreto 1990 de 2016 (art. 3.2.2.1 del Decreto 780 de 2016): día hábil del mes según los dos últimos dígitos del NIT
const TABLA_PILA = [[7, 2], [14, 3], [21, 4], [28, 5], [35, 6], [42, 7], [49, 8], [56, 9], [63, 10], [69, 11], [75, 12], [81, 13], [87, 14], [93, 15], [99, 16]];
const diaHabilPila = (dosDigitos) => TABLA_PILA.find(([hasta]) => dosDigitos <= hasta)[1];

function nEsimoHabil(anio, mes, n) {
  let cuenta = 0;
  for (let d = 1; d <= 31; d++) {
    const f = new Date(Date.UTC(anio, mes - 1, d));
    if (f.getUTCMonth() !== mes - 1) break;
    const iso = f.toISOString().slice(0, 10), w = f.getUTCDay();
    if (w === 0 || w === 6 || L.esFestivo(iso)) continue;
    if (++cuenta === n) return iso;
  }
  return null;
}
function sumarMeses(iso, n) {
  const [y, m, d] = iso.split('-').map(Number);
  const f = new Date(Date.UTC(y, m - 1 + n, 1));
  const ult = new Date(Date.UTC(f.getUTCFullYear(), f.getUTCMonth() + 1, 0)).getUTCDate();
  f.setUTCDate(Math.min(d, ult));
  return f.toISOString().slice(0, 10);
}

module.exports = function (ctx) {
  const { db, getConfig, json, readBody, HttpError, exigir, tx, insertar, actualizar, obtener, log } = ctx;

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

  const nit = () => String(getConfig().nit || db.prepare('SELECT numero FROM cuenta WHERE id = 1').get()?.numero || '').split('-')[0].replace(/\D/g, '');

  function propuestas(anio, incluir) {
    const out = [];
    const add = (titulo, categoria, fecha, detalle, prioridad = 'Alta') => out.push({ titulo, categoria, fecha_limite: fecha, detalle, prioridad });
    const hayNomina = db.prepare("SELECT COUNT(*) n FROM empleados WHERE estado <> 'Retirado' AND COALESCE(tipo_contrato, '') <> 'Prestación de servicios'").get().n > 0;
    const n = nit();
    if (incluir.pila && n.length >= 2) {
      const dia = diaHabilPila(Number(n.slice(-2)));
      for (let m = 1; m <= 12; m++) add(`Pagar PILA de ${['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'][m - 1]}`, 'Laboral / PILA', nEsimoHabil(anio, m, dia),
        `Plazo: ${dia}.º día hábil del mes (NIT terminado en ${n.slice(-2)}, Decreto 1990 de 2016). Confirme el periodo a pagar con su operador de PILA.`);
    }
    if (incluir.camara) add('Renovar la matrícula mercantil (Cámara de Comercio)', 'Cámara de Comercio', `${anio}-03-31`, 'Plazo legal: hasta el 31 de marzo (art. 33 del Código de Comercio). Renovar a tiempo evita sanciones y mantiene los beneficios de la Ley 1780.');
    if (incluir.prestaciones && hayNomina) {
      add('Pagar intereses sobre cesantías', 'Laboral / PILA', `${anio}-01-31`, 'Se pagan directamente al trabajador a más tardar el 31 de enero. Calcúlelos en Nómina → Prima y cesantías.');
      add('Consignar cesantías al fondo', 'Laboral / PILA', `${anio}-02-14`, 'Plazo: 14 de febrero. Calcúlelas en Nómina → Prima y cesantías.');
      add('Pagar prima de servicios (1.er semestre)', 'Laboral / PILA', `${anio}-06-30`, 'Plazo: 30 de junio.');
      add('Pagar prima de servicios (2.º semestre)', 'Laboral / PILA', `${anio}-12-20`, 'Plazo: 20 de diciembre.');
    }
    if (incluir.dotacion && hayNomina) for (const f of ['04-30', '08-31', '12-20']) add('Entregar dotación (calzado y vestido de labor)', 'Laboral / PILA', `${anio}-${f}`, 'Para trabajadores que ganan hasta 2 salarios mínimos (art. 230 CST): 30 de abril, 31 de agosto y 20 de diciembre.', 'Media');
    return out.filter((x) => x.fecha_limite);
  }

  async function rutas({ req, res, url, p, method, yo, ip, quien }) {
    if (!p.startsWith('/api/obligaciones')) return false;
    if (p === '/api/obligaciones' && method === 'GET') {
      exigir(yo, 'tareas', 'ver');
      const anio = Number(url.searchParams.get('anio')) || new Date().getFullYear();
      const n = nit();
      return json(res, 200, { anio, nit: n, diaPila: n.length >= 2 ? diaHabilPila(Number(n.slice(-2))) : null, propuestas: propuestas(anio, { pila: 1, camara: 1, prestaciones: 1, dotacion: 1 }) }), true;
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
  return { rutas, nEsimoHabil, diaHabilPila, sumarMeses };
};
