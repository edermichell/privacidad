'use strict';
// Búsqueda global: busca en todos los módulos que la persona puede ver.
const RUTAS = { empleados: '#/empleados', terceros: '#/terceros', movimientos: '#/contabilidad', facturas: '#/facturas', contratos: '#/contratos', documentos: '#/documentos',
  juegos: '#/juegos', campanas: '#/marketing', publicaciones: '#/marketing/calendario', tareas: '#/tareas', cuentas_pagar: '#/contabilidad/pagar',
  presupuestos: '#/contabilidad/presupuesto', vacaciones: '#/empleados/vacaciones', prestaciones: '#/nomina/prestaciones', horas: '#/empleados/horas' };

module.exports = function (ctx) {
  const { db, json, HttpError, RESOURCES } = ctx;
  const puedeVer = (yo, mod) => yo.admin || ['ver', 'editar'].includes(yo.permisos[mod]);

  async function rutas({ res, url, p, method, yo }) {
    if (p !== '/api/buscar' || method !== 'GET') return false;
    const q = String(url.searchParams.get('q') || '').trim().slice(0, 60);
    if (q.length < 2) throw new HttpError(400, 'Escriba al menos 2 letras.');
    const like = `%${q.replace(/[\\%_]/g, (c) => '\\' + c)}%`;
    const out = [];
    for (const [n, d] of Object.entries(RESOURCES)) {
      const mod = ctx.MOD_RECURSO[n];
      if (!mod || !RUTAS[n] || !puedeVer(yo, mod)) continue;
      const campos = d.fields.filter((f) => !f.secret && ['text', 'textarea', 'email', 'tel', 'select'].includes(f.type) && f.k !== 'archivo_tipo');
      if (!campos.length) continue;
      const filas = db.prepare(`SELECT * FROM ${n} WHERE ${campos.map((f) => `${f.k} LIKE ? ESCAPE '\\'`).join(' OR ')} ORDER BY id DESC LIMIT 6`).all(...campos.map(() => like));
      for (const r of filas) {
        const titulo = d.title.map((k) => r[k]).filter(Boolean).join(' ') || `#${r.id}`;
        const coincide = campos.find((f) => String(r[f.k] ?? '').toLowerCase().includes(q.toLowerCase()));
        out.push({ recurso: n, modulo: d.label, icono: d.icon, id: r.id, titulo: String(titulo).slice(0, 120), detalle: coincide && !d.title.includes(coincide.k) ? `${coincide.label}: ${String(r[coincide.k]).slice(0, 80)}` : '', ruta: RUTAS[n] });
      }
    }
    return json(res, 200, { q, resultados: out.slice(0, 60) }), true;
  }
  return { rutas };
};
