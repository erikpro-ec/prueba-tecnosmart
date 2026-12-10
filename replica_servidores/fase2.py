"""Fase 2: clona TODAS las categorías, clona productos extra (palabras clave en el título) y clasifica.
Uso: python3 -I fase2.py cats|extra|ver [--aplica]"""
import sys,json,html,re
sys.path.insert(0,'/home/user/prueba-tecnosmart/replica_servidores')
from replicar import http,dget,cargar,MAPA,DST,precio
import os;R=os.environ.get('SEC_TMP','/tmp/sec_sync/');os.makedirs(R,exist_ok=True)
KW=['DC600M','DC3000ME','online','power station','PNY','router','para servidor']
def guardar(M): json.dump(M,open(MAPA,'w'),indent=1,ensure_ascii=False)
def cats(ap):
    M=cargar();C={c['id']:c for c in json.load(open(R+'cats.json'))};dc=dget('products/categories')
    def dest(i):
        if str(i) in M['cat']: return M['cat'][str(i)]
        c=C[i];par=dest(c['parent']) if c['parent'] else 0;nm=html.unescape(c['name'])
        ex=next((d for d in dc if d['name'].lower()==nm.lower() and d['parent']==par and (d['slug']==c['slug'] or not any(M['cat'].get(k)==d['id'] for k in M['cat']))),None)
        if not ex:
            r=http('POST',DST+'products/categories',{'name':nm,'slug':c['slug'],'parent':par}) if ap else {'id':-i,'name':nm,'parent':par,'slug':c['slug']}
            ex=r;dc.append(r);print('nueva',nm,'(padre',par,')')
        M['cat'][str(i)]=ex['id'];return ex['id']
    for i in C:
        if C[i]['slug']!='sin-categorizar' and i!=15: dest(i)
    if ap: guardar(M)
    print('categorías mapeadas',len(M['cat']))
def extra(ap):
    M=cargar();A=json.load(open(R+'all.json'));sel={}
    for i,p in A.items():
        if str(i) in M['prod']: continue
        if any(k.lower() in p['name'].lower() for k in KW): sel[i]=p
    print(len(sel),'productos extra')
    dsku={p['sku'] for p in dget('products?status=any&_fields=id,sku') if p['sku']}
    db={b['name'].lower():b['id'] for b in dget('products/brands')};dt={t['name'].lower():t['id'] for t in dget('products/tags')}
    attr=M['attr_brand'];dterm={t['name'].lower() for t in dget(f'products/attributes/{attr}/terms')}
    ok=0
    for i,p in sel.items():
        if p['sku'] and p['sku'] in dsku: continue
        for b in (p['brands'] or ([{'name':'UGREEN','slug':'ugreen'}] if 'UGREEN' in p['name'] else [])):
            if b['name'].lower() not in db and ap: db[b['name'].lower()]=http('POST',DST+'products/brands',{'name':b['name'],'slug':b['slug']})['id']
            M['brand'][b['name']]=db.get(b['name'].lower())
        for t in p['tags']:
            if t['name'].lower() not in dt and ap: dt[t['name'].lower()]=http('POST',DST+'products/tags',{'name':t['name'],'slug':t['slug']})['id']
            M['tag'][t['name']]=dt.get(t['name'].lower())
        at=[]
        for a in p['attributes']:
            if a['taxonomy']=='pa_brand':
                for t in a['terms']:
                    if t['name'].lower() not in dterm and ap: http('POST',DST+f'products/attributes/{attr}/terms',{'name':t['name'],'slug':t['slug']});dterm.add(t['name'].lower())
                at.append({'id':attr,'visible':True,'variation':False,'options':[t['name'] for t in a['terms']]})
            else: at.append({'name':a['name'],'visible':True,'variation':False,'options':[t['name'] for t in a['terms']]})
        v={'name':html.unescape(p['name']),'slug':p['slug'],'type':'simple','status':'publish','sku':p['sku'],'regular_price':precio(p),'description':p['description'],'short_description':p['short_description'],
           'categories':[{'id':M['cat'][str(c['id'])]} for c in p['categories'] if str(c['id']) in M['cat']],'tags':[{'id':M['tag'][t['name']]} for t in p['tags'] if M['tag'].get(t['name'])],
           'brands':[{'id':M['brand'][b['name']]} for b in p['brands'] if M['brand'].get(b['name'])],'images':[{'src':x['src'],'alt':x.get('alt','')} for x in p['images']],'attributes':at,
           'manage_stock':False,'stock_status':'instock' if p['is_in_stock'] else 'outofstock','weight':p['weight'] or ''}
        print(p['sku'],v['name'][:60],'$',v['regular_price'])
        if not ap: continue
        r=http('POST',DST+'products',v)
        if r.get('id'): M['prod'][str(i)]=r['id'];ok+=1
        else: print('  ERROR',str(r)[:150])
        guardar(M)
    print('creados',ok)
a=sys.argv
{'cats':cats,'extra':extra}[a[1]]('--aplica' in a)
