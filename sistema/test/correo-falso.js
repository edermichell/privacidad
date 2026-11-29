'use strict';
// Servidor SMTP de prueba con STARTTLS (certificado temporal generado con openssl).
const net = require('node:net');
const tls = require('node:tls');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

function crearCorreoFalso({ usuario, clave }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'smtp-'));
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', path.join(dir, 'k.pem'), '-out', path.join(dir, 'c.pem'), '-days', '1', '-subj', '/CN=localhost'], { stdio: 'ignore' });
  const key = fs.readFileSync(path.join(dir, 'k.pem')), cert = fs.readFileSync(path.join(dir, 'c.pem'));
  const recibidos = [];
  const srv = net.createServer((plano) => {
    let s = plano, buf = '', paso = 'cmd', datos = '', seguro = false, auth = 0, u = '';
    const w = (t) => s.write(t + '\r\n');
    const linea = (l) => {
      if (paso === 'data') { if (l === '.') { paso = 'cmd'; recibidos.push(datos); w('250 ok'); } else datos += l + '\n'; return; }
      if (auth === 1) { u = Buffer.from(l, 'base64').toString(); auth = 2; return w('334 UGFzc3dvcmQ6'); }
      if (auth === 2) { auth = 0; return w(u === usuario && Buffer.from(l, 'base64').toString() === clave ? '235 ok' : '535 mal'); }
      const c = l.split(' ')[0].toUpperCase();
      if (c === 'EHLO') return w(seguro ? '250-hola\r\n250 AUTH LOGIN' : '250-hola\r\n250 STARTTLS');
      if (c === 'STARTTLS') {
        w('220 adelante');
        s.removeAllListeners('data');
        s = new tls.TLSSocket(plano, { isServer: true, key, cert });
        seguro = true; buf = '';
        s.on('data', alDato);
        return;
      }
      if (c === 'AUTH') { if (!seguro) return w('530 primero TLS'); auth = 1; return w('334 VXNlcm5hbWU6'); }
      if (c === 'MAIL' || c === 'RCPT') return w('250 ok');
      if (c === 'DATA') { paso = 'data'; datos = ''; return w('354 envie'); }
      if (c === 'QUIT') { w('221 chao'); return s.end(); }
      w('500 ?');
    };
    const alDato = (d) => { buf += d.toString(); let i; while ((i = buf.indexOf('\r\n')) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 2); linea(l); } };
    plano.on('data', alDato);
    plano.on('error', () => {});
    w('220 correo falso');
  });
  return { srv, recibidos, limpiar: () => fs.rmSync(dir, { recursive: true, force: true }) };
}
module.exports = { crearCorreoFalso };
