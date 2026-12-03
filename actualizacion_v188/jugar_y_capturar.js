// Juega como un jugador nuevo y hace capturas de cada estado (menú, juego, paneles, noche, combate, muerte)
const { chromium } = require('playwright'); const sleep = ms => new Promise(r => setTimeout(r, ms));
const OUT = process.env.OUT, PHONE = !!process.env.PHONE;
(async () => {
  const b = await chromium.launch();
  const c = await b.newContext(PHONE ? { viewport: { width: 915, height: 412 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true } : { viewport: { width: 1366, height: 768 } });
  const p = await c.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  const shot = async n => { await p.screenshot({ path: `${OUT}/${PHONE ? 'm' : 'pc'}_${n}.png` }); };
  const ev = (f, a) => p.evaluate(f, a);
  await p.goto('file://' + process.env.H); await sleep(3500); await shot('01_menu');
  await ev(() => { OPT.world.seed = 'jugar188'; }); await p.click('#bNew'); await sleep(1500); await shot('02_intro'); await sleep(1000);
  await p.keyboard.press('Space'); await sleep(3000); await shot('03_inicio');
  await sleep(6000); await shot('04_primeros_seg');
  await ev(() => { window.nearestCross = (x, y) => { let best = null, bd = 1e9; for (const rx of ROADS) for (const ry of ROADS) { const cx = rx + 1.5, cy = ry + 1.5, d = Math.hypot(cx - x, cy - y); if (d < bd) { bd = d; best = [cx, cy]; } } return best; }; window.give = (id, n) => { const it = mkItem(id, n || 1); if (ITEMS[id].gun) it.a = ITEMS[id].mag; addItem(it); return it; }; P.ghost = 1e9; setInterval(() => { P.hp = Math.max(P.hp, 60); }, 300); });
  // camina hacia un edificio
  await ev(() => { let b = buildings.find(q => q.kind === 'house' && Math.hypot(q.x + q.w / 2 - P.x, q.y + q.h / 2 - P.y) < 40); if (b) { P.x = b.x + b.w / 2; P.y = b.y + b.h / 2; snapCam(); } });
  await sleep(1500); await shot('05_dentro_casa');
  await ev(() => UI.toggleInv()); await sleep(600); await shot('06_mochila'); await ev(() => UI.closeAll());
  await ev(() => UI.toggleCraft()); await sleep(600); await shot('07_fabricar'); await ev(() => UI.closeAll());
  await ev(() => UI.toggleHealth()); await sleep(600); await shot('08_estado'); await ev(() => UI.closeAll());
  await ev(() => { give('map'); UI.toggleMap(); }); await sleep(800); await shot('09_mapa'); await ev(() => UI.closeAll());
  await ev(() => { give('hammer'); give('plank', 20); give('nails', 30); UI.toggleBuild(); }); await sleep(600); await shot('10_construir'); await ev(() => UI.closeAll());
  // combate en la calle
  await ev(() => { const cr = nearestCross(P.x, P.y); P.x = cr[0]; P.y = cr[1]; snapCam(); const w = give('machete'); P.eq = w; for (let i = 0; i < 12; i++) { const a = i / 12 * 6.28, d = 2 + i % 3, x = P.x + Math.cos(a) * d, y = P.y + Math.sin(a) * d; if (solidTile(Math.floor(x), Math.floor(y))) continue; const z = mkZombie(x, y); z.st = 'chase'; z.seen = 99; Z.push(z); } });
  for (let i = 0; i < 12; i++) { await ev(() => { P.atkCd = 0; tryAttack(); }); await sleep(120); }
  await shot('11_combate');
  await ev(() => { GT.min = Math.floor(GT.min / 1440) * 1440 + 22.5 * 60; GT.rain = .6; GT.rainTarget = .6; GT.rainT = 999; give('flash'); P.light = true; }); await sleep(2500); await shot('12_noche_lluvia');
  await ev(() => setPause(true)); await sleep(500); await shot('13_pausa'); await ev(() => setPause(false));
  // un superviviente para hablar
  await ev(() => { try { const n = mkNpc('trader', P.x + 1, P.y, {}); NPCS.push(n); } catch (e) { } });
  await sleep(500); await ev(() => { try { const n = NPCS.find(q => Math.hypot(q.x - P.x, q.y - P.y) < 2); if (n && typeof openNpc === 'function') openNpc(n); else doInteract(); } catch (e) { } }); await sleep(800); await shot('14_dialogo'); await ev(() => UI.closeAll());
  await ev(() => { $('bSet') && $('bSet').click(); }); await sleep(600); await shot('15_ajustes'); await p.keyboard.press('Escape');
  await ev(() => { P.ghost = 0; P.wind = 0; die('Un zombi acabó contigo'); }); await sleep(2500); await shot('16_muerte');
  require('fs').writeFileSync(`${OUT}/${PHONE ? 'm' : 'pc'}_errs.json`, JSON.stringify(errs));
  console.log('ok', errs.length); await b.close();
})();
