// Pruebas v18.8: pantalla despejada en combate, máx. 2 avisos en móvil, logros tras la pelea, paneles de fabricar
const { newTake } = require('./lib');
let fails = 0; const ok = (c, m, x) => { console.log((c ? 'OK   ' : 'FAIL ') + m + (x !== undefined ? ' ' + JSON.stringify(x) : '')); if (!c) fails++; };
(async () => {
  const T = await newTake({ html: process.env.H, seed: 't188', w: 915, h: 412, dsf: 1, rt: true, hideUI: [] });
  const errs = []; T.page.on('pageerror', e => errs.push(e.message));
  const ev = (f, a) => T.ev(f, a), run = ms => T.run(ms);
  await ev(() => { clearZ(); const c = nearestCross(P.x, P.y); tp(c[0], c[1]); P.ghost = 1e9; GRAB.off = true; setInterval(() => { keepAlive(); }, 200); });
  // tutorial visible para comprobar que se reduce
  await ev(() => { try { $('tut').hidden = false; $('tutD').textContent = 'Texto del tutorial'; } catch (e) { } });
  let r = await ev(() => ({ fight: UI188.fight, d: getComputedStyle($('tutD')).display }));
  ok(!r.fight && r.d !== 'none', 'sin peligro: tutorial completo', r);
  // 1) combate
  await ev(() => { const z = mkZombie(P.x + 2.5, P.y, 'walker'); z.st = 'chase'; z.seen = 99; z.spd = 0; Z.push(z); window.__z = z; say('Consejo de prueba', 'tip'); say('¡Te sangra la pierna!', 'bad'); });
  await run(500);
  r = await ev(() => { const ts = [...$('toasts').children]; return { fight: UI188.fight, cls: document.body.classList.contains('ui188fight'), tutD: getComputedStyle($('tutD')).display, tutX: getComputedStyle($('tutX')).display, tipO: +getComputedStyle(ts.find(t => /Consejo/.test(t.textContent))).opacity, badO: +getComputedStyle(ts.find(t => /sangra/.test(t.textContent))).opacity }; });
  ok(r.fight && r.cls && r.tutD === 'none' && r.tutX === 'none', 'un zombi te persigue: el tutorial se reduce a su título', r);
  ok(r.tipO < .7 && r.badO > .9, 'los avisos normales se atenúan; los de peligro no', r);
  // 2) logro durante la pelea: espera
  await ev(() => { achUnlock({ id: 't188_' + Date.now(), n: 'Logro de prueba', d: 'Prueba' }); });
  await run(800);
  r = await ev(() => ({ hidden: $('achtoast').hidden, q: ACHQ.length }));
  ok(r.hidden && r.q >= 1, 'un logro durante la pelea espera (no tapa al personaje)', r);
  // calma
  await ev(() => { Z.length = 0; }); await run(3300);
  r = await ev(() => ({ fight: UI188.fight, tutD: getComputedStyle($('tutD')).display, ach: !$('achtoast').hidden || ACHQ.length === 0 }));
  ok(!r.fight && r.tutD !== 'none', 'al terminar la pelea vuelve el tutorial completo', r);
  ok(r.ach, 'y entonces sale el logro', r);
  // 3) agarrón también cuenta como combate
  await ev(() => { GRAB.off = false; GRAB.cd = 0; window.__ch = ur180Chance; ur180Chance = () => 1; const z = mkZombie(P.x + .7, P.y, 'walker'); z.st = 'idle'; z.spd = 0; Z.push(z); P.ghost = 0; P.roll = null; zombieHit(z); P.ghost = 1e9; z.st = 'idle'; window.__g = !!GRAB.cur; }); await run(300);
  ok(await ev(() => __g && UI188.fight), 'mientras te agarran, también se despeja', await ev(() => ({ g: __g, cur: !!GRAB.cur, f: UI188.fight })));
  await ev(() => { GRAB.cur = null; GRAB.off = true; ur180Chance = __ch; Z.length = 0; }); await run(3000);
  // 4) máximo 2 avisos en pantalla baja
  r = await ev(() => { $('toasts').innerHTML = ''; for (let i = 0; i < 5; i++) say('Aviso ' + i); return { n: $('toasts').children.length, h: innerHeight }; });
  ok(r.n === 2, 'teléfono en horizontal: como mucho 2 avisos a la vez (antes 4)', r);
  // 5) fabricar: nombres sin cortar y pestañas marcadas si no caben
  await ev(() => { UI.closeAll(); UI.toggleCraft(); }); await run(700);
  r = await ev(() => { const sp = document.querySelector('#craft .eqs span'), tb = document.querySelector('#craft .itabs'); return { ws: sp ? getComputedStyle(sp).whiteSpace : 'sin mesas', of: tb ? tb.classList.contains('of188') : null, sobra: tb ? tb.scrollWidth - tb.clientWidth : 0 }; });
  ok(r.ws === 'normal' || r.ws === 'sin mesas', 'Fabricar: los nombres de las mesas no se cortan', r);
  ok(r.sobra <= 4 || r.of === true, 'Fabricar: si las pestañas no caben, se marcan con un degradado', r);
  await ev(() => UI.closeAll());
  // 6) presupuesto de caché sin leer la memoria en cada sprite
  r = await ev(() => { let n = 0; const d = Object.getOwnPropertyDescriptor(Performance.prototype, 'memory'); if (d && d.get) Object.defineProperty(performance, 'memory', { configurable: true, get() { n++; return d.get.call(performance); } }); for (let i = 0; i < 500; i++) spriteCacheBudgetBytes(); delete performance.memory; return n; });
  ok(r <= 1, 'la caché de sprites ya no consulta la memoria en cada sprite nuevo', r);
  // 7) apagado
  await ev(() => { UI188.off = true; const z = mkZombie(P.x + 2, P.y, 'walker'); z.st = 'chase'; z.spd = 0; Z.push(z); }); await run(500);
  ok(await ev(() => !document.body.classList.contains('ui188fight')), 'con UI188.off no cambia nada');
  ok(!errs.length, 'sin errores de página', errs.slice(0, 3));
  console.log('fallos:', fails); await T.close();
})();
