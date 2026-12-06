// Ida y vuelta del guardado: juega (bot), guarda, carga en otra página y vuelve a guardar; compara
const { newTake } = require('./lib'); const fs = require('fs');
(async () => {
  const T = await newTake({ html: process.env.H, seed: process.env.SEED || 'sv190', w: 915, h: 412, dsf: 1, invuln: true, hideUI: [] });
  const errs = []; T.page.on('pageerror', e => errs.push(e.message));
  const ev = (f, a) => T.ev(f, a);
  for (let step = 0; step < +(process.env.STEPS || 600); step++) {
    await ev(k => { const r = Math.random(); keepAlive(); P.ghost = 1e9; joy.active = true; joy.x = Math.cos(k * .37); joy.y = Math.sin(k * .53); readKeys();
      try { if (r < .25) { P.atkCd = 0; tryAttack(); } else if (r < .45) doInteract(); else if (r < .47) { const z = mkZombie(P.x + 1.2, P.y + .4); z.st = 'chase'; Z.push(z); } else if (r < .48) GT.min += 120; else if (r < .50) { const b = buildings[(k * 7) % buildings.length]; if (b) { P.x = b.x + 1.5; P.y = b.y + 1.5; } } } catch (e) { } }, step);
    await T.run(60);
  }
  await ev(() => { joy.active = false; joy.x = joy.y = 0; readKeys(); });
  const s1 = await ev(() => { saveGame(); return localStorage.getItem(SAVEKEY); });
  // nueva página, mismo almacenamiento
  const p2 = await T.page.context().newPage(); p2.on('pageerror', e => errs.push('P2 ' + e.message));
  await p2.clock.install({ time: 0 }); await p2.goto(T.page.url()); await p2.clock.runFor(1500);
  const ok = await p2.evaluate(() => { const r = loadGame(); return r; });
  await p2.evaluate(() => { try { enterGame && 0; } catch (e) { } });
  const s2 = await p2.evaluate(() => JSON.stringify(buildSave()));
  fs.writeFileSync('s1.json', s1); fs.writeFileSync('s2.json', s2);
  const a = JSON.parse(s1), b = JSON.parse(s2);
  const diffs = []; const cmp = (x, y, p) => { if (diffs.length > 60) return; if (typeof x !== typeof y || Array.isArray(x) !== Array.isArray(y)) { diffs.push(p + ' tipo ' + JSON.stringify(x).slice(0, 80) + ' → ' + JSON.stringify(y).slice(0, 80)); return; }
    if (x && typeof x === 'object') { const ks = new Set([...Object.keys(x), ...Object.keys(y || {})]); for (const k of ks) { if (!(k in x)) diffs.push(p + '.' + k + ' NUEVO ' + JSON.stringify(y[k]).slice(0, 80)); else if (!y || !(k in y)) diffs.push(p + '.' + k + ' PERDIDO ' + JSON.stringify(x[k]).slice(0, 80)); else cmp(x[k], y[k], p + '.' + k); } return; }
    if (typeof x === 'number' && Math.abs(x - y) < 1e-6) return; if (x !== y) diffs.push(p + ' ' + JSON.stringify(x).slice(0, 60) + ' → ' + JSON.stringify(y).slice(0, 60)); };
  cmp(a, b, 'S');
  console.log('load', ok, 'bytes', s1.length, s2.length, 'errores', errs.slice(0, 5));
  console.log(diffs.join('\n') || 'IGUALES');
  await T.close();
})();
