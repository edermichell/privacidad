/* ===================== v18.8: PANTALLA DESPEJADA EN COMBATE Y PANELES MÁS LEGIBLES =====================
   Jugando en el teléfono, en plena pelea se juntaban el tutorial, 2-3 avisos y el cartel de logro encima del personaje.
   1) En combate (un zombi te persigue cerca o te agarra): el tutorial se reduce a su título, los avisos se atenúan
      (los de peligro no) y los logros esperan a que termine la pelea (como mucho 25 s) para no tapar la acción.
   2) Pantallas bajas (teléfono en horizontal): como mucho 2 avisos a la vez (antes 4).
   3) Fabricar: los nombres de las mesas ya no se cortan con «…»; las pestañas que no caben se marcan con un
      degradado a la derecha (se pueden deslizar).
   4) Rendimiento: el presupuesto de la caché de sprites ya no consulta la memoria en cada sprite nuevo (cada 2 s). */
const UI188 = { off: false, fight: false, calm: 0, held: 0, at: 0, stats: { fight: 0, achHeld: 0, trim: 0 } };
function ui188Danger() {
  if (STATE !== 'play' || PAUSED || !P || P.dead) return false;
  if (typeof GRAB !== 'undefined' && GRAB.cur) return true;
  for (const z of Z) { if (z.st === 'chase' && Math.abs(z.x - P.x) < 7 && Math.abs(z.y - P.y) < 7 && Math.hypot(z.x - P.x, z.y - P.y) < 7) return true; }
  return false;
}
setInterval(() => {
  if (UI188.off) { if (UI188.fight) { UI188.fight = false; document.body.classList.remove('ui188fight'); } return; }
  const now = performance.now(), d = ui188Danger();
  if (d) { if (!UI188.fight) UI188.stats.fight++; UI188.fight = true; UI188.calm = now + 2500; }
  else if (UI188.fight && now > UI188.calm) UI188.fight = false;
  document.body.classList.toggle('ui188fight', UI188.fight);
}, 250);
/* logros: esperan a que termine la pelea */
{
  const _an = achNext;
  achNext = function () {
    if (!UI188.off && UI188.fight && !achBusy && ACHQ.length) {
      const now = performance.now(); if (!UI188.held) { UI188.held = now; UI188.stats.achHeld++; }
      if (now - UI188.held < 25000) { clearTimeout(UI188.at); UI188.at = setTimeout(() => achNext(), 600); return; }
    }
    UI188.held = 0; return _an.apply(this, arguments);
  };
}
/* avisos: como mucho 2 en pantallas bajas */
{
  const _s = say;
  say = function () {
    const r = _s.apply(this, arguments);
    try { if (!UI188.off && innerHeight <= 480) { const box = $('toasts'); while (box && box.children.length > 2) { box.removeChild(box.firstChild); UI188.stats.trim++; } } } catch (e) { }
    return r;
  };
}
/* presupuesto de caché: consulta la memoria cada 2 s, no en cada sprite */
{ const _b = spriteCacheBudgetBytes; let v = 0, t = -1e9; spriteCacheBudgetBytes = function () { const n = performance.now(); if (n - t > 2000) { v = _b(); t = n; } return v; }; }
/* pestañas que no caben: degradado a la derecha */
setInterval(() => {
  if (UI188.off) return;
  for (const el of document.querySelectorAll('.itabs')) { if (!el.offsetParent) continue; el.classList.toggle('of188', el.scrollWidth - el.clientWidth - el.scrollLeft > 4); }
}, 400);
{
  const st = document.createElement('style');
  st.textContent = '#tut,#toasts .toast{transition:opacity .25s}' +
    'body.ui188fight #tutD,body.ui188fight #tut .tbar,body.ui188fight #tutX{display:none!important}body.ui188fight #tut{opacity:.82}' +
    'body.ui188fight #toasts .toast:not(.bad){opacity:.5}' +
    '#craft .eqs span{white-space:normal;overflow:visible;text-overflow:clip;line-height:1.05}' +
    '.itabs.of188{-webkit-mask-image:linear-gradient(90deg,#000 86%,transparent);mask-image:linear-gradient(90deg,#000 86%,transparent)}';
  document.head.appendChild(st);
}
