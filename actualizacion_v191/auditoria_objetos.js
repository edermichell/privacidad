const { newTake } = require('./lib'); const fs = require('fs');
(async () => {
  const H = process.env.H, src = fs.readFileSync(H, 'utf8');
  const T = await newTake({ html: H, seed: 'au191', w: 915, h: 412, dsf: 1, invuln: true, hideUI: [] });
  const r = await T.ev(srcIds => {
    const src = new Set();
    const addT = t => { if (!t) return; if (Array.isArray(t)) for (const e of t) { if (Array.isArray(e)) { if (e[1] > 0) src.add(e[0]); } else if (typeof e === 'string') src.add(e); } else if (typeof t === 'object') for (const k in t) if (t[k] > 0) src.add(k); };
    for (const g in LOOT) for (const k in LOOT[g]) { const tb = LOOT[g][k]; if (tb && tb.t) addT(tb.t); }
    if (typeof SHOP !== 'undefined') for (const k in SHOP) for (const a of SHOP[k]) src.add(a[0]);
    for (const rc of RECIPES) for (const [o] of (rc.out || [])) src.add(o); window.__odd = RECIPES.filter(rc => !rc.out).map(rc => JSON.stringify(rc).slice(0, 160));
    for (const id of srcIds) src.add(id);
    // books
    for (const id in ITEMS) if (ITEMS[id].t === 'book') src.add(id);
    const need = {}; const nd = (id, why) => { (need[id] = need[id] || []).push(why); };
    for (const rc of RECIPES) { for (const [i] of (rc.in || [])) nd(i, 'receta ' + rc.id); if (rc.tool) nd(rc.tool, 'herramienta ' + rc.id); }
    for (const c of BCAT) for (const [i] of (c.cost || [])) nd(i, 'construir ' + c.id);
    const unk = [], noSrc = [];
    for (const id in need) { if (!ITEMS[id]) unk.push([id, need[id]]); else if (!src.has(id)) noSrc.push([id, ITEMS[id].n, need[id].slice(0, 3)]); }
    const never = Object.keys(ITEMS).filter(id => !src.has(id) && !need[id]).map(id => id + ':' + ITEMS[id].n);
    // recetas: dar ingredientes exactos y fabricar
    const fails = [];
    return { odd: window.__odd, nItems: Object.keys(ITEMS).length, nSrc: src.size, unk, noSrc, never: never.slice(0, 80), nRec: RECIPES.length };
  }, [...new Set([...src.matchAll(/(?:mkItem|give|addItem\(mkItem)\(\s*'([a-z0-9_]+)'/g)].map(m => m[1]))]);
  console.log(JSON.stringify(r, null, 1));
  await T.close();
})();
