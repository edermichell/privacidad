'use strict';
// Conexión con Google Play (sin dependencias externas):
//  - Informes del bucket de Play Console en Google Cloud Storage: instalaciones, calificaciones, ventas y ganancias.
//  - API de Google Play (androidpublisher) para las reseñas de la última semana.
// Se autentica con una cuenta de servicio (archivo JSON) firmando un JWT con su llave privada.

const crypto = require('node:crypto');
const zlib = require('node:zlib');

const TOKEN_URL = process.env.GOOGLE_TOKEN_URL || 'https://oauth2.googleapis.com/token';
const GCS_URL = process.env.GOOGLE_STORAGE_URL || 'https://storage.googleapis.com';
const PUBLISHER_URL = process.env.GOOGLE_PUBLISHER_URL || 'https://androidpublisher.googleapis.com';
const SCOPES = 'https://www.googleapis.com/auth/devstorage.read_only https://www.googleapis.com/auth/androidpublisher https://www.googleapis.com/auth/analytics.readonly';

class ErrorGoogle extends Error {}

// ─── Credenciales ───
function validarCuentaServicio(texto) {
  let j;
  try { j = JSON.parse(texto); } catch { throw new ErrorGoogle('El archivo no es un JSON válido. Descargue la clave de la cuenta de servicio en formato JSON.'); }
  if (j.type !== 'service_account' || !j.client_email || !j.private_key) throw new ErrorGoogle('El archivo no es una clave de cuenta de servicio de Google (falta client_email o private_key).');
  try { crypto.createPrivateKey(j.private_key); } catch { throw new ErrorGoogle('La llave privada del archivo no es válida.'); }
  return { client_email: j.client_email, private_key: j.private_key, project_id: j.project_id || '' };
}
const b64url = (b) => Buffer.from(b).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');

let cacheToken = { clave: '', token: '', vence: 0 };
async function obtenerToken(cuenta) {
  const id = cuenta.client_email;
  if (cacheToken.clave === id && cacheToken.vence > Date.now() + 60000) return cacheToken.token;
  const ahora = Math.floor(Date.now() / 1000);
  const cab = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const cuerpo = b64url(JSON.stringify({ iss: id, scope: SCOPES, aud: TOKEN_URL, iat: ahora, exp: ahora + 3600 }));
  const firma = b64url(crypto.sign('RSA-SHA256', Buffer.from(`${cab}.${cuerpo}`), cuenta.private_key));
  let r;
  try {
    r = await fetch(TOKEN_URL, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${cab}.${cuerpo}.${firma}` }), signal: AbortSignal.timeout(20000) });
  } catch { throw new ErrorGoogle('No se pudo conectar con Google (sin internet o servicio no disponible).'); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d.access_token) throw new ErrorGoogle(`Google rechazó la cuenta de servicio (${d.error_description || d.error || r.status}). Revise que la clave no haya sido eliminada.`);
  cacheToken = { clave: id, token: d.access_token, vence: Date.now() + (d.expires_in || 3600) * 1000 };
  return d.access_token;
}

async function pedir(url, token, comoBuffer = true) {
  let r;
  try { r = await fetch(url, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(60000) }); } catch { throw new ErrorGoogle('Se perdió la conexión con Google.'); }
  if (r.status === 404) return null;
  if (r.status === 401 || r.status === 403) {
    const e = new ErrorGoogle('La cuenta de servicio no tiene permiso. En Play Console → Usuarios y permisos, invítela con «Ver información de la app y descargar informes masivos» y «Ver datos financieros». Los permisos pueden tardar hasta 24 h en aplicarse.');
    e.status = r.status; throw e;
  }
  if (!r.ok) throw new ErrorGoogle(`Google respondió con error ${r.status}.`);
  return comoBuffer ? Buffer.from(await r.arrayBuffer()) : r.json();
}
const objeto = (bucket, nombre, token) => pedir(`${GCS_URL}/storage/v1/b/${encodeURIComponent(bucket)}/o/${encodeURIComponent(nombre)}?alt=media`, token);
async function listar(bucket, prefijo, token) {
  const d = await pedir(`${GCS_URL}/storage/v1/b/${encodeURIComponent(bucket)}/o?prefix=${encodeURIComponent(prefijo)}`, token, false);
  return ((d && d.items) || []).map((i) => i.name);
}

// ─── Lectura de archivos ───
function texto(buf) {
  if (!buf) return '';
  if (buf[0] === 0xff && buf[1] === 0xfe) return buf.subarray(2).toString('utf16le');           // UTF-16 LE (informes de estadísticas)
  if (buf[0] === 0xfe && buf[1] === 0xff) return Buffer.from(buf.subarray(2)).swap16().toString('utf16le');
  return buf.toString('utf8').replace(/^﻿/, '');
}
// Lector ZIP mínimo (los informes de ventas y ganancias vienen comprimidos)
function descomprimirZip(buf) {
  let fin = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (buf.readUInt32LE(i) === 0x06054b50) { fin = i; break; }
  if (fin < 0) throw new ErrorGoogle('Un archivo ZIP de Google está dañado.');
  const n = buf.readUInt16LE(fin + 10);
  let p = buf.readUInt32LE(fin + 16);
  const archivos = [];
  for (let k = 0; k < n; k++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) break;
    const metodo = buf.readUInt16LE(p + 10), tam = buf.readUInt32LE(p + 20);
    const ln = buf.readUInt16LE(p + 28), le = buf.readUInt16LE(p + 30), lc = buf.readUInt16LE(p + 32), off = buf.readUInt32LE(p + 42);
    const nombre = buf.subarray(p + 46, p + 46 + ln).toString('utf8');
    const ini = off + 30 + buf.readUInt16LE(off + 26) + buf.readUInt16LE(off + 28);
    const datos = buf.subarray(ini, ini + tam);
    archivos.push({ nombre, datos: metodo === 8 ? zlib.inflateRawSync(datos) : datos });
    p += 46 + ln + le + lc;
  }
  return archivos;
}
function csv(t) {
  const filas = []; let fila = [], campo = '', q = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c === '"' && t[i + 1] === '"') { campo += '"'; i++; } else if (c === '"') q = false; else campo += c; }
    else if (c === '"') q = true;
    else if (c === ',') { fila.push(campo); campo = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && t[i + 1] === '\n') i++; fila.push(campo); campo = ''; if (fila.some((x) => x !== '')) filas.push(fila); fila = []; }
    else campo += c;
  }
  fila.push(campo); if (fila.some((x) => x !== '')) filas.push(fila);
  if (!filas.length) return [];
  const cab = filas[0].map((h) => h.trim().toLowerCase());
  return filas.slice(1).map((f) => Object.fromEntries(cab.map((h, i) => [h, (f[i] || '').trim()])));
}
const num = (v) => { const n = Number(String(v || '').replace(/,/g, '')); return Number.isFinite(n) ? n : 0; };
const campo = (fila, ...nombres) => { for (const n of nombres) if (fila[n] !== undefined && fila[n] !== '') return fila[n]; return ''; };
const fechaISO = (v) => { const s = String(v || '').trim(); if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10); const d = new Date(s); return Number.isNaN(d.getTime()) ? '' : d.toISOString().slice(0, 10); };

// ─── Informes ───
function interpretarInstalaciones(t) {
  return csv(t).map((f) => ({
    fecha: fechaISO(campo(f, 'date')),
    instalaciones: num(campo(f, 'daily user installs', 'daily device installs')),
    desinstalaciones: num(campo(f, 'daily user uninstalls', 'daily device uninstalls')),
    actualizaciones: num(campo(f, 'daily device upgrades', 'update events')),
    activos: num(campo(f, 'active device installs', 'install base', 'current device installs')),
    total: num(campo(f, 'total user installs', 'current user installs')),
  })).filter((r) => r.fecha);
}
function interpretarCalificaciones(t) {
  return csv(t).map((f) => ({ fecha: fechaISO(campo(f, 'date')), dia: num(campo(f, 'daily average rating')), total: num(campo(f, 'total average rating')) })).filter((r) => r.fecha);
}
function interpretarVentas(t) {
  return csv(t).map((f) => ({
    fecha: fechaISO(campo(f, 'order charged date', 'transaction date', 'order date')),
    paquete: campo(f, 'product id', 'package id'),
    producto: campo(f, 'sku id', 'product title') || 'App',
    estado: campo(f, 'financial status'),
    moneda: campo(f, 'currency of sale', 'buyer currency'),
    monto: num(campo(f, 'charged amount', 'item price')),
  })).filter((r) => r.fecha && !/refund|cancel/i.test(r.estado));
}
function interpretarGanancias(t) {
  return csv(t).map((f) => ({
    fecha: fechaISO(campo(f, 'transaction date')),
    tipo: campo(f, 'transaction type'),
    paquete: campo(f, 'product id'),
    moneda: campo(f, 'merchant currency'),
    monto: num(campo(f, 'amount (merchant currency)')),
  })).filter((r) => r.fecha);
}

function mesesRecientes(n) {
  const out = []; const d = new Date();
  for (let i = 0; i < n; i++) { const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - i, 1)); out.push(`${x.getUTCFullYear()}${String(x.getUTCMonth() + 1).padStart(2, '0')}`); }
  return out;
}
const normBucket = (b) => String(b || '').trim().replace(/^gs:\/\//, '').replace(/\/.*$/, '');

// Descarga todo lo disponible para los paquetes indicados
async function descargar({ cuenta, bucket, paquetes, meses = 2 }) {
  bucket = normBucket(bucket);
  const token = await obtenerToken(cuenta);
  const res = { estadisticas: [], ventas: [], ganancias: [], resenas: [], avisos: [] };
  for (const mes of mesesRecientes(meses)) {
    for (const pkg of paquetes) {
      const inst = await objeto(bucket, `stats/installs/installs_${pkg}_${mes}_overview.csv`, token);
      const cal = await objeto(bucket, `stats/ratings/ratings_${pkg}_${mes}_overview.csv`, token);
      const porFecha = {};
      for (const r of inst ? interpretarInstalaciones(texto(inst)) : []) porFecha[r.fecha] = { paquete: pkg, ...r, calificacion_dia: 0, calificacion_total: 0 };
      for (const r of cal ? interpretarCalificaciones(texto(cal)) : []) {
        const o = (porFecha[r.fecha] ||= { paquete: pkg, fecha: r.fecha, instalaciones: 0, desinstalaciones: 0, actualizaciones: 0, activos: 0, total: 0 });
        o.calificacion_dia = r.dia; o.calificacion_total = r.total;
      }
      res.estadisticas.push(...Object.values(porFecha));
      if (!inst && mes === mesesRecientes(1)[0]) res.avisos.push(`Aún no hay informe de instalaciones de ${pkg} para este mes (Google lo publica con unos días de retraso).`);
    }
    const zv = await objeto(bucket, `sales/salesreport_${mes}.zip`, token);
    if (zv) for (const a of descomprimirZip(zv)) if (/\.csv$/i.test(a.nombre)) res.ventas.push(...interpretarVentas(texto(a.datos)).filter((v) => !paquetes.length || paquetes.includes(v.paquete)));
    for (const nombre of await listar(bucket, `earnings/earnings_${mes}`, token)) {
      const zg = await objeto(bucket, nombre, token);
      if (zg) for (const a of descomprimirZip(zg)) if (/\.csv$/i.test(a.nombre)) res.ganancias.push(...interpretarGanancias(texto(a.datos)).map((g) => ({ ...g, mes: `${mes.slice(0, 4)}-${mes.slice(4)}` })));
    }
  }
  // Reseñas de la última semana (no bloquea si la API no está habilitada)
  for (const pkg of paquetes) {
    try {
      const d = await pedir(`${PUBLISHER_URL}/androidpublisher/v3/applications/${encodeURIComponent(pkg)}/reviews?maxResults=100`, token, false);
      for (const rv of (d && d.reviews) || []) {
        const c = (rv.comments || []).find((x) => x.userComment);
        if (!c) continue;
        const u = c.userComment;
        const resp = (rv.comments || []).find((x) => x.developerComment);
        const respuesta = resp ? String(resp.developerComment.text || '').slice(0, 1000) : '';
        res.resenas.push({ id: rv.reviewId, paquete: pkg, autor: rv.authorName || 'Usuario de Google Play', estrellas: u.starRating || 0,
          texto: String(u.text || '').trim().slice(0, 2000), idioma: u.reviewerLanguage || '', version: u.appVersionName || '', dispositivo: (u.deviceMetadata && u.deviceMetadata.productName) || '',
          fecha: u.lastModified && u.lastModified.seconds ? new Date(Number(u.lastModified.seconds) * 1000).toISOString() : '', respondida: resp ? 1 : 0, respuesta });
      }
    } catch (e) { res.avisos.push(`Reseñas de ${pkg}: ${e.status ? 'active la «Google Play Android Developer API» en Google Cloud y dé el permiso «Responder a reseñas» a la cuenta de servicio.' : e.message}`); }
  }
  return res;
}

// Responde (o reemplaza la respuesta de) una reseña. Google permite hasta 350 caracteres.
async function responder({ cuenta, paquete, reviewId, texto }) {
  const token = await obtenerToken(cuenta);
  let r;
  try {
    r = await fetch(`${PUBLISHER_URL}/androidpublisher/v3/applications/${encodeURIComponent(paquete)}/reviews/${encodeURIComponent(reviewId)}:reply`, {
      method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ replyText: texto }), signal: AbortSignal.timeout(20000) });
  } catch { throw new ErrorGoogle('No se pudo conectar con Google.'); }
  if (r.status === 401 || r.status === 403) throw new ErrorGoogle('La cuenta de servicio no tiene el permiso «Responder a reseñas» en Play Console, o falta activar la Google Play Android Developer API.');
  if (r.status === 404) throw new ErrorGoogle('Google no encontró esa reseña (puede que el usuario la haya borrado).');
  if (!r.ok) { const d = await r.json().catch(() => ({})); throw new ErrorGoogle(`Google no aceptó la respuesta: ${(d.error && d.error.message) || r.status}.`); }
  const d = await r.json().catch(() => ({}));
  return { texto: (d.result && d.result.replyText) || texto };
}

module.exports = { obtenerToken, responder, descargar, validarCuentaServicio, descomprimirZip, interpretarInstalaciones, interpretarVentas, interpretarGanancias, texto, normBucket, ErrorGoogle };
