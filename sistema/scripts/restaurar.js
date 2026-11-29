'use strict';
// Restaura un respaldo automático. Úselo con el sistema DETENIDO.
// Uso:  npm run restaurar        (muestra la lista y pregunta cuál)
process.removeAllListeners('warning');
const path = require('node:path');
const fs = require('node:fs');
const readline = require('node:readline');
const { DatabaseSync } = require('node:sqlite');
const respaldo = require('../respaldo');

const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(__dirname, '..', 'data'));
const FILES_DIR = path.join(DATA_DIR, 'archivos');

function carpetaRespaldos() {
  try {
    const db = new DatabaseSync(path.join(DATA_DIR, 'empresa.db'));
    const r = db.prepare("SELECT valor FROM config WHERE clave = 'respaldo_carpeta'").get();
    db.close();
    if (r && r.valor) return path.resolve(r.valor);
  } catch { /* base dañada o inexistente: se usa la carpeta por defecto */ }
  return path.join(path.dirname(DATA_DIR), 'respaldos');
}

(async () => {
  const pid = path.join(DATA_DIR, 'servidor.pid');
  if (fs.existsSync(pid)) {
    try { process.kill(Number(fs.readFileSync(pid, 'utf8')), 0); console.log('⚠️  El sistema está encendido. Deténgalo antes de restaurar (desactivar-inicio-automatico.bat o Ctrl+C).'); process.exit(1); } catch { /* no está corriendo */ }
  }
  let dir = carpetaRespaldos();
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const q = (t) => new Promise((r) => rl.question(t, r));
  let lista = respaldo.listar(dir);
  if (!lista.length) {
    const otra = (await q(`No hay respaldos en ${dir}.\nEscriba la ruta de la carpeta de respaldos (o Enter para salir): `)).trim();
    if (!otra) process.exit(0);
    dir = path.resolve(otra); lista = respaldo.listar(dir);
    if (!lista.length) { console.log('Tampoco hay respaldos ahí.'); process.exit(1); }
  }
  console.log(`\nRespaldos en ${dir}:\n`);
  lista.slice(0, 30).forEach((r, i) => console.log(`  ${String(i + 1).padStart(2)}. ${r.archivo}  (${(r.tamano / 1024).toFixed(0)} KB)`));
  const n = Number(await q('\n¿Número del respaldo a restaurar? '));
  const elegido = lista[n - 1];
  if (!elegido) { console.log('Opción no válida.'); process.exit(1); }
  const ok = (await q(`Se reemplazarán los datos actuales por ${elegido.archivo}. Los actuales se guardan aparte por seguridad. ¿Continuar? (si/no) `)).trim().toLowerCase();
  if (!['si', 'sí', 's'].includes(ok)) { console.log('Cancelado.'); process.exit(0); }
  const r = respaldo.restaurar({ destino: dir, archivo: elegido.archivo, dataDir: DATA_DIR, filesDir: FILES_DIR });
  console.log(`\n✅ Restaurado. ${r.recuperados} archivo(s) de Documentos recuperados.`);
  if (r.previo) console.log(`   Los datos anteriores quedaron en: ${r.previo}`);
  console.log('   Nota: las claves de Unity, Google y alertas no viajan en los respaldos; vuelva a ingresarlas en Configuración → Integraciones.');
  rl.close();
})();
