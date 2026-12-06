import shutil, os, re, sys
S='/tmp/claude-0/s/945244404306/scratchpad'
src=S+'/w189'; dst=S+'/w190'
if os.path.exists(dst): shutil.rmtree(dst)
shutil.copytree(src,dst)
P=dst+'/UltimoRefugio_Android/app/src/main/assets/index.html'
s=open(P,encoding='utf8').read()
def rep(a,b,cnt=1):
    global s
    n=s.count(a)
    assert n==cnt, (n,a[:80])
    s=s.replace(a,b)
# 1) ropa de las personas al cargar / al volver un compañero
rep("const n = mkNpc(o.type, o.x, o.y, { wid: o.wid || null }); for (const k of NSAVE) if (o[k] !== undefined) n[k] = o[k];",
    "const n = mkNpc(o.type, o.x, o.y, { wid: o.wid || null }); for (const k of NSAVE) if (o[k] !== undefined) n[k] = o[k]; npcLook190(n, o);")
rep("const n = mkNpc(o.type, s[0], s[1], { wid: o.wid || null }); for (const k of NSAVE) if (o[k] !== undefined) n[k] = o[k];",
    "const n = mkNpc(o.type, s[0], s[1], { wid: o.wid || null }); for (const k of NSAVE) if (o[k] !== undefined) n[k] = o[k]; npcLook190(n, o);")
rep("function npcSave() {",
    "/* v19.0: al recrear una persona (cargar partida, compañero que vuelve) mkNpc le pone gorra/chaqueta/botas/guantes al azar;\n   lo que NO llevaba no se guarda (se omiten null/undefined), así que antes salía con ropa nueva. Ahora se quita lo que no traía. */\nfunction npcLook190(n, o) { if (!n || !o) return; if (o.head === undefined) n.head = null; if (o.jacket === undefined) n.jacket = null; if (o.boots === undefined) delete n.boots; if (o.glove === undefined) delete n.glove; }\nfunction npcSave() {")
# 2) versión
rep("const UR_BUILD = 179, UR_VERSION = '18.9'","const UR_BUILD = 180, UR_VERSION = '19.0'")
rep("<span>v18.9 · isométrico","<span>v19.0 · isométrico")
s=s.replace("DIAGNÓSTICO · 18.9","DIAGNÓSTICO · 19.0").replace("'Último Refugio 18.9'","'Último Refugio 19.0'")
news=open(S+'/tools/news190.txt',encoding='utf8').read().rstrip('\n')
rep("const UR_NEWS = [\n","const UR_NEWS = [\n"+news+"\n")
z=open(S+'/tools/z190.js',encoding='utf8').read()
rep("\nconst SPRC = {","\n"+z+"\nconst SPRC = {")
open(P,'w',encoding='utf8').write(s)
G=dst+'/UltimoRefugio_Android/app/build.gradle'
g=open(G).read(); assert 'versionCode 179' in g and 'versionName "18.9"' in g
g=g.replace('versionCode 179','versionCode 180').replace('versionName "18.9"','versionName "19.0"'); open(G,'w').write(g)
print('ok', len(s))
