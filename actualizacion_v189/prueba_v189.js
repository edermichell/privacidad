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
  // 1) mismo dibujo con y sin recorte: cada sprite (zombis de varios tipos, personas y el jugador, en varias poses y cuadros)
  //    se crea sin recorte y con recorte, y se comparan los píxeles y el punto de apoyo (determinista: no depende de la escena)
  let r = await ev(() => {
    SPB.off = 1; const specs = [];
    for (const z of Z.slice(0, 8)) for (const fr of [0, 3, 5]) { try { const o = Object.assign({}, zSpec(z)); o.frame = fr; specs.push(o); } catch (e) { } }
    for (const n of NPCS.slice(0, 3)) for (const fr of [0, 4]) { try { const o = Object.assign({}, npcSpec(n, {})); o.frame = fr; specs.push(o); } catch (e) { } }
    for (const fr of [0, 2, 6]) { const o = Object.assign({}, pSpec()); o.frame = fr; specs.push(o); const d = Object.assign({}, o, { dead: true }); specs.push(d); }
    const px = c => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let h = 0; for (let i = 0; i < d.length; i++) h = (h * 31 + d[i]) >>> 0; return h; };
    let igual = 0, dif = [];
    for (const o of specs) {
      SPR189.off = true; HC2.clear(); const a = humanSprite(Object.assign({}, o));
      SPR189.off = false; HC2.clear(); const k = humanSprite(Object.assign({}, o)), b = sprFull189(k);
      const same = a.width === b.width && a.height === b.height && px(a) === px(b) && Math.abs(a.ox - b.ox) < 1e-6 && Math.abs(a.oy - b.oy) < 1e-6 && k.cx0 !== undefined;
      if (same) igual++; else if (dif.length < 3) dif.push({ type: o.type, frame: o.frame, aw: a.width, bw: b.width, aox: a.ox, box: b.ox });
    }
    SPB.off = 0; return { total: specs.length, igual, dif };
  });
  ok(r.total >= 20 && r.igual === r.total, 'cada sprite recortado es idéntico al original (píxeles y punto de apoyo)', r);
  // escena para medir la caché
  await ev(() => { HC2.clear(); render(); render(); });
  // 2) memoria de la caché
  r = await ev(() => { let byt = 0, full = 0, n = 0, crop = 0; for (const c of HC2.values()) { byt += c.width * c.height * 4; full += (c.fw || c.width) * (c.fh || c.height) * 4; n++; if (c.cx0 !== undefined) crop++; } return { n, crop, MB: +(byt / 1048576).toFixed(2), MBantes: +(full / 1048576).toFixed(2) }; });
  ok(r.crop === r.n && r.MB < r.MBantes / 4, 'todos los sprites de la caché están recortados y ocupan menos de la cuarta parte', r);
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
