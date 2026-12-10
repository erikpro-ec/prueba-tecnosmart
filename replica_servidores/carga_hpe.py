"""Carga 6 servidores HPE ProLiant en servidores.ec con la estructura de los Dell. Precio = costo x 1,20 (sin IVA); costo en meta privada _costo_proveedor."""
import sys,json,html,time
sys.path.insert(0,'/home/user/prueba-tecnosmart/replica_servidores')
from replicar import http as _h
W='https://servidores.ec/wp-json/wc/v3/'
def http(m,u,b=None):
    for i in range(5):
        try:return _h(m,u,b)
        except Exception:time.sleep(4*(i+1))
    raise RuntimeError(u)
cats={c['name']:c['id'] for c in http('GET',W+'products/categories?per_page=100')}
tore=[c for c in http('GET',W+'products/categories?per_page=100') if c['name']=='Servidores Torre'][0]['id']
rack=[c for c in http('GET',W+'products/categories?per_page=100') if c['name']=='Servidores Rack'][0]['id']
brand=[b for b in http('GET',W+'products/brands?per_page=100') if b['name']=='HPE'][0]['id']
P=[
 dict(pn='P86723-DM5',costo=3620,cat=tore,fam='ML30 Gen11',tit='Servidor HPE ProLiant ML30 Gen11 | Xeon 6325P 4C 3.5GHz | 32GB DDR5 UDIMM | 4LFF | 2x1TB SATA | 350W | Torre 4U',
  corta='Servidor torre HPE ProLiant ML30 Gen11 con Intel Xeon 6325P de 4 núcleos, 32 GB DDR5 UDIMM y 2 discos de 1 TB SATA, con garantía de 3 años siguiente día hábil.',
  rows=[('Formato','Torre (4U)'),('Procesador','1 x Intel Xeon 6325P Quad-Core, 3.50 GHz, 12 MB'),('Memoria','32 GB (1 x 32 GB) 4800 MHz UDIMM'),('Red','Embedded 1 Gb 4 puertos BCM5719'),('Almacenamiento','2 x HPE 1 TB 6G 7.2K rpm SATA 3.5" no hot plug (4LFF)'),('RAID','1 x Intel VROC SATA Software RAID'),('Fuente','1 x HPE ML30 Gen10 Plus 350 W Platinum ATX'),('Garantía','3 años, siguiente día hábil')]),
 dict(pn='P86708-DM5',costo=3079,cat=tore,fam='MicroServer Gen11',tit='Servidor HPE ProLiant MicroServer Gen11 | Xeon 6325P 4C 3.5GHz | 16GB DDR5 UDIMM | 4LFF | 2x1TB SATA | 180W | Torre ultra micro',
  corta='Servidor torre ultra micro HPE ProLiant MicroServer Gen11 con Intel Xeon 6325P de 4 núcleos, 16 GB DDR5 UDIMM y 2 discos de 1 TB SATA, con garantía de 1 año siguiente día hábil.',
  rows=[('Formato','Torre ultra micro'),('Procesador','1 x Intel Xeon 6325P Quad-Core, 3.50 GHz, 12 MB'),('Memoria','16 GB (1 x 16 GB) 4800 MHz UDIMM'),('Red','Embedded Ethernet 4 puertos 1 Gb'),('Almacenamiento','2 x HPE 1 TB 6G 7.2K rpm SATA 3.5" no hot plug (4LFF)'),('RAID','1 x Intel VROC SATA Software RAID'),('Fuente','1 x HPE MicroServer 180 W adaptador externo'),('Garantía','1 año, siguiente día hábil')]),
 dict(pn='P89085-DM5',costo=10442,cat=tore,fam='ML350 Gen12',tit='Servidor HPE ProLiant ML350 Gen12 | Xeon 6505P 12C | 64GB RDIMM | 8SFF | Torre',
  corta='Servidor torre HPE ProLiant ML350 Gen12 con 1 procesador Xeon 6505P de 12 núcleos y 64 GB de memoria RDIMM, con bahías 8SFF.',
  rows=[('Formato','Torre'),('Procesador','1 x Intel Xeon 6505P, 12 núcleos'),('Memoria','64 GB (1 x 64 GB) RDIMM'),('Bahías de disco','8SFF')]),
 dict(pn='P86721-DM5',costo=5684,cat=rack,fam='DL20 Gen11',tit='Servidor HPE ProLiant DL20 Gen11 | Xeon 6325P 4C 3.5GHz | 32GB UDIMM | 4SFF | 2x480GB SSD | Rack 1U',
  corta='Servidor rack 1U HPE ProLiant DL20 Gen11 con Xeon 6325P de 4 núcleos, 32 GB UDIMM y 2 SSD de 480 GB.',
  rows=[('Formato','Rack 1U'),('Procesador','1 x Intel Xeon 6325P, 4 núcleos, 3.5 GHz'),('Memoria','32 GB (1 x 32 GB) UDIMM'),('Bahías de disco','4SFF'),('Almacenamiento','2 x 480 GB SSD')]),
 dict(pn='P81425-DM5',costo=7491,cat=rack,fam='DL320 Gen11',tit='Servidor HPE ProLiant DL320 Gen11 | Xeon 3508U 8C 2.1GHz | 32GB RDIMM | 4LFF | 2x960GB SSD | Rack 1U',
  corta='Servidor rack 1U HPE ProLiant DL320 Gen11 con Xeon 3508U de 8 núcleos, 32 GB RDIMM y 2 SSD de 960 GB.',
  rows=[('Formato','Rack 1U'),('Procesador','1 x Intel Xeon 3508U, 8 núcleos, 2.1 GHz'),('Memoria','32 GB (1 x 32 GB) RDIMM'),('Bahías de disco','4LFF'),('Almacenamiento','2 x 960 GB SSD')]),
 dict(pn='P81829-DM5',costo=6316,cat=rack,fam='DL325 Gen11',tit='Servidor HPE ProLiant DL325 Gen11 | AMD EPYC 9015 8C 3.5GHz | 32GB RDIMM | 4LFF | MR408i-o | 2x4TB | Rack 1U',
  corta='Servidor rack 1U HPE ProLiant DL325 Gen11 con AMD EPYC 9015 de 8 núcleos, 32 GB RDIMM, controladora MR408i-o y 2 discos de 4 TB.',
  rows=[('Formato','Rack 1U'),('Procesador','1 x AMD EPYC 9015, 8 núcleos, 3.5 GHz'),('Memoria','32 GB (1 x 32 GB) RDIMM'),('Bahías de disco','4LFF'),('Controladora','MR408i-o'),('Almacenamiento','2 x 4 TB')])]
ex={p['sku'] for p in http('GET',W+'products?status=any&per_page=100&_fields=sku')}
for p in P:
    if p['pn'] in ex:print('YA EXISTE',p['pn']);continue
    precio=f"{p['costo']*1.2:.2f}"
    tabla='<table class="specs"><tbody>'+''.join(f'<tr><th>{html.escape(a)}</th><td>{html.escape(b)}</td></tr>' for a,b in p['rows'])+'</tbody></table>'
    larga=(f"<p>El <strong>{html.escape(p['tit'].split(' | ')[0])}</strong> es un servidor HPE ProLiant disponible bajo pedido en SERVIDORES.EC, con número de parte <strong>{p['pn']}</strong>. {html.escape(p['corta'])}</p>"
      f"<h3>Especificaciones</h3>{tabla}<h3>Para quién es</h3><p>Pensado para empresas y entidades que necesitan un servidor HPE ProLiant para archivos, aplicaciones, virtualización liviana o respaldo. Nuestros asesores te ayudan a validar la configuración antes de comprar.</p>"
      "<h3>Cómo comprar</h3><ul><li>Cotiza por WhatsApp o con el formulario \"Cotiza tu proyecto\".</li><li>Te confirmamos disponibilidad, precio y plazo estimado.</li><li>Coordinamos la entrega en todo el Ecuador.</li></ul>"
      "<h3>Precio y disponibilidad</h3><p>Precio referencial + IVA. El equipo se atiende bajo pedido; los plazos son estimados y se confirman al cotizar.</p>")
    d={'name':p['tit'],'sku':p['pn'],'type':'simple','status':'publish','regular_price':precio,'short_description':f"<p>Número de parte HPE: {p['pn']}. {html.escape(p['corta'])}</p>",'description':larga,
       'categories':[{'id':p['cat']}],'brands':[{'id':brand}],'manage_stock':False,'stock_status':'onbackorder','backorders':'notify','tax_status':'taxable',
       'attributes':[{'name':'Especificaciones','visible':True,'variation':False,'options':['; '.join(f'{a}: {b}' for a,b in p['rows'])]}],
       'meta_data':[{'key':'_costo_proveedor','value':str(p['costo'])},{'key':'_sku_proveedor','value':p['pn']},{'key':'disponibilidad','value':'Bajo pedido'},{'key':'entrega_estimada','value':'Plazo estimado, se confirma al cotizar'}]}
    r=http('POST',W+'products',d);print(p['pn'],r.get('id'),precio,r.get('code') or '',str(r.get('message') or '')[:80])
