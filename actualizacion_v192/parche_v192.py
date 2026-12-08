import shutil, os, re, sys
S='/tmp/claude-0/s/945244404306/scratchpad'
src=S+'/w191'; dst=S+'/w192'
if os.path.exists(dst): shutil.rmtree(dst)
shutil.copytree(src,dst)
P=dst+'/UltimoRefugio_Android/app/src/main/assets/index.html'
s=open(P,encoding='utf8').read()
def rep(a,b,cnt=1):
    global s
    n=s.count(a)
    assert n==cnt, (n,a[:80])
    s=s.replace(a,b)
# 1) atardecer + neblina en un solo relleno (la viñeta se queda en su sitio)
rep("  if (nf > .02 && nf < .98) { ctx.fillStyle = 'rgba(255,110,40,' + (.15 * Math.sin(Math.PI * nf)).toFixed(3) + ')'; ctx.fillRect(0, 0, CW, CH); }",
    "  const dusk192 = nf > .02 && nf < .98 ? .15 * Math.sin(Math.PI * nf) : 0;\n  if (dusk192 && (FV192.off || (LOWQ && !menu))) { ctx.fillStyle = 'rgba(255,110,40,' + dusk192.toFixed(3) + ')'; ctx.fillRect(0, 0, CW, CH); }")
rep("    const fog = .1 * dawn + .13 * GT.rain + .04; ctx.fillStyle = 'rgba(' + (170 - 40 * gk | 0) + ',' + (182 - 38 * gk | 0) + ',' + (190 - 20 * gk | 0) + ',' + fog.toFixed(3) + ')'; ctx.fillRect(0, 0, CW, CH);",
    "    const fog = .1 * dawn + .13 * GT.rain + .04;\n    if (!FV192.off && dusk192) fv192Fill(dusk192, Math.round((240 - 44 * gk + 8 * dusk) * sg[0] / 255), Math.round((238 - 36 * gk - 6 * dusk) * sg[1] / 255), Math.round((230 - 4 * gk - 20 * dusk) * sg[2] / 255), 170 - 40 * gk | 0, 182 - 38 * gk | 0, 190 - 20 * gk | 0, +fog.toFixed(3));\n    else { ctx.fillStyle = 'rgba(' + (170 - 40 * gk | 0) + ',' + (182 - 38 * gk | 0) + ',' + (190 - 20 * gk | 0) + ',' + fog.toFixed(3) + ')'; ctx.fillRect(0, 0, CW, CH); }")
# 1b) lluvia en tres capas
RA="    ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(190,210,245,.42)'; ctx.beginPath();\n    for (let q = 0; q < n; q++) {\n      const x = ((q * 53.7 + t * (50 + storm * 12) + Math.sin(t * .8 + q * 1.7) * 1.4) % CW + CW) % CW;\n      const y = ((q * 91.3 + t * (280 + storm * 48)) % CH + CH) % CH;\n      const len = 5 + (q % 4) + storm * 3, dx = wind * len / 18;\n      ctx.moveTo(Math.round(x), Math.round(y)); ctx.lineTo(Math.round(x - dx), Math.round(y + len));\n    }\n    ctx.stroke();\n"
rep(RA, "    if (!RAIN192.off) rain192Draw(n, t, storm, wind); else {\n" + RA + "    }\n")
# 2) versión
rep("const UR_BUILD = 181, UR_VERSION = '19.1'","const UR_BUILD = 182, UR_VERSION = '19.2'")
rep("<span>v19.1 · isométrico","<span>v19.2 · isométrico")
s=s.replace("DIAGNÓSTICO · 19.1","DIAGNÓSTICO · 19.2").replace("'Último Refugio 19.1'","'Último Refugio 19.2'")
news=open(S+'/tools/news192.txt',encoding='utf8').read().rstrip('\n')
rep("const UR_NEWS = [\n","const UR_NEWS = [\n"+news+"\n")
z=open(S+'/tools/z192.js',encoding='utf8').read()
rep("\nconst SPRC = {","\n"+z+"\nconst SPRC = {")
open(P,'w',encoding='utf8').write(s)
G=dst+'/UltimoRefugio_Android/app/build.gradle'
g=open(G).read(); assert 'versionCode 181' in g and 'versionName "19.1"' in g
g=g.replace('versionCode 181','versionCode 182').replace('versionName "19.1"','versionName "19.2"'); open(G,'w').write(g)
print('ok', len(s))
