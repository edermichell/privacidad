'use strict';
// Servidor que imita a Google (OAuth, Cloud Storage y la API de reseñas) para probar la integración sin internet.
const http = require('node:http');
const crypto = require('node:crypto');
const zlib = require('node:zlib');

function zip(archivos) {
  const locales = [], centrales = [];
  let off = 0;
  for (const [nombre, contenido] of Object.entries(archivos)) {
    const datos = Buffer.from(contenido), comp = zlib.deflateRawSync(datos), n = Buffer.from(nombre), crc = zlib.crc32(datos);
    const l = Buffer.alloc(30); l.writeUInt32LE(0x04034b50, 0); l.writeUInt16LE(20, 4); l.writeUInt16LE(8, 8); l.writeUInt32LE(crc, 14);
    l.writeUInt32LE(comp.length, 18); l.writeUInt32LE(datos.length, 22); l.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(8, 10); c.writeUInt32LE(crc, 16);
    c.writeUInt32LE(comp.length, 20); c.writeUInt32LE(datos.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(off, 42);
    locales.push(l, n, comp); centrales.push(c, n); off += 30 + n.length + comp.length;
  }
  const cd = Buffer.concat(centrales), e = Buffer.alloc(22);
  e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(centrales.length / 2, 8); e.writeUInt16LE(centrales.length / 2, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(off, 16);
  return Buffer.concat([...locales, cd, e]);
}
const utf16 = (t) => Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(t, 'utf16le')]);
const ymd = (d) => d.toISOString().slice(0, 10);

function crearGoogleFalso({ paquete = 'com.impulso.ultimorefugio', bucket = 'pubsite_prod_rev_123', dias = 30 } = {}) {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const cuenta = { type: 'service_account', project_id: 'demo', client_email: 'sistema@demo.iam.gserviceaccount.com', private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) };
  const TOKEN = 'token-' + crypto.randomBytes(8).toString('hex');
  const hoy = new Date();
  const mes = (d) => `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
  const archivos = {};
  const porMes = {};
  for (let i = 3; i < dias + 3; i++) { // Google publica con ~3 días de retraso
    const d = new Date(Date.now() - i * 864e5); (porMes[mes(d)] ||= []).push(d);
  }
  for (const [m, fechas] of Object.entries(porMes)) {
    fechas.sort((a, b) => a - b);
    let inst = 'Date,Package Name,Daily Device Installs,Daily Device Uninstalls,Daily Device Upgrades,Total User Installs,Daily User Installs,Daily User Uninstalls,Active Device Installs\n';
    let cal = 'Date,Package Name,Daily Average Rating,Total Average Rating\n';
    fechas.forEach((d, i) => {
      const n = 40 + Math.round(25 * Math.sin(i / 2.5)) + i;
      inst += `${ymd(d)},${paquete},${n + 2},${Math.round(n / 4)},10,${12000 + i * 30},${n},${Math.round(n / 4)},${5200 + i * 12}\n`;
      cal += `${ymd(d)},${paquete},${(3.8 + (i % 5) * 0.2).toFixed(2)},4.31\n`;
    });
    archivos[`stats/installs/installs_${paquete}_${m}_overview.csv`] = utf16(inst);
    archivos[`stats/ratings/ratings_${paquete}_${m}_overview.csv`] = utf16(cal);
    let ventas = 'Order Number,Order Charged Date,Order Charged Timestamp,Financial Status,Device Model,Product Title,Product ID,Product Type,SKU ID,Currency of Sale,Item Price,Taxes Collected,Charged Amount,City of Buyer,State of Buyer,Postal Code of Buyer,Country of Buyer\n';
    fechas.forEach((d, i) => {
      ventas += `GPA.1-${i},${ymd(d)},0,Charged,Phone,Sin anuncios (Último Refugio),${paquete},inapp,sin_anuncios,COP,9900,0,9900,Bogotá,,,CO\n`;
      if (i % 3 === 0) ventas += `GPA.2-${i},${ymd(d)},0,Charged,Phone,"Pack fundador, edición especial",${paquete},inapp,pack_fundador,USD,4.99,0,4.99,Miami,,,US\n`;
    });
    ventas += `GPA.3,${ymd(fechas[0])},0,Refund,Phone,Sin anuncios,${paquete},inapp,sin_anuncios,COP,9900,0,9900,Cali,,,CO\n`;
    archivos[`sales/salesreport_${m}.zip`] = zip({ [`salesreport_${m}.csv`]: ventas });
    const gan = 'Description,Transaction Date,Transaction Time,Tax Type,Transaction Type,Refund Type,Product Title,Product id,Product Type,Sku Id,Hardware,Buyer Country,Buyer State,Buyer Postal Code,Buyer Currency,Amount (Buyer Currency),Currency Conversion Rate,Merchant Currency,Amount (Merchant Currency)\n'
      + `GPA.1,${ymd(fechas[0])},1:00 AM PDT,,Charge,,Sin anuncios,${paquete},inapp,sin_anuncios,Phone,CO,,,COP,100000,1,COP,100000\n`
      + `GPA.1,${ymd(fechas[0])},1:00 AM PDT,,Google fee,,Sin anuncios,${paquete},inapp,sin_anuncios,Phone,CO,,,COP,-15000,1,COP,-15000\n`;
    archivos[`earnings/earnings_${m}_1234567.zip`] = zip({ [`PlayApps_${m}.csv`]: gan });
  }
  let consultas = [];
  const respuestas = [];
  const srv = http.createServer((q, r) => {
    const u = new URL(q.url, 'http://x');
    consultas.push(u.pathname);
    if (u.pathname === '/token') {
      let b = ''; q.on('data', (c) => (b += c)); q.on('end', () => {
        const jwt = new URLSearchParams(b).get('assertion') || '';
        const [h, p, f] = jwt.split('.');
        const ok = f && crypto.verify('RSA-SHA256', Buffer.from(`${h}.${p}`), publicKey, Buffer.from(f.replace(/-/g, '+').replace(/_/g, '/'), 'base64'));
        r.writeHead(ok ? 200 : 400, { 'Content-Type': 'application/json' });
        r.end(JSON.stringify(ok ? { access_token: TOKEN, expires_in: 3600, token_type: 'Bearer' } : { error: 'invalid_grant', error_description: 'Invalid JWT Signature.' }));
      });
      return;
    }
    if (q.headers.authorization !== `Bearer ${TOKEN}`) { r.writeHead(401); return r.end('{}'); }
    let m = u.pathname.match(/^\/storage\/v1\/b\/([^/]+)\/o\/(.+)$/);
    if (m) {
      if (decodeURIComponent(m[1]) !== bucket) { r.writeHead(403); return r.end('{}'); }
      const a = archivos[decodeURIComponent(m[2])];
      if (!a) { r.writeHead(404); return r.end('{}'); }
      r.writeHead(200); return r.end(a);
    }
    m = u.pathname.match(/^\/storage\/v1\/b\/([^/]+)\/o$/);
    if (m) {
      const pre = u.searchParams.get('prefix') || '';
      r.writeHead(200, { 'Content-Type': 'application/json' });
      return r.end(JSON.stringify({ items: Object.keys(archivos).filter((k) => k.startsWith(pre)).map((name) => ({ name })) }));
    }
    const mga = u.pathname.match(/^\/v1beta\/properties\/(\d+):runReport$/);
    if (mga && q.method === 'POST') {
      let b = ''; q.on('data', (c) => (b += c)); q.on('end', () => {
        const body = JSON.parse(b);
        if (mga[1] !== '412345678') { r.writeHead(403); return r.end('{"error":{"message":"sin permiso"}}'); }
        let rows;
        if (body.cohortSpec) {
          rows = body.cohortSpec.cohorts.flatMap((c, i) => [[0, 100 + i], [1, 35], [7, 12]].map(([n, v]) => ({ dimensionValues: [{ value: c.name }, { value: String(n).padStart(4, '0') }], metricValues: [{ value: String(v) }] })));
        } else {
          rows = Array.from({ length: 30 }, (_, i) => { const d = new Date(Date.now() - (30 - i) * 864e5).toISOString().slice(0, 10).replace(/-/g, '');
            return { dimensionValues: [{ value: d }], metricValues: [{ value: String(800 + i * 10) }, { value: String(120 + i) }, { value: String(1500 + i * 20) }, { value: '412.6' }] }; });
        }
        r.writeHead(200, { 'Content-Type': 'application/json' }); r.end(JSON.stringify({ rows }));
      });
      return;
    }
    const mr = u.pathname.match(/^\/androidpublisher\/v3\/applications\/([^/]+)\/reviews\/([^/]+):reply$/);
    if (mr && q.method === 'POST' && mr[1] === paquete) {
      let b = ''; q.on('data', (c) => (b += c)); q.on('end', () => {
        const t = JSON.parse(b).replyText;
        if (!t || t.length > 350) { r.writeHead(400); return r.end('{"error":{"message":"replyText inválido"}}'); }
        respuestas.push({ id: decodeURIComponent(mr[2]), texto: t });
        r.writeHead(200, { 'Content-Type': 'application/json' }); r.end(JSON.stringify({ result: { replyText: t, lastEdited: { seconds: '1' } } }));
      });
      return;
    }
    if (u.pathname === `/androidpublisher/v3/applications/${paquete}/reviews`) {
      const seg = (h) => String(Math.floor((Date.now() - h * 3600e3) / 1000));
      r.writeHead(200, { 'Content-Type': 'application/json' });
      return r.end(JSON.stringify({ reviews: [
        { reviewId: 'gp:AOqpTOr1', authorName: 'Camila R.', comments: [{ userComment: { text: '¡Me encanta el multijugador! Pero a veces se traba en las salas grandes.', starRating: 4, reviewerLanguage: 'es', appVersionName: '16.3', deviceMetadata: { productName: 'Galaxy A54' }, lastModified: { seconds: seg(5) } } }] },
        { reviewId: 'r2', authorName: 'Jorge M.', comments: [{ userComment: { text: 'El chat de voz es genial, muy buen juego de supervivencia.', starRating: 5, appVersionName: '16.3', lastModified: { seconds: seg(30) } } }, { developerComment: { text: '¡Gracias!' } }] },
        { reviewId: 'r3', authorName: 'Ana P.', comments: [{ userComment: { text: 'Demasiados anuncios al morir.', starRating: 2, appVersionName: '16.2', lastModified: { seconds: seg(70) } } }] },
      ] }));
    }
    r.writeHead(404); r.end('{}');
  });
  return { srv, cuenta, bucket, paquete, consultas: () => consultas, zip, respuestas };
}

module.exports = { crearGoogleFalso, zip };
