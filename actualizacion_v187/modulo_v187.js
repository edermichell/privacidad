/* ===================== v18.7: MANDO COMPLETO (Xbox o genérico · PC y Android) =====================
   1) Menús, paneles y ventanas con el mando: cruceta o stick izquierdo para moverse (un recuadro marca la opción),
      A = aceptar, B = volver (como Esc), stick derecho = desplazar textos largos. Sirve en el menú principal, Ajustes,
      pausa, mochila, fabricar, construir, mapa, diálogos, tienda/cajas, muerte, novedades, multijugador…
      Se activa solo cuando hay un menú o ventana delante; jugando, el mando sigue moviendo al personaje.
   2) Construir con el mando: A coloca, X gira, B sale (antes B rodaba y X recargaba).
   3) Android: la app (Java) lee el mando y el juego lo consulta en cada cuadro (el WebView no trae la API Gamepad).
   4) Avisos con «[A]» en vez de «E», controles táctiles ocultos mientras usas el mando y vibración del mando si la tiene. */
const PAD187 = { off: false, cur: null, prev: [], rep: { d: '', t: 0 }, last: 0, stats: { moves: 0, press: 0, back: 0, bld: 0 } };

/* ---------- 3) Android: mando leído por la app ---------- */
{
  const hasBridge = () => { try { return urNative() && typeof window.AndroidMonet.pad === 'function'; } catch (e) { return false; } };
  if (hasBridge()) {
    let cache = null, cacheT = -1, was = false;
    const read = () => {
      const now = performance.now(); if (now - cacheT < 4) return cache; cacheT = now;
      let s = ''; try { s = String(window.AndroidMonet.pad() || ''); } catch (e) { s = ''; }
      if (!s) { cache = null; return null; }
      const p = s.split('|'), bits = +p[1] | 0, ax = (p[2] || '').split(',').map(Number), trg = [+p[3] || 0, +p[4] || 0];
      const buttons = []; for (let i = 0; i < 17; i++) { const on = !!(bits & (1 << i)); let v = on ? 1 : 0; if (i === 6) v = Math.max(v, trg[0]); if (i === 7) v = Math.max(v, trg[1]); buttons.push({ pressed: on || v > .5, value: v }); }
      cache = { id: p[0] || 'Mando', index: 0, connected: true, mapping: 'standard', timestamp: now, axes: [ax[0] || 0, ax[1] || 0, ax[2] || 0, ax[3] || 0], buttons };
      return cache;
    };
    try { Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => { const g = read(); return g ? [g] : []; } }); } catch (e) { typeof dbgc === 'function' && dbgc(e); }
    setInterval(() => {
      const g = read(), on = !!g;
      if (on && !was) { const e = new Event('gamepadconnected'); e.gamepad = g; window.dispatchEvent(e); }
      else if (!on && was) { const e = new Event('gamepaddisconnected'); e.gamepad = null; window.dispatchEvent(e); }
      was = on;
    }, 500);
  }
}

/* ---------- utilidades ---------- */
function pad187G() { if (PAD187.off) return null; try { const g = padList()[0]; return g || null; } catch (e) { return null; } }
const pad187B = (g, i) => !!(g && g.buttons[i] && g.buttons[i].pressed);
function pad187Center() {   /* ¿hay una ventana delante del juego? (el centro de la pantalla no es el lienzo) */
  try { const e = document.elementFromPoint(innerWidth / 2, innerHeight / 2); return !!e && e.id !== 'c' && !(e.closest && e.closest('#touch')); } catch (er) { return false; }
}
function pad187Nav() { return STATE !== 'play' || PAUSED || (typeof anyPanel === 'function' && anyPanel()) || pad187Center(); }
const PAD187_SEL = 'button,a[href],input,select,textarea,[data-sh],[data-a],[data-s100],[data-room],[role="button"],.mbs,.mbp,summary';
function pad187Visible(e) {
  if (!e || e.disabled || e.closest('[hidden]') || e.closest('#touch')) return false;
  const r = e.getBoundingClientRect(); if (r.width < 6 || r.height < 6 || r.bottom < 0 || r.right < 0 || r.top > innerHeight || r.left > innerWidth) return false;
  const cs = getComputedStyle(e); if (cs.visibility === 'hidden' || cs.display === 'none' || +cs.opacity === 0 || cs.pointerEvents === 'none') return false;
  /* que no lo tape otra ventana: el punto central (dentro de la pantalla) debe ser él o algo suyo */
  const x = Math.min(innerWidth - 2, Math.max(1, r.left + r.width / 2)), y = Math.min(innerHeight - 2, Math.max(1, r.top + Math.min(r.height / 2, 20)));
  const h = document.elementFromPoint(x, y); return !!h && (h === e || e.contains(h) || h.contains(e));
}
function pad187Items() {
  const out = []; const seen = new Set();
  for (const e of document.querySelectorAll(PAD187_SEL)) {
    const t = e.closest('button,a[href],[data-sh],[data-a],[data-room],[role="button"]') || e;   /* el botón entero, no su texto */
    if (seen.has(t)) continue; seen.add(t);
    if (pad187Visible(t)) out.push(t);
  }
  return out;
}
function pad187Pick(items) {   /* primera opción: la principal (botón destacado) o la primera de arriba a la izquierda */
  return items.find(e => e.matches('.mbp:not(.rev),.pri,.gold')) || items.slice().sort((a, b) => { const A = a.getBoundingClientRect(), B = b.getBoundingClientRect(); return (A.top - B.top) || (A.left - B.left); })[0] || null;
}
function pad187Focus(e) {
  if (PAD187.cur && PAD187.cur !== e) PAD187.cur.classList.remove('pad187');
  PAD187.cur = e || null; if (!e) return;
  e.classList.add('pad187');
  try { e.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (er) { }
}
function pad187Move(dir) {
  const items = pad187Items(); if (!items.length) return;
  const cur = PAD187.cur && items.includes(PAD187.cur) ? PAD187.cur : null;
  if (!cur) { pad187Focus(pad187Pick(items)); return; }
  const a = cur.getBoundingClientRect(), ax = a.left + a.width / 2, ay = a.top + a.height / 2;
  const v = { u: [0, -1], d: [0, 1], l: [-1, 0], r: [1, 0] }[dir];
  let best = null, bs = 1e9;
  for (const e of items) {
    if (e === cur) continue; const b = e.getBoundingClientRect();
    /* distancia al borde más cercano en la dirección, castigando el desvío lateral */
    const bx = Math.max(b.left, Math.min(ax, b.right)), by = Math.max(b.top, Math.min(ay, b.bottom));
    const dx = (v[0] ? (b.left + b.width / 2) : bx) - ax, dy = (v[1] ? (b.top + b.height / 2) : by) - ay;
    const along = dx * v[0] + dy * v[1]; if (along <= 4) continue;
    const side = Math.abs(dx * v[1]) + Math.abs(dy * v[0]);
    const s = along + side * 2.2; if (s < bs) { bs = s; best = e; }
  }
  if (best) { pad187Focus(best); PAD187.stats.moves++; try { sfx('click', 0); } catch (e) { } }
}
function pad187Press() {
  const items = pad187Items(), e = PAD187.cur && items.includes(PAD187.cur) ? PAD187.cur : null;
  if (!e) { pad187Focus(pad187Pick(items)); return; }
  PAD187.stats.press++;
  if (e.matches('input[type=text],input:not([type]),textarea')) { e.focus(); return; }
  if (e.matches('input[type=range]')) { e.focus(); return; }
  if (e.matches('input[type=checkbox]')) { e.click(); return; }
  e.click();
}
function pad187Back() {
  PAD187.stats.back++;
  const ev = new KeyboardEvent('keydown', { code: 'Escape', key: 'Escape', bubbles: true, cancelable: true });
  (document.activeElement && document.activeElement !== document.body ? document.activeElement : document.body).dispatchEvent(ev);   /* sube hasta document y window, como una tecla de verdad */
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
}
function pad187Scroll(dy) {
  let el = PAD187.cur; const can = n => n && n.scrollHeight > n.clientHeight + 4 && /(auto|scroll)/.test(getComputedStyle(n).overflowY);
  while (el && !can(el)) el = el.parentElement;
  if (!el) { const h = document.elementFromPoint(innerWidth / 2, innerHeight / 2); el = h; while (el && !can(el)) el = el.parentElement; }
  if (el) el.scrollTop += dy;
}
/* en un campo de texto el valor de los deslizadores se cambia con izquierda/derecha */
function pad187Range(e, s) { if (!e || !e.matches('input[type=range]')) return false; const st = +e.step || 1; e.value = Math.max(+e.min || 0, Math.min(+e.max || 100, +e.value + s * st)); e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); return true; }

/* ---------- 1) bucle de navegación (propio: también corre en el menú) ---------- */
function pad187Tick() {
  requestAnimationFrame(pad187Tick);
  const g = pad187G(); if (!g) { if (PAD187.cur) pad187Focus(null); return; }
  const now = performance.now(), B = i => pad187B(g, i), prev = PAD187.prev;
  const edge = i => { const n = B(i), o = !!prev[i]; return n && !o; };
  const nav = pad187Nav(), any = g.buttons.some(b => b && b.pressed) || g.axes.some(a => Math.abs(a) > .5);
  if (any) { PC186.src = 'pad'; PAD187.last = now; }
  document.body.classList.toggle('pad187on', PC186.src === 'pad');
  if (!nav || PC186.src !== 'pad' || (typeof GRAB !== 'undefined' && GRAB.cur)) {
    if (PAD187.cur) pad187Focus(null);
    for (let i = 0; i < 17; i++) prev[i] = B(i); return;
  }
  /* dirección: cruceta o stick (con repetición al mantener) */
  const lx = g.axes[0] || 0, ly = g.axes[1] || 0;
  let d = B(12) || ly < -.6 ? 'u' : B(13) || ly > .6 ? 'd' : B(14) || lx < -.6 ? 'l' : B(15) || lx > .6 ? 'r' : '';
  if (d) {
    if (d !== PAD187.rep.d) { PAD187.rep.d = d; PAD187.rep.t = now + 380; if (!((d === 'l' || d === 'r') && pad187Range(PAD187.cur, d === 'l' ? -1 : 1))) pad187Move(d); }
    else if (now >= PAD187.rep.t) { PAD187.rep.t = now + 110; if (!((d === 'l' || d === 'r') && pad187Range(PAD187.cur, d === 'l' ? -1 : 1))) pad187Move(d); }
  } else PAD187.rep.d = '';
  if (!PAD187.cur || !document.contains(PAD187.cur) || !pad187Visible(PAD187.cur)) { const it = pad187Items(); if (it.length) pad187Focus(pad187Pick(it)); else pad187Focus(null); }
  if (edge(0)) pad187Press();
  if (edge(1) || (edge(9) && STATE === 'play' && !PAUSED)) pad187Back();
  else if (edge(9) && STATE === 'play' && PAUSED && $('pause') && !$('pause').hidden) { setPause(false); PAD.prev[9] = true; }   /* en pausa el juego no lee el mando: Start quita la pausa desde aquí */
  const ry = g.axes[3] || 0; if (Math.abs(ry) > .3) pad187Scroll(ry * 22);
  for (let i = 0; i < 17; i++) prev[i] = B(i);
}
requestAnimationFrame(pad187Tick);
/* ratón o pantalla: el recuadro desaparece */
window.addEventListener('pointerdown', e => { if (e.isTrusted && PAD187.cur) pad187Focus(null); }, true);

/* ---------- jugando: el juego no recibe el mando mientras hay una ventana delante; construir con el mando ---------- */
{
  const _pp = padPoll;
  padPoll = function () {
    if (PAD187.off) return _pp.apply(this, arguments);
    const g = pad187G(); if (!g || STATE !== 'play') return _pp.apply(this, arguments);
    if (PAUSED) return _pp.apply(this, arguments);   /* en pausa solo Start (lo maneja el original) */
    if (pad187Nav() && !(typeof GRAB !== 'undefined' && GRAB.cur)) {   /* ventana delante: el mando es de la ventana */
      for (let i = 0; i < 17; i++) PAD.prev[i] = pad187B(g, i);
      if (PAD.atk) { IN.atk = false; PAD.atk = false; } return { x: 0, y: 0, run: false };
    }
    if (typeof BLD !== 'undefined' && BLD.on) {   /* construir: B sale, X gira (A coloca: ya lo hace «usar») */
      const e = i => pad187B(g, i) && !PAD.prev[i];
      if (e(1)) { bldCancel(); PAD187.stats.bld++; PAD.prev[1] = true; }
      if (e(2)) { bldRotate(); PAD187.stats.bld++; PAD.prev[2] = true; }
    }
    return _pp.apply(this, arguments);
  };
}
/* ---------- 4) vibración del mando (si la tiene) ---------- */
{
  const _vb = typeof vibrate === 'function' ? vibrate : null;
  if (_vb) vibrate = function (ms) {
    try { const g = PC186.src === 'pad' ? pad187G() : null, va = g && g.vibrationActuator; if (va && va.playEffect) va.playEffect('dual-rumble', { duration: Math.min(400, ms | 0), strongMagnitude: .55, weakMagnitude: .35 }).catch(() => { }); } catch (e) { }
    return _vb.apply(this, arguments);
  };
}
/* estilos: recuadro del mando y controles táctiles ocultos mientras se usa */
{
  const st = document.createElement('style');
  st.textContent = '.pad187{outline:4px solid #f2a84a!important;outline-offset:3px!important;box-shadow:0 0 0 7px rgba(0,0,0,.55),0 0 22px rgba(242,168,74,.75)!important;position:relative;z-index:2}' +
    'body.pad187on #touch,body.pad187on #joyzone{display:none!important}';
  document.head.appendChild(st);
}
