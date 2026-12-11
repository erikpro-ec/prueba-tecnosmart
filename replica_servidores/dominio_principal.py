"""Dominio principal por categoría (canonical cruzado con Yoast, por SKU idéntico en ambas tiendas).
servidores.ec manda en Servidores y NAS; tecnosmart.com.ec manda en Laptops, Monitores y Computadoras.
Respaldo del canonical previo en backup_fase2/canonical_antes.json. Uso: python3 -I dominio_principal.py [--aplica]"""
import sys,json,subprocess,os
AP='--aplica' in sys.argv
D='/tmp/claude-0/s/749394754547/scratchpad/seo/'
T=json.load(open(D+'tec.json'));S=json.load(open(D+'sec.json'))
TB='https://www.tecnosmart.com.ec/wp-json/wc/v3/';SB='https://servidores.ec/wp-json/wc/v3/'
tc={c['id']:c for c in json.load(open(D+'tec_cats.json'))};sc={c['id']:c for c in json.load(open(D+'sec_cats.json'))}
def anc(cats,cid):
    out=[]
    while cid:out.append(cid);cid=cats.get(cid,{}).get('parent',0)
    return out
def md(p):return {m['key']:m['value'] for m in p['meta_data']}
TEC_MANDA={147,28,29}   # Computadoras (incluye PCs, Mini, AIO, IA Agentic), Laptops, Monitores en tecnosmart
SEC_MANDA={38,149}      # Servidores y Dispositivos NAS en servidores.ec
TEC_SRV={152,81}        # Servidores y Dispositivos NAS en tecnosmart
SEC_PC={142,234,241}    # Computadoras, Laptops, Monitores en servidores.ec
ts={p['sku']:p for p in T if p['sku']};ss={p['sku']:p for p in S if p['sku']}
plan=[]
for sku,p in ts.items():
    if sku in ss and any(set(anc(tc,c['id']))&TEC_SRV for c in p['categories']):
        plan.append(('tec',p['id'],sku,ss[sku]['permalink'],md(p).get('_yoast_wpseo_canonical','')))
for sku,p in ss.items():
    if sku in ts and any(set(anc(sc,c['id']))&SEC_PC for c in p['categories']):
        plan.append(('sec',p['id'],sku,ts[sku]['permalink'],md(p).get('_yoast_wpseo_canonical','')))
import collections
print(collections.Counter(x[0] for x in plan),'| ya tenían canonical:',sum(1 for x in plan if x[4]))
B='backup_fase2/canonical_antes.json'
if AP and not os.path.exists(B):json.dump([{'sitio':a,'id':i,'sku':s,'canonical_previo':c} for a,i,s,_,c in plan],open(B,'w'),indent=1)
def batch(base,items):
    for i in range(0,len(items),50):
        r=subprocess.run(['curl','-s','-m','180','-X','POST','-H','Content-Type: application/json','-d',json.dumps({'update':items[i:i+50]}),base+'products/batch'],capture_output=True,text=True).stdout
        d=json.loads(r);print(' lote',i,'ok',sum(1 for u in d.get('update',[]) if u.get('id') and not u.get('error')),'errores',[u.get('error') for u in d.get('update',[]) if u.get('error')][:2])
if AP:
    for site,base in(('tec',TB),('sec',SB)):
        it=[{'id':i,'meta_data':[{'key':'_yoast_wpseo_canonical','value':u}]} for a,i,s,u,c in plan if a==site]
        print(site,len(it));batch(base,it)
for x in plan[:3]+[x for x in plan if x[0]=='sec'][:2]:print(x[:4])
