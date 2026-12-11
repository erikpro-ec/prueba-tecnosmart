"""Agrega a la descripción larga de los productos NAKIVO: Partner oficial, video, 22 razones (basado en nakivo.com/es/company/why-nakivo) e imágenes oficiales. Idempotente (bloque .nakivo-extra)."""
import sys,json,subprocess,io,re
from PIL import Image
W='https://servidores.ec/wp-json/wc/v3/';WP='https://servidores.ec/wp-json/wp/v2/'
def cj(*a):return json.loads(subprocess.run(['curl','-s','-m','180']+list(a),capture_output=True,text=True).stdout)
I=sys.argv[1];M=json.load(open('backup_fase2/carga_nakivo_mapa.json'))
def subir(f,n,alt):
    k='img_'+n
    if k in M['media']:return M['media'][k]
    b=io.BytesIO();Image.open(f).convert('RGB').save(b,'WEBP',quality=86);open('/tmp/claude-0/s/749394754547/scratchpad/nak/'+n+'.webp','wb').write(b.getvalue())
    r=cj('-X','POST','-H','Content-Type: image/webp','-H',f'Content-Disposition: attachment; filename="{n}.webp"','--data-binary','@/tmp/claude-0/s/749394754547/scratchpad/nak/'+n+'.webp',WP+'media')
    cj('-X','POST','-H','Content-Type: application/json','-d',json.dumps({'alt_text':alt}),WP+f"media/{r['id']}")
    M['media'][k]=r['source_url'];json.dump(M,open('backup_fase2/carga_nakivo_mapa.json','w'),indent=1);return r['source_url']
ban=subir(I+'/12.jpg','nakivo-sin-perdida-de-datos-sin-interrupciones','NAKIVO Backup & Replication: sin pérdida de datos, sin interrupciones')
pan=subir(I+'/19.jpg','nakivo-panel-overview-backup-replication','Panel de control de NAKIVO Backup & Replication')
R=["Recuperación instantánea de cualquier cosa: VM completas, archivos, objetos de aplicaciones y bare metal.",
"Mejor rendimiento en NAS: se instala directamente en Synology, QNAP, ASUSTOR, TerraMaster y WD.",
"Licencias perpetuas disponibles, además de suscripciones de 1 a 5 años.",
"Precio hasta 50 % menor que otras soluciones de la competencia.",
"Descuentos por migración desde tu solución de backup actual (trade-in).",
"Mención honorífica en el Gartner® Magic Quadrant™ 2022 y 2024 de software de backup empresarial.",
"Calificación de 4,8 estrellas en los principales sitios de reseñas y más de 16.000 clientes activos.",
"98 % de satisfacción con el soporte técnico, disponible 24/7.",
"Instalación en Windows y Linux (Ubuntu, SUSE, Red Hat), como appliance virtual en VMware o Nutanix, o como AMI de AWS.",
"Sin complementos ni módulos extra: todo viene en una sola solución.",
"Backup directo a la nube pública: Amazon S3, Azure Blob, Wasabi y Backblaze B2.",
"Compatible con almacenamiento S3 como Cloudian, MinIO y DigitalOcean.",
"Backups inmutables y cifrados contra ransomware, borrado o modificación.",
"Estrategia 3-2-1-1: 3 copias, 2 medios, 1 fuera del sitio y 1 inmutable.",
"Backup integrado de Microsoft 365: Exchange Online, OneDrive, SharePoint Online y Teams.",
"Recuperación ante desastres con Site Recovery, replicación desde backup y replicación en tiempo real.",
"Pruebas de recuperación sin interrupciones, incluso para Amazon EC2.",
"Monitoreo de VMware en tiempo real: CPU, memoria y disco.",
"Interfaz web intuitiva y centralizada, accesible desde cualquier dispositivo.",
"Panel Calendario para programar todos los trabajos y evitar solapamientos.",
"Automatización por políticas: protege automáticamente los equipos que cumplen tus reglas.",
"Cifrado en el origen, autenticación de dos factores y control de acceso por roles (RBAC) personalizable.",
"Escaneo de malware y verificación de backups antes de recuperar.",
"Prueba de concepto en minutos con solo 2 núcleos y 4 GB de RAM sobre tu hardware actual.",
"Escala sin interrupciones a medida que crece tu empresa, en varias sedes y plataformas."]
B=('<div class="nakivo-extra">'
 '<div style="border:2px solid #13C4E3;border-radius:12px;padding:14px 18px;margin:18px 0;background:#eefbfe;color:#0B2545"><strong style="font-size:18px">🤝 SERVIDORES.EC es Partner de NAKIVO en Ecuador</strong><br>Como partner autorizado te asesoramos en el dimensionamiento, la compra de licencias, la instalación y el soporte local en español de NAKIVO Backup &amp; Replication.</div>'
 f'<p><img src="{ban}" alt="NAKIVO Backup &amp; Replication: sin pérdida de datos, sin interrupciones" width="1280" height="720" loading="lazy" style="width:100%;height:auto;border-radius:10px"></p>'
 '<h3>Conoce NAKIVO Backup &amp; Replication en video</h3>'
 '<div style="position:relative;padding-bottom:56.25%;height:0;overflow:hidden;border-radius:10px;margin:10px 0 18px"><iframe src="https://www.youtube-nocookie.com/embed/aOq_hgaU3ZY" title="NAKIVO Backup &amp; Replication" loading="lazy" style="position:absolute;top:0;left:0;width:100%;height:100%;border:0" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe></div>'
 f'<h3>¿Por qué escoger NAKIVO? {len(R)} razones</h3><ol>'+''.join(f'<li>{r}</li>' for r in R)+'</ol>'
 f'<p><img src="{pan}" alt="Panel de control de NAKIVO Backup &amp; Replication" width="1280" height="720" loading="lazy" style="width:100%;height:auto;border-radius:10px"></p>'
 '<p style="font-size:13px;color:#555">Fuente: <a href="https://www.nakivo.com/es/company/why-nakivo/" target="_blank" rel="noopener">NAKIVO – Por qué NAKIVO</a>.</p></div>')
ids=list(M['prod'].values());up=[]
for i in range(0,len(ids),100):
    for p in cj(W+'products?status=any&per_page=100&_fields=id,description&include='+','.join(map(str,ids[i:i+100]))):
        d=re.sub(r'(?s)<div class="nakivo-extra">.*$','',p['description']).rstrip()+B
        up.append({'id':p['id'],'description':d})
ok=0
for i in range(0,len(up),10):
    open('/tmp/claude-0/s/749394754547/scratchpad/nak/b.json','w').write(json.dumps({'update':up[i:i+10]}));r=cj('-X','POST','-H','Content-Type: application/json','--data-binary','@/tmp/claude-0/s/749394754547/scratchpad/nak/b.json',W+'products/batch');ok+=sum(1 for u in r['update'] if not u.get('error'))
print('actualizados',ok,'de',len(up),'| razones',len(R))
