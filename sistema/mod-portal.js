'use strict';
// Portal del empleado: cada persona ve SOLO su propia información.
module.exports = function (ctx) {
  const { db, json, readBody, HttpError, tx, insertar, actualizar, obtener, log, hoy } = ctx;
  const CAMPOS = ['id', 'nombres', 'apellidos', 'tipo_doc', 'documento', 'cargo', 'area', 'email', 'telefono', 'direccion', 'ciudad', 'fecha_ingreso', 'fecha_retiro',
    'tipo_contrato', 'salario', 'salario_integral', 'eps', 'afp', 'cesantias', 'arl', 'caja', 'banco', 'tipo_cuenta', 'numero_cuenta', 'contacto_emergencia', 'estado'];
  const EDITABLES = ['telefono', 'email', 'direccion', 'ciudad', 'contacto_emergencia'];
  const enmascarar = (c) => (c ? `•••• ${String(c).slice(-4)}` : '');

  function miEmpleado(yo) {
    if (!yo.empleado_id) throw new HttpError(404, 'Su usuario no está vinculado a un empleado. Pídale al administrador que lo vincule en «Usuarios y permisos».');
    const e = obtener('empleados', yo.empleado_id);
    if (!e) throw new HttpError(404, 'No se encontró su ficha de empleado.');
    return e;
  }

  async function rutas({ req, res, p, method, yo, ip, quien }) {
    if (!p.startsWith('/api/portal')) return false;
    const e = miEmpleado(yo);

    if (p === '/api/portal' && method === 'GET') {
      const laboral = ctx.modulos.find((m) => m.saldo);
      const datos = Object.fromEntries(CAMPOS.map((k) => [k, e[k]]));
      datos.numero_cuenta = enmascarar(e.numero_cuenta);
      const nominas = db.prepare(`SELECT p.id pid, p.periodo, p.estado, d.empleado, d.novedades, d.calculo FROM nomina_detalle d JOIN nomina_periodos p ON p.id = d.periodo_id
        WHERE d.empleado_id = ? AND p.estado = 'Pagada' ORDER BY p.periodo DESC LIMIT 36`).all(e.id)
        .map((r) => ({ id: r.pid, periodo: r.periodo, estado: r.estado, detalle: { empleado: JSON.parse(r.empleado || '{}'), novedades: JSON.parse(r.novedades || '{}'), calculo: JSON.parse(r.calculo || '{}') } }));
      return json(res, 200, {
        empleado: datos,
        vacaciones: { saldo: e.tipo_contrato === 'Prestación de servicios' ? null : laboral.saldo(e), registros: db.prepare('SELECT * FROM vacaciones WHERE empleado_id = ? ORDER BY desde DESC').all(e.id) },
        nominas,
        prestaciones: db.prepare("SELECT id, tipo, periodo, fecha, valor, estado, fecha_pago FROM prestaciones WHERE empleado_id = ? AND estado <> 'Anulada' ORDER BY fecha DESC").all(e.id),
        tareas: db.prepare("SELECT id, titulo, categoria, fecha_limite, prioridad, estado, detalle FROM tareas WHERE responsable_id = ? ORDER BY estado = 'Hecha', fecha_limite").all(e.id),
      }), true;
    }

    if (p === '/api/portal/datos' && method === 'PUT') {
      const b = await readBody(req, 5000);
      const cambios = Object.fromEntries(EDITABLES.filter((k) => b[k] !== undefined).map((k) => [k, b[k]]));
      const data = ctx.limpiar('empleados', cambios, e);
      for (const k of Object.keys(data)) if (!EDITABLES.includes(k)) delete data[k];
      actualizar('empleados', e.id, data);
      log('editar', `Portal: ${e.nombres} actualizó sus datos de contacto`, ip, quien);
      return json(res, 200, { ok: true }), true;
    }

    // Cambiar la cuenta bancaria NO se hace directo (evita desvíos de salario si roban una contraseña): se crea una tarea para RR. HH.
    if (p === '/api/portal/cambio-cuenta' && method === 'POST') {
      const b = await readBody(req, 5000);
      const banco = String(b.banco || '').trim().slice(0, 80), tipo = String(b.tipo_cuenta || '').trim().slice(0, 40), num = String(b.numero_cuenta || '').replace(/[^\d-]/g, '').slice(0, 40);
      if (!banco || num.length < 4) throw new HttpError(400, 'Indique el banco y el número de cuenta.');
      insertar('tareas', { titulo: `Verificar cambio de cuenta bancaria de ${e.nombres} ${e.apellidos}`.slice(0, 300), categoria: 'Laboral / PILA', prioridad: 'Alta', estado: 'Pendiente', fecha_limite: hoy(),
        detalle: `Solicitado desde el portal por el usuario «${yo.usuario}».\nNuevo banco: ${banco}\nTipo: ${tipo}\nNúmero: ${num}\n\nAntes de cambiarla, confirme con la persona por teléfono o en persona y pida la certificación bancaria.` });
      log('editar', `Portal: ${e.nombres} solicitó cambio de cuenta bancaria`, ip, quien);
      if (ctx.alertar) ctx.alertar('vacaciones', `cuenta:${e.id}:${Date.now()}`, `🏦 ${e.nombres} ${e.apellidos} pidió cambiar su cuenta bancaria. Verifíquelo antes de modificarla (Tareas).`);
      return json(res, 200, { ok: true }), true;
    }

    if (p === '/api/portal/vacaciones' && method === 'POST') {
      if (e.tipo_contrato === 'Prestación de servicios') throw new HttpError(400, 'Los contratos de prestación de servicios no tienen vacaciones.');
      const b = await readBody(req, 5000);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(b.desde || '') || !/^\d{4}-\d{2}-\d{2}$/.test(b.hasta || '')) throw new HttpError(400, 'Indique las fechas.');
      if (b.desde < hoy()) throw new HttpError(400, 'Las vacaciones deben empezar hoy o después.');
      let id;
      tx(() => {
        const data = ctx.limpiar('vacaciones', { empleado_id: e.id, tipo: 'Disfrute', desde: b.desde, hasta: b.hasta, estado: 'Solicitada', nota: b.nota || null });
        ctx.HOOKS.vacaciones.before(data, null);
        data.solicitada_por = yo.usuario;
        id = insertar('vacaciones', data);
      });
      const v = obtener('vacaciones', id);
      log('crear', `Portal: ${e.nombres} solicitó vacaciones (${v.dias_habiles} días hábiles)`, ip, quien);
      if (ctx.alertar) ctx.alertar('vacaciones', `vac:${id}`, `🏖️ ${e.nombres} ${e.apellidos} solicitó ${v.dias_habiles} días de vacaciones (${v.desde} a ${v.hasta}). Apruébelas en Empleados → Vacaciones.`);
      return json(res, 200, v), true;
    }
    let m = p.match(/^\/api\/portal\/vacaciones\/(\d+)$/);
    if (m && method === 'DELETE') {
      const v = obtener('vacaciones', Number(m[1]));
      if (!v || v.empleado_id !== e.id) throw new HttpError(404, 'Solicitud no encontrada.');
      if (v.estado !== 'Solicitada') throw new HttpError(400, 'Solo puede cancelar solicitudes que aún no han sido revisadas.');
      db.prepare('DELETE FROM vacaciones WHERE id = ?').run(v.id);
      return json(res, 200, { ok: true }), true;
    }

    m = p.match(/^\/api\/portal\/tareas\/(\d+)$/);
    if (m && method === 'PUT') {
      const t = obtener('tareas', Number(m[1]));
      if (!t || t.responsable_id !== e.id) throw new HttpError(404, 'Tarea no encontrada.');
      const b = await readBody(req, 2000);
      if (!['Pendiente', 'En curso', 'Hecha'].includes(b.estado)) throw new HttpError(400, 'Estado no válido.');
      actualizar('tareas', t.id, { estado: b.estado });
      return json(res, 200, { ok: true }), true;
    }
    return false;
  }
  return { rutas };
};
