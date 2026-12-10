"""Agrega a la galería de cada producto Dell las otras vistas oficiales del modelo (frontal, lateral, posterior, interior). Solo imágenes de i.dell.com."""
import csv,json,re,io,subprocess,sys,time,collections
from PIL import Image
SC='/tmp/claude-0/s/749394754547/scratchpad/carga/';W='https://servidores.ec/wp-json/'
R=list(csv.DictReader(open(SC+'imp.csv',encoding='utf-8-sig')))
M=json.load(open('backup_fase2/carga_dell_kaspersky_mapa.json'))
def curl(a,inp=None):
    for i in range(5):
        o=subprocess.run(['curl','-s','-m','150']+a,capture_output=True,input=inp).stdout
        if o.strip()[:1] in(b'{',b'['):return json.loads(o)
        time.sleep(3*(i+1))
    return {}
groups=collections.defaultdict(list)
for r in R:
    u=r.get('Meta: galeria_oficial_url','')
    if 'dell.com/en-us/shop/' in u and r['SKU'] in M['prod'] and 'Dell' in r['Brands']:groups[u].append(r)
for url,rows in groups.items():
    out=subprocess.run(['node',SC+'gal.js',url],capture_output=True,text=True,cwd=SC).stdout.split('\n')
    imgs=[l for l in out if l.startswith('https://i.dell.com/is/image/DellContent/content/dam/') and re.search(r'/poweredge/',l)]
    seen={};
    for u in imgs:
        m=re.search(r'hei=(\d+)&wid=(\d+)',u);k=re.search(r'/([^/]+)\.psd',u)
        if not m or not k or int(m[1])<150 or int(m[2])<150:continue
        seen.setdefault(k[1],u)
    main={re.search(r'/([^/]+)\.psd',r['Meta: imagen_oficial_url'])[1] for r in rows if r['Meta: imagen_oficial_url']}
    extra=[(k,u) for k,u in seen.items() if k not in main][:4]
    modelo=re.search(r'poweredge-(\w+)',url)[1].upper();print(modelo,'productos',len(rows),'vistas nuevas',[k for k,_ in extra])
    ids=[]
    for i,(k,u) in enumerate(extra):
        m=re.search(r'hei=(\d+)&wid=(\d+)',u);h,w=int(m[1]),int(m[2]);w2=1200;h2=round(h*w2/w)
        uu=re.sub(r'size=[\d,]+','size=%d,%d'%(w2,h2),re.sub(r'hei=\d+&wid=\d+','hei=%d&wid=%d'%(h2,w2),u))
        raw=subprocess.run(['curl','-s','-m','90','-A','Mozilla/5.0',uu],capture_output=True).stdout
        try:
            im=Image.open(io.BytesIO(raw)).convert('RGBA');bg=Image.new('RGBA',im.size,'white');bg.alpha_composite(im);im=bg.convert('RGB')
            if im.width>1200:im=im.resize((1200,round(im.height*1200/im.width)))
            b=io.BytesIO();im.save(b,'WEBP',quality=85)
        except Exception:print('  falla',k);continue
        vista='interior' if 'internal' in k else 'posterior' if 'rear' in k else 'frontal'
        nm=f'dell-poweredge-{modelo.lower()}-{vista}-{i+2}'
        r=curl(['-X','POST','-H','Content-Type: image/webp','-H',f'Content-Disposition: attachment; filename="{nm}.webp"','--data-binary','@-',W+'wp/v2/media'],b.getvalue())
        if r.get('id'):
            curl(['-X','POST','-H','Content-Type: application/json','-d',json.dumps({'alt_text':f'Servidor Dell PowerEdge {modelo}, vista {vista}'}),W+f"wp/v2/media/{r['id']}"]);ids.append(r['id'])
    for r in rows:
        pid=M['prod'][r['SKU']];cur=curl([W+f'wc/v3/products/{pid}?_fields=images'])
        have=[x['id'] for x in cur.get('images',[])]
        if ids:curl(['-X','PUT','-H','Content-Type: application/json','-d',json.dumps({'images':[{'id':x} for x in have+[i for i in ids if i not in have]]}),W+f'wc/v3/products/{pid}'])
    print('  galería +',len(ids),'imágenes en',len(rows),'productos')
