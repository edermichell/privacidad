// Sobredibujado: cuánta superficie (en pantallas completas) pinta cada fase del render por cuadro
const { newTake } = require('./lib');
(async () => {
  const T = await newTake({ html: process.env.H, seed: 'od192', w: 915, h: 412, dsf: 2.6, invuln: true, hideUI: [] });
  const ev = (f, a) => T.ev(f, a);
  await ev(() => { const c = nearestCross(P.x, P.y); tp(c[0], c[1]); P.ghost = 1e9; GRAB.off = true; spawnRing(25, 3, 10); });
  for (const sc of (process.env.SCS || 'dia,noche_lluvia').split(',')) {
    await ev(sc => { GT.rainT = 99999; if (sc === 'atardecer') { GT.min = Math.floor(GT.min / 1440) * 1440 + Math.round(19.3 * 60); GT.rain = 0; GT.rainTarget = 0; P.light = false; } else if (sc === 'dia') { GT.min = Math.floor(GT.min / 1440) * 1440 + 13 * 60; GT.rain = 0; GT.rainTarget = 0; P.light = false; }
      else { GT.min = Math.floor(GT.min / 1440) * 1440 + 23 * 60; GT.rain = .8; GT.rainTarget = .8; give('flash'); P.light = true; fires.push({ x: P.x + 1.5, y: P.y, t: 999, kind: 'camp', f: 0 }); } }, sc);
    await T.run(2500);
    const r = await ev(() => new Promise(res => {
      const A = {}, C = {}, BIG = []; let cur = 'pre'; let n = 0; const S = CW * CH;
      const add = (w, h, x, y) => { const m = ctx.getTransform(); let x0 = m.a * x + m.e, y0 = m.d * y + m.f, x1 = x0 + m.a * w, y1 = y0 + m.d * h; if (x1 < x0) [x0, x1] = [x1, x0]; if (y1 < y0) [y0, y1] = [y1, y0];
        const W_ = ctx.canvas.width, H_ = ctx.canvas.height; x0 = Math.max(0, x0); y0 = Math.max(0, y0); x1 = Math.min(W_, x1); y1 = Math.min(H_, y1); const a = x1 > x0 && y1 > y0 ? (x1 - x0) * (y1 - y0) / (RS * RS) : 0;
        A[cur] = (A[cur] || 0) + a; C[cur] = (C[cur] || 0) + 1; if (n === 30 && a > S * .2) BIG.push([cur, +(a / S).toFixed(2), ctx.globalCompositeOperation, +ctx.globalAlpha.toFixed(2), (new Error().stack.split('\n').slice(2, 5).map(l => (l.trim().split(' ')[1] || '') + ':' + (l.match(/:(\d+):\d+\)?$/) || [])[1]).join(' < '))]); };
      const di = ctx.drawImage, fr = ctx.fillRect, st = ctx.stroke, mk = markRenderStage;
      ctx.drawImage = function (im, a, b, c, d, e, f, h, i) { const n = arguments.length; if (n === 3) add(im.width / (im.hi ? RS : 1), im.height / (im.hi ? RS : 1), a, b); else if (n === 5) add(c, d, a, b); else add(h, i, e, f); return di.apply(this, arguments); };
      ctx.fillRect = function (x, y, w, h) { add(w, h, x, y); return fr.apply(this, arguments); };
      markRenderStage = function (d, name) { const prev = cur; A[name] = (A[name] || 0) + (A.pre || 0); C[name] = (C[name] || 0) + (C.pre || 0); delete A.pre; delete C.pre; cur = 'pre'; return mk.apply(this, arguments); };
      const t0 = performance.now();
      const done = () => { ctx.drawImage = di; ctx.fillRect = fr; markRenderStage = mk; const o = {}; for (const k in A) o[k] = [+(A[k] / S / n).toFixed(2), Math.round(C[k] / n)]; res({ frames: n, CW, CH, porFase: o, big: BIG, total: +(Object.values(A).reduce((s, x) => s + x, 0) / S / n).toFixed(2) }); };
      const loop = () => { n++; if (n < 60) requestAnimationFrame(loop); else done(); }; requestAnimationFrame(loop);
    }));
    console.log(sc, JSON.stringify(r));
  }
  await T.close();
})();
