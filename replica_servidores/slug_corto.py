"""Slugs cortos categoría-marca-modelo (servidores.ec y tecnosmart.com.ec).
python3 -I slug_corto.py datos.json  -> vista previa."""
import re,unicodedata,html
def norm(s):return re.sub(r'[^a-z0-9]+','-',unicodedata.normalize('NFKD',html.unescape(s)).encode('ascii','ignore').decode().lower()).strip('-')
TIT=[(r'^(disco )?ssd|^unidad ssd|^disco ssd',"ssd"),(r'^(servidor )?nas|^nas ',"nas"),(r'jbod|banco de expansion|expansion',"expansion"),(r'^disco|^dusco|^hdd',"disco-duro"),
     (r'^servidor|^server',"servidor"),(r'^power station',"power-station"),(r'^ups|^no break',"ups"),(r'^switch',"switch"),(r'^router|^sistema mesh|^mesh',"router"),
     (r'^access point|^punto de acceso',"access-point"),(r'^memoria',"memoria"),(r'^mini pc',"mini-pc"),(r'^(laptop|portatil|notebook)',"laptop"),(r'^monitor',"monitor"),
     (r'^workstation',"workstation"),(r'^(pc|computadora|desktop|all in one|aio)',"pc"),(r'^upgrade|^extension de garantia|^garantia',"garantia"),(r'^(kit )?rieles|^kit de rieles',"rieles"),
     (r'^combo',"combo"),(r'^(headset|audifono|auricular)',"audifonos"),(r'^cable',"cable"),(r'^adaptador (de red )?wi ?fi|^adaptador wi',"adaptador-wifi"),(r'^adaptador',"adaptador"),
     (r'^hub',"hub"),(r'^bateria',"bateria"),(r'^mouse',"mouse"),(r'^teclado',"teclado"),(r'^tarjeta de video',"tarjeta-video"),(r'^tarjeta',"tarjeta"),(r'^procesador',"procesador"),
     (r'^(placa|mainboard|motherboard)',"mainboard"),(r'^fuente',"fuente"),(r'^camara',"camara"),(r'^impresora',"impresora"),(r'^licencia',"licencia"),(r'^(water |liquid |air )?cooler|^disipador|^enfriamiento liquido',"cooler"),(r'^(memoria )?micro ?sd',"micro-sd"),(r'^(mini )?parlante',"parlante"),(r'^tableta',"tablet"),(r'^(memoria )?ram',"memoria"),(r'^computador',"pc"),
     (r'^case|^gabinete|^chasis',"case"),(r'^parlante|^bocina',"parlante"),(r'^tablet',"tablet"),(r'^proyector',"proyector"),(r'^silla',"silla")]
CAT=[(r'garant',"garantia"),(r'\bnas\b|almacenamiento empresarial',"nas"),(r'ssd',"ssd"),(r'disco.*duro|discos duros|hdd',"disco-duro"),(r'servidor',"servidor"),
     (r'power station',"power-station"),(r'\bups\b|inversor|proteccion',"ups"),(r'switch',"switch"),(r'router',"router"),(r'access point',"access-point"),(r'memoria',"memoria"),
     (r'mini pc',"mini-pc"),(r'laptop|portatil|notebook',"laptop"),(r'monitor',"monitor"),(r'workstation',"workstation"),(r'pcs? de escritorio|computadora|ia agentic|all in one',"pc"),
     (r'antivirus|seguridad para empresas',"antivirus"),(r'licencia|software|sistemas operativos',"software"),(r'adaptadores? wifi',"adaptador-wifi"),(r'mainboard|placa',"mainboard"),
     (r'cctv|camara',"camara"),(r'procesador',"procesador"),(r'tarjetas? de video',"tarjeta-video"),(r'fuentes? de poder',"fuente"),(r'audifono',"audifonos"),(r'cable',"cable"),
     (r'bateria',"bateria"),(r'mouse',"mouse"),(r'teclado',"teclado"),(r'impresora',"impresora"),(r'cooler|refrigeracion',"cooler"),(r'case|gabinete',"case")]
ALIAS={'western-digital':'wd','hewlett-packard-enterprise':'hpe','hp-enterprise':'hpe','hpe-aruba':'aruba','apc-by-schneider-electric':'apc'}
STOP=set('de del con para el la los las y en a por un una interno interna externo externa empresarial series serie nuevo nueva original oficial edicion version modelo kit'.split())
HARD=re.compile(r'^(torre|rack|\d+u|intel|amd|xeon|core|ryzen|ultra|i[3579]|apple|ddr\d.*|wifi.*|wi|fi|usb.*|hdmi|bahias?|puertos?|nucleos|cores?|\d+c|sata.*|sas|nvme|pcie.*|gen\d+|\d+(\.\d+)?ghz|\d+w|\d+va|negro|blanco|black|white|plata|silver|gris|led|ips|oled|fhd|qhd|uhd|4k|win.*|windows|linux|tipo|type|sobremesa|escritorio|all|flash|riel|din|compacta|doble|banda|interactivo|online|on|line)$')
BRANDS=[]
UNI=re.compile(r'^(anos?|dispositivos?|horas|tb|gb|puertos|bahias|tomas|usuarios|sockets?|cargas|servidores|estaciones|meses|equipos|pcs|licencias|buzones)$')
def set_brands(names):
    global BRANDS;BRANDS=sorted({norm(n) for n in names if n}|set(ALIAS.values())|{'wd','hp','hpe','dell','lenovo','asus','acer','msi','apple','samsung','lg','tp-link','ubiquiti','mikrotik','cisco','aruba','apc','forza','cdp','kingston','adata','corsair','crucial','seagate','toshiba','sandisk','synology','qnap','ugreen','asustor','terramaster','logitech','cougar','xpg','gigabyte','intel','amd','nvidia','epson','canon','brother','hikvision','dahua','ezviz','nexxt','ruijie','bluetti','ecoflow','pny','lexar','teamgroup','patriot','hyperx','razer','redragon','genius','klip-xtreme','xtech','viewsonic','aoc','benq','philips','huawei','xiaomi','microsoft','kaspersky','eset','nakivo','veeam','supermicro'},key=len,reverse=True)
def catword(cats,name,slug):
    nm=norm(name).replace('-',' ')
    for rx,w in TIT:
        if re.search(rx,nm):return w
    t=norm(' '.join(cats)).replace('-',' ')
    for rx,w in CAT:
        if re.search(rx,t):return w
    return (slug or norm(name)).split('-')[0]
def marca(name,brand):
    n='-'+norm(name)+'-';best=None
    for b in BRANDS:
        i=n.find('-'+b+'-')
        if i>=0 and (best is None or i<best[0]):best=(i,b)
    if best:b=best[1];return ALIAS.get(b,b),b
    b=norm(brand or '');return ALIAS.get(b,b),b
def nakivo(name):
    n=html.unescape(name);ed=re.search(r'Replication (.+?) para',n);pl=re.search(r' para (.+?) \|',n)
    plat={'servidores físicos':'servidores','estaciones de trabajo':'estaciones','nas y recursos compartidos':'nas','cargas de trabajo':'multiplataforma'}
    p=pl[1].lower() if pl else '';p=plat.get(p,'virtualizacion' if re.search(r'vmware|hyper|proxmox|virtual',p) else norm(p))
    tp='perpetua' if 'perpetua' in n.lower() else (lambda m:(f'{m[1]}ano' if m[1]=='1' else f'{m[1]}anos') if m else 'suscripcion')(re.search(r'Suscripción (\d+) año',n))
    return '-'.join(x for x in ['backup-nakivo',norm(ed[1]) if ed else '',p,tp,'academica' if 'cadémica' in n else ''] if x)
def specs(name,used):
    t=[x for x in norm(name).split('-') if x and x not in STOP];out=[];i=0
    while i<len(t):
        x=t[i]
        if x.isdigit() and i+1<len(t) and UNI.match(t[i+1]) and len(x)<=4:x=x+t[i+1];i+=1
        if re.search(r'\d',x) and not x.isdigit() and x not in used and x not in out:out.append(x)
        i+=1
    rest=[x for x in t if x not in used and x not in out and len(x)>1]
    return out+rest
def candidatos(p):
    if 'nakivo' in norm(p['name']):return [nakivo(p['name'])]
    cw=catword(p['cats'],p['name'],p.get('slug'));br,brraw=marca(p['name'],p.get('brand'))
    base=html.unescape(p['name']).split('|')[0].split(',')[0].split('(')[0].split(' – ')[0].split(' - ')[0]
    t=[x for x in norm(base).split('-') if x]
    bt=brraw.split('-') if brraw else []
    if bt and all(b in t for b in bt):t=t[t.index(bt[-1])+1:]
    cwt=set(cw.split('-'))|set('disco duro servidor nas ups switch router memoria monitor laptop pc computadora sistema mesh hub adaptador unidad tarjeta fuente licencia software garantia upgrade extension interactivo'.split())
    t=[x for x in t if x not in STOP and len(x)>1 and x not in cwt and x!=br]
    pre=[cw]+([br] if br and br not in cw.split('-') else [])
    core=[]
    for x in t:
        if HARD.match(x):break
        core.append(x)
        if len(core)==4:break
    if not core:core=t[:2]
    if not any(re.search(r'\d',x) for x in core):
        d=[x for x in specs(p['name'],set(core)) if re.search(r'\d',x)][:1];core+=d
    out=['-'.join(pre+core)]
    mpn=(p.get('mpn') or '').strip()
    if mpn and len(mpn)<=24 and norm(mpn.split('-')[0]) in norm(p['name']):out.append('-'.join(pre+[norm(mpn)]))
    ext=specs(p['name'],set(core)|set(pre))
    for k in range(1,7):out.append('-'.join(pre+core+ext[:k]))
    if p.get('sku'):out.append('-'.join(pre+core+[norm(p['sku'])]))
    return [re.sub(r'-+','-',s)[:75].strip('-') for s in out]
def asignar(P,ocupados=()):
    C={p['id']:candidatos(p) for p in P};res={};usados=set(ocupados);pend=set(C);lvl=0
    while pend and lvl<10:
        cnt={}
        for i in pend:s=C[i][min(lvl,len(C[i])-1)];cnt[s]=cnt.get(s,0)+1
        for i in sorted(pend):
            s=C[i][min(lvl,len(C[i])-1)]
            if cnt[s]==1 and s not in usados:res[i]=s;usados.add(s);pend.discard(i)
        lvl+=1
    for i in pend:res[i]=C[i][-1]+'-'+str(i)
    return res
if __name__=='__main__':
    import sys,json,random
    P=json.load(open(sys.argv[1]));set_brands([p.get('brand') for p in P]);R=asignar(P)
    random.seed(int(sys.argv[2]) if len(sys.argv)>2 else 4)
    for p in random.sample(P,min(70,len(P))):print(f"{len(R[p['id']]):3} {R[p['id']]:55} <- {html.unescape(p['name'])[:75]}")
    print('largo prom antes',sum(len(p.get('slug') or '') for p in P)//len(P),'después',sum(len(s) for s in R.values())//len(R),'| con id de respaldo:',sum(1 for s in R.values() if re.search(r'-\d{3,}$',s)))
