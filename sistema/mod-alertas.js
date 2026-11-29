'use strict';
// Alertas al celular (Telegram) y por correo. Cada aviso se envía una sola vez (tabla alertas_enviadas).
const notificar = require('./notificar');

const REGLAS = {
  seguridad: 'Bloqueos por intentos fallidos de acceso',
  vencimientos: 'Vencimientos: contratos, documentos, cuentas por pagar, cobros, prestaciones y tareas',
  resenas: 'Reseñas de 1 o 2 estrellas en Google Play',
  ingresos: 'Caída de más del 30 % en los ingresos de Unity Ads',
  vacaciones: 'Solicitudes de vacaciones y de cambio de cuenta bancaria',
  errores: 'Errores en respaldos e integraciones',
  resumen: 'Resumen diario del negocio',
};

module.exports = function (ctx) {
  const { db, getConfig, estado, secreto, ponerSecreto, json, readBody, HttpError, exigirAdmin, log, ahora, hoy } = ctx;
  db.exec(`CREATE TABLE IF NOT EXISTS alertas_enviadas (clave TEXT PRIMARY KEY, fecha TEXT);
    CREATE TABLE IF NOT EXISTS alertas_log (id INTEGER PRIMARY KEY AUTOINCREMENT, fecha TEXT, tipo TEXT, texto TEXT, ok INTEGER, error TEXT);`);
  const ins = db.prepare('INSERT OR IGNORE INTO config (clave, valor) VALUES (?, ?)');
  for (const k of Object.keys(REGLAS)) ins.run(`alerta_${k}`, '1');
  ins.run('resumen_hora', '7');

  const canales = () => {
    const c = getConfig();
    return {
      telegram: secreto('telegram_token') && c.telegram_chat ? { token: secreto('telegram_token'), chat: c.telegram_chat } : null,
      correo: c.smtp_host && c.smtp_usuario && secreto('smtp_clave') && c.smtp_para ? { host: c.smtp_host, puerto: c.smtp_puerto, usuario: c.smtp_usuario, clave: secreto('smtp_clave'), de: c.smtp_de, para: c.smtp_para } : null,
    };
  };

  async function enviar(tipo, texto) {
    const ch = canales();
    const empresa = getConfig().razon_social || 'Impulso Capital Ciudadano';
    const res = {};
    if (ch.telegram) { try { await notificar.telegram(ch.telegram.token, ch.telegram.chat, `${texto}\n\n— ${empresa}`); res.telegram = 'ok'; } catch (e) { res.telegram = e.message; } }
    if (ch.correo) {
      const asunto = `[${empresa}] ${texto.split('\n')[0].replace(/^[^\p{L}\p{N}]+/u, '').slice(0, 90)}`;
      try { await notificar.correo({ ...ch.correo, asunto, texto: `${texto}\n\n— Sistema de gestión de ${empresa}` }); res.correo = 'ok'; } catch (e) { res.correo = e.message; }
    }
    const errores = Object.entries(res).filter(([, v]) => v !== 'ok').map(([k, v]) => `${k}: ${v}`).join(' · ');
    db.prepare('INSERT INTO alertas_log (fecha, tipo, texto, ok, error) VALUES (?, ?, ?, ?, ?)').run(ahora(), tipo, texto.slice(0, 2000), errores || !Object.keys(res).length ? 0 : 1, errores || (Object.keys(res).length ? '' : 'Sin canales configurados'));
    db.prepare('DELETE FROM alertas_log WHERE id NOT IN (SELECT id FROM alertas_log ORDER BY id DESC LIMIT 500)').run();
    return res;
  }

  // Punto de entrada para todo el sistema. Devuelve false si ya se había enviado o la regla está apagada.
  ctx.alertar = (tipo, clave, texto) => {
    if (getConfig()[`alerta_${tipo}`] === '0') return false;
    const ch = canales();
    if (!ch.telegram && !ch.correo) return false;
    const r = db.prepare('INSERT OR IGNORE INTO alertas_enviadas (clave, fecha) VALUES (?, ?)').run(clave, ahora());
    if (!r.changes) return false;
    enviar(tipo, texto).catch((e) => console.error(e));
    return true;
  };

  const existe = (t) => !!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(t);
  const masDias = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
  const fmt = (n) => new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 }).format(Number(n) || 0);
  const ya = (clave) => !!db.prepare('SELECT 1 FROM alertas_enviadas WHERE clave = ?').get(clave);

  function revisar() {
    const c = getConfig(), h = hoy();
    // Vencimientos: se agrupan en un solo mensaje
    if (c.alerta_vencimientos !== '0') {
      const items = [];
      const add = (clave, txt) => { if (!ya(clave)) items.push([clave, txt]); };
      for (const x of db.prepare("SELECT * FROM contratos WHERE fecha_fin BETWEEN ? AND ? AND estado NOT IN ('Terminado', 'Vencido')").all(h, masDias(15))) add(`contrato:${x.id}:${x.fecha_fin}`, `📝 Contrato «${x.titulo}» vence el ${x.fecha_fin}`);
      for (const x of db.prepare('SELECT * FROM documentos WHERE fecha_vencimiento BETWEEN ? AND ?').all(h, masDias(15))) add(`doc:${x.id}:${x.fecha_vencimiento}`, `📁 Documento «${x.nombre}» vence el ${x.fecha_vencimiento}`);
      for (const x of db.prepare("SELECT c.*, t.nombre prov FROM cuentas_pagar c LEFT JOIN terceros t ON t.id = c.tercero_id WHERE c.estado = 'Pendiente' AND c.vencimiento <= ?").all(masDias(3))) add(`cxp:${x.id}:${x.vencimiento}`, `📥 Pagar ${fmt(x.total)} a ${x.prov || 'proveedor'} (${x.concepto}) — ${x.vencimiento < h ? 'VENCIDA' : 'vence'} ${x.vencimiento}`);
      for (const x of db.prepare("SELECT f.*, t.nombre cli FROM facturas f LEFT JOIN terceros t ON t.id = f.tercero_id WHERE f.estado = 'Pendiente' AND f.vencimiento < ?").all(h)) add(`cobro:${x.id}:${x.vencimiento}`, `🧾 Cobro ${x.numero} a ${x.cli || 'cliente'} por ${fmt(x.total)} está vencido desde ${x.vencimiento}`);
      for (const x of db.prepare("SELECT p.*, e.nombres FROM prestaciones p LEFT JOIN empleados e ON e.id = p.empleado_id WHERE p.estado = 'Pendiente' AND p.fecha <= ?").all(masDias(5))) add(`pre:${x.id}:${x.fecha}`, `💼 ${x.tipo} ${x.periodo} de ${x.nombres || ''}: ${fmt(x.valor)}, fecha límite ${x.fecha}`);
      for (const x of db.prepare("SELECT * FROM tareas WHERE estado <> 'Hecha' AND fecha_limite IS NOT NULL AND fecha_limite <> '' AND fecha_limite <= CASE WHEN categoria LIKE 'Tributaria%' THEN ? ELSE ? END").all(masDias(5), masDias(1))) add(`tarea:${x.id}:${x.fecha_limite}`, `✅ Tarea «${x.titulo}» — ${x.fecha_limite < h ? 'ATRASADA' : 'límite'} ${x.fecha_limite}`);
      if (items.length && (canales().telegram || canales().correo)) {
        const ins2 = db.prepare('INSERT OR IGNORE INTO alertas_enviadas (clave, fecha) VALUES (?, ?)');
        for (const [k] of items) ins2.run(k, ahora());
        enviar('vencimientos', `⏰ Vencimientos próximos (${items.length})\n\n${items.map((x) => '• ' + x[1]).join('\n')}`).catch(() => {});
      }
    }
    // Reseñas malas
    if (existe('play_resenas')) {
      const hace3 = new Date(Date.now() - 3 * 864e5).toISOString();
      for (const r of db.prepare('SELECT * FROM play_resenas WHERE estrellas <= 2 AND fecha >= ? AND respondida = 0').all(hace3)) {
        ctx.alertar('resenas', `resena:${r.id}`, `⭐ Reseña de ${r.estrellas} estrella(s) en Google Play (${r.autor}${r.version ? ', v' + r.version : ''}):\n«${r.texto.slice(0, 500)}»\n\nRespóndala desde Juegos → Google Play.`);
      }
    }
    // Caída de ingresos de Unity
    if (existe('unity_stats')) {
      const ayer = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
      const dAyer = db.prepare('SELECT COALESCE(SUM(ingresos), 0) t FROM unity_stats WHERE fecha = ?').get(ayer).t;
      const prom = db.prepare('SELECT COALESCE(SUM(ingresos), 0) / 7.0 t FROM unity_stats WHERE fecha < ? AND fecha >= ?').get(ayer, new Date(Date.now() - 8 * 864e5).toISOString().slice(0, 10)).t;
      if (prom >= 1 && dAyer < prom * 0.7 && new Date().getHours() >= 10) {
        ctx.alertar('ingresos', `unity-caida:${ayer}`, `📉 Los ingresos de Unity Ads de ayer (US$ ${dAyer.toFixed(2)}) cayeron ${Math.round((1 - dAyer / prom) * 100)} % frente al promedio de la semana (US$ ${prom.toFixed(2)}). Revise si hubo cambios en el juego o en la configuración de anuncios.`);
      }
    }
    // Resumen diario
    if (c.alerta_resumen !== '0' && new Date().getHours() >= Number(c.resumen_hora || 7) && !ya(`resumen:${h}`)) {
      const ayer = new Date(Date.now() - 864e5);
      const ay = new Date(ayer - ayer.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
      const mov = db.prepare("SELECT COALESCE(SUM(CASE WHEN tipo = 'Ingreso' THEN valor END), 0) i, COALESCE(SUM(CASE WHEN tipo = 'Gasto' THEN valor END), 0) g FROM movimientos WHERE fecha LIKE ?").get(h.slice(0, 7) + '-%');
      const lineas = [`☀️ Resumen del ${h}`, '', `Mes en curso: ingresos ${fmt(mov.i)} · gastos ${fmt(mov.g)} · resultado ${fmt(mov.i - mov.g)}`];
      if (existe('unity_stats')) { const u = db.prepare('SELECT COALESCE(SUM(ingresos), 0) t, COALESCE(SUM(vistas), 0) v FROM unity_stats WHERE fecha = ?').get(ay); if (u.v) lineas.push(`Unity Ads ayer: US$ ${u.t.toFixed(2)} (${u.v} anuncios vistos)`); }
      if (existe('play_stats')) { const pz = db.prepare('SELECT fecha, SUM(instalaciones) i, SUM(desinstalaciones) d FROM play_stats GROUP BY fecha ORDER BY fecha DESC LIMIT 1').get(); if (pz) lineas.push(`Google Play (${pz.fecha}): ${pz.i} instalaciones, ${pz.d} desinstalaciones`); }
      if (existe('ga_diario')) { const g = db.prepare('SELECT * FROM ga_diario ORDER BY fecha DESC LIMIT 1').get(); if (g) lineas.push(`Jugadores activos (${g.fecha}): ${g.activos} · nuevos ${g.nuevos}`); }
      const tareas = db.prepare("SELECT COUNT(*) n FROM tareas WHERE estado <> 'Hecha' AND fecha_limite <= ?").get(h).n;
      const vac = db.prepare("SELECT COUNT(*) n FROM vacaciones WHERE estado = 'Solicitada'").get().n;
      if (tareas) lineas.push(`Tareas para hoy o atrasadas: ${tareas}`);
      if (vac) lineas.push(`Solicitudes de vacaciones por aprobar: ${vac}`);
      ctx.alertar('resumen', `resumen:${h}`, lineas.join('\n'));
    }
    db.prepare('DELETE FROM alertas_enviadas WHERE fecha < ?').run(new Date(Date.now() - 400 * 864e5).toISOString());
  }

  async function rutas({ req, res, p, method, yo, ip, quien }) {
    if (!p.startsWith('/api/alertas')) return false;
    exigirAdmin(yo);
    if (p === '/api/alertas' && method === 'GET') {
      const c = getConfig();
      return json(res, 200, {
        reglas: Object.entries(REGLAS).map(([k, l]) => ({ clave: k, nombre: l, activa: c[`alerta_${k}`] !== '0' })), resumen_hora: Number(c.resumen_hora || 7),
        telegram: { configurado: !!secreto('telegram_token'), chat: c.telegram_chat || '', chat_nombre: c.telegram_chat_nombre || '' },
        correo: { host: c.smtp_host || '', puerto: c.smtp_puerto || '465', usuario: c.smtp_usuario || '', de: c.smtp_de || '', para: c.smtp_para || '', clave_guardada: !!secreto('smtp_clave') },
        log: db.prepare('SELECT fecha, tipo, texto, ok, error FROM alertas_log ORDER BY id DESC LIMIT 30').all(),
      }), true;
    }
    if (p === '/api/alertas' && method === 'PUT') {
      const b = await readBody(req, 10000);
      for (const k of Object.keys(REGLAS)) if (b.reglas && b.reglas[k] !== undefined) estado(`alerta_${k}`, b.reglas[k] ? '1' : '0');
      if (b.resumen_hora !== undefined) { const hh = Number(b.resumen_hora); if (!(hh >= 0 && hh <= 23)) throw new HttpError(400, 'Hora no válida.'); estado('resumen_hora', String(Math.round(hh))); }
      if (b.telegram_token) { if (!/^\d{5,15}:[A-Za-z0-9_-]{20,80}$/.test(String(b.telegram_token).trim())) throw new HttpError(400, 'El token del bot no tiene el formato de Telegram (números:letras).'); ponerSecreto('telegram_token', String(b.telegram_token).trim()); }
      if (b.borrar_telegram) { ponerSecreto('telegram_token', ''); estado('telegram_chat', ''); estado('telegram_chat_nombre', ''); }
      if (b.telegram_chat !== undefined) estado('telegram_chat', String(b.telegram_chat || '').replace(/[^\d-]/g, '').slice(0, 20));
      for (const k of ['smtp_host', 'smtp_puerto', 'smtp_usuario', 'smtp_de', 'smtp_para']) if (b[k] !== undefined) estado(k, String(b[k] || '').replace(/[\r\n]/g, '').trim().slice(0, 300));
      if (b.smtp_clave) ponerSecreto('smtp_clave', String(b.smtp_clave));
      if (b.borrar_correo) ponerSecreto('smtp_clave', '');
      log('integraciones', 'Configuración de alertas actualizada', ip, quien);
      return json(res, 200, { ok: true }), true;
    }
    if (p === '/api/alertas/detectar-chat' && method === 'POST') {
      const token = secreto('telegram_token');
      if (!token) throw new HttpError(400, 'Primero guarde el token del bot.');
      let chat;
      try { chat = await notificar.detectarChat(token); } catch (e) { throw new HttpError(502, e.message); }
      estado('telegram_chat', chat.id); estado('telegram_chat_nombre', chat.nombre);
      return json(res, 200, chat), true;
    }
    if (p === '/api/alertas/prueba' && method === 'POST') {
      const ch = canales();
      if (!ch.telegram && !ch.correo) throw new HttpError(400, 'Configure al menos Telegram o el correo.');
      const r = await enviar('prueba', '🔔 Prueba de alertas: si recibe este mensaje, las alertas del sistema de gestión están funcionando.');
      return json(res, 200, r), true;
    }
    return false;
  }

  return { rutas, periodicas: [{ cada: 15 * 60 * 1000, primera: 3 * 60 * 1000, fn: revisar }], revisar, enviar, REGLAS };
};
