/* ===================== v19.2: ambiente en una pasada y lluvia con profundidad =====================
   FV192: el tono naranja del atardecer y la neblina eran dos rellenos a pantalla completa seguidos.
   Se combinan en un solo color equivalente (misma mezcla, una pasada menos). La viñeta sigue en su sitio.
   RAIN192: tres capas de gotas (lejos, medio, cerca) con su propia velocidad, largo y brillo. */
const FV192 = { off: false, stats: { merged: 0 } };
function fv192Fill(da, mr, mg, mb, fr, fg, fb, fa) {
  /* naranja (255,110,40) ya multiplicado por la gradación: así el orden nuevo da el mismo color */
  const or = mr, og = 110 * mg / 255, ob = 40 * mb / 255;
  const A = fa + da * (1 - fa); if (A <= 0) return;
  const k1 = da * (1 - fa) / A, k2 = fa / A;
  ctx.fillStyle = 'rgba(' + Math.round(or * k1 + fr * k2) + ',' + Math.round(og * k1 + fg * k2) + ',' + Math.round(ob * k1 + fb * k2) + ',' + A.toFixed(4) + ')';
  ctx.fillRect(0, 0, CW, CH); FV192.stats.merged++;
}
const RAIN192 = { off: false, L: [
  /* reparto, velocidad, largo, brillo, color, inclinación */
  { v: 210, vs: 36, l: 3, lr: 3, ls: 2, c: 'rgba(170,190,228,.26)', w: .65 },
  { v: 290, vs: 48, l: 5, lr: 4, ls: 3, c: 'rgba(190,210,245,.40)', w: 1 },
  { v: 390, vs: 60, l: 8, lr: 3, ls: 2.5, c: 'rgba(214,228,255,.55)', w: 1.25 } ] };
function rain192Draw(n, t, storm, wind) {
  ctx.lineWidth = 1;
  for (let k = 0; k < 3; k++) {
    const L = RAIN192.L[k], sp = L.v + storm * L.vs, sx = 50 + storm * 12;
    ctx.strokeStyle = L.c; ctx.beginPath();
    for (let q = 0; q < n; q++) {
      const m = q % 5, lay = m < 2 ? 0 : m < 4 ? 1 : 2; if (lay !== k) continue;
      const x = ((q * 53.7 + t * sx * L.w + Math.sin(t * .8 + q * 1.7) * 1.4) % CW + CW) % CW;
      const y = ((q * 91.3 + t * sp) % CH + CH) % CH;
      const len = L.l + (q % L.lr) + storm * L.ls, dx = wind * L.w * len / 18;
      ctx.moveTo(Math.round(x), Math.round(y)); ctx.lineTo(Math.round(x - dx), Math.round(y + len));
    }
    ctx.stroke();
  }
  /* salpicaduras: cada una dura medio ciclo, se abre en dos gotitas y se apaga; posición nueva en cada ciclo */
  if (LOWQ || RAIN192.noSplash) return;
  const m = Math.floor(n * .2), per = .45, fr = v => v - Math.floor(v);
  ctx.fillStyle = '#d6e2ff';
  for (let q = 0; q < m; q++) {
    const ph = t / per + q * .618, cyc = Math.floor(ph), u = (ph - cyc) * 2; if (u >= 1) continue;
    const x = Math.round(fr(Math.sin(q * 12.9898 + cyc * 78.233) * 43758.5453) * CW), y = Math.round(18 + fr(Math.sin(q * 39.3468 + cyc * 11.135) * 24634.6345) * (CH - 22));
    const r = 1 + u * 4.5; ctx.globalAlpha = (1 - u) * .55;
    if (u < .3) ctx.fillRect(x, y - 1 - Math.round(u * 6), 1, 1);
    ctx.fillRect(Math.round(x - r), y, 1, 1); ctx.fillRect(Math.round(x + r), y, 1, 1);
  }
  ctx.globalAlpha = 1;
}
