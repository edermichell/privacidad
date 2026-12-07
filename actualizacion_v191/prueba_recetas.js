const { newTake } = require('./lib');
(async () => {
  const T = await newTake({ html: process.env.H, seed: 'cr191', w: 915, h: 412, dsf: 1, invuln: true, hideUI: [] });
  const errs = []; T.page.on('pageerror', e => errs.push(e.message));
  const ids = await T.ev(() => { window.__gv = WG.gv; WG.gv = 0; return RECIPES.filter(r => !r.place).map(r => r.id); });
  const bad = [];
  for (const id of ids) {
    await T.ev(id => { clearZ(); P.ghost = 1e9; WG.gv = 0; const r = RECIPES.find(q => q.id === id); P.inv.length = 0; P.eq = null; P.cloth = {}; P.act = null;
      for (const [i, n] of r.in) { const d = ITEMS[i]; if (d.stack || n === 1) give(i, n); else for (let k = 0; k < n; k++) give(i, 1); }
      if (r.tool) give(r.tool); window.__can = canCraft(r); window.__before = P.inv.map(x => x.id + 'x' + (x.n || 1)).join(','); craft(id); }, id);
    await T.run(Math.max(2500, 1000));
    await T.run(8000);
    const r = await T.ev(id => { const r = RECIPES.find(q => q.id === id); const have = i => P.inv.filter(x => x.id === i).reduce((a, b) => a + (b.n || 1), 0);
      const outOk = r.out.every(([o, n]) => have(o) >= n), inLeft = r.in.filter(([i]) => !r.out.some(o => o[0] === i) && i !== r.tool && have(i) > 0).map(a => a[0]);
      return { can: window.__can, outOk, inLeft, inv: P.inv.map(x => x.id + 'x' + (x.n || 1)).join(','), before: window.__before, act: !!P.act }; }, id);
    if (!r.can || !r.outOk || r.inLeft.length) bad.push([id, r]);
  }
  console.log('recetas', ids.length, 'con problemas', bad.length); for (const b of bad) console.log(JSON.stringify(b));
  console.log('errores', errs.slice(0, 5)); await T.close();
})();
