"""Publica en servidores.ec dos entradas de blog: 'NAS vs servidor' y 'RAID 5 vs RAID 6'.
Idempotente por slug. Imagen destacada generada con la marca. Uso: python3 -I blog_nas_raid.py [--aplica]"""
import sys, json, subprocess, io, re
from PIL import Image, ImageDraw, ImageFont
AP = '--aplica' in sys.argv
WP = 'https://servidores.ec/wp-json/wp/v2/'
WA = 'https://wa.me/593985085101?text=Hola%2C%20quiero%20cotizar%20un%20proyecto'
CTA = (f'<p><strong>¿Quieres que lo revisemos juntos?</strong> Escríbenos por <a href="{WA}" target="_blank" rel="noopener">WhatsApp</a> '
       'o cuéntanos tu caso en <a href="https://servidores.ec/cotiza-tu-proyecto/">Cotiza tu proyecto</a>. Te respondemos con una propuesta concreta, '
       'sin compromiso.</p>')

NAS_VS = """
<p><strong>Respuesta corta:</strong> un <strong>NAS</strong> es un equipo especializado en guardar, compartir y respaldar archivos, fácil de administrar y con apps listas para usar. Un <strong>servidor</strong> es una computadora de propósito general pensada para ejecutar aplicaciones exigentes: ERP, bases de datos, virtualización o directorio de usuarios. Muchas empresas en Ecuador necesitan los dos: el servidor para trabajar y el NAS para proteger lo que se trabaja.</p>

<p>Si alguna vez te preguntaste por qué alguien te recomendó "un NAS" mientras otra persona insistía en "un servidor de verdad", no estás solo. Es una de las dudas que más escuchamos cuando una empresa empieza a crecer y los archivos ya no caben en el disco de una laptop ni en una carpeta compartida improvisada. Vamos por partes, como si lo conversáramos con un café.</p>

<h2>Qué es un NAS (y por qué se volvió tan popular)</h2>
<p>NAS significa <em>Network Attached Storage</em>, almacenamiento conectado a la red. Imagínalo como un archivador inteligente: una caja con varios discos duros que se conecta a tu red y que todos los equipos de la oficina pueden usar, con permisos por usuario, desde la PC, el celular o fuera de la oficina.</p>
<p>Lo que hace especial a un NAS moderno no es solo el hardware, sino su sistema operativo. Synology trabaja con <strong>DSM</strong> y QNAP con <strong>QTS</strong> y <strong>QuTS hero</strong>. Desde un navegador puedes crear carpetas compartidas, programar respaldos automáticos de PCs y servidores, sincronizar con la nube, guardar el video de las cámaras y tomar <strong>snapshots</strong>, que son "fotografías" del estado de tus archivos a las que puedes volver si algo sale mal.</p>
<p>Ventajas típicas de un NAS:</p>
<ul>
<li><strong>Fácil de administrar:</strong> no necesitas un especialista a tiempo completo para el día a día.</li>
<li><strong>Bajo consumo y poco ruido:</strong> muchos modelos de escritorio pueden estar en la misma oficina.</li>
<li><strong>Sin licencias por usuario</strong> para compartir archivos, algo que en un servidor con Windows Server sí suele sumarse al presupuesto.</li>
<li><strong>Protección incluida:</strong> RAID, snapshots, respaldo a otro NAS o a la nube, y herramientas contra ransomware.</li>
</ul>

<h2>Qué es un servidor (y cuándo de verdad lo necesitas)</h2>
<p>Un servidor, como un Dell PowerEdge o un HPE ProLiant, es una computadora diseñada para trabajar 24/7 con componentes de nivel empresarial: procesadores Xeon o EPYC, memoria ECC, fuentes redundantes, administración remota (iDRAC o iLO) y garantía con atención en sitio.</p>
<p>La gran diferencia es la flexibilidad: en un servidor instalas el sistema operativo que necesites (Windows Server, Linux, VMware, Proxmox o Hyper-V) y sobre él corres lo que tu negocio requiere. Es la opción natural cuando tienes:</p>
<ul>
<li>Un <strong>ERP o sistema contable</strong> con base de datos (SQL Server, PostgreSQL) y muchos usuarios simultáneos.</li>
<li><strong>Virtualización</strong>: varias máquinas virtuales para distintas áreas o aplicaciones.</li>
<li><strong>Active Directory</strong> para gestionar usuarios, equipos y políticas.</li>
<li>Aplicaciones que exigen <strong>mucha CPU y memoria</strong>, o que el fabricante solo soporta en servidores certificados.</li>
</ul>

<h2>NAS vs servidor: la comparación lado a lado</h2>
<table class="specs">
<thead><tr><th>Criterio</th><th>NAS (Synology / QNAP)</th><th>Servidor (Dell / HPE)</th></tr></thead>
<tbody>
<tr><td>Uso principal</td><td>Archivos, respaldos, colaboración, video vigilancia</td><td>Aplicaciones, bases de datos, virtualización</td></tr>
<tr><td>Administración</td><td>Interfaz web sencilla</td><td>Requiere más conocimiento técnico</td></tr>
<tr><td>Licencias</td><td>Incluidas para la mayoría de funciones</td><td>Sistema operativo y accesos suelen pagarse aparte</td></tr>
<tr><td>Rendimiento de cómputo</td><td>Bueno para cargas ligeras y contenedores</td><td>Alto, escalable en CPU y memoria</td></tr>
<tr><td>Inversión inicial</td><td>Menor</td><td>Mayor</td></tr>
<tr><td>Ideal para</td><td>Pymes, oficinas, sucursales, destino de respaldos</td><td>Empresas con ERP, muchos usuarios o virtualización</td></tr>
</tbody></table>

<h2>"¿Y un NAS no puede hacer de servidor?"</h2>
<p>Hasta cierto punto, sí. Los NAS actuales de gama media y alta corren máquinas virtuales y contenedores (Docker), y pueden alojar aplicaciones pequeñas sin problema. Pero si tu ERP es el corazón de la empresa y lo usan 30 personas a la vez, conviene un servidor dedicado: más memoria, más núcleos, mejor soporte del fabricante del software y garantía en sitio.</p>
<p>Lo que sí hace un NAS mejor que nadie es <strong>proteger</strong>. Por eso la combinación que más recomendamos es simple: <strong>el servidor ejecuta, el NAS respalda</strong>. Si el servidor falla o sufre un ataque, tienes copias limpias y versionadas en el NAS, y idealmente una tercera copia fuera de la oficina.</p>

<h2>Cómo decidir en 4 preguntas</h2>
<ol>
<li><strong>¿Qué vas a guardar o ejecutar?</strong> Si es sobre todo archivos, fotos, planos o respaldos, empieza por un NAS. Si es un sistema con base de datos, piensa en un servidor.</li>
<li><strong>¿Cuántas personas lo usarán a la vez?</strong> Para equipos pequeños, un NAS de 2 a 4 bahías basta. Con decenas de usuarios y aplicaciones críticas, un servidor o un NAS de rack de gama alta.</li>
<li><strong>¿Cuánto crecerán tus datos en 3 años?</strong> Compra pensando en ese crecimiento: bahías libres, posibilidad de unidades de expansión y red de 2.5 o 10 GbE.</li>
<li><strong>¿Qué pasa si se detiene un día?</strong> Si la respuesta es "perdemos ventas", necesitas redundancia: RAID, fuente redundante, respaldo y, en algunos casos, un segundo equipo.</li>
</ol>

<h2>Lo que vemos en el día a día con Synology y QNAP</h2>
<p>En los proyectos que entregamos con soluciones de <strong>Synology</strong> y <strong>QNAP</strong> conseguimos resultados confiables: respaldos que se ejecutan solos cada noche, versiones anteriores de los archivos a un clic y alertas antes de que un disco falle. Pero lo que más valoran nuestros clientes es la <strong>ciberresiliencia</strong>: saber que, si llega un ransomware o alguien borra una carpeta por error, la empresa se recupera en minutos y no en semanas. Esa tranquilidad es la que permite enfocarse en hacer crecer el negocio, en lugar de vivir apagando incendios.</p>
<p>Te contamos un secreto del equipo: cada vez que entregamos una solución nos emociona saber que esa empresa puede crecer sin interrupciones ni preocupaciones. Y no es solo una sensación. Cuando el almacenamiento deja de ser un problema, la inversión se recupera rápido por todo lo que desbloquea: menos horas perdidas buscando archivos, menos paradas, trabajo remoto seguro y decisiones tomadas con la información al día.</p>

<h2>Errores comunes que conviene evitar</h2>
<ul>
<li><strong>Usar discos de escritorio en un equipo 24/7.</strong> Elige discos para NAS o de centro de datos (WD Red, Synology Plus, Ultrastar).</li>
<li><strong>Confundir RAID con respaldo.</strong> El RAID protege contra la falla de un disco, no contra un borrado o un virus. Siempre necesitas una copia aparte.</li>
<li><strong>Comprar justo para hoy.</strong> Un equipo sin bahías libres te obliga a reemplazarlo antes de tiempo.</li>
<li><strong>Dejarlo expuesto a internet sin protección.</strong> Actualizaciones, contraseñas robustas, doble factor y acceso remoto seguro son parte de la instalación.</li>
</ul>

<h2>Preguntas frecuentes</h2>
<h3>¿Un NAS reemplaza a la nube?</h3>
<p>No necesariamente: se complementan. El NAS te da velocidad y control local; la nube, una copia fuera de la oficina. Con Synology y QNAP puedes sincronizar ambas cosas de forma automática.</p>
<h3>¿Puedo empezar con un NAS y luego sumar un servidor?</h3>
<p>Sí, y es un camino muy común. El NAS se convierte después en el destino de respaldos del servidor, así que la inversión no se pierde.</p>
<h3>¿Cuánto espacio necesito?</h3>
<p>Suma lo que tienes hoy, multiplícalo por el crecimiento esperado en tres años y reserva espacio para versiones y snapshots. Si nos compartes tus cifras, lo calculamos contigo, incluyendo el tipo de RAID.</p>

<p>Revisa nuestros <a href="https://servidores.ec/product-category/servidores/nas/">NAS empresariales</a> y <a href="https://servidores.ec/product-category/servidores/">servidores</a>, o mira la guía <a href="https://servidores.ec/raid-5-vs-raid-6/">RAID 5 vs RAID 6</a> para elegir cómo proteger tus discos.</p>
"""

RAID = """
<p><strong>Respuesta corta:</strong> <strong>RAID 5</strong> reparte los datos y una paridad entre los discos, y aguanta la falla de <strong>un</strong> disco. <strong>RAID 6</strong> usa doble paridad y aguanta la falla de <strong>dos</strong> discos al mismo tiempo. RAID 5 te da más espacio útil; RAID 6, más seguridad. Con discos grandes (8 TB o más) o con 6 discos o más, RAID 6 suele ser la opción sensata.</p>

<p>Cuando armamos un NAS o un servidor con un cliente, casi siempre llega el momento de la pregunta: "¿y qué RAID le ponemos?". Es una decisión que parece técnica, pero en realidad es de negocio: estás eligiendo cuánto espacio aprovechas y cuánto riesgo aceptas. Te lo explicamos sin enredos.</p>

<h2>Primero, ¿qué es un RAID?</h2>
<p>RAID es una forma de combinar varios discos para que trabajen como uno solo. Según el tipo, ganas velocidad, protección o ambas. Los dos niveles más usados en empresas para proteger datos son RAID 5 y RAID 6, y la clave de ambos se llama <strong>paridad</strong>.</p>
<p>La paridad es un cálculo matemático que se guarda repartido entre los discos. Si un disco se daña, el equipo usa esa paridad para reconstruir lo que faltaba. Es como si cada estudiante de una clase guardara un resumen de los apuntes de sus compañeros: si uno falta, entre todos reconstruyen su cuaderno.</p>

<h2>RAID 5: una paridad, más espacio</h2>
<p>En RAID 5 se reserva el equivalente a <strong>un disco</strong> para la paridad. Con 4 discos de 8 TB tienes unos 24 TB útiles. Si un disco falla, todo sigue funcionando y basta con reemplazarlo para que el arreglo se reconstruya.</p>
<p>El punto débil está justamente en esa reconstrucción. Mientras el nuevo disco se llena, los demás trabajan al máximo durante horas, a veces días si los discos son grandes. Si en ese lapso falla un segundo disco, o aparece un error de lectura irrecuperable, puedes perder el arreglo completo. Con discos pequeños el riesgo es bajo; con discos de 12, 16 o 20 TB, la ventana de riesgo crece bastante.</p>

<h2>RAID 6: doble paridad, más tranquilidad</h2>
<p>RAID 6 reserva el equivalente a <strong>dos discos</strong> para paridad. Con 6 discos de 12 TB tienes unos 48 TB útiles (en RAID 5 serían 60 TB). A cambio, el arreglo sobrevive a la falla de dos discos a la vez, y sigue protegido durante la reconstrucción después de la primera falla.</p>
<p>¿El costo? Algo de espacio y un poco menos de velocidad de escritura, porque hay que calcular dos paridades. En los NAS y servidores actuales, con procesadores modernos y caché SSD, esa diferencia rara vez se nota en el trabajo diario de una oficina.</p>

<h2>Comparación rápida</h2>
<table class="specs">
<thead><tr><th>Criterio</th><th>RAID 5</th><th>RAID 6</th></tr></thead>
<tbody>
<tr><td>Discos mínimos</td><td>3</td><td>4</td></tr>
<tr><td>Fallas que tolera</td><td>1 disco</td><td>2 discos</td></tr>
<tr><td>Espacio útil</td><td>Total menos 1 disco</td><td>Total menos 2 discos</td></tr>
<tr><td>Escritura</td><td>Más rápida</td><td>Algo más lenta</td></tr>
<tr><td>Riesgo durante la reconstrucción</td><td>Alto con discos grandes</td><td>Bajo</td></tr>
<tr><td>Recomendado para</td><td>3 a 5 discos pequeños, datos con buen respaldo</td><td>6 discos o más, discos de 8 TB o más, datos críticos</td></tr>
</tbody></table>

<h2>Ejemplos para aterrizarlo</h2>
<ul>
<li><strong>Estudio contable con un NAS de 4 bahías y discos de 4 TB:</strong> RAID 5 es razonable, siempre que haya un respaldo diario a otro equipo o a la nube.</li>
<li><strong>Empresa con un NAS de 8 bahías y discos de 16 TB para archivos y video:</strong> RAID 6, sin dudarlo. La reconstrucción de un disco de 16 TB es larga y no conviene quedarse sin protección.</li>
<li><strong>Servidor con base de datos que necesita máxima velocidad:</strong> aquí entran otros niveles, como RAID 10 con SSD. Lo evaluamos según la carga.</li>
</ul>

<h2>¿Y SHR o RAID-Z?</h2>
<p>Si usas Synology verás <strong>SHR</strong> y <strong>SHR-2</strong>: son equivalentes flexibles a RAID 5 y RAID 6 que permiten mezclar discos de distinta capacidad y crecer con el tiempo. En QNAP con QuTS hero (basado en ZFS) encontrarás <strong>RAID-Z1</strong> y <strong>RAID-Z2</strong>, que siguen la misma lógica de una y dos paridades, con verificación de integridad de datos incorporada. La regla de fondo no cambia: una paridad para arreglos pequeños, dos paridades cuando los discos son grandes o los datos son críticos.</p>

<h2>Lo más importante: RAID no es respaldo</h2>
<p>Lo repetimos porque es el error más caro que vemos: <strong>el RAID protege contra la falla de un disco, no contra un borrado accidental, un ransomware o un robo</strong>. Si alguien elimina una carpeta, el RAID la elimina en todos los discos. Por eso siempre recomendamos la regla 3-2-1: tres copias de tus datos, en dos tipos de almacenamiento, con una fuera de la oficina. Los snapshots inmutables de Synology y QNAP son una gran ayuda, porque guardan versiones que ni un ataque puede modificar.</p>

<h2>Por qué confiamos en Synology y QNAP para esto</h2>
<p>Con las soluciones de <strong>Synology</strong> y <strong>QNAP</strong> conseguimos resultados confiables: el equipo avisa cuando un disco empieza a degradarse, reconstruye el arreglo de forma automática y combina RAID, snapshots y respaldos en una sola consola. Eso es <strong>ciberresiliencia</strong> en la práctica: la capacidad de seguir operando y recuperarse rápido ante fallas o ataques. Y esa tranquilidad es la que permite que una empresa se concentre en crecer.</p>
<p>A nuestro equipo le pasa algo cada vez que entregamos una solución: nos emociona saber que ese cliente puede crecer sin interrupciones ni preocupaciones. Elegir bien el RAID es parte de eso. Cuando el almacenamiento está bien pensado desde el inicio, la inversión se recupera rápido por lo que desbloquea: menos tiempo detenido, menos riesgo de perder información y la libertad de sumar discos o usuarios sin rehacer todo.</p>

<h2>Checklist antes de elegir</h2>
<ol>
<li>¿Cuántos discos tendrá el arreglo y de qué capacidad?</li>
<li>¿Cuánto tiempo puede estar la empresa sin acceso a los datos?</li>
<li>¿Hay un respaldo fuera del equipo? Si no, empieza por ahí.</li>
<li>¿Usarás discos para NAS o de centro de datos? Son clave para trabajar 24/7.</li>
<li>¿Dejaste un disco de repuesto (hot spare) o al menos uno en bodega?</li>
</ol>

<h2>Preguntas frecuentes</h2>
<h3>¿Puedo pasar de RAID 5 a RAID 6 después?</h3>
<p>En muchos NAS Synology y QNAP sí es posible migrar agregando un disco, sin borrar los datos. Aun así, haz un respaldo antes de cualquier cambio.</p>
<h3>¿RAID 6 es más lento?</h3>
<p>En escritura, un poco. En lectura, prácticamente igual. Para una oficina típica la diferencia no se percibe, y la protección extra lo compensa.</p>
<h3>¿Cuántos discos de repuesto debo tener?</h3>
<p>Al menos uno del mismo modelo y capacidad. Reemplazar rápido un disco dañado acorta la ventana de riesgo.</p>

<p>Mira nuestros <a href="https://servidores.ec/product-category/servidores/nas/">NAS empresariales</a> y los <a href="https://servidores.ec/product-category/hardware/almacenamiento/discos-duros-para-servidor-y-nas/">discos para servidor y NAS</a>, o lee <a href="https://servidores.ec/nas-vs-servidor/">NAS vs servidor</a> si todavía estás decidiendo qué equipo necesitas.</p>
"""

POSTS = [
    dict(slug='nas-vs-servidor', title='NAS vs servidor: ¿qué necesita realmente tu empresa?', body=NAS_VS + CTA,
         meta='NAS vs servidor explicado fácil: diferencias, costos y cuándo elegir cada uno. Guía práctica con Synology, QNAP, Dell y HPE para empresas en Ecuador.',
         kw='NAS vs servidor', img=('NAS vs servidor', '¿Qué necesita tu empresa?')),
    dict(slug='raid-5-vs-raid-6', title='RAID 5 vs RAID 6: cuál elegir para proteger los datos de tu empresa', body=RAID + CTA,
         meta='RAID 5 vs RAID 6 sin enredos: espacio útil, tolerancia a fallas y cuándo conviene cada uno. Consejos con Synology y QNAP para empresas en Ecuador.',
         kw='RAID 5 vs RAID 6', img=('RAID 5 vs RAID 6', 'Cuál elegir para tus datos')),
]


def words(h):
    return len(re.sub(r'<[^>]+>', ' ', h).split())


def req(method, path, body=None, data=None, headers=()):
    cmd = ['curl', '-s', '-m', '120', '-X', method]
    for h in headers:
        cmd += ['-H', h]
    if body is not None:
        cmd += ['-H', 'Content-Type: application/json', '-d', json.dumps(body)]
    if data is not None:
        cmd += ['--data-binary', '@-']
    r = subprocess.run(cmd + [WP + path], input=data, capture_output=True)
    return json.loads(r.stdout or b'{}')


def imagen(t1, t2):
    W, H = 1200, 630
    im = Image.new('RGB', (W, H), '#0B2545')
    d = ImageDraw.Draw(im)
    for x in range(0, W, 40):
        d.line([(x, 0), (x, H)], fill='#10305a')
    for y in range(0, H, 40):
        d.line([(0, y), (W, y)], fill='#10305a')
    B = '/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf'
    N = '/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf'
    d.rectangle([80, 120, 92, 330], fill='#13C4E3')
    d.text((120, 120), t1, font=ImageFont.truetype(B, 96), fill='white')
    d.text((120, 250), t2, font=ImageFont.truetype(N, 54), fill='#13C4E3')
    d.text((120, 520), 'SERVIDORES.EC · Guía práctica', font=ImageFont.truetype(B, 34), fill='white')
    b = io.BytesIO()
    im.save(b, 'JPEG', quality=88)
    return b.getvalue()


for p in POSTS:
    print(p['slug'], words(p['body']), 'palabras')
    assert words(p['body']) >= 1000
    ex = req('GET', f"posts?slug={p['slug']}&status=any&_fields=id")
    if not AP:
        continue
    m = req('POST', 'media', data=imagen(*p['img']),
            headers=['Content-Type: image/jpeg', f"Content-Disposition: attachment; filename=\"{p['slug']}.jpg\""])
    if m.get('id'):
        req('POST', f"media/{m['id']}", {'alt_text': p['title']})
    d = {'title': p['title'], 'slug': p['slug'], 'content': p['body'], 'status': 'publish', 'categories': [265],
         'excerpt': p['meta'], 'featured_media': m.get('id', 0),
         'meta': {'_yoast_wpseo_metadesc': p['meta'], '_yoast_wpseo_focuskw': p['kw']}}
    r = req('POST', f"posts/{ex[0]['id']}" if ex else 'posts', d)
    print('  ->', r.get('id'), r.get('link'), r.get('code', ''), str(r.get('message', ''))[:120])
