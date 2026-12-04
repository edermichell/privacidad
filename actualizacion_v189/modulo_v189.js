/* ===================== v18.9: SPRITES DE PERSONAJES RECORTADOS (memoria y pintado) =====================
   Cada sprite de persona/zombi se creaba en un cuadro de 56×56 (×RS) y la figura ocupa ~12 %. Ahora se recorta a la
   figura (+1 px de margen, alineado a la rejilla de píxeles) y se ajusta su punto de apoyo (ox/oy): se dibuja igual,
   pero la caché ocupa ~8 veces menos memoria y cada personaje es un dibujo más pequeño de pintar.
   Las tres vistas de interfaz que usan el cuadro completo (retrato de diálogo, vista previa y retrato de la mochila)
   piden una copia a tamaño completo (sprFull189). */
const SPR189 = { off: false, n: 0, saved: 0, bb: null };
/* El sombreado (humanShade) ya recorre todos los píxeles de la figura: ahí mismo se anotan sus bordes, así el recorte
   no necesita leer la imagen otra vez (leerla costaba más de lo que ahorraba). */
{
  const _hsd = humanShade;
  humanShade = function (cn, o) {
    if (SPR189.off) return _hsd.apply(this, arguments);
    const W_ = cn.width, H_ = cn.height, g = cn.getContext('2d'), im = g.getImageData(0, 0, W_, H_), d = im.data, a0 = new Uint8Array(W_ * H_);
    let bx0 = W_, by0 = H_, bx1 = -1, by1 = -1;
    for (let i = 0, y = 0, x = 0; i < a0.length; i++) { const al = d[i * 4 + 3]; a0[i] = al > 40 ? 1 : 0; if (al) { if (x < bx0) bx0 = x; if (x > bx1) bx1 = x; if (y < by0) by0 = y; if (y > by1) by1 = y; } if (++x === W_) { x = 0; y++; } }
    const z = !!o.zomb;
    for (let y = 1; y < H_ - 1; y++) for (let x = 1; x < W_ - 1; x++) {
      const i = y * W_ + x; if (!a0[i]) continue; const p = i * 4; let m = 1;
      const up = !a0[i - W_], lf = !a0[i - 1], dn = !a0[i + W_], rt = !a0[i + 1], up2 = !a0[i - 2 * W_], lf2 = !a0[i - 2];
      if (up) m *= 1.16; else if (up2) m *= 1.06; if (lf) m *= 1.08; else if (lf2) m *= 1.03;
      if (dn) m *= .8; if (rt) m *= .86;
      m *= 1.05 - Math.min(.14, Math.max(0, (y / (RS / 2) - 40) / 56) * .14);
      const nz = ((x * 73856093) ^ (y * 19349663)) & 7; m *= 0.985 + nz * .004;
      if (m !== 1) { d[p] = Math.min(255, d[p] * m); d[p + 1] = Math.min(255, d[p + 1] * m); d[p + 2] = Math.min(255, d[p + 2] * m * (z ? 1.02 : 1)); }
    }
    g.putImageData(im, 0, 0);
    SPR189.bb = bx1 >= 0 ? [bx0, by0, bx1, by1, W_, H_] : null;
  };
}
/* recorte con los bordes anotados (+1 px del contorno oscuro + 1 px lógico de margen, alineado a la rejilla) */
function spr189Crop(c, bb) {
  try {
    if (!bb || bb[4] !== c.width || bb[5] !== c.height) return null;
    const W_ = c.width, H_ = c.height, a = RS, x0 = bb[0] - 1, y0 = bb[1] - 1, x1 = bb[2] + 1, y1 = bb[3] + 1;
    const cx0 = Math.max(0, Math.floor(x0 / a) * a - a), cy0 = Math.max(0, Math.floor(y0 / a) * a - a);
    const cx1 = Math.min(W_, Math.ceil((x1 + 1) / a) * a + a), cy1 = Math.min(H_, Math.ceil((y1 + 1) / a) * a + a);
    const w = cx1 - cx0, h = cy1 - cy0; if (w <= 0 || h <= 0 || w * h > W_ * H_ * .85) return null;
    const k = cv(w, h); k.getContext('2d').drawImage(c, -cx0, -cy0);
    k.hi = c.hi; k.ox = c.ox - cx0 / a; k.oy = c.oy - cy0 / a; if (c.ax !== undefined) k.ax = c.ax - cx0 / a; if (c.ay !== undefined) k.ay = c.ay - cy0 / a;
    k.lu = c.lu; k.lru = c.lru; k.cx0 = cx0; k.cy0 = cy0; k.fw = W_; k.fh = H_;
    SPR189.n++; SPR189.saved += W_ * H_ - w * h; return k;
  } catch (e) { return null; }
}
{
  const _hs = humanSprite;
  humanSprite = function (o) {
    SPR189.bb = null;
    const c = _hs.apply(this, arguments), bb = SPR189.bb; SPR189.bb = null;
    if (SPR189.off || !c || c.cx0 !== undefined || c.nocrop189 || !bb) return c;   /* sin bordes = no se creó ahora (caché o vecino) */
    const k = spr189Crop(c, bb); if (!k) { c.nocrop189 = 1; return c; }
    try { const key = humanKeyMemo129(o); if (HC2.get(key) === c) HC2.set(key, k); } catch (e) { }
    return k;
  };
}
/* copia a tamaño completo para las vistas de interfaz que cuentan con el cuadro de 56×56 */
function sprFull189(s) {
  if (!s || s.cx0 === undefined) return s; if (s._full189) return s._full189;
  const f = cv(s.fw, s.fh); f.getContext('2d').drawImage(s, s.cx0, s.cy0); f.hi = s.hi; f.ox = s.ox + s.cx0 / RS; f.oy = s.oy + s.cy0 / RS;
  s._full189 = f; return f;
}
