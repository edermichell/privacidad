// v18.9: salir pegado a un árbol (casilla «sólida») no te manda a un punto al azar al volver
// ¿un corte de conexión devuelve al jugador a su sitio? ¿un teletransporte (trampa) se conserva al salir?
const { chromium } = require('playwright'); const fs = require('fs'); const URL = 'http://127.0.0.1:18080'; const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const ck = (ok, m, x) => { console.log(ok ? 'OK  ' : 'FAIL', m, x === undefined ? '' : JSON.stringify(x)); if (!ok) fails++; };
const ev = async js => { const t = await (await fetch(URL + '/admin/eval?sala=SALA1&js=' + encodeURIComponent(js))).text(); try { return JSON.parse(t); } catch (e) { return t; } };
const waitIn = async (p, t = 90) => { for (let i = 0; i < t * 2; i++) { await sleep(500); if (await p.evaluate(() => NET.st === 'playing' && STATE === 'play').catch(() => false)) return true; } return false; };
async function join(ctx, nick) { const p = await ctx.newPage(); p.errs = []; p.on('pageerror', e => p.errs.push(e.message)); p.on('dialog', d => d.accept()); await p.goto(URL + '/juego/'); await p.waitForFunction(() => typeof netJoinWs === 'function');
  await p.evaluate(n => { localStorage.setItem('ur_nick', n); window.urAsk = async () => true; }, nick); await p.evaluate(() => $('bMulti').click()); await p.waitForFunction(() => S137.ok && document.querySelector('[data-room="SALA1"]'), null, { timeout: 30000 });
  await p.evaluate(() => document.querySelector('[data-room="SALA1"]').click()); if (!await waitIn(p)) throw new Error('no entra'); await p.evaluate(() => { P.ghost = 1e9; }); return p; }
(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 915, height: 412 } });
  let p = await join(ctx, 'Zorro'); const uid = await p.evaluate(() => JSON.parse(localStorage.getItem('ur_id')).uid); await sleep(2000);
  const PEER = "NET.peers.find(x=>x.uid==='" + uid + "')";
  // un árbol cerca del jugador, con una casilla libre al lado
  const t = await ev("(()=>{const q=" + PEER + ";const cx=Math.floor(q.rp.x),cy=Math.floor(q.rp.y);for(let r=1;r<40;r++)for(let dx=-r;dx<=r;dx++)for(let dy=-r;dy<=r;dy++){const x=cx+dx,y=cy+dy;if(!inb(x,y)||to[idx(x,y)]!==O_TREE)continue;if(!solidTile(x,y+1)&&tg[idx(x,y+1)]!==G_WATER)return [x,y];}return null})()");
  ck(Array.isArray(t), '(hay un árbol cerca)', t);
  // 1) aparición: posición guardada en la casilla del árbol (borde) -> casilla libre más cercana, no al azar
  let r = await ev("(()=>{const s=SRV.spawnFor({chBlob:{P:{x:" + (t[0] + .9) + ",y:" + (t[1] + .95) + "}}});return {why:s.why,p:s.p}})()");
  ck(r.why === 'ultima' && Math.hypot(r.p[0] - t[0] - .9, r.p[1] - t[1] - .95) <= 3.2, 'guardado junto a un árbol: aparece en la casilla libre más cercana (antes: inicio / al azar)', r);
  // 2) al salir: la posición validada en el borde del árbol se guarda (antes no se guardaba)
  r = await ev("(()=>{const q=" + PEER + ";if(!q.chBlob)return 'sin personaje en el servidor (sala sin guardado de personajes)';const keep=q.mv?Object.assign({},q.mv):null;q.mv={x:" + (t[0] + .9) + ",y:" + (t[1] + .95) + ",t:performance.now(),bad:0};const old=[q.chBlob.P.x,q.chBlob.P.y];SRV.posFlush(q);const now=[q.chBlob.P.x,q.chBlob.P.y];if(keep)q.mv=keep;return {old,now}})()");
  ck(typeof r === 'string' || r.now && Math.hypot(r.now[0] - t[0] - .9, r.now[1] - t[1] - .95) <= 3.2 && (r.now[0] !== r.old[0] || r.now[1] !== r.old[1]), 'al salir pegado al árbol se guarda la posición más cercana libre', r);
  // 3) de punta a punta: el jugador se pega al árbol, se va y vuelve
  await p.evaluate(tt => { P.x = tt[0] + .5; P.y = tt[1] + 1.35; }, t); await sleep(1500);
  await p.evaluate(tt => { P.x = tt[0] + .5; P.y = tt[1] + .98; }, t); await sleep(2500);
  const before = await p.evaluate(() => [P.x, P.y]); const sv = await ev("(()=>{const q=" + PEER + ";return SRV.vpos(q)})()");
  await p.close(); await sleep(4000);
  p = await join(ctx, 'Zorro'); await sleep(1500); const back = await p.evaluate(() => [P.x, P.y]);
  const why = await ev("(()=>{const q=" + PEER + ";return q&&q.spWhy})()");
  ck(Math.hypot(back[0] - before[0], back[1] - before[1]) < 3.5 && why === 'ultima', 'pegado a un árbol, al salir y volver aparece a su lado (no al azar)', { antes: before.map(v => +v.toFixed(2)), validada: sv, aparece: back.map(v => +v.toFixed(2)), why });
  ck(!p.errs.length, 'sin errores de página', p.errs.slice(0, 3));
  console.log('fallos:', fails); await b.close();
})().catch(e => { console.log('FAIL excepción', e.message); process.exit(1); });
