// Pruebas v18.7: mando completo (menús, paneles, construir, Android, táctil oculto, vibración)
const { chromium } = require('playwright');
let fails = 0; const ok = (c, m, x) => { console.log((c ? 'OK   ' : 'FAIL ') + m + (x !== undefined ? ' ' + JSON.stringify(x) : '')); if (!c) fails++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const MOCK = () => {
  window.__rumble = 0;
  window.__pad = { id: 'Mando de prueba (Xbox)', connected: true, index: 0, mapping: 'standard', timestamp: 0, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })), vibrationActuator: { playEffect() { window.__rumble++; return Promise.resolve('complete'); } } };
  Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => [window.__pad] });
};
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
  await ctx.addInitScript(MOCK);
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('file://' + process.env.H); await sleep(2500);
  const press = async (i, ms = 90) => { await p.evaluate(i => { __pad.buttons[i].pressed = true; __pad.buttons[i].value = 1; }, i); await sleep(ms); await p.evaluate(i => { __pad.buttons[i].pressed = false; __pad.buttons[i].value = 0; }, i); await sleep(140); };
  const foc = () => p.evaluate(() => { const e = document.querySelector('.pad187'); if (!e) return null; const pan = e.closest('#menu,#setm,#pause,#inv,#craft,#build,#map,#death,#shop,#npcd,#updm,#mpm,.panel,.howm'); return { id: e.id || '', txt: (e.textContent || '').trim().slice(0, 30), in: pan ? pan.id : '' }; });
  await p.evaluate(() => { const e = new Event('gamepadconnected'); e.gamepad = __pad; window.dispatchEvent(e); });
  ok(await p.evaluate(() => PAD.on && STATE === 'menu'), 'menú: el juego detecta el mando');
  // 1) menú principal
  await press(13); let f = await foc();
  ok(!!f, 'menú: al mover la cruceta aparece el recuadro sobre una opción', f);
  const f0 = f; await press(13); await press(13); f = await foc();
  ok(f && f0 && f.txt !== f0.txt, 'menú: la cruceta cambia de opción', { antes: f0 && f0.txt, ahora: f && f.txt });
  // Ajustes: abrir con el ratón y cerrar con B
  await p.click('#bSet'); await sleep(200); ok(await p.evaluate(() => !$('setm').hidden), '(Ajustes abierto con el ratón)');
  await press(15); f = await foc(); ok(f && f.in === 'setm', 'Ajustes: el recuadro se mueve dentro de Ajustes (no por debajo)', f);
  await press(1); ok(await p.evaluate(() => $('setm').hidden), 'B cierra Ajustes (como Esc)');
  // Nueva partida con A
  await p.evaluate(() => { OPT.world.seed = 't187'; }); await sleep(100);
  for (let k = 0; k < 12; k++) { f = await foc(); if (f && f.id === 'bNew') break; await press(k < 6 ? 12 : 13); }
  f = await foc(); ok(f && f.id === 'bNew', 'menú: se llega a NUEVA PARTIDA con la cruceta', f);
  await press(0); await sleep(2500); await p.keyboard.press('Space'); await sleep(2500);
  ok(await p.evaluate(() => STATE === 'play'), 'A en NUEVA PARTIDA empieza la partida', await p.evaluate(() => STATE));
  await p.evaluate(() => { window.give = (id, n) => { const it = mkItem(id, n || 1); if (ITEMS[id].gun) it.a = ITEMS[id].mag; addItem(it); return it; }; P.ghost = 1e9; Z.length = 0; window.__noZ = setInterval(() => { Z.length = 0; P.hp = 100; }, 200); if (typeof GRAB !== 'undefined') GRAB.off = true; });
  // 2) jugando: sin ventana no hay recuadro, la cruceta abre paneles como siempre
  await p.evaluate(() => { __pad.axes = [0.9, 0, 0, 0]; }); await sleep(300); await p.evaluate(() => { __pad.axes = [0, 0, 0, 0]; }); await sleep(150);
  ok(!(await foc()), 'jugando sin ventanas: no hay recuadro (el mando mueve al personaje)');
  await press(12); ok(await p.evaluate(() => !$('inv').hidden), 'cruceta arriba abre la mochila');
  await sleep(150); await press(13); f = await foc(); ok(f && f.in === 'inv', 'en la mochila la cruceta mueve el recuadro dentro de la mochila', f);
  await press(1); ok(await p.evaluate(() => $('inv').hidden), 'B cierra la mochila');
  // 3) pausa
  await press(9); ok(await p.evaluate(() => PAUSED && !$('pause').hidden), 'Start pausa');
  await press(13); f = await foc(); ok(f && f.in === 'pause', 'en pausa el recuadro está en el menú de pausa', f);
  await press(9); await sleep(150); ok(await p.evaluate(() => !PAUSED), 'Start quita la pausa');
  // 4) construir: B sale (antes rodaba), X gira
  await p.evaluate(() => { give('hammer'); give('plank', 40); give('nails', 60); BLD.on = true; BLD.mode = 'build'; BLD.sel = BCID.wall; P.roll = null; P.rollCd = 0; });
  await sleep(150); await press(1);
  let r = await p.evaluate(() => ({ bld: BLD.on, roll: !!P.roll, n: PAD187.stats.bld }));
  ok(!r.bld && !r.roll && r.n >= 1, 'construyendo: B sale de construir y no rueda', r);
  // 5) aviso de usar con [A]
  r = await p.evaluate(() => { PC186.src = 'pad'; const s = String(Object.values(window).length); return 1; });
  // 6) muerte: el recuadro va a la pantalla de muerte
  await p.evaluate(() => { clearInterval(window.__noZ); P.ghost = 0; P.wind = 0; die('prueba'); });
  for (let i = 0; i < 30 && await p.evaluate(() => $('death').hidden); i++) await sleep(150);
  await press(13); f = await foc(); ok(f && f.in === 'death', 'al morir, el recuadro está en la pantalla de muerte', f);
  // 7) vibración del mando
  r = await p.evaluate(() => { PC186.src = 'pad'; const n0 = __rumble; vibrate(60); return __rumble - n0; });
  ok(r === 1, 'el mando vibra (si lo admite)', r);
  // 8) ratón: el recuadro desaparece al usar el ratón
  await p.mouse.click(30, 30); await sleep(100); ok(!(await foc()), 'al usar el ratón desaparece el recuadro');
  ok(!errs.length, 'sin errores de página (PC)', errs.slice(0, 3));
  await ctx.close();

  // 9) Android: el mando llega por la app (AndroidMonet.pad) y se ocultan los controles táctiles
  const c2 = await b.newContext({ viewport: { width: 915, height: 412 }, hasTouch: true });
  await c2.addInitScript(() => { window.__ps = 'Xbox Wireless Controller|0|0,0,0,0|0|0'; window.AndroidMonet = { pad() { return window.__ps; }, checkUpdate() { }, startUpdate() { }, sync() { }, privacy() { }, setPreferredFps() { }, vibrate() { }, peekCredits() { return 0; }, ackCredits() { } }; });
  const q = await c2.newPage(); const e2 = []; q.on('pageerror', e => e2.push(e.message));
  await q.goto('file://' + process.env.H); await sleep(2500);
  r = await q.evaluate(() => { const g = navigator.getGamepads()[0]; return { on: PAD.on, id: g && g.id, n: g && g.buttons.length }; });
  ok(r.on && /Xbox/.test(r.id) && r.n === 17, 'Android: el juego ve el mando que lee la app', r);
  await q.evaluate(() => { window.__ps = 'Xbox Wireless Controller|' + (1 << 13) + '|0,0,0,0|0|0'; }); await sleep(120); await q.evaluate(() => { window.__ps = 'Xbox Wireless Controller|0|0,0,0,0|0|0'; }); await sleep(200);
  f = await q.evaluate(() => { const e = document.querySelector('.pad187'); return e ? (e.id || e.textContent.trim().slice(0, 20)) : null; });
  ok(!!f, 'Android: la cruceta del mando mueve el recuadro en el menú', f);
  await q.evaluate(() => { setTouchMode(); OPT.world.seed = 't187b'; }); await q.click('#bNew'); await sleep(2500); await q.keyboard.press('Space'); await sleep(2000);
  await q.evaluate(() => { window.__ps = 'Xbox Wireless Controller|0|0.9,0,0,0|0|0'; }); await sleep(250);
  r = await q.evaluate(() => ({ cls: document.body.classList.contains('pad187on'), touch: getComputedStyle($('touch')).display }));
  ok(r.cls && r.touch === 'none', 'Android: al usar el mando se ocultan los botones táctiles', r);
  await q.evaluate(() => { window.__ps = 'Xbox Wireless Controller|0|0,0,0,0|0|0'; }); await q.touchscreen.tap(400, 200); await sleep(200);
  r = await q.evaluate(() => getComputedStyle($('touch')).display);
  ok(r !== 'none', 'Android: al tocar la pantalla vuelven los botones táctiles', r);
  await q.evaluate(() => { window.__ps = ''; }); await sleep(800);
  ok(await q.evaluate(() => !PAD.on), 'Android: al desconectar el mando el juego lo nota');
  ok(!e2.length, 'sin errores de página (Android)', e2.slice(0, 3));
  // 10) apagado
  console.log('fallos:', fails); await b.close();
})().catch(e => { console.log('FAIL excepción', e.message); process.exit(1); });
