const { newTake } = require('./lib');
const H = process.env.H; let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('OK  ', m); } else { fail++; console.log('FALLA', m, x === undefined ? '' : JSON.stringify(x)); } };
(async () => {
  const T = await newTake({ html: H, seed: 'cr191', w: 915, h: 412, dsf: 1, invuln: true, hideUI: [] });
  const errs = []; T.page.on('pageerror', e => errs.push(e.message));
  const prep = (n) => T.ev(n => { clearZ(); P.ghost = 1e9; WG.gv = 0; P.act = null; P.inv.length = 0; P.eq = null; give('rag', n); UI.cTab = 'all'; UI.cSel = 'bandage'; if ($('craft').hidden) UI.toggleCraft(); else UI.renderCraft(); }, n);
  const cnt = id => T.ev(id => P.inv.filter(x => x.id === id).reduce((a, b) => a + (b.n || 1), 0), id);
  /* 1) botones */
  await prep(14); await T.run(300);
  const btn = await T.ev(() => [...document.querySelectorAll('#craft .cr191 button')].map(b => b.textContent));
  ok(JSON.stringify(btn) === JSON.stringify(['×5', 'Todos (7)']), 'con 14 trapos salen «×5» y «Todos (7)»', btn);
  await T.page.screenshot({ path: process.env.OUT ? process.env.OUT + '/c1.png' : '/dev/null' }).catch(() => { });
  /* 2) ×5 fabrica 5 seguidos sin tocar nada */
  await T.ev(() => document.querySelector('#craft .cr191 button')?.click());
  await T.run(700);
  const mid = await T.ev(() => ({ name: P.act && P.act.name, stop: (document.querySelector('#craft .cr191 .stop') || {}).textContent }));
  ok(mid.name === 'Fabricando… 1/5' && /^Parar/.test(mid.stop || ''), 'la barra dice «Fabricando… 1/5» y el botón «Parar»', mid);
  if (process.env.OUT) await T.page.screenshot({ path: process.env.OUT + '/c2.png' });
  await T.run(12000);
  ok(await cnt('bandage') === 5 && await cnt('rag') === 4, '×5: 5 vendajes, quedan 4 trapos', [await cnt('bandage'), await cnt('rag')]);
  ok(await T.ev(() => !P.act && !(typeof CR191 !== 'undefined' && CR191.id)), 'termina y se para');
  /* 3) Todos: hasta agotar */
  await prep(6); await T.run(300);
  await T.ev(() => [...document.querySelectorAll('#craft .cr191 button')].pop()?.click());
  await T.run(15000);
  ok(await cnt('bandage') === 3 && await cnt('rag') === 0, 'Todos (3): 3 vendajes y 0 trapos', [await cnt('bandage'), await cnt('rag')]);
  /* 4) moverse corta el lote */
  await prep(20); await T.run(300);
  await T.ev(() => [...document.querySelectorAll('#craft .cr191 button')].pop()?.click());
  await T.run(3500);
  const b1 = await cnt('bandage');
  await T.ev(() => { if (!$('craft').hidden) UI.toggleCraft(); });
  await T.down('KeyD'); await T.run(600); await T.up('KeyD'); await T.run(4000);
  const b2 = await cnt('bandage');
  ok(b1 >= 1 && b2 <= b1 + 1 && await T.ev(() => !(typeof CR191 !== 'undefined' && CR191.id) && !P.act), 'al moverse se para (' + b1 + '→' + b2 + ' de 10)', [b1, b2]);
  /* 5) Parar */
  await prep(20); await T.run(300);
  await T.ev(() => [...document.querySelectorAll('#craft .cr191 button')].pop()?.click());
  await T.run(2000);
  await T.ev(() => document.querySelector('#craft .cr191 .stop')?.click());
  const b3 = await cnt('bandage'); await T.run(5000);
  ok(await cnt('bandage') === b3 && await T.ev(() => !(typeof CR191 !== 'undefined' && CR191.id) && !P.act), '«Parar» detiene el lote', [b3, await cnt('bandage')]);
  /* 6) un golpe corta el lote */
  await prep(20); await T.run(300);
  await T.ev(() => [...document.querySelectorAll('#craft .cr191 button')].pop()?.click());
  await T.run(2000);
  await T.ev(() => { P.act = null; });   /* lo mismo que hace un golpe (P.act = null) */
  const b4 = await cnt('bandage'); await T.run(5000);
  ok(await cnt('bandage') === b4 && await T.ev(() => !(typeof CR191 !== 'undefined' && CR191.id)), 'si la barra se corta (golpe), el lote se para', [b4, await cnt('bandage')]);
  /* 7) con 1 sola unidad posible no salen botones; las de colocar (fogata) tampoco */
  await prep(3); await T.run(300);
  ok(await T.ev(() => !document.querySelector('#craft .cr191')), 'con material para 1, solo «Fabricar»');
  /* 8) un solo mensaje al terminar */
  await prep(8); await T.run(300);
  await T.ev(() => { window.__says = []; const s0 = say; say = function (t, k) { __says.push(t); return s0.apply(this, arguments); }; [...document.querySelectorAll('#craft .cr191 button')].pop()?.click(); });
  await T.run(12000);
  const says = await T.ev(() => __says.filter(t => /Fabrica/.test(t)));
  ok(says.length === 1 && /×4/.test(says[0]), 'un solo mensaje «Fabricaste: … ×4»', says);
  /* 9) fabricar normal sigue igual */
  await prep(4); await T.run(300);
  await T.ev(() => document.querySelector('#craft .dact button[data-a="craft"]').click()); await T.run(4000);
  ok(await cnt('bandage') === 1 && await cnt('rag') === 2, '«Fabricar» hace uno', [await cnt('bandage'), await cnt('rag')]);
  /* 10) tutorial: abrir la mochila antes de tiempo cuenta al llegar al paso */
  await T.ev(() => { UI.closeAll(); META.tutDone = false; META.tut = 1; MX.t191 = {}; MX.base = { x: P.x, y: P.y, items: 999, hun: P.hun, thi: P.thi }; UI.toggleInv(); });
  await T.run(800);
  ok(await T.ev(() => META.tut === 1), 'paso 2 (provisiones) sigue pendiente', await T.ev(() => META.tut));
  await T.ev(() => { UI.closeAll(); MX.base.items = 0; }); await T.run(1500);
  ok(await T.ev(() => META.tut >= 3), 'al buscar provisiones, «Revisa tu mochila» ya cuenta (abriste antes la mochila)', await T.ev(() => META.tut));
  /* 11) comer con hambre cuenta */
  await T.ev(() => { META.tut = 3; MX.t191 = {}; MX.base.hun = 10; MX.base.thi = 10; P.hun = 60; P.thi = 60; }); await T.run(800);
  ok(await T.ev(() => META.tut === 3), '«Come o bebe» pendiente con hambre 60');
  await T.ev(() => { const it = give('water'); try { useItem(it); } catch (e) { P.thi -= 25; } }); await T.run(3500);
  ok(await T.ev(() => META.tut >= 4), 'beber con sed (aún por encima de la del principio) completa «Come o bebe»', await T.ev(() => [META.tut, P.thi, MX.t191, META.tutDone, STATE]));
  /* 12) fogata: hierve y asa todo seguido */
  await T.ev(() => { UI.closeAll(); clearZ(); P.act = null; P.inv.length = 0; give('dwater'); give('dwater'); give('meat'); give('meat'); give('fish'); fires.push({ x: P.x + 1, y: P.y, t: 999, kind: 'camp', f: 0 }); useFire(); });
  await T.run(300);
  const fn = await T.ev(() => P.act && P.act.name);
  ok(fn === 'Hirviendo agua… (quedan 4)', 'la barra dice «Hirviendo agua… (quedan 4)»', fn);
  await T.run(4 * 2 * 1000 + 3.5 * 3 * 1000 + 3000);
  const inv = await T.ev(() => P.inv.map(i => i.id).sort().join(','));
  ok(inv === 'cfish,cmeat,cmeat,water,water', 'una sola pulsación: 2 aguas hervidas, 2 carnes y 1 pescado asados', inv);
  /* 13) moverse corta la cadena */
  await T.ev(() => { P.inv.length = 0; give('meat'); give('meat'); give('meat'); useFire(); });
  await T.run(4200);
  await T.down('KeyA'); await T.run(500); await T.up('KeyA'); await T.run(6000);
  const n = await T.ev(() => P.inv.filter(i => i.id === 'meat').length);
  ok(n === 2 || n === 1, 'al moverte deja de cocinar (quedan ' + n + ' crudas)', n);
  /* 14) plurales en la pantalla de muerte */
  const dt = await T.ev(() => { const k = GT.kills, sm = P.startMin; GT.kills = 1; P.startMin = GT.min - 14 * 60; UI.showDeath('x'); const t1 = $('deathStats').textContent; GT.kills = 3; P.startMin = GT.min - 1440 - 60; UI.showDeath('x'); const t2 = $('deathStats').textContent; GT.kills = k; P.startMin = sm; return [t1, t2]; });
  ok(/^Sobreviviste 14 horas · 1 zombi eliminado\b/.test(dt[0]) && /^Sobreviviste 1 día y 1 hora · 3 zombis eliminados/.test(dt[1]), 'pantalla de muerte: «14 horas · 1 zombi eliminado» y «1 día y 1 hora · 3 zombis»', dt);
  /* 15) el arma se rompe nada más sacarla: igualmente sacas la de repuesto */
  await T.run(600);
  await T.ev(() => { P.act = null; P.inv.length = 0; P.eq = null; give('bat'); const m = give('machete'); m.c = 1; P.eq = m; P.eq.c--; removeItem(P.eq, 1); });
  await T.run(700);
  const eq = await T.ev(() => P.eq && P.eq.id);
  ok(eq === 'bat', 'si el arma se rompe justo al sacarla, igualmente sacas el bate', eq);
  /* 16) llenar botellas: todas de una vez en el estanque */
  await T.ev(() => { P.act = null; P.inv.length = 0; P.eq = null; give('bottle', 3); fillFromWater({ x: P.x + 1, y: P.y }); });
  await T.run(300);
  const fb = await T.ev(() => P.act && P.act.name);
  ok(fb === 'Llenando botella… (quedan 2)', 'la barra dice «Llenando botella… (quedan 2)»', fb);
  await T.run(3 * 1400 + 2000);
  const pw = await T.ev(() => [P.inv.filter(i => i.id === 'dwater').length, countItem('bottle')]);
  ok(pw[0] === 3 && pw[1] === 0, 'estanque: una pulsación llena las 3 botellas', pw);
  /* 17) barril con agua para 2 y 4 botellas: llena 2 y avisa */
  await T.ev(() => { P.act = null; P.inv.length = 0; give('bottle', 4); window.__says = []; const b = { x: P.x + .7, y: P.y, w: 2 }; barrels.push(b); window.__b = b; doInteract(); });
  await T.run(300);
  const bn = await T.ev(() => P.act && P.act.name);
  await T.run(4 * 1200 + 2500);
  const bw = await T.ev(() => [P.inv.filter(i => i.id === 'dwater').length, countItem('bottle'), __b.w, __says.filter(t => /más agua/.test(t)).length, !!P.act]);
  ok(/^Llenando botella/.test(bn || '') && bw[0] === 2 && bw[1] === 2 && bw[2] < 1 && bw[3] === 1 && !bw[4], 'barril con agua para 2: llena 2, quedan 2 vacías y avisa «No queda más agua aquí»', [bn, bw]);
  ok(!errs.length, 'sin errores de página', errs.slice(0, 3));
  console.log('RESULTADO', pass, '/', pass + fail); await T.close();
})();
