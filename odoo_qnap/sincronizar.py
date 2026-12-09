"""Compara descripciones de Odoo con tecnosmart.com.ec y servidores.ec y re-sincroniza las que difieran."""
import sys,re,json,html,subprocess
sys.path.insert(0,'/tmp/claude-0/s/749394754547/scratchpad')
from od import call
rows=json.load(open('/tmp/claude-0/s/749394754547/scratchpad/aud/rows.json'))
def g(m,u,b=None):
    a=['curl','-s','-m','120','-X',m,u,'-H','Content-Type: application/json']+(['--data-binary',json.dumps(b)] if b else [])
    for _ in range(3):
        try: return json.loads(subprocess.run(a,capture_output=True,text=True).stdout)
        except Exception: pass
    return []
N=lambda s:re.sub(r'\s+',' ',html.unescape(re.sub(r'<[^>]+>',' ',s or ''))).replace('″','"').strip()
bad_t=[];bad_s=[]
for ref,_ in rows:
    t=call('product.template','search_read',{'domain':[('default_code','=',ref)],'fields':['id','catalog_editorial_description_long','catalog_editorial_description_short']})[0]
    L=t['catalog_editorial_description_long'];C=t['catalog_editorial_description_short']
    for nombre,base,bad in (('t','https://www.tecnosmart.com.ec/wp-json/wc/v3/products','bt'),('s','https://servidores.ec/wp-json/wc/v3/products','bs')):
        d=g('GET',f'{base}?sku={ref}&status=any&_fields=id,description,short_description')
        if not d: continue
        if N(d[0]['description'])!=N(L) or N(d[0]['short_description'])!=N(C):
            (bad_t if nombre=='t' else bad_s).append((ref,t['id'],d[0]['id'],L,C))
print('difieren tecnosmart',[x[0] for x in bad_t],'servidores',len(bad_s))
if '--aplica' in sys.argv:
    for ref,tid,wid,L,C in bad_t:
        r=subprocess.run(['curl','-s','-m','280','-X','POST','https://newerp.tecnosmart.com.ec/json/2/product.template/action_woo_publish','-H','X-Odoo-Database: newerp_tecnosmart_com_ec','-H','Content-Type: application/json','-d',json.dumps({'ids':[tid]})],capture_output=True,text=True);print('woo',ref,r.stdout[:20])
    for ref,tid,wid,L,C in bad_s: g('PUT',f'https://servidores.ec/wp-json/wc/v3/products/{wid}',{'description':L,'short_description':C});print('servidores',ref,flush=True)
