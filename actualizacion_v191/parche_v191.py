import shutil, os, re, sys
S='/tmp/claude-0/s/945244404306/scratchpad'
src=S+'/w190'; dst=S+'/w191'
if os.path.exists(dst): shutil.rmtree(dst)
shutil.copytree(src,dst)
P=dst+'/UltimoRefugio_Android/app/src/main/assets/index.html'
s=open(P,encoding='utf8').read()
def rep(a,b,cnt=1):
    global s
    n=s.count(a)
    assert n==cnt, (n,a[:80])
    s=s.replace(a,b)
# 1) plurales («1 zombis eliminados», «0 días y 14 horas»)
rep("$('deathStats').textContent = 'Sobreviviste ' + days + ' días y ' + hrs + ' horas · ' + GT.kills + ' zombis eliminados' + rec;",
    "$('deathStats').textContent = 'Sobreviviste ' + (days ? pl191(days, 'día', 'días') + ' y ' : '') + pl191(hrs, 'hora', 'horas') + ' · ' + pl191(GT.kills, 'zombi eliminado', 'zombis eliminados') + rec;")
rep("' · ' + r.kills + ' zombis · ' + r.score + ' pts", "' · ' + pl191(r.kills, 'zombi', 'zombis') + ' · ' + r.score + ' pts")
rep("n ? n + ' zombis a la vista' : 'Todo despejado'", "n ? pl191(n, 'zombi a la vista', 'zombis a la vista') : 'Todo despejado'")
rep("fmtSurv(b.min) + ' · ' + b.kills + ' zombis' : ''", "fmtSurv(b.min) + ' · ' + pl191(b.kills, 'zombi', 'zombis') : ''")
rep("function canCraft(r) {", "function pl191(n, s, p) { return n + ' ' + (n === 1 ? s : p); }   /* v19.1: singular/plural */\nfunction canCraft(r) {")
# 2) versión
rep("const UR_BUILD = 180, UR_VERSION = '19.0'","const UR_BUILD = 181, UR_VERSION = '19.1'")
rep("<span>v19.0 · isométrico","<span>v19.1 · isométrico")
s=s.replace("DIAGNÓSTICO · 19.0","DIAGNÓSTICO · 19.1").replace("'Último Refugio 19.0'","'Último Refugio 19.1'")
news=open(S+'/tools/news191.txt',encoding='utf8').read().rstrip('\n')
rep("const UR_NEWS = [\n","const UR_NEWS = [\n"+news+"\n")
z=open(S+'/tools/z191.js',encoding='utf8').read()
rep("\nconst SPRC = {","\n"+z+"\nconst SPRC = {")
open(P,'w',encoding='utf8').write(s)
G=dst+'/UltimoRefugio_Android/app/build.gradle'
g=open(G).read(); assert 'versionCode 180' in g and 'versionName "19.0"' in g
g=g.replace('versionCode 180','versionCode 181').replace('versionName "19.0"','versionName "19.1"'); open(G,'w').write(g)
print('ok', len(s))
