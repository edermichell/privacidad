'use strict';
// Da (o quita) el rol de administrador a una cuenta existente.
// Uso: npm run admin -- <usuario>            (otorga)
//      npm run admin -- <usuario> --revoke   (retira)
const fs = require('node:fs');
const path = require('node:path');

// Usa la misma carpeta de datos que el servidor (DATA_DIR en .env).
const envFile = path.join(__dirname, '..', '.env');
if (fs.existsSync(envFile)) process.loadEnvFile(envFile);
const { open } = require('../src/db');

const username = process.argv[2];
if (!username || username.startsWith('-')) {
  console.error('Uso: npm run admin -- <usuario> [--revoke]');
  process.exit(1);
}
const revoke = process.argv.includes('--revoke');
const db = open(path.join(process.env.DATA_DIR || path.join(__dirname, '..', 'data'), 'remate.db'));
const u = db.get('SELECT id, username FROM users WHERE username = ?', username);
if (!u) {
  console.error(`No existe el usuario "${username}". Regístralo primero en la app.`);
  process.exit(1);
}
db.run('UPDATE users SET role = ? WHERE id = ?', revoke ? 'user' : 'admin', u.id);
db.run('INSERT INTO audit_log (user_id, action, detail, created_at) VALUES (?, ?, ?, ?)', u.id, revoke ? 'admin_revoked' : 'admin_granted', 'CLI', Date.now());
console.log(`${revoke ? 'Se retiró' : 'Se otorgó'} el rol de administrador a @${u.username}.`);
db.close();
