"""Agrega 'Número de parte' + 'Link del Fabricante' al final de la descripción corta (tecnosmart.com.ec y servidores.ec)
para QNAP, Synology, UGREEN, Logitech, Dell, HPE y Western Digital, con el enlace oficial verificado.
- tecnosmart: solo SEO/GEO (descripción corta y _ts_mpn vacío). servidores.ec: igual.
- Mantiene la rutina de 8 h: actualiza la huella _sync_src_short en servidores.ec para no pisar sus textos.
Respaldo: backup_fase2/link_fabricante_antes.json. Uso: python3 -I link_fabricante.py [--aplica]"""
import sys,json,subprocess,re,html,hashlib,os,openpyxl
AP='--aplica' in sys.argv
D='/tmp/claude-0/s/749394754547/scratchpad/seo/'
T={p['id']:p for p in json.load(open(D+'tec.json'))};S={p['id']:p for p in json.load(open(D+'sec.json'))}
pm=json.load(open(D+'pmap.json'));pw=json.load(open(D+'pw_out.json'))
found={k:v['ok'] for k,v in pw.items() if v['ok']};found.update({k:v['ok'] for k,v in pm['lg'].items()})
TB='https://www.tecnosmart.com.ec/wp-json/wc/v3/';SB='https://servidores.ec/wp-json/wc/v3/'
def h(s):return hashlib.sha1((s or '').strip().encode()).hexdigest()[:16]
def md(p):return {m['key']:m['value'] for m in p['meta_data']}
wb=openpyxl.load_workbook('/home/user/prueba-tecnosmart/QNAP_NAS_enriquecimiento_Odoo.xlsx',read_only=True,data_only=True)
qmfr={str(r[35]):str(r[0]) for r in wb['Productos'].iter_rows(min_row=2,values_only=True) if r[35] and r[0]}
def mpn(p,key):
    n=p['name'];m=md(p).get('_ts_mpn') or ''
    if m.strip():return m.strip()
    b=key.split('|')[0];sk=p['sku'] or ''
    if b=='qnap':return qmfr.get(sk) or (sk if re.match(r'^(TS|TVS|TL|TBS|TDS|TES)-',sk) else key.split('|')[1].upper())
    if b=='syn':
        x=re.search(r'\(([A-Z]{2,4}\d[A-Z0-9+\-]*)\)',n);return x.group(1) if x else key.split('|')[1].upper()
    if b=='wd':return key.split('|')[1].upper()
    if b=='hpe':return sk if re.match(r'^[A-Z0-9]{5,7}-[A-Z0-9]{3}$',sk) else ''
    if b=='dell':
        if re.match(r'^\d{3}-[A-Z0-9]{4}$',sk):return sk
        x=re.search(r'\(([A-Z0-9]{5})\)',n);return x.group(1) if x else ''
    return ''
def linea(url,num,short):
    txt=re.sub(r'<[^>]+>',' ',short)
    pn=f'Número de parte: <strong>{html.escape(num)}</strong> · ' if num and num.lower() not in txt.lower() else ''
    return f'<p class="link-fabricante">{pn}<a href="{html.escape(url)}" target="_blank" rel="noopener">Link del Fabricante</a></p>'
plan={'tec':[],'sec':[]};sin=[]
for pk,key in pm['pmap'].items():
    site,pid=pk.split('|');p=(T if site=='tec' else S)[int(pid)]
    if key not in found:sin.append((site,p['sku'],p['name'][:70],key));continue
    if 'Link del Fabricante' in p['short_description']:continue
    num=mpn(p,key);new=(p['short_description'] or '').rstrip()+'\n'+linea(found[key],num,p['short_description'] or '')
    up={'id':p['id'],'short_description':new}
    if num and not (md(p).get('_ts_mpn') or '').strip():up['meta_data']=[{'key':'_ts_mpn','value':num}]
    plan[site].append((up,p))
print('con enlace: tec',len(plan['tec']),'sec',len(plan['sec']),'| sin enlace',len(sin))
json.dump(sin,open('backup_fase2/link_fabricante_sin_enlace.json','w'),indent=1,ensure_ascii=False)
for s in('tec','sec'):
    for up,p in plan[s][:2]:print(s,p['sku'],'|',up['short_description'][-220:].replace('\n',' '))
if not AP:sys.exit()
B='backup_fase2/link_fabricante_antes.json'
if not os.path.exists(B):json.dump({s:[{'id':p['id'],'sku':p['sku'],'short_description':p['short_description'],'_ts_mpn':md(p).get('_ts_mpn','')} for up,p in plan[s]] for s in plan},open(B,'w'),ensure_ascii=False)
def batch(base,items):
    res=[]
    for i in range(0,len(items),40):
        r=subprocess.run(['curl','-s','-m','240','-X','POST','-H','Content-Type: application/json','-d',json.dumps({'update':items[i:i+40]}),base+'products/batch'],capture_output=True,text=True).stdout
        d=json.loads(r).get('update',[]);res+=d
        print(' ',base[8:20],i,'ok',sum(1 for u in d if u.get('id') and not u.get('error')),[u['error'] for u in d if u.get('error')][:1])
    return res
rt=batch(TB,[u for u,p in plan['tec']])
newshort={u['sku']:u['short_description'] for u in rt if u.get('sku') and u.get('short_description')}
# servidores.ec: su propia descripción + huella de la nueva corta de tecnosmart (la rutina no pisará)
secu=[]
idx={up['id']:up for up,p in plan['sec']}
for p in S.values():
    if p['sku'] in newshort and '_sync_src_short' in md(p):
        u=idx.setdefault(p['id'],{'id':p['id']});u.setdefault('meta_data',[]).append({'key':'_sync_src_short','value':h(newshort[p['sku']])})
batch(SB,list(idx.values()))
