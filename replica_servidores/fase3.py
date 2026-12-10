"""Fase 3: copia a servidores.ec los productos de tecnosmart.com.ec (SOLO LECTURA en origen) cuyo título tenga palabras clave.
Uso: python3 -I fase3.py ver|cats|copiar"""
import sys,json,html,re
sys.path.insert(0,'/home/user/prueba-tecnosmart/replica_servidores')
from replicar import http,dget,sget,cargar,MAPA,DST,precio
import os;R=os.environ.get('SEC_TMP','/tmp/sec_sync/');os.makedirs(R,exist_ok=True)
KW=['GB10','workstation','servidor','switch','access point','ubiquiti','cisco','licencia','disco duro','datacenter','mikrotik','ruijie','tp-link','nexxt']
WB=['ups','hpe']
def sel(p):
    n=html.unescape(p['name']).lower()
    if any(c['name'] in ('Teclados','Mouses') for c in p['categories']): return False  # falsos positivos por 'switch'
    return any(k in n for k in KW) or any(re.search(r'\b'+w+r'\b',n) for w in WB)
def guardar(M): json.dump(M,open(MAPA,'w'),indent=1,ensure_ascii=False)
def cargar_origen():
    A={p['id']:p for p in sget('products')}
    json.dump(A,open(R+'all.json','w'));C=sget('products/categories');json.dump(C,open(R+'cats.json','w'));return A
def ver():
    A=cargar_origen();M=cargar();dsku={p['sku'] for p in dget('products?status=any&_fields=id,sku') if p['sku']}
    dn={re.sub(r'\W+','',html.unescape(p['name']).lower()) for p in dget('products?status=any&_fields=id,name')}
    S=[p for p in A.values() if sel(p) and str(p['id']) not in M['prod'] and not (p['sku'] and p['sku'] in dsku) and re.sub(r'\W+','',html.unescape(p['name']).lower()) not in dn]
    print('origen',len(A),'| coinciden palabras:',sum(sel(p) for p in A.values()),'| nuevos para copiar:',len(S))
    import collections;print(collections.Counter(c['name'] for p in S for c in p['categories']).most_common(12))
    for p in S[:60]:print(p['sku'],html.unescape(p['name'])[:70],'| img',len(p['images']),'| desc',bool(p['description'].strip()),'|',bool(p['short_description'].strip()))
    return S
def copiar():
    S=ver();M=cargar();A=json.load(open(R+'all.json'))
    db={b['name'].lower():b['id'] for b in dget('products/brands')};dt={t['name'].lower():t['id'] for t in dget('products/tags')}
    attr=M['attr_brand'];dterm={t['name'].lower() for t in dget(f'products/attributes/{attr}/terms')};ok=0;err=0
    for p in S:
        for b in (p['brands'] or ([{'name':'UGREEN','slug':'ugreen'}] if 'UGREEN' in p['name'] else [])):
            if b['name'].lower() not in db: db[b['name'].lower()]=http('POST',DST+'products/brands',{'name':b['name'],'slug':b['slug']})['id']
            M['brand'][b['name']]=db[b['name'].lower()]
        for t in p['tags']:
            if t['name'].lower() not in dt: dt[t['name'].lower()]=http('POST',DST+'products/tags',{'name':t['name'],'slug':t['slug']})['id']
            M['tag'][t['name']]=dt[t['name'].lower()]
        at=[]
        for a in p['attributes']:
            if a['taxonomy']=='pa_brand':
                for t in a['terms']:
                    if t['name'].lower() not in dterm: http('POST',DST+f'products/attributes/{attr}/terms',{'name':t['name'],'slug':t['slug']});dterm.add(t['name'].lower())
                at.append({'id':attr,'visible':True,'variation':False,'options':[t['name'] for t in a['terms']]})
            else: at.append({'name':a['name'],'visible':True,'variation':False,'options':[t['name'] for t in a['terms']]})
        v={'name':html.unescape(p['name']),'slug':p['slug'],'type':'simple','status':'publish','sku':p['sku'],'regular_price':precio(p),'description':p['description'],'short_description':p['short_description'],
           'categories':[{'id':M['cat'][str(c['id'])]} for c in p['categories'] if str(c['id']) in M['cat']],'tags':[{'id':M['tag'][t['name']]} for t in p['tags'] if M['tag'].get(t['name'])],
           'brands':[{'id':M['brand'][b['name']]} for b in p['brands'] if M['brand'].get(b['name'])],'images':[{'src':x['src'],'alt':html.unescape(p['name'])} for x in p['images']],'attributes':at,
           'manage_stock':False,'stock_status':'instock' if p['is_in_stock'] else 'onbackorder','backorders':'notify' if not p['is_in_stock'] else 'no','weight':p['weight'] or ''}
        r=http('POST',DST+'products',v)
        if r.get('id'):M['prod'][str(p['id'])]=r['id'];ok+=1
        else:err+=1;print('ERROR',p['sku'],str(r)[:150])
        guardar(M)
    print('creados',ok,'errores',err)
if __name__=='__main__':
    {'ver':ver,'copiar':copiar}[sys.argv[1]]() if sys.argv[1]!='cats' else None
