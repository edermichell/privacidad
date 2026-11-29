'use strict';
// Envío de avisos por Telegram (bot) y por correo (SMTP), sin dependencias externas.
const net = require('node:net');
const tls = require('node:tls');

const TG = process.env.TELEGRAM_API_URL || 'https://api.telegram.org';

async function telegram(token, chatId, texto) {
  let r;
  try {
    r = await fetch(`${TG}/bot${token}/sendMessage`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text: String(texto).slice(0, 4000), disable_web_page_preview: true }), signal: AbortSignal.timeout(15000) });
  } catch { throw new Error('No se pudo conectar con Telegram.'); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d.ok) throw new Error(r.status === 401 ? 'Telegram rechazó el token del bot.' : r.status === 400 ? 'Telegram no encontró el chat. Escríbale primero al bot y detecte el chat de nuevo.' : `Telegram respondió con error ${r.status}.`);
}

// Busca el último chat que le escribió al bot (para no tener que buscar el "chat id" a mano)
async function detectarChat(token) {
  let r;
  try { r = await fetch(`${TG}/bot${token}/getUpdates`, { signal: AbortSignal.timeout(15000) }); } catch { throw new Error('No se pudo conectar con Telegram.'); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d.ok) throw new Error(r.status === 401 ? 'Telegram rechazó el token del bot.' : `Telegram respondió con error ${r.status}.`);
  const msgs = (d.result || []).map((u) => u.message || u.channel_post || u.my_chat_member).filter((m) => m && m.chat);
  if (!msgs.length) throw new Error('El bot todavía no ha recibido mensajes. Abra el bot en Telegram, pulse «Iniciar» o escríbale «hola», y vuelva a intentarlo.');
  const c = msgs[msgs.length - 1].chat;
  return { id: String(c.id), nombre: c.title || [c.first_name, c.last_name].filter(Boolean).join(' ') || c.username || 'Chat' };
}

// ─── SMTP mínimo: TLS directo (puerto 465) o STARTTLS (587) con AUTH LOGIN ───
const limpio = (s) => String(s || '').replace(/[\r\n]/g, ' ').trim();
const b64 = (s) => Buffer.from(String(s), 'utf8').toString('base64');
const encabezado = (s) => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${b64(s)}?=`);

function correo({ host, puerto, usuario, clave, de, para, asunto, texto }) {
  puerto = Number(puerto) || 465;
  const destinos = String(para || '').split(/[,;\s]+/).map(limpio).filter((x) => /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(x));
  if (!host || !usuario || !clave || !destinos.length) return Promise.reject(new Error('Faltan datos del correo (servidor, usuario, contraseña o destinatarios).'));
  de = limpio(de || usuario);
  return new Promise((resolve, reject) => {
    let sock, buf = '', espera = null, terminado = false;
    const fin = (err) => { if (terminado) return; terminado = true; clearTimeout(t); try { sock && sock.end(); } catch { /* nada */ } err ? reject(err) : resolve(); };
    const t = setTimeout(() => fin(new Error('El servidor de correo no respondió a tiempo.')), 25000);
    const alDato = (d) => { buf += d.toString('utf8'); revisar(); };
    const revisar = () => {
      if (!espera) return;
      const lineas = buf.split('\r\n');
      for (let i = 0; i < lineas.length - 1; i++) {
        if (/^\d{3} /.test(lineas[i])) { const resp = lineas.slice(0, i + 1).join('\n'); buf = lineas.slice(i + 1).join('\r\n'); const cb = espera; espera = null; cb(resp); return; }
      }
    };
    const leer = () => new Promise((r) => { espera = r; revisar(); });
    const cmd = async (linea, codigo, msg) => {
      if (linea !== null) sock.write(linea + '\r\n');
      const r = await leer();
      if (!r.startsWith(String(codigo))) throw new Error(msg || `El servidor de correo respondió: ${r.split('\n').pop().slice(0, 120)}`);
      return r;
    };
    const conectar = () => {
      sock = puerto === 465 ? tls.connect({ host, port: puerto, servername: host }) : net.connect({ host, port: puerto });
      sock.on('data', alDato);
      sock.on('error', (e) => fin(new Error(e.code === 'ENOTFOUND' ? 'No se encontró el servidor de correo.' : e.code === 'ECONNREFUSED' ? 'El servidor de correo rechazó la conexión (revise el puerto).' : `Error de conexión con el correo: ${e.code || e.message}`)));
    };
    (async () => {
      conectar();
      await cmd(null, 220);
      await cmd('EHLO impulso-gestion', 250);
      if (puerto !== 465) {
        await cmd('STARTTLS', 220, 'El servidor de correo no permite conexión segura (STARTTLS).');
        sock.removeListener('data', alDato);
        const plano = sock;
        sock = tls.connect({ socket: plano, servername: host });
        sock.on('data', alDato);
        sock.on('error', (e) => fin(new Error(`Error de conexión segura con el correo: ${e.code || e.message}`)));
        await new Promise((r) => sock.once('secureConnect', r));
        await cmd('EHLO impulso-gestion', 250);
      }
      await cmd('AUTH LOGIN', 334);
      await cmd(b64(usuario), 334);
      await cmd(b64(clave), 235, 'El servidor de correo rechazó el usuario o la contraseña. En Gmail use una «contraseña de aplicación».');
      await cmd(`MAIL FROM:<${de}>`, 250);
      for (const d of destinos) await cmd(`RCPT TO:<${d}>`, 250);
      await cmd('DATA', 354);
      const cuerpo = b64(String(texto).replace(/\r?\n/g, '\r\n')).replace(/.{1,76}/g, '$&\r\n');
      const msg = [`From: ${encabezado('Sistema Impulso')} <${de}>`, `To: ${destinos.join(', ')}`, `Subject: ${encabezado(limpio(asunto))}`, `Date: ${new Date().toUTCString()}`,
        'MIME-Version: 1.0', 'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64', '', cuerpo].join('\r\n');
      sock.write(msg + '\r\n.\r\n');
      await cmd(null, 250);
      sock.write('QUIT\r\n');
      fin();
    })().catch(fin);
  });
}

module.exports = { telegram, detectarChat, correo };
