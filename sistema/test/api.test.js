'use strict';
// Pruebas de extremo a extremo de la API (base de datos temporal).
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const http = require('node:http');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'icc-test-'));
process.env.DATA_DIR = TMP;
// Servidor falso de Unity para las pruebas
let ultimaConsultaUnity = null;
const hoyISO = new Date().toISOString().slice(0, 10);
const mesISO = hoyISO.slice(0, 7);
const unityFalso = http.createServer((q, r) => {
  const u = new URL(q.url, 'http://x');
  ultimaConsultaUnity = { path: u.pathname, params: Object.fromEntries(u.searchParams), accept: q.headers.accept };
  if (u.searchParams.get('apikey') !== 'clave-de-prueba-1234567890') { r.writeHead(401); return r.end('{"error":"unauthorized"}'); }
  r.writeHead(200, { 'Content-Type': 'text/csv' });
  r.end(`timestamp,source_game_id,platform,adrequest_count,available_sum,revenue_sum,start_count,view_count\n${hoyISO}T00:00:00.000Z,5551234,android,1000,950,12.5,900,850\n${hoyISO}T00:00:00.000Z,5551234,ios,100,90,"1.5",80,70\n`);
});
unityFalso.listen(0);
const { crearGoogleFalso } = require('./google-falso');
const google = crearGoogleFalso();
google.srv.listen(0);
const gUrl = `http://127.0.0.1:${google.srv.address().port}`;
process.env.GOOGLE_TOKEN_URL = gUrl + '/token';
process.env.GOOGLE_STORAGE_URL = gUrl;
process.env.GOOGLE_PUBLISHER_URL = gUrl;
process.env.GOOGLE_ANALYTICS_URL = gUrl;
// Servidor del juego de prueba
let juegoCaido = false;
const juegoFalso = http.createServer((q, r) => {
  if (juegoCaido) { r.writeHead(503); return r.end(); }
  if (q.headers.authorization !== 'Bearer clave-estado-123') { r.writeHead(401); return r.end(); }
  r.writeHead(200, { 'Content-Type': 'application/json' }); r.end(JSON.stringify({ jugadores_en_linea: 37, salas_activas: 6, version: '16.3', 'mal campo': 1, nombres: ['x'] }));
});
juegoFalso.listen(0);
// Stripe de prueba: 150 movimientos en 2 páginas + saldo
const segundos = (diasAtras) => Math.floor((Date.now() - diasAtras * 864e5) / 1000);
const stripeTx = [];
for (let i = 0; i < 140; i++) stripeTx.push({ id: `txn_c${i}`, object: 'balance_transaction', amount: 499, fee: 44, net: 455, currency: 'usd', type: 'charge', reporting_category: 'charge', created: segundos(1 + (i % 5)), available_on: segundos(-2), status: i < 10 ? 'pending' : 'available', description: 'Paquete 1.000 Monedas' });
stripeTx.push({ id: 'txn_r1', amount: -499, fee: 0, net: -499, currency: 'usd', type: 'refund', reporting_category: 'refund', created: segundos(2), status: 'available', description: 'Reembolso' });
stripeTx.push({ id: 'txn_p1', amount: -30000, fee: 0, net: -30000, currency: 'usd', type: 'payout', reporting_category: 'payout', created: segundos(3), status: 'available', description: 'STRIPE PAYOUT' });
for (let i = 0; i < 8; i++) stripeTx.push({ id: `txn_x${i}`, amount: 10, fee: 0, net: 10, currency: 'usd', type: 'adjustment', reporting_category: 'other_adjustment', created: segundos(4), status: 'available', description: 'Ajuste' });
let stripeConsultas = [];
const stripeFalso = http.createServer((q, r) => {
  const u = new URL(q.url, 'http://x');
  stripeConsultas.push(u.pathname + u.search);
  const k = (q.headers.authorization || '').replace('Bearer ', '');
  if (k === 'rk_live_sinpermiso1234') { r.writeHead(403, { 'Content-Type': 'application/json' }); return r.end('{"error":{"message":"The provided key does not have the required permissions"}}'); }
  if (k !== 'rk_live_prueba1234567890') { r.writeHead(401, { 'Content-Type': 'application/json' }); return r.end('{"error":{"message":"Invalid API Key"}}'); }
  r.writeHead(200, { 'Content-Type': 'application/json' });
  if (u.pathname === '/v1/balance') return r.end(JSON.stringify({ object: 'balance', livemode: true, available: [{ amount: 125050, currency: 'usd' }], pending: [{ amount: 4550, currency: 'usd' }] }));
  const desde = Number(u.searchParams.get('created[gte]')), lim = Number(u.searchParams.get('limit')), tras = u.searchParams.get('starting_after');
  let lista = stripeTx.filter((t) => t.created >= desde);
  if (tras) lista = lista.slice(lista.findIndex((t) => t.id === tras) + 1);
  r.end(JSON.stringify({ object: 'list', data: lista.slice(0, lim), has_more: lista.length > lim }));
});
stripeFalso.listen(0);
process.env.STRIPE_API_URL = `http://127.0.0.1:${stripeFalso.address().port}`;
// Tienda del servidor del juego de prueba
let tiendaConsulta = null;
const tiendaFalsa = http.createServer((q, r) => {
  const u = new URL(q.url, 'http://x');
  tiendaConsulta = Object.fromEntries(u.searchParams);
  if (q.headers.authorization !== 'Bearer clave-tienda-xyz') { r.writeHead(401); return r.end(); }
  const f = (d) => new Date(Date.now() - d * 864e5).toISOString();
  r.writeHead(200, { 'Content-Type': 'application/json' });
  r.end(JSON.stringify({ moneda_virtual: 'Monedas', ventas: [
    { id: 'v1', fecha: f(0), producto: 'Paquete 1.000 Monedas', categoria: 'Moneda virtual', precio: 4.99, moneda: 'USD', cantidad: 1, moneda_virtual: 1000, jugador: 'anon-aaa', plataforma: 'android', metodo: 'stripe', estado: 'pagada' },
    { id: 'v2', fecha: f(1), producto: 'Paquete 1.000 Monedas', categoria: 'Moneda virtual', precio: 4.99, moneda: 'USD', cantidad: 2, moneda_virtual: 1000, jugador: 'anon-bbb', plataforma: 'pc', metodo: 'stripe', estado: 'pagada' },
    { id: 'v3', fecha: f(2), producto: 'Pase de batalla', categoria: 'Pase', precio: 199, moneda: 'MXN', cantidad: 1, jugador: 'anon-aaa', plataforma: 'android', metodo: 'google_play', estado: 'pagada' },
    { id: 'v4', fecha: f(3), producto: 'Skin Ceniza', categoria: 'Skin', precio: 2.99, moneda: 'USD', jugador: 'anon-ccc', plataforma: 'pc', metodo: 'stripe', estado: 'reembolsada' },
    { id: 'v5', fecha: 'no es fecha', producto: 'malo', precio: 1 },
  ], consumos: [
    { id: 'c1', fecha: f(0), producto: 'Traje Ceniza', categoria: 'Skin', costo: 750, jugador: 'anon-aaa' },
    { id: 'c2', fecha: f(1), producto: 'Hacha dorada', categoria: 'Arma', costo: 400, jugador: 'anon-bbb' },
  ] }));
});
tiendaFalsa.listen(0);
// Telegram y correo de prueba
const telegramRecibidos = [];
const telegramFalso = http.createServer((q, r) => {
  let b = ''; q.on('data', (c) => (b += c)); q.on('end', () => {
    const ok = q.url.startsWith('/bot123456789:' + 'A'.repeat(35) + '/');
    r.writeHead(ok ? 200 : 401, { 'Content-Type': 'application/json' });
    if (!ok) return r.end('{"ok":false}');
    if (q.url.endsWith('/getUpdates')) return r.end(JSON.stringify({ ok: true, result: [{ message: { chat: { id: 987654, first_name: 'Gerencia' } } }] }));
    telegramRecibidos.push(JSON.parse(b)); r.end('{"ok":true}');
  });
});
telegramFalso.listen(0);
process.env.TELEGRAM_API_URL = `http://127.0.0.1:${telegramFalso.address().port}`;
process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0'; // el correo de prueba usa un certificado temporal
const { crearCorreoFalso } = require('./correo-falso');
const correoFalso = crearCorreoFalso({ usuario: 'alertas@empresa.co', clave: 'clave-app-16' });
correoFalso.srv.listen(0);
process.env.UNITY_API_URL = `http://127.0.0.1:${unityFalso.address().port}`;
const { server, arrancar, ctx } = require('../server');
let base, codigo, cookie = '';

async function req(method, url, body, extra = {}) {
  const headers = { 'X-ICC': '1', ...(cookie ? { Cookie: cookie } : {}), ...extra };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const r = await fetch(base + url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const sc = r.headers.get('set-cookie');
  if (sc) cookie = sc.split(';')[0];
  let data = null; try { data = await r.json(); } catch {}
  return { status: r.status, data, headers: r.headers };
}

before(async () => { ({ port: base, codigo } = await arrancar(0, '127.0.0.1', true)); base = `http://127.0.0.1:${base}`; });
after(() => { server.close(); unityFalso.close(); google.srv.close(); juegoFalso.close(); stripeFalso.close(); tiendaFalsa.close(); telegramFalso.close(); correoFalso.srv.close(); correoFalso.limpiar(); fs.rmSync(TMP, { recursive: true, force: true }); });

test('instalación y acceso', async () => {
  assert.equal((await req('GET', '/api/estado')).data.configurado, false);
  assert.equal((await req('GET', '/api/r/empleados')).status, 401);
  assert.equal((await req('POST', '/api/instalar', { numero: '901234567-8', clave: 'Clave12345x', codigo: '000' })).status, 403);
  assert.equal((await req('POST', '/api/instalar', { numero: '901234567-8', clave: 'corta', codigo })).status, 400);
  assert.equal((await req('POST', '/api/instalar', { numero: '901.234.567-8', clave: 'Clave12345x', codigo })).status, 200);
  assert.equal((await req('POST', '/api/instalar', { numero: 'x', clave: 'Clave12345x', codigo })).status, 409);
  await req('POST', '/api/logout', {});
  cookie = '';
  assert.equal((await req('POST', '/api/login', { numero: '901234567-8', clave: 'mala' })).status, 401);
  assert.equal((await req('POST', '/api/login', { numero: '901234567-8', clave: 'Clave12345x' })).status, 200);
  assert.equal((await req('GET', '/api/estado')).data.autenticado, true);
});

test('protección CSRF', async () => {
  const r = await fetch(base + '/api/r/terceros', { method: 'POST', headers: { Cookie: cookie, 'Content-Type': 'application/json' }, body: '{"nombre":"x"}' });
  assert.equal(r.status, 403);
  const r2 = await req('POST', '/api/r/terceros', { nombre: 'x', tipo: 'Cliente' }, { Origin: 'http://malicioso.example' });
  assert.equal(r2.status, 403);
});

test('cobro pagado genera ingreso contable', async () => {
  const t = await req('POST', '/api/r/terceros', { nombre: 'Cliente SAS', tipo: 'Cliente', identificacion: 'CSA010101AB8' });
  assert.equal(t.status, 200);
  const f = await req('POST', '/api/r/facturas', { fecha: '2026-11-01', tercero_id: t.data.id, concepto: 'Desarrollo', subtotal: 1000000, iva_pct: '16', estado: 'Pendiente' });
  assert.equal(f.data.total, 1160000);
  assert.match(f.data.numero, /^NC-0001$/);
  const p = await req('PUT', `/api/r/facturas/${f.data.id}`, { estado: 'Pagada' });
  assert.ok(p.data.movimiento_id);
  const movs = (await req('GET', '/api/r/movimientos')).data;
  assert.equal(movs.length, 1);
  assert.equal(movs[0].valor, 1000000);
  assert.equal(movs[0].iva, 160000);
  await req('PUT', `/api/r/facturas/${f.data.id}`, { estado: 'Pendiente' });
  assert.equal((await req('GET', '/api/r/movimientos')).data.length, 0);
});

test('validaciones', async () => {
  assert.equal((await req('POST', '/api/r/movimientos', { fecha: 'ayer', tipo: 'Ingreso', categoria: '4299 Otros ingresos', descripcion: 'x', valor: 1 })).status, 400);
  assert.equal((await req('POST', '/api/r/movimientos', { fecha: '2026-11-01', tipo: 'Robo', categoria: '4299 Otros ingresos', descripcion: 'x', valor: 1 })).status, 400);
  assert.equal((await req('POST', '/api/r/empleados', { nombres: 'A' })).status, 400);
});

test('nómina: cálculo y pago', async () => {
  const e = await req('POST', '/api/r/empleados', { nombres: 'Ana', apellidos: 'Gómez', documento: 'GOAA900101MDFMNN03', rfc: 'GOAA900101AB8', nss: '12345678903', cargo: 'Programadora', fecha_ingreso: '2025-01-01', tipo_contrato: 'Tiempo indeterminado', salario: 15000, estado: 'Activo' });
  assert.equal(e.status, 200);
  await req('POST', '/api/r/empleados', { nombres: 'Carlos', apellidos: 'Ruiz', documento: 'RUCC900101HDFZRR08', cargo: 'Artista', fecha_ingreso: '2025-01-01', tipo_contrato: 'Honorarios (servicios profesionales)', salario: 30000, estado: 'Activo' });
  const n = await req('POST', '/api/nomina', { periodo: '2026-11' });
  assert.equal(n.status, 200);
  assert.equal(n.data.detalle.length, 1, 'el de honorarios no entra a nómina');
  const c = n.data.detalle[0].calculo;
  assert.equal(c.sueldo, 15000);
  assert.ok(c.isrRetenido > 0 && c.imssObrero > 0 && c.cuotasPatron > c.imssObrero);
  assert.equal(c.isn, 450, 'impuesto sobre nómina 3 %');
  assert.equal(c.neto, Math.round((15000 - c.isrRetenido - c.imssObrero) * 100) / 100);
  assert.equal(n.data.detalle[0].empleado.rfc, 'GOAA900101AB8', 'la foto del empleado guarda el RFC');
  const nov = await req('PUT', `/api/nomina/${n.data.id}/detalle/${n.data.detalle[0].id}`, { dias: 15, he_dobles: 10, domingos: 1 });
  assert.equal(nov.data.detalle[0].calculo.dias, 15);
  assert.equal(nov.data.detalle[0].calculo.extrasDobles, 1250, '10 h × (500 / 8) × 2');
  assert.equal(nov.data.detalle[0].calculo.primaDominical, 125);
  const pg = await req('POST', `/api/nomina/${n.data.id}/pagar`, {});
  assert.equal(pg.data.estado, 'Pagada');
  const movs = (await req('GET', '/api/r/movimientos')).data.filter((m) => m.origen === 'nomina');
  assert.equal(movs.length, 4, 'neto, cuotas IMSS/INFONAVIT, ISR retenido e ISN');
  assert.ok(movs.some((m) => m.categoria.startsWith('6103')), 'ISN en su cuenta');
  await req('POST', `/api/nomina/${n.data.id}/reabrir`, {});
  assert.equal((await req('GET', '/api/r/movimientos')).data.filter((m) => m.origen === 'nomina').length, 0);
});

test('nómina quincenal', async () => {
  const q1 = await req('POST', '/api/nomina', { periodo: '2026-10-Q1' });
  assert.equal(q1.status, 200, JSON.stringify(q1.data));
  const c = q1.data.detalle[0].calculo;
  assert.equal(c.sueldo, 7500, 'media quincena de 15,000');
  assert.ok(c.quincenal);
  assert.equal(c.dias, 15);
  const q2 = (await req('POST', '/api/nomina', { periodo: '2026-10-Q2' })).data;
  assert.equal(q2.detalle[0].calculo.dias, 16, 'la 2.ª quincena de octubre tiene 16 días');
  assert.equal(q2.detalle[0].calculo.sueldo, 7500);
  assert.equal((await req('POST', '/api/nomina', { periodo: '2026-10' })).status, 409, 'no se mezclan mensual y quincenas');
  assert.equal((await req('POST', '/api/nomina', { periodo: '2026-11-Q1' })).status, 409, 'noviembre ya es mensual');
  assert.equal((await req('POST', '/api/nomina', { periodo: '2026-10-Q3' })).status, 400);
  for (const p of [q1.data.id, q2.id]) assert.equal((await req('DELETE', `/api/nomina/${p}`)).status, 200);
});

test('documentos: subir y descargar', async () => {
  const datos = Buffer.from('hola mundo').toString('base64');
  const d = await req('POST', '/api/documentos/subir', { nombre: 'Constancia', categoria: 'Constancia de situación fiscal (SAT)', archivo: { nombre: 'rut ñ.pdf', tipo: 'application/pdf', datos } });
  assert.equal(d.status, 200);
  assert.equal(d.data.archivo_ruta, undefined, 'la ruta interna no se expone');
  const r = await fetch(`${base}/api/documentos/${d.data.id}/descargar`, { headers: { Cookie: cookie } });
  assert.equal(await r.text(), 'hola mundo');
  assert.match(r.headers.get('content-disposition'), /attachment/);
  assert.equal((await req('DELETE', `/api/r/documentos/${d.data.id}`)).status, 200);
});

test('usuarios por empleado con permisos', async () => {
  const admin = cookie;
  const emp = (await req('GET', '/api/r/empleados')).data[0];
  // Crear usuario de marketing vinculado a un empleado
  assert.equal((await req('POST', '/api/usuarios', { nombre: 'Ana', usuario: 'Ana Gómez', rol: 'Marketing', clave: 'Temporal123x' })).status, 400, 'usuario con espacios');
  assert.equal((await req('POST', '/api/usuarios', { nombre: 'Ana', usuario: 'admin', rol: 'Marketing', clave: 'Temporal123x' })).status, 400, 'admin reservado');
  const u = await req('POST', '/api/usuarios', { nombre: 'Ana Gómez', usuario: 'ana.gomez', empleado_id: emp.id, rol: 'Marketing', clave: 'Temporal123x' });
  assert.equal(u.status, 200);
  assert.equal(u.data.hash, undefined, 'no expone el hash');
  assert.equal(u.data.permisos.nomina, 'no');
  assert.equal((await req('POST', '/api/usuarios', { nombre: 'Otra', usuario: 'ana.gomez', rol: 'Marketing', clave: 'Temporal123x' })).status, 409);

  // Entrar como Ana: número + usuario + contraseña
  cookie = '';
  assert.equal((await req('POST', '/api/login', { numero: '901234567-8', usuario: 'ana.gomez', clave: 'mala' })).status, 401);
  const l = await req('POST', '/api/login', { numero: '901234567-8', usuario: 'ANA.GOMEZ', clave: 'Temporal123x' });
  assert.equal(l.status, 200);
  assert.equal(l.data.debe_cambiar, true);
  assert.equal((await req('GET', '/api/r/campanas')).status, 403, 'bloqueado hasta cambiar la clave temporal');
  assert.equal((await req('POST', '/api/cambiar-clave', { actual: 'Temporal123x', nueva: 'MiClaveAna2026' })).status, 200);
  const yo = (await req('GET', '/api/yo')).data;
  assert.equal(yo.usuario, 'ana.gomez');
  assert.equal(yo.debe_cambiar, false);

  // Permisos: marketing sí, nómina/contabilidad/usuarios/respaldo no
  assert.equal((await req('GET', '/api/r/campanas')).status, 200);
  assert.equal((await req('POST', '/api/r/campanas', { nombre: 'Lanzamiento' })).status, 200);
  assert.equal((await req('GET', '/api/r/terceros')).status, 200, 'terceros: ver');
  assert.equal((await req('POST', '/api/r/terceros', { nombre: 'X', tipo: 'Cliente' })).status, 403, 'terceros: no editar');
  assert.equal((await req('GET', '/api/nomina')).status, 403);
  assert.equal((await req('GET', '/api/r/movimientos')).status, 403);
  assert.equal((await req('GET', '/api/r/empleados')).status, 403);
  assert.equal((await req('GET', '/api/usuarios')).status, 403);
  assert.equal((await req('GET', '/api/respaldo')).status, 403);
  assert.equal((await req('PUT', '/api/config', { razon_social: 'X' })).status, 403);
  assert.equal((await req('POST', '/api/cambiar-clave', { actual: 'MiClaveAna2026', numero: '999999' })).status, 403, 'no cambia el NIT');
  // Selectores: solo nombres, sin cédula
  const op = (await req('GET', '/api/opciones/empleados')).data;
  assert.deepEqual(Object.keys(op[0]).sort(), ['apellidos', 'id', 'nombres']);
  assert.equal((await req('GET', '/api/opciones/empleados?para=contratos')).status, 403, 'datos extra exigen permiso del módulo');
  // Bitácora: solo su actividad
  const seg = (await req('GET', '/api/seguridad')).data;
  assert.equal(seg.admin, false);
  assert.ok(seg.bitacora.every((b) => b.usuario === 'ana.gomez'));
  const anaCookie = cookie;

  // El administrador desactiva a Ana: su sesión deja de valer
  cookie = admin;
  const bit = (await req('GET', '/api/seguridad')).data.bitacora;
  assert.ok(bit.some((b) => b.usuario === 'ana.gomez' && b.detalle.includes('campanas')), 'la bitácora registra quién creó la campaña');
  assert.equal((await req('PUT', `/api/usuarios/${u.data.id}`, { activo: false })).status, 200);
  cookie = anaCookie;
  assert.equal((await req('GET', '/api/r/campanas')).status, 401);
  assert.equal((await req('POST', '/api/login', { numero: '901234567-8', usuario: 'ana.gomez', clave: 'MiClaveAna2026' })).status, 401);

  // Rol personalizado: solo ver contratos
  cookie = admin;
  const p = await req('POST', '/api/usuarios', { nombre: 'Abogado', usuario: 'abogado', rol: 'Personalizado', permisos: { contratos: 'ver', nomina: 'superpoder' }, clave: 'Temporal123x' });
  assert.equal(p.data.permisos.contratos, 'ver');
  assert.equal(p.data.permisos.nomina, 'no', 'nivel inválido se ignora');
  cookie = '';
  await req('POST', '/api/login', { numero: '901234567-8', usuario: 'abogado', clave: 'Temporal123x' });
  await req('POST', '/api/cambiar-clave', { actual: 'Temporal123x', nueva: 'Abogado2026x' });
  assert.equal((await req('GET', '/api/r/contratos')).status, 200);
  assert.equal((await req('GET', '/api/opciones/empleados?para=contratos')).status, 200);
  assert.equal((await req('POST', '/api/r/contratos', { titulo: 'x', tipo: 'Otro', fecha_inicio: '2026-01-01' })).status, 403);
  cookie = admin;
});

test('integración con Unity Ads', async () => {
  // Sin configurar
  assert.equal((await req('POST', '/api/integraciones/unity/sincronizar', {})).status, 502);
  assert.equal((await req('PUT', '/api/integraciones', { unity_org_id: 'org 1; DROP' })).status, 400);
  // Clave equivocada → mensaje claro, sin filtrar la clave
  await req('PUT', '/api/integraciones', { unity_org_id: '99887766', unity_clave: 'clave-equivocada-000000', trm: 20 });
  const mal = await req('POST', '/api/integraciones/unity/sincronizar', {});
  assert.equal(mal.status, 502);
  assert.match(mal.data.error, /rechazó la clave/);
  assert.ok(!JSON.stringify(mal.data).includes('clave-equivocada'));
  // Clave correcta
  await req('PUT', '/api/integraciones', { unity_clave: 'clave-de-prueba-1234567890' });
  const ok = await req('POST', '/api/integraciones/unity/sincronizar', {});
  assert.equal(ok.status, 200);
  assert.equal(ok.data.filas, 2);
  assert.equal(ultimaConsultaUnity.path, '/stats/v1/operate/organizations/99887766');
  assert.equal(ultimaConsultaUnity.params.groupBy, 'game,platform');
  assert.equal(ultimaConsultaUnity.params.scale, 'day');
  assert.match(ultimaConsultaUnity.params.fields, /revenue_sum/);
  const est = (await req('GET', '/api/unity/estadisticas?dias=7')).data;
  assert.equal(est.filas.length, 2);
  assert.equal(est.filas.reduce((a, f) => a + f.ingresos, 0), 14);
  // Movimiento contable estimado del mes (14 USD × 20) y sin duplicar al resincronizar
  await req('POST', '/api/integraciones/unity/sincronizar', {});
  const movs = (await req('GET', '/api/r/movimientos')).data.filter((m) => m.origen === 'unity');
  assert.equal(movs.length, 1);
  assert.equal(movs[0].valor, 280);
  assert.equal(movs[0].comprobante, `UNITY-${mesISO}`);
  // La clave nunca sale del servidor
  const todo = JSON.stringify([(await req('GET', '/api/config')).data, (await req('GET', '/api/integraciones')).data]);
  assert.ok(!todo.includes('clave-de-prueba'));
  const resp = await fetch(base + '/api/respaldo', { headers: { Cookie: cookie } });
  assert.ok(!(await resp.text()).includes('clave-de-prueba'));
  assert.equal((await req('GET', '/api/integraciones')).data.unity.clave_configurada, true);
});

test('integración con Google Play', async () => {
  // Validaciones de la cuenta de servicio
  assert.equal((await req('PUT', '/api/integraciones', { play_cuenta: '{"hola":1}' })).status, 400);
  assert.equal((await req('PUT', '/api/integraciones', { play_cuenta: 'no es json' })).status, 400);
  assert.equal((await req('PUT', '/api/integraciones', { play_bucket: 'gs://Bucket Malo/' })).status, 400);
  // Configurar
  assert.equal((await req('PUT', '/api/integraciones', { play_bucket: `gs://${google.bucket}/stats`, play_cuenta: JSON.stringify(google.cuenta) })).status, 200);
  // Sin paquete en los juegos → mensaje claro
  let s = await req('POST', '/api/integraciones/play/sincronizar', {});
  assert.equal(s.status, 502);
  assert.match(s.data.error, /ID del paquete/);
  const juego = (await req('GET', '/api/r/juegos')).data[0];
  await req('PUT', `/api/r/juegos/${juego.id}`, { paquete: google.paquete });
  s = await req('POST', '/api/integraciones/play/sincronizar', {});
  assert.equal(s.status, 200, JSON.stringify(s.data));
  assert.ok(s.data.estadisticas >= 25, 'días de estadísticas');
  assert.equal(s.data.resenas, 3);
  const d = (await req('GET', '/api/play/estadisticas?dias=60')).data;
  assert.ok(d.estadisticas.every((r) => r.paquete === google.paquete && r.instalaciones > 0));
  assert.ok(d.estadisticas.some((r) => r.calificacion_total === 4.31));
  assert.ok(d.ventas.some((v) => v.moneda === 'USD' && v.producto === 'pack_fundador'), 'lee CSV con comas entre comillas');
  assert.ok(!d.ventas.some((v) => v.pedidos && v.fecha && v.producto === 'sin_anuncios' && v.monto % 99 !== 0));
  assert.equal(d.resenas.find((r) => r.id === 'r2').respondida, 1);
  assert.equal(d.resenas.find((r) => r.id === 'r2').respuesta, '¡Gracias!');
  // Responder una reseña (el id de Google lleva «:»)
  assert.equal((await req('POST', `/api/play/resenas/${encodeURIComponent('gp:AOqpTOr1')}/responder`, { texto: 'x'.repeat(351) })).status, 400);
  const respR = await req('POST', `/api/play/resenas/${encodeURIComponent('gp:AOqpTOr1')}/responder`, { texto: '¡Gracias Camila! Revisaremos las salas grandes.' });
  assert.equal(respR.status, 200, JSON.stringify(respR.data));
  assert.deepEqual(google.respuestas.at(-1), { id: 'gp:AOqpTOr1', texto: '¡Gracias Camila! Revisaremos las salas grandes.' });
  const r1 = (await req('GET', '/api/play/estadisticas')).data.resenas.find((r) => r.id === 'gp:AOqpTOr1');
  assert.equal(r1.respondida, 1);
  assert.match(r1.respuesta, /Camila/);
  // El portafolio se actualiza con el último dato
  const j2 = (await req('GET', `/api/r/juegos/${juego.id}`)).data;
  assert.equal(j2.calificacion, 4.31);
  assert.ok(j2.descargas >= 12000 && j2.usuarios_activos >= 5200);
  // Contabilidad: ventas y comisión de Google por mes, sin duplicar al resincronizar
  await req('POST', '/api/integraciones/play/sincronizar', {});
  const movs = (await req('GET', '/api/r/movimientos')).data.filter((m) => m.origen === 'googleplay');
  const ing = movs.filter((m) => m.tipo === 'Ingreso'), fee = movs.filter((m) => m.tipo === 'Gasto');
  assert.ok(ing.length >= 1 && ing.length === fee.length);
  assert.ok(ing.every((m) => m.valor === 1000 && m.categoria.startsWith('4102')));
  assert.ok(fee.every((m) => m.valor === 150 && m.categoria.startsWith('6112')));
  // La llave privada nunca sale del servidor
  const todo = JSON.stringify([(await req('GET', '/api/config')).data, (await req('GET', '/api/integraciones')).data]);
  assert.ok(!todo.includes('PRIVATE KEY'));
  assert.ok(todo.includes(google.cuenta.client_email), 'muestra el correo para invitarlo en Play Console');
  const resp = await fetch(base + '/api/respaldo', { headers: { Cookie: cookie } });
  assert.ok(!(await resp.text()).includes('PRIVATE KEY'));
});

test('respaldo automático y restauración', async () => {
  const { DatabaseSync } = require('node:sqlite');
  const respaldo = require('../respaldo');
  const destino = fs.mkdtempSync(path.join(os.tmpdir(), 'icc-copias-'));
  assert.equal((await req('PUT', '/api/respaldos/config', { carpeta: 'relativa/no' })).status, 400);
  assert.equal((await req('PUT', '/api/respaldos/config', { carpeta: path.join(TMP, 'archivos', 'x') })).status, 400, 'no dentro de data');
  assert.equal((await req('PUT', '/api/respaldos/config', { carpeta: destino, conservar: 3 })).status, 200);
  // documento para comprobar que se copian los archivos
  await req('POST', '/api/documentos/subir', { nombre: 'Estatutos', categoria: 'Legal / Societario', archivo: { nombre: 'e.txt', tipo: 'text/plain', datos: Buffer.from('estatutos').toString('base64') } });
  const r = await req('POST', '/api/respaldos', {});
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.ok(r.data.archivosNuevos >= 1);
  const copia = new DatabaseSync(path.join(destino, r.data.archivo));
  assert.equal(copia.prepare('SELECT COUNT(*) n FROM secretos').get().n, 0, 'sin claves de integraciones');
  assert.equal(copia.prepare('SELECT COUNT(*) n FROM sesiones').get().n, 0, 'sin sesiones');
  assert.ok(copia.prepare('SELECT COUNT(*) n FROM empleados').get().n >= 1);
  copia.close();
  // Conserva solo las últimas 3
  for (let i = 0; i < 4; i++) { await new Promise((x) => setTimeout(x, 1100)); await req('POST', '/api/respaldos', {}); }
  const lista = (await req('GET', '/api/respaldos')).data.lista;
  assert.equal(lista.length, 3);
  // Restaurar en una carpeta aparte (simula otra computadora)
  const otra = path.join(TMP, 'otra-data');
  const x = respaldo.restaurar({ destino, archivo: lista[0].archivo, dataDir: otra, filesDir: path.join(otra, 'archivos') });
  assert.ok(x.recuperados >= 1);
  const rest = new DatabaseSync(path.join(otra, 'empresa.db'));
  assert.ok(rest.prepare('SELECT COUNT(*) n FROM documentos').get().n >= 1);
  rest.close();
  assert.throws(() => respaldo.restaurar({ destino, archivo: '../../etc/passwd', dataDir: otra, filesDir: otra }));
});

test('vacaciones, prestaciones y liquidación', async () => {
  const e = (await req('POST', '/api/r/empleados', { nombres: 'Pedro', apellidos: 'Lara', documento: 'LAPP900101HDFRDD02', rfc: 'LAPP900101AB7', nss: '11111111115', cargo: 'QA', fecha_ingreso: '2024-01-01', tipo_contrato: 'Tiempo indeterminado', salario: 15000, estado: 'Activo' })).data;
  const v = await req('POST', '/api/r/vacaciones', { empleado_id: e.id, desde: '2026-12-21', hasta: '2027-01-08', estado: 'Aprobada' });
  assert.equal(v.data.dias_habiles, 13);
  assert.equal((await req('POST', '/api/r/vacaciones', { empleado_id: e.id, desde: '2026-12-25', hasta: '2026-12-20' })).status, 400);
  const sal = (await req('GET', '/api/laboral/saldos')).data.saldos.find((x) => x.empleado_id === e.id);
  assert.equal(sal.usados, 13);
  // Al aprobar vacaciones se calcula la prima vacacional (25 %)
  const pv = (await req('GET', '/api/r/prestaciones')).data.filter((x) => x.empleado_id === e.id && x.tipo === 'Prima vacacional');
  assert.equal(pv.length, 1);
  assert.equal(pv[0].valor, 1625, '13 días × 500 × 25 %');
  // Aguinaldo: genera y no duplica
  const g1 = await req('POST', '/api/laboral/generar', { tipo: 'aguinaldo', anio: 2026 });
  assert.ok(g1.data.creadas >= 1);
  await req('POST', '/api/laboral/generar', { tipo: 'aguinaldo', anio: 2026 });
  const ag = (await req('GET', '/api/r/prestaciones')).data.filter((x) => x.empleado_id === e.id && x.tipo === 'Aguinaldo');
  assert.equal(ag.length, 1);
  assert.equal(ag[0].valor, 7500, '15 días de salario');
  assert.equal(ag[0].fecha, '2026-12-20');
  assert.equal((await req('POST', '/api/laboral/generar', { tipo: 'prima', anio: 2026 })).status, 400, 'ya no existe la prima de servicios');
  // Pagar → gasto en contabilidad; volver a pendiente → se borra
  const pg = await req('PUT', `/api/r/prestaciones/${ag[0].id}`, { estado: 'Pagada' });
  assert.ok(pg.data.movimiento_id);
  assert.ok((await req('GET', '/api/r/movimientos')).data.some((m) => m.origen === 'prestaciones' && m.valor === 7500));
  await req('PUT', `/api/r/prestaciones/${ag[0].id}`, { estado: 'Pendiente' });
  assert.ok(!(await req('GET', '/api/r/movimientos')).data.some((m) => m.origen === 'prestaciones'));
  // PTU: vista previa y registro
  assert.equal((await req('GET', '/api/laboral/ptu?anio=2025&utilidad=-5')).status, 400);
  const ptu = (await req('GET', '/api/laboral/ptu?anio=2025&utilidad=500000')).data;
  assert.equal(ptu.total, 50000);
  assert.ok(ptu.trabajadores.some((x) => x.id === e.id));
  assert.ok(!ptu.trabajadores.some((x) => x.nombre.startsWith('Carlos')), 'honorarios no participa');
  const ptuG = await req('POST', '/api/laboral/ptu', { anio: 2025, utilidad: 500000 });
  assert.ok(ptuG.data.creadas >= 1);
  assert.equal((await req('GET', '/api/r/prestaciones')).data.find((x) => x.empleado_id === e.id && x.tipo === 'PTU').fecha, '2026-05-30');
  // Finiquito y liquidación
  const q = (motivo) => new URLSearchParams({ empleado_id: e.id, fecha: '2026-11-30', motivo });
  const fin = await req('GET', '/api/laboral/liquidacion?' + q('Renuncia voluntaria'));
  assert.equal(fin.status, 200);
  assert.equal(fin.data.tipo, 'Finiquito');
  assert.equal(fin.data.empleado.rfc, 'LAPP900101AB7');
  assert.equal(fin.data.conceptos.length, 3, 'aguinaldo, vacaciones y prima vacacional');
  assert.equal((await req('GET', '/api/laboral/liquidacion?' + q('Terminación sin justa causa'))).status, 400, 'motivo de otro país');
  const l = await req('GET', '/api/laboral/liquidacion?' + q('Despido injustificado'));
  assert.equal(l.data.tipo, 'Liquidación');
  assert.ok(l.data.total > fin.data.total && l.data.conceptos.length === 6);
  assert.equal((await req('POST', '/api/laboral/liquidacion', { empleado_id: e.id, fecha: '2026-11-30', motivo: 'Despido injustificado', retirar: true })).status, 200);
  assert.equal((await req('GET', `/api/r/empleados/${e.id}`)).data.estado, 'Retirado');
  assert.ok((await req('GET', '/api/r/prestaciones')).data.some((x) => x.empleado_id === e.id && x.tipo === 'Liquidación'));
});

test('cuentas por pagar, banco y presupuesto', async () => {
  const prov = (await req('POST', '/api/r/terceros', { nombre: 'Hosting SAS', tipo: 'Proveedor', identificacion: 'HSA010101AB3' })).data;
  const c = await req('POST', '/api/r/cuentas_pagar', { tercero_id: prov.id, numero_factura: 'FE-99', concepto: 'Servidor multijugador', categoria: '6108 Servicios (internet, luz, hosting)', fecha: '2026-11-01', vencimiento: '2026-11-15', subtotal: 500000, iva: 80000, retencion: 20000 });
  assert.equal(c.status, 200);
  assert.equal(c.data.total, 560000);
  const pag = await req('PUT', `/api/r/cuentas_pagar/${c.data.id}`, { estado: 'Pagada' });
  const mov = (await req('GET', `/api/r/movimientos/${pag.data.movimiento_id}`)).data;
  assert.equal(mov.tipo, 'Gasto'); assert.equal(mov.valor, 500000); assert.equal(mov.iva, 80000); assert.equal(mov.retencion, 20000); assert.equal(mov.tercero_id, prov.id);
  // Borrar el movimiento a mano no deja la cuenta apuntando a nada
  await req('DELETE', `/api/r/movimientos/${mov.id}`);
  assert.equal((await req('GET', `/api/r/cuentas_pagar/${c.data.id}`)).data.movimiento_id, null);
  // Extracto bancario: crea y concilia
  const otro = (await req('POST', '/api/r/movimientos', { fecha: '2026-11-03', tipo: 'Gasto', categoria: '6199 Diversos', descripcion: 'Papelería', valor: 30000 })).data;
  const b = await req('POST', '/api/contable/banco', { crear: [{ fecha: '2026-11-05', tipo: 'Gasto', categoria: '7010 Gastos financieros y bancarios', descripcion: 'CUOTA DE MANEJO', valor: -12500 }], conciliar: [otro.id] });
  assert.deepEqual(b.data, { creados: 1, conciliados: 1 });
  const movs = (await req('GET', '/api/r/movimientos')).data;
  assert.ok(movs.find((m) => m.descripcion === 'CUOTA DE MANEJO' && m.valor === 12500 && m.conciliado === 1 && m.origen === 'banco'));
  assert.equal(movs.find((m) => m.id === otro.id).conciliado, 1);
  assert.equal((await req('POST', '/api/contable/banco', { crear: [{ fecha: 'ayer', tipo: 'Gasto', categoria: 'x', valor: 1 }] })).status, 400, 'valida cada fila');
  // Presupuesto
  assert.equal((await req('POST', '/api/r/presupuestos', { anio: 2026, categoria: '6113 Publicidad y marketing', valor_mensual: 2000000 })).status, 200);
});

test('portal del empleado: solo sus propios datos', async () => {
  const admin = cookie;
  const yo = (await req('POST', '/api/r/empleados', { nombres: 'Sofía', apellidos: 'Díaz', documento: 'DIAS900101MDFZFF07', cargo: 'Diseñadora', fecha_ingreso: '2024-01-01', tipo_contrato: 'Tiempo indeterminado', salario: 28000, estado: 'Activo', banco: 'BBVA México', numero_cuenta: '012180012345678909' })).data;
  const otro = (await req('POST', '/api/r/empleados', { nombres: 'Tomás', apellidos: 'Gil', documento: 'GILT900101HDFLMM08', cargo: 'Programador', fecha_ingreso: '2024-01-01', tipo_contrato: 'Tiempo indeterminado', salario: 50000, estado: 'Activo' })).data;
  const vacOtro = (await req('POST', '/api/r/vacaciones', { empleado_id: otro.id, desde: '2027-02-01', hasta: '2027-02-05', estado: 'Solicitada' })).data;
  await req('POST', '/api/r/tareas', { titulo: 'Diseñar íconos', responsable_id: yo.id, estado: 'Pendiente' });
  await req('POST', '/api/usuarios', { nombre: 'Sofía Díaz', usuario: 'sofia', empleado_id: yo.id, rol: 'Personalizado', permisos: {}, clave: 'Temporal123x' });
  await req('POST', '/api/usuarios', { nombre: 'Externo', usuario: 'externo', rol: 'Consulta', clave: 'Temporal123x' });
  cookie = '';
  await req('POST', '/api/login', { numero: '901234567-8', usuario: 'sofia', clave: 'Temporal123x' });
  await req('POST', '/api/cambiar-clave', { actual: 'Temporal123x', nueva: 'SofiaClave2026' });
  const d = (await req('GET', '/api/portal')).data;
  assert.equal(d.empleado.id, yo.id);
  assert.equal(d.empleado.numero_cuenta, '•••• 8909', 'la cuenta se muestra enmascarada');
  assert.equal(d.tareas.length, 1);
  assert.ok(d.vacaciones.saldo.ganados > 0);
  assert.equal((await req('GET', '/api/r/empleados')).status, 403, 'sin permiso al módulo de empleados');
  // Solicitar y cancelar vacaciones propias; no las de otro
  const v = await req('POST', '/api/portal/vacaciones', { desde: '2027-03-01', hasta: '2027-03-05' });
  assert.equal(v.status, 200); assert.equal(v.data.estado, 'Solicitada'); assert.equal(v.data.empleado_id, yo.id);
  assert.equal((await req('POST', '/api/portal/vacaciones', { desde: '2020-01-01', hasta: '2020-01-05' })).status, 400, 'no en el pasado');
  assert.equal((await req('DELETE', `/api/portal/vacaciones/${vacOtro.id}`)).status, 404);
  assert.equal((await req('DELETE', `/api/portal/vacaciones/${v.data.id}`)).status, 200);
  // Datos: solo los de contacto
  await req('PUT', '/api/portal/datos', { telefono: '3001234567', salario: 99999999, cargo: 'Gerente' });
  // Cambio de cuenta: crea tarea, no cambia la cuenta
  assert.equal((await req('POST', '/api/portal/cambio-cuenta', { banco: 'Nu México', numero_cuenta: '638180000123456784' })).status, 200);
  assert.equal((await req('PUT', `/api/portal/tareas/999999`, { estado: 'Hecha' })).status, 404);
  cookie = admin;
  const e2 = (await req('GET', `/api/r/empleados/${yo.id}`)).data;
  assert.equal(e2.telefono, '3001234567');
  assert.equal(e2.salario, 28000, 'no puede cambiar su salario');
  assert.equal(e2.cargo, 'Diseñadora');
  assert.equal(e2.numero_cuenta, '012180012345678909', 'la cuenta no cambia sin verificación');
  assert.ok((await req('GET', '/api/r/tareas')).data.some((t) => t.titulo.includes('cuenta bancaria de Sofía')));
  // Usuario sin empleado vinculado
  cookie = '';
  await req('POST', '/api/login', { numero: '901234567-8', usuario: 'externo', clave: 'Temporal123x' });
  await req('POST', '/api/cambiar-clave', { actual: 'Temporal123x', nueva: 'ExternoClave2026' });
  assert.equal((await req('GET', '/api/portal')).status, 404);
  cookie = admin;
});

test('alertas por Telegram y correo', async () => {
  const espera = (ms) => new Promise((x) => setTimeout(x, ms));
  assert.equal((await req('PUT', '/api/alertas', { telegram_token: 'no-es-token' })).status, 400);
  assert.equal((await req('PUT', '/api/alertas', { telegram_token: '123456789:' + 'A'.repeat(35) })).status, 200);
  const ch = await req('POST', '/api/alertas/detectar-chat', {});
  assert.equal(ch.data.id, '987654');
  const p1 = await req('POST', '/api/alertas/prueba', {});
  assert.equal(p1.data.telegram, 'ok');
  assert.equal(telegramRecibidos.at(-1).chat_id, '987654');
  // Correo con STARTTLS y contraseña de aplicación
  await req('PUT', '/api/alertas', { smtp_host: '127.0.0.1', smtp_puerto: String(correoFalso.srv.address().port), smtp_usuario: 'alertas@empresa.co', smtp_clave: 'clave-app-16', smtp_para: 'gerencia@empresa.co, conta@empresa.co' });
  const p2 = await req('POST', '/api/alertas/prueba', {});
  assert.equal(p2.data.correo, 'ok', JSON.stringify(p2.data));
  const msg = correoFalso.recibidos.at(-1);
  assert.match(msg, /Subject: =\?UTF-8\?B\?/);
  assert.match(Buffer.from(msg.split('\n\n').slice(1).join('').replace(/\s/g, ''), 'base64').toString(), /Prueba de alertas/);
  await req('PUT', '/api/alertas', { smtp_clave: 'equivocada' });
  const p3 = await req('POST', '/api/alertas/prueba', {});
  assert.match(p3.data.correo, /rechazó el usuario o la contraseña/);
  await req('PUT', '/api/alertas', { borrar_correo: true });
  // Las claves no salen del servidor
  const cfg = JSON.stringify([(await req('GET', '/api/alertas')).data, (await req('GET', '/api/config')).data]);
  assert.ok(!cfg.includes('AAAAAAAAAA') && !cfg.includes('clave-app-16'));
  // Aviso de seguridad al bloquear un usuario
  const n0 = telegramRecibidos.length;
  for (let i = 0; i < 5; i++) await fetch(base + '/api/login', { method: 'POST', headers: { 'X-ICC': '1', 'Content-Type': 'application/json' }, body: JSON.stringify({ numero: '901234567-8', usuario: 'fantasma', clave: 'x' }) });
  await espera(200);
  assert.ok(telegramRecibidos.slice(n0).some((m) => /fantasma/.test(m.text) && /bloqueado/.test(m.text)));
  // Vencimientos agrupados y sin repetir
  const prov = (await req('POST', '/api/r/terceros', { nombre: 'Proveedor X', tipo: 'Proveedor' })).data;
  await req('POST', '/api/r/cuentas_pagar', { tercero_id: prov.id, concepto: 'Licencia de motor', categoria: '6111 Software, licencias y assets', fecha: '2026-10-01', vencimiento: '2026-10-15', subtotal: 300000 });
  const alertas = ctx.modulos.find((m) => m.REGLAS);
  const n1 = telegramRecibidos.length;
  alertas.revisar(); await espera(200);
  const venc = telegramRecibidos.slice(n1).find((m) => /Vencimientos/.test(m.text));
  assert.ok(venc && /Licencia de motor/.test(venc.text) && /VENCIDA/.test(venc.text));
  const n2 = telegramRecibidos.length;
  alertas.revisar(); await espera(200);
  assert.ok(!telegramRecibidos.slice(n2).some((m) => /Licencia de motor/.test(m.text)), 'no se repite');
});

test('jugadores: Google Analytics y servidor multijugador', async () => {
  // La cuenta de servicio de Google ya quedó configurada en la prueba de Google Play
  assert.equal((await req('PUT', '/api/analitica/config', { ga4_propiedad: 'abc' })).status, 400);
  assert.equal((await req('PUT', '/api/analitica/config', { servidor_url: 'ftp://x' })).status, 400);
  await req('PUT', '/api/analitica/config', { ga4_propiedad: 'properties/412345678', servidor_url: `http://127.0.0.1:${juegoFalso.address().port}/estado`, servidor_token: 'clave-estado-123' });
  const s = (await req('POST', '/api/analitica/sincronizar', {})).data;
  assert.equal(s.ga.ok, true, JSON.stringify(s.ga));
  assert.equal(s.ga.cohortes, 12);
  assert.deepEqual(s.servidor.datos, { jugadores_en_linea: 37, salas_activas: 6 }, 'solo campos numéricos con nombre válido');
  const a = (await req('GET', '/api/analitica')).data;
  assert.equal(a.ga.diario.length, 30);
  assert.equal(a.ga.retencion.length, 12);
  assert.equal(a.ga.retencion[0].d1, 35);
  assert.equal(a.servidor.muestras.at(-1).datos.jugadores_en_linea, 37);
  // Propiedad sin permiso → mensaje claro
  await req('PUT', '/api/analitica/config', { ga4_propiedad: '999999' });
  const e = (await req('POST', '/api/analitica/sincronizar', {})).data;
  assert.match(e.ga.error, /Lector/);
  await req('PUT', '/api/analitica/config', { ga4_propiedad: '412345678' });
  // Servidor caído y clave equivocada
  juegoCaido = true;
  assert.match((await req('POST', '/api/analitica/sincronizar', {})).data.servidor.error, /503/);
  juegoCaido = false;
  await req('PUT', '/api/analitica/config', { servidor_token: 'otra' });
  assert.match((await req('POST', '/api/analitica/sincronizar', {})).data.servidor.error, /rechazó la clave/);
  assert.ok(!JSON.stringify((await req('GET', '/api/analitica/config')).data).includes('clave-estado'), 'la clave no se devuelve');
});

test('detrás de Tailscale Serve (HTTPS por proxy local) y app instalable', async () => {
  const h = { 'X-ICC': '1', 'Content-Type': 'application/json', Origin: 'https://oficina.tailnet.ts.net', 'X-Forwarded-Host': 'oficina.tailnet.ts.net', 'X-Forwarded-Proto': 'https', 'X-Forwarded-For': '100.101.102.103' };
  const r = await fetch(base + '/api/login', { method: 'POST', headers: h, body: JSON.stringify({ numero: '901234567-8', clave: 'Clave12345x' }) });
  assert.equal(r.status, 200);
  assert.match(r.headers.get('set-cookie'), /; Secure/, 'cookie solo por HTTPS');
  const bit = (await req('GET', '/api/seguridad')).data.bitacora;
  assert.equal(bit.find((b) => b.accion === 'acceso').ip, '100.101.102.103', 'registra la IP real del celular');
  // Un sitio ajeno sigue bloqueado
  const malo = await fetch(base + '/api/login', { method: 'POST', headers: { ...h, Origin: 'https://sitio-malo.com' }, body: '{}' });
  assert.equal(malo.status, 403);
  const m = await fetch(base + '/manifest.webmanifest');
  assert.match(m.headers.get('content-type'), /manifest\+json/);
  assert.equal((await m.json()).display, 'standalone');
  assert.equal((await fetch(base + '/sw.js')).status, 200);
  assert.equal((await fetch(base + '/icono-512.png')).headers.get('content-type'), 'image/png');
});

test('Stripe y tienda del servidor del juego', async () => {
  assert.equal((await req('PUT', '/api/ventas/config', { stripe_clave: 'pk_live_abcdefghijkl' })).status, 400, 'rechaza la clave pública');
  assert.equal((await req('PUT', '/api/ventas/config', { stripe_clave: 'cualquier-cosa' })).status, 400);
  // Clave sin permisos → mensaje claro
  await req('PUT', '/api/ventas/config', { stripe_clave: 'rk_live_sinpermiso1234' });
  assert.match((await req('POST', '/api/ventas/sincronizar', {})).data.stripe.error, /solo lectura|permiso de lectura/);
  // Clave secreta: se acepta pero con aviso
  assert.match((await req('PUT', '/api/ventas/config', { stripe_clave: 'sk_live_noesbuenaidea123' })).data.aviso, /acceso TOTAL/);
  await req('PUT', '/api/ventas/config', { stripe_clave: 'rk_live_prueba1234567890', tienda_url: `http://127.0.0.1:${tiendaFalsa.address().port}/tienda/ventas`, tienda_token: 'clave-tienda-xyz' });
  const s = (await req('POST', '/api/ventas/sincronizar', {})).data;
  assert.equal(s.stripe.ok, true, JSON.stringify(s.stripe));
  assert.equal(s.stripe.movimientos, 150, 'lee todas las páginas');
  assert.ok(stripeConsultas.some((q) => q.includes('starting_after=')), 'paginación');
  const st = (await req('GET', '/api/ventas/stripe')).data;
  assert.equal(st.saldo.disponible[0].valor, 1250.5, 'centavos → dólares');
  assert.equal(st.movimientos.find((m) => m.id === 'txn_c0').comision, 0.44);
  // Contabilidad: ventas (140 × 4,99 − 4,99 reembolso) y comisiones (140 × 0,44) × tipo de cambio 20; el payout NO es ingreso
  const movs = (await req('GET', '/api/r/movimientos')).data.filter((m) => m.origen === 'stripe');
  const ventas = movs.filter((m) => m.tipo === 'Ingreso').reduce((a, m) => a + m.valor, 0);
  const comis = movs.filter((m) => m.tipo === 'Gasto').reduce((a, m) => a + m.valor, 0);
  assert.equal(ventas, Math.round(139 * 4.99 * 20));
  assert.equal(comis, Math.round(140 * 0.44 * 20));
  await req('POST', '/api/ventas/sincronizar', {});
  assert.equal((await req('GET', '/api/r/movimientos')).data.filter((m) => m.origen === 'stripe').length, movs.length, 'no duplica');
  // Tienda
  assert.equal(s.tienda.ok, true, JSON.stringify(s.tienda));
  assert.equal(s.tienda.ventas, 4); assert.equal(s.tienda.consumos, 2); assert.equal(s.tienda.ignorados, 1);
  assert.ok(tiendaConsulta.desde && tiendaConsulta.hasta, 'pide el rango de fechas');
  const t = (await req('GET', '/api/ventas/tienda')).data;
  assert.equal(t.moneda_virtual, 'Monedas');
  assert.ok(t.ventas.every((v) => /^[a-f0-9]{16}$/.test(v.jugador)), 'el id del jugador se guarda cifrado');
  assert.ok(!JSON.stringify(t).includes('anon-aaa'));
  assert.equal(t.ventas.find((v) => v.id === 'v4').estado, 'reembolsada');
  assert.deepEqual(t.saldo_virtual, { vendida: 3000, gastada: 1150 });
  // Las claves no salen del servidor
  const cfg = JSON.stringify([(await req('GET', '/api/ventas/config')).data, (await req('GET', '/api/config')).data]);
  assert.ok(!cfg.includes('prueba1234567890') && !cfg.includes('clave-tienda-xyz'));
});

test('rentabilidad por juego con horas registradas', async () => {
  const jx = (await req('POST', '/api/r/juegos', { nombre: 'Proyecto X', plataforma: 'PC', estado: 'En desarrollo' })).data;
  const a = (await req('POST', '/api/r/empleados', { nombres: 'Rita', apellidos: 'Horas', documento: 'HORR900101MDFRTT08', cargo: 'Dev', fecha_ingreso: '2025-01-01', tipo_contrato: 'Tiempo indeterminado', salario: 40000, estado: 'Activo' })).data;
  await req('POST', '/api/r/horas', { fecha: '2026-09-10', empleado_id: a.id, juego_id: jx.id, horas: 60, actividad: 'Programación' });
  await req('POST', '/api/r/horas', { fecha: '2026-09-11', empleado_id: a.id, horas: 40, actividad: 'Administración' });
  const nom = (await req('POST', '/api/nomina', { periodo: '2026-09' })).data;
  const costoA = nom.detalle.find((d) => d.empleado_id === a.id).calculo.costoTotal;
  await req('POST', '/api/r/movimientos', { fecha: '2026-09-15', tipo: 'Ingreso', categoria: '4104 Servicios de desarrollo', descripcion: 'Port a PC', valor: 1000000, juego_id: jx.id });
  await req('POST', '/api/r/movimientos', { fecha: '2026-09-15', tipo: 'Gasto', categoria: '6111 Software, licencias y assets', descripcion: 'Assets', valor: 200000, juego_id: jx.id });
  await req('POST', '/api/r/movimientos', { fecha: '2026-09-16', tipo: 'Gasto', categoria: '6113 Publicidad y marketing', descripcion: 'Ads (también en la campaña)', valor: 300000, juego_id: jx.id });
  await req('POST', '/api/r/campanas', { nombre: 'Lanzamiento PC', juego_id: jx.id, fecha_inicio: '2026-09-01', gastado: 500000 });
  const r = (await req('GET', '/api/rentabilidad?desde=2026-09&hasta=2026-09')).data;
  const f = r.filas.find((x) => x.id === jx.id);
  assert.equal(f.ingresos.manual, 1000000);
  assert.equal(f.costos.directos, 200000, 'la publicidad del Libro no se suma dos veces');
  assert.equal(f.costos.marketing, 500000);
  assert.equal(Math.round(f.costos.personal), Math.round(costoA * 0.6), '60 % de sus horas');
  assert.equal(f.horas, 60);
  assert.equal(f.utilidad, Math.round(1000000 - 200000 - 500000 - costoA * 0.6));
  assert.ok(r.filas.find((x) => x.id === 0).costos.personal >= costoA * 0.4 - 1, 'el resto va a General');
  assert.equal((await req('GET', '/api/rentabilidad?desde=2026-10&hasta=2026-09')).status, 400);
});

test('flujo de caja proyectado', async () => {
  const hoyISO = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const en = (n) => { const d = new Date(hoyISO + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  assert.equal((await req('PUT', '/api/flujo/saldo', { saldo: 'mucho' })).status, 400);
  await req('PUT', '/api/flujo/saldo', { saldo: 1000000 });
  const base = (await req('GET', '/api/flujo?estimados=0')).data;
  assert.equal(base.saldoHoy, 1000000);
  const cli = (await req('POST', '/api/r/terceros', { nombre: 'Publisher Flujo', tipo: 'Cliente' })).data;
  await req('POST', '/api/r/facturas', { fecha: hoyISO, vencimiento: en(10), tercero_id: cli.id, concepto: 'Hito 2', subtotal: 5000000, iva_pct: '0' });
  await req('POST', '/api/r/cuentas_pagar', { tercero_id: cli.id, concepto: 'Servidor grande', categoria: '6199 Diversos', fecha: hoyISO, vencimiento: en(3), subtotal: 9000000 });
  const d = (await req('GET', '/api/flujo?estimados=0')).data;
  const todos = d.semanas.flatMap((w) => w.items);
  assert.ok(todos.some((i) => i.tipo === 'entrada' && i.valor === 5000000 && i.fecha === en(10)));
  assert.ok(todos.some((i) => i.tipo === 'salida' && i.valor === 9000000));
  assert.ok(todos.some((i) => /^Nómina/.test(i.concepto)), 'incluye la nómina');
  assert.ok(d.primeraNegativa, 'detecta que la caja queda en negativo');
  // Un movimiento real después del saldo informado lo ajusta
  await req('POST', '/api/r/movimientos', { fecha: hoyISO, tipo: 'Gasto', categoria: '6199 Diversos', descripcion: 'x', valor: 100 });
  assert.equal((await req('GET', '/api/flujo?estimados=0')).data.saldoHoy, 1000000, 'el mismo día del saldo no se descuenta dos veces');
});

test('tareas que se repiten y calendario de obligaciones', async () => {
  const t = (await req('POST', '/api/r/tareas', { titulo: 'Declarar retención en la fuente', categoria: 'Fiscal (SAT)', fecha_limite: '2027-01-31', repetir: 'Mensual' })).data;
  await req('PUT', `/api/r/tareas/${t.id}`, { estado: 'Hecha' });
  const t2 = (await req('GET', `/api/r/tareas/${t.id}`)).data;
  assert.ok(t2.siguiente_id);
  const sig = (await req('GET', `/api/r/tareas/${t2.siguiente_id}`)).data;
  assert.equal(sig.fecha_limite, '2027-02-28', 'fin de mes ajustado');
  assert.equal(sig.estado, 'Pendiente'); assert.equal(sig.repetir, 'Mensual');
  await req('PUT', `/api/r/tareas/${t.id}`, { detalle: 'editada' });
  assert.equal((await req('GET', '/api/r/tareas')).data.filter((x) => x.titulo === 'Declarar retención en la fuente').length, 2, 'no crea duplicados al editar');
  // Obligaciones del SAT, IMSS e INFONAVIT: día 17 recorrido al siguiente día hábil
  const o = (await req('GET', '/api/obligaciones?anio=2027')).data;
  assert.equal(o.anio, 2027);
  const dec = o.propuestas.find((x) => x.titulo === 'Declaración mensual SAT de diciembre 2026 (ISR, IVA y retenciones)');
  assert.equal(dec.fecha_limite, '2027-01-18', 'el 17 de enero de 2027 es domingo');
  assert.ok(o.propuestas.some((x) => /^Cuotas IMSS de enero 2027/.test(x.titulo) && x.fecha_limite === '2027-02-17'));
  assert.ok(o.propuestas.some((x) => /bimestre noviembre-diciembre 2026/.test(x.titulo)));
  assert.ok(o.propuestas.some((x) => x.titulo === 'Pagar PTU del ejercicio 2026' && x.fecha_limite === '2027-05-31'), '30 de mayo de 2027 es domingo');
  const inc = { sat: true, imss: true, prestaciones: true, contabilidad: true };
  const g = await req('POST', '/api/obligaciones/generar', { anio: 2027, incluir: inc });
  assert.ok(g.data.creadas >= 60);
  assert.equal((await req('POST', '/api/obligaciones/generar', { anio: 2027, incluir: inc })).data.creadas, 0, 'no duplica');
});

test('verificación en dos pasos', async () => {
  const totp = require('../totp');
  const admin = cookie;
  ctx.db.prepare('DELETE FROM intentos').run(); // las pruebas anteriores dejaron bloqueada la IP local a propósito
  await req('POST', '/api/usuarios', { nombre: 'Doble Paso', usuario: 'doble', rol: 'Administrador', clave: 'Temporal123x' });
  cookie = '';
  await req('POST', '/api/login', { numero: '901234567-8', usuario: 'doble', clave: 'Temporal123x' });
  await req('POST', '/api/cambiar-clave', { actual: 'Temporal123x', nueva: 'DobleClave2026' });
  assert.equal((await req('POST', '/api/2fa/activar', { codigo: '123456' })).status, 400, 'sin iniciar');
  const ini = (await req('POST', '/api/2fa/iniciar', {})).data;
  assert.match(ini.uri, /^otpauth:\/\/totp\/.*secret=[A-Z2-7]+/);
  assert.equal((await req('POST', '/api/2fa/activar', { codigo: '000000' })).status, 400);
  const act = (await req('POST', '/api/2fa/activar', { codigo: totp.codigo(ini.secreto, totp.pasoActual() ) })).data;
  assert.equal(act.codigos.length, 8);
  // Entrar: primero pide el código
  cookie = '';
  const p1 = await req('POST', '/api/login', { numero: '901234567-8', usuario: 'doble', clave: 'DobleClave2026' });
  assert.equal(p1.data.requiere_2fa, true);
  assert.equal((await req('GET', '/api/yo')).status, 401, 'sin código no hay sesión');
  assert.equal((await req('POST', '/api/login', { numero: '901234567-8', usuario: 'doble', clave: 'DobleClave2026', codigo: '111111' })).status, 401);
  // El código ya usado al activar no se puede reutilizar; el siguiente paso sí sirve
  const sig = totp.codigo(ini.secreto, totp.pasoActual() + 1);
  assert.equal((await req('POST', '/api/login', { numero: '901234567-8', usuario: 'doble', clave: 'DobleClave2026', codigo: sig })).status, 200);
  assert.equal((await req('GET', '/api/yo')).data.tiene_2fa, true);
  cookie = '';
  assert.equal((await req('POST', '/api/login', { numero: '901234567-8', usuario: 'doble', clave: 'DobleClave2026', codigo: sig })).status, 401, 'no se reutiliza el mismo código');
  // Código de respaldo: sirve una sola vez
  const rc = act.codigos[0];
  assert.equal((await req('POST', '/api/login', { numero: '901234567-8', usuario: 'doble', clave: 'DobleClave2026', codigo: rc.toLowerCase() })).status, 200);
  cookie = '';
  assert.equal((await req('POST', '/api/login', { numero: '901234567-8', usuario: 'doble', clave: 'DobleClave2026', codigo: rc })).status, 401);
  // Obligatoria para administradores: el principal (sin 2FA) queda bloqueado hasta activarla
  cookie = admin;
  assert.equal((await req('PUT', '/api/2fa/politica', { exigir: true })).status, 400, 'primero debe activar la suya');
  const iniA = (await req('POST', '/api/2fa/iniciar', {})).data;
  await req('POST', '/api/2fa/activar', { codigo: totp.codigo(iniA.secreto, totp.pasoActual()) });
  assert.equal((await req('PUT', '/api/2fa/politica', { exigir: true })).status, 200);
  assert.equal((await req('POST', '/api/2fa/desactivar', { clave: 'Clave12345x' })).status, 400, 'obligatoria');
  // El administrador quita el 2FA de un usuario que perdió el celular
  const lista = (await req('GET', '/api/usuarios')).data;
  const d = lista.find((x) => x.usuario === 'doble');
  assert.equal(d.tiene_2fa, true);
  await req('PUT', `/api/usuarios/${d.id}`, { quitar_2fa: true });
  assert.equal((await req('GET', '/api/usuarios')).data.find((x) => x.usuario === 'doble').tiene_2fa, false);
  // Dejar al principal como estaba para las pruebas siguientes
  await req('PUT', '/api/2fa/politica', { exigir: false });
  await req('POST', '/api/2fa/desactivar', { clave: 'Clave12345x' });
  assert.equal((await req('GET', '/api/2fa')).data.activo, false);
  ctx.db.prepare('DELETE FROM intentos').run();
});

test('estadísticas de otras tiendas (Microsoft Store, Steam)', async () => {
  const j = (await req('GET', '/api/r/juegos')).data[0];
  assert.equal((await req('POST', '/api/tiendas/importar', { tienda: 'Tienda Inventada', filas: [{ fecha: '2026-11-01' }] })).status, 400);
  const filas = [
    { fecha: '2026-11-01', pais: 'CO', adquisiciones: 10, activos: 50 }, { fecha: '2026-11-01', pais: 'CO', adquisiciones: 5, activos: 0 },
    { fecha: '2026-11-01', pais: 'MX', adquisiciones: 3 }, { fecha: '2026-11-02', pais: 'CO', adquisiciones: 7, ingresos: 4.99, moneda: 'usd' }, { fecha: 'mala' },
  ];
  const r = await req('POST', '/api/tiendas/importar', { tienda: 'Microsoft Store', juego_id: j.id, filas });
  assert.deepEqual(r.data, { importadas: 3, desde: '2026-11-01', hasta: '2026-11-02' });
  // Reimportar el mismo periodo reemplaza (no duplica); también sin juego
  await req('POST', '/api/tiendas/importar', { tienda: 'Microsoft Store', juego_id: j.id, filas });
  await req('POST', '/api/tiendas/importar', { tienda: 'Steam', filas: [{ fecha: '2026-11-01', adquisiciones: 2 }] });
  await req('POST', '/api/tiendas/importar', { tienda: 'Steam', filas: [{ fecha: '2026-11-01', adquisiciones: 4 }] });
  const d = (await req('GET', '/api/tiendas?dias=800')).data;
  const ms = d.filas.filter((x) => x.tienda === 'Microsoft Store');
  assert.equal(ms.find((x) => x.fecha === '2026-11-01').adquisiciones, 18, 'agrupa filas del mismo día');
  assert.equal(ms.find((x) => x.fecha === '2026-11-02').moneda, 'USD');
  assert.equal(d.filas.filter((x) => x.tienda === 'Steam').reduce((a, x) => a + x.adquisiciones, 0), 4, 'reemplaza, no duplica');
  assert.ok(d.paises.some((x) => x.pais === 'MX'));
});

test('búsqueda global respeta los permisos', async () => {
  const admin = cookie;
  const r = (await req('GET', '/api/buscar?q=Rita')).data;
  assert.ok(r.resultados.some((x) => x.recurso === 'empleados'), JSON.stringify(r).slice(0, 300));
  assert.ok((await req('GET', '/api/buscar?q=HSA010101')).data.resultados.some((x) => x.recurso === 'terceros'), 'busca por RFC');
  assert.equal((await req('GET', '/api/buscar?q=a')).status, 400);
  assert.equal((await req('GET', '/api/buscar?q=%25%25')).data.resultados.length, 0, 'el % se busca literal');
  // Un usuario de Marketing no ve empleados ni contabilidad en la búsqueda
  ctx.db.prepare('DELETE FROM intentos').run();
  await req('POST', '/api/usuarios', { nombre: 'Busca Marketing', usuario: 'buscamk', rol: 'Marketing', clave: 'Temporal123x' });
  cookie = '';
  await req('POST', '/api/login', { numero: '901234567-8', usuario: 'buscamk', clave: 'Temporal123x' });
  await req('POST', '/api/cambiar-clave', { actual: 'Temporal123x', nueva: 'BuscaClave2026' });
  const m = (await req('GET', '/api/buscar?q=Rita')).data;
  assert.ok(!m.resultados.some((x) => ['empleados', 'movimientos', 'horas', 'prestaciones'].includes(x.recurso)));
  cookie = admin;
  ctx.db.prepare('DELETE FROM intentos').run();
});

test('validación de RFC, CURP, NSS, CLABE y código postal', async () => {
  const v = require('../validar');
  // Casos reales y de ejemplo con dígito verificador conocido
  for (const r of ['SAT970701NN3', 'IMS421231I45', 'BBA830831LJ2', 'GODE561231GR8', 'XAXX010101000']) assert.equal(v.rfc(r), null, r);
  assert.ok(v.rfc('SAT970701NN4'), 'dígito equivocado');
  assert.ok(v.rfc('SAT971301NN3'), 'mes 13');
  for (const c of ['HEGG560427MVZRRL04', 'MAPR920814HDFRRN04']) assert.equal(v.curp(c), null, c);
  assert.ok(v.curp('HEGG560427MVZRRL05'));
  assert.ok(v.curp('HEGG560427MXXRRL04'), 'entidad inexistente');
  assert.equal(v.nss('12345678903'), null);
  assert.ok(v.nss('12345678901'));
  assert.equal(v.clabe('012180012345678909'), null);
  assert.ok(v.clabe('012180012345678901'));
  assert.equal(v.bancoDeClabe('638180000123456784'), 'Nu México');
  assert.equal(v.cuentaDeposito('4111111111111111'), null, 'tarjeta de 16 dígitos (Luhn)');
  // En la API
  const mal = await req('POST', '/api/r/empleados', { nombres: 'X', apellidos: 'Y', documento: 'HEGG560427MVZRRL05', cargo: 'QA', fecha_ingreso: '2025-01-01', salario: 10000, estado: 'Activo' });
  assert.equal(mal.status, 400);
  assert.match(mal.data.error, /CURP/);
  const ok = await req('POST', '/api/r/empleados', { nombres: 'Gabriela', apellidos: 'Hernández', documento: ' hegg560427mvzrrl04 ', rfc: 'HEGG560427AB' + v.digitoRFC('HEGG560427AB0'), cargo: 'QA', fecha_ingreso: '2025-01-01', salario: 10000, estado: 'Activo', numero_cuenta: '0721 8000 0123 4567 8' + '' });
  assert.equal(ok.status, 400, 'CLABE mal escrita');
  const cl = (b) => { for (let d = 0; d < 10; d++) if (!v.clabe(b + d)) return b + d; };
  const ok2 = await req('POST', '/api/r/empleados', { nombres: 'Gabriela', apellidos: 'Hernández', documento: ' hegg560427mvzrrl04 ', cargo: 'QA', fecha_ingreso: '2025-01-01', salario: 10000, estado: 'Activo', numero_cuenta: cl('07218000012345678') });
  assert.equal(ok2.status, 200, JSON.stringify(ok2.data));
  assert.equal(ok2.data.documento, 'HEGG560427MVZRRL04', 'se guarda en mayúsculas y sin espacios');
  assert.equal(ok2.data.banco, 'Banorte', 'el banco se deduce de la CLABE');
  const fechaMal = await req('PUT', `/api/r/empleados/${ok2.data.id}`, { rfc: 'HEGG570427AB' + v.digitoRFC('HEGG570427AB0') });
  assert.match(fechaMal.data.error || '', /fecha del RFC/);
  assert.equal((await req('POST', '/api/r/terceros', { nombre: 'Malo', tipo: 'Cliente', identificacion: 'ABC123' })).status, 400);
  assert.equal((await req('POST', '/api/r/terceros', { nombre: 'Studio US', tipo: 'Cliente', tipo_doc: 'Extranjero (sin RFC)', identificacion: '12-3456789', pais: 'Estados Unidos', codigo_postal: '94105-1234' })).status, 200, 'extranjeros sin RFC ni CP mexicano');
  assert.equal((await req('PUT', '/api/config', { nit: 'ICC250101AB0' })).status, 400, 'RFC de la empresa inválido');
  assert.equal((await req('PUT', '/api/config', { nit: 'icc250101ab9', codigo_postal: '06600' })).data.nit, 'ICC250101AB9');
});


test('impuestos del mes: ISR provisional, IVA, nómina y deducibilidad', async () => {
  // Año aislado para no mezclar con otras pruebas
  const mk = (o) => req('POST', '/api/r/movimientos', { tipo: 'Gasto', categoria: '6199 Diversos', medio_pago: 'Transferencia', ...o });
  assert.equal((await req('POST', '/api/r/movimientos', { fecha: '2031-01-20', tipo: 'Ingreso', categoria: '4101 Venta de juegos y apps', descripcion: 'Ventas enero', valor: 100000, iva: 16000 })).status, 200);
  assert.equal((await req('POST', '/api/r/movimientos', { fecha: '2031-02-10', tipo: 'Ingreso', categoria: '4101 Venta de juegos y apps', descripcion: 'Ventas febrero', valor: 50000, iva: 8000 })).status, 200);
  const uuid = 'a1b2c3d4-e5f6-4a5b-8c9d-0e1f2a3b4c5d';
  assert.equal((await mk({ fecha: '2031-02-11', descripcion: 'Hosting', valor: 10000, iva: 1600, folio_fiscal: uuid })).data.folio_fiscal, uuid.toUpperCase());
  const sinCfdi = (await mk({ fecha: '2031-02-12', descripcion: 'Papelería', valor: 1000, iva: 160 })).data;
  await mk({ fecha: '2031-02-13', descripcion: 'Mobiliario en efectivo', valor: 3000, iva: 480, medio_pago: 'Efectivo', folio_fiscal: uuid });
  assert.equal((await mk({ fecha: '2031-02-14', descripcion: 'X', valor: 1, folio_fiscal: '123' })).status, 400, 'UUID inválido');

  // Sin coeficiente (primer año): no hay pago provisional
  let r = (await req('GET', '/api/impuestos?mes=2031-02')).data;
  assert.equal(r.isr.pago, 0);
  assert.ok(r.isr.sinCoeficiente);
  assert.equal(r.fechaLimite, '2031-03-18', 'el 17 de marzo de 2031 es el tercer lunes (festivo) → día 18');
  assert.equal(r.iva.trasladado, 8000);
  assert.equal(r.iva.acreditable, 1600, 'solo el IVA de gastos con CFDI y sin efectivo > $2,000');
  assert.equal(r.iva.saldo, 6400);
  assert.equal(r.deducibilidad.revisar.length, 2);
  assert.deepEqual(r.deducibilidad.revisar.find((x) => x.id === sinCfdi.id).motivos, ['sin_cfdi']);
  assert.deepEqual(r.deducibilidad.revisar.find((x) => x.id !== sinCfdi.id).motivos, ['efectivo']);

  // Con coeficiente 0.2: enero 100,000 × 0.2 × 30 % = 6,000; febrero acumulado 150,000 → 9,000 − 6,000 = 3,000
  assert.equal((await req('PUT', '/api/config', { coeficiente_utilidad: '1.5' })).status, 400);
  await req('PUT', '/api/config', { coeficiente_utilidad: '0.2' });
  assert.equal((await req('GET', '/api/impuestos?mes=2031-01')).data.isr.pago, 6000);
  r = (await req('GET', '/api/impuestos?mes=2031-02')).data;
  assert.equal(r.isr.ingresosAcumulados, 150000);
  assert.equal(r.isr.pagosPrevios, 6000);
  assert.equal(r.isr.pago, 3000);
  assert.equal(r.pagos[0].monto, 3000);
  assert.ok(r.pagos.some((x) => /bimestre febrero–marzo|bimestre enero–febrero/.test(x.concepto)), 'febrero es mes de pago bimestral');
  assert.equal(r.total, Math.round((3000 + 6400) * 100) / 100);
  assert.equal((await req('GET', '/api/impuestos?mes=2031-13')).status, 400);
  await req('PUT', '/api/config', { coeficiente_utilidad: '0' });
});

test('activos fijos: depreciación fiscal y baja', async () => {
  const { depreciacion } = require('../mod-activos');
  // Laptop de 36,000 comprada el 15-mar-2026 al 30 %: 900 al mes desde abril → 9 meses en 2026 = 8,100
  const lap = (await req('POST', '/api/r/activos', { nombre: 'Laptop de desarrollo', tipo: 'Equipo de cómputo y periféricos (30 %)', fecha_adquisicion: '2026-03-15', costo: 36000, iva: 5760, numero_serie: 'SN-1', folio_fiscal: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee' })).data;
  assert.equal(lap.folio_fiscal, 'AAAAAAAA-BBBB-CCCC-DDDD-EEEEEEEEEEEE');
  const auto = (await req('POST', '/api/r/activos', { nombre: 'Camioneta', tipo: 'Automóviles (25 %)', fecha_adquisicion: '2026-01-10', costo: 400000 })).data;
  let r = (await req('GET', '/api/activos/depreciacion?anio=2026')).data;
  const l = r.activos.find((a) => a.id === lap.id), a = r.activos.find((x) => x.id === auto.id);
  assert.equal(l.mensual, 900);
  assert.equal(l.deduccionAnio, 8100);
  assert.equal(l.pendienteAlCierre, 27900);
  assert.equal(a.moi, 175000, 'tope de $175,000 para automóviles');
  assert.equal(a.noDeducible, 225000);
  assert.equal(a.deduccionAnio, Math.round(175000 * 0.25 / 12 * 11 * 100) / 100, 'de febrero a diciembre');
  // En 2029 termina de depreciarse (40 meses en total)
  r = (await req('GET', '/api/activos/depreciacion?anio=2029')).data;
  const l29 = r.activos.find((x) => x.id === lap.id);
  assert.equal(l29.acumuladaAlCierre, 36000);
  assert.equal(l29.pendienteAlCierre, 0);
  // Baja: lo pendiente se deduce ese año
  const baja = depreciacion({ tipo: 'Equipo de cómputo y periféricos (30 %)', costo: 36000, fecha_adquisicion: '2026-03-15', estado: 'Dado de baja', fecha_baja: '2027-06-20' }, 2027 * 12 + 11);
  assert.equal(baja.acumulada, 36000);
  assert.equal((await req('PUT', `/api/r/activos/${lap.id}`, { estado: 'Dado de baja', fecha_baja: '2025-01-01' })).status, 400, 'baja antes de la compra');
  // Asignación al trabajador → fecha de entrega automática
  const emp = (await req('GET', '/api/r/empleados')).data[0];
  const asig = (await req('PUT', `/api/r/activos/${lap.id}`, { empleado_id: emp.id })).data;
  assert.ok(asig.fecha_asignacion);
});

test('reembolsos: solicitud desde el portal, aprobación y pago', async () => {
  const admin = cookie;
  const emp = (await req('POST', '/api/r/empleados', { nombres: 'Lucía', apellidos: 'Reyes', documento: 'REML900101MDFYCC0' + require('../validar').digitoCURP('REML900101MDFYCC0'), cargo: 'Artista', fecha_ingreso: '2024-01-01', salario: 20000, estado: 'Activo' }));
  assert.equal(emp.status, 200, JSON.stringify(emp.data));
  const u = await req('POST', '/api/usuarios', { nombre: 'Lucía Reyes', usuario: 'lucia', rol: 'Personalizado', permisos: {}, empleado_id: emp.data.id, clave: 'Temporal123x' });
  assert.equal(u.status, 200, JSON.stringify(u.data));
  cookie = '';
  await req('POST', '/api/login', { numero: '901234567-8', usuario: 'lucia', clave: 'Temporal123x' });
  await req('POST', '/api/cambiar-clave', { actual: 'Temporal123x', nueva: 'LuciaClave2026' });
  assert.equal((await req('POST', '/api/portal/reembolsos', { concepto: 'Plugin', monto: 0 })).status, 400);
  assert.equal((await req('POST', '/api/portal/reembolsos', { concepto: 'Plugin', monto: 100, folio_fiscal: 'malo' })).status, 400);
  const sol = await req('POST', '/api/portal/reembolsos', { fecha: '2026-11-03', concepto: 'Licencia de plugin para Unity', proveedor: 'Asset Store', monto: 1160, iva: 160, medio_pago: 'Tarjeta',
    archivo: { nombre: 'ticket.pdf', tipo: 'application/pdf', datos: Buffer.from('%PDF-1.4 ticket').toString('base64') } });
  assert.equal(sol.status, 200, JSON.stringify(sol.data));
  assert.equal(sol.data.estado, 'Solicitado');
  assert.ok(sol.data.documento_id, 'el comprobante se guarda en Documentos');
  const portal = (await req('GET', '/api/portal')).data;
  assert.equal(portal.reembolsos.length, 1);
  assert.equal((await req('GET', '/api/r/reembolsos')).status, 403, 'el trabajador no ve los de otros');
  cookie = admin;
  const id = sol.data.id;
  assert.equal((await req('PUT', `/api/r/reembolsos/${id}`, { estado: 'Aprobado' })).data.estado, 'Aprobado');
  const pag = (await req('PUT', `/api/r/reembolsos/${id}`, { estado: 'Pagado' })).data;
  assert.ok(pag.movimiento_id && pag.fecha_pago);
  const mov = (await req('GET', `/api/r/movimientos/${pag.movimiento_id}`)).data;
  assert.equal(mov.valor, 1000);
  assert.equal(mov.iva, 160);
  assert.equal(mov.origen, 'reembolso');
  assert.match(mov.descripcion, /Reembolso a Lucía Reyes/);
  // Sin CFDI aparece en la revisión de deducibilidad del mes
  const mes = mov.fecha.slice(0, 7);
  assert.ok((await req('GET', `/api/impuestos?mes=${mes}`)).data.deducibilidad.revisar.some((x) => x.id === mov.id));
  // Reabrir: se borra el movimiento
  await req('PUT', `/api/r/reembolsos/${id}`, { estado: 'Aprobado' });
  assert.equal((await req('GET', `/api/r/movimientos/${pag.movimiento_id}`)).status, 404);
});

test('cambio de contraseña y bloqueo por intentos', async () => {
  assert.equal((await req('POST', '/api/cambiar-clave', { actual: 'mala', nueva: 'OtraClave999' })).status, 400);
  assert.equal((await req('POST', '/api/cambiar-clave', { actual: 'Clave12345x', nueva: 'OtraClave999' })).status, 200);
  cookie = '';
  for (let i = 0; i < 5; i++) await req('POST', '/api/login', { numero: '901234567-8', clave: 'Clave12345x' });
  const r = await req('POST', '/api/login', { numero: '901234567-8', clave: 'OtraClave999' });
  assert.equal(r.status, 429, 'bloqueado tras 5 intentos aunque la clave sea correcta');
});

test('cabeceras de seguridad y archivos estáticos', async () => {
  const r = await fetch(base + '/');
  assert.match(r.headers.get('content-security-policy'), /script-src 'self'/);
  assert.equal(r.headers.get('x-frame-options'), 'DENY');
  assert.equal((await fetch(base + '/../server.js')).status, 404);
  assert.equal((await fetch(base + '/%2e%2e/server.js')).status, 404);
});
