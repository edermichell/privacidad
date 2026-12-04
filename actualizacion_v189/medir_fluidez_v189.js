const { newTake } = require('./lib');
(async () => {
  const T = await newTake({ html: process.env.H, seed: 'pf189', w: 915, h: 412, dsf: 2.6, rt: true, hideUI: [] });
  const ev = (f, a) => T.ev(f, a);
  await ev(() => { const c = nearestCross(P.x, P.y); tp(c[0], c[1]); P.ghost = 1e9; GRAB.off = true; setInterval(() => { P.hp = 100; keepAlive(); }, 300); GT.min = 13 * 60; GT.rain = 0; GT.rainTarget = 0; GT.rainT = 99999;
    spawnRing(45, 3, 12); P.eq = give('katana'); setInterval(() => { P.atkCd = 0; tryAttack(); if (Z.filter(z => z.st !== 'dead').length < 35) spawnRing(6, 5, 12); }, 400);
    window.__f = []; let last = performance.now(); const loop = () => { const n = performance.now(); __f.push(n - last); last = n; requestAnimationFrame(loop); }; requestAnimationFrame(loop);
    window.__r = { ms: 0, n: 0 }; const _r = render; render = function () { const t = performance.now(); const x = _r.apply(this, arguments); __r.ms += performance.now() - t; __r.n++; return x; }; });
  await T.run(3000);
  const cdp = await T.page.context().newCDPSession(T.page); await cdp.send('Emulation.setCPUThrottlingRate', { rate: +(process.env.RATE || 4) });
  const res = { on: [], off: [] };
  for (let i = 0; i < 12; i++) { const off = i % 2 === 1; await ev(o => { SPR189.off = o; HC2.clear(); }, off); await T.run(1200); await ev(() => { __f.length = 0; __r.ms = 0; __r.n = 0; }); await T.run(2500);
    res[off ? 'off' : 'on'].push(await ev(() => { const a = __f.slice().sort((x, y) => x - y); return [1000 / (a.reduce((s, x) => s + x, 0) / a.length), __r.ms / Math.max(1, __r.n)]; })); }
  const med = (a, k) => { const v = a.map(x => x[k]).sort((p, q) => p - q); return +v[v.length >> 1].toFixed(2); };
  console.log(JSON.stringify({ fps: { recortado: med(res.on, 0), completo: med(res.off, 0) }, render_ms: { recortado: med(res.on, 1), completo: med(res.off, 1) } }));
  await T.close();
})();
