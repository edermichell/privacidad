/* ===================== v19.0: ARMAS QUE AVISAN, LOGROS QUE NO ESTORBAN, ICONOS DE CONSTRUIR =====================
   · Desgaste: el arma avisaba solo al romperse («Tu machete se rompió») y te quedabas a puñetazos en plena pelea.
     Ahora, al bajar al 20 %, sale UN aviso (y el nombre del arma en el panel se pone rojo). Si se rompe, sacas solo
     la mejor arma de repuesto que lleves (cuerpo a cuerpo si era cuerpo a cuerpo; si era de fuego, otra con munición).
   · Logros: se quedaban 3,6 s en el centro de la pantalla, encima de la mochila, del menú de construir o de la pelea.
     Ahora esperan a que cierres la ventana abierta, en pantallas bajas son más pequeños, y si empieza una pelea
     mientras se ven, se atenúan.
   · Construir: los iconos de piezas pequeñas (valla, saco de dormir, banca…) salían diminutos porque el dibujo
     tenía mucho espacio vacío. Se recorta al dibujo: todos ocupan la tarjeta igual.
   WPN190.off / ACH190.off / PC190.off desactivan cada parte. */
const WPN190 = { off: false, last: null, lastGun: false, swaps: 0, warns: 0 };
const ACH190 = { off: false, held: 0, at: 0, stats: { held: 0 } };
const PC190 = { off: false, crop: 0 };
function wpn190Ratio(it) { const d = it && ITEMS[it.id]; if (!d || d.t !== 'wpn' || !d.dur) return 1; return (it.c == null ? d.dur : it.c) / d.dur; }
function wpn190Score(it) { const d = ITEMS[it.id]; return (d.dmg || 0) * (1 + ((d.maxHit || 1) - 1) * .5) * (.6 + .4 * Math.min(1, wpn190Ratio(it))); }
function wpn190Pick(wasGun) {
  const ws = P.inv.filter(i => { const d = ITEMS[i.id]; return d && d.t === 'wpn' && (i.c == null || i.c > 0); });
  if (!ws.length) return null;
  if (wasGun) { const g = ws.filter(i => ITEMS[i.id].gun && ((i.a | 0) > 0 || countItem(ITEMS[i.id].ammo) > 0)); if (g.length) return g.sort((a, b) => wpn190Score(b) - wpn190Score(a))[0]; }
  const m = ws.filter(i => !ITEMS[i.id].gun); if (m.length) return m.sort((a, b) => wpn190Score(b) - wpn190Score(a))[0];
  return null;
}
setInterval(() => {
  try {
    if (WPN190.off || STATE !== 'play' || !P || P.dead) { WPN190.last = null; return; }
    const e = P.eq, el = $('wpn');
    /* se rompió el arma que llevabas: sacas la de repuesto */
    const L = WPN190.last;
    if (L && !e && P.inv.indexOf(L) < 0 && L.c != null && L.c <= 0) {
      const n = wpn190Pick(WPN190.lastGun);
      if (n) { P.eq = n; WPN190.swaps++; try { sfx('pick', 0); } catch (x) { } spawnText(P.x, P.y - .4, ITEMS[n.id].n, '#cfe0ff'); say('Sacas tu ' + ITEMS[n.id].n.toLowerCase() + '.', 'tip'); }
    }
    /* aviso de desgaste (una vez por arma; vuelve a avisar si la reparas por encima del 35 %) */
    if (e && ITEMS[e.id] && ITEMS[e.id].t === 'wpn') {
      const r = wpn190Ratio(e);
      if (r > .35 && e.w190) delete e.w190;
      if (r <= .2 && r > 0 && !e.w190) {
        e.w190 = 1; WPN190.warns++;
        const nm = ITEMS[e.id].n.toLowerCase(), cinta = typeof countItem === 'function' && ITEMS.tape && countItem('tape') > 0;
        say('Tu ' + nm + ' está a punto de romperse (' + Math.round(r * 100) + ' %). ' + (cinta ? 'Repárala con la cinta (Mochila).' : 'Busca cinta para repararla o lleva otra arma.'), 'bad');
      }
      if (el) el.classList.toggle('low190', r <= .2);
    } else if (el) el.classList.remove('low190');
    WPN190.last = e || null; WPN190.lastGun = !!(e && ITEMS[e.id] && ITEMS[e.id].gun);
  } catch (x) { typeof dbgc === 'function' && dbgc(x); }
}, 250);

/* logros: esperan a que se cierre la ventana abierta (como mucho 60 s) */
{
  const _an = achNext;
  achNext = function () {
    try {
      if (!ACH190.off && !achBusy && ACHQ.length && STATE === 'play' && typeof anyPanel === 'function' && anyPanel() && !PAUSED) {
        const now = performance.now(); if (!ACH190.held) { ACH190.held = now; ACH190.stats.held++; }
        if (now - ACH190.held < 60000) { clearTimeout(ACH190.at); ACH190.at = setTimeout(() => achNext(), 500); return; }
      }
    } catch (x) { }
    ACH190.held = 0; return _an.apply(this, arguments);
  };
}

/* iconos de Construir recortados al dibujo */
{
  const _pu = pieceURL;
  pieceURL = function (c) {
    if (PC190.off || !c || c.house || PIECEURL.has(c.id)) return _pu.apply(this, arguments);
    let spr = null; try { spr = c.o === O_FENCE ? SPR.fenceM[0] : c.o === O_WALL ? SPR.wall[0][0] : c.o === O_DOOR ? SPR.door[0] : c.o === O_WIN ? SPR.win[0] : (SPR.obj[c.o] && SPR.obj[c.o][0]); } catch (x) { }
    if (!spr || !spr.width || !spr.height) return _pu.apply(this, arguments);
    try {
      const W0 = spr.width, H0 = spr.height, d = spr.getContext('2d').getImageData(0, 0, W0, H0).data;
      let x0 = W0, y0 = H0, x1 = -1, y1 = -1;
      for (let y = 0; y < H0; y++) for (let x = 0; x < W0; x++) if (d[(y * W0 + x) * 4 + 3] > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      if (x1 < 0) return _pu.apply(this, arguments);
      const m = Math.max(1, Math.round(Math.max(x1 - x0, y1 - y0) * .04)), w = x1 - x0 + 1 + m * 2, h = y1 - y0 + 1 + m * 2;
      const k = document.createElement('canvas'); k.width = w; k.height = h; const g = k.getContext('2d'); g.imageSmoothingEnabled = false;
      g.drawImage(spr, x0, y0, x1 - x0 + 1, y1 - y0 + 1, m, m, x1 - x0 + 1, y1 - y0 + 1);
      const u = k.toDataURL(); PIECEURL.set(c.id, u); PC190.crop++; return u;
    } catch (x) { return _pu.apply(this, arguments); }
  };
}
{
  const st = document.createElement('style');
  st.textContent = '#wpn.low190{color:#ff7a5a;text-shadow:0 0 6px #ff3a2a88}' +
    'body.ui188fight #achtoast.show{opacity:.38}' +
    '@media (max-height:480px){#achtoast{padding:5px 10px;gap:8px;bottom:calc(86px + env(safe-area-inset-bottom,0px))}#achtoast i{font-size:20px}#achtoast b{font-size:16px}#achtoast span{font-size:12px}}';
  document.head.appendChild(st);
}

