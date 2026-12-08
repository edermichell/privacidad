/* Prueba v19.2: atardecer+neblina en una pasada (mismo color), lluvia en tres capas y salpicaduras */
const { newTake } = require('./lib');
const H = process.env.H; let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('OK  ', m); } else { fail++; console.log('FALLA', m, x === undefined ? '' : JSON.stringify(x)); } };
(async () => {
  const T = await newTake({ html: H, seed: 'cmp192', w: 915, h: 412, dsf: 2, invuln: true, hideUI: [] });
  const errs = []; T.page.on('pageerror', e => errs.push(e.message));
  const ver = await T.ev(() => [UR_BUILD, UR_VERSION]);
  ok(ver[0] === 182 && ver[1] === '19.2', 'versión 19.2 (182)', ver);
  const has = await T.ev(() => typeof FV192 !== 'undefined' && typeof RAIN192 !== 'undefined');
  ok(has, 'existen FV192 y RAIN192');
  await T.ev(() => { GRAB.off = true; P.ghost = 1e9; const c = nearestCross(P.x, P.y); tp(c[0] + 2, c[1] + 2); clearZ(); GT.rainT = 99999; });
  /* misma imagen con y sin la fusión, en el mismo cuadro */
  const cmp = () => T.ev(() => {
    const cv = document.querySelector('canvas'), g = cv.getContext('2d');
    const shot = off => { if (typeof FV192 !== 'undefined') FV192.off = off; if (typeof RAIN192 !== 'undefined') RAIN192.off = true; let s = 777; Math.random = () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; }; texts.length = 0; render(0); return g.getImageData(0, 0, cv.width, cv.height).data; };
    const m0 = typeof FV192 !== 'undefined' ? FV192.stats.merged : 0;
    const a = shot(true), b = shot(false); const m1 = typeof FV192 !== 'undefined' ? FV192.stats.merged : 0;
    if (typeof FV192 !== 'undefined') FV192.off = false; if (typeof RAIN192 !== 'undefined') RAIN192.off = false;
    let mx = 0, sum = 0; for (let i = 0; i < a.length; i += 4) { const d = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2])); sum += d; if (d > mx) mx = d; }
    return { max: mx, mean: +(sum / (a.length / 4)).toFixed(2), merged: m1 - m0 };
  });
  const scene = (h, rain) => T.ev(([h, rain]) => { GT.min = Math.floor(GT.min / 1440) * 1440 + Math.round(h * 60); GT.rain = rain; GT.rainTarget = rain; }, [h, rain]);
  for (const [n, h, rain, merge] of [['atardecer', 19.3, 0, 1], ['amanecer con lluvia', 6.4, .45, 1], ['mediodía', 13, 0, 0], ['noche', 23, 0, 0]]) {
    await scene(h, rain); await T.run(1200);
    const r = await cmp();
    ok(r.max <= 3 && r.mean < 1.5, n + ': mismo color con y sin la fusión (dif. máx ' + r.max + ')', r);
    ok(merge ? r.merged === 1 : r.merged === 0, n + (merge ? ': un solo relleno (fusionado)' : ': sin tono naranja, no hace falta fusionar'), r);
  }
  /* calidad baja: usa el camino original */
  await scene(19.3, 0); await T.run(300);
  const low = await T.ev(() => { if (typeof FV192 === 'undefined') return -1; const was = LOWQ; LOWQ = true; const m0 = FV192.stats.merged; render(0); const m1 = FV192.stats.merged; LOWQ = was; return m1 - m0; });
  ok(low === 0, 'calidad baja: no fusiona (usa el relleno de siempre)', low);
  /* lluvia: tres trazos, gotas repartidas, salpicaduras */
  await scene(15, .8); await T.run(800);
  const rn = await T.ev(() => {
    const st = ctx.stroke, fr = ctx.fillRect, mt = ctx.moveTo; let strokes = 0, moves = 0, inRain = false, splash = 0; const cols = [];
    if (typeof rain192Draw === 'undefined') return {}; const orig = rain192Draw; let called = 0;
    rain192Draw = function () { called++; inRain = true; try { return orig.apply(this, arguments); } finally { inRain = false; } };
    ctx.stroke = function () { if (inRain) { strokes++; cols.push(ctx.strokeStyle); } return st.apply(this, arguments); };
    ctx.moveTo = function () { if (inRain) moves++; return mt.apply(this, arguments); };
    ctx.fillRect = function () { if (inRain) splash++; return fr.apply(this, arguments); };
    render(1 / 60);
    rain192Draw = orig; ctx.stroke = st; ctx.moveTo = mt; ctx.fillRect = fr;
    const fx = typeof PERF !== 'undefined' ? PERF.fxScale : 1, storm = typeof WX !== 'undefined' && WX ? clamp(WX.stI || 0, 0, 1) : 0;
    const n = Math.floor(GT.rain * (LOWQ ? 90 : 170) * fx * (1 + storm * .12));
    return { called, strokes, moves, n, splash, cols };
  });
  ok(rn.called === 1 && rn.strokes === 3, 'lluvia: tres capas (tres trazos)', rn);
  ok(rn.moves === rn.n, 'lluvia: el mismo número de gotas que antes (' + rn.n + ')', rn);
  ok(rn.splash > 0, 'lluvia: hay salpicaduras en el suelo', rn.splash);
  ok(new Set(rn.cols).size === 3, 'lluvia: cada capa con su brillo', rn.cols);
  /* las capas se mueven a distinta velocidad */
  const sp = await T.ev(() => typeof RAIN192 === 'undefined' ? [0, 0, 0] : RAIN192.L.map(l => l.v));
  ok(sp[0] < sp[1] && sp[1] < sp[2], 'lluvia: las gotas cercanas caen más rápido que las lejanas', sp);
  /* RAIN192.off vuelve al dibujo de antes */
  const offR = await T.ev(() => { if (typeof RAIN192 === 'undefined') return -1; RAIN192.off = true; let c = 0; const o = rain192Draw; rain192Draw = function () { c++; return o.apply(this, arguments); }; render(1 / 60); rain192Draw = o; RAIN192.off = false; return c; });
  ok(offR === 0, 'con RAIN192.off se dibuja la lluvia de siempre', offR);
  /* invierno: la nieve sigue igual */
  const snow = await T.ev(() => { if (typeof rain192Draw === 'undefined') return [-1, -1]; const si = seasonIdx; seasonIdx = () => 2; let s = 0, r = 0; const ds = drawSnowfall, rd = rain192Draw; drawSnowfall = function () { s++; return ds.apply(this, arguments); }; rain192Draw = function () { r++; return rd.apply(this, arguments); }; try { render(1 / 60); } finally { drawSnowfall = ds; rain192Draw = rd; seasonIdx = si; } return [s, r]; });
  ok(snow[0] === 1 && snow[1] === 0, 'invierno: nieva (no llueve)', snow);
  /* tormenta y 20 s de juego sin errores */
  await T.ev(() => { try { WX.stI = 1; } catch (e) { } spawnRing(8, 6, 12); });
  await T.run(20000);
  ok(errs.length === 0, 'sin errores en 20 s de tormenta', errs.slice(0, 3));
  console.log('RESULTADO', pass + '/' + (pass + fail));
  await T.close();
})();
