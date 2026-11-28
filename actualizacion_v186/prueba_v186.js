// Pruebas v18.6: mando (forcejeo, rodar, correr, apuntar), rueda del ratón y textos de escritorio
const { newTake } = require('./lib');
let fails = 0; const ok = (c, m, x) => { console.log((c ? 'OK   ' : 'FAIL ') + m + (x !== undefined ? ' ' + JSON.stringify(x) : '')); if (!c) fails++; };
(async () => {
  const T = await newTake({ html: process.env.H, seed: 't186', w: 1280, h: 720, dsf: 1, invuln: false, hideUI: [] });
  const errs = []; T.page.on('pageerror', e => errs.push(e.message));
  const ev = (f, a) => T.ev(f, a);
  await ev(() => {
    window.__pad = { id: 'Mando de prueba', connected: true, index: 0, mapping: 'standard', timestamp: 0, buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })), axes: [0, 0, 0, 0] };
    Object.defineProperty(navigator, 'getGamepads', { value: () => [window.__pad], configurable: true });
    const e = new Event('gamepadconnected'); e.gamepad = __pad; window.dispatchEvent(e);
    window.btn = (i, v) => { __pad.buttons[i].pressed = !!v; __pad.buttons[i].value = v ? 1 : 0; };
    window.setup = () => { clearZ(); const c = nearestCross(P.x, P.y); tp(c[0], c[1]); keepAlive(); P.ghost = 0; P.rollCd = 0; P.roll = null; P.act = null; GRAB.cur = null; GRAB.cd = 0; GRAB.stats.free = 0; P.dir = 0; for (const k in keys) keys[k] = false; PAUSED = false; for (let i = 0; i < 17; i++) btn(i, 0); __pad.axes = [0, 0, 0, 0]; UI.closeAll && UI.closeAll();
      window.__ch = window.__ch || ur180Chance; ur180Chance = () => 1; const z = mkZombie(P.x + .7, P.y, 'walker'); z.st = 'chase'; z.seen = 99; z.los = true; Z.push(z); window.__z = z; };
  });
  ok(await ev(() => PAD.on), 'el juego detecta el mando de prueba');
  // 1) agarrón: los botones del mando forcejean
  await ev(() => { setup(); zombieHit(__z); });
  let r = await ev(() => ({ g: !!GRAB.cur, need: GRAB.cur && GRAB.cur.need }));
  ok(r.g, 'el zombi agarra', r);
  for (let i = 0; i < r.need + 1 && await ev(() => !!GRAB.cur); i++) { await ev(k => btn(k % 2 ? 0 : 2, 1), i); await T.run(60); await ev(() => { btn(0, 0); btn(2, 0); }); await T.run(60); }
  r = await ev(() => ({ g: !!GRAB.cur, free: GRAB.stats.free, taps: PC186.stats.padTap, txt: document.querySelector('#grab180 span').textContent }));
  ok(!r.g && r.free === 1, 'pulsando botones del mando se suelta (antes no se podía)', r);
  ok(/mando/.test(r.txt), 'el aviso dice que pulses botones del mando', r.txt);
  // 1b) Forcejeo fácil: mantener un botón
  await T.run(2500);
  await ev(() => { setup(); OPT.grabEasy = true; zombieHit(__z); btn(0, 1); });
  await T.run(1600);
  r = await ev(() => { const o = { g: !!GRAB.cur, free: GRAB.stats.free, txt: document.querySelector('#grab180 span').textContent }; btn(0, 0); OPT.grabEasy = false; return o; });
  ok(!r.g && r.free === 1, 'con «Forcejeo fácil», mantener un botón del mando también suelta', r);
  // 2) B rueda
  await T.run(2500);
  await ev(() => { setup(); clearZ(); __pad.axes = [1, 0, 0, 0]; });
  await T.run(150); await ev(() => btn(1, 1)); await T.run(80);
  r = await ev(() => { const o = { roll: !!P.roll }; btn(1, 0); __pad.axes = [0, 0, 0, 0]; return o; });
  ok(r.roll, 'B: rueda', r);
  // 3) LT corre y ya no ataca; RT ataca
  await T.run(900);
  await ev(() => { setup(); clearZ(); btn(6, 1); });
  await T.run(120);
  r = await ev(() => { const o = { run: !!IN.run, atk: !!IN.atk }; btn(6, 0); return o; });
  ok(r.run && !r.atk, 'LT: corre y no ataca', r);
  await ev(() => btn(7, 1)); await T.run(80);
  r = await ev(() => { const o = !!IN.atk; btn(7, 0); return o; }); await T.run(80);
  ok(r, 'RT: ataca', r);
  // 4) stick derecho: apuntar hacia la derecha de la pantalla = dirección (1,-1) del mundo
  await ev(() => { setup(); clearZ(); P.eq = null; __pad.axes = [0, 0, 1, 0]; });
  await T.run(300);
  r = await ev(() => ({ dir: P.dir, aim: PC186.aim }));
  const want = Math.atan2(-1, 1), d = Math.abs(Math.atan2(Math.sin(r.dir - want), Math.cos(r.dir - want)));
  ok(r.aim && d < .35, 'stick derecho: el personaje mira hacia donde apuntas', { dir: +r.dir.toFixed(2), want: +want.toFixed(2) });
  await ev(() => { __pad.axes = [0, 0, 0, 0]; }); await T.run(120);
  r = await ev(() => ({ aim: PC186.aim, mt: IN.mouseT }));
  ok(!r.aim && r.mt > 6, 'al soltar el stick vuelve a mirar hacia donde camina', r);
  // 5) rueda del ratón = cambiar de arma
  r = await ev(() => { setup(); clearZ(); give('bat'); give('machete'); P.eq = null; const c = document.getElementById('c'), o = [];
    const wh = dy => { PC186.wT = 0; c.dispatchEvent(new WheelEvent('wheel', { deltaY: dy, bubbles: true, cancelable: true })); o.push(P.eq ? P.eq.id : 'puños'); };
    wh(100); wh(100); wh(-100); wh(-100); return o; });
  ok(r[0] !== 'puños' && r[1] !== r[0] && r[2] === r[0] && r[3] === 'puños', 'rueda: abajo la siguiente arma, arriba la anterior', r);
  // 6) textos de escritorio (sin pantalla táctil)
  r = await ev(() => { const o = { touch: IN.touch }; const said = []; const _s = say; say = (m) => { said.push(m); }; try { startSleep(); } finally { say = _s; P.sleep = false; SIM = 1; }
    o.sleep = said[0]; give('map'); UI.toggleMap(); const mt = document.getElementById('map').textContent; o.map = /[Hh]az clic en/.test(mt) && !/\b[Tt]oca\b/.test(mt); o.mt = mt.match(/.{0,30}clic.{0,30}/) && mt.match(/.{0,30}clic.{0,30}/)[0]; UI.closeAll(); return o; });
  ok(!r.touch && /pulsa una tecla/.test(r.sleep) && r.map, 'con ratón y teclado no dice «toca»', r);
  // 7) controles del mando en Ajustes
  ok(await ev(() => /stick der\. apuntar/.test(document.querySelector('.skeys').textContent)), 'Ajustes → Controles explica el mando');
  // 8) apagado
  r = await ev(() => { PC186.off = true; const g = padPoll(); PC186.off = false; return g !== undefined; });
  ok(r, 'con PC186.off el mando funciona como antes');
  ok(!errs.length, 'sin errores de página', errs.slice(0, 3));
  console.log('fallos:', fails); await T.close();
})();
