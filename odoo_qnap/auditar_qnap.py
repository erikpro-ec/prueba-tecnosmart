"""Audita los QNAP nuevos contra la ficha es-es de qnap.com y corrige: bahías mixtas/solo SSD, líneas en inglés, nota Legacy.
Uso: python3 -I auditar_qnap.py [--aplica]   (páginas en scratchpad/aud/pg_<slug>.html)"""
import sys,re,json,html,subprocess
sys.path.insert(0,'/tmp/claude-0/s/749394754547/scratchpad');sys.path.insert(0,'/tmp/claude-0/s/749394754547/scratchpad/aud')
from od import call
from audit import D,spec as _spec,segs
from bs4 import BeautifulSoup
AP='--aplica' in sys.argv
def spec(slug):
    h=open(D+f'pg_{slug}.html').read()
    if not h: return {},False
    b=BeautifulSoup(h,'html.parser');t=b.select_one('table.hardware-spec-table');d={}
    for r in t.select('tr') if t else []:
        td=r.find_all('td')
        if len(td)==2:
            v=re.sub(r'\s+',' ',td[1].get_text(' ',strip=True))
            if not v.strip('() ') and td[1].select_one('i.bi-check2'): v='Sí'
            d.setdefault(td[0].get_text(' ',strip=True),v)
    for s in b(['script','style']): s.decompose()
    return d,bool(re.search(r'\(Legacy\)',re.sub(r'\s+',' ',b.get_text(' '))))
def bays(d):
    S=[x for x in segs(d.get('Bahía unidad','').split(' El sistema')[0]) if x[2] in('SATA','SAS') and x[1]]
    if len(set(s for _,s,_ in S))>1:
        return f"{sum(n for n,_,_ in S)} bahías: "+' + '.join(f'{n} de {s}'+(' (solo SSD)' if s=='2,5"' else '') for n,s,k in S),'mixto'
    if len(S)==1 and S[0][1]=='2,5"' and S[0][2]=='SATA' and not re.search(r'discos duros|HDD',d.get('Compatibilidad unidad',''),re.I):
        return f'{S[0][0]} bahías SATA 2,5" (solo SSD, no admite discos de 3,5")','ssd'
    return None
KEYS=re.compile(r'^(CPU|Memoria|Ranura para memoria|Bahía|Compatibilidad unidad|Intercambiable|Ranura M|Puerto|Ranura PCIe|Salida HDMI|Factor|Dimensiones|Peso \(neto\)|Temperatura operativa|Humedad|Unidad de alim|Consumo|Ventilador|Pantalla|Wake|Jumbo|Motor|Procesadores gráf|Garantía|Indicadores)',re.I)
def limpia(v):
    v=re.sub(r'(Consulte|Para ver|Para la lista|Visite|visite)[^.]*?(https?://\S+|compatibilidad)[^.]*\.?','',v);v=re.sub(r'https?://\S+','',v).strip()
    return v[:240].rstrip(' ,;')
def specs_li(d): return ''.join(f'<li>{html.escape(k+": "+limpia(v),quote=False)}</li>' for k,v in d.items() if KEYS.match(k) and limpia(v))
def red(d):
    P=[]
    for k,v in d.items():
        m=re.match(r'Puerto\s+(\d+(?:,\d+)?)\s*GbE',k);g=re.match(r'Puerto Gigabit Ethernet',k);n=re.match(r'\s*(\d+)',v)
        if (m or g) and n and int(n.group(1))>0: P.append(f"{n.group(1)}x {m.group(1) if m else '1'}GbE")
    return 'Red: '+', '.join(P) if P else None
EN=re.compile(r'\b(the|with|for|only|or|slot|slots|supports?|preinstalled|included|optional|requires?|modules?|not|available|connections?|ports?|compatible|except|adapter|bundled|ambient)\b',re.I)
def arregla(ref,slug,L,S):
    d,leg=spec(slug)
    if not d: return L,S,['sin ficha']
    ch=[];b=bays(d)
    nl=re.sub(r'(<h4>Especificaciones técnicas</h4><ul>).*?(</ul>)',lambda m:m.group(1)+specs_li(d)+m.group(2),L,flags=re.S) if '<h4>Especificaciones técnicas</h4>' in L else L
    if nl!=L: ch.append('specs');L=nl
    r=red(d)
    if r and re.search(r'<li>(?:<b>)?Red:(?:</b>)?[^<]*(Port|port)',L): L=re.sub(r'<li>(?:<b>)?Red:(?:</b>)?.*?</li>','<li><b>Red:</b> '+r[5:]+'.</li>',L,count=1,flags=re.S);ch.append('red')
    notas=[]
    if b:
        ch.append('bahías-'+b[1]);suf=re.search(r', más [^<]*',re.search(r'<li>(?:<b>)?Capacidad:(?:</b>)?.*?</li>',L,re.S).group(0)) if re.search(r'<li>(?:<b>)?Capacidad:',L) else None
        L=re.sub(r'<li>(?:<b>)?Capacidad:(?:</b>)?.*?</li>','<li><b>Capacidad:</b> '+html.escape(b[0],quote=False)+(suf.group(0).rstrip('.') if suf else '')+'.</li>',L,count=1,flags=re.S)
        S='\n'.join((b[0] if re.match(r'^\d+ bah',x) and i>0 else x) for i,x in enumerate(S.split('\n')))
        notas.append('Bahías: '+b[0]+('. Las bahías de 2,5" admiten únicamente SSD.' if 'solo SSD' in b[0] else '.')) if b[1]=='mixto' else notas.append('Todas las bahías son de 2,5" y admiten únicamente SSD SATA; no acepta discos duros de 3,5".')
    if leg: ch.append('legacy');notas.append('QNAP clasifica este modelo como Legacy (producto en fin de ciclo de venta).')
    if notas and 'A tener en cuenta' not in L: L=L.replace('<h4>Garantía y servicio</h4>','<h4>A tener en cuenta</h4><ul>'+''.join(f'<li>{html.escape(x,quote=False)}</li>' for x in notas)+'</ul><h4>Garantía y servicio</h4>')
    return L,S,ch
rows=json.load(open(D+'rows.json'));W='https://servidores.ec/wp-json/wc/v3/products'
def wp(m,u,b=None):
    a=['curl','-s','-m','90','-X',m,u,'-H','Content-Type: application/json']+(['--data-binary',json.dumps(b)] if b else [])
    for _ in range(3):
        try: return json.loads(subprocess.run(a,capture_output=True,text=True).stdout)
        except Exception: pass
    return []
import os
PEND='/tmp/claude-0/s/749394754547/scratchpad/aud/pendientes.json'
pend=set(json.load(open(PEND))) if os.path.exists(PEND) else {'SRV0102'}
def publica(tid,ref):
    r=subprocess.run(['curl','-s','-m','280','-X','POST','https://newerp.tecnosmart.com.ec/json/2/product.template/action_woo_publish','-H','X-Odoo-Database: newerp_tecnosmart_com_ec','-H','Content-Type: application/json','-d',json.dumps({'ids':[tid]})],capture_output=True,text=True)
    if r.stdout.strip()!='true' and 'True' not in r.stdout and r.stdout.strip()!='true': pend.add(ref);print('  publicación woo pendiente',ref,r.stdout[:80])
    else: pend.discard(ref)
    json.dump(sorted(pend),open(PEND,'w'))
n=0;import collections;C=collections.Counter()
for ref,slug in rows:
    t=call('product.template','search_read',{'domain':[('default_code','=',ref)],'fields':['id','catalog_editorial_description_long','description_sale']})[0]
    L,S,ch=arregla(ref,slug,t['catalog_editorial_description_long'],t['description_sale'] or '')
    for c in ch: C[c]+=1
    if ref in pend and AP: publica(t['id'],ref)
    if not [c for c in ch if c!='sin ficha'] or (L==t['catalog_editorial_description_long'] and S==t['description_sale']): continue
    n+=1
    if not AP: continue
    corta='<p>'+'<br>\n'.join(map(html.escape,S.split('\n')[1:]))+'</p>'
    call('product.template','write',{'ids':[t['id']],'vals':{'catalog_editorial_description_long':L,'description_sale':S,'catalog_editorial_description_short':corta}})
    publica(t['id'],ref)
    d=wp('GET',W+f'?sku={ref}&status=any&_fields=id')
    if d: wp('PUT',W+f"/{d[0]['id']}",{'description':L,'short_description':corta})
    print(ref,ch,flush=True)
print('a corregir',n,dict(C))
