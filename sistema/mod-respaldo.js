'use strict';
// Rutas y tarea programada del respaldo automático.
const fs = require('node:fs');
const path = require('node:path');
const respaldo = require('./respaldo');

module.exports = function (ctx) {
  const { db, getConfig, estado, log, json, readBody, HttpError, exigirAdmin, ahora, hoy } = ctx;
  const ins = db.prepare('INSERT OR IGNORE INTO config (clave, valor) VALUES (?, ?)');
  for (const [k, v] of [['respaldo_activo', '1'], ['respaldo_hora', '22'], ['respaldo_conservar', '30'], ['respaldo_carpeta', '']]) ins.run(k, v);

  const destino = () => { const c = getConfig().respaldo_carpeta; return c ? path.resolve(c) : path.join(path.dirname(ctx.DATA_DIR), 'respaldos'); };

  function hacer(motivo) {
    try {
      const r = respaldo.respaldar({ db, filesDir: ctx.FILES_DIR, destino: destino(), conservar: getConfig().respaldo_conservar });
      estado('respaldo_ultimo', ahora());
      estado('respaldo_error', '');
      log('respaldo', `Respaldo ${motivo}: ${r.archivo} (${r.archivosNuevos} archivo(s) nuevos)`, '', 'sistema');
      return { ok: true, ...r };
    } catch (e) {
      const msg = e.code === 'EACCES' || e.code === 'EPERM' ? 'No hay permiso para escribir en la carpeta de respaldos.'
        : e.code === 'ENOENT' ? 'La carpeta de respaldos no existe o la unidad (USB/disco) no está conectada.'
          : e.code === 'ENOSPC' ? 'No hay espacio suficiente en el disco de respaldos.' : `Error al respaldar: ${e.message}`;
      estado('respaldo_error', `${ahora()} · ${msg}`);
      log('respaldo_error', msg, '', 'sistema');
      if (ctx.alertar) ctx.alertar('errores', `respaldo-error:${hoy()}`, `⚠️ Falló el respaldo automático: ${msg}`);
      return { ok: false, error: msg };
    }
  }

  // Revisa cada 10 minutos si ya pasó la hora del respaldo de hoy
  function revisar() {
    const c = getConfig();
    if (c.respaldo_activo !== '1') return;
    const ult = c.respaldo_ultimo ? new Date(c.respaldo_ultimo) : null;
    const ultLocal = ult ? new Date(ult.getTime() - ult.getTimezoneOffset() * 60000).toISOString().slice(0, 10) : '';
    if (ultLocal === hoy()) return;
    const err = c.respaldo_error || '';
    if (err && Date.now() - Date.parse(err.slice(0, 24)) < 60 * 60 * 1000) return; // tras un fallo, reintenta cada hora
    if (new Date().getHours() >= Number(c.respaldo_hora || 22)) hacer('automático');
  }

  async function rutas({ req, res, p, method, yo, ip, quien }) {
    if (!p.startsWith('/api/respaldos')) return false;
    exigirAdmin(yo);
    if (p === '/api/respaldos' && method === 'GET') {
      const c = getConfig(), dir = destino();
      return json(res, 200, {
        activo: c.respaldo_activo === '1', hora: Number(c.respaldo_hora), conservar: Number(c.respaldo_conservar), carpeta: c.respaldo_carpeta,
        carpeta_efectiva: dir, ultimo: c.respaldo_ultimo || '', error: c.respaldo_error || '', lista: respaldo.listar(dir).slice(0, 60),
      }), true;
    }
    if (p === '/api/respaldos' && method === 'POST') {
      const r = hacer('manual');
      if (!r.ok) throw new HttpError(500, r.error);
      return json(res, 200, r), true;
    }
    if (p === '/api/respaldos/config' && method === 'PUT') {
      const b = await readBody(req, 5000);
      if (b.carpeta !== undefined) {
        const c = String(b.carpeta || '').trim();
        if (c) {
          if (!path.isAbsolute(c)) throw new HttpError(400, 'Escriba la ruta completa de la carpeta (por ejemplo D:\\Respaldos o la carpeta de Google Drive).');
          try { fs.mkdirSync(c, { recursive: true }); fs.accessSync(c, fs.constants.W_OK); } catch { throw new HttpError(400, 'No se puede escribir en esa carpeta. Revise que exista y que la unidad esté conectada.'); }
          if (path.resolve(c).startsWith(path.resolve(ctx.DATA_DIR))) throw new HttpError(400, 'La carpeta de respaldos no puede estar dentro de la carpeta data.');
        }
        estado('respaldo_carpeta', c);
      }
      if (b.hora !== undefined) { const h = Number(b.hora); if (!(h >= 0 && h <= 23)) throw new HttpError(400, 'Hora no válida.'); estado('respaldo_hora', String(Math.round(h))); }
      if (b.conservar !== undefined) { const n = Number(b.conservar); if (!(n >= 3 && n <= 365)) throw new HttpError(400, 'Conserve entre 3 y 365 copias.'); estado('respaldo_conservar', String(Math.round(n))); }
      if (b.activo !== undefined) estado('respaldo_activo', b.activo ? '1' : '0');
      log('respaldo', 'Configuración de respaldos actualizada', ip, quien);
      return json(res, 200, { ok: true }), true;
    }
    return false;
  }

  return { rutas, periodicas: [{ cada: 10 * 60 * 1000, primera: 90 * 1000, fn: revisar }], hacer };
};
