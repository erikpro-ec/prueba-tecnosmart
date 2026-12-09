"""Replica productos de tecnosmart.com.ec (API pública Store) a servidores.ec (WooCommerce REST, clave inyectada por el proxy).
Fases:  python3 -I replicar.py taxonomia [--aplica]     categorías, marcas, atributo Brand + términos, etiquetas
        python3 -I replicar.py productos [--aplica] [--limite N] [--solo SKU,SKU]
Sin --aplica solo muestra. Idempotente: guarda mapa_servidores.json (id origen -> id destino)."""
import sys,json,subprocess,os,html,re
SRC='https://www.tecnosmart.com.ec/wp-json/wc/store/v1/';DST='https://servidores.ec/wp-json/wc/v3/'
SCOPE=[152,81,27,79,142];MAPA='mapa_servidores.json';IVA=1.15
def http(m,u,body=None):
    a=['curl','-s','-m','180','-X',m,u,'-H','Content-Type: application/json']
    if body is not None: a+=['--data-binary','@-']
    r=subprocess.run(a,input=json.dumps(body) if body is not None else None,capture_output=True,text=True)
    try: return json.loads(r.stdout)
    except Exception: raise RuntimeError(r.stdout[:300])
def dget(path):
    out=[];pg=1
    while True:
        d=http('GET',f'{DST}{path}{"&" if "?" in path else "?"}per_page=100&page={pg}');
        if isinstance(d,dict) and d.get('code'): raise RuntimeError(d)
        out+=d
        if len(d)<100: return out
        pg+=1
def sget(path):
    out=[];pg=1
    while True:
        d=http('GET',f'{SRC}{path}{"&" if "?" in path else "?"}per_page=100&page={pg}');out+=d
        if len(d)<100: return out
        pg+=1
def origen():
    S={}
    for c in SCOPE:
        for p in sget(f'products?category={c}'): S[p['id']]=p
    return S
def cargar(): return json.load(open(MAPA)) if os.path.exists(MAPA) else {'cat':{},'brand':{},'term':{},'tag':{},'prod':{}}
def taxonomia(aplica):
    M=cargar();S=origen()
    scat={c['id']:c for c in sget('products/categories')}
    usadas=set()
    for p in S.values():
        for c in p['categories']:
            i=c['id']
            while i and i not in usadas: usadas.add(i);i=scat[i]['parent']
    dcat={c['name'].lower():c for c in dget('products/categories')}
    def crear_cat(i):
        if str(i) in M['cat']: return M['cat'][str(i)]
        c=scat[i];par=crear_cat(c['parent']) if c['parent'] else 0
        ex=dcat.get(html.unescape(c['name']).lower())
        if ex: M['cat'][str(i)]=ex['id'];print('cat existe',c['name'],ex['id']);return ex['id']
        print('cat NUEVA',c['name'],'padre',par)
        if not aplica: return -i
        r=http('POST',DST+'products/categories',{'name':html.unescape(c['name']),'slug':c['slug'],'parent':par});M['cat'][str(i)]=r['id'];dcat[c['name'].lower()]=r;return r['id']
    for i in sorted(usadas): crear_cat(i)
    # marcas
    dbr={b['name'].lower():b for b in dget('products/brands')};nombres={}
    for p in S.values():
        for b in p['brands']: nombres[b['name']]=b['slug']
    for n,sl in sorted(nombres.items()):
        if n.lower() in dbr: M['brand'][n]=dbr[n.lower()]['id'];continue
        print('marca NUEVA',n)
        if aplica: r=http('POST',DST+'products/brands',{'name':n,'slug':sl});M['brand'][n]=r['id']
    # atributo global Brand
    da={a['slug']:a for a in dget('products/attributes')}
    if 'pa_brand' not in da:
        print('atributo NUEVO Brand')
        aid=http('POST',DST+'products/attributes',{'name':'Brand','slug':'brand','type':'select','order_by':'name'})['id'] if aplica else None
    else: aid=da['pa_brand']['id']
    M['attr_brand']=aid
    terms={t['name']:t for a in S.values() for at in a['attributes'] if at['taxonomy']=='pa_brand' for t in at['terms']}
    if aid:
        dt={t['name'].lower():t for t in dget(f'products/attributes/{aid}/terms')}
        for n,t in sorted(terms.items()):
            if n.lower() in dt: continue
            print('término Brand NUEVO',n)
            if aplica: http('POST',DST+f'products/attributes/{aid}/terms',{'name':n,'slug':t['slug']})
    else:
        for n in sorted(terms): print('término Brand NUEVO',n)
    # etiquetas
    dtag={t['name'].lower():t for t in dget('products/tags')};tg={}
    for p in S.values():
        for t in p['tags']: tg[t['name']]=t['slug']
    nuevas=0
    for n,sl in sorted(tg.items()):
        if n.lower() in dtag: M['tag'][n]=dtag[n.lower()]['id'];continue
        nuevas+=1
        if aplica: r=http('POST',DST+'products/tags',{'name':n,'slug':sl});M['tag'][n]=r['id']
    print('etiquetas nuevas',nuevas,'de',len(tg))
    if aplica: json.dump(M,open(MAPA,'w'),indent=1,ensure_ascii=False)
def precio(p): return f"{int(p['prices']['regular_price'])/10**p['prices']['currency_minor_unit']/IVA:.2f}"
def productos(aplica,lim,solo):
    M=cargar();S=origen();d_sku={p['sku'] for p in dget('products?status=any') if p['sku']};n=0
    for p in S.values():
        if str(p['id']) in M['prod'] or (p['sku'] and p['sku'] in d_sku): continue
        if solo and p['sku'] not in solo: continue
        if n>=lim: break
        n+=1
        at=[]
        for a in p['attributes']:
            if a['taxonomy']=='pa_brand' and M.get('attr_brand'): at.append({'id':M['attr_brand'],'visible':True,'variation':False,'options':[t['name'] for t in a['terms']]})
            else: at.append({'name':a['name'],'visible':True,'variation':False,'options':[t['name'] for t in a['terms']]})
        v={'name':html.unescape(p['name']),'slug':p['slug'],'type':'simple','status':'draft','sku':p['sku'],'regular_price':precio(p),
           'description':p['description'],'short_description':p['short_description'],
           'categories':[{'id':M['cat'][str(c['id'])]} for c in p['categories']],'tags':[{'id':M['tag'][t['name']]} for t in p['tags'] if t['name'] in M['tag']],
           'brands':[{'id':M['brand'][b['name']]} for b in (p['brands'] or ([{'name':'UGREEN'}] if 'UGREEN' in p['name'] else [])) if b['name'] in M['brand']],
           'images':[{'src':i['src'],'alt':i.get('alt','')} for i in p['images']],'attributes':at,
           'manage_stock':False,'stock_status':'instock' if p['is_in_stock'] else 'outofstock','weight':p['weight'] or ''}
        print(p['sku'],v['name'][:70],'| $',v['regular_price'],'|',len(v['images']),'img')
        if not aplica: continue
        r=http('POST',DST+'products',v)
        if r.get('id'): M['prod'][str(p['id'])]=r['id']
        else: print('  ERROR',str(r)[:200])
        json.dump(M,open(MAPA,'w'),indent=1,ensure_ascii=False)
if __name__=='__main__':
  a=sys.argv
  if a[1]=='taxonomia': taxonomia('--aplica' in a)
  else: productos('--aplica' in a,int(a[a.index('--limite')+1]) if '--limite' in a else 10**6,set(a[a.index('--solo')+1].split(',')) if '--solo' in a else None)
