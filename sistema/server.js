'use strict';
// IMPULSO CAPITAL CIUDADANO S.A.S. — Sistema de gestión empresarial
// Servidor sin dependencias externas (Node.js 22.13 o superior).
process.removeAllListeners('warning'); // oculta el aviso "SQLite is experimental"

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const { RESOURCES, CAT, HONORARIOS, MIGRACIONES } = require('./schema');
const nomina = require('./nomina');
const validar = require('./validar');
const unity = require('./unity');
const gplay = require('./googleplay');
const totp = require('./totp');

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '127.0.0.1';
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(__dirname, 'data'));
const FILES_DIR = path.join(DATA_DIR, 'archivos');
const PUBLIC_DIR = path.join(__dirname, 'public');
const COOKIE_SECURE = process.env.COOKIE_SECURE === '1';
const COOKIE = 'icc_sesion';
const MAX_FALLOS = 5;
const BLOQUEO_MS = 15 * 60 * 1000;
const SESION_MAX_MS = 12 * 60 * 60 * 1000;
const MAX_ARCHIVO = 15 * 1024 * 1024;

fs.mkdirSync(FILES_DIR, { recursive: true });

// Modo oculto (inicio automático): todo lo que el servidor escribe va a data/servidor.log (máx. ~5 MB).
if (process.env.LOG_FILE) {
  const archivo = path.resolve(process.env.LOG_FILE);
  try { if (fs.statSync(archivo).size > 5 * 1024 * 1024) fs.renameSync(archivo, archivo + '.anterior'); } catch { /* aún no existe */ }
  const escribir = (nivel) => (...a) => { try { fs.appendFileSync(archivo, `[${new Date().toISOString()}] ${nivel}${a.map((x) => (x instanceof Error ? x.stack : typeof x === 'string' ? x : JSON.stringify(x))).join(' ')}\n`); } catch { /* disco lleno o sin permiso */ } };
  console.log = escribir(''); console.error = escribir('ERROR ');
}
const ARCHIVO_PID = path.join(DATA_DIR, 'servidor.pid');
const ARCHIVO_CODIGO = path.join(DATA_DIR, 'CODIGO-INSTALACION.txt');

// ───────────────────────── Base de datos ─────────────────────────
const db = new DatabaseSync(path.join(DATA_DIR, 'empresa.db'));
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;
  CREATE TABLE IF NOT EXISTS cuenta (id INTEGER PRIMARY KEY CHECK (id = 1), numero TEXT NOT NULL,
    hash TEXT NOT NULL, sal TEXT NOT NULL, creado TEXT, clave_cambiada TEXT);
  CREATE TABLE IF NOT EXISTS sesiones (token TEXT PRIMARY KEY, creado INTEGER, ultimo INTEGER, ip TEXT, agente TEXT);
  CREATE TABLE IF NOT EXISTS intentos (clave TEXT PRIMARY KEY, fallos INTEGER, bloqueado_hasta INTEGER);
  CREATE TABLE IF NOT EXISTS bitacora (id INTEGER PRIMARY KEY AUTOINCREMENT, fecha TEXT, accion TEXT, detalle TEXT, ip TEXT);
  CREATE TABLE IF NOT EXISTS config (clave TEXT PRIMARY KEY, valor TEXT);
  CREATE TABLE IF NOT EXISTS nomina_periodos (id INTEGER PRIMARY KEY AUTOINCREMENT, periodo TEXT UNIQUE,
    estado TEXT, creado TEXT, pagado TEXT, totales TEXT, movimientos TEXT);
  CREATE TABLE IF NOT EXISTS nomina_detalle (id INTEGER PRIMARY KEY AUTOINCREMENT,
    periodo_id INTEGER REFERENCES nomina_periodos(id) ON DELETE CASCADE, empleado_id INTEGER,
    empleado TEXT, novedades TEXT, calculo TEXT, UNIQUE (periodo_id, empleado_id));
`);

db.exec(`CREATE TABLE IF NOT EXISTS usuarios (id INTEGER PRIMARY KEY AUTOINCREMENT, usuario TEXT UNIQUE NOT NULL,
  nombre TEXT, empleado_id INTEGER, rol TEXT, permisos TEXT, hash TEXT NOT NULL, sal TEXT NOT NULL, activo INTEGER DEFAULT 1,
  debe_cambiar INTEGER DEFAULT 1, creado TEXT, ultimo_acceso TEXT, clave_cambiada TEXT)`);
function agregarColumna(tabla, col, tipo) {
  if (!db.prepare(`PRAGMA table_info(${tabla})`).all().some((c) => c.name === col)) db.exec(`ALTER TABLE ${tabla} ADD COLUMN ${col} ${tipo}`);
}
agregarColumna('sesiones', 'usuario_id', 'INTEGER');
agregarColumna('bitacora', 'usuario', 'TEXT');
for (const t of ['cuenta', 'usuarios']) {
  agregarColumna(t, 'totp_secreto', 'TEXT'); agregarColumna(t, 'totp_pendiente', 'TEXT'); agregarColumna(t, 'totp_activo', 'INTEGER');
  agregarColumna(t, 'totp_ultimo', 'INTEGER'); agregarColumna(t, 'totp_respaldo', 'TEXT');
}
db.prepare("INSERT OR IGNORE INTO config (clave, valor) VALUES ('exigir_2fa_admin', '0')").run();

// ─── Usuarios y permisos ───
// Niveles por módulo: 'no' (sin acceso), 'ver' (solo lectura), 'editar' (crear, modificar, eliminar).
const MODULOS = {
  panel: 'Panel principal', contabilidad: 'Contabilidad', facturas: 'Facturación y cobros', terceros: 'Clientes y proveedores',
  empleados: 'Empleados', nomina: 'Nómina', contratos: 'Contratos', documentos: 'Documentos', juegos: 'Juegos y proyectos',
  marketing: 'Marketing', tareas: 'Tareas y obligaciones', configuracion: 'Configuración de la empresa',
};
const MOD_RECURSO = { horas: 'empleados', vacaciones: 'empleados', prestaciones: 'nomina', cuentas_pagar: 'contabilidad', presupuestos: 'contabilidad', activos: 'contabilidad', reembolsos: 'contabilidad', movimientos: 'contabilidad', facturas: 'facturas', terceros: 'terceros', empleados: 'empleados', contratos: 'contratos', documentos: 'documentos', juegos: 'juegos', campanas: 'marketing', publicaciones: 'marketing', tareas: 'tareas' };
const NIVEL = { no: 0, ver: 1, editar: 2 };
const todos = (n) => Object.fromEntries(Object.keys(MODULOS).map((k) => [k, n]));
const ROLES = {
  Administrador: { descripcion: 'Acceso total, incluida la gestión de usuarios, la bitácora y los respaldos.', permisos: todos('editar') },
  Contador: { descripcion: 'Finanzas, nómina e impuestos.', permisos: { ...todos('no'), panel: 'ver', contabilidad: 'editar', facturas: 'editar', terceros: 'editar', empleados: 'ver', nomina: 'editar', contratos: 'ver', documentos: 'editar', tareas: 'editar', configuracion: 'ver' } },
  'Recursos humanos': { descripcion: 'Empleados, nómina y contratos.', permisos: { ...todos('no'), panel: 'ver', empleados: 'editar', nomina: 'editar', contratos: 'editar', documentos: 'editar', tareas: 'editar' } },
  Marketing: { descripcion: 'Campañas, calendario de contenido y juegos.', permisos: { ...todos('no'), panel: 'ver', marketing: 'editar', juegos: 'editar', terceros: 'ver', documentos: 'ver', tareas: 'editar' } },
  Desarrollo: { descripcion: 'Juegos, tareas y documentos de proyecto.', permisos: { ...todos('no'), panel: 'ver', juegos: 'editar', marketing: 'ver', documentos: 'ver', tareas: 'editar' } },
  Consulta: { descripcion: 'Solo lectura de la operación, sin nómina ni configuración.', permisos: { ...todos('ver'), nomina: 'no', configuracion: 'no' } },
  Personalizado: { descripcion: 'Permisos elegidos uno a uno.', permisos: todos('no') },
};
function normPermisos(rol, p) {
  const base = (ROLES[rol] || ROLES.Personalizado).permisos;
  if (rol !== 'Personalizado') return { ...base };
  const out = {};
  for (const k of Object.keys(MODULOS)) out[k] = NIVEL[p && p[k]] !== undefined ? p[k] : 'no';
  return out;
}
const normUsuario = (s) => String(s || '').trim().toLowerCase().slice(0, 40);

const colType = (t) => (t === 'money' || t === 'number' ? 'REAL' : t === 'int' || t === 'bool' || t === 'ref' ? 'INTEGER' : 'TEXT');
for (const [name, def] of Object.entries(RESOURCES)) {
  db.exec(`CREATE TABLE IF NOT EXISTS ${name} (id INTEGER PRIMARY KEY AUTOINCREMENT, creado TEXT, actualizado TEXT)`);
  const existing = new Set(db.prepare(`PRAGMA table_info(${name})`).all().map((c) => c.name));
  for (const f of def.fields) {
    if (!existing.has(f.k)) db.exec(`ALTER TABLE ${name} ADD COLUMN ${f.k} ${colType(f.type)}`);
  }
}

// Parámetros de México (2026). «nit» guarda el RFC de la empresa y «trm» el tipo de cambio en pesos por dólar.
const CONFIG_DEFAULT = {
  razon_social: 'IMPULSO CAPITAL CIUDADANO S.A.S.', nit: '', direccion: '', ciudad: '', telefono: '', email: '',
  representante: '', representante_doc: '', registro_patronal: '', actividad: 'Desarrollo y publicación de videojuegos', codigo_postal: '', estado: '',
  regimen: '601 General de Ley Personas Morales', prefijo_factura: 'NC-', sesion_minutos: '30', sabado_habil: '0', periodicidad_nomina: 'Mensual',
  salario_minimo: '315.04', salario_minimo_frontera: '440.87', zona_frontera: '0', uma: '117.31', prima_riesgo: '0.54355',
  isn_tasa: '3', subsidio_mensual: '535.65', subsidio_tope: '11492.66', horas_dia: '8', aguinaldo_dias: '15', prima_vacacional: '25',
  trm: '18.50', coeficiente_utilidad: '0', perdidas_fiscales: '0', ptu_pagada: '0',
};
const insCfg = db.prepare('INSERT OR IGNORE INTO config (clave, valor) VALUES (?, ?)');
for (const [k, v] of Object.entries(CONFIG_DEFAULT)) insCfg.run(k, v);
// Bases creadas con la versión colombiana: tipo de cambio y régimen a valores de México
if (Number(db.prepare("SELECT valor FROM config WHERE clave = 'trm'").get()?.valor) > 100) db.prepare("UPDATE config SET valor = '18.50' WHERE clave = 'trm'").run();
if (!/^\d{3} /.test(db.prepare("SELECT valor FROM config WHERE clave = 'regimen'").get()?.valor || '')) db.prepare("UPDATE config SET valor = '601 General de Ley Personas Morales' WHERE clave = 'regimen'").run();
db.prepare("UPDATE config SET valor = 'NC-' WHERE clave = 'prefijo_factura' AND valor = 'CC-' AND NOT EXISTS (SELECT 1 FROM facturas)").run();
// Datos guardados con la versión colombiana → catálogos de México
for (const m of MIGRACIONES) {
  const up = db.prepare(`UPDATE ${m.tabla} SET ${m.campo} = ? WHERE ${m.campo} = ?`);
  for (const [viejo, nuevo] of Object.entries(m.mapa)) up.run(nuevo, viejo);
}

// Integraciones: claves privadas (nunca salen del servidor) y estadísticas descargadas
db.exec(`
  CREATE TABLE IF NOT EXISTS secretos (clave TEXT PRIMARY KEY, valor TEXT);
  CREATE TABLE IF NOT EXISTS unity_stats (fecha TEXT, game_id TEXT, plataforma TEXT, ingresos REAL, vistas INTEGER,
    inicios INTEGER, solicitudes INTEGER, disponibles INTEGER, PRIMARY KEY (fecha, game_id, plataforma));
`);
const secreto = (k) => { const r = db.prepare('SELECT valor FROM secretos WHERE clave = ?').get(k); return r ? r.valor : ''; };
const ponerSecreto = (k, v) => (v ? db.prepare('INSERT INTO secretos (clave, valor) VALUES (?, ?) ON CONFLICT(clave) DO UPDATE SET valor = excluded.valor').run(k, v)
  : db.prepare('DELETE FROM secretos WHERE clave = ?').run(k));
const estado = (k, v) => db.prepare('INSERT INTO config (clave, valor) VALUES (?, ?) ON CONFLICT(clave) DO UPDATE SET valor = excluded.valor').run(k, v);
for (const [k, v] of [['unity_org_id', ''], ['unity_contabilizar', '1'], ['play_bucket', ''], ['play_contabilizar', '1']]) insCfg.run(k, v);
db.exec(`
  CREATE TABLE IF NOT EXISTS play_stats (paquete TEXT, fecha TEXT, instalaciones INTEGER, desinstalaciones INTEGER, actualizaciones INTEGER,
    activos INTEGER, total INTEGER, calificacion_dia REAL, calificacion_total REAL, PRIMARY KEY (paquete, fecha));
  CREATE TABLE IF NOT EXISTS play_ventas (fecha TEXT, paquete TEXT, producto TEXT, moneda TEXT, pedidos INTEGER, monto REAL,
    PRIMARY KEY (fecha, paquete, producto, moneda));
  CREATE TABLE IF NOT EXISTS play_resenas (id TEXT PRIMARY KEY, paquete TEXT, autor TEXT, estrellas INTEGER, texto TEXT, idioma TEXT,
    version TEXT, dispositivo TEXT, fecha TEXT, respondida INTEGER);
`);
agregarColumna('play_resenas', 'respuesta', 'TEXT');

// Juego inicial de ejemplo
if (db.prepare('SELECT COUNT(*) n FROM juegos').get().n === 0) {
  db.prepare(`INSERT INTO juegos (nombre, plataforma, estado, genero, motor, monetizacion, creado, actualizado)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run('Último Refugio', 'Android', 'Publicado', 'Supervivencia / zombis · multijugador',
    'Otro', 'Unity Ads + compras in-app (Google Play)', ahora(), ahora());
}

function ahora() { return new Date().toISOString(); }
function hoy() { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); }
function getConfig() {
  const o = {};
  for (const r of db.prepare('SELECT clave, valor FROM config').all()) o[r.clave] = r.valor;
  return o;
}
function log(accion, detalle, ip, usuario) {
  db.prepare('INSERT INTO bitacora (fecha, accion, detalle, ip, usuario) VALUES (?, ?, ?, ?, ?)').run(ahora(), accion, String(detalle || '').slice(0, 500), ip || '', usuario || '');
}
function tx(fn) {
  db.exec('BEGIN');
  try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; }
}

// ───────────────────────── Seguridad ─────────────────────────
const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');
const normNumero = (s) => String(s || '').replace(/[\s.]/g, '').toUpperCase().slice(0, 40);
function hashClave(clave, sal) {
  return crypto.scryptSync(String(clave), Buffer.from(sal, 'hex'), 64, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }).toString('hex');
}
function validarClave(c) {
  c = String(c || '');
  if (c.length < 10) return 'La contraseña debe tener al menos 10 caracteres.';
  if (!/[a-zA-Z]/.test(c) || !/\d/.test(c)) return 'La contraseña debe combinar letras y números.';
  if (c.length > 200) return 'La contraseña es demasiado larga.';
  return null;
}
function guardarClave(numero, clave, nueva) {
  const sal = crypto.randomBytes(16).toString('hex');
  const hash = hashClave(clave, sal);
  if (nueva) db.prepare('INSERT INTO cuenta (id, numero, hash, sal, creado, clave_cambiada) VALUES (1, ?, ?, ?, ?, ?)').run(numero, hash, sal, ahora(), ahora());
  else db.prepare('UPDATE cuenta SET numero = ?, hash = ?, sal = ?, clave_cambiada = ? WHERE id = 1').run(numero, hash, sal, ahora());
}
function bloqueo(clave) {
  const r = db.prepare('SELECT * FROM intentos WHERE clave = ?').get(clave);
  return r && r.bloqueado_hasta > Date.now() ? r.bloqueado_hasta : 0;
}
function registrarFallo(clave) {
  const r = db.prepare('SELECT * FROM intentos WHERE clave = ?').get(clave);
  const fallos = (r && r.bloqueado_hasta && r.bloqueado_hasta <= Date.now() ? 0 : r ? r.fallos : 0) + 1;
  const hasta = fallos >= MAX_FALLOS ? Date.now() + BLOQUEO_MS : 0;
  db.prepare('INSERT INTO intentos (clave, fallos, bloqueado_hasta) VALUES (?, ?, ?) ON CONFLICT(clave) DO UPDATE SET fallos = excluded.fallos, bloqueado_hasta = excluded.bloqueado_hasta')
    .run(clave, hasta ? 0 : fallos, hasta);
  return hasta;
}
function crearSesion(res, req, uid = null) {
  const token = crypto.randomBytes(32).toString('hex');
  db.prepare('INSERT INTO sesiones (token, creado, ultimo, ip, agente, usuario_id) VALUES (?, ?, ?, ?, ?, ?)')
    .run(sha256(token), Date.now(), Date.now(), ipDe(req), String(req.headers['user-agent'] || '').slice(0, 200), uid);
  res.setHeader('Set-Cookie', `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Strict${esHttps(req) ? '; Secure' : ''}`);
}
function sesionActual(req) {
  const m = String(req.headers.cookie || '').match(new RegExp(`(?:^|;\\s*)${COOKIE}=([a-f0-9]{64})`));
  if (!m) return null;
  const token = sha256(m[1]);
  const s = db.prepare('SELECT * FROM sesiones WHERE token = ?').get(token);
  if (!s) return null;
  const inactividad = (Number(getConfig().sesion_minutos) || 30) * 60 * 1000;
  if (Date.now() - s.ultimo > inactividad || Date.now() - s.creado > SESION_MAX_MS) {
    db.prepare('DELETE FROM sesiones WHERE token = ?').run(token);
    return null;
  }
  db.prepare('UPDATE sesiones SET ultimo = ? WHERE token = ?').run(Date.now(), token);
  return { token, uid: s.usuario_id || null };
}
// Quién hace la solicitud y qué puede hacer
function actorDe(ses) {
  const exigido = db.prepare("SELECT valor FROM config WHERE clave = 'exigir_2fa_admin'").get()?.valor === '1';
  if (!ses.uid) {
    const c = db.prepare('SELECT totp_activo FROM cuenta WHERE id = 1').get() || {};
    return { principal: true, admin: true, uid: null, usuario: 'admin', nombre: 'Administrador principal', rol: 'Administrador', permisos: todos('editar'), debe_cambiar: false, empleado_id: null,
      tiene_2fa: !!c.totp_activo, debe_2fa: exigido && !c.totp_activo };
  }
  const u = db.prepare('SELECT * FROM usuarios WHERE id = ?').get(ses.uid);
  if (!u || !u.activo) return null;
  const admin = u.rol === 'Administrador';
  return { principal: false, admin, uid: u.id, usuario: u.usuario, nombre: u.nombre, rol: u.rol, empleado_id: u.empleado_id,
    permisos: admin ? todos('editar') : normPermisos(u.rol, JSON.parse(u.permisos || '{}')), debe_cambiar: !!u.debe_cambiar,
    tiene_2fa: !!u.totp_activo, debe_2fa: exigido && admin && !u.totp_activo };
}
function exigir(a, mod, nivel) {
  if (a.admin) return;
  if ((NIVEL[a.permisos[mod]] || 0) < NIVEL[nivel]) {
    throw new HttpError(403, `No tiene permiso para ${nivel === 'editar' ? 'modificar' : 'ver'} «${MODULOS[mod]}». Pídaselo al administrador.`);
  }
}
function exigirAdmin(a) { if (!a.admin) throw new HttpError(403, 'Solo un administrador puede hacer esto.'); }
function usuarioPublico(u) {
  return { id: u.id, usuario: u.usuario, nombre: u.nombre, empleado_id: u.empleado_id, rol: u.rol, activo: u.activo,
    debe_cambiar: u.debe_cambiar, creado: u.creado, ultimo_acceso: u.ultimo_acceso, permisos: normPermisos(u.rol, JSON.parse(u.permisos || '{}')), tiene_2fa: !!u.totp_activo };
}
// Detrás de un proxy local (Tailscale Serve, Caddy…) la conexión llega desde esta misma máquina:
// solo en ese caso se confía en las cabeceras X-Forwarded-*.
const esLocal = (req) => ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress);
function ipDe(req) {
  const xff = esLocal(req) && req.headers['x-forwarded-for'];
  if (xff) return String(xff).split(',')[0].trim().slice(0, 64);
  return String(req.socket.remoteAddress || '').replace(/^::ffff:/, '');
}
const esHttps = (req) => COOKIE_SECURE || !!req.socket.encrypted || (esLocal(req) && req.headers['x-forwarded-proto'] === 'https');
const hostDe = (req) => (esLocal(req) && req.headers['x-forwarded-host']) || req.headers.host;

// Código de instalación: impide que alguien con acceso a la red configure el sistema antes que usted.
let CODIGO_INSTALACION = null;
function hayCuenta() { return !!db.prepare('SELECT 1 FROM cuenta WHERE id = 1').get(); }

// ───────────────────────── Utilidades HTTP ─────────────────────────
const SEC_HEADERS = {
  'Content-Security-Policy': "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
};
class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
function json(res, status, obj) {
  res.writeHead(status, { ...SEC_HEADERS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(obj));
}
function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) { reject(new HttpError(413, 'La solicitud es demasiado grande.')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch { reject(new HttpError(400, 'JSON inválido.')); }
    });
    req.on('error', reject);
  });
}

// ───────────────────────── Recursos genéricos ─────────────────────────
function limpiar(name, body, previo) {
  const def = RESOURCES[name];
  const out = {};
  for (const f of def.fields) {
    if (f.sys) continue;
    let v = body[f.k];
    if (v === undefined) { if (previo) continue; v = null; }
    // Al crear, los campos sin valor toman su valor por defecto (igual que en el formulario)
    if (!previo && (v === null || v === '') && f.def !== undefined) v = f.def === '@hoy' ? hoy() : f.def;
    if (v === '' || v === null) v = null;
    else switch (f.type) {
      case 'money': case 'number': v = Number(String(v).replace(/,/g, '.')); if (!Number.isFinite(v)) throw new HttpError(400, `"${f.label}" debe ser un número.`); if (f.type === 'money') v = Math.round(v * 100) / 100; break;
      case 'int': v = Math.round(Number(v)); if (!Number.isFinite(v)) throw new HttpError(400, `"${f.label}" debe ser un número entero.`); break;
      case 'bool': v = v === true || v === 1 || v === '1' || v === 'true' ? 1 : 0; break;
      case 'date': v = String(v); if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new HttpError(400, `"${f.label}" debe ser una fecha válida.`); break;
      case 'select': v = String(v); if (!f.options.includes(v)) throw new HttpError(400, `Valor no permitido en "${f.label}".`); break;
      case 'ref': {
        v = Math.round(Number(v));
        if (!db.prepare(`SELECT 1 FROM ${f.ref} WHERE id = ?`).get(v)) throw new HttpError(400, `El registro elegido en "${f.label}" no existe.`);
        break;
      }
      case 'email': v = String(v).trim().slice(0, 200); if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) throw new HttpError(400, `"${f.label}" no es un correo válido.`); break;
      case 'url': v = String(v).trim().slice(0, 500); if (!/^https?:\/\//i.test(v)) throw new HttpError(400, `"${f.label}" debe empezar por http:// o https://`); break;
      case 'textarea': v = String(v).slice(0, 20000); break;
      default: v = String(v).trim().slice(0, 300);
    }
    if (f.type === 'bool' && v === null) v = 0;
    out[f.k] = v;
  }
  const merged = { ...(previo || {}), ...out };
  for (const f of def.fields) {
    if (f.required && (merged[f.k] === null || merged[f.k] === undefined || merged[f.k] === '')) throw new HttpError(400, `El campo "${f.label}" es obligatorio.`);
  }
  return out;
}
function publico(name, row) {
  if (!row) return row;
  for (const f of RESOURCES[name].fields) if (f.secret) delete row[f.k];
  return row;
}
function insertar(name, data) {
  data = { ...data, creado: ahora(), actualizado: ahora() };
  const keys = Object.keys(data);
  const info = db.prepare(`INSERT INTO ${name} (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`).run(...keys.map((k) => data[k]));
  return Number(info.lastInsertRowid);
}
function actualizar(name, id, data) {
  data = { ...data, actualizado: ahora() };
  const keys = Object.keys(data);
  db.prepare(`UPDATE ${name} SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`).run(...keys.map((k) => data[k]), id);
}
const obtener = (name, id) => db.prepare(`SELECT * FROM ${name} WHERE id = ?`).get(id);

// Reglas de negocio por módulo
// Valida identificadores de México solo cuando cambian (los registros antiguos se pueden seguir editando)
function validarIds(data, previo, reglas) {
  for (const [k, fn, norm] of reglas) {
    if (data[k] === undefined || data[k] === null) continue;
    data[k] = norm(data[k]);
    if (data[k] === '') { data[k] = null; continue; }
    if (previo && previo[k] === data[k]) continue;
    const err = fn(data[k]);
    if (err) throw new HttpError(400, err);
  }
}
const HOOKS = {
  empleados: {
    before(data, previo) {
      validarIds(data, previo, [['documento', validar.curp, validar.mayus], ['rfc', validar.rfc, validar.mayus], ['nss', validar.nss, validar.soloDigitos],
        ['numero_cuenta', validar.cuentaDeposito, validar.soloDigitos], ['codigo_postal', validar.codigoPostal, validar.soloDigitos]]);
      const m = { ...(previo || {}), ...data };
      // RFC y CURP comparten la fecha de nacimiento (posiciones 5 a 10)
      if (data.rfc && m.documento && data.rfc.length === 13 && (!previo || previo.rfc !== data.rfc || previo.documento !== m.documento) && data.rfc.slice(4, 10) !== String(m.documento).slice(4, 10)) throw new HttpError(400, 'La fecha del RFC no coincide con la de la CURP (posiciones 5 a 10).');
      if (data.numero_cuenta && data.numero_cuenta.length === 18 && !m.banco) data.banco = validar.bancoDeClabe(data.numero_cuenta) || null;
    },
  },
  terceros: {
    before(data, previo) {
      const m = { ...(previo || {}), ...data };
      if (m.tipo_doc !== 'Extranjero (sin RFC)') validarIds(data, previo && previo.tipo_doc === m.tipo_doc ? previo : null, [['identificacion', validar.rfc, validar.mayus]]);
      if (m.pais === null || m.pais === undefined || /^m[eé]xico$/i.test(m.pais)) validarIds(data, previo, [['codigo_postal', validar.codigoPostal, validar.soloDigitos]]);
    },
  },
  movimientos: {
    before(data, previo) { if (!previo) data.origen = 'manual'; validarIds(data, previo, [['folio_fiscal', validar.uuidCfdi, validar.mayus]]); },
  },
  facturas: {
    before(data, previo) {
      validarIds(data, previo, [['folio_fiscal', validar.uuidCfdi, validar.mayus]]);
      const m = { ...(previo || {}), ...data };
      const sub = Number(m.subtotal) || 0;
      const iva = Math.round(sub * (Number(m.iva_pct) || 0)) / 100;
      data.total = Math.round((sub + iva - (Number(m.retencion) || 0)) * 100) / 100;
      if (!m.numero) {
        const pref = getConfig().prefijo_factura || '';
        const n = db.prepare('SELECT COUNT(*) n FROM facturas').get().n + 1;
        let num = n, cand;
        do { cand = `${pref}${String(num++).padStart(4, '0')}`; } while (db.prepare('SELECT 1 FROM facturas WHERE numero = ?').get(cand));
        data.numero = cand;
      }
      if (m.estado === 'Pagada' && !m.fecha_pago) data.fecha_pago = hoy();
    },
    after(id) {
      const f = obtener('facturas', id);
      const mov = f.movimiento_id ? obtener('movimientos', f.movimiento_id) : null;
      if (f.estado === 'Pagada') {
        const sub = Number(f.subtotal) || 0;
        const datos = {
          fecha: f.fecha_pago || hoy(), tipo: 'Ingreso', categoria: f.categoria || CAT.servicios,
          descripcion: `Cobro ${f.numero}: ${String(f.concepto).split('\n')[0].slice(0, 120)}`, tercero_id: f.tercero_id,
          valor: sub, iva: Math.round(sub * (Number(f.iva_pct) || 0)) / 100, retencion: f.retencion || 0,
          medio_pago: 'Transferencia', comprobante: f.numero, folio_fiscal: f.folio_fiscal || null, origen: 'factura',
        };
        if (mov) actualizar('movimientos', mov.id, datos);
        else db.prepare('UPDATE facturas SET movimiento_id = ? WHERE id = ?').run(insertar('movimientos', datos), id);
      } else if (f.movimiento_id) {
        if (mov) db.prepare('DELETE FROM movimientos WHERE id = ?').run(mov.id);
        db.prepare('UPDATE facturas SET movimiento_id = NULL WHERE id = ?').run(id);
      }
    },
    remove(row) { if (row.movimiento_id) db.prepare('DELETE FROM movimientos WHERE id = ?').run(row.movimiento_id); },
  },
  documentos: {
    remove(row) {
      if (row.archivo_ruta && /^[a-f0-9]{32}$/.test(row.archivo_ruta)) fs.rmSync(path.join(FILES_DIR, row.archivo_ruta), { force: true });
    },
  },
};

// Guarda un archivo subido (base64) en data/archivos y crea su registro en Documentos. Devuelve el id.
function guardarArchivo(a, meta) {
  const buf = Buffer.from(String((a && a.datos) || ''), 'base64');
  if (!buf.length) throw new HttpError(400, 'Seleccione un archivo.');
  if (buf.length > MAX_ARCHIVO) throw new HttpError(413, 'El archivo supera 15 MB.');
  const data = limpiar('documentos', meta);
  const ruta = crypto.randomBytes(16).toString('hex');
  fs.writeFileSync(path.join(FILES_DIR, ruta), buf);
  data.archivo_nombre = String(a.nombre || 'archivo').replace(/[\\/\r\n"]/g, '_').slice(0, 200);
  data.archivo_tipo = /^[\w.+-]+\/[\w.+-]+$/.test(a.tipo || '') ? a.tipo : 'application/octet-stream';
  data.archivo_tamano = buf.length;
  data.archivo_ruta = ruta;
  try { return insertar('documentos', data); } catch (e) { fs.rmSync(path.join(FILES_DIR, ruta), { force: true }); throw e; }
}

// Antes de borrar, desvincula referencias para no romper otros registros
function desvincular(name, id) {
  for (const [rn, def] of Object.entries(RESOURCES)) {
    for (const f of def.fields) if (f.type === 'ref' && f.ref === name) db.prepare(`UPDATE ${rn} SET ${f.k} = NULL WHERE ${f.k} = ?`).run(id);
  }
}

// ───────────────────────── Nómina ─────────────────────────
function recalcularPeriodo(pid) {
  const cfg = getConfig();
  const p = db.prepare('SELECT * FROM nomina_periodos WHERE id = ?').get(pid);
  const filas = db.prepare('SELECT * FROM nomina_detalle WHERE periodo_id = ?').all(pid);
  const dets = [];
  for (const d of filas) {
    const emp = obtener('empleados', d.empleado_id) || JSON.parse(d.empleado);
    const nov = JSON.parse(d.novedades || '{}');
    if (nov.dias === undefined || nov.dias === null || nov.dias === '') nov.dias = nomina.diasDelPeriodo(emp, p.periodo);
    const calculo = nomina.calcular(emp, nov, cfg, p.periodo);
    const snap = JSON.stringify({ nombres: emp.nombres, apellidos: emp.apellidos, documento: emp.documento, rfc: emp.rfc, nss: emp.nss, cargo: emp.cargo, salario: emp.salario, banco: emp.banco, numero_cuenta: emp.numero_cuenta, tipo_contrato: emp.tipo_contrato });
    db.prepare('UPDATE nomina_detalle SET calculo = ?, empleado = ? WHERE id = ?').run(JSON.stringify(calculo), snap, d.id);
    dets.push({ calculo });
  }
  db.prepare('UPDATE nomina_periodos SET totales = ? WHERE id = ?').run(JSON.stringify(nomina.totales(dets)), pid);
}
function periodoCompleto(pid) {
  const p = db.prepare('SELECT * FROM nomina_periodos WHERE id = ?').get(pid);
  if (!p) throw new HttpError(404, 'Periodo no encontrado.');
  p.totales = JSON.parse(p.totales || '{}');
  p.detalle = db.prepare('SELECT * FROM nomina_detalle WHERE periodo_id = ? ORDER BY id').all(pid).map((d) => ({
    id: d.id, empleado_id: d.empleado_id, empleado: JSON.parse(d.empleado || '{}'),
    novedades: JSON.parse(d.novedades || '{}'), calculo: JSON.parse(d.calculo || '{}'),
  }));
  return p;
}
const NOVEDADES = ['dias', 'he_dobles', 'he_triples', 'domingos', 'comisiones', 'bonos', 'credito_infonavit', 'otras_deducciones'];
function limpiarNovedades(b) {
  const n = {};
  for (const k of NOVEDADES) {
    if (b[k] === '' || b[k] === null || b[k] === undefined) continue;
    const v = Number(b[k]);
    if (!Number.isFinite(v) || v < 0) throw new HttpError(400, 'Las novedades deben ser números positivos.');
    n[k] = k === 'dias' ? Math.min(31, v) : v;
  }
  if (b.nota) n.nota = String(b.nota).slice(0, 300);
  return n;
}

// ───────────────────────── Unity Ads ─────────────────────────
let sincronizando = null;
async function sincronizarUnity(origen = 'automática') {
  if (sincronizando) return sincronizando;
  sincronizando = (async () => {
    const cfg = getConfig();
    const clave = secreto('unity_clave');
    if (!cfg.unity_org_id || !clave) return { ok: false, error: 'Falta configurar el Organization core ID o la clave de Unity.' };
    try {
      const filas = await unity.descargar({ orgId: cfg.unity_org_id, clave });
      const trm = Number(cfg.trm) || 0;
      const meses = new Set();
      tx(() => {
        const up = db.prepare(`INSERT INTO unity_stats (fecha, game_id, plataforma, ingresos, vistas, inicios, solicitudes, disponibles)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(fecha, game_id, plataforma) DO UPDATE SET ingresos = excluded.ingresos,
          vistas = excluded.vistas, inicios = excluded.inicios, solicitudes = excluded.solicitudes, disponibles = excluded.disponibles`);
        for (const f of filas) { up.run(f.fecha, f.game_id, f.plataforma, f.ingresos, f.vistas, f.inicios, f.solicitudes, f.disponibles); meses.add(f.fecha.slice(0, 7)); }
        // Un movimiento contable por mes con el ingreso estimado (se actualiza en cada sincronización)
        if (cfg.unity_contabilizar === '1' && trm > 0) {
          for (const mes of meses) {
            const usd = db.prepare('SELECT COALESCE(SUM(ingresos), 0) t FROM unity_stats WHERE fecha LIKE ?').get(mes + '-%').t;
            const comp = `UNITY-${mes}`;
            const ex = db.prepare("SELECT id FROM movimientos WHERE origen = 'unity' AND comprobante = ?").get(comp);
            if (usd <= 0 && !ex) continue;
            const [y, m] = mes.split('-').map(Number);
            const ultimoDia = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
            const datos = {
              fecha: ultimoDia < hoy() ? ultimoDia : hoy(), tipo: 'Ingreso', categoria: CAT.ads,
              descripcion: `Unity Ads ${mes} — ingreso estimado US$ ${usd.toFixed(2)} × tipo de cambio ${trm}`, valor: Math.round(usd * trm),
              medio_pago: 'Pasarela / Tienda (Play, Unity)', comprobante: comp, origen: 'unity',
              notas: 'Generado automáticamente desde Unity Ads. Es un estimado: el valor real es el que Unity transfiere (en USD, al pagar).',
            };
            if (ex) actualizar('movimientos', ex.id, datos); else insertar('movimientos', datos);
          }
        }
      });
      estado('unity_ultima_sync', ahora());
      estado('unity_ultimo_error', '');
      return { ok: true, filas: filas.length };
    } catch (e) {
      estado('unity_ultimo_error', `${ahora()} · ${e.message}`);
      if (ctx.alertar) ctx.alertar('errores', `unity-error:${hoy()}`, `⚠️ Unity Ads no se pudo sincronizar: ${e.message}`);
      if (origen === 'manual') log('integracion_error', `Unity: ${e.message}`, '', 'sistema');
      return { ok: false, error: e.message };
    }
  })();
  try { return await sincronizando; } finally { sincronizando = null; }
}

// ───────────────────────── Google Play ─────────────────────────
let sincronizandoPlay = null;
function upsertMovimiento(comprobante, datos) {
  const ex = db.prepare('SELECT id FROM movimientos WHERE origen = ? AND comprobante = ?').get(datos.origen, comprobante);
  if (ex) actualizar('movimientos', ex.id, { ...datos, comprobante }); else insertar('movimientos', { ...datos, comprobante });
}
async function sincronizarPlay(origen = 'automática') {
  if (sincronizandoPlay) return sincronizandoPlay;
  sincronizandoPlay = (async () => {
    const cfg = getConfig();
    const cuentaTxt = secreto('play_cuenta');
    if (!cfg.play_bucket || !cuentaTxt) return { ok: false, error: 'Falta configurar el bucket de informes o la cuenta de servicio de Google Play.' };
    const paquetes = db.prepare("SELECT DISTINCT TRIM(paquete) p FROM juegos WHERE paquete IS NOT NULL AND TRIM(paquete) <> ''").all().map((r) => r.p);
    if (!paquetes.length) return { ok: false, error: 'Escriba el «ID del paquete» (ej.: com.impulso.ultimorefugio) de sus juegos en Juegos → Portafolio.' };
    try {
      const d = await gplay.descargar({ cuenta: JSON.parse(cuentaTxt), bucket: cfg.play_bucket, paquetes, meses: 3 });
      const trm = Number(cfg.trm) || 0;
      const avisos = [...d.avisos];
      tx(() => {
        const upS = db.prepare(`INSERT INTO play_stats VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(paquete, fecha) DO UPDATE SET
          instalaciones = excluded.instalaciones, desinstalaciones = excluded.desinstalaciones, actualizaciones = excluded.actualizaciones,
          activos = excluded.activos, total = excluded.total, calificacion_dia = excluded.calificacion_dia, calificacion_total = excluded.calificacion_total`);
        for (const r of d.estadisticas) upS.run(r.paquete, r.fecha, r.instalaciones, r.desinstalaciones, r.actualizaciones, r.activos, r.total, r.calificacion_dia, r.calificacion_total);
        // Ventas: se reemplazan los meses descargados, agrupadas por día, producto y moneda
        const meses = [...new Set(d.ventas.map((v) => v.fecha.slice(0, 7)))];
        for (const m of meses) db.prepare('DELETE FROM play_ventas WHERE fecha LIKE ?').run(m + '-%');
        const agr = {};
        for (const v of d.ventas) { const k = [v.fecha, v.paquete, v.producto, v.moneda].join('|'); const a = (agr[k] ||= { ...v, pedidos: 0, monto: 0 }); a.pedidos++; a.monto += v.monto; }
        const insV = db.prepare('INSERT INTO play_ventas VALUES (?, ?, ?, ?, ?, ?)');
        for (const a of Object.values(agr)) insV.run(a.fecha, a.paquete, a.producto, a.moneda, a.pedidos, Math.round(a.monto * 100) / 100);
        const upR = db.prepare(`INSERT INTO play_resenas (id, paquete, autor, estrellas, texto, idioma, version, dispositivo, fecha, respondida, respuesta) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET estrellas = excluded.estrellas, texto = excluded.texto, version = excluded.version, fecha = excluded.fecha,
          respondida = excluded.respondida, respuesta = COALESCE(NULLIF(excluded.respuesta, ''), play_resenas.respuesta)`);
        for (const r of d.resenas) upR.run(r.id, r.paquete, r.autor, r.estrellas, r.texto, r.idioma, r.version, r.dispositivo, r.fecha, r.respondida, r.respuesta || '');
        db.prepare("DELETE FROM play_resenas WHERE fecha < ?").run(new Date(Date.now() - 365 * 864e5).toISOString());
        // Cifras del portafolio de juegos con el último dato disponible
        for (const pkg of paquetes) {
          const u = db.prepare('SELECT * FROM play_stats WHERE paquete = ? ORDER BY fecha DESC LIMIT 1').get(pkg);
          if (!u) continue;
          const cal = db.prepare('SELECT calificacion_total c FROM play_stats WHERE paquete = ? AND calificacion_total > 0 ORDER BY fecha DESC LIMIT 1').get(pkg);
          const datos = {};
          if (u.total > 0) datos.descargas = u.total;
          if (u.activos > 0) datos.usuarios_activos = u.activos;
          if (cal) datos.calificacion = Math.round(cal.c * 100) / 100;
          if (Object.keys(datos).length) for (const j of db.prepare('SELECT id FROM juegos WHERE TRIM(paquete) = ?').all(pkg)) actualizar('juegos', j.id, datos);
        }
        // Ganancias reales (informe mensual de Google) → Contabilidad
        if (cfg.play_contabilizar === '1') {
          const porMes = {};
          for (const g of d.ganancias) {
            const m = (porMes[g.mes] ||= { ingreso: 0, comision: 0, moneda: g.moneda });
            if (/google fee/i.test(g.tipo)) m.comision += g.monto;
            else if (/charge/i.test(g.tipo)) m.ingreso += g.monto;
          }
          for (const [mes, m] of Object.entries(porMes)) {
            const factor = m.moneda === 'MXN' ? 1 : m.moneda === 'USD' && trm > 0 ? trm : 0;
            if (!factor) { avisos.push(`Ganancias de ${mes} en ${m.moneda}: no se registraron en Contabilidad (solo se convierten MXN y USD).`); continue; }
            const [y, mm] = mes.split('-').map(Number);
            const fecha = new Date(Date.UTC(y, mm, 0)).toISOString().slice(0, 10);
            const nota = `Generado desde el informe de ganancias de Google Play (${m.moneda}${factor !== 1 ? ` × tipo de cambio ${trm}` : ''}).`;
            if (m.ingreso) upsertMovimiento(`PLAY-${mes}`, { fecha, tipo: 'Ingreso', categoria: CAT.iap, descripcion: `Google Play ${mes} — ventas (${m.moneda} ${m.ingreso.toFixed(2)})`, valor: Math.round(m.ingreso * factor), medio_pago: 'Pasarela / Tienda (Play, Unity)', origen: 'googleplay', notas: nota });
            if (m.comision) upsertMovimiento(`PLAY-FEE-${mes}`, { fecha, tipo: 'Gasto', categoria: CAT.comisiones, descripcion: `Google Play ${mes} — comisión de Google (${m.moneda} ${Math.abs(m.comision).toFixed(2)})`, valor: Math.round(Math.abs(m.comision) * factor), medio_pago: 'Pasarela / Tienda (Play, Unity)', origen: 'googleplay', notas: nota });
          }
        }
      });
      estado('play_ultima_sync', ahora());
      estado('play_ultimo_error', '');
      estado('play_avisos', JSON.stringify(avisos.slice(0, 10)));
      return { ok: true, estadisticas: d.estadisticas.length, ventas: d.ventas.length, resenas: d.resenas.length, avisos };
    } catch (e) {
      const msg = e instanceof gplay.ErrorGoogle ? e.message : 'Error inesperado al leer los informes de Google Play.';
      if (!(e instanceof gplay.ErrorGoogle)) console.error(e);
      estado('play_ultimo_error', `${ahora()} · ${msg}`);
      if (ctx.alertar) ctx.alertar('errores', `play-error:${hoy()}`, `⚠️ Google Play no se pudo sincronizar: ${msg}`);
      if (origen === 'manual') log('integracion_error', `Google Play: ${msg}`, '', 'sistema');
      return { ok: false, error: msg };
    }
  })();
  try { return await sincronizandoPlay; } finally { sincronizandoPlay = null; }
}

// ───────────────────────── Módulos adicionales ─────────────────────────
// Cada módulo recibe este contexto y devuelve { rutas, periodicas }.
const ctx = { db, DATA_DIR, FILES_DIR, RESOURCES, getConfig, estado, secreto, ponerSecreto, log, json, readBody, HttpError, exigir, exigirAdmin,
  tx, insertar, actualizar, obtener, ahora, hoy, alertar: null, version: require('./package.json').version, HOOKS, limpiar, MOD_RECURSO, validar, guardarArchivo, MAX_ARCHIVO };
// Crea, actualiza o borra el movimiento contable asociado a un registro (cobros, prestaciones, cuentas por pagar…)
ctx.vincularMovimiento = (tabla, fila, pagada, datos) => {
  const mov = fila.movimiento_id ? obtener('movimientos', fila.movimiento_id) : null;
  if (pagada) {
    const d = datos();
    if (mov) actualizar('movimientos', mov.id, d);
    else db.prepare(`UPDATE ${tabla} SET movimiento_id = ? WHERE id = ?`).run(insertar('movimientos', d), fila.id);
  } else if (fila.movimiento_id) {
    if (mov) db.prepare('DELETE FROM movimientos WHERE id = ?').run(mov.id);
    db.prepare(`UPDATE ${tabla} SET movimiento_id = NULL WHERE id = ?`).run(fila.id);
  }
};
const MODULOS_EXTRA = ['./mod-alertas', './mod-respaldo', './mod-laboral', './mod-contable', './mod-activos', './mod-portal', './mod-analitica', './mod-ventas', './mod-rentabilidad', './mod-flujo', './mod-obligaciones', './mod-tiendas', './mod-buscar', './mod-impuestos'].map((m) => require(m)(ctx));
ctx.modulos = MODULOS_EXTRA;

// ───────────────────────── Rutas API ─────────────────────────
async function api(req, res, url) {
  const ip = ipDe(req);
  const method = req.method;
  const p = url.pathname;

  // Protección CSRF: solo JSON con cabecera propia y mismo origen.
  if (method !== 'GET' && method !== 'HEAD') {
    const conCuerpo = Number(req.headers['content-length'] || 0) > 0 || req.headers['transfer-encoding'];
    if (req.headers['x-icc'] !== '1' || (conCuerpo && !String(req.headers['content-type'] || '').startsWith('application/json'))) throw new HttpError(403, 'Solicitud no permitida.');
    const origin = req.headers.origin;
    if (origin) {
      let host = null;
      try { host = new URL(origin).host; } catch { /* origen inválido */ }
      if (host !== req.headers.host && host !== hostDe(req)) throw new HttpError(403, 'Origen no permitido.');
    }
  }

  if (p === '/api/estado' && method === 'GET') {
    const cfg = getConfig();
    return json(res, 200, { configurado: hayCuenta(), autenticado: !!sesionActual(req), empresa: cfg.razon_social });
  }

  if (p === '/api/instalar' && method === 'POST') {
    if (hayCuenta()) throw new HttpError(409, 'El sistema ya fue configurado.');
    const b = await readBody(req, 10000);
    if (bloqueo('instalar:' + ip)) throw new HttpError(429, 'Demasiados intentos. Espere 15 minutos.');
    if (!CODIGO_INSTALACION || String(b.codigo || '').trim() !== CODIGO_INSTALACION) {
      registrarFallo('instalar:' + ip);
      throw new HttpError(403, 'Código de instalación incorrecto. Revise la ventana donde inició el servidor.');
    }
    const numero = normNumero(b.numero);
    if (numero.length < 4) throw new HttpError(400, 'El número de empresa debe tener al menos 4 caracteres.');
    const err = validarClave(b.clave);
    if (err) throw new HttpError(400, err);
    guardarClave(numero, b.clave, true);
    if (b.razon_social) db.prepare('UPDATE config SET valor = ? WHERE clave = ?').run(String(b.razon_social).slice(0, 200), 'razon_social');
    db.prepare("UPDATE config SET valor = ? WHERE clave = 'nit' AND valor = ''").run(numero);
    CODIGO_INSTALACION = null;
    fs.rmSync(ARCHIVO_CODIGO, { force: true });
    log('instalacion', 'Cuenta de empresa creada', ip);
    crearSesion(res, req);
    return json(res, 200, { ok: true });
  }

  if (p === '/api/login' && method === 'POST') {
    const b = await readBody(req, 10000);
    const numero = normNumero(b.numero);
    const usuario = normUsuario(b.usuario) || 'admin';
    const claves = ['ip:' + ip, `num:${numero}:${usuario}`];
    const hasta = Math.max(...claves.map(bloqueo));
    if (hasta) {
      const min = Math.ceil((hasta - Date.now()) / 60000);
      throw new HttpError(429, `Acceso bloqueado temporalmente por intentos fallidos. Intente de nuevo en ${min} min.`);
    }
    const c = db.prepare('SELECT * FROM cuenta WHERE id = 1').get();
    const u = usuario === 'admin' ? null : db.prepare('SELECT * FROM usuarios WHERE usuario = ?').get(usuario);
    const ref = usuario === 'admin' ? c : u;
    // Siempre se calcula un hash (aunque el usuario no exista) para no revelar qué usuarios existen por el tiempo de respuesta.
    const calc = Buffer.from(hashClave(String(b.clave || ''), ref ? ref.sal : '00'.repeat(16)), 'hex');
    const claveOk = !!ref && crypto.timingSafeEqual(calc, Buffer.from(ref.hash, 'hex'));
    const ok = !!c && c.numero === numero && claveOk && (usuario === 'admin' || u.activo);
    if (!ok) {
      const bloq = claves.map(registrarFallo).some(Boolean);
      const inactivo = claveOk && u && !u.activo;
      log('acceso_fallido', `Número: ${numero.slice(0, 20)} · usuario: ${usuario}${inactivo ? ' (usuario desactivado)' : ''}${bloq ? ' — BLOQUEADO 15 min' : ''}`, ip, usuario);
      if (bloq && ctx.alertar) ctx.alertar('seguridad', `bloqueo:${usuario}:${ip}:${new Date().toISOString().slice(0, 13)}`, `🔒 Alguien falló ${MAX_FALLOS} veces la contraseña del usuario «${usuario}» desde la IP ${ip}. El acceso quedó bloqueado 15 minutos. Si no fue usted ni un empleado, cambie la contraseña.`);
      throw new HttpError(401, inactivo ? 'Este usuario está desactivado. Hable con el administrador.' : 'Número de empresa, usuario o contraseña incorrectos.');
    }
    // Verificación en dos pasos
    if (ref.totp_activo) {
      const cod = String(b.codigo || '').trim();
      if (!cod) return json(res, 200, { requiere_2fa: true });
      const tabla = u ? 'usuarios' : 'cuenta', idRef = u ? u.id : 1;
      let valido = false, conRespaldo = false;
      const paso = totp.verificar(ref.totp_secreto, cod, ref.totp_ultimo ?? -1);
      if (paso !== null) { db.prepare(`UPDATE ${tabla} SET totp_ultimo = ? WHERE id = ?`).run(paso, idRef); valido = true; }
      else {
        const hs = JSON.parse(ref.totp_respaldo || '[]'), h = totp.hashRespaldo(cod);
        if (hs.includes(h)) { db.prepare(`UPDATE ${tabla} SET totp_respaldo = ? WHERE id = ?`).run(JSON.stringify(hs.filter((x) => x !== h)), idRef); valido = conRespaldo = true; }
      }
      if (!valido) {
        const bloq = claves.map(registrarFallo).some(Boolean);
        log('acceso_fallido', `Código de verificación incorrecto · usuario: ${usuario}${bloq ? ' — BLOQUEADO 15 min' : ''}`, ip, usuario);
        if (bloq && ctx.alertar) ctx.alertar('seguridad', `bloqueo2fa:${usuario}:${new Date().toISOString().slice(0, 13)}`, `🔒 Alguien con la contraseña correcta del usuario «${usuario}» falló ${MAX_FALLOS} veces el código de verificación (IP ${ip}). Cambie esa contraseña cuanto antes.`);
        throw new HttpError(401, 'Código de verificación incorrecto.');
      }
      if (conRespaldo) log('acceso', 'Entró con un código de respaldo (verificación en dos pasos)', ip, usuario);
    }
    for (const k of claves) db.prepare('DELETE FROM intentos WHERE clave = ?').run(k);
    crearSesion(res, req, u ? u.id : null);
    if (u) db.prepare('UPDATE usuarios SET ultimo_acceso = ? WHERE id = ?').run(ahora(), u.id);
    log('acceso', 'Inicio de sesión correcto', ip, usuario);
    return json(res, 200, { ok: true, debe_cambiar: !!(u && u.debe_cambiar) });
  }

  if (p === '/api/logout' && method === 'POST') {
    const m = String(req.headers.cookie || '').match(new RegExp(`(?:^|;\\s*)${COOKIE}=([a-f0-9]{64})`));
    if (m) db.prepare('DELETE FROM sesiones WHERE token = ?').run(sha256(m[1]));
    res.setHeader('Set-Cookie', `${COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0`);
    return json(res, 200, { ok: true });
  }

  // ─── A partir de aquí, todo requiere sesión ───
  const ses = sesionActual(req);
  if (!ses) throw new HttpError(401, 'Sesión expirada. Inicie sesión de nuevo.');
  const yo = actorDe(ses);
  if (!yo) {
    db.prepare('DELETE FROM sesiones WHERE token = ?').run(ses.token);
    throw new HttpError(401, 'Su usuario fue desactivado o eliminado.');
  }
  const quien = yo.usuario;

  if (p === '/api/yo' && method === 'GET') {
    const c = getConfig();
    return json(res, 200, { ...yo, empresa: c.razon_social, modulos: MODULOS, roles: ROLES, version: ctx.version });
  }
  // Un usuario con contraseña temporal solo puede cambiarla.
  if (yo.debe_cambiar && p !== '/api/cambiar-clave') throw new HttpError(403, 'Debe cambiar su contraseña temporal antes de continuar.');
  if (yo.debe_2fa && !p.startsWith('/api/2fa')) throw new HttpError(403, 'Debe activar la verificación en dos pasos antes de continuar.');

  // ─── Verificación en dos pasos (cada quien la suya) ───
  if (p.startsWith('/api/2fa')) {
    const tabla = yo.principal ? 'cuenta' : 'usuarios', idRef = yo.principal ? 1 : yo.uid;
    const ref = db.prepare(`SELECT * FROM ${tabla} WHERE id = ?`).get(idRef);
    const exigido = getConfig().exigir_2fa_admin === '1';
    const claveOk = (clave) => crypto.timingSafeEqual(Buffer.from(hashClave(String(clave || ''), ref.sal), 'hex'), Buffer.from(ref.hash, 'hex'));
    if (p === '/api/2fa' && method === 'GET') return json(res, 200, { activo: !!ref.totp_activo, exigido, respaldo_restantes: JSON.parse(ref.totp_respaldo || '[]').length });
    if (p === '/api/2fa/iniciar' && method === 'POST') {
      if (ref.totp_activo) throw new HttpError(409, 'Ya tiene la verificación en dos pasos activada.');
      const sec = totp.nuevoSecreto();
      db.prepare(`UPDATE ${tabla} SET totp_pendiente = ? WHERE id = ?`).run(sec, idRef);
      const cuentaTxt = `${yo.usuario} (${getConfig().razon_social || 'Empresa'})`.slice(0, 80);
      return json(res, 200, { secreto: sec, uri: totp.uri(sec, cuentaTxt, 'Impulso Gestión') });
    }
    if (p === '/api/2fa/activar' && method === 'POST') {
      const b = await readBody(req, 2000);
      if (!ref.totp_pendiente) throw new HttpError(400, 'Primero genere el código QR.');
      const paso = totp.verificar(ref.totp_pendiente, b.codigo);
      if (paso === null) throw new HttpError(400, 'El código no coincide. Revise que la hora del celular esté en automático y escriba el código actual.');
      const codigos = totp.codigosRespaldo();
      db.prepare(`UPDATE ${tabla} SET totp_secreto = totp_pendiente, totp_pendiente = NULL, totp_activo = 1, totp_ultimo = ?, totp_respaldo = ? WHERE id = ?`).run(paso, JSON.stringify(codigos.map(totp.hashRespaldo)), idRef);
      log('seguridad_2fa', 'Verificación en dos pasos activada', ip, quien);
      return json(res, 200, { ok: true, codigos });
    }
    if (p === '/api/2fa/respaldo' && method === 'POST') {
      const b = await readBody(req, 2000);
      if (!ref.totp_activo) throw new HttpError(400, 'La verificación en dos pasos no está activa.');
      if (!claveOk(b.clave)) throw new HttpError(400, 'La contraseña no es correcta.');
      const codigos = totp.codigosRespaldo();
      db.prepare(`UPDATE ${tabla} SET totp_respaldo = ? WHERE id = ?`).run(JSON.stringify(codigos.map(totp.hashRespaldo)), idRef);
      log('seguridad_2fa', 'Códigos de respaldo regenerados', ip, quien);
      return json(res, 200, { codigos });
    }
    if (p === '/api/2fa/desactivar' && method === 'POST') {
      const b = await readBody(req, 2000);
      if (exigido && yo.admin) throw new HttpError(400, 'La verificación en dos pasos es obligatoria para los administradores.');
      if (!claveOk(b.clave)) throw new HttpError(400, 'La contraseña no es correcta.');
      db.prepare(`UPDATE ${tabla} SET totp_activo = 0, totp_secreto = NULL, totp_pendiente = NULL, totp_respaldo = NULL WHERE id = ?`).run(idRef);
      log('seguridad_2fa', 'Verificación en dos pasos desactivada', ip, quien);
      return json(res, 200, { ok: true });
    }
    if (p === '/api/2fa/politica' && method === 'PUT') {
      exigirAdmin(yo);
      const b = await readBody(req, 1000);
      if (b.exigir && !yo.tiene_2fa) throw new HttpError(400, 'Active primero su propia verificación en dos pasos.');
      estado('exigir_2fa_admin', b.exigir ? '1' : '0');
      log('seguridad_2fa', b.exigir ? 'Verificación en dos pasos obligatoria para administradores' : 'Verificación en dos pasos opcional', ip, quien);
      return json(res, 200, { ok: true });
    }
  }

  // Listas cortas (id + nombre) para los selectores de los formularios, sin datos sensibles.
  let mo = p.match(/^\/api\/opciones\/([a-z_]+)$/);
  if (mo && method === 'GET' && RESOURCES[mo[1]]) {
    const d = RESOURCES[mo[1]];
    // ?para=contratos añade datos que ese módulo necesita (p. ej. cédula para redactar el contrato), solo si el usuario tiene acceso a él.
    const para = url.searchParams.get('para');
    const extra = (para && RESOURCES[para] && RESOURCES[para].refsExtra && RESOURCES[para].refsExtra[mo[1]]) || [];
    if (extra.length) exigir(yo, MOD_RECURSO[para], 'ver');
    const cols = ['id', ...new Set([...d.title, ...extra])];
    return json(res, 200, db.prepare(`SELECT ${cols.join(', ')} FROM ${mo[1]} ORDER BY ${d.order || 'id DESC'}`).all());
  }

  // ─── Gestión de usuarios (solo administradores) ───
  mo = p.match(/^\/api\/usuarios(?:\/(\d+))?$/);
  if (mo) {
    exigirAdmin(yo);
    const id = mo[1] ? Number(mo[1]) : null;
    if (method === 'GET' && !id) return json(res, 200, db.prepare('SELECT * FROM usuarios ORDER BY activo DESC, nombre').all().map(usuarioPublico));
    const leer = (b, previo) => {
      const d = {};
      if (b.usuario !== undefined || !previo) {
        d.usuario = normUsuario(b.usuario);
        if (!/^[a-z0-9._-]{3,40}$/.test(d.usuario)) throw new HttpError(400, 'El usuario debe tener de 3 a 40 caracteres: letras minúsculas, números, punto, guion o guion bajo (sin espacios ni tildes).');
        if (d.usuario === 'admin') throw new HttpError(400, 'El usuario «admin» está reservado para el administrador principal.');
        const otro = db.prepare('SELECT id FROM usuarios WHERE usuario = ?').get(d.usuario);
        if (otro && otro.id !== id) throw new HttpError(409, 'Ese nombre de usuario ya existe.');
      }
      if (b.nombre !== undefined || !previo) {
        d.nombre = String(b.nombre || '').trim().slice(0, 120);
        if (!d.nombre) throw new HttpError(400, 'Escriba el nombre de la persona.');
      }
      if (b.empleado_id !== undefined) {
        d.empleado_id = b.empleado_id ? Number(b.empleado_id) : null;
        if (d.empleado_id && !obtener('empleados', d.empleado_id)) throw new HttpError(400, 'El empleado elegido no existe.');
      }
      if (b.rol !== undefined || !previo) {
        if (!ROLES[b.rol]) throw new HttpError(400, 'Rol no válido.');
        d.rol = b.rol;
        d.permisos = JSON.stringify(normPermisos(b.rol, b.permisos));
      } else if (b.permisos !== undefined) d.permisos = JSON.stringify(normPermisos(previo.rol, b.permisos));
      if (b.activo !== undefined) d.activo = b.activo ? 1 : 0;
      if (b.quitar_2fa && previo) { d.totp_activo = 0; d.totp_secreto = null; d.totp_pendiente = null; d.totp_respaldo = null; }
      if (b.clave) {
        const err = validarClave(b.clave); if (err) throw new HttpError(400, err);
        d.sal = crypto.randomBytes(16).toString('hex');
        d.hash = hashClave(b.clave, d.sal);
        d.debe_cambiar = 1;
        d.clave_cambiada = ahora();
      } else if (!previo) throw new HttpError(400, 'Asigne una contraseña temporal.');
      return d;
    };
    const guardar = (d, uid) => {
      const k = Object.keys(d);
      if (uid) db.prepare(`UPDATE usuarios SET ${k.map((x) => `${x} = ?`).join(', ')} WHERE id = ?`).run(...k.map((x) => d[x]), uid);
      else return Number(db.prepare(`INSERT INTO usuarios (${k.join(', ')}, creado) VALUES (${k.map(() => '?').join(', ')}, ?)`).run(...k.map((x) => d[x]), ahora()).lastInsertRowid);
    };
    if (method === 'POST' && !id) {
      const b = await readBody(req, 20000);
      const nid = guardar(leer(b, null));
      const u = db.prepare('SELECT * FROM usuarios WHERE id = ?').get(nid);
      log('usuarios', `Usuario creado: ${u.usuario} (${u.rol})`, ip, quien);
      return json(res, 200, usuarioPublico(u));
    }
    const previo = id && db.prepare('SELECT * FROM usuarios WHERE id = ?').get(id);
    if (!previo) throw new HttpError(404, 'Usuario no encontrado.');
    if (method === 'PUT') {
      const b = await readBody(req, 20000);
      if (id === yo.uid && (b.activo === false || (b.rol && b.rol !== 'Administrador'))) throw new HttpError(400, 'No puede quitarse a sí mismo el acceso de administrador.');
      const d = leer(b, previo);
      tx(() => {
        guardar(d, id);
        if (d.hash || d.activo === 0 || b.quitar_2fa) db.prepare('DELETE FROM sesiones WHERE usuario_id = ?').run(id);
      });
      const cambios = [d.rol && d.rol !== previo.rol ? `rol ${d.rol}` : '', d.permisos && d.permisos !== previo.permisos ? 'permisos' : '', d.hash ? 'contraseña restablecida' : '', d.activo === 0 && previo.activo ? 'desactivado' : '', d.activo === 1 && !previo.activo ? 'activado' : '', b.quitar_2fa ? 'verificación en dos pasos quitada' : ''].filter(Boolean).join(', ');
      log('usuarios', `Usuario ${previo.usuario} modificado${cambios ? ': ' + cambios : ''}`, ip, quien);
      return json(res, 200, usuarioPublico(db.prepare('SELECT * FROM usuarios WHERE id = ?').get(id)));
    }
    if (method === 'DELETE') {
      if (id === yo.uid) throw new HttpError(400, 'No puede eliminar su propio usuario.');
      tx(() => { db.prepare('DELETE FROM sesiones WHERE usuario_id = ?').run(id); db.prepare('DELETE FROM usuarios WHERE id = ?').run(id); });
      log('usuarios', `Usuario eliminado: ${previo.usuario}`, ip, quien);
      return json(res, 200, { ok: true });
    }
  }

  if (p === '/api/esquema' && method === 'GET') {
    const out = {};
    for (const [n, d] of Object.entries(RESOURCES)) out[n] = { ...d, fields: d.fields.filter((f) => !f.secret) };
    return json(res, 200, out);
  }

  if (p === '/api/config') {
    if (method === 'GET') return json(res, 200, getConfig());
    if (method === 'PUT') {
      exigir(yo, 'configuracion', 'editar');
      const b = await readBody(req, 20000);
      const actual = getConfig();
      if (b.nit !== undefined) b.nit = validar.mayus(b.nit);
      if (b.registro_patronal !== undefined) b.registro_patronal = validar.mayus(b.registro_patronal).replace(/-/g, '');
      if (b.codigo_postal !== undefined) b.codigo_postal = validar.soloDigitos(b.codigo_postal);
      if (b.nit && b.nit !== actual.nit) { const e = validar.rfc(b.nit); if (e) throw new HttpError(400, `RFC de la empresa: ${e}`); }
      if (b.codigo_postal && b.codigo_postal !== actual.codigo_postal) { const e = validar.codigoPostal(b.codigo_postal); if (e) throw new HttpError(400, e); }
      if (b.registro_patronal && b.registro_patronal !== actual.registro_patronal && !/^[A-Z][A-Z0-9]\d{8}\d$/.test(b.registro_patronal)) throw new HttpError(400, 'El registro patronal del IMSS tiene 11 caracteres (ej. Y1234567101).');
      for (const k of ['coeficiente_utilidad', 'perdidas_fiscales', 'ptu_pagada']) {
        if (b[k] === undefined) continue;
        if (b[k] === '') b[k] = '0';
        const n = Number(String(b[k]).replace(/,/g, ''));
        if (!Number.isFinite(n) || n < 0 || (k === 'coeficiente_utilidad' && n >= 1)) throw new HttpError(400, k === 'coeficiente_utilidad' ? 'El coeficiente de utilidad es un número entre 0 y 1 (ej. 0.1834).' : 'Las cantidades fiscales deben ser números positivos.');
        b[k] = String(n);
      }
      const up = db.prepare('UPDATE config SET valor = ? WHERE clave = ?');
      tx(() => { for (const k of Object.keys(CONFIG_DEFAULT)) if (b[k] !== undefined) up.run(String(b[k]).slice(0, 300), k); });
      log('configuracion', 'Datos de empresa / parámetros actualizados', ip, quien);
      return json(res, 200, getConfig());
    }
  }

  if (p === '/api/seguridad' && method === 'GET') {
    const c = db.prepare('SELECT numero, creado, clave_cambiada FROM cuenta WHERE id = 1').get();
    if (!yo.principal) c.clave_cambiada = db.prepare('SELECT clave_cambiada FROM usuarios WHERE id = ?').get(yo.uid).clave_cambiada;
    const nombres = Object.fromEntries(db.prepare('SELECT id, usuario FROM usuarios').all().map((u) => [u.id, u.usuario]));
    const sesiones = (yo.admin ? db.prepare('SELECT * FROM sesiones ORDER BY ultimo DESC').all()
      : db.prepare('SELECT * FROM sesiones WHERE usuario_id IS ? ORDER BY ultimo DESC').all(yo.uid))
      .map((x) => ({ creado: x.creado, ultimo: x.ultimo, ip: x.ip, agente: x.agente, usuario: x.usuario_id ? nombres[x.usuario_id] || '?' : 'admin', actual: x.token === ses.token ? 1 : 0 }));
    const bitacora = yo.admin ? db.prepare('SELECT fecha, accion, detalle, ip, usuario FROM bitacora ORDER BY id DESC LIMIT 500').all()
      : db.prepare('SELECT fecha, accion, detalle, ip, usuario FROM bitacora WHERE usuario = ? ORDER BY id DESC LIMIT 100').all(yo.usuario);
    return json(res, 200, { cuenta: c, sesiones, bitacora, admin: yo.admin, principal: yo.principal });
  }

  if (p === '/api/cambiar-clave' && method === 'POST') {
    const b = await readBody(req, 10000);
    const ref = yo.principal ? db.prepare('SELECT * FROM cuenta WHERE id = 1').get() : db.prepare('SELECT * FROM usuarios WHERE id = ?').get(yo.uid);
    if (bloqueo('cambio:' + ip)) throw new HttpError(429, 'Demasiados intentos. Espere 15 minutos.');
    const calc = Buffer.from(hashClave(String(b.actual || ''), ref.sal), 'hex');
    if (!crypto.timingSafeEqual(calc, Buffer.from(ref.hash, 'hex'))) {
      registrarFallo('cambio:' + ip);
      log('cambio_clave_fallido', 'Contraseña actual incorrecta', ip, quien);
      throw new HttpError(400, 'La contraseña actual no es correcta.');
    }
    const nueva = b.nueva ? String(b.nueva) : null;
    if (nueva) {
      const err = validarClave(nueva); if (err) throw new HttpError(400, err);
      if (nueva === String(b.actual)) throw new HttpError(400, 'La nueva contraseña debe ser diferente de la actual.');
    }
    if (yo.principal) {
      const numero = b.numero ? normNumero(b.numero) : ref.numero;
      if (numero.length < 4) throw new HttpError(400, 'El número de empresa debe tener al menos 4 caracteres.');
      tx(() => {
        if (nueva) guardarClave(numero, nueva, false);
        else db.prepare('UPDATE cuenta SET numero = ? WHERE id = 1').run(numero);
        db.prepare('DELETE FROM sesiones WHERE usuario_id IS NULL AND token <> ?').run(ses.token);
      });
      log('cambio_clave', nueva ? 'Contraseña cambiada; otras sesiones cerradas' : 'Número de empresa cambiado', ip, quien);
    } else {
      if (b.numero) throw new HttpError(403, 'Solo el administrador principal puede cambiar el número de empresa.');
      if (!nueva) throw new HttpError(400, 'Escriba la nueva contraseña.');
      const sal = crypto.randomBytes(16).toString('hex');
      tx(() => {
        db.prepare('UPDATE usuarios SET hash = ?, sal = ?, debe_cambiar = 0, clave_cambiada = ? WHERE id = ?').run(hashClave(nueva, sal), sal, ahora(), yo.uid);
        db.prepare('DELETE FROM sesiones WHERE usuario_id = ? AND token <> ?').run(yo.uid, ses.token);
      });
      log('cambio_clave', 'Contraseña cambiada; otras sesiones cerradas', ip, quien);
    }
    return json(res, 200, { ok: true });
  }

  if (p === '/api/cerrar-otras' && method === 'POST') {
    if (yo.admin) db.prepare('DELETE FROM sesiones WHERE token <> ?').run(ses.token);
    else db.prepare('DELETE FROM sesiones WHERE usuario_id = ? AND token <> ?').run(yo.uid, ses.token);
    log('sesiones', yo.admin ? 'Se cerraron todas las demás sesiones' : 'Se cerraron sus demás sesiones', ip, quien);
    return json(res, 200, { ok: true });
  }

  if (p === '/api/respaldo' && method === 'GET') {
    exigirAdmin(yo);
    const out = { sistema: 'ICC-gestion', fecha: ahora(), config: getConfig(), datos: {} };
    for (const n of Object.keys(RESOURCES)) out.datos[n] = db.prepare(`SELECT * FROM ${n}`).all().map((r) => publico(n, r));
    out.datos.nomina_periodos = db.prepare('SELECT * FROM nomina_periodos').all();
    out.datos.nomina_detalle = db.prepare('SELECT * FROM nomina_detalle').all();
    out.datos.usuarios = db.prepare('SELECT * FROM usuarios').all().map(usuarioPublico);
    log('respaldo', 'Se descargó un respaldo de datos', ip, quien);
    res.writeHead(200, { ...SEC_HEADERS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store',
      'Content-Disposition': `attachment; filename="respaldo-icc-${hoy()}.json"` });
    return res.end(JSON.stringify(out, null, 1));
  }

  // ─── Integraciones (solo administradores) ───
  if (p === '/api/integraciones' && method === 'GET') {
    exigirAdmin(yo);
    const c = getConfig();
    return json(res, 200, { unity: { org_id: c.unity_org_id, clave_configurada: !!secreto('unity_clave'), contabilizar: c.unity_contabilizar === '1',
      trm: c.trm, ultima_sync: c.unity_ultima_sync || '', ultimo_error: c.unity_ultimo_error || '' },
      play: { bucket: c.play_bucket, cuenta_email: (() => { try { return JSON.parse(secreto('play_cuenta') || '{}').client_email || ''; } catch { return ''; } })(),
        contabilizar: c.play_contabilizar === '1', ultima_sync: c.play_ultima_sync || '', ultimo_error: c.play_ultimo_error || '',
        avisos: (() => { try { return JSON.parse(c.play_avisos || '[]'); } catch { return []; } })(),
        paquetes: db.prepare("SELECT nombre, paquete FROM juegos WHERE paquete IS NOT NULL AND TRIM(paquete) <> ''").all() } });
  }
  if (p === '/api/integraciones' && method === 'PUT') {
    exigirAdmin(yo);
    const b = await readBody(req, 10000);
    if (b.unity_org_id !== undefined) {
      const org = String(b.unity_org_id || '').trim();
      if (org && !/^[A-Za-z0-9_-]{1,64}$/.test(org)) throw new HttpError(400, 'El Organization core ID solo tiene letras y números.');
      estado('unity_org_id', org);
    }
    if (b.unity_clave) {
      const k = String(b.unity_clave).trim();
      if (!/^[A-Za-z0-9_.-]{16,200}$/.test(k)) throw new HttpError(400, 'La clave de Unity no tiene un formato válido.');
      ponerSecreto('unity_clave', k);
    }
    if (b.borrar_clave) ponerSecreto('unity_clave', '');
    if (b.trm !== undefined) { const t = Number(b.trm); if (!(t > 0 && t < 100000)) throw new HttpError(400, 'El tipo de cambio debe ser un número positivo.'); estado('trm', String(t)); }
    if (b.unity_contabilizar !== undefined) estado('unity_contabilizar', b.unity_contabilizar ? '1' : '0');
    if (b.play_bucket !== undefined) {
      const bk = gplay.normBucket(b.play_bucket);
      if (bk && !/^[a-z0-9][a-z0-9._-]{2,220}$/.test(bk)) throw new HttpError(400, 'El bucket de Google Play no es válido. Copie el «Cloud Storage URI» de Play Console (empieza por gs://pubsite_prod).');
      estado('play_bucket', bk);
    }
    if (b.play_cuenta) {
      let c;
      try { c = gplay.validarCuentaServicio(String(b.play_cuenta)); } catch (e) { throw new HttpError(400, e.message); }
      ponerSecreto('play_cuenta', JSON.stringify(c));
    }
    if (b.borrar_play) ponerSecreto('play_cuenta', '');
    if (b.play_contabilizar !== undefined) estado('play_contabilizar', b.play_contabilizar ? '1' : '0');
    const que = [b.unity_clave !== undefined || b.unity_org_id !== undefined || b.borrar_clave ? 'Unity Ads' : '', b.play_bucket !== undefined || b.play_cuenta || b.borrar_play ? 'Google Play' : ''].filter(Boolean).join(' y ') || 'Integraciones';
    log('integraciones', `${que} actualizado${b.unity_clave ? ' (nueva clave de Unity)' : ''}${b.play_cuenta ? ' (nueva cuenta de servicio de Google)' : ''}${b.borrar_clave || b.borrar_play ? ' (credencial borrada)' : ''}`, ip, quien);
    return json(res, 200, { ok: true });
  }
  if (p === '/api/integraciones/unity/sincronizar' && method === 'POST') {
    exigirAdmin(yo);
    const r = await sincronizarUnity('manual');
    log('integraciones', r.ok ? `Unity sincronizado (${r.filas} filas)` : `Unity: error al sincronizar`, ip, quien);
    if (!r.ok) throw new HttpError(502, r.error);
    return json(res, 200, r);
  }
  if (p === '/api/integraciones/play/sincronizar' && method === 'POST') {
    exigirAdmin(yo);
    const r = await sincronizarPlay('manual');
    log('integraciones', r.ok ? `Google Play sincronizado (${r.estadisticas} días, ${r.ventas} ventas, ${r.resenas} reseñas)` : 'Google Play: error al sincronizar', ip, quien);
    if (!r.ok) throw new HttpError(502, r.error);
    return json(res, 200, r);
  }
  mo = p.match(/^\/api\/play\/resenas\/([^/]{1,300})\/responder$/);
  if (mo && method === 'POST') {
    try { mo[1] = decodeURIComponent(mo[1]); } catch { throw new HttpError(400, 'Identificador no válido.'); }
    if (!/^[A-Za-z0-9_:.-]{1,200}$/.test(mo[1])) throw new HttpError(400, 'Identificador no válido.');
    exigir(yo, 'juegos', 'editar');
    const b = await readBody(req, 5000);
    const texto = String(b.texto || '').trim();
    if (!texto) throw new HttpError(400, 'Escriba la respuesta.');
    if (texto.length > 350) throw new HttpError(400, 'Google permite máximo 350 caracteres.');
    const rv = db.prepare('SELECT * FROM play_resenas WHERE id = ?').get(mo[1]);
    if (!rv) throw new HttpError(404, 'Reseña no encontrada.');
    const cuenta = secreto('play_cuenta');
    if (!cuenta) throw new HttpError(400, 'Google Play no está conectado.');
    let r;
    try { r = await gplay.responder({ cuenta: JSON.parse(cuenta), paquete: rv.paquete, reviewId: rv.id, texto }); } catch (e) { throw new HttpError(502, e instanceof gplay.ErrorGoogle ? e.message : 'Error al enviar la respuesta a Google.'); }
    db.prepare('UPDATE play_resenas SET respondida = 1, respuesta = ? WHERE id = ?').run(r.texto, rv.id);
    log('editar', `Respuesta a reseña de ${rv.autor} (${rv.estrellas}★)`, ip, quien);
    return json(res, 200, { ok: true, respuesta: r.texto });
  }
  if (p === '/api/play/estadisticas' && method === 'GET') {
    exigir(yo, 'juegos', 'ver');
    const dias = Math.min(400, Math.max(1, Number(url.searchParams.get('dias')) || 30));
    const desde = new Date(Date.now() - dias * 864e5).toISOString().slice(0, 10);
    const c = getConfig();
    return json(res, 200, {
      configurado: !!(c.play_bucket && secreto('play_cuenta')), ultima_sync: c.play_ultima_sync || '', ultimo_error: c.play_ultimo_error || '', trm: Number(c.trm) || 0,
      estadisticas: db.prepare('SELECT * FROM play_stats WHERE fecha >= ? ORDER BY fecha').all(desde),
      ventas: db.prepare('SELECT * FROM play_ventas WHERE fecha >= ? ORDER BY fecha').all(desde),
      resenas: db.prepare('SELECT * FROM play_resenas ORDER BY fecha DESC LIMIT 50').all(),
    });
  }
  if (p === '/api/unity/estadisticas' && method === 'GET') {
    exigir(yo, 'juegos', 'ver');
    const dias = Math.min(400, Math.max(1, Number(url.searchParams.get('dias')) || 30));
    const desde = new Date(Date.now() - dias * 864e5).toISOString().slice(0, 10);
    const c = getConfig();
    return json(res, 200, {
      configurado: !!(c.unity_org_id && secreto('unity_clave')), ultima_sync: c.unity_ultima_sync || '', ultimo_error: c.unity_ultimo_error || '', trm: Number(c.trm) || 0,
      filas: db.prepare('SELECT * FROM unity_stats WHERE fecha >= ? ORDER BY fecha').all(desde),
    });
  }

  // ─── Rutas de los módulos adicionales ───
  for (const mod of MODULOS_EXTRA) if (mod.rutas && (await mod.rutas({ req, res, url, p, method, yo, ip, quien, ses }))) return;

  // ─── Documentos (subida/descarga) ───
  if (p === '/api/documentos/subir' && method === 'POST') {
    exigir(yo, 'documentos', 'editar');
    const b = await readBody(req, Math.ceil(MAX_ARCHIVO * 1.4) + 20000);
    const a = b.archivo || {};
    const id = guardarArchivo(a, { ...b, nombre: b.nombre || a.nombre });
    log('crear', `documentos #${id}: ${obtener('documentos', id).nombre}`, ip, quien);
    return json(res, 200, publico('documentos', obtener('documentos', id)));
  }
  let m = p.match(/^\/api\/documentos\/(\d+)\/descargar$/);
  if (m && method === 'GET') {
    exigir(yo, 'documentos', 'ver');
    const d = obtener('documentos', Number(m[1]));
    if (!d || !/^[a-f0-9]{32}$/.test(d.archivo_ruta || '')) throw new HttpError(404, 'Documento no encontrado.');
    const file = path.join(FILES_DIR, d.archivo_ruta);
    if (!fs.existsSync(file)) throw new HttpError(404, 'El archivo no existe en el disco.');
    const ascii = d.archivo_nombre.replace(/[^\x20-\x7e]/g, '_');
    res.writeHead(200, { ...SEC_HEADERS, 'Content-Type': 'application/octet-stream', 'Cache-Control': 'no-store',
      'Content-Disposition': `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(d.archivo_nombre)}` });
    return fs.createReadStream(file).pipe(res);
  }

  // ─── Nómina ───
  if (p.startsWith('/api/nomina')) exigir(yo, 'nomina', method === 'GET' ? 'ver' : 'editar');
  if (p === '/api/nomina' && method === 'GET') {
    const rows = db.prepare('SELECT * FROM nomina_periodos ORDER BY periodo DESC').all();
    return json(res, 200, rows.map((r) => ({ ...r, totales: JSON.parse(r.totales || '{}'), movimientos: undefined })));
  }
  if (p === '/api/nomina' && method === 'POST') {
    const b = await readBody(req, 10000);
    const periodo = String(b.periodo || '');
    if (!nomina.RE_PERIODO.test(periodo)) throw new HttpError(400, 'Periodo inválido (AAAA-MM, o AAAA-MM-Q1 / AAAA-MM-Q2 para quincenas).');
    const mensualYa = periodo.length > 7 ? db.prepare('SELECT 1 FROM nomina_periodos WHERE periodo = ?').get(periodo.slice(0, 7)) : db.prepare("SELECT 1 FROM nomina_periodos WHERE periodo LIKE ? AND periodo <> ?").get(periodo + '-Q%', periodo);
    if (mensualYa) throw new HttpError(409, periodo.length > 7 ? `Ya existe la nómina mensual de ${periodo.slice(0, 7)}; elimínela para pagar ese mes por quincenas.` : `Ese mes ya se está pagando por quincenas.`);
    const pid = tx(() => {
      let per = db.prepare('SELECT * FROM nomina_periodos WHERE periodo = ?').get(periodo);
      if (per && per.estado === 'Pagada') throw new HttpError(409, 'Esa nómina ya está pagada. Reábrala para modificarla.');
      if (!per) {
        const id = Number(db.prepare("INSERT INTO nomina_periodos (periodo, estado, creado) VALUES (?, 'Borrador', ?)").run(periodo, ahora()).lastInsertRowid);
        per = { id };
      }
      const emps = db.prepare('SELECT * FROM empleados WHERE tipo_contrato <> ? OR tipo_contrato IS NULL').all(HONORARIOS)
        .filter((e) => nomina.diasDelPeriodo(e, periodo) > 0 && (e.estado !== 'Retirado' || (e.fecha_retiro && e.fecha_retiro >= nomina.rangoPeriodo(periodo).desde)));
      const ins = db.prepare("INSERT OR IGNORE INTO nomina_detalle (periodo_id, empleado_id, empleado, novedades, calculo) VALUES (?, ?, '{}', '{}', '{}')");
      for (const e of emps) ins.run(per.id, e.id);
      recalcularPeriodo(per.id);
      return per.id;
    });
    log('nomina', `Nómina ${periodo} generada / recalculada`, ip, quien);
    return json(res, 200, periodoCompleto(pid));
  }
  m = p.match(/^\/api\/nomina\/(\d+)(?:\/(pagar|reabrir|detalle\/(\d+)))?$/);
  if (m) {
    const pid = Number(m[1]);
    const per = db.prepare('SELECT * FROM nomina_periodos WHERE id = ?').get(pid);
    if (!per) throw new HttpError(404, 'Periodo no encontrado.');
    if (!m[2] && method === 'GET') return json(res, 200, periodoCompleto(pid));
    if (!m[2] && method === 'DELETE') {
      if (per.estado === 'Pagada') throw new HttpError(409, 'Reabra la nómina antes de eliminarla.');
      db.prepare('DELETE FROM nomina_periodos WHERE id = ?').run(pid);
      log('nomina', `Nómina ${per.periodo} eliminada`, ip, quien);
      return json(res, 200, { ok: true });
    }
    if (m[3] && (method === 'PUT' || method === 'DELETE')) {
      if (per.estado === 'Pagada') throw new HttpError(409, 'La nómina está pagada. Reábrala para editarla.');
      const did = Number(m[3]);
      if (method === 'DELETE') db.prepare('DELETE FROM nomina_detalle WHERE id = ? AND periodo_id = ?').run(did, pid);
      else {
        const b = await readBody(req, 10000);
        db.prepare('UPDATE nomina_detalle SET novedades = ? WHERE id = ? AND periodo_id = ?').run(JSON.stringify(limpiarNovedades(b)), did, pid);
      }
      recalcularPeriodo(pid);
      return json(res, 200, periodoCompleto(pid));
    }
    if (m[2] === 'pagar' && method === 'POST') {
      if (per.estado === 'Pagada') throw new HttpError(409, 'Ya está pagada.');
      tx(() => {
        recalcularPeriodo(pid);
        const t = JSON.parse(db.prepare('SELECT totales FROM nomina_periodos WHERE id = ?').get(pid).totales || '{}');
        const fecha = hoy();
        const ids = [];
        const mov = (cat, desc, valor, comp) => { if (valor > 0) ids.push(insertar('movimientos', { fecha, tipo: 'Gasto', categoria: cat, descripcion: desc, valor, medio_pago: 'Transferencia', comprobante: comp, origen: 'nomina' })); };
        mov(CAT.sueldos, `Nómina ${per.periodo} — pago neto a ${t.empleados} persona(s)`, t.neto, `NOM-${per.periodo}`);
        mov(CAT.cuotas, `Cuotas IMSS e INFONAVIT ${per.periodo} (obrero y patronal)`, t.pila, `IMSS-${per.periodo}`);
        mov(CAT.sueldos, `ISR retenido por salarios ${per.periodo} (entero al SAT)`, t.isrRetenido, `ISR-${per.periodo}`);
        mov(CAT.isn, `Impuesto sobre nómina ${per.periodo}`, t.isn, `ISN-${per.periodo}`);
        db.prepare("UPDATE nomina_periodos SET estado = 'Pagada', pagado = ?, movimientos = ? WHERE id = ?").run(ahora(), JSON.stringify(ids), pid);
      });
      log('nomina', `Nómina ${per.periodo} marcada como pagada`, ip, quien);
      return json(res, 200, periodoCompleto(pid));
    }
    if (m[2] === 'reabrir' && method === 'POST') {
      tx(() => {
        for (const id of JSON.parse(per.movimientos || '[]')) db.prepare("DELETE FROM movimientos WHERE id = ? AND origen = 'nomina'").run(id);
        db.prepare("UPDATE nomina_periodos SET estado = 'Borrador', pagado = NULL, movimientos = NULL WHERE id = ?").run(pid);
      });
      log('nomina', `Nómina ${per.periodo} reabierta`, ip, quien);
      return json(res, 200, periodoCompleto(pid));
    }
  }

  // ─── CRUD genérico: /api/r/:recurso[/:id] ───
  m = p.match(/^\/api\/r\/([a-z_]+)(?:\/(\d+))?$/);
  if (m && RESOURCES[m[1]]) {
    const name = m[1], def = RESOURCES[name], hook = HOOKS[name] || {};
    const id = m[2] ? Number(m[2]) : null;
    exigir(yo, MOD_RECURSO[name], method === 'GET' ? 'ver' : 'editar');
    if (method === 'GET' && !id) return json(res, 200, db.prepare(`SELECT * FROM ${name} ORDER BY ${def.order || 'id DESC'}`).all().map((r) => publico(name, r)));
    if (method === 'GET' && id) { const r = obtener(name, id); if (!r) throw new HttpError(404, 'No encontrado.'); return json(res, 200, publico(name, r)); }
    if (method === 'POST' && !id) {
      if (def.noCreate) throw new HttpError(400, 'Use el formulario de subida.');
      const b = await readBody(req, 100000);
      const nid = tx(() => {
        const data = limpiar(name, b);
        hook.before && hook.before(data, null);
        const nid = insertar(name, data);
        hook.after && hook.after(nid);
        return nid;
      });
      log('crear', `${name} #${nid}`, ip, quien);
      return json(res, 200, publico(name, obtener(name, nid)));
    }
    if (method === 'PUT' && id) {
      const previo = obtener(name, id);
      if (!previo) throw new HttpError(404, 'No encontrado.');
      const b = await readBody(req, 100000);
      tx(() => {
        const data = limpiar(name, b, previo);
        hook.before && hook.before(data, previo);
        actualizar(name, id, data);
        hook.after && hook.after(id);
      });
      log('editar', `${name} #${id}`, ip, quien);
      return json(res, 200, publico(name, obtener(name, id)));
    }
    if (method === 'DELETE' && id) {
      const previo = obtener(name, id);
      if (!previo) throw new HttpError(404, 'No encontrado.');
      tx(() => {
        desvincular(name, id);
        db.prepare(`DELETE FROM ${name} WHERE id = ?`).run(id);
        if (name === 'movimientos') for (const [t, d] of Object.entries(RESOURCES)) if (d.fields.some((f) => f.k === 'movimiento_id')) db.prepare(`UPDATE ${t} SET movimiento_id = NULL WHERE movimiento_id = ?`).run(id);
      });
      hook.remove && hook.remove(previo);
      log('eliminar', `${name} #${id}`, ip, quien);
      return json(res, 200, { ok: true });
    }
  }

  throw new HttpError(404, 'Ruta no encontrada.');
}

// ───────────────────────── Archivos estáticos ─────────────────────────
const MIME = { '.webmanifest': 'application/manifest+json', '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json' };
function estatico(req, res, url) {
  let rel = decodeURIComponent(url.pathname);
  if (rel === '/' || !path.extname(rel)) rel = '/index.html';
  const file = path.normalize(path.join(PUBLIC_DIR, rel));
  if (!file.startsWith(PUBLIC_DIR + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
    res.writeHead(404, SEC_HEADERS); return res.end('No encontrado');
  }
  res.writeHead(200, { ...SEC_HEADERS, 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
  fs.createReadStream(file).pipe(res);
}

const server = http.createServer(async (req, res) => {
  let url;
  try { url = new URL(req.url, 'http://localhost'); } catch { res.writeHead(400); return res.end(); }
  try {
    if (url.pathname.startsWith('/api/')) await api(req, res, url);
    else if (req.method === 'GET' || req.method === 'HEAD') estatico(req, res, url);
    else { res.writeHead(405, SEC_HEADERS); res.end(); }
  } catch (e) {
    const status = e.status || 500;
    if (status === 500) console.error(e);
    if (!res.headersSent) json(res, status, { error: status === 500 ? 'Error interno del servidor.' : e.message });
    else res.end();
  }
});

// Limpieza periódica de sesiones caducadas
setInterval(() => {
  db.prepare('DELETE FROM sesiones WHERE creado < ?').run(Date.now() - SESION_MAX_MS);
  db.prepare('DELETE FROM bitacora WHERE id NOT IN (SELECT id FROM bitacora ORDER BY id DESC LIMIT 5000)').run();
}, 60 * 60 * 1000).unref();

function arrancar(port = PORT, host = HOST, silencioso = false) {
  if (!hayCuenta()) {
    CODIGO_INSTALACION = String(crypto.randomInt(100000, 1000000));
    // Si el sistema corre oculto no hay ventana: el código también queda en un archivo (se borra al instalar).
    if (!silencioso) try { fs.writeFileSync(ARCHIVO_CODIGO, `Código de instalación: ${CODIGO_INSTALACION}\r\nAbra http://localhost:${port} y escríbalo en la pantalla de configuración inicial.\r\n`); } catch { /* sin permiso */ }
  }
  return new Promise((resolve, reject) => {
    server.once('error', (e) => {
      if (e.code === 'EADDRINUSE') {
        console.log(`\n  El sistema ya está encendido (o el puerto ${port} está ocupado por otro programa).\n  Abra http://localhost:${port} en su navegador.\n`);
        if (!silencioso) process.exit(0);
      }
      reject(e);
    });
    server.listen(port, host, () => {
    if (!silencioso) {
      try { fs.writeFileSync(ARCHIVO_PID, String(process.pid)); } catch { /* sin permiso */ }
      const quitarPid = () => { try { if (fs.readFileSync(ARCHIVO_PID, 'utf8') === String(process.pid)) fs.rmSync(ARCHIVO_PID); } catch { /* ya no está */ } };
      process.on('exit', quitarPid);
      for (const sig of ['SIGINT', 'SIGTERM', 'SIGBREAK', 'SIGHUP']) process.on(sig, () => { server.close(); try { db.close(); } catch { /* cerrada */ } process.exit(0); });
    }
    if (!silencioso) {
      const dir = `http://${host === '0.0.0.0' ? 'localhost' : host}:${server.address().port}`;
      console.log('\n  IMPULSO CAPITAL CIUDADANO — Sistema de gestión');
      console.log(`  Abra en su navegador: ${dir}\n`);
      if (CODIGO_INSTALACION) {
        console.log('  ┌────────────────────────────────────────────┐');
        console.log(`  │  PRIMERA VEZ — Código de instalación: ${CODIGO_INSTALACION} │`);
        console.log('  └────────────────────────────────────────────┘');
        console.log('  Escríbalo en la pantalla de configuración inicial.\n');
      }
      console.log('  Para detener el servidor presione Ctrl + C.\n');
    }
    resolve({ port: server.address().port, codigo: CODIGO_INSTALACION });
    });
  });
}

if (require.main === module) {
  arrancar().then(() => {
    for (const mod of MODULOS_EXTRA) for (const t of mod.periodicas || []) {
      const correr = () => { try { const r = t.fn(); if (r && r.catch) r.catch((e) => console.error(e)); } catch (e) { console.error(e); } };
      setTimeout(correr, t.primera ?? 60 * 1000).unref();
      setInterval(correr, t.cada).unref();
    }
    // Unity: primera sincronización al minuto de arrancar y luego cada hora.
    setTimeout(() => sincronizarUnity(), 60 * 1000).unref();
    setInterval(() => sincronizarUnity(), 60 * 60 * 1000).unref();
    // Google Play publica informes diarios: se revisa a los 2 minutos de arrancar y luego cada 3 horas.
    setTimeout(() => sincronizarPlay(), 2 * 60 * 1000).unref();
    setInterval(() => sincronizarPlay(), 3 * 60 * 60 * 1000).unref();
  });
}

module.exports = { server, db, arrancar, sincronizarUnity, sincronizarPlay, ctx };
