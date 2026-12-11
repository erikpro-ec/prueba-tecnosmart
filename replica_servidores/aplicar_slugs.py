"""Acorta slugs de productos (categoría-marca-modelo). WordPress guarda el slug anterior (_wp_old_slug) y redirige 301.
Solo cambia el campo slug: no toca id, SKU, precio, stock ni metas (la conexión con Odoo usa id/SKU).
Uso: python3 -I aplicar_slugs.py sec|tec [--aplica] [--limite N]"""
import sys,json,subprocess,os,time,re
sys.path.insert(0,'/home/user/prueba-tecnosmart/replica_servidores');import slug_corto as S
site=sys.argv[1];AP='--aplica' in sys.argv;LIM=int(sys.argv[sys.argv.index('--limite')+1]) if '--limite' in sys.argv else 0
B={'sec':'https://servidores.ec/wp-json/wc/v3/','tec':'https://www.tecnosmart.com.ec/wp-json/wc/v3/'}[site]
def http(m,u,b=None):
    for i in range(6):
        r=subprocess.run(['curl','-s','-m','180','-X',m,'-H','Content-Type: application/json']+(['-d',json.dumps(b)] if b is not None else [])+[u],capture_output=True,text=True).stdout
        try:return json.loads(r)
        except Exception:time.sleep(5*(i+1))
    raise RuntimeError(u)
P=[];pg=1
while True:
    d=http('GET',B+f'products?status=any&per_page=100&page={pg}&_fields=id,name,slug,sku,status,categories,brands,meta_data');P+=d
    if len(d)<100:break
    pg+=1
Q=[{'id':p['id'],'name':p['name'],'slug':p['slug'],'status':p['status'],'cats':[c['name'] for c in p['categories']],'brand':(p['brands'][0]['name'] if p.get('brands') else ''),
    'mpn':next((m['value'] for m in p['meta_data'] if m['key']=='_ts_mpn'),''),'sku':p['sku']} for p in P]
S.set_brands([q['brand'] for q in Q]);R=S.asignar(Q)
BK=f'backup_fase2/slugs_{site}_antes.json'
old=json.load(open(BK)) if os.path.exists(BK) else {}
for q in Q:old.setdefault(str(q['id']),{'slug':q['slug'],'name':q['name'],'sku':q['sku']})
json.dump(old,open(BK,'w'),ensure_ascii=False,indent=0)
cambios=[(q,R[q['id']]) for q in Q if R[q['id']]!=q['slug'] and (q['slug']=='' or len(R[q['id']])<len(q['slug']))]
if LIM:cambios=cambios[:LIM]
json.dump(Q,open(f'/tmp/claude-0/s/749394754547/scratchpad/{site}_q.json','w'),ensure_ascii=False)
print(site,'productos',len(Q),'| a cambiar',len(cambios))
for q,s in cambios[:8]:print('  ',q['slug'][:60] or '(borrador)','->',s)
if not AP:sys.exit()
ok=err=0
for i in range(0,len(cambios),50):
    r=http('POST',B+'products/batch',{'update':[{'id':q['id'],'slug':s} for q,s in cambios[i:i+50]]})
    for u in r.get('update',[]):
        if u.get('error'):err+=1;print('ERR',u.get('id'),str(u['error'])[:100])
        else:ok+=1
    print(' lote',i//50+1,'ok',ok,'err',err,flush=True)
json.dump({str(q['id']):s for q,s in cambios},open(f'backup_fase2/slugs_{site}_nuevos.json','w'),ensure_ascii=False,indent=0)
print('listo',ok,err)
