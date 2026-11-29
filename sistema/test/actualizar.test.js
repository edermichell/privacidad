'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, execFile } = require('node:child_process');
const ejecutar = (args, env) => new Promise((res, rej) => execFile(process.execPath, args, { env, encoding: 'utf8' }, (e, out) => (e ? rej(Object.assign(e, { out })) : res(out))));
const { DatabaseSync } = require('node:sqlite');
const { zip } = require('./google-falso');

test('el actualizador cambia el programa sin tocar los datos', async () => {
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'icc-inst-'));
  const data = path.join(raiz, 'data');
  fs.mkdirSync(path.join(data, 'archivos'), { recursive: true });
  fs.writeFileSync(path.join(raiz, 'package.json'), JSON.stringify({ name: 'icc-sistema-gestion', version: '1.0.0' }));
  fs.writeFileSync(path.join(raiz, 'server.js'), '// versión vieja');
  const db = new DatabaseSync(path.join(data, 'empresa.db'));
  db.exec("CREATE TABLE config (clave TEXT PRIMARY KEY, valor TEXT); CREATE TABLE empleados (id INTEGER, nombres TEXT); INSERT INTO empleados VALUES (1, 'Laura');");
  db.close();
  fs.writeFileSync(path.join(data, 'archivos', 'a'.repeat(32)), 'rut');
  // "sistema encendido": un proceso cualquiera con su pid registrado
  const viejo = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });
  fs.writeFileSync(path.join(data, 'servidor.pid'), String(viejo.pid));
  const termino = new Promise((r) => viejo.on('exit', r));

  const p = 'sistema-impulso-capital/';
  const z = path.join(raiz, '..', `nueva-${Date.now()}.zip`);
  fs.writeFileSync(z, zip({
    [p + 'package.json']: JSON.stringify({ name: 'icc-sistema-gestion', version: '2.0.0' }),
    [p + 'server.js']: '// versión nueva\nsetTimeout(() => {}, 10);',
    [p + 'public/nuevo.js']: 'nuevo',
    [p + 'data/empresa.db']: 'BASE FALSA',
    [p + '../escapado.txt']: 'fuera',
  }));
  const out = await ejecutar(['--no-warnings', path.join(__dirname, '..', 'scripts', 'actualizar.js'), z], { ...process.env, SISTEMA_DIR: raiz, DATA_DIR: data });
  await termino;
  assert.match(out, /1\.0\.0\s+→\s+versión nueva: 2\.0\.0/);
  assert.equal(fs.readFileSync(path.join(raiz, 'server.js'), 'utf8').split('\n')[0], '// versión nueva');
  assert.equal(fs.readFileSync(path.join(raiz, 'public', 'nuevo.js'), 'utf8'), 'nuevo');
  const db2 = new DatabaseSync(path.join(data, 'empresa.db'));
  assert.equal(db2.prepare('SELECT nombres FROM empleados').get().nombres, 'Laura', 'la base de datos no se tocó');
  db2.close();
  assert.ok(!fs.existsSync(path.join(raiz, '..', 'escapado.txt')), 'no escribe fuera de la carpeta');
  const resp = fs.readdirSync(path.join(raiz, 'respaldos'));
  assert.ok(resp.some((f) => /^empresa-.*\.db$/.test(f)), 'respaldo de datos antes de actualizar');
  const prog = resp.find((f) => f.startsWith('programa-1.0.0-'));
  assert.equal(fs.readFileSync(path.join(raiz, 'respaldos', prog, 'server.js'), 'utf8'), '// versión vieja', 'copia del programa anterior');
  assert.match(out, /encendido de nuevo/);
  // ZIP que no es del sistema
  const otro = path.join(raiz, '..', `otro-${Date.now()}.zip`);
  fs.writeFileSync(otro, zip({ 'x/package.json': JSON.stringify({ name: 'otra-cosa' }) }));
  await assert.rejects(ejecutar(['--no-warnings', path.join(__dirname, '..', 'scripts', 'actualizar.js'), otro], { ...process.env, SISTEMA_DIR: raiz, DATA_DIR: data }), (e) => /no es del sistema/.test(e.out));
  fs.rmSync(raiz, { recursive: true, force: true }); fs.rmSync(z, { force: true }); fs.rmSync(otro, { force: true });
});
