"""Agrega los NAS UGREEN (datos de las páginas B&H guardadas por el usuario + descripciones del usuario)
Uso: python3 -I add_ugreen.py XLSX '[numeros SRV usados en Odoo]'"""
import sys,json,html,openpyxl
from decimal import Decimal,ROUND_HALF_UP
XL=sys.argv[1];USED=set(json.loads(sys.argv[2]))
IMG='https://static.bhphoto.com/images/images500x500/'
IMGM='https://static.bhphoto.com/images/multiple_images/images500x500/'
P=[dict(mfr='25242',model='DXP2800',full='NASync DXP2800',sata=2,m2=1+1,inch='3.5/2.5"',cpu='Intel N100 (12.ª gen)',brand='Intel',cores=4,ram=8,ramx=16,
  lan='2.5GbE',lan_det=['1 x 2.5GbE'],bh='1834638-REG/ugreen_25242_dxp2800_n100',pb=389.99,lb=9.48,
  main='1777043132_1834638',extra=['1777043159_IMG_2722926','1777043159_IMG_2722927','1777043159_IMG_2722928','1777043159_IMG_2722929'],
  maxcap='hasta 76 TB (2 x 30 TB en bahías + 2 x 8 TB en M.2)',raid='RAID 0, 1 y JBOD',
  io=['1 x 2.5GbE','1 x HDMI 4K','1 x USB-C 3.2 Gen 2 (10 Gb/s)','1 x USB-A 3.2 Gen 2 (10 Gb/s)','1 x USB-A 3.2 Gen 1 (5 Gb/s)','2 x USB-A 2.0'],
  extra_spec=['Potencia: 16,38 W típico / 5,24 W en espera','Ventilación: 2 ventiladores, 29 a 34 dBA','Dimensiones: 231 x 178 x 109 mm','Garantía del fabricante: 2 años'],
  uso='hogar, oficinas pequeñas y servidor multimedia 4K',m2txt='2 ranuras M.2 2280 NVMe'),
 dict(mfr='35260',model='DXP4800 Plus',full='NASync DXP4800 Plus',sata=4,m2=2,inch='3.5/2.5"',cpu='Intel Pentium Gold 8505 (12.ª gen)',brand='Intel',cores=5,ram=8,ramx=64,
  lan='10GbE + 2.5GbE',lan_det=['1 x 10GbE','2 x 2.5GbE'],bh='1834643-REG/ugreen_35260_dxp4800plus_8505',pb=656.99,lb=14.0,
  main='1777041358_1834643',extra=['1777041392_IMG_2722918','1777041392_IMG_2722919','1777041392_IMG_2722920','1777041392_IMG_2722921'],
  maxcap='hasta 136 TB con unidades instaladas',raid='RAID 0, 1, 5, 6, 10 y JBOD',
  io=['1 x 10GbE','2 x 2.5GbE','1 x HDMI 4K','1 x USB-C 3.2 Gen 2 (10 Gb/s)','1 x USB-A 3.2 Gen 2 (10 Gb/s)','1 x USB-A 3.2 Gen 1 (5 Gb/s)','2 x USB-A 2.0','1 lector de tarjetas SD 3.0'],
  extra_spec=['Potencia: 42,36 W máx. / 18,12 W en reposo','Dimensiones: 256,5 x 177,8 x 177,8 mm','Sistema operativo: UGOS Pro','Garantía del fabricante: 2 años'],
  uso='pymes, hogares avanzados y respaldo de equipos de trabajo',m2txt='2 ranuras M.2 NVMe'),
 dict(mfr='25898B',model='DXP6800 Pro',full='NASync DXP6800 Pro',sata=6,m2=2,inch='3.5/2.5"',cpu='Intel Core i5-1235U (12.ª gen)',brand='Intel',cores=10,ram=8,ramx=64,
  lan='10GbE',lan_det=['2 x 10GbE'],bh='1834641-REG/ugreen_25898_dxp6800_pro_i5_1235u',pb=1039.53,lb=19.85,
  main='1726789572_1834641',extra=['1726789549_IMG_2311397'],
  maxcap='hasta 208 TB con unidades instaladas',raid='RAID 0, 1, 5, 6, 10 y JBOD',
  io=['2 x 10GbE','1 x HDMI 8K','2 x USB-C Thunderbolt 4','2 x USB-A 3.2 Gen 2 (10 Gb/s)','2 x USB-A 2.0','1 x PCIe 4.0 x4','1 lector de tarjetas SD 4.0'],
  extra_spec=['Potencia: 43,07 W máx. / 24,91 W en reposo','Dimensiones: 292 x 258 x 200 mm','Sistema operativo: UGOS Pro','Garantía del fabricante: 3 años'],
  uso='estudios, pequeñas empresas y usuarios avanzados',m2txt='2 ranuras M.2 NVMe'),
 dict(mfr='95580',model='DXP6800 Ultra',full='NASync DXP6800 Ultra',sata=6,m2=2,inch='3.5/2.5"',cpu='Intel Core 5 120U',brand='Intel',cores=10,ram=8,ramx=96,
  lan='10GbE',lan_det=['2 x 10GbE'],bh='1997832-REG/ugreen_95580_ultra_high_speed_6_bay_thunderbolt',pb=1449.99,lb=20.16,
  main='1788337970_1997832',extra=['1788337962_IMG_2821989','1788337962_IMG_2821990'],
  maxcap='6 bahías SATA III de 2,5"/3,5" + 2 M.2 NVMe',raid='RAID 0, 1, 5, 6, 10 y JBOD',
  io=['2 x 10GbE','1 x HDMI','2 x USB-C Thunderbolt 4','2 x USB-A 3.2 Gen 2 (10 Gb/s)','2 x USB-A 2.0','1 lector de tarjetas SD'],
  extra_spec=['Potencia: 43,07 W típico / 24,91 W en espera','Dimensiones: 294 x 258 x 189 mm','Agregación de enlaces y conmutación por error: sí','Puerta de bahía con cerradura y cifrado'],
  uso='estudios, pequeñas empresas y usuarios avanzados',m2txt='2 ranuras M.2 NVMe'),
]
wb=openpyxl.load_workbook(XL);ws=wb['Productos'];H=[c.value for c in ws[1]];ix={h:i for i,h in enumerate(H)}
have={r[ix['Referencia Odoo (SRV)']].value for r in ws.iter_rows(min_row=2)}
nxt=(n for n in range(1,10000) if f'SRV{n:04d}' not in have and n not in USED)
def r2(v): return float(Decimal(str(v)).quantize(Decimal('0.01'),rounding=ROUND_HALF_UP))
for p in P:
    kg=r2(p['lb']*0.45359237);ref=f"SRV{next(nxt):04d}"
    nm=f"Servidor NAS UGREEN {p['full']}"
    o=[nm,f"{p['sata']} bahías SATA {p['inch']} + {p['m2']} M.2",'Torre',f"{p['cores']}-cores",f"RAM {p['ram']}GB",p['lan']]
    w=[nm,f"{p['sata']} bahías + {p['m2']} M.2",'Torre',f"{p['brand']} {p['cores']}-cores",f"{p['ram']}GB"]
    corta='\n'.join([f"{p['sata']} bahías SATA {p['inch']}",f"{p['m2']} ranuras M.2 NVMe",f"CPU {p['cpu']} {p['cores']} núcleos",f"Memoria RAM {p['ram']} GB DDR5 (ampliable hasta {p['ramx']} GB)",'Red: '+', '.join(p['lan_det']),p['raid']])
    li=lambda L:''.join(f'<li>{html.escape(x)}</li>' for x in L)
    larga=(f"<h3>{nm}</h3>"
      f"<p>El {p['full']} de UGREEN es un servidor NAS de {p['sata']} bahías con procesador {p['cpu']} de {p['cores']} núcleos y {p['ram']} GB de RAM DDR5 (ampliable hasta {p['ramx']} GB). Está pensado para {p['uso']}.</p>"
      "<p>Centraliza archivos, fotos, videos y respaldos en un solo equipo, con acceso desde PC, Mac, iOS y Android mediante la aplicación UGREEN NAS.</p>"
      f"<h4>Características destacadas</h4><ul>{li([f'Almacenamiento: {p['sata']} bahías de disco duro de 3,5/2,5 pulgadas más {p['m2txt']}.',f'Capacidad: {p['maxcap']}.',f'Protección de datos: {p['raid']}.',f'Procesador: {p['cpu']}, {p['cores']} núcleos.',f'Memoria: {p['ram']} GB DDR5 de fábrica, ampliable hasta {p['ramx']} GB.','Red: '+', '.join(p['lan_det'])+'.'])}</ul>"
      f"<h4>Conectividad</h4><ul>{li(p['io'])}</ul>"
      f"<h4>Especificaciones técnicas</h4><ul>{li(p['extra_spec']+['Procesador: '+p['cpu'],'Núcleos: '+str(p['cores'])])}</ul>"
      f"<h4>Ideal para</h4><ul><li>Servidor de archivos y nube privada para tu equipo</li><li>Respaldo centralizado de PCs y celulares</li><li>Servidor multimedia y de fotos</li><li>Almacenamiento compartido para {p['uso']}</li></ul>"
      "<h4>Garantía y servicio</h4><ul><li>Equipo nuevo con garantía del fabricante.</li><li>Los discos no están incluidos: elige discos NAS de 3,5\" o 2,5\" y SSD M.2 según tu proyecto.</li><li>Asesoría de compatibilidad y envío a todo el Ecuador.</li></ul>")
    n=ws.max_row+1;row=[None]*len(H)
    def put(k,v): row[ix[k]]=v
    put('Referencia interna (MFR #)',p['mfr']);put('Marca','UGREEN');put('Nombre Odoo',' | '.join(o));put('Título Web',' | '.join(w))
    put('Categoría web','NAS torre/sobremesa');put('Tipo / formato','Torre');put('Bahías SATA',p['sata']);put('Bahías U.2 NVMe',0);put('Ranuras M.2/E1.S',p['m2'])
    put('Marca CPU',p['brand']);put('CPU (detalle QNAP)',p['cpu']);put('Núcleos',p['cores']);put('RAM (GB)',p['ram']);put('RAM máx.',p['ramx']);put('LAN',p['lan']);put('Puertos LAN (detalle)',', '.join(p['lan_det']))
    put('Descripción corta',corta);put('Descripción larga web (HTML)',larga)
    put('Imagen principal (URL)',IMG+p['main']+'.jpg');put('Imágenes adicionales (URLs)','|'.join(IMGM+e+'.jpg' for e in p['extra']))
    put('Precio B&H USD (ref.)',p['pb']);put('Stock B&H','En stock');put('Link producto B&H','https://www.bhphotovideo.com/c/product/'+p['bh']+'.html')
    put('Link especificaciones oficiales QNAP','https://nas.ugreen.com/');put('Fuente specs','B&H (página guardada) + descripción del fabricante aportada por el cliente')
    put('¿Existe en Odoo?','No');put('Acción',f'=IF(AB{n}="Sí","Actualizar","Crear")');put('Peso (kg)',kg);put('Tipo de peso','bruto (paquete B&H)')
    put('Costo importación USD',f'=IF(AE{n}="","",ROUND(AE{n}*6+V{n}*0.11,2))');put('Costo total USD (= costo Odoo)',f'=IF(AG{n}="","",ROUND(V{n}+AG{n},2))');put('Precio ficha USD (costo x 1.3)',f'=IF(AH{n}="","",ROUND(AH{n}*1.3,2))')
    put('Referencia Odoo (SRV)',ref);put('Notas / revisar','Precio B&H = oferta vigente al guardar la página')
    ws.append(row);print(ref,' | '.join(o),kg)
wb.save(XL)
