'use strict';
// Actualiza el programa desde el ZIP de una versión nueva, SIN tocar data/ (base de datos, documentos)
// ni respaldos/. Antes hace un respaldo de los datos y guarda una copia del programa anterior.
// Uso:  node scripts/actualizar.js ruta\al\sistema-impulso-capital.zip   (o arrastrar el ZIP sobre actualizar.bat)
process.removeAllListeners('warning');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { DatabaseSync } = require('node:sqlite');
const { descomprimirZip } = require('../googleplay');
const respaldo = require('../respaldo');

const RAIZ = path.resolve(process.env.SISTEMA_DIR || path.join(__dirname, '..'));
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(RAIZ, 'data'));
const PROTEGIDO = /^(data|respaldos|node_modules|\.git)(\/|$)/;
const salir = (msg, codigo = 1) => { console.log(msg); process.exit(codigo); };
const vivo = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const zip = (process.argv[2] || '').replace(/^"|"$/g, '').trim();
  if (!zip || !fs.existsSync(zip)) salir('No se encontró el archivo ZIP. Uso: actualizar.bat ruta\\del\\archivo.zip');
  let entradas;
  try { entradas = descomprimirZip(fs.readFileSync(zip)); } catch { salir('El archivo no es un ZIP válido.'); }
  entradas = entradas.filter((e) => !e.nombre.endsWith('/'));
  // Quita la carpeta raíz del ZIP (sistema-impulso-capital/…)
  const primeros = new Set(entradas.map((e) => e.nombre.split('/')[0]));
  const prefijo = primeros.size === 1 && entradas.every((e) => e.nombre.includes('/')) ? [...primeros][0] + '/' : '';
  entradas = entradas.map((e) => ({ ...e, nombre: e.nombre.slice(prefijo.length).replace(/\\/g, '/') }));

  const pkgNuevo = entradas.find((e) => e.nombre === 'package.json');
  if (!pkgNuevo) salir('Este ZIP no contiene el sistema de gestión (falta package.json).');
  const nuevo = JSON.parse(pkgNuevo.datos.toString('utf8'));
  const actual = fs.existsSync(path.join(RAIZ, 'package.json')) ? JSON.parse(fs.readFileSync(path.join(RAIZ, 'package.json'), 'utf8')) : {};
  if (nuevo.name !== 'icc-sistema-gestion') salir('Este ZIP no es del sistema de gestión de Impulso Capital Ciudadano.');
  console.log(`\nVersión instalada: ${actual.version || '?'}  →  versión nueva: ${nuevo.version}\n`);

  // 1. Detener el sistema si está encendido
  const archivoPid = path.join(DATA_DIR, 'servidor.pid');
  let estabaEncendido = false;
  if (fs.existsSync(archivoPid)) {
    const pid = Number(fs.readFileSync(archivoPid, 'utf8'));
    if (pid && vivo(pid)) {
      estabaEncendido = true;
      console.log('Deteniendo el sistema…');
      process.kill(pid);
      for (let i = 0; i < 50 && vivo(pid); i++) await esperar(200);
      if (vivo(pid)) salir('No se pudo detener el sistema. Ciérrelo (detener.bat) y vuelva a intentarlo.');
    }
  }

  // 2. Respaldo de los datos
  const db = path.join(DATA_DIR, 'empresa.db');
  if (fs.existsSync(db)) {
    let destino = path.join(RAIZ, 'respaldos'), conservar = 30;
    try {
      const c = new DatabaseSync(db);
      const v = (k) => (c.prepare('SELECT valor FROM config WHERE clave = ?').get(k) || {}).valor;
      if (v('respaldo_carpeta')) destino = path.resolve(v('respaldo_carpeta'));
      conservar = Number(v('respaldo_conservar')) || 30;
      c.close();
    } catch { /* se usa la carpeta por defecto */ }
    const r = respaldo.respaldar({ dbPath: db, filesDir: path.join(DATA_DIR, 'archivos'), destino, conservar });
    console.log(`✅ Respaldo de datos: ${path.join(r.carpeta, r.archivo)}`);
  }

  // 3. Copia del programa anterior (para volver atrás si algo sale mal)
  const copia = path.join(RAIZ, 'respaldos', `programa-${actual.version || 'anterior'}-${Date.now()}`);
  let escritos = 0, omitidos = 0;
  for (const e of entradas) {
    const rel = path.posix.normalize(e.nombre);
    if (!rel || rel.startsWith('..') || path.isAbsolute(rel) || PROTEGIDO.test(rel)) { omitidos++; continue; }
    const dest = path.resolve(RAIZ, rel);
    if (!dest.startsWith(RAIZ + path.sep)) { omitidos++; continue; }
    if (fs.existsSync(dest)) { fs.mkdirSync(path.dirname(path.join(copia, rel)), { recursive: true }); fs.copyFileSync(dest, path.join(copia, rel)); }
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, e.datos);
    escritos++;
  }
  console.log(`✅ Programa actualizado: ${escritos} archivo(s). Los datos (carpeta data) no se tocaron.`);
  if (omitidos) console.log(`   (${omitidos} entrada(s) del ZIP se ignoraron por seguridad)`);
  console.log(`   Copia de la versión anterior: ${copia}`);

  // 4. Volver a encender si estaba encendido
  if (estabaEncendido) {
    const h = spawn(process.execPath, ['--no-warnings', 'server.js'], { cwd: RAIZ, detached: true, stdio: 'ignore', windowsHide: true,
      env: { ...process.env, LOG_FILE: path.join(DATA_DIR, 'servidor.log') } });
    h.unref();
    console.log('✅ Sistema encendido de nuevo. Recargue la página en el navegador.');
  } else console.log('Encienda el sistema como de costumbre.');
})().catch((e) => salir(`Error: ${e.message}`));
