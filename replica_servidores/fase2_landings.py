"""Crea 6 páginas de marca/tipo en servidores.ec y las cuelga del menú principal (Soluciones)."""
import json,subprocess
B='https://servidores.ec/wp-json/'
def req(m,p,b=None):
    a=['curl','-s','-m','120','-X',m,B+p,'-H','Content-Type: application/json']
    if b is not None:a+=['-d',json.dumps(b)]
    o=subprocess.run(a,capture_output=True,text=True).stdout
    try:return json.loads(o)
    except Exception:return {'raw':o[:200]}
cats={c['name']:c['slug'] for c in req('GET','wc/v3/products/categories?per_page=100')}
NAS=cats['Dispositivos NAS'];HDD=cats['Discos Duros'];SSD=cats['Unidades SSD'];SRV=cats['Servidores']
WA=lambda t:'https://wa.me/593985085101?text='+t.replace(' ','%20')
def cta(t):return f'<p style="display:flex;gap:12px;flex-wrap:wrap"><a class="wp-block-button__link" style="background:#128045;color:#fff;padding:14px 22px;border-radius:10px;font-weight:700;text-decoration:none" href="{WA(t)}" target="_blank" rel="noopener">Cotizar por WhatsApp</a><a style="border:2px solid #0B2545;color:#0B2545;padding:12px 22px;border-radius:10px;font-weight:700;text-decoration:none" href="/cotiza-tu-proyecto/">Cotiza tu proyecto</a></p>'
PASOS='<h2>Cómo trabajamos</h2><ol><li><strong>Nos cuentas el requerimiento</strong> por WhatsApp o con el formulario.</li><li><strong>Te enviamos la cotización</strong> con disponibilidad, precio y plazo estimado.</li><li><strong>Confirmas y coordinamos la entrega</strong> en Ecuador.</li></ol>'
NOTA='<p><small>Los equipos que no están en bodega se atienden bajo pedido o en tránsito. Los plazos y la disponibilidad son estimados y se confirman al cotizar. Precios referenciales + IVA.</small></p>'
def page(slug,title,intro,bullets,cota,shortcode,desc,extra=''):
    li=''.join(f'<li>{b}</li>' for b in bullets)
    c=f'<p>{intro}</p>{cta(cota)}<h2>Qué cotizamos</h2><ul>{li}</ul>{extra}'
    if shortcode:c+=f'<h2>Equipos relacionados</h2>{shortcode}'
    c+=PASOS+cta(cota)+NOTA
    return {'slug':slug,'title':title,'status':'publish','content':c,'template':'templates/template-page-builders.php','excerpt':desc}
sh=lambda a:'[products '+a+' columns="4" paginate="false"]'
P=[
page('servidores-dell-poweredge','Servidores Dell PowerEdge','Cotizamos servidores Dell PowerEdge en rack y torre para empresas y sector público, configurados según tu carga de trabajo.',
 ['Servidores en rack y torre de la línea PowerEdge, según disponibilidad del fabricante.','Configuración de procesador, memoria, almacenamiento y fuentes de poder.','Discos, SSD y memoria compatibles para ampliar tu servidor.','Asesoría para dimensionar el equipo a tu proyecto.'],
 'Hola, quiero cotizar un servidor Dell PowerEdge',sh('ids="1515"'),'Servidores Dell PowerEdge en Ecuador: cotiza en rack y torre con asesoría técnica de SERVIDORES.EC.'),
page('servidores-hpe-proliant','Servidores HPE ProLiant','Cotizamos servidores HPE ProLiant para empresas y sector público. Trabajamos bajo pedido y configuramos cada equipo según tu necesidad.',
 ['Servidores HPE ProLiant en rack y torre, bajo pedido y según disponibilidad.','Configuración de CPU, RAM, almacenamiento y redundancia.','Redes HPE Aruba y almacenamiento complementario.','Propuesta técnica y comercial para tu proyecto.'],
 'Hola, quiero cotizar un servidor HPE ProLiant','','Servidores HPE ProLiant en Ecuador: cotización bajo pedido con asesoría de SERVIDORES.EC.'),
page('servidores-lenovo-thinksystem','Servidores Lenovo ThinkSystem','Cotizamos servidores Lenovo ThinkSystem para empresas y sector público, bajo pedido y con la configuración que tu proyecto necesita.',
 ['Servidores ThinkSystem en rack y torre, bajo pedido y según disponibilidad.','Configuración de procesador, memoria y almacenamiento.','Discos y SSD empresariales compatibles.','Asesoría para elegir el modelo adecuado.'],
 'Hola, quiero cotizar un servidor Lenovo ThinkSystem','','Servidores Lenovo ThinkSystem en Ecuador: cotización bajo pedido con asesoría de SERVIDORES.EC.'),
page('nas-empresariales','NAS empresariales','Almacenamiento en red para empresas: NAS en torre y en rack de Synology, QNAP y UGREEN, con discos y SSD compatibles.',
 ['NAS de 2 a 24 bahías en torre y rack, según el proyecto.','Marcas Synology, QNAP y UGREEN. ASUSTOR y TerraMaster se cotizan bajo pedido.','Discos NAS, SSD NVMe y bancos de expansión.','Respaldo, archivos compartidos y almacenamiento para equipos de trabajo.'],
 'Hola, quiero cotizar un NAS empresarial',sh(f'category="{NAS}" limit="12" orderby="date" order="DESC"'),'NAS empresariales Synology, QNAP y UGREEN en Ecuador. Cotiza con SERVIDORES.EC.'),
page('servidores-para-virtualizacion','Servidores para virtualización','Equipos para ejecutar máquinas virtuales con VMware, Proxmox o Hyper-V: dimensionamos CPU, memoria y almacenamiento según tus cargas.',
 ['Servidores y NAS con procesadores Xeon o EPYC, según disponibilidad.','Almacenamiento compartido para tus máquinas virtuales.','Memoria, SSD y discos para ampliar capacidad.','Asesoría de dimensionamiento antes de comprar.'],
 'Hola, quiero cotizar un servidor para virtualización',sh('ids="1515,1167,1169,1272,1270,1277,1262,1437"'),'Servidores para virtualización en Ecuador: cotiza equipos para VMware, Proxmox o Hyper-V.'),
page('soluciones-de-backup-empresarial','Soluciones de backup empresarial','Equipos para respaldar la información de tu empresa: NAS, discos y SSD, y software de respaldo bajo cotización.',
 ['NAS para copias de seguridad y retención de versiones.','Discos y SSD para ampliar la capacidad de respaldo.','Software de respaldo (por ejemplo VEEAM o NAKIVO), cotizado bajo pedido.','Asesoría para armar una estrategia de copias, como la regla 3-2-1.'],
 'Hola, quiero cotizar una solución de backup empresarial',sh(f'category="{NAS}" limit="8" orderby="date" order="DESC"')+sh(f'category="{HDD}" limit="4" orderby="date" order="DESC"'),'Soluciones de backup empresarial en Ecuador: NAS, discos y software de respaldo con SERVIDORES.EC.')]
ids=[]
for p in P:
    r=req('POST','wp/v2/pages',p);print(r.get('id'),r.get('link'),r.get('code'),r.get('message'));ids.append((r.get('id'),p['title'],r.get('link')))
json.dump(ids,open('backup_fase2/ids_landings.json','w'))
