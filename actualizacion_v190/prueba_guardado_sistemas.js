// Guardado de todos los sistemas: construye, siembra, trampas, generador, base, perro, auto, mueble, compañero; guarda/carga/compara
const { newTake } = require('./lib'); const fs = require('fs');
(async () => {
  const T = await newTake({ html: process.env.H, seed: process.env.SEED || 'ss190', w: 915, h: 412, dsf: 1, invuln: true, hideUI: [] });
  const errs = []; T.page.on('pageerror', e => errs.push(e.message));
  const ev = (f, a) => T.ev(f, a); const log = [];
  await ev(() => { GRAB.off = true; window.__L = []; window.L = m => __L.push(m);
    // claro de pasto 9x9 cerca
    let best = null; for (let r = 3; r < 200 && !best; r += 2) for (let a = 0; a < 48 && !best; a++) { const cx = Math.floor(P.x + Math.cos(a / 48 * 6.28) * r), cy = Math.floor(P.y + Math.sin(a / 48 * 6.28) * r); let ok = true; for (let y = -3; y <= 3 && ok; y++) for (let x = -3; x <= 3; x++) { const tx = cx + x, ty = cy + y; if (!inb(tx, ty) || tb[idx(tx, ty)] || solidTile(tx, ty) || to[idx(tx, ty)] !== O_NONE || tg[idx(tx, ty)] !== G_GRASS) { ok = false; break; } } if (ok) best = [cx + .5, cy + .5]; }
    L('claro ' + best); tp(best[0], best[1]); clearZ();
    give('hammer'); give('plank', 60); give('nails', 80); give('sheet', 10); try { give('screws', 20); } catch (e) { } });
  // construir piezas, una por dirección
  const pieces = [['fence', 0], ['wall', 1.57], ['crate', 3.14], ['bed', 4.71]];
  for (const [id, d] of pieces) {
    const r = await ev(([id, d]) => { P.dir = d; bldSelect(id); bldUpdate(); const ok = BLD.ok, why = BLD.why; bldConfirm(); return { id, ok, why, act: !!P.act }; }, [id, d]); log.push(r); await T.run(9000);
    await ev(() => { bldCancel && bldCancel(); });
  }
  await ev(() => { P.x += 0; });
  // siembra y objetos de base (otra zona del claro)
  const r2 = await ev(() => { const out = {}; const t0 = [P.x, P.y];
    const at = (dx, dy, dir) => { P.x = t0[0] + dx; P.y = t0[1] + dy; P.dir = dir; };
    try { at(2, 2, 0); const s = give('seeds'); plantSeed(s); out.plots = plots.length; } catch (e) { out.e1 = e.message; }
    try { at(2, -2, 0); const s = give('seedcarrot'); plantSeed(s); out.plots2 = plots.length; } catch (e) { out.e2 = e.message; }
    try { at(-2, 2, 0); const t = give('trap'); trPlace(t); out.traps = TRAPS.length; } catch (e) { out.e3 = e.message; }
    try { at(-2, -2, 0); const g = give('gen'); genPlace(g); out.gens = gens.length; } catch (e) { out.e4 = e.message; }
    try { at(3, 0, 1.57); const k = give('kit_scare'); basePlace(k); out.base = BASE.length; } catch (e) { out.e5 = e.message; }
    try { at(-3, 0, 1.57); const k = give('calarm'); caPlace(k); out.cans = CANS.length; } catch (e) { out.e6 = e.message; }
    P.x = t0[0]; P.y = t0[1]; return out; });
  log.push(r2); await T.run(12000);
  // perro adoptado, auto, mueble y compañero
  const r3 = await ev(() => { const out = {};
    try { evSpawnDog(); const d = EV.dog; if (d) { d.x = P.x + 1; d.y = P.y; give('bread'); dogFeed(); d.nm = 'Rocco'; dogBond(d, 30); out.dog = d.st + '/' + d.bond; } } catch (e) { out.e7 = e.message; }
    try { const c = cars.filter(q => !q.dead && q.fuel > 0).sort((a, b) => Math.hypot(a.x - P.x, a.y - P.y) - Math.hypot(b.x - P.x, b.y - P.y))[0]; c.hp = 37; c.fuel = 11.5; out.car = [c.x, c.y, c.fuel]; window.__car = cars.indexOf(c); } catch (e) { out.e8 = e.message; }
    try { const ci = containers.findIndex(c => c && Math.hypot(c.x + .5 - P.x, c.y + .5 - P.y) < 60 && c.items); const c = containers[ci]; c.items.push(mkItem('katana', 1)); out.cont = ci; window.__ci = ci; } catch (e) { out.e9 = e.message; }
    try { const n = mkNpc('survivor', P.x + 1.5, P.y + .5, {}); n.fac = 'friend'; n.follow = true; n.st = 'follow'; n.ord = 'follow'; n.name = 'Tito'; n.head = null; n.jacket = null; n.boots = undefined; n.glove = undefined; NPCS.push(n); out.npc = 'Tito'; } catch (e) { out.e10 = e.message; }
    return out; });
  log.push(r3); await T.run(3000);
  const sig = () => ({ min: Math.floor(GT.min), P: [Math.round(P.x * 10), Math.round(P.y * 10), P.inv.length], plots: plots.map(p => p.crop || p.c || p.k).join(','), traps: TRAPS.length, gens: gens.length, base: BASE.map(b => b.k).join(','), cans: CANS.length, dog: EV.dog ? [EV.dog.st, EV.dog.nm, EV.dog.bond] : null,
    car: window.__car >= 0 && cars[window.__car] ? [Math.round(cars[__car].hp), +cars[__car].fuel.toFixed(1)] : null, cont: window.__ci >= 0 ? containers[__ci].items.map(i => i.id).join(',') : null,
    tito: (NPCS.find(n => n.name === 'Tito') || {}).follow, titoLook: (() => { const n = NPCS.find(n => n.name === 'Tito'); return n ? [n.head, n.jacket, n.boots, n.glove].join('|') : null; })(), bld: BLD.list.length, npcs: NPCS.filter(n => n.st !== 'dead').length,
    look: NPCS.filter(n => n.st !== 'dead' && n.cl === undefined).map(n => n.name + ':' + [n.head, n.jacket, n.boots, n.glove].join('|')).sort().join(' ; ') });
  await ev(() => { joy.active = false; readKeys(); });
  const A = await ev(`(${sig})()`); const s1 = await ev(() => { saveGame(); return localStorage.getItem(SAVEKEY); });
  const p2 = await T.page.context().newPage(); p2.on('pageerror', e => errs.push('P2 ' + e.message));
  await p2.clock.install({ time: 0 }); await p2.goto(T.page.url()); await p2.clock.runFor(1500);
  const lo = await p2.evaluate(c => { window.__car = c[0]; window.__ci = c[1]; return loadGame(); }, await ev(() => [window.__car, window.__ci]));
  const B = await p2.evaluate(`(${sig})()`);
  console.log('acciones', JSON.stringify(log)); console.log('L', JSON.stringify(await ev(() => __L)));
  console.log('carga', lo, 'errores', errs.slice(0, 5));
  for (const k of Object.keys(A)) { const a = JSON.stringify(A[k]), b = JSON.stringify(B[k]); console.log((a === b ? 'IGUAL ' : 'DISTINTO ') + k + ' ' + a.slice(0, 300) + (a === b ? '' : ' → ' + b.slice(0, 300))); }
  await T.close();
})();
