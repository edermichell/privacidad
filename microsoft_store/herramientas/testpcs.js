// Edición PC 18.8: compras con Microsoft Store (Digital Goods API simulada)
const { chromium } = require('playwright');
let fails = 0; const ok = (c, m, x) => { console.log((c ? 'OK   ' : 'FAIL ') + m + (x !== undefined ? ' ' + JSON.stringify(x) : '')); if (!c) fails++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const STORE = (mode) => {
  window.__bought = []; window.__consumed = []; window.__owned = []; window.__cancel = false; window.__failConsume = false;
  window.getDigitalGoodsService = async (m) => {
    if (mode === 'broken') throw new Error('no disponible');
    if (m !== 'https://store.microsoft.com/billing') throw new Error('método');
    return {
      getDetails: async ids => ids.map(id => ({ itemId: id, title: id, price: { currency: 'MXN', value: { vip: '79.00', skins: '39.00', crates5: '19.00' }[id] } })),
      listPurchases: async () => window.__owned.slice(),
      consume: async tok => { if (window.__failConsume) throw new Error('fallo'); window.__consumed.push(tok); window.__owned = window.__owned.filter(p => p.purchaseToken !== tok); }
    };
  };
  window.PaymentRequest = class { constructor(m) { this.m = m; } async show() {
    if (window.__cancel) { const e = new Error('cancelada'); e.name = 'AbortError'; throw e; }
    const sku = this.m[0].data.sku, tok = 'tok' + (window.__bought.length + 1); window.__bought.push(sku); window.__owned.push({ itemId: sku, purchaseToken: tok });
    return { details: { purchaseToken: tok }, complete: async () => { } }; } };
};
(async () => {
  const b = await chromium.launch(); const H = 'file://' + process.env.W + '/index.html';
  const open = async mode => { const c = await b.newContext({ viewport: { width: 1280, height: 720 } }); if (mode) await c.addInitScript(STORE, mode); const p = await c.newPage(); p.errs = []; p.on('pageerror', e => p.errs.push(e.message)); await p.goto(H); await sleep(2500); return p; };
  const p = await open('ok');
  let r = await p.evaluate(() => ({ ready: PCS.ready, prices: Object.assign({}, PRICES), skins: MS.skins, news: UR_NEWS[0].it.some(t => /Microsoft Store/.test(t)) }));
  ok(r.ready && /79/.test(r.prices.vip) && /39/.test(r.prices.skins) && /19/.test(r.prices.crates5), 'la tienda de Microsoft responde y trae los precios (79 / 39 / 19 MXN)', r.prices);
  ok(r.skins === false, 'en la app de la Store los trajes premium se compran (no vienen gratis)', r.skins);
  ok(r.news, 'Novedades menciona la tienda de la edición PC');
  await p.evaluate(() => { OPT.world.seed = 'pcs'; }); await p.click('#bNew'); await sleep(2500); await p.keyboard.press('Space'); await sleep(2000);
  r = await p.evaluate(() => { openShop(); const el = $('shop'); const o = { head: el.querySelector('.ph').textContent, buys: [...el.querySelectorAll('[data-sh="buy"]')].map(x => x.dataset.id + ':' + x.textContent), host: !!el.querySelector('#shHostIn'), restore: !!el.querySelector('[data-sh="restore"]'), locked: el.querySelectorAll('.sk.lock').length, txt: el.textContent }; return o; });
  ok(/TIENDA/.test(r.head) && /MICROSOFT STORE/.test(r.head), 'la tienda se llama «Tienda · Microsoft Store»', r.head);
  ok(r.buys.length === 3 && !r.buys.some(x => /^noads/.test(x)) && r.buys.some(x => /^vip:.*79/.test(x)), 'vende Pack Fundador, Trajes y 5 cajas (sin «Sin anuncios») con precio de la Store', r.buys);
  ok(!r.host && r.restore && r.locked > 0, 'sin «Buen anfitrión», con «Restaurar compras» y trajes bloqueados', { host: r.host, restore: r.restore, locked: r.locked });
  ok(!/anuncio|Google Play|DEMO/i.test(r.txt.replace(/sin anuncios/i, '')), 'no habla de anuncios ni de Google Play');
  // comprar trajes
  await p.click('[data-sh="buy"][data-id="skins"]'); await sleep(400);
  r = await p.evaluate(() => ({ skins: MS.skins, bought: __bought.slice(), locked: $('shop').querySelectorAll('.sk.lock').length, msg: $('shmsg').textContent }));
  ok(r.skins && r.bought[0] === 'skins' && r.locked === 0, 'comprar Trajes los desbloquea', r);
  // comprar cajas: se acreditan y se consumen
  r = await p.evaluate(async () => { const c0 = MS.crates; await pcsBuy('crates5'); return { d: MS.crates - c0, consumed: __consumed.slice(), owned: __owned.map(x => x.itemId) }; });
  ok(r.d === 5 && r.consumed.length === 1 && !r.owned.includes('crates5'), 'comprar 5 cajas: +5 y la compra se consume', r);
  // cancelar
  r = await p.evaluate(async () => { __cancel = true; const c0 = MS.crates, n = __bought.length; await pcsBuy('crates5'); __cancel = false; return { d: MS.crates - c0, n: __bought.length - n, msg: $('shmsg').textContent }; });
  ok(r.d === 0 && r.n === 0 && /cancelada/.test(r.msg), 'cancelar no da nada y avisa', r);
  // compra que quedó a medias (la app se cerró antes de consumir): se acredita una vez
  r = await p.evaluate(async () => { __owned.push({ itemId: 'crates5', purchaseToken: 'pend1' }); const c0 = MS.crates; await pcsRestore(false); const a = MS.crates - c0; await pcsRestore(false); return { first: a, total: MS.crates - c0, consumed: __consumed.includes('pend1') }; });
  ok(r.first === 5 && r.total === 5 && r.consumed, 'cajas pendientes de una compra anterior: se entregan una sola vez', r);
  // si el consumo falla, al reabrir no se duplican
  r = await p.evaluate(async () => { __failConsume = true; const c0 = MS.crates; await pcsBuy('crates5'); await pcsRestore(false); await pcsRestore(false); __failConsume = false; await pcsRestore(false); return { d: MS.crates - c0, left: __owned.filter(x => x.itemId === 'crates5').length }; });
  ok(r.d === 5 && r.left === 0, 'aunque falle «consumir», las cajas no se duplican al reintentar', r);
  // Pack Fundador
  r = await p.evaluate(async () => { const c0 = MS.crates; await pcsBuy('vip'); openShop(); return { vip: MS.vip, d: MS.crates - c0, funda: !!$('shop').querySelector('[data-sh="skin"][data-id="fundador"]'), desc: ($('shop').querySelector('[data-sh="buy"][data-id="vip"]').closest('.prod').textContent) }; });
  ok(r.vip && r.d === 3 && r.funda && /2 cajas diarias/.test(r.desc), 'Pack Fundador: activa, +3 cajas y aparece el traje Fundador', r);
  ok(!p.errs.length, 'sin errores de página (Store)', p.errs.slice(0, 3)); await p.context().close();
  // restaurar en un PC nuevo (misma cuenta): los durables vuelven
  const q = await b.newContext({ viewport: { width: 1280, height: 720 } }); await q.addInitScript(STORE, 'ok'); await q.addInitScript(() => { window.__owned0 = [{ itemId: 'vip', purchaseToken: 'v1' }, { itemId: 'skins', purchaseToken: 's1' }]; });
  const pq = await q.newPage(); await pq.addInitScript(() => { }); await pq.goto(H); await pq.evaluate(() => { __owned = __owned0.slice(); }); await pq.evaluate(() => pcsRestore(true)); await sleep(200);
  r = await pq.evaluate(() => ({ vip: MS.vip, skins: MS.skins, crates: MS.crates }));
  ok(r.vip && r.skins, 'en otro PC con la misma cuenta, «Restaurar» devuelve Fundador y Trajes', r); await q.close();
  // sin Store (navegador) y con Store rota: como antes (sin compras, trajes incluidos)
  for (const mode of [null, 'broken']) {
    const pp = await open(mode);
    r = await pp.evaluate(() => { openShop(); const el = $('shop'); return { ready: PCS.ready, skins: MS.skins, buys: el.querySelectorAll('[data-sh="buy"]').length, head: el.querySelector('.ph').textContent }; });
    ok(!r.ready && r.skins && r.buys === 0 && /EDICIÓN PC/.test(r.head), (mode ? 'Store no disponible' : 'navegador') + ': sin compras y trajes incluidos (como antes)', r);
    ok(!pp.errs.length, 'sin errores de página (' + (mode || 'navegador') + ')', pp.errs.slice(0, 3)); await pp.context().close();
  }
  console.log('fallos:', fails); await b.close();
})().catch(e => { console.log('FAIL excepción', e.message); process.exit(1); });
