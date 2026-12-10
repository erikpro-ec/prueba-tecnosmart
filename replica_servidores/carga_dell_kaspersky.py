"""Carga Dell (42) y Kaspersky (46 + 58 variaciones) en servidores.ec SOLO COMO BORRADOR, vía REST de WooCommerce.
Respeta: no sobrescribe SKU existentes; costo y SKU de proveedor como meta privada (_costo_proveedor, _sku_proveedor); imágenes Dell solo oficiales, Kaspersky solo las del ZIP.
Uso: python3 -I carga_dell_kaspersky.py [--aplica]"""
import sys,csv,json,html,io,re,subprocess,os
from PIL import Image
sys.path.insert(0,'/home/user/prueba-tecnosmart/replica_servidores')
from replicar import http as _http
import time
def http(m,u,b=None):
    for i in range(6):
        try:return _http(m,u,b)
        except Exception as e:time.sleep(5*(i+1))
    raise RuntimeError('http falló '+u)
W='https://servidores.ec/wp-json/wc/v3/';WP='https://servidores.ec/wp-json/wp/v2/'
SC='/tmp/claude-0/s/749394754547/scratchpad/carga/';ZIP=SC+'kimg/';AP='--aplica' in sys.argv
R=list(csv.DictReader(open(SC+'imp.csv',encoding='utf-8-sig')))
OUT='backup_fase2/carga_dell_kaspersky_mapa.json'
M=json.load(open(OUT)) if os.path.exists(OUT) else {'prod':{},'var':{},'media':{}}
def save():json.dump(M,open(OUT,'w'),indent=1,ensure_ascii=False)
def g(p):
    out=[];pg=1
    while True:
        d=http('GET',W+p+('&' if '?' in p else '?')+f'per_page=100&page={pg}');out+=d
        if len(d)<100:return out
        pg+=1
# 1) conflictos de SKU (regla 4)
ex={p['sku'] for p in g('products?status=any&_fields=id,sku') if p['sku']}
conf=[r['SKU'] for r in R if r['SKU'] in ex and r['SKU'] not in M['prod'] and r['SKU'] not in M['var']]
if conf:print('SKU YA EXISTENTES, me detengo:',conf);sys.exit(1)
# 2) categorías
cats={(c['name'],c['parent']):c['id'] for c in g('products/categories')}
def cat(path):
    pid=0
    for n in [x.strip() for x in path.split('>')]:
        if (n,pid) not in cats:
            if (n,0) in cats and pid==0:cats[(n,pid)]=cats[(n,0)]
            elif n=='Almacenamiento' and ('Almacenamiento',146) in cats:cats[(n,pid)]=cats[('Almacenamiento',146)]
            else:
                print('crea categoría',n,'bajo',pid)
                cats[(n,pid)]=http('POST',W+'products/categories',{'name':n,'parent':pid})['id'] if AP else -1
        pid=cats[(n,pid)]
    return pid
# 3) marcas, etiquetas, atributos globales
brands={b['name'].lower():b['id'] for b in g('products/brands')};tags={t['name'].lower():t['id'] for t in g('products/tags')}
gattr={a['name']:a['id'] for a in g('products/attributes')}
for n in('Cobertura','Vigencia','Tipo de licencia'):
    if n not in gattr:
        print('crea atributo global',n);gattr[n]=http('POST',W+'products/attributes',{'name':n,'type':'select','has_archives':False})['id'] if AP else -1
def tag(n):
    if n.lower() not in tags:tags[n.lower()]=http('POST',W+'products/tags',{'name':n})['id'] if AP else -1
    return tags[n.lower()]
# 4) imágenes
def webp(raw,maxw=1200):
    im=Image.open(io.BytesIO(raw)).convert('RGBA');bg=Image.new('RGBA',im.size,'white');bg.alpha_composite(im);im=bg.convert('RGB')
    if im.width>maxw:im=im.resize((maxw,round(im.height*maxw/im.width)))
    b=io.BytesIO();im.save(b,'WEBP',quality=85);return b.getvalue()
def subir(key,raw,nombre,alt):
    if key in M['media']:return M['media'][key]
    if not AP:return -1
    r=json.loads(subprocess.run(['curl','-s','-m','150','-X','POST','-H','Content-Type: image/webp','-H',f'Content-Disposition: attachment; filename="{nombre}.webp"','--data-binary','@-',WP+'media'],input=webp(raw),capture_output=True).stdout)
    if not r.get('id'):print('  media ERROR',str(r)[:120]);return None
    http('POST',WP+f"media/{r['id']}",{'alt_text':alt[:120]});M['media'][key]=r['id'];save();return r['id']
def slug(s):return re.sub(r'[^a-z0-9]+','-',s.lower()).strip('-')[:70]
def dell_url(u):
    m=re.search(r'hei=(\d+)&wid=(\d+)',u)
    if not m:return u
    h,w=int(m[1]),int(m[2]);W2=1200;H2=round(h*W2/w)
    return re.sub(r'size=[\d,]+','size=%d,%d'%(W2,H2),re.sub(r'hei=\d+&wid=\d+','hei=%d&wid=%d'%(H2,W2),u))
sinimg=[]
def imagenes(r,nombre):
    f=r.get('Meta: imagenes_archivo','').strip();ims=[]
    if f:
        for i,fn in enumerate([x.strip() for x in f.split(',') if x.strip()]):
            if os.path.exists(ZIP+fn):
                k='z:'+fn;mid=subir(k,open(ZIP+fn,'rb').read(),slug(nombre)+f'-{i+1}',nombre)
                if mid:ims.append({'id':mid})
    elif r.get('Meta: imagen_oficial_url','').strip():
        u=r['Meta: imagen_oficial_url'].strip();k='d:'+u
        if k not in M['media'] and AP:
            raw=subprocess.run(['curl','-s','-m','90','-A','Mozilla/5.0',dell_url(u)],capture_output=True).stdout
            try:Image.open(io.BytesIO(raw)).verify();M['media'][k]=subir(k,raw,slug(nombre),nombre)
            except Exception:print('  sin imagen Dell para',r['SKU']);M['media'][k]=None
        if M['media'].get(k):ims.append({'id':M['media'][k]})
    if not ims:sinimg.append(r['SKU'])
    return ims
def meta(r):
    md=[]
    for k,v in r.items():
        if k.startswith('Meta: ') and v!='' and k!='Meta: imagenes_archivo':md.append({'key':k[6:],'value':v})
    return md
def attrs(r):
    a=[]
    for i in(1,2,3):
        n=r.get(f'Attribute {i} name','')
        if not n:continue
        v=r[f'Attribute {i} value(s)'];vis=r[f'Attribute {i} visible']=='1'
        if r[f'Attribute {i} global']=='1':
            a.append({'id':gattr[n],'visible':vis,'variation':n=='Tipo de licencia' and r['Type']=='variable','options':[x.strip() for x in v.split(',')]})
        else:a.append({'name':n,'visible':vis,'variation':False,'options':[v]})
    return a
def base(r):
    stock={'1':'instock','backorder':'onbackorder','0':'outofstock'}[r['In stock?']]
    d={'name':r['Name'],'sku':r['SKU'],'status':'draft','catalog_visibility':'visible','short_description':r['Short description'],'description':r['Description'],'tax_status':'taxable','virtual':r['Virtual?']=='1','manage_stock':False,'stock_status':stock,'meta_data':meta(r)}
    if stock=='onbackorder':d['backorders']='notify'
    if r['Regular price']:d['regular_price']=r['Regular price']
    return d
n=0
for r in R:
    if r['Type']=='variation':continue
    if r['SKU'] in M['prod']:continue
    d=base(r);d['type']=r['Type']
    if r['Categories']:d['categories']=[{'id':cat(r['Categories'])}]
    d['brands']=[{'id':brands[b.strip().lower()]} for b in r['Brands'].split(',') if b.strip().lower() in brands]
    d['tags']=[{'id':tag(t.strip())} for t in r['Tags'].split(',') if t.strip()]
    d['attributes']=attrs(r);ims=imagenes(r,r['Name'])
    if ims:d['images']=ims
    print(r['Type'],r['SKU'],r['Name'][:60],'|',r['Regular price'] or 'sin precio','|img',len(ims))
    if not AP:continue
    x=http('POST',W+'products',d)
    if not x.get('id'):print('  ERROR',str(x)[:200]);continue
    M['prod'][r['SKU']]=x['id'];save();n+=1
    if r['Type']=='variable':
        for v in [q for q in R if q['Type']=='variation' and q['Parent']==r['SKU']]:
            vd={'sku':v['SKU'],'regular_price':v['Regular price'],'virtual':v['Virtual?']=='1','manage_stock':False,'stock_status':'instock','description':v['Description'],'tax_status':'taxable',
                'attributes':[{'id':gattr['Tipo de licencia'],'option':v['Attribute 3 value(s)']}],'meta_data':meta(v)}
            y=http('POST',W+f"products/{x['id']}/variations",vd)
            if y.get('id'):M['var'][v['SKU']]=y['id']
            else:print('  VAR ERROR',v['SKU'],str(y)[:150])
        save()
# 5) ventas cruzadas: garantías -> servidor
if AP:
    S={r['SKU']:r for r in R if r['Categories'].startswith('Servidores >')}
    for sk,sr in S.items():
        mod=re.search(r'\b([TR]\d{3})\b',sr['Name'])
        if not mod:continue
        gs=[M['prod'][r['SKU']] for r in R if r['Categories']=='Servicios > Garantías Dell' and mod[1] in r['Name'] and r['SKU'] in M['prod']]
        if gs and sk in M['prod']:http('PUT',W+f"products/{M['prod'][sk]}",{'cross_sell_ids':gs})
print('creados',n,'| sin imagen:',sinimg);json.dump(sinimg,open('backup_fase2/carga_sin_imagen.json','w'))
