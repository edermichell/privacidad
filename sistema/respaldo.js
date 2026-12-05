'use strict';
// Respaldo automático: copia consistente de la base de datos (VACUUM INTO) y de los archivos de Documentos.
// La copia NO incluye claves de integraciones, sesiones abiertas ni intentos de acceso.

const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const PATRON = /^empresa-(\d{4}-\d{2}-\d{2}_\d{2}-\d{2}(?:-\d{2})?)\.db$/;

function sello() {
  const d = new Date();
  const l = new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString();
  return `${l.slice(0, 10)}_${l.slice(11, 13)}-${l.slice(14, 16)}-${l.slice(17, 19)}`;
}

// db: conexión abierta (o ruta al archivo); filesDir: carpeta de archivos; destino: carpeta de respaldos
function respaldar({ db, dbPath, filesDir, destino, conservar = 30 }) {
  fs.mkdirSync(path.join(destino, 'archivos'), { recursive: true });
  const nombre = `empresa-${sello()}.db`;
  const tmp = path.join(destino, nombre + '.tmp');
  fs.rmSync(tmp, { force: true });
  const propia = !db;
  if (propia) db = new DatabaseSync(dbPath);
  try {
    db.prepare('VACUUM INTO ?').run(tmp);
  } finally { if (propia) db.close(); }
  const copia = new DatabaseSync(tmp);
  try {
    for (const t of ['secretos', 'sesiones', 'intentos']) {
      if (copia.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(t)) copia.exec(`DELETE FROM ${t}`);
    }
    // Las semillas de la verificación en dos pasos tampoco viajan: al restaurar hay que volver a activarla
    for (const t of ['cuenta', 'usuarios']) {
      if (copia.prepare(`SELECT 1 FROM pragma_table_info('${t}') WHERE name = 'totp_secreto'`).get()) copia.exec(`UPDATE ${t} SET totp_activo = 0, totp_secreto = NULL, totp_pendiente = NULL, totp_respaldo = NULL`);
    }
    if (copia.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'config'").get()) copia.exec("UPDATE config SET valor = '0' WHERE clave = 'exigir_2fa_admin'");
    copia.exec('VACUUM');
  } finally { copia.close(); }
  fs.renameSync(tmp, path.join(destino, nombre));

  // Archivos de Documentos: nombres aleatorios que nunca cambian, así que solo se copian los nuevos.
  let nuevos = 0;
  if (fs.existsSync(filesDir)) {
    for (const f of fs.readdirSync(filesDir)) {
      if (!/^[a-f0-9]{32}$/.test(f)) continue;
      const d = path.join(destino, 'archivos', f);
      if (!fs.existsSync(d)) { fs.copyFileSync(path.join(filesDir, f), d); nuevos++; }
    }
  }
  const borrados = podar(destino, conservar);
  return { archivo: nombre, carpeta: destino, archivosNuevos: nuevos, borrados };
}

function listar(destino) {
  if (!fs.existsSync(destino)) return [];
  return fs.readdirSync(destino).filter((f) => PATRON.test(f)).sort().reverse().map((f) => {
    const st = fs.statSync(path.join(destino, f));
    return { archivo: f, tamano: st.size, fecha: st.mtime.toISOString() };
  });
}

function podar(destino, conservar) {
  const n = Math.max(3, Number(conservar) || 30);
  const lista = listar(destino);
  let borrados = 0;
  for (const r of lista.slice(n)) { fs.rmSync(path.join(destino, r.archivo), { force: true }); borrados++; }
  return borrados;
}

// Restaura una copia: guarda primero la base actual por si acaso.
function restaurar({ destino, archivo, dataDir, filesDir }) {
  if (!PATRON.test(archivo)) throw new Error('Nombre de respaldo no válido.');
  const origen = path.join(destino, archivo);
  if (!fs.existsSync(origen)) throw new Error('No se encontró ese respaldo.');
  fs.mkdirSync(dataDir, { recursive: true });
  const actual = path.join(dataDir, 'empresa.db');
  let previo = null;
  if (fs.existsSync(actual)) {
    previo = path.join(dataDir, `empresa-antes-de-restaurar-${sello()}.db`);
    const db = new DatabaseSync(actual);
    try { db.prepare('VACUUM INTO ?').run(previo); } finally { db.close(); }
  }
  for (const ext of ['', '-wal', '-shm']) fs.rmSync(actual + ext, { force: true });
  fs.copyFileSync(origen, actual);
  fs.mkdirSync(filesDir, { recursive: true });
  let recuperados = 0;
  const arch = path.join(destino, 'archivos');
  if (fs.existsSync(arch)) {
    for (const f of fs.readdirSync(arch)) {
      if (!/^[a-f0-9]{32}$/.test(f)) continue;
      const d = path.join(filesDir, f);
      if (!fs.existsSync(d)) { fs.copyFileSync(path.join(arch, f), d); recuperados++; }
    }
  }
  return { previo, recuperados };
}

module.exports = { respaldar, listar, restaurar, PATRON };
