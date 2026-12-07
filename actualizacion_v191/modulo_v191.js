/* ===================== v19.1: FABRICAR VARIOS DE UNA VEZ =====================
   · Fabricar solo hacía UNA unidad por pulsación: para hacer 10 vendas o 20 flechas había que pulsar, esperar la
     barra y volver a pulsar cada vez. Ahora, junto a «Fabricar», salen «×5» y «Todos (N)»: el personaje fabrica una
     tras otra mientras tenga materiales. La barra muestra «Fabricando… 2/5».
   · Se para solo si te mueves, te golpean, te quedas sin materiales, te alejas de la mesa o lo cancelas
     pulsando otra vez el botón (que pasa a decir «Parar»).
   CR191.off desactiva todo. */
const CR191 = { off: false, id: null, left: 0, done: 0, total: 0, stats: { batches: 0, items: 0, stops: 0 } };
function cr191Max(r) {
  if (!r || r.place || !r.out || !canCraft(r)) return 0;
  let m = 999; for (const [id, n] of r.in) m = Math.min(m, Math.floor(countItem(id) / n));
  return Math.max(0, m);
}
function cr191Stop(why) {
  if (!CR191.id) return;
  if (why && CR191.done > 0) say('Fabricaste ' + CR191.done + ' de ' + CR191.total + (why === 'mat' ? ' (sin materiales)' : why === 'mesa' ? ' (lejos de la mesa)' : ''), why === 'ok' ? 'good' : 'tip');
  CR191.stats.stops++; CR191.id = null; CR191.left = 0; CR191.done = 0; CR191.total = 0;
  try { if (!$('craft').hidden) UI.renderCraft(); } catch (e) { }
}
function cr191Start(id, n) {
  const r = RECIPES.find(q => q.id === id); const m = cr191Max(r);
  if (!m || P.act) { craft(id); return; }
  n = Math.min(n, m);
  CR191.id = id; CR191.left = n; CR191.done = 0; CR191.total = n; CR191.stats.batches++;
  craft(id);
  if (!P.act) cr191Stop();
}
/* cada unidad: al terminar la barra, la siguiente */
{
  const _sa = startAct;
  startAct = function (name, dur, cb, o) {
    if (CR191.off || !CR191.id || name !== 'Fabricando…') return _sa.apply(this, arguments);
    const id = CR191.id, nm = 'Fabricando… ' + (CR191.done + 1) + '/' + CR191.total;
    const ok = _sa.call(this, nm, dur, function () {
      const quiet = CR191.id === id;
      let r0; if (quiet) { r0 = say; say = function (t, k) { if (typeof t === 'string' && t.indexOf('Fabricaste: ') === 0 && CR191.total > 1) return; return r0.apply(this, arguments); }; }
      try { cb.apply(this, arguments); } finally { if (r0) say = r0; }
      if (CR191.id !== id) return;
      CR191.done++; CR191.left--; CR191.stats.items++;
      if (CR191.left <= 0) { CR191.id = null; CR191.left = 0; if (CR191.total > 1) say('Fabricaste: ' + RECIPES.find(q => q.id === id).n + ' ×' + CR191.done, 'good'); CR191.done = CR191.total = 0; return; }
      setTimeout(() => {
        if (CR191.id !== id) return;
        const r = RECIPES.find(q => q.id === id);
        if (!P || P.dead || P.sleep || STATE !== 'play') { cr191Stop(); return; }
        if (P.act) { cr191Stop('x'); return; }
        if (!canCraft(r)) { cr191Stop(r.st && stnOn() && !nearStation(r.st) ? 'mesa' : 'mat'); return; }
        craft(id); if (!P.act) { cr191Stop('x'); return; }
        try { if (!$('craft').hidden) UI.renderCraft(); } catch (x) { }
      }, 140);
    }, o);
    return ok;
  };
}
/* si la barra se corta (te mueves, te golpean…), el lote se para */
setInterval(() => {
  try {
    if (!CR191.id) return;
    if (!P || P.dead || STATE !== 'play') { cr191Stop(); return; }
    if (!P.act) { setTimeout(() => { if (CR191.id && !P.act) cr191Stop('x'); }, 400); return; }
    if (P.act.name.indexOf('Fabricando…') !== 0) cr191Stop('x');
  } catch (e) { typeof dbgc === 'function' && dbgc(e); }
}, 300);
/* botones ×5 / Todos / Parar en el detalle de la receta */
{
  const _rc = UI.renderCraft;
  UI.renderCraft = function () {
    const r = _rc.apply(this, arguments);
    try {
      if (CR191.off) return r;
      const box = document.querySelector('#craft .idet .dact'), b = box && box.querySelector('button[data-a="craft"]');
      if (!b) return r;
      const id = b.dataset.id, rc = RECIPES.find(q => q.id === id), m = cr191Max(rc);
      const row = document.createElement('div'); row.className = 'cr191';
      if (CR191.id === id) row.innerHTML = '<button data-a="cr191stop" data-id="' + id + '" class="stop">Parar (' + CR191.done + '/' + CR191.total + ')</button>';
      else if (m >= 2) row.innerHTML = (m > 5 ? '<button data-a="cr191" data-id="' + id + '" data-n="5">×5</button>' : '') + '<button data-a="cr191" data-id="' + id + '" data-n="' + m + '">Todos (' + m + ')</button>';
      if (CR191.id === id) b.disabled = true;
      if (row.innerHTML) box.appendChild(row);
    } catch (e) { typeof dbgc === 'function' && dbgc(e); }
    return r;
  };
}
document.addEventListener('click', e => {
  const b = e.target.closest && e.target.closest('button[data-a^="cr191"]'); if (!b || !P || CR191.off) return;
  try { sfx('click', 0); } catch (x) { }
  if (b.dataset.a === 'cr191stop') { if (P.act && P.act.name.indexOf('Fabricando…') === 0) P.act = null; cr191Stop('x'); return; }
  cr191Start(b.dataset.id, +b.dataset.n || 1);
  try { UI.renderCraft(); } catch (x) { }
});
{
  const st = document.createElement('style');
  st.textContent = '.cr191{display:flex;gap:6px}.cr191 button{flex:1;padding:7px 8px;font:inherit;font-size:14px;font-weight:bold;background:linear-gradient(#3b6f36,#24502a);border:1px solid #000;color:#e8ffd8;border-radius:6px;box-shadow:inset 0 1px 0 #ffffff22,0 2px 0 #000;cursor:pointer}' +
    '.cr191 button:hover{filter:brightness(1.15)}.cr191 button.stop{background:linear-gradient(#8a3a2a,#5a2418);color:#ffe2d8}';
  document.head.appendChild(st);
}

/* ===================== v19.1: TUTORIAL QUE RECUERDA LO QUE YA HICISTE =====================
   · Los pasos van en orden: si abrías la Mochila (o Fabricar, o Construir) antes de llegar a ese paso, luego te lo
     volvía a pedir. Ahora se recuerda y el paso se da por hecho al llegar.
   · «Come o bebe» solo contaba si bajabas el hambre por debajo de la del principio de la partida: si comías ya
     hambriento (el hambre sube con el tiempo) no se completaba nunca. Ahora cuenta cualquier comida o bebida. */
const TUT191 = { off: false, h: null, t: null };
function tut191F() { if (!MX.t191) MX.t191 = {}; return MX.t191; }
setInterval(() => {
  try {
    if (TUT191.off || STATE !== 'play' || !P || P.dead || !MX) { TUT191.h = TUT191.t = null; return; }
    const f = tut191F();
    if (!$('inv').hidden) f.inv = 1;
    if (!$('craft').hidden) f.craft = 1;
    if (!$('build').hidden || (typeof BLD !== 'undefined' && BLD.on)) f.build = 1;
    if (TUT191.h != null && (P.hun < TUT191.h - 1.5 || P.thi < TUT191.t - 1.5)) f.eat = 1;
    TUT191.h = P.hun; TUT191.t = P.thi;
  } catch (e) { typeof dbgc === 'function' && dbgc(e); }
}, 250);
{
  const K = { 'Revisa tu mochila': 'inv', 'Come o bebe': 'eat', 'Mira qué puedes fabricar': 'craft', 'Piensa en tu base': 'build' };
  for (const s of TUT) { const k = K[s.n]; if (!k) continue; const t0 = s.t; s.t = () => { try { if (!TUT191.off && MX && MX.t191 && MX.t191[k]) return true; } catch (e) { } return t0(); }; }
}

/* ===================== v19.1: EN LA FOGATA, COCINAS TODO DE UNA VEZ =====================
   · Antes, cada pulsación de USAR en la fogata hervía UNA botella o asaba UN trozo de carne. Ahora sigue sola con
     lo siguiente (primero el agua, luego lo crudo) mientras no te muevas ni te golpeen. La barra dice cuántos quedan. */
const FIRE191 = { off: false, stats: { chain: 0 } };
function fire191Left() { let n = 0; for (const i of P.inv) { if (i.id === 'dwater' || (ITEMS[i.id] && ITEMS[i.id].raw)) n += (ITEMS[i.id].stack ? (i.n || 1) : 1); } return n; }
function fire191Near() { return fires.some(f => f.kind === 'camp' && Math.hypot(f.x - P.x, f.y - P.y) < 1.8); }
{
  const _uf = useFire;
  useFire = function () {
    const r = _uf.apply(this, arguments);
    try {
      const a = P.act;
      if (!FIRE191.off && a && (a.name === 'Hirviendo agua…' || a.name === 'Cocinando…')) {
        const left = fire191Left() - 1; if (left > 0) a.name += ' (quedan ' + left + ')';
        const cb = a.cb;
        a.cb = function () {
          cb.apply(this, arguments);
          setTimeout(() => {
            try { if (!FIRE191.off && STATE === 'play' && P && !P.dead && !P.sleep && !P.act && fire191Left() > 0 && fire191Near()) { FIRE191.stats.chain++; useFire(); } } catch (e) { typeof dbgc === 'function' && dbgc(e); }
          }, 150);
        };
      }
    } catch (e) { typeof dbgc === 'function' && dbgc(e); }
    return r;
  };
}

/* ===================== v19.1: ARMA DE REPUESTO AUNQUE SE ROMPA NADA MÁS SACARLA =====================
   · La 19.0 vigilaba el arma cada 250 ms: si se rompía justo después de sacarla (antes de ese primer vistazo), no
     se enteraba y te quedabas sin arma. Ahora se apunta en el mismo momento en que se rompe. */
{
  const _ri = removeItem;
  removeItem = function (it, n) {
    try {
      if (!WPN190.off && it && it === P.eq && ITEMS[it.id] && ITEMS[it.id].t === 'wpn' && it.c != null && it.c <= 0) { WPN190.last = it; WPN190.lastGun = !!ITEMS[it.id].gun; }
    } catch (e) { typeof dbgc === 'function' && dbgc(e); }
    return _ri.apply(this, arguments);
  };
}

/* ===================== v19.1: LLENAR TODAS LAS BOTELLAS DE UNA VEZ =====================
   · En el barril de lluvia, el estanque o el pozo cada pulsación llenaba UNA botella. Ahora sigue sola con las
     demás botellas vacías mientras no te muevas y quede agua. La barra dice cuántas quedan. */
const FILL191 = { off: false, stats: { chain: 0 } };
function fill191Start(sa, self, dur, cb, o, chained) {
  const nb = countItem('bottle'), x0 = P.x, y0 = P.y;
  return sa.call(self, 'Llenando botella…' + (nb > 1 ? ' (quedan ' + (nb - 1) + ')' : ''), dur, function () {
    const b0 = countItem('bottle');
    let s0 = null; if (chained) { s0 = say; say = function () { }; }
    try { cb.apply(this, arguments); } finally { if (s0) say = s0; }
    if (countItem('bottle') >= b0) { if (chained) say('No queda más agua aquí', 'tip'); return; }
    if (countItem('bottle') <= 0) return;
    setTimeout(() => {
      try {
        if (FILL191.off || STATE !== 'play' || !P || P.dead || P.sleep || P.act || P.drive) return;
        if (Math.hypot(P.x - x0, P.y - y0) > .3) return;
        FILL191.stats.chain++; fill191Start(sa, self, dur, cb, o, true);
      } catch (e) { typeof dbgc === 'function' && dbgc(e); }
    }, 150);
  }, o);
}
{
  const _sa = startAct;
  startAct = function (name, dur, cb, o) {
    if (FILL191.off || name !== 'Llenando botella…' || typeof cb !== 'function' || P.act) return _sa.apply(this, arguments);
    return fill191Start(_sa, this, dur, cb, o, false);
  };
}
