/* ===================== v18.6: MANDO Y RATÓN (edición PC y mandos en Android) =====================
   1) Agarrón con mando: cualquier botón cuenta como forcejeo; con «Forcejeo fácil», mantener uno pulsado.
   2) Stick derecho = apuntar (igual que el ratón): el personaje mira hacia donde empujas; al soltarlo vuelve a mirar
      hacia donde camina (antes el mando solo podía atacar hacia donde andabas).
   3) Rueda del ratón sobre el juego = cambiar de arma (abajo: siguiente; arriba: anterior).
   4) Los avisos del agarrón dicen qué pulsar según lo último que usaste: pantalla, teclado/ratón o mando.
   (B rueda y LT corre: cambiado directamente en padPoll.) */
const PC186 = { off: false, src: '', aim: false, wT: 0, stats: { padTap: 0, aim: 0, wheel: 0 } };
{
  window.addEventListener('pointerdown', e => { PC186.src = e.pointerType === 'touch' ? 'touch' : 'kb'; }, true);
  window.addEventListener('keydown', () => { PC186.src = 'kb'; }, true);
}
function pc186Pad() { if (PC186.off || !PAD.on) return null; const g = padList()[0]; return g || null; }
/* texto de «cómo forcejear» según lo último que usaste */
function pc186How(easy) {
  if (PC186.src === 'pad' && PAD.on) return easy ? 'Mantén pulsado un botón del mando' : 'Pulsa botones del mando rápido';
  if (IN.touch && PC186.src !== 'kb') return easy ? 'Mantén el dedo en la pantalla' : 'Toca la pantalla rápido';
  return easy ? 'Mantén pulsada una tecla' : 'Pulsa teclas o haz clic rápido';
}
{
  const _pp = padPoll;
  padPoll = function () {
    const g = pc186Pad(); if (!g) return _pp.apply(this, arguments);
    if (g.buttons.some(b => b && b.pressed) || g.axes.some(a => Math.abs(a) > .5)) PC186.src = 'pad';
    /* 1) agarrado: los botones del mando son forcejeo (y no hacen nada más) */
    if (typeof GRAB !== 'undefined' && GRAB.cur && STATE === 'play' && !PAUSED) {
      let n = 0, held = false;
      for (let i = 0; i < g.buttons.length; i++) { const p = !!(g.buttons[i] && g.buttons[i].pressed); if (i !== 9) { if (p) held = true; if (p && !PAD.prev[i]) n++; } PAD.prev[i] = p; }
      if (n) { ur180Tap(1); PC186.stats.padTap++; }
      if (typeof GE182 !== 'undefined') { if (held) GE182.keys.add('PAD'); else GE182.keys.delete('PAD'); }
      if (PAD.atk) { IN.atk = false; PAD.atk = false; }
      if (g.buttons[9] && g.buttons[9].pressed && !PC186.st9) setPause(true); PC186.st9 = !!(g.buttons[9] && g.buttons[9].pressed);
      return { x: 0, y: 0, run: false };
    }
    if (typeof GE182 !== 'undefined') GE182.keys.delete('PAD');
    const r = _pp.apply(this, arguments);
    /* 2) stick derecho: apuntar */
    if (r && STATE === 'play' && !PAUSED && P) {
      const rx = g.axes[2] || 0, ry = g.axes[3] || 0;
      if (Math.hypot(rx, ry) > .35) {
        const s = w2s(P.x, P.y), l = Math.hypot(rx, ry);
        IN.mx = (s[0] + rx / l * 90) * SC; IN.my = (s[1] - 10 + ry / l * 90) * SC; IN.mouseT = 0; PC186.aim = true; PC186.stats.aim++;
      } else if (PC186.aim) { PC186.aim = false; IN.mouseT = 99; }
    }
    return r;
  };
}
/* 3) rueda = cambiar de arma */
function pc186Prev() {
  const ws = P.inv.filter(i => ITEMS[i.id].t === 'wpn'); if (!ws.length) { say('No tienes armas'); return; }
  const k = ws.indexOf(P.eq); P.eq = k < 0 ? ws[ws.length - 1] : (k === 0 ? null : ws[k - 1]); sfx('pick', 0);
  spawnText(P.x, P.y, P.eq ? ITEMS[P.eq.id].n : 'Puños', '#cfe0ff');
}
cvsEl.addEventListener('wheel', e => {
  if (PC186.off || STATE !== 'play' || PAUSED || !P || P.dead || (typeof anyPanel === 'function' && anyPanel()) || (typeof GRAB !== 'undefined' && GRAB.cur)) return;
  e.preventDefault(); const now = performance.now(); if (now - PC186.wT < 140 || !e.deltaY) return; PC186.wT = now; PC186.stats.wheel++;
  if (e.deltaY > 0) cycleWeapon(); else pc186Prev();
}, { passive: false });
/* 4) textos del agarrón según el dispositivo */
{
  /* se actualiza mientras dura el agarrón: si empiezas con el mando, el aviso lo dice al primer botón */
  const fix = () => { const s = document.querySelector('#grab180 span'); if (!s || !GRAB.cur) return; const t = pc186How(!!OPT.grabEasy) + ' para soltarte'; if (s.textContent !== t) s.textContent = t; };
  const _gu = ur180Ui; ur180Ui = function () { const r = _gu.apply(this, arguments); try { if (!PC186.off) fix(); } catch (e) { } return r; };
  const _gs = ur180Start; ur180Start = function () { const r = _gs.apply(this, arguments); try { if (!PC186.off) fix(); } catch (e) { } return r; };
  const _tp = tip; tip = function (id, msg) { if (id === 'grab180' && !PC186.off) msg = 'Nuevo: un zombi te puede AGARRAR. ' + pc186How(false).replace(' rápido', '') + ' muy rápido para soltarte; si no, te muerde. Rodar a tiempo lo evita.'; return _tp.call(this, id, msg); };
}
/* aviso al conectar un mando: los controles, una vez */
window.addEventListener('gamepadconnected', () => { try { if (P && typeof tip === 'function') tip('pad186', 'Mando: stick izq. mover · stick der. apuntar · RT atacar · A usar · B rodar · LT correr · X recargar · Y cambiar arma. Todo en Ajustes → Controles.'); } catch (e) { } });
