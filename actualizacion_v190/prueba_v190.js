// Pruebas v19.0: ropa de las personas al cargar, compañero que vuelve, desgaste y repuesto de armas, logros, iconos de construir
const { newTake } = require('./lib');
let fails = 0; const ok = (c, m, x) => { console.log((c ? 'OK   ' : 'FAIL ') + m + (x !== undefined ? ' ' + JSON.stringify(x) : '')); if (!c) fails++; };
(async () => {
  const T = await newTake({ html: process.env.H, seed: 't190', w: 915, h: 412, dsf: 1, invuln: true, hideUI: [] });
  const errs = []; T.page.on('pageerror', e => errs.push(e.message));
  const ev = (f, a) => T.ev(f, a);
  await ev(() => { GRAB.off = true; const c = nearestCross(P.x, P.y); tp(c[0], c[1]); clearZ(); });
  // 1) ropa de las personas tras guardar y cargar
  const look = n => [n.head || null, n.jacket || null, n.boots || null, n.glove || null].join('|');
  const A = await ev(() => { const out = {}; const mk = (nm, h, j, b, g) => { const n = mkNpc('survivor', P.x + 2, P.y + 1, {}); n.name = nm; n.head = h; n.jacket = j; if (b) n.boots = b; else delete n.boots; if (g) n.glove = g; else delete n.glove; n.fac = 'friend'; NPCS.push(n); };
    mk('Sin190', null, null, null, null); mk('Gorra190', '#2a3a5a', null, null, null); mk('Todo190', '#6a3a2a', '#44546a', '#3a2a1e', '#2a2a2a'); mk('Botas190', null, null, '#5a4a30', null);
    for (const n of NPCS) if (/190$/.test(n.name)) out[n.name] = [n.head || null, n.jacket || null, n.boots || null, n.glove || null].join('|'); saveGame(); return out; });
  let difs = 0; const B = [];
  for (let k = 0; k < 6; k++) {   // varias cargas: la ropa al azar de mkNpc saldría en alguna
    const p2 = await T.page.context().newPage(); p2.on('pageerror', e => errs.push('P2 ' + e.message)); await p2.clock.install({ time: 0 }); await p2.goto(T.page.url()); await p2.clock.runFor(1200);
    const b = await p2.evaluate(() => { loadGame(); const out = {}; for (const n of NPCS) if (/190$/.test(n.name)) out[n.name] = [n.head || null, n.jacket || null, n.boots || null, n.glove || null].join('|'); return out; });
    for (const nm in A) if (A[nm] !== b[nm]) difs++; B.push(b); await p2.close();
  }
  ok(Object.keys(B[0]).length === 4 && difs === 0, 'al cargar (6 veces) las personas llevan la misma ropa que al guardar', { antes: A, despues: B[0], difs });
  // 2) compañero que vuelve
  let r = await ev(() => { const o = { type: 'survivor', fac: 'friend', name: 'Vuelve190', hp: 70, maxhp: 70, skin: '#b98255', hair: '#111111', shirt: '#4a6a8a', pants: '#3a4a6a', pitch: 1.1, hs: 1, sc: 1 }; let bad = 0, n = 0; const R = Math.random;
    for (let k = 0; k < 20; k++) { Math.random = () => .5; try { cmpReturn({ o: Object.assign({}, o), day: 1 }); } finally { Math.random = R; } const q = NPCS.filter(x => x.name === 'Vuelve190').pop(); if (q) { n++; if (q.head || q.jacket || q.boots || q.glove) bad++; NPCS.splice(NPCS.indexOf(q), 1); } }
    return { n, bad }; });
  ok(r.n === 20 && r.bad === 0, 'un compañero que vuelve de buscar suministros no trae ropa nueva', r);
  // 3) aviso de desgaste
  r = await ev(() => { window.__s = []; const _s = say; say = function (m, t) { __s.push([m, t]); return _s.apply(this, arguments); }; P.inv.length = 0; P.eq = null; const m = give('machete'); m.c = 15; P.eq = m; return 1; });
  await T.run(700); r = await ev(() => ({ s: __s.filter(x => /punto de romperse/.test(x[0])).length, low: $('wpn').classList.contains('low190') }));
  ok(r.s === 0 && !r.low, 'al 21 % todavía no avisa', r);
  await ev(() => { P.eq.c = 14; }); await T.run(700); await T.run(700);
  r = await ev(() => ({ s: __s.filter(x => /punto de romperse/.test(x[0])), low: $('wpn').classList.contains('low190'), col: getComputedStyle($('wpn')).color }));
  ok(r.s.length === 1 && r.s[0][1] === 'bad' && r.low, 'al 20 % avisa UNA vez y el nombre del arma se pone rojo', r);
  await ev(() => { P.eq.c = 40; }); await T.run(600); await ev(() => { P.eq.c = 10; }); await T.run(600);
  r = await ev(() => __s.filter(x => /punto de romperse/.test(x[0])).length);
  ok(r === 2, 'si la reparas y vuelve a gastarse, vuelve a avisar', r);
  // 4) se rompe en pelea -> saca la mejor de repuesto (cuerpo a cuerpo)
  r = await ev(() => { P.inv.length = 0; P.eq = null; const b = give('bat'), k = give('knife'), pi = give('pistol'); pi.a = 12; give('ammo9', 20); const m = give('machete'); m.c = 1; P.eq = m;
    for (let i = 0; i < 4; i++) { const z = mkZombie(P.x + Math.cos(P.dir) * .8, P.y + Math.sin(P.dir) * .8, 'brute'); z.hp = z.mhp = 1e6; z.st = 'idle'; z.spd = 0; Z.push(z); } return 1; });
  for (let i = 0; i < 12; i++) { await ev(() => { window.__R = Math.random; Math.random = () => .01; P.atkCd = 0; P.end = 100; tryAttack(); }); await T.run(500); const gone = await ev(() => { Math.random = __R; return !P.inv.some(x => x.id === 'machete'); }); if (gone) break; }
  await T.run(600);
  r = await ev(() => ({ rota: !P.inv.some(x => x.id === 'machete'), eq: P.eq && P.eq.id, msg: __s.filter(x => /Sacas tu/.test(x[0])).map(x => x[0]) }));
  ok(r.rota && r.eq === 'bat' && r.msg.length === 1, 'al romperse el machete sacas el bate (la mejor cuerpo a cuerpo), no la pistola', r);
  // 5) arma de fuego rota -> otra de fuego con munición
  r = await ev(() => { P.inv.length = 0; P.eq = null; give('bat'); const rv = give('revolver'); rv.a = 0; give('ammo38', 6); const p = give('pistol'); P.eq = p; return 1; });
  await T.run(400); await ev(() => { P.eq.c = 0; removeItem(P.eq, 1); }); await T.run(600);
  r = await ev(() => P.eq && P.eq.id); ok(r === 'revolver', 'si se rompe la pistola sacas el revólver (tienes balas para él)', r);
  // 6) soltar o guardar el arma NO saca otra
  r = await ev(() => { P.inv.length = 0; P.eq = null; give('bat'); const m = give('machete'); P.eq = m; return 1; });
  await T.run(400); await ev(() => { dropItem(P.eq); }); await T.run(600);
  r = await ev(() => P.eq && P.eq.id); ok(!r, 'si sueltas el arma (sin romperse) no se equipa otra sola', r);
  await ev(() => { const m = P.inv.find(x => x.id === 'bat'); P.eq = m; }); await T.run(400); await ev(() => { equip(P.eq); }); await T.run(600);
  r = await ev(() => P.eq && P.eq.id); ok(!r, 'si guardas el arma a propósito (puños) no se equipa otra sola', r);
  // 7) logros: esperan a que cierres la ventana
  await T.run(5000); await ev(() => { ACHQ.length = 0; }); await T.run(4500);
  await ev(() => { window.__AL = []; const _a = achNext; achNext = function () { __AL.push([Math.round(performance.now()), anyPanel(), UI188.fight, achBusy, ACHQ.length]); return _a.apply(this, arguments); }; });
  await ev(() => { clearZ(); UI.toggleInv(); const a = { id: 'p190', n: 'Prueba 190', d: 'Logro de prueba' }; ACHQ.push(a); achNext(); }); await T.run(1500);
  r = await ev(() => ({ vis: !$('achtoast').hidden, q: ACHQ.length })); ok(!r.vis && r.q === 1, 'con la mochila abierta el logro espera', r);
  await ev(() => UI.closeAll()); await T.run(3000);
  r = await ev(() => ({ vis: !$('achtoast').hidden, txt: $('achtoast').textContent, busy: achBusy, q: ACHQ.map(a => a.n), held: ACH190.held, f: UI188.fight, u: UI188.held, panel: anyPanel(), PAUSED, act: !!P.act, sleep: P.sleep, AL: __AL })); ok(r.vis && /Prueba 190/.test(r.txt), 'al cerrar la mochila sale el logro', r);
  r = await ev(() => ({ b: getComputedStyle($('achtoast').querySelector('b')).fontSize, s: getComputedStyle($('achtoast').querySelector('span')).fontSize }));
  ok(r.b === '16px' && r.s === '12px', 'en pantalla baja el logro es más pequeño', r);
  await T.run(4500);
  // 8) iconos de construir recortados
  r = await ev(async () => { const out = {}; for (const id of ['fence', 'bag', 'bench', 'wall', 'bed']) { const c = BCID[id]; if (!c) continue; const u = pieceURL(c); const im = new Image(); im.src = u; await im.decode(); const k = document.createElement('canvas'); k.width = im.width; k.height = im.height; const g = k.getContext('2d'); g.drawImage(im, 0, 0); const d = g.getImageData(0, 0, k.width, k.height).data; let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1; for (let y = 0; y < k.height; y++) for (let x = 0; x < k.width; x++) if (d[(y * k.width + x) * 4 + 3] > 8) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } out[id] = +(Math.max((x1 - x0 + 1) / k.width, (y1 - y0 + 1) / k.height)).toFixed(2); } return out; });
  ok(Object.values(r).length === 5 && Object.values(r).every(v => v >= .85), 'los iconos de construir llenan su cuadro (valla, saco, banca, pared, cama)', r);
  await ev(() => { give('hammer'); UI.toggleBuild(); }); await T.run(800); await T.page.screenshot({ path: (process.env.OUT || '.') + '/construir190.png' }); await ev(() => UI.closeAll());
  ok(errs.length === 0, 'sin errores de página', errs.slice(0, 4));
  console.log(fails ? 'FALLAN ' + fails : 'TODO OK'); await T.close(); process.exit(fails ? 1 : 0);
})();
