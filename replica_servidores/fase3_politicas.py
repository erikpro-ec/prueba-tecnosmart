"""Redacta política de privacidad (LOPDP) y de devoluciones (quedan en BORRADOR) y pasa a borrador las páginas duplicadas de la plantilla."""
import json,subprocess
B='https://servidores.ec/wp-json/wp/v2/'
def req(m,p,b=None):
    a=['curl','-s','-m','90','-X',m,B+p,'-H','Content-Type: application/json']
    if b is not None:a+=['-d',json.dumps(b)]
    o=subprocess.run(a,capture_output=True,text=True).stdout
    try:return json.loads(o)
    except Exception:return {'raw':o[:200]}
PRIV='''<p>Última actualización: diciembre de 2026.</p>
<h2>1. Responsable del tratamiento</h2><p>SERVIDORES.EC es la división de infraestructura TI de Tecnosmart, con domicilio en Av. Luis Plaza Dañin 820 y Miguel H. Alcívar, Guayaquil, Ecuador. Contacto para temas de datos personales: <a href="mailto:info@servidores.ec">info@servidores.ec</a>.</p>
<h2>2. Datos que recopilamos</h2><p>Nombre, empresa o institución, cargo, ciudad, teléfono o WhatsApp, correo electrónico y el detalle de tu requerimiento, cuando llenas el formulario "Cotiza tu proyecto", nos escribes por WhatsApp o realizas una compra. También se registran datos técnicos básicos de navegación mediante cookies.</p>
<h2>3. Finalidades</h2><ul><li>Responder tu solicitud de cotización y dar seguimiento comercial.</li><li>Gestionar pedidos, facturación, entrega y garantía.</li><li>Atender consultas y soporte.</li><li>Mejorar el sitio web.</li></ul>
<h2>4. Base legal</h2><p>Tu consentimiento, la ejecución de la relación precontractual o contractual y el cumplimiento de obligaciones legales, conforme a la Ley Orgánica de Protección de Datos Personales (LOPDP) del Ecuador.</p>
<h2>5. Con quién compartimos los datos</h2><p>No vendemos tus datos. Podemos compartirlos con proveedores que nos ayudan a operar (transporte, facturación, alojamiento web, mensajería y herramientas de gestión comercial) y con autoridades cuando la ley lo exija.</p>
<h2>6. Conservación</h2><p>Conservamos los datos durante el tiempo necesario para las finalidades indicadas y los plazos legales aplicables.</p>
<h2>7. Tus derechos</h2><p>Puedes solicitar acceso, rectificación, actualización, eliminación, oposición, portabilidad y suspensión del tratamiento, así como retirar tu consentimiento, escribiendo a <a href="mailto:info@servidores.ec">info@servidores.ec</a>. Responderemos en los plazos que establece la ley.</p>
<h2>8. Cookies</h2><p>Usamos cookies necesarias para el funcionamiento del sitio y, en su caso, de medición. Puedes configurarlas desde tu navegador.</p>
<h2>9. Cambios</h2><p>Podemos actualizar esta política; publicaremos la versión vigente en esta página.</p>'''
DEV='''<p>Última actualización: diciembre de 2026.</p>
<h2>Garantía</h2><p>Los equipos nuevos cuentan con la garantía del fabricante o distribuidor, según el producto y sus condiciones. La cobertura y el procedimiento se detallan en la cotización y en la factura.</p>
<h2>Devoluciones</h2><ul><li>Para solicitar una devolución, escríbenos a <a href="mailto:info@servidores.ec">info@servidores.ec</a> o por WhatsApp indicando el número de factura y el motivo.</li><li>El producto debe estar sin uso, completo, con sus accesorios, empaque original y sellos.</li><li>Los equipos pedidos bajo pedido o configurados a medida pueden tener condiciones particulares, que se informan en la cotización.</li><li>No aplican devoluciones por daños por mal uso, golpes, humedad o manipulación.</li></ul>
<h2>Equipos con falla</h2><p>Si recibes un equipo con falla de fábrica, contáctanos para gestionar la revisión técnica o el cambio según la garantía del fabricante.</p>
<h2>Reembolsos</h2><p>Cuando proceda un reembolso, se realiza por el mismo medio de pago, previa verificación del producto. Los plazos dependen de la entidad financiera y se informan al aprobar la solicitud.</p>
<h2>Tiempos</h2><p>Los plazos de revisión, cambio o reembolso son estimados y se confirman caso por caso.</p>'''
for pid,c in((3,PRIV),(10,DEV)):print(pid,req('POST',f'pages/{pid}',{'content':c,'status':'draft'}).get('status'))
for pid in(383,384,385,454):print(pid,req('POST',f'pages/{pid}',{'status':'draft'}).get('status'))
