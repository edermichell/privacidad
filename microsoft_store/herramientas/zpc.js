/* ===================== EDICIÓN PC (Microsoft Store / navegador): sin anuncios ni compras =====================
   Fuera de la app de Android no hay anuncios ni Google Play. Antes se veía un «anuncio» simulado de 5 s y una tienda
   «MODO DEMO» con compras de mentira. En la edición PC:
   · No hay anuncios: lo que en Android se gana viendo uno (caja extra, revivir, recuperar aliento, duplicar caja)
     se da directamente, con los MISMOS límites por día y tiempos de espera (el equilibrio del juego no cambia).
   · No hay compras: la tienda pasa a «Cajas y trajes»; los trajes premium (solo estética) vienen incluidos.
     El traje y las ventajas del Pack Fundador no.
   · «Privacidad» abre la política pública.
   v18.8 · En la app instalada desde Microsoft Store hay compras con el sistema de pago de Microsoft (Digital Goods API):
     Pack Fundador, Trajes premium y 5 cajas, a los mismos precios que en Android. Quien juega en el navegador sigue
     sin compras y con los trajes incluidos; quien ya los tenía en PC los conserva. */
const PCED = { on: !urNative() && !UR_SRVPAGE, url: 'https://edermichell.github.io/privacidad/' };
function pcTx(t) {
  return String(t == null ? '' : t)
    .replace(/ · VER ANUNCIO/g, '').replace(/ · ver anuncio/g, '')
    .replace(/Ver anuncio: \+1 caja/g, 'Caja extra gratis')
    .replace(/Hoy ya viste 3 anuncios/g, 'Hoy ya recogiste 3 cajas extra')
    .replace(/Espera (\d+) s para el siguiente anuncio/g, 'Espera $1 s para la siguiente recompensa')
    .replace(/Cargando anuncio…/g, '');
}
if (PCED.on) {
  demoAd = () => Promise.resolve({ ok: true });            /* sin anuncio: la recompensa llega al momento */
  monInterDue = () => false;                                 /* nunca hay anuncios entre partidas */
  if (!('getDigitalGoodsService' in window)) MS.skins = true;   /* navegador: trajes premium incluidos (en la app de la Store se compran) */
  monPrivacy = () => { try { window.open(PCED.url, '_blank', 'noopener'); } catch (e) { typeof dbgc === 'function' && dbgc(e); } };
  monBuy = sku => (typeof PCS !== 'undefined' && PCS.ready) ? pcsBuy(sku) : undefined;
  monRestore = () => (typeof PCS !== 'undefined' && PCS.ready) ? pcsRestore(true) : undefined;
  { const _sm = shopMsg; shopMsg = function (t) { return _sm.call(this, pcTx(t)); }; }
  { const _wl = s100WindLabel; s100WindLabel = function (t) { const r = _wl.call(this, t ? pcTx(t) : t); const b = $('bWindAd'), s = b && b.querySelector('span'); if (s) s.textContent = pcTx(s.textContent); return r; }; }
  { const _md = monDeath; monDeath = function () { const r = _md.apply(this, arguments); const s = $('bRevive') && $('bRevive').querySelector('span'); if (s && !MS.vip) s.textContent = 'REVIVIR (UNA VEZ POR PARTIDA)'; return r; }; }
  {
    const _rs = renderShop;
    renderShop = function () {
      const r = _rs.apply(this, arguments), el = $('shop'); if (!el || el.hidden) return r;
      try {
        const store = typeof PCS !== 'undefined' && PCS.ready;
        const hd = el.querySelector('.ph b'), tag = el.querySelector('.ph span'); if (hd) hd.textContent = store ? 'TIENDA' : 'CAJAS Y TRAJES'; if (tag) tag.textContent = store ? 'MICROSOFT STORE' : 'EDICIÓN PC';
        /* «Buen anfitrión» se compra fuera: no existe en la edición PC. Sin la Store (navegador) tampoco hay compras. */
        el.querySelectorAll('.prods').forEach(pr => { if (store && !pr.querySelector('#shHostIn')) return; const h4 = pr.previousElementSibling; if (h4 && h4.tagName === 'H4' && !store) h4.remove(); pr.remove(); });
        if (store) { el.querySelectorAll('[data-sh="buy"][data-id="noads"]').forEach(b => { const row = b.closest('.prod'); if (row) row.remove(); }); const vd = el.querySelector('[data-sh="buy"][data-id="vip"]'); const sp = vd && vd.closest('.prod') && vd.closest('.prod').querySelector('span'); if (sp) sp.textContent = 'Todo en uno: todos los trajes + traje dorado Fundador, 3 cajas ahora y 2 cajas diarias en vez de 1.'; }
        el.querySelectorAll((store ? '' : '[data-sh="restore"],') + '[data-sh="skin"][data-id="fundador"]').forEach(b => { if (!(store && b.dataset.id === 'fundador' && MS.vip)) b.remove(); });
        const pv = el.querySelector('[data-sh="privacy"]'); if (pv) pv.textContent = 'Privacidad';
        el.querySelectorAll('.shn').forEach(p => { if (/Modo demo/.test(p.textContent)) p.textContent = store ? 'Edición PC: sin anuncios. Las compras se pagan con tu cuenta de Microsoft Store y son opcionales.' : 'Edición PC: sin anuncios ni compras. Los trajes premium vienen incluidos.'; });
        const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); for (let n = w.nextNode(); n; n = w.nextNode()) { const t = pcTx(n.nodeValue); if (t !== n.nodeValue) n.nodeValue = t; }
      } catch (e) { typeof dbgc === 'function' && dbgc(e); }
      return r;
    };
  }
  /* el botón TIENDA del menú y de la pausa */
  for (const id of ['bShop', 'bShopP']) { const b = $(id), s = b && b.querySelector('span'); if (s && s.firstChild && s.firstChild.nodeType === 3) s.firstChild.nodeValue = 'CAJAS'; }
  /* ayuda: la página de «gratis / tienda» describe la edición PC */
  { const hp = document.querySelector('.hp[data-t="5"]'); if (hp) hp.innerHTML = '<p><b>Edición PC: gratis, sin anuncios y sin compras.</b> El juego completo está incluido.</p><p><b>Cajas:</b> una <i>caja diaria</i> y hasta 3 cajas extra al día (Pausa → Cajas). Traen comida, medicina y munición.</p><p><b>Revivir:</b> al morir puedes volver una vez por partida con un poco de vida y protección breve.</p><p><b>Trajes:</b> los trajes premium (solo estética) vienen incluidos.</p>'; }
}
/* ===================== v18.8 · COMPRAS CON MICROSOFT STORE (Digital Goods API) =====================
   Solo en la app instalada desde Microsoft Store (Edge expone ahí getDigitalGoodsService). Los complementos se crean
   en Partner Center con estos ID de producto: «vip» y «skins» (durables) y «crates5» (consumible administrado por el
   desarrollador). Al comprar cajas se acreditan y se «consumen»; si la app se cierra a medias, al volver a abrir se
   acreditan una sola vez (se recuerda qué compras ya se entregaron). */
const PCS = { ready: false, svc: null, ids: { vip: 'vip', skins: 'skins', crates5: 'crates5' }, method: 'https://store.microsoft.com/billing', busy: false, err: '' };
function pcsDone() { try { return new Set(JSON.parse(localStorage.getItem('ur_pcs_tok') || '[]')); } catch (e) { return new Set(); } }
function pcsMark(tok) { try { const s = pcsDone(); s.add(tok); localStorage.setItem('ur_pcs_tok', JSON.stringify([...s].slice(-200))); } catch (e) { } }
const pcsSku = id => Object.keys(PCS.ids).find(k => PCS.ids[k] === id);
async function pcsInit() {
  if (!PCED.on || !('getDigitalGoodsService' in window)) return;
  try {
    PCS.svc = await window.getDigitalGoodsService(PCS.method);
    if (!PCS.svc) throw new Error('sin servicio');
    const det = await PCS.svc.getDetails(Object.values(PCS.ids));
    for (const d of det || []) { const k = pcsSku(d.itemId); if (!k || !d.price) continue;
      try { PRICES[k] = new Intl.NumberFormat('es-MX', { style: 'currency', currency: d.price.currency }).format(+d.price.value); } catch (e) { PRICES[k] = d.price.value + ' ' + d.price.currency; } }
    PCS.ready = true;
    await pcsRestore(false);
  } catch (e) {
    PCS.ready = false; PCS.err = String(e && e.message || e);
    MS.skins = true;   /* sin la Store (p. ej. Edge normal): como en el navegador, trajes incluidos */
  }
  try { updShopInfo(); if (!$('shop').hidden) renderShop(); } catch (e) { }
}
/* entrega lo comprado: durables -> se activan; cajas -> se acreditan una vez y se consumen */
async function pcsApply(list, loud) {
  const done = pcsDone(); let n = 0;
  for (const p of list || []) {
    const k = pcsSku(p.itemId); if (!k) continue;
    if (k === 'crates5') {
      if (!done.has(p.purchaseToken)) { grant('crates5'); pcsMark(p.purchaseToken); n++; }
      try { await PCS.svc.consume(p.purchaseToken); } catch (e) { typeof dbgc === 'function' && dbgc(e); }
    } else if (!MS[k]) { if (k === 'vip') { MS.vip = true; if (!done.has(p.purchaseToken)) { MS.crates += 3; pcsMark(p.purchaseToken); } } else MS[k] = true; n++; }
  }
  monSave(); if (loud) shopMsg(n ? 'Compras restauradas' : 'No hay compras nuevas que restaurar');
  return n;
}
async function pcsRestore(loud) { if (!PCS.ready) return; try { await pcsApply(await PCS.svc.listPurchases(), loud); } catch (e) { if (loud) shopMsg('La tienda no responde ahora. Inténtalo más tarde.'); } try { renderShop(); } catch (e) { } }
async function pcsBuy(sku) {
  if (!PCS.ready || PCS.busy || !PCS.ids[sku]) return;
  if (SKUS[sku].one && ((sku === 'skins' && (MS.skins || MS.vip)) || (sku === 'vip' && MS.vip))) return;
  PCS.busy = true; shopMsg('Abriendo Microsoft Store…');
  try {
    const req = new PaymentRequest([{ supportedMethods: PCS.method, data: { sku: PCS.ids[sku] } }]);
    const res = await req.show();
    const tok = res && res.details && res.details.purchaseToken;
    try { await res.complete('success'); } catch (e) { }
    if (sku === 'crates5') { if (tok && !pcsDone().has(tok)) { grant('crates5'); pcsMark(tok); } if (tok) { try { await PCS.svc.consume(tok); } catch (e) { typeof dbgc === 'function' && dbgc(e); } } }
    else { grant(sku); if (tok) pcsMark(tok); }
    shopMsg('¡Gracias por apoyar el juego!'); sfx('coin', 0);
  } catch (e) {
    const m = String(e && (e.name || e.message) || '');
    shopMsg(/Abort/i.test(m) ? 'Compra cancelada' : 'No se pudo completar la compra. Inténtalo de nuevo.');
  } finally { PCS.busy = false; }
  renderShop();
}
if (PCED.on) {
  setTimeout(pcsInit, 300);
  /* Novedades: la línea de la tienda de PC */
  try { if (UR_NEWS && UR_NEWS[0] && UR_NEWS[0].it && 'getDigitalGoodsService' in window) UR_NEWS[0].it.push('Edición PC (Microsoft Store): tienda opcional con Pack Fundador, Trajes premium y 5 cajas, pagando con tu cuenta de Microsoft. Sigue sin anuncios.'); } catch (e) { }
}
