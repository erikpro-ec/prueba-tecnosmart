"""Lote 3: 90 licencias NAKIVO en servidores.ec, SOLO BORRADOR. Virtuales, en stock, costo en meta privada.
Imagen principal (caja oficial) + captura oficial del panel, ambas de nakivo.com.
Límites Essentials en metas _sec_min_qty/_sec_max_qty (los aplica mu-plugin sec-front.php); académicos _sec_academico=1.
Uso: python3 -I carga_nakivo.py [--aplica]"""
import sys,csv,json,re,subprocess,os,time
sys.path.insert(0,'/home/user/prueba-tecnosmart/replica_servidores')
from replicar import http as _http
def http(m,u,b=None):
    for i in range(6):
        try:return _http(m,u,b)
        except Exception:time.sleep(5*(i+1))
    raise RuntimeError(u)
W='https://servidores.ec/wp-json/wc/v3/';WP='https://servidores.ec/wp-json/wp/v2/';AP='--aplica' in sys.argv
R=list(csv.DictReader(open('backup_fase2/woocommerce_import_NAKIVO.csv',encoding='utf-8-sig')))
OUT='backup_fase2/carga_nakivo_mapa.json'
M=json.load(open(OUT)) if os.path.exists(OUT) else {'prod':{},'media':{}}
def save():json.dump(M,open(OUT,'w'),indent=1,ensure_ascii=False)
def g(p):
    out=[];pg=1
    while True:
        d=http('GET',W+p+('&' if '?' in p else '?')+f'per_page=100&page={pg}');out+=d
        if len(d)<100:return out
        pg+=1
ex={p['sku'] for p in g('products?status=any&_fields=id,sku') if p['sku']}
conf=[r['SKU'] for r in R if r['SKU'] in ex and r['SKU'] not in M['prod']]
if conf:print('SKU YA EXISTENTES, me detengo:',conf);sys.exit(1)
cats={(c['name'],c['parent']):c['id'] for c in g('products/categories')}
def cat(path):
    pid=0
    for n in [x.strip() for x in path.split('>')]:
        if (n,pid) not in cats:
            print('crea categoría',n,'bajo',pid);cats[(n,pid)]=http('POST',W+'products/categories',{'name':n,'parent':pid})['id'] if AP else -len(cats)
        pid=cats[(n,pid)]
    return pid
attrs={a['name']:a['id'] for a in http('GET',W+'products/attributes')}
for n in ('Edición','Tipo de licencia'):
    if n not in attrs:
        print('crea atributo global',n);attrs[n]=http('POST',W+'products/attributes',{'name':n,'has_archives':True})['id'] if AP else -1
terms={}
def term(an,v):
    aid=attrs[an]
    if aid not in terms:terms[aid]={t['name']:t['id'] for t in (g(f'products/attributes/{aid}/terms') if aid>0 else [])}
    if v not in terms[aid]:
        if AP:http('POST',W+f'products/attributes/{aid}/terms',{'name':v})
        terms[aid][v]=1
brand=[b['id'] for b in g('products/brands') if b['name'].lower()=='nakivo']
tags={t['name'].lower():t['id'] for t in g('products/tags')}
def tag(n):
    if n.lower() not in tags:tags[n.lower()]=http('POST',W+'products/tags',{'name':n})['id'] if AP else -1
    return tags[n.lower()]
SC='/tmp/claude-0/s/749394754547/scratchpad/nak/'
def subir(f,nombre,alt):
    if f in M['media']:return M['media'][f]
    if not AP:return -1
    r=json.loads(subprocess.run(['curl','-s','-m','150','-X','POST','-H','Content-Type: image/webp','-H',f'Content-Disposition: attachment; filename="{nombre}.webp"','--data-binary','@'+SC+f,WP+'media'],capture_output=True,text=True).stdout)
    http('POST',WP+f"media/{r['id']}",{'alt_text':alt,'title':alt});M['media'][f]=r['id'];save();return r['id']
img=[subir('main.webp','nakivo-backup-replication-licencia','NAKIVO Backup & Replication - software de backup empresarial'),
     subir('panel.webp','nakivo-backup-replication-panel-de-control','Panel de control oficial de NAKIVO Backup & Replication')]
ACAD={'A4245B','A3245B','A5145B','A2145B','A2245B'}
n=0;lista=[]
for r in R:
    sku=r['SKU'];t=re.sub('<[^>]+>',' ',r['Description'])
    m=re.search(r'(?:mínimo (\d+) y )?máximo (\d+) (?:unidades|sockets|TB|estaciones|servidores|cargas)[^.]*?por organización',t)
    acad=sku.endswith('-AC') or sku in ACAD
    md=[{'key':k[6:],'value':v} for k,v in r.items() if k.startswith('Meta: ') and v!='']
    md+=[{'key':'_sec_licencia','value':'1'}]+([{'key':'_sec_academico','value':'1'}] if acad else [])
    if m:md+=[{'key':'_sec_min_qty','value':m[1] or '1'},{'key':'_sec_max_qty','value':m[2]}]
    tipos=[x.strip() for x in r['Attribute 2 value(s)'].split('·') if x.strip()]
    ed=r['Attribute 1 value(s)'].strip()
    term('Edición',ed);[term('Tipo de licencia',x) for x in tipos]
    lista.append((sku,r['Name'],r['Regular price'],r['Categories'].split('>')[-1].strip(),('mín %s máx %s'%(m[1] or 1,m[2])) if m else '','académico' if acad else ''))
    if sku in M['prod']:continue
    d={'type':'simple','name':r['Name'],'sku':sku,'status':'draft','catalog_visibility':'visible','short_description':r['Short description'],'description':r['Description'],
       'tax_status':'taxable','regular_price':r['Regular price'],'virtual':True,'manage_stock':False,'stock_status':'instock',
       'categories':[{'id':cat(r['Categories'])}],'brands':[{'id':b} for b in brand],'tags':[{'id':tag(x.strip())} for x in r['Tags'].split(',') if x.strip()],
       'attributes':[{'id':attrs['Edición'],'visible':True,'variation':False,'options':[ed]},{'id':attrs['Tipo de licencia'],'visible':True,'variation':False,'options':tipos}],
       'images':[{'id':i} for i in img],'meta_data':md}
    if not AP:continue
    x=http('POST',W+'products',d)
    if not x.get('id'):print('  ERROR',sku,str(x)[:200]);continue
    M['prod'][sku]=x['id'];save();n+=1
    if n%10==0:print('creados',n,flush=True)
for l in lista:print(' | '.join(l))
print('creados',n,'total en mapa',len(M['prod']))
