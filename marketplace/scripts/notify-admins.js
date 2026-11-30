'use strict';
// Envía una notificación a todos los administradores (la usa la actualización automática).
// Uso: node scripts/notify-admins.js "mensaje"
const fs = require('node:fs');
const path = require('node:path');

const envFile = path.join(__dirname, '..', '.env');
if (fs.existsSync(envFile)) process.loadEnvFile(envFile);
const { open } = require('../src/db');

const body = String(process.argv.slice(2).join(' ') || '').trim().slice(0, 300);
if (!body) { console.error('Uso: node scripts/notify-admins.js "mensaje"'); process.exit(1); }
const db = open(path.join(process.env.DATA_DIR || path.join(__dirname, '..', 'data'), 'remate.db'));
const admins = db.all("SELECT id FROM users WHERE role = 'admin' AND suspended_at IS NULL AND deleted_at IS NULL");
for (const a of admins) {
  db.run('INSERT INTO notifications (user_id, body, link, created_at) VALUES (?, ?, ?, ?)', a.id, `🛠️ ${body}`, '#/admin', Date.now());
}
db.close();
console.log(`Aviso enviado a ${admins.length} administrador(es).`);
