// Bot + invariantes: nada dentro de paredes, sin NaN, objetos válidos
const { newTake } = require('./lib');
(async () => {
  const T = await newTake({ html: process.env.H, seed: process.env.SEED || 'iv190', w: 915, h: 412, dsf: 1, invuln: true, hideUI: [] });
  const errs = []; T.page.on('pageerror', e => errs.push(e.message));
  const ev = (f, a) => T.ev(f, a);
  await ev(() => { window.__V = {}; window.__VX = {}; window.V = (k, x) => { __V[k] = (__V[k] || 0) + 1; if (!__VX[k]) __VX[k] = x; };
    window.chk = (tag) => { const bad = v => typeof v !== 'number' || !isFinite(v);
      if (!P.drv && !P.sleep) { const tx = Math.floor(P.x), ty = Math.floor(P.y); if (inb(tx, ty) && solidTile(tx, ty) && !(typeof flOn === 'function' && 0)) V('jugador_en_solido', [(window.__H || []).join(' '), tag, P.x.toFixed(2), P.y.toFixed(2), to[idx(tx, ty)], tg[idx(tx, ty)], P.fl]); }
      if (bad(P.x) || bad(P.y) || bad(P.hp) || bad(P.hun) || bad(P.thi) || bad(P.fat) || bad(P.end)) V('jugador_nan', tag);
      for (const it of P.inv) { if (!it || !ITEMS[it.id]) V('obj_invalido', it && it.id); else if ((it.n !== undefined && !(it.n > 0)) || (it.c !== undefined && bad(it.c))) V('obj_cantidad', [it.id, it.n, it.c]); }
      for (const z of Z) { if (z.st === 'dead') continue; if (bad(z.x) || bad(z.y) || bad(z.hp)) V('zombi_nan', [z.type, z.st]); else { const tx = Math.floor(z.x), ty = Math.floor(z.y); if (inb(tx, ty) && !zwalk(tx, ty) && !z.fl) V('zombi_en_solido', [z.type, z.st, z.x.toFixed(2), z.y.toFixed(2), to[idx(tx, ty)]]); } }
      for (const n of NPCS) { if (n.st === 'dead') continue; if (bad(n.x) || bad(n.y) || bad(n.hp)) V('npc_nan', [n.type, n.st]); else { const tx = Math.floor(n.x), ty = Math.floor(n.y); if (inb(tx, ty) && solidTile(tx, ty) && !n.fl) V('npc_en_solido', [n.type, n.st, n.x.toFixed(2), n.y.toFixed(2), to[idx(tx, ty)]]); } }
      for (const c of cars) if (bad(c.x) || bad(c.y) || bad(c.fuel)) V('auto_nan', c.fuel);
      if (P.eq && P.inv.indexOf(P.eq) < 0) V('eq_fuera_mochila', P.eq.id);
      for (const k in P.cloth) if (P.cloth[k] && P.inv.indexOf(P.cloth[k]) < 0) V('ropa_fuera_mochila', [k, P.cloth[k].id]);
    }; });
  const t0 = Date.now();
  for (let step = 0; Date.now() - t0 < (+process.env.SECS || 200) * 1000; step++) {
    await ev(k => {
      const r = Math.random(); keepAlive(); P.ghost = (k % 40 < 20) ? 0 : 1e9; if (typeof GRAB !== 'undefined' && Math.random() < .3) GRAB.cd = 0;
      joy.active = true; joy.x = Math.cos(k * .37); joy.y = Math.sin(k * .53); readKeys(); let tag = 'mov';
      try {
        if (r < .2) { P.atkCd = 0; tryAttack(); tag = 'atk'; }
        else if (r < .32) { doInteract(); tag = 'use'; }
        else if (r < .36) { if (typeof urRoll === 'function') urRoll(); tag = 'roll'; }
        else if (r < .38) { shove(); tag = 'shove'; }
        else if (r < .40) { const W_ = Object.keys(ITEMS).filter(i => ITEMS[i].t === 'wpn'); const w = give(W_[k % W_.length]); P.eq = w; tag = 'wpn'; }
        else if (r < .44) { if (!zwalk(Math.floor(P.x + 1.2), Math.floor(P.y + .4))) return; const z = mkZombie(P.x + 1.2, P.y + .4, ['walker', 'runner', 'brute', 'crawler', 'armored'][k % 5]); z.st = 'chase'; Z.push(z); tag = 'z'; }
        else if (r < .45) { GT.min += 90; tag = 'time'; }
        else if (r < .47) { const c = cars.find(q => !q.dead && q.fuel > 0 && Math.hypot(q.x - P.x, q.y - P.y) < 40); if (c && !P.drv && !solidTile(Math.floor(c.x + 1), Math.floor(c.y))) { P.x = c.x + 1; P.y = c.y; enterCar(c); tag = 'car'; } }
        else if (r < .49) { if (P.drv) { leaveCar(); tag = 'leave'; } }
        else if (r < .51) { const it = P.inv[(k * 3) % Math.max(1, P.inv.length)]; if (it) { useItem(it); tag = 'useItem:' + it.id; } }
        else if (r < .52) { const it = P.inv[(k * 5) % Math.max(1, P.inv.length)]; if (it) { dropItem(it); tag = 'drop:' + it.id; } }
        else if (r < .53) { const it = P.inv.find(i => ITEMS[i.id].t === 'cloth'); if (it) { equip(it); tag = 'equip'; } }
        else if (r < .535) { const b = buildings[(k * 7) % buildings.length]; if (b && !solidTile(b.x + 1, b.y + 1)) { P.x = b.x + 1.5; P.y = b.y + 1.5; tag = 'tp'; } }
        else if (r < .54) { P.fat = 90; startSleep(); tag = 'sleep'; }
        else if (r < .545) { const m = give('molotov'); if (m) throwItem ? throwItem(m) : 0; tag = 'throw'; }
      } catch (e) { V('bot_exc', String(e.message).slice(0, 80)); }
      window.__tag = tag; (window.__H = window.__H || []).push(tag + '@' + P.x.toFixed(1) + ',' + P.y.toFixed(1)); if (__H.length > 6) __H.shift();
    }, step);
    await T.run(80);
    await ev(() => chk(window.__tag));
  }
  console.log(JSON.stringify({ V: await ev(() => __V), X: await ev(() => __VX), dbg: await ev(() => DBGC.msg), errs: errs.slice(0, 8), min: await ev(() => GT.min) }, null, 1));
  await T.close();
})();
