'use strict';
// Imprime cuántas cuentas hay en la base de esta PC (la usa la mudanza automática para no
// sobrescribir nunca una base que ya tiene datos). 0 = no hay base o está vacía; -1 = no se pudo leer.
const fs = require('node:fs');
const path = require('node:path');

const envFile = path.join(__dirname, '..', '.env');
try { if (fs.existsSync(envFile)) process.loadEnvFile(envFile); } catch { /* .env ilegible: se usa la carpeta por defecto */ }
const file = path.join(process.env.DATA_DIR || path.join(__dirname, '..', 'data'), 'remate.db');
if (!fs.existsSync(file)) { console.log('0'); process.exit(0); }
try {
  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(file, { readOnly: true });
  const hasUsers = db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'users'").get();
  console.log(String(hasUsers ? db.prepare('SELECT COUNT(*) n FROM users').get().n : 0));
  db.close();
} catch {
  console.log('-1');
}
