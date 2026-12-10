"""Lote 2: 15 NAS QNAP + 6 discos WD Ultrastar en servidores.ec, SOLO COMO BORRADOR (REST WooCommerce).
Costo/SKU de proveedor en meta privada; imágenes solo oficiales del fabricante; ventas cruzadas QNAP->WD y relacionados WD->QNAP.
Uso: python3 -I carga_lote2.py [--aplica]"""
import sys,csv,json,io,re,subprocess,os,time
from PIL import Image
sys.path.insert(0,'/home/user/prueba-tecnosmart/replica_servidores')
from replicar import http as _http
def http(m,u,b=None):
    for i in range(6):
        try:return _http(m,u,b)
        except Exception:time.sleep(5*(i+1))
    raise RuntimeError(u)
W='https://servidores.ec/wp-json/wc/v3/';WP='https://servidores.ec/wp-json/wp/v2/';AP='--aplica' in sys.argv
SC='/tmp/claude-0/s/749394754547/scratchpad/lote2/'
R=list(csv.DictReader(open(SC+'imp.csv',encoding='utf-8-sig')))
OUT='backup_fase2/carga_lote2_mapa.json'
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
        if n=='Almacenamiento':pid=147;continue
        if (n,pid) not in cats:
            print('crea categoría',n,'bajo',pid);cats[(n,pid)]=http('POST',W+'products/categories',{'name':n,'parent':pid})['id'] if AP else -1
        pid=cats[(n,pid)]
    return pid
brands={b['name'].lower():b['id'] for b in g('products/brands')};tags={t['name'].lower():t['id'] for t in g('products/tags')}
def tag(n):
    if n.lower() not in tags:tags[n.lower()]=http('POST',W+'products/tags',{'name':n})['id'] if AP else -1
    return tags[n.lower()]
def webp(raw,maxw=1200):
    im=Image.open(io.BytesIO(raw)).convert('RGBA');bg=Image.new('RGBA',im.size,'white');bg.alpha_composite(im);im=bg.convert('RGB')
    if im.width>maxw:im=im.resize((maxw,round(im.height*maxw/im.width)))
    b=io.BytesIO();im.save(b,'WEBP',quality=85);return b.getvalue()
def slug(s):return re.sub(r'[^a-z0-9]+','-',s.lower()).strip('-')[:70]
def subir(url,nombre,alt):
    if url in M['media']:return M['media'][url]
    raw=subprocess.run(['curl','-s','--compressed','-m','90','-A','Mozilla/5.0',url],capture_output=True).stdout
    try:Image.open(io.BytesIO(raw)).verify()
    except Exception:print('  imagen no válida',url[-60:]);return None
    if not AP:return -1
    r=json.loads(subprocess.run(['curl','-s','-m','150','-X','POST','-H','Content-Type: image/webp','-H',f'Content-Disposition: attachment; filename="{nombre}.webp"','--data-binary','@-',WP+'media'],input=webp(raw),capture_output=True).stdout)
    if not r.get('id'):print('  media ERROR',str(r)[:120]);return None
    http('POST',WP+f"media/{r['id']}",{'alt_text':alt[:120]});M['media'][url]=r['id'];save();return r['id']
def urls_qnap(base):
    h=subprocess.run(['curl','-s','-m','60','-A','Mozilla/5.0',base+'/specs/hardware'],capture_output=True,text=True).stdout
    fs=[]
    for m in re.findall(r'(?:https://www\.qnap\.com)?(/i/_attach_file/product/photo/1000_625@2x/[^"\'\s)<]+?\.png)',h):
        u='https://www.qnap.com'+m
        if u not in fs:fs.append(u)
    def vista(u):
        n=u.rsplit('/',1)[1].lower()
        for k,pri in(('right-top',0),('right20top',0),('_front',1),('_right.',1),('_back',2),('_left-top',3),('left20top',3),('_left.',4)):
            if k in n:return pri
        return None
    ok=[(vista(u),u) for u in fs if vista(u) is not None and not re.search(r'hdd|ssd|hot20|hot_|hot-|pcie|bracket|rail',u.rsplit('/',1)[1].lower())]
    return [u for _,u in sorted(ok,key=lambda t:t[0])][:4]
WD='https://www.westerndigital.com/content/dam/store/en-us/assets/products/internal-storage/'
def urls_wd(r):
    n=r['Name'];tb=re.search(r'(\d+)TB',n)[1]
    if 'HC555' in n:return [WD+f'ultrastar-dc-hc555-hdd/gallery/ultrastar-dc-hc555-hdd-{tb}tb-left.png.wdthumb.1280.1280.webp']
    if 'HC330' in n:return [WD+'ultrastar-dc-hc330-hdd/gallery/ultrastar-dc-hc330-left.png.wdthumb.1280.1280.webp']
    return [WD+f'ultratar-dc-ha340-hdd/gallery/ultratar-dc-ha340-hdd-{tb}tb-left.png.wdthumb.1280.1280.webp']
sinimg=[];info={}
n=0
for r in R:
    sku=r['SKU']
    if sku in M['prod']:continue
    wd=r['Brands']=='Western Digital'
    us=urls_wd(r) if wd else urls_qnap(r['Meta: galeria_oficial_url'])
    ims=[]
    for i,u in enumerate(us):
        mid=subir(u,slug(r['Name'])+f'-{i+1}',r['Name'])
        if mid:ims.append({'id':mid})
    if not ims:sinimg.append(sku)
    info[sku]=len(ims)
    md=[{'key':k[6:],'value':v} for k,v in r.items() if k.startswith('Meta: ') and v!='']
    for m in md:
        if m['key']=='disponibilidad' and wd:m['value']='Equipo disponible para proyectos con entrega acelerada'
    d={'type':'simple','name':r['Name'],'sku':sku,'status':'draft','catalog_visibility':'visible','short_description':r['Short description'],'description':r['Description'],'tax_status':'taxable',
       'regular_price':r['Regular price'],'manage_stock':False,'stock_status':'onbackorder','backorders':'notify','categories':[{'id':cat(r['Categories'])}],
       'brands':[{'id':brands[b.strip().lower()]} for b in r['Brands'].split(',') if b.strip().lower() in brands],
       'tags':[{'id':tag(t.strip())} for t in r['Tags'].split(',') if t.strip()],
       'attributes':[{'name':r['Attribute 1 name'],'visible':True,'variation':False,'options':[r['Attribute 1 value(s)']]}],'meta_data':md}
    if ims:d['images']=ims
    print(sku,r['Regular price'],'| img',len(ims))
    if not AP:continue
    x=http('POST',W+'products',d)
    if not x.get('id'):print('  ERROR',str(x)[:200]);continue
    M['prod'][sku]=x['id'];save();n+=1
if AP:
    wdids=[M['prod'][r['SKU']] for r in R if r['Brands']=='Western Digital' and r['SKU'] in M['prod']]
    nas=[r for r in R if r['Brands']=='QNAP' and r['SKU'] in M['prod']]
    def bahias(r):
        m=re.search(r'(\d+) bahías',r['Name']+' '+r['Short description']);return int(m[1]) if m else 0
    grandes=[M['prod'][r['SKU']] for r in nas if bahias(r)>=4 and 'all-flash' not in r['Name']]
    for r in nas:
        if 'all-flash' in r['Name']:continue
        http('PUT',W+f"products/{M['prod'][r['SKU']]}",{'cross_sell_ids':wdids})
    for i in wdids:http('PUT',W+f'products/{i}',{'upsell_ids':grandes,'cross_sell_ids':grandes})
print('creados',n,'| sin imagen:',sinimg,'| imágenes por SKU:',info);json.dump({'sin_imagen':sinimg,'imagenes':info},open('backup_fase2/carga_lote2_informe.json','w'))
