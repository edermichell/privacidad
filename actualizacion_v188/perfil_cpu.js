// Perfil de CPU en una escena exigente (móvil, CPU x4): qué funciones gastan más
const { newTake } = require('./lib'); const fs = require('fs');
(async () => {
  const T = await newTake({ html: process.env.H, seed: 'prof188', w: 915, h: 412, dsf: 2.6, rt: true, hideUI: [] });
  const ev = (f, a) => T.ev(f, a);
  await ev(sc => { const c = nearestCross(P.x, P.y); tp(c[0], c[1]); P.ghost = 1e9; if (typeof GRAB !== 'undefined') GRAB.off = true; setInterval(() => { P.hp = 100; keepAlive(); }, 300);
    if (sc === 'noche') { GT.min = 22.5 * 60; GT.rain = .7; GT.rainTarget = .7; GT.rainT = 99999; give('flash'); P.light = true; } else { GT.min = 13 * 60; GT.rain = 0; GT.rainTarget = 0; GT.rainT = 99999; }
    spawnRing(45, 3, 12); P.eq = give('katana');
    window.__fr = []; let last = performance.now(); const loop = () => { const n = performance.now(); __fr.push(n - last); last = n; requestAnimationFrame(loop); }; requestAnimationFrame(loop);
    setInterval(() => { P.atkCd = 0; tryAttack(); if (Z.filter(z => z.st !== 'dead').length < 30) spawnRing(6, 5, 12); }, 400); }, process.env.SC || 'noche');
  await T.run(2500);
  const cdp = await T.page.context().newCDPSession(T.page); await cdp.send('Emulation.setCPUThrottlingRate', { rate: +(process.env.RATE || 4) });
  await T.run(1500); await ev(() => { __fr.length = 0; });
  await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 200 }); await cdp.send('Profiler.start');
  await T.run(8000);
  const { profile } = await cdp.send('Profiler.stop');
  const fr = await ev(() => { const a = __fr.slice().sort((x, y) => x - y); const q = k => +a[Math.floor(a.length * k)].toFixed(1); return { n: a.length, fps: +(1000 / (a.reduce((s, x) => s + x, 0) / a.length)).toFixed(1), p50: q(.5), p90: q(.9), p99: q(.99), largos: a.filter(x => x > 50).length }; });
  // tiempo propio por función
  const dt = {}; const tot = profile.timeDeltas.reduce((s, x) => s + x, 0);
  const byId = new Map(profile.nodes.map(n => [n.id, n])); const cnt = new Map();
  for (const s of profile.samples) cnt.set(s, (cnt.get(s) || 0) + 1);
  const self = {}; for (const [id, c] of cnt) { const n = byId.get(id), cf = n.callFrame, k = (cf.functionName || '(anónima)') + ':' + (cf.lineNumber + 1); self[k] = (self[k] || 0) + c; }
  const N = profile.samples.length; const top = Object.entries(self).sort((a, b) => b[1] - a[1]).slice(0, 28).map(([k, c]) => [k, +(c / N * 100).toFixed(1)]);
  console.log(JSON.stringify({ escena: process.env.SC || 'noche', fr }, null, 0)); for (const [k, v] of top) console.log(String(v).padStart(5) + '%  ' + k);
  const par = new Map(); for (const n of profile.nodes) for (const c of (n.children || [])) par.set(c, n.id);
  for (const want of ['getContext', 'getImageData', 'get memory', 'createGain', 'humanSprite']) {
    const agg = {}; for (const [id, c] of cnt) { const n = byId.get(id); if (n.callFrame.functionName !== want) continue; let q = par.get(id), path = []; for (let d = 0; d < 3 && q; d++) { const m = byId.get(q); path.push((m.callFrame.functionName || 'anon') + ':' + (m.callFrame.lineNumber + 1)); q = par.get(q); } const k = path.join(' < '); agg[k] = (agg[k] || 0) + c; }
    console.log('== ' + want); for (const [k, v] of Object.entries(agg).sort((a, b) => b[1] - a[1]).slice(0, 4)) console.log('   ' + (v / N * 100).toFixed(2) + '%  ' + k);
  }
  await T.close();
})();
