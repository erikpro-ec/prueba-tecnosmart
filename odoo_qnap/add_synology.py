"""Agrega NAS Synology (listados B&H guardados + specs oficiales de synology.com) a la hoja. Omite kits, expansiones y los que ya están en Odoo."""
import sys,re,json,subprocess,html
from decimal import Decimal,ROUND_HALF_UP
from bs4 import BeautifulSoup
import openpyxl
XL,S=sys.argv[1],sys.argv[2]
EN_ODOO={'DS1825+','DS2422+','RS2423RP+II','DS423+','DS723+','DS923+','DS925+','DS223J','RS2423RP+','DS218+','RS1221+','RS820+'}
USED=set(json.loads(sys.argv[3]))
def price(p):
    m=re.findall(r'\$\s?([\d,]+)(?:\.|\s)(\d{2})',p); return float(m[-1][0].replace(',','')+'.'+m[-1][1]) if m else None
def fetch(model):
    r=subprocess.run(['curl','-s','-m','60','-A','Mozilla/5.0','-L','-w','\n%{http_code}','https://www.synology.com/en-global/products/'+model],capture_output=True,text=True).stdout
    body,code=r.rsplit('\n',1)
    if code!='200' or 'spec-table' not in body: return None
    s=BeautifulSoup(body,'html.parser'); d={}
    trs=s.select('table.spec-table')[0].select('tr')
    hdr=[x.get_text(' ',strip=True) for x in trs[0].find_all(['th','td'])][1:]
    N=max(1,len(hdr)); col=next((i for i,h in enumerate(hdr) if h.lower().replace('-','')==model.lower().replace('-','')),0)
    for tr in trs[1:]:
        c=[x.get_text(' ',strip=True) for x in tr.find_all(['th','td'])]
        if len(c)==N+2: k,vals=c[1],c[2:]
        elif len(c)==N+1: k,vals=c[0],c[1:]
        elif N==1 and len(c)==2: k,vals=c[0],c[1:]
        else: continue
        d.setdefault(k,vals[col])
    img=re.search(r'og:image" content="([^"]+)"',body)
    return d,(img.group(1) if img else '')
cands={}
for f in ('N1','N2'):
    for x in json.load(open(f'{S}/out/{f}.json')):
        n=x['name']; m=re.search(r'\b((?:DS|RS|SA)\d[\w+]*)',n)
        if not m or re.search(r'\bKit\b|kit de|expansi|Expansion|Expansor|Unified|SAN',n,re.I): continue
        model=m.group(1)
        if model in cands: continue
        cands[model]=x
wb=openpyxl.load_workbook(XL);ws=wb['Productos'];H=[c.value for c in ws[1]];ix={h:i for i,h in enumerate(H)}
have_codes={r[ix['Referencia Odoo (SRV)']].value for r in ws.iter_rows(min_row=2)}
nxt=(n for n in range(1,10000) if f'SRV{n:04d}' not in have_codes and n not in USED)
def r1(v): return float(Decimal(str(v)).quantize(Decimal('0.1'),rounding=ROUND_HALF_UP))
added=[];skipped=[]
for model,x in cands.items():
    if model in EN_ODOO: skipped.append((model,'ya en Odoo')); continue
    sp=fetch(model)
    if not sp: skipped.append((model,'sin página en synology.com')); continue
    d,img=sp
    bay=d.get('Drive Bays (See all supported drives)','') or next((v for k,v in d.items() if k.startswith('Drive Bays')),'')
    sata=int((re.search(r'(\d+)\s*×\s*3\.5"|(\d+)\s*×\s*2\.5"',bay) or re.search(r'(\d+)',bay)).group(0).split()[0]) if bay else 0
    m2=re.search(r'(\d+)\s*×\s*M\.2',bay); m2=int(m2.group(1)) if m2 else 0
    inch='3.5/2.5"' if '3.5"' in bay and '2.5"' in bay else ('2.5"' if '2.5"' in bay else '3.5"')
    cpu=d.get('CPU Model',''); cores=d.get('CPU Cores','')
    brand='Intel' if 'Intel' in cpu else 'AMD' if 'AMD' in cpu else ('ARM' if cpu else '')
    ram=(re.search(r'(\d+)\s*GB',d.get('System Memory','')) or [None,''])[1]
    lan=[];det=[]
    for k,v in d.items():
        mm=re.match(r'RJ-45 ([\d.]+)GbE LAN Port|(\d+)GbE SFP\+',k) or re.match(r'RJ-45 ([\d.]+)GbE',k)
        g=re.search(r'([\d.]+)GbE',k)
        if g and ('LAN' in k or 'SFP' in k) and v.strip().isdigit() and int(v)>0: lan.append(g.group(1)+'GbE'); det.append(f'{v} x {g.group(1)}GbE')
    order=sorted(set(lan),key=lambda z:-float(z[:-3]))
    lanx=' + '.join(order[:2]); 
    size=d.get('Size (Height × Width × Depth)',''); h=re.match(r'([\d.]+)',size)
    rack=model.startswith(('RS','SA'))
    form=('Rack '+str(max(1,round(float(h.group(1))/44.45)))+'U') if rack and h else 'Torre'
    wt=re.search(r'([\d.]+)\s*kg',d.get('Weight',''));wt=float(wt.group(1)) if wt else None
    pb=price(x['price'])
    o=[f'Servidor NAS Synology {model}',f'{sata} bahías SATA {inch}'+(f' + {m2} M.2' if m2 else '')]
    w=[f'Servidor NAS Synology {model}',f'{sata} bahías'+(f' + {m2} M.2' if m2 else '')]
    for L in (o,w):
        L.append(form)
        if cores: L.append((f'{brand} ' if (L is w and brand) else '')+f'{cores}-cores')
        if ram: L.append(f'RAM {ram}GB' if L is o else f'{ram}GB')
    if lanx: o.append(lanx)
    corta='\n'.join([f'{sata} bahías SATA {inch}']+([f'{m2} ranuras M.2 NVMe'] if m2 else [])+([f'CPU {brand} {cores} núcleos'] if cores else [])+([f'Memoria RAM de {ram} GB'] if ram else [])+([f"Red: {', '.join(det)}"] if det else [])+[f'Factor de forma: {form}','Sistema operativo DSM'])
    SK={'Notes','Certification','Optional Accessories','Packaging Content'}
    rows=[(k,v) for k,v in d.items() if v and k not in SK]
    lbl={'CPU Model':'Procesador','CPU Cores':'Núcleos','CPU Threads':'Hilos','CPU Frequency':'Frecuencia','System Memory':'Memoria del sistema','Total Memory Slots':'Ranuras de memoria','Maximum Memory Capacity':'Memoria máxima','Size (Height × Width × Depth)':'Dimensiones (alto × ancho × fondo)','Weight':'Peso','System Fan':'Ventiladores','Noise Level':'Nivel de ruido','Power Supply Unit / Adapter':'Fuente de poder','AC Input Power Voltage':'Voltaje de entrada','Power Consumption':'Consumo','Operating Temperature':'Temperatura de operación','Storage Temperature':'Temperatura de almacenamiento','Operating Humidity':'Humedad de operación','Warranty':'Garantía','CPU Architecture':'Arquitectura','USB 3.2 Gen 1 Port':'Puertos USB 3.2 Gen 1','USB 3.2 Gen 2 Port':'Puertos USB 3.2 Gen 2'}
    chk=[k for k,v in d.items() if not v]
    spec=''.join(f"<li><b>{lbl.get(k.replace(' (See all supported drives)',''),k.replace(' (See all supported drives)',''))}:</b> {html.escape(v[:140])}</li>" for k,v in rows)
    spec+=''.join(f'<li><b>{html.escape(k.replace("*",""))}:</b> Sí</li>' for k in chk if k not in SK)
    uso='hogar y oficinas pequeñas' if sata<=2 and not rack else ('pymes y equipos de trabajo' if sata<=8 and not rack else 'empresas, virtualización y centros de datos')
    title=w[0]
    larga=(f'<h3>{title}</h3><p>El {model} de Synology es un servidor NAS {form.lower()} de {sata} bahías'+(f' con procesador {brand} {cores} núcleos' if cores else '')+(f' y {ram} GB de RAM' if ram else '')+f' con el sistema operativo DSM. Centraliza archivos, respaldos y máquinas virtuales con acceso remoto seguro, ideal para {uso}.</p>'
      '<p>Con DSM obtienes snapshots, replicación, Synology Drive, Hyper Backup, Active Backup for Business y cientos de paquetes desde el Centro de paquetes.</p>'
      '<h4>Características destacadas</h4><ul>'+''.join(f'<li>{t}</li>' for t in [f'<b>Capacidad:</b> {sata} bahías SATA de {inch}'+(f' más {m2} ranuras M.2 NVMe para caché o almacenamiento rápido' if m2 else '')+'.',(f'<b>Procesador:</b> {cpu}, {cores} núcleos.' if cpu else ''),(f'<b>Memoria:</b> {d.get("System Memory","")}; máximo {d.get("Maximum Memory Capacity","")}.' if ram else ''),(f'<b>Red:</b> {", ".join(det)}.' if det else ''),'<b>Protección de datos:</b> Synology Hybrid RAID (SHR), RAID 0, 1, 5, 6, 10 y JBOD según el número de discos.','<b>Software:</b> DSM incluido, con Synology Photos, Drive, Surveillance Station y Container Manager.'] if t)+'</ul>'
      f'<h4>Especificaciones técnicas</h4><ul>{spec}</ul><h4>Ideal para</h4><ul><li>Respaldo centralizado de PCs, servidores y equipos móviles</li><li>Servidor de archivos y nube privada para tu equipo</li><li>Videovigilancia, fotos y bibliotecas multimedia</li><li>Virtualización y contenedores</li></ul>'
      '<h4>Garantía y servicio</h4><ul><li>Equipo nuevo con garantía del fabricante (3 años según Synology).</li><li>Los discos no están incluidos: usa discos compatibles de la lista oficial de Synology.</li><li>Asesoría de instalación y configuración en TECNOSMART Guayaquil; envíos a todo Ecuador.</li></ul>')
    ref=f'SRV{next(nxt):04d}'
    n=ws.max_row+1; row=[None]*len(H)
    def put(k,v): row[ix[k]]=v
    put('Referencia interna (MFR #)',model.upper());put('Marca','Synology');put('Nombre Odoo',' | '.join(o));put('Título Web',' | '.join(w));put('Categoría web','NAS rack' if rack else 'NAS torre/sobremesa');put('Tipo / formato',form)
    put('Bahías SATA',sata);put('Bahías U.2 NVMe',0);put('Ranuras M.2/E1.S',m2);put('Marca CPU',brand);put('CPU (detalle QNAP)',cpu);put('Núcleos',cores);put('RAM (GB)',int(ram) if ram else '');put('LAN',lanx);put('Puertos LAN (detalle)',', '.join(det))
    put('Descripción corta',corta);put('Descripción larga web (HTML)',larga)
    put('Imagen principal (URL)',(x['imgs'][0].replace('images150x150','images500x500') if x['imgs'] and x['imgs'][0].startswith('http') else img));put('Imagen oficial QNAP (URL)',img)
    put('Precio B&H USD (ref.)',pb);put('Stock B&H',x['stock']);put('Link producto B&H',x['url']);put('Link especificaciones oficiales QNAP',f'https://www.synology.com/es-es/products/{model}#specs');put('Fuente specs','Synology oficial')
    put('¿Existe en Odoo?','No');put('Acción',f'=IF(AB{n}="Sí","Actualizar","Crear")');put('Peso (kg)',wt);put('Tipo de peso','neto Synology' if wt else '')
    put('Costo importación USD',f'=IF(AE{n}="","",ROUND(AE{n}*6+V{n}*0.11,2))');put('Costo total USD (= costo Odoo)',f'=IF(AG{n}="","",ROUND(V{n}+AG{n},2))');put('Precio ficha USD (costo x 1.3)',f'=IF(AH{n}="","",ROUND(AH{n}*1.3,2))');put('Referencia Odoo (SRV)',ref)
    put('Notas / revisar','' if wt else 'Falta peso: completar')
    ws.append(row); added.append((ref,model,pb,wt))
wb['Instrucciones'].append([f'Synology: {len(added)} NAS agregados (omitidos: kits, expansiones y los que ya están en Odoo).'])
wb.save(XL)
print(len(added),'agregados');print('omitidos',skipped)
for a in added: print(a)
