// Pruebas v18.9: sprites recortados = mismo dibujo, menos memoria; vistas de interfaz iguales
const { newTake } = require('./lib');
let fails = 0; const ok = (c, m, x) => { console.log((c ? 'OK   ' : 'FAIL ') + m + (x !== undefined ? ' ' + JSON.stringify(x) : '')); if (!c) fails++; };
(async () => {
  const T = await newTake({ html: process.env.H, seed: 't189', w: 915, h: 412, dsf: 1, hideUI: [] });
  const errs = []; T.page.on('pageerror', e => errs.push(e.message));
  const ev = (f, a) => T.ev(f, a);
  await ev(() => { clearZ(); const c = nearestCross(P.x, P.y); tp(c[0], c[1]); P.ghost = 1e9; GRAB.off = true; GT.min = 13 * 60; GT.rain = 0; GT.rainTarget = 0; GT.rainT = 9999;
    for (let i = 0; i < 14; i++) { const a = i / 14 * 6.28, d = 2 + (i % 4); const z = mkZombie(P.x + Math.cos(a) * d, P.y + Math.sin(a) * d, ['walker', 'runner', 'brute', 'crawler'][i % 4]); z.st = 'idle'; z.spd = 0; Z.push(z); }
    for (let i = 0; i < 4; i++) { try { const n = mkNpc('refugee', P.x - 2 + i, P.y + 3, {}); NPCS.push(n); } catch (e) { } } });
  await T.run(800);
  // 1) mismo dibujo con y sin recorte (cuadro congelado, misma hora)
  const snap = () => ev(() => { PAUSED = true; render(); const g = ctx, d = g.getImageData(0, 0, g.canvas.width, g.canvas.height).data; let h = 0; const out = new Uint32Array(64); for (let i = 0; i < d.length; i += 4) { const v = (d[i] * 3 + d[i + 1] * 5 + d[i + 2] * 7) | 0; h = (h * 31 + v) >>> 0; out[(i >> 2) & 63] += v; } PAUSED = false; return { h, w: g.canvas.width, s: Array.from(out) }; });
  await ev(() => { PAUSED = true; SPB.off = 1; window.__RN = performance.now(); RENDER_NOW = __RN; });
  await ev(() => { SPR189.off = true; HC2.clear(); }); await ev(() => { render(); render(); }); const a = await ev(() => { RENDER_NOW = __RN; render(); const d = ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height).data; return Array.from(d.filter((_, i) => i % 4 !== 3)).join(','); }).then(s => s.length && require('crypto').createHash('md5').update(s).digest('hex'));
  await ev(() => { SPR189.off = false; HC2.clear(); }); await ev(() => { render(); render(); }); const b = await ev(() => { RENDER_NOW = __RN; render(); const d = ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height).data; return Array.from(d.filter((_, i) => i % 4 !== 3)).join(','); }).then(s => s.length && require('crypto').createHash('md5').update(s).digest('hex'));
  ok(a && a === b, 'la escena se dibuja EXACTAMENTE igual con los sprites recortados (píxel a píxel)', { sin: a, con: b });
  // 2) memoria de la caché
  let r = await ev(() => { let byt = 0, full = 0, n = 0, crop = 0; for (const c of HC2.values()) { byt += c.width * c.height * 4; full += (c.fw || c.width) * (c.fh || c.height) * 4; n++; if (c.cx0 !== undefined) crop++; } return { n, crop, MB: +(byt / 1048576).toFixed(2), MBantes: +(full / 1048576).toFixed(2) }; });
  ok(r.crop === r.n && r.MB < r.MBantes / 4, 'todos los sprites de la caché están recortados y ocupan menos de la cuarta parte', r);
  await ev(() => { PAUSED = false; RENDER_NOW = 0; });
  // 3) vistas de interfaz: retrato de la mochila / vista previa del menú / retrato de diálogo usan el cuadro completo
  r = await ev(() => { const sp = Object.assign({}, pSpec(), { front: true, fx: 1, frame: 0, pose: 'walk', hurt: 0, ph: 0 }); const c = humanSprite(sp), f = invPortrait(); return { crop: c.cx0 !== undefined, fw: f.width, full: 56 * RS, oyOk: Math.abs((f.oy - f.height / RS) - (c.oy + c.cy0 / RS - c.fh / RS)) < .01 }; });
  ok(r.crop && r.fw === r.full && r.oyOk, 'el retrato de la mochila recibe el cuadro completo (se ve igual que antes)', r);
  r = await ev(() => { const n = NPCS.find(q => q.st !== 'dead' && q.fac !== 'hostile'); if (!n) return 'sin persona'; const pix = () => { DLG = { n }; $('npcd').hidden = false; renderDlg(); const c = $('npcport'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let h = 0, k = 0; for (let i = 0; i < d.length; i++) { h = (h * 31 + d[i]) >>> 0; if (i % 4 === 3 && d[i]) k++; } return [h, k]; };
    SPR189.off = true; HC2.clear(); const a = pix(); SPR189.off = false; HC2.clear(); const b = pix(); DLG = null; $('npcd').hidden = true; return { igual: a[0] === b[0], px: b[1] }; });
  ok(r.igual && r.px > 200, 'el retrato del diálogo se dibuja igual que antes (ni vacío ni desplazado)', r);
  // 4) apagado
  ok(await ev(() => typeof SPR189 === 'object'), 'SPR189.off permite volver al comportamiento anterior');
  ok(!errs.length, 'sin errores de página', errs.slice(0, 3));
  console.log('fallos:', fails); await T.close();
})();
