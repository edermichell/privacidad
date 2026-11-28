// node render186.js <'w'|'p'> <outdir> [shard i/n]  — compone el anuncio 18.6 (PC + Android) cuadro a cuadro
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const BASE = '/tmp/claude-0/-home-user-privacidad/c6741cea-eb4a-59e0-9c29-ae88b932896e/scratchpad';
const layout = process.argv[2], out = process.argv[3], shard = (process.argv[4] || '0/1').split('/').map(Number);
const TL = JSON.parse(fs.readFileSync(BASE + '/ad186/timeline.json'));
const fr = (take, i) => `file://${BASE}/v186/${take}/f${String(i).padStart(5, '0')}.jpg`;
(async () => {
  const P = layout === 'p';
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: P ? 1080 : 1920, height: P ? 1920 : 1080 }, deviceScaleFactor: 1 });
  p.on('pageerror', e => console.log('PAGEERR', e.message));
  await p.goto('file://' + BASE + '/ad186/ad.html' + (P ? '?v=p' : ''));
  await p.evaluate(tl => prep(tl), TL); await p.evaluate(() => document.fonts.ready);
  fs.mkdirSync(out, { recursive: true });
  const N = Math.round(TL.dur * TL.fps); let n = 0;
  for (let i = 0; i < N; i++) {
    if (i % shard[1] !== shard[0]) continue;
    if (process.env.FROM && (i < +process.env.FROM || i > +process.env.TO)) continue;
    const t = i / TL.fps;
    const c = TL.clips.find(k => t >= k.a && t < k.b) || TL.clips[TL.clips.length - 1];
    const k = Math.round((t - c.a) * TL.fps * (c.speed || 1));
    const cl = (f0, f1, x) => Math.min(f1, f0 + x);
    const src = fr(c.take, cl(c.f0, c.f1, k));
    const src2 = c.dev ? [fr('pc', cl(c.m0, c.m1, k)), fr('phone', cl(c.p0, c.p1, k))] : null;
    await p.evaluate(([t, s, s2]) => setFrame(t, s, s2), [t, src, src2]);
    await p.screenshot({ path: path.join(out, 'a' + String(i).padStart(4, '0') + '.jpg'), type: 'jpeg', quality: 92 });
    n++;
  }
  console.log('rendered', n); await b.close();
})();
