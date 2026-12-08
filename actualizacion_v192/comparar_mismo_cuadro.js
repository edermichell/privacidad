const { newTake } = require('./lib');
(async () => {
  const T = await newTake({ html: process.env.H, seed: 'cmp192', w: 915, h: 412, dsf: 2, invuln: true });
  await T.ev(() => { GRAB.off = true; P.ghost = 1e9; const c = nearestCross(P.x, P.y); tp(c[0] + 2, c[1] + 2); clearZ(); GT.rainT = 99999; });
  const out = [];
  for (const [n, h, rain, fog] of [['dia', 13, 0, 0], ['atardecer', 19.3, 0, 0], ['amanecer_lluvia', 6.4, .45, 0], ['noche', 23, 0, 0], ['niebla', 7, 0, .8]]) {
    await T.ev(([h, rain, fog]) => { GT.min = Math.floor(GT.min / 1440) * 1440 + Math.round(h * 60); GT.rain = rain; GT.rainTarget = rain; EV.fog = fog; EV.fogTarget = fog; }, [h, rain, fog]);
    await T.run(1500);
    const r = await T.ev(() => {
      const cv = document.querySelector('canvas'); const g = cv.getContext('2d');
      const shot = off => { FV192.off = off; if (typeof RAIN192 !== 'undefined') RAIN192.off = true; let s = 777; Math.random = () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; }; texts.length = 0; render(0); return g.getImageData(0, 0, cv.width, cv.height).data; };
      const a = shot(true), b = shot(false), a2 = shot(true); FV192.off = false;
      let sum = 0, mx = 0, big = 0, noise = 0; const W = cv.width;
      const reg = { L: [0, 0], C: [0, 0], R: [0, 0] };
      for (let i = 0; i < a.length; i += 4) { const d = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2])); const dn = Math.max(Math.abs(a[i] - a2[i]), Math.abs(a[i + 1] - a2[i + 1]), Math.abs(a[i + 2] - a2[i + 2])); noise += dn; sum += d; if (d > mx) mx = d; if (d > 3) big++; const x = (i / 4) % W, k = x < W * .15 ? 'L' : x > W * .85 ? 'R' : 'C'; reg[k][0] += (b[i] + b[i + 1] + b[i + 2]) - (a[i] + a[i + 1] + a[i + 2]); reg[k][1] += 3; }
      window.__d = [a, b]; const n = a.length / 4; return { mean: +(sum / n).toFixed(2), max: mx, pctOver3: +(100 * big / n).toFixed(2), noise: +(noise / n).toFixed(2), shiftL: +(reg.L[0] / reg.L[1]).toFixed(2), shiftC: +(reg.C[0] / reg.C[1]).toFixed(2), shiftR: +(reg.R[0] / reg.R[1]).toFixed(2), cw: CW, ch: CH, w: cv.width };
    });
    out.push([n, r]); if (n === 'atardecer') { const png = await T.ev(() => { const [a, b] = window.__d, cv = document.querySelector('canvas'), c = document.createElement('canvas'); c.width = cv.width; c.height = cv.height * 3; const g = c.getContext('2d'); const ia = new ImageData(new Uint8ClampedArray(a), cv.width), ib = new ImageData(new Uint8ClampedArray(b), cv.width); g.putImageData(ia, 0, 0); g.putImageData(ib, 0, cv.height); const d = new Uint8ClampedArray(a.length); for (let i = 0; i < a.length; i += 4) { d[i] = Math.abs(a[i] - b[i]) * 16; d[i + 1] = Math.abs(a[i + 1] - b[i + 1]) * 16; d[i + 2] = Math.abs(a[i + 2] - b[i + 2]) * 16; d[i + 3] = 255; } g.putImageData(new ImageData(d, cv.width), 0, cv.height * 2); return c.toDataURL(); }); require('fs').writeFileSync(process.env.OUTP, Buffer.from(png.split(',')[1], 'base64')); }
  }
  for (const o of out) console.log(o[0], JSON.stringify(o[1]));
  await T.close();
})();
