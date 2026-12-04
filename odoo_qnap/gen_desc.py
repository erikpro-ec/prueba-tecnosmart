"""Regenera descripción corta (viñetas) y larga (>=20 líneas) de la hoja QNAP con las specs oficiales de qnap.com (carpeta qnap/)."""
import sys,re,json,openpyxl
from bs4 import BeautifulSoup
XL,QDIR=sys.argv[1],sys.argv[2]
def spec(slug):
    s=BeautifulSoup(open(f'{QDIR}/{slug}.html').read(),'html.parser'); t=s.select_one('table.hardware-spec-table'); d={};chk=set()
    if not t: return d,chk
    for r in t.select('tr'):
        td=r.find_all('td')
        if len(td)!=2: continue
        k=td[0].get_text(' ',strip=True); v=re.sub(r'\s+',' ',td[1].get_text(' ',strip=True)); d.setdefault(k,v)
        if td[1].select_one('i.bi-check2') and not v.strip('() '): chk.add(k)
    return d,chk
def tr(v,n=120):
    v=re.split(r'Since \d{4}|Excludes|You can only|Dimensions do not|The system is shipped|Note:|Tested with|If a heatsink|Card dimensions|Compatible with NVMe',v)[0]
    for a,b in [('-inch','"'),(' inch','"'),('Minimum','Mínimo'),('adapter','adaptador'),('years','años'),('year','año'),('non-expandable','no ampliable'),('on board','integrada'),('burst up to','turbo hasta'),('up to','hasta'),('processor','procesador'),('Processor','procesador'),('-core/','-núcleos/'),('-thread','-hilos'),('hard disk drives','discos duros'),('solid state drives','discos SSD'),('slots','ranuras'),('slot','ranura'),('Optional via','Opcional mediante'),('expansion card','tarjeta de expansión'),('Tower','Torre'),('Rackmount','Rack'),('Short Depth','de poca profundidad'),('Set-Top design','Sobremesa'),('System Status','Estado del sistema'),('Buzzer','Zumbador'),('Power, Reset, USB Copy','Encendido, Reset, copia USB')]: v=v.replace(a,b)
    return v.strip()[:n]
def pul(q):
    c=(q.get('Drive Compatibility','')+' '+q.get('Drive Bay','')).lower()
    h='3.5' in c; s='2.5' in c
    return '3.5/2.5"' if h and s else ('2.5"' if s else '3.5"')
rows_ok=[]
wb=openpyxl.load_workbook(XL);ws=wb['Productos'];H=[c.value for c in ws[1]];ix={h:i for i,h in enumerate(H)}
out={}
for row in ws.iter_rows(min_row=2):
    g=lambda k:row[ix[k]].value
    if g('Marca')!='QNAP': continue
    ref=g('Referencia Odoo (SRV)'); m=re.search(r'/product/([^/]+)/specs',g('Link especificaciones oficiales QNAP') or '')
    q,chk=spec(m.group(1)) if m else ({},set())
    jbod=g('Categoría web')=='Expansión JBOD / DAS'; title=g('Título Web'); model=re.search(r'QNAP (\S+)',title).group(1)
    sata=g('Bahías SATA') or 0;u2=g('Bahías U.2 NVMe') or 0;m2=g('Ranuras M.2/E1.S') or 0;ram=g('RAM (GB)');lan=g('LAN');form=g('Tipo / formato');cores=g('Núcleos');brand=g('Marca CPU')
    inch=pul(q) if q else '3.5/2.5"'
    tot=sata+u2
    os_='QuTS hero (ZFS)' if re.search(r'-(AI)?h\d',model) or model.startswith('ES') else 'QTS'
    ethrows=[(k,v) for k,v in q.items() if 'Ethernet' in k and v and not v.startswith('Optional')]
    # --- corta (viñetas)
    b=[]
    if sata: b.append(f"{sata} {'bahía' if sata==1 else 'bahías'} SATA {inch}")
    if u2: b.append(f"{u2} bahías U.2 NVMe 2.5\"")
    if m2: b.append(f"{m2} ranuras {'E1.S/M.2' if 'E1.S' in (q.get('Drive Bay','')+q.get('M.2 Slot','')) else 'M.2 NVMe'} para caché SSD")
    if not jbod:
        if q.get('CPU'): b.append(f"{('CPU '+brand+' ') if brand else 'CPU '}{cores} núcleos")
        if ram: b.append(f"Memoria RAM de {ram} GB")
        if g('Puertos LAN (detalle)'): b.append(f"Red: {g('Puertos LAN (detalle)').replace(' x ','x ')}")
        b.append(f"Factor de forma: {form}" if form else '')
        b.append(f"Sistema operativo {os_}")
    else:
        if lan: b.append(f"Conexión {lan}")
        if form: b.append(f"Formato {form}")
        b.append('Ampliación de almacenamiento para NAS o PC (JBOD)')
    b=[x for x in b if x]
    corta='\n'.join(b)
    # --- larga
    kind='gabinete de expansión JBOD' if jbod else 'servidor NAS'
    uso=('hogar, estudios pequeños y respaldos personales' if tot<=2 and not form.startswith('Rack') else 'pymes, oficinas y equipos de trabajo' if tot<=8 and not form.startswith('Rack') else 'empresas, virtualización, video y centros de datos')
    L=[f"<h3>{title.split(' | ')[0]}</h3>"]
    if jbod:
        L.append(f"<p>El {model} de QNAP es un {kind} de {tot} bahías{' en formato '+form if form else ''} que amplía de forma sencilla la capacidad de tu NAS QNAP o de una estación de trabajo, sin reemplazar el equipo existente. Se conecta por {lan or 'interfaz dedicada'} y se administra desde {os_.split()[0]}.</p>")
    else:
        L.append(f"<p>El {model} de QNAP es un {kind} {form.lower() if form else ''} de {tot} bahías con procesador {brand+' ' if brand else ''}{cores or ''} núcleos{', '+str(ram)+' GB de RAM' if ram else ''} y sistema operativo {os_}. Centraliza tus archivos, respaldos y máquinas virtuales con acceso remoto seguro, ideal para {uso}.</p>")
        L.append(f"<p>Con {os_.split()[0]} obtienes instantáneas (snapshots), replicación, copias de seguridad en la nube, cifrado de volúmenes y cientos de aplicaciones desde el App Center de QNAP.</p>")
    L.append('<h4>Características destacadas</h4><ul>')
    feats=[f"<b>Capacidad:</b> {tot} bahías"+(f" para discos SATA de {inch}" if sata else '')+(f" y {u2} para SSD U.2 NVMe" if u2 else '')+(f", más {m2} ranuras {'E1.S/M.2' if 'E1.S' in (q.get('Drive Bay','')+q.get('M.2 Slot','')) else 'M.2'} para caché o almacenamiento rápido" if m2 else '')+'.']
    if not jbod:
        if q.get('CPU'): feats.append(f"<b>Procesador:</b> {tr(q['CPU'])}.")
        if q.get('System Memory'): feats.append(f"<b>Memoria:</b> {ram} GB"+(f"; máximo {tr(q['Maximum Memory'],40)}" if q.get('Maximum Memory') else '')+'.')
        if ethrows: feats.append("<b>Red:</b> "+'; '.join(f"{tr(k.split(' (')[0],40)}: {tr(v,40)}" for k,v in ethrows)+'.')
        if 'AES' in q.get('Encryption Engine','') or 'Encryption Engine' in chk: feats.append("<b>Seguridad:</b> motor de cifrado por hardware AES-NI para proteger tus datos.")
        feats.append(f"<b>Protección de datos:</b> RAID 0, 1, 5, 6, 10 y JBOD según la cantidad de discos, con reemplazo de discos sin apagar el equipo (hot-swap) cuando el modelo lo permite.")
        feats.append(f"<b>Software:</b> {os_} incluido, con App Center, Virtualization Station, Container Station y Hybrid Backup Sync.")
    else:
        feats.append(f"<b>Conexión:</b> {tr(q.get('Host Interface',lan or ''),100)}." if q.get('Host Interface') or lan else '')
        feats.append("<b>Compatibilidad:</b> funciona con Windows, macOS, Linux y con NAS QNAP para ampliar pools de almacenamiento.")
        feats.append("<b>Administración:</b> estado de discos S.M.A.R.T. y alertas desde el sistema operativo QNAP.")
    L+= [f"<li>{x}</li>" for x in feats if x]+['</ul>']
    S=[]
    def add(lbl,v):
        if v: S.append(f"<li><b>{lbl}:</b> {v}</li>")
    add('Procesador',tr(q.get('CPU','')));add('Arquitectura',tr(q.get('CPU Architecture','')));add('Gráficos',q.get('Graphic Processors',''))
    add('Memoria del sistema',tr(q.get('System Memory',''),80));add('Memoria máxima',tr(q.get('Maximum Memory',''),60));add('Ranuras de memoria',tr(q.get('Memory Slot','')))
    add('Memoria flash',tr(q.get('Flash Memory','')));add('Bahías de disco',tr(q.get('Drive Bay','')));add('Compatibilidad de discos',tr(q.get('Drive Compatibility',''),140))
    add('Ranuras M.2',tr(q.get('M.2 Slot','') or q.get('M.2 SSD Slot',''),80))
    for k,v in ethrows: add('Puerto '+k.split(' (')[0].replace('Ethernet Port','Ethernet'),tr(v,70))
    add('Ranuras PCIe',tr(q.get('PCIe Slot',''),90))
    for k,l in [('USB 4 port','USB4'),('Thunderbolt Port','Thunderbolt'),('USB 3.2 Gen 2 (10Gbps) Port','USB 3.2 Gen 2 (10 Gbps)'),('USB 3.2 Gen 1 port','USB 3.2 Gen 1'),('USB 2.0 port','USB 2.0'),('HDMI™ Output','Salida HDMI'),('Host Interface','Interfaz de conexión'),('JBOD Connection Interface','Tipo de conexión JBOD')]:
        add(l,tr(q.get(k,''),90))
    add('Factor de forma',tr(q.get('Form Factor','')));add('Dimensiones (alto × ancho × fondo)',tr(q.get('Dimensions (HxWxD)','')))
    add('Peso neto',q.get('Weight (Net)',''));add('Peso bruto',q.get('Weight (Gross)',''));add('Fuente de poder',tr(q.get('Power Supply Unit','')))
    add('Consumo típico en operación',tr(q.get('Power Consumption: Operating Mode, Typical','')));add('Ventilador',tr(q.get('Fan','')))
    add('Temperatura de operación',tr(q.get('Operating Temperature','')));add('Temperatura de almacenamiento',tr(q.get('Storage Temperature','')));add('Humedad relativa',tr(q.get('Relative Humidity',''),70))
    add('Indicadores LED',tr(q.get('LED Indicators','')));add('Botones',tr(q.get('Buttons','')));add('Alarma',tr(q.get('System Warning','')));add('Garantía estándar del fabricante',tr(q.get('Standard Warranty','')))
    add('Conexiones simultáneas (CIFS)',q.get('Max. Number of Concurrent Connections (CIFS) - with Max. Memory',''))
    for k,l in [('Hot-swappable','Discos intercambiables en caliente (hot-swap)'),('Encryption Engine','Cifrado por hardware AES-NI'),('Wake on LAN (WOL)','Wake on LAN'),('Jumbo Frame','Jumbo Frame'),('SSD Cache Acceleration Support','Aceleración con caché SSD'),('Hardware-accelerated Transcoding','Transcodificación acelerada por hardware'),('Kensington Security Slot','Ranura de seguridad Kensington'),('GPU pass-through','GPU pass-through'),('SR-IOV','SR-IOV'),('Supports JBOD cascading','Cascada de gabinetes JBOD')]:
        if k in chk: S.append(f"<li><b>{l}:</b> Sí</li>")
    L.append('<h4>Especificaciones técnicas</h4><ul>'+''.join(S)+'</ul>')
    L.append('<h4>Ideal para</h4><ul>'+''.join(f"<li>{x}</li>" for x in (['Ampliar la capacidad de un NAS o servidor existente','Archivo y respaldo de gran volumen','Edición de video y bibliotecas multimedia','Crecer por etapas sin migrar datos'] if jbod else ['Respaldo centralizado de PCs, servidores y equipos móviles','Servidor de archivos compartidos y nube privada para tu equipo','Videovigilancia, bibliotecas multimedia y copias de seguridad en la nube','Virtualización y contenedores' if tot>=4 else 'Fotos, videos y archivos personales con acceso remoto']))+'</ul>')
    L.append('<h4>Garantía y servicio</h4><ul><li>Equipo nuevo con garantía del fabricante.</li><li>Los discos no están incluidos: elige la capacidad que necesitas (compatibilidad en la lista oficial de QNAP).</li><li>Asesoría de instalación y configuración en TECNOSMART Guayaquil; envíos a todo Ecuador.</li></ul>')
    edm=g('Imagen EDM QNAP (URL)') if 'Imagen EDM QNAP (URL)' in ix else None
    pre=''
    if edm: pre+=f'<p style="text-align:center"><img src="{edm}" alt="{title.split(" | ")[0]} - información comercial QNAP" style="max-width:100%;height:auto"/></p>'
    pre+='<p>[embed width="960" height="540"]https://www.youtube.com/watch?v=Sxnz4cipUsc[/embed]</p>'
    larga=pre+''.join(L); n=len(re.findall(r'<li>|<p>',larga)); out[ref]=(corta,larga,n)
    row[ix['Descripción corta']].value=corta; row[ix['Descripción larga web (HTML)']].value=larga
wb['Instrucciones'].append(['Descripción corta = viñetas (una por línea) con medida de bahía 3.5/2.5". Descripción larga >= 20 líneas con specs oficiales de qnap.com.'])
wb.save(XL)
print(min(v[2] for v in out.values()),'líneas mínimo;',len(out))
json.dump(out,open(QDIR+'/../out/desc.json','w'),ensure_ascii=False)
