"""Rutina de copiado tecnosmart.com.ec -> servidores.ec (cada 8 h).
Origen = SOLO LECTURA (GET). Destino = servidores.ec.
Reglas acordadas:
 - Precio (regular y oferta): siempre igual al de tecnosmart (wc/v3 ya viene SIN IVA).
 - Título y descripción corta: solo se copian cuando CAMBIAN en tecnosmart desde la última copia (hash guardado en meta _sync_*); no pisa retoques propios. En la primera corrida solo se inicializan los hashes.
 - Productos nuevos de tecnosmart cuyo título tenga las palabras clave: se crean en servidores.ec (mismas reglas de fase3.py).
 - El costo NO se copia (tecnosmart no lo expone).
Uso: python3 -I sync_tecnosmart.py [--aplica] [--sin-nuevos]"""
import sys,json,html,re,hashlib,time,subprocess,os
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from replicar import http,dget,cargar,MAPA,DST
SRC='https://www.tecnosmart.com.ec/wp-json/wc/v3/'
AP='--aplica' in sys.argv
def h(s):return hashlib.sha1((s or '').strip().encode()).hexdigest()[:16]
def same(a,b):
    try:return abs(float(a or 0)-float(b or 0))<0.005
    except Exception:return (a or '')==(b or '')
def retry(m,u,b=None):
    for i in range(5):
        try:return http(m,u,b)
        except Exception:time.sleep(4*(i+1))
    raise RuntimeError('http falló '+u)
def src_all():
    out=[];pg=1
    while True:
        d=retry('GET',SRC+f'products?status=publish&per_page=100&page={pg}&_fields=id,sku,name,short_description,regular_price,sale_price')
        out+=d
        if len(d)<100:return out
        pg+=1
S=src_all();print('origen',len(S),'productos')
M=cargar();by_id={str(p['id']):p for p in S};by_sku={p['sku']:p for p in S if p['sku']}
D=dget('products?status=any&_fields=id,sku,name,short_description,regular_price,sale_price,meta_data')
print('destino',len(D))
inv={v:k for k,v in M['prod'].items()}
res={'precio':[],'titulo':[],'corta':[],'init':0,'sin_origen':0}
for d in D:
    p=by_id.get(inv.get(str(d['id']),''))or(by_sku.get(d['sku']) if d['sku'] else None)
    if not p:res['sin_origen']+=1;continue
    md={m['key']:m['value'] for m in d['meta_data']};up={};meta=[]
    rp=(p['regular_price'] or '').strip();sp=(p['sale_price'] or '').strip()
    if rp and float(rp)>0 and not md.get('_ajuste_precio_pct'):  # precios con ajuste propio de servidores.ec (p. ej. Synology +2 %) no se pisan
        if not same(d['regular_price'],rp):up['regular_price']=rp;res['precio'].append((d['sku'],d['regular_price'],rp))
        if not same(d['sale_price'],sp):up['sale_price']=sp
    ht,hc=h(html.unescape(p['name'])),h(p['short_description'])
    if '_sync_src_title' not in md:res['init']+=1;meta+=[{'key':'_sync_src_title','value':ht},{'key':'_sync_src_short','value':hc}]
    else:
        if md['_sync_src_title']!=ht:up['name']=html.unescape(p['name']);meta.append({'key':'_sync_src_title','value':ht});res['titulo'].append(d['sku'])
        if md['_sync_src_short']!=hc:up['short_description']=p['short_description'];meta.append({'key':'_sync_src_short','value':hc});res['corta'].append(d['sku'])
    if meta:up['meta_data']=meta
    if up and AP:retry('PUT',DST+f"products/{d['id']}",up)
print('cambios de precio:',len(res['precio']),'| títulos:',len(res['titulo']),'| cortas:',len(res['corta']),'| inicializados:',res['init'],'| sin origen:',res['sin_origen'])
for x in res['precio'][:15]:print('  precio',x)
big=[x for x in res['precio'] if x[1] and float(x[1])>0 and abs(float(x[2])/float(x[1])-1)>0.4];print('saltos >40%:',big[:10])
if '--sin-nuevos' not in sys.argv:
    import fase3
    A=fase3.cargar_origen();print('nuevos candidatos:',end=' ')
    if AP:fase3.copiar()
    else:fase3.ver()
