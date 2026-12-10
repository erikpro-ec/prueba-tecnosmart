"""Fase 2: Contacto y Nosotros de servidores.ec con datos reales (respaldo en backup_fase2/)."""
import json,subprocess
B='https://servidores.ec/wp-json/'
def req(m,p,b=None):
    a=['curl','-s','-m','120','-X',m,B+p,'-H','Content-Type: application/json']
    if b is not None:a+=['-d',json.dumps(b)]
    return json.loads(subprocess.run(a,capture_output=True,text=True).stdout)
S=json.load(open('backup_fase2/sitio_antes_fase2.json'))
COT='https://servidores.ec/cotiza-tu-proyecto/'
WA='https://wa.me/593985085101?text=Hola%2C%20quiero%20cotizar%20un%20proyecto'
def apply(page,edits,drop=(),fn=None):
    E=json.loads(S[f'page_{page}']['meta']['_elementor_data'])
    def walk(n):
        if isinstance(n,list):
            n[:]=[x for x in n if not(isinstance(x,dict) and x.get('id') in drop)]
            for x in n:walk(x)
        elif isinstance(n,dict):
            if n.get('id') in edits:n['settings'].update(edits[n['id']])
            for v in n.values():walk(v)
    walk(E)
    r=req('PUT',f'wp/v2/pages/{page}',{'meta':{'_elementor_data':json.dumps(E,ensure_ascii=False)}})
    print(page,r.get('id'),r.get('code'),r.get('message'))
soc=[{'social_icon':{'value':'fab fa-facebook','library':'fa-brands'},'_id':'5d63b17','link':{'url':'https://www.facebook.com/Tecnosmartec','is_external':'true','nofollow':'','custom_attributes':''}},
     {'social_icon':{'value':'fab fa-instagram','library':'fa-brands'},'_id':'cc3419b','link':{'url':'https://www.instagram.com/tecnosmartec/','is_external':'true','nofollow':'','custom_attributes':''}}]
apply(48,{
 '9011229':{'title':'Contacto'},
 'b8b5019':{'title':'Cuéntanos tu proyecto y un asesor te responde por WhatsApp o correo.'},
 '2fc6b98':{'title':'Estamos en Guayaquil'},
 'fb8e910':{'title':'Atención de lunes a viernes. Fuera de horario te respondemos el siguiente día hábil.'},
 '23902f4':{'title':'Dirección'},
 'f2e9b0e':{'editor':'<p>Av. Luis Plaza Dañin 820 y Miguel H. Alcívar<br>Guayaquil, Ecuador</p>'},
 '1ccb256':{'title':'Teléfonos y correo'},
 'f6117f6':{'editor':'<p>04-6042287 · 0998323437<br>WhatsApp ventas: <a href="https://wa.me/593985085101">098 508 5101</a><br><a href="mailto:info@servidores.ec">info@servidores.ec</a></p><p><a href="'+COT+'">Cotiza tu proyecto</a></p>'},
 'dcd76e6':{'social_icon_list':soc},
 'a538d89':{'address':'Av. Luis Plaza Dañin 820 y Miguel H. Alcívar, Guayaquil, Ecuador'}})
apply(53,{
 '63de3b1':{'title':'Nosotros'},
 '25f3e48':{'title':'División de infraestructura TI de Tecnosmart, en Guayaquil.'},
 '1694963':{'title':'Quiénes somos'},
 '76e2d41':{'title':'Infraestructura TI para empresas y sector público'},
 'dbb89d1':{'editor':'<p>SERVIDORES.EC es la división de infraestructura TI de Tecnosmart. Ofrecemos servidores, NAS, almacenamiento, redes y UPS, con asesoría técnica y cotización según tu proyecto.</p><p>Atendemos empresas privadas, entidades del sector público y profesionales, con entrega en todo el Ecuador.</p>'},
 '47ef404':{'text':'Cotizar por WhatsApp','link':{'url':WA,'is_external':'true','nofollow':'','custom_attributes':''}},
 '78a6bad':{'title':'Cotiza'},
 '5a2c428':{'title':'¿Tienes un proyecto?'},
 'a0a3290':{'editor':'<p>Cuéntanos qué necesitas y un asesor te confirma disponibilidad, precio y plazo. Muchos equipos se atienden bajo pedido o en tránsito; los plazos son estimados y se confirman al cotizar.</p>'},
 '63c2d13':{'text':'Cotiza tu proyecto','link':{'url':COT,'is_external':'','nofollow':'','custom_attributes':''}},
 'ba21ba3':{'title':'Preguntas'},
 '1af1c90':{'title':'Preguntas frecuentes'},
 'e883b28':{'text':'Cotizar por WhatsApp','link':{'url':WA,'is_external':'true','nofollow':'','custom_attributes':''}},
 'ed562f6':{'tabs':[{'tab_title':'¿Los precios incluyen IVA?','tab_content':'<p>No. Los precios se muestran como "Desde $X + IVA". El valor final con IVA 15 % se confirma en la cotización.</p>','_id':'89cf074'},
  {'tab_title':'¿Qué significa "bajo pedido" o "en tránsito"?','tab_content':'<p>El equipo no está en bodega: se importa o está en camino. El plazo es estimado y se confirma al cotizar.</p>','_id':'92dd979'}]},
 'acbfe3a':{'tabs':[{'tab_title':'¿Cómo cotizo?','tab_content':'<p>Escríbenos por WhatsApp o llena el formulario "Cotiza tu proyecto". Un asesor te responde en horario laboral.</p>','_id':'a1b2c3d'},
  {'tab_title':'¿Hacen envíos?','tab_content':'<p>Sí, a todo el Ecuador. Las condiciones de envío se confirman en la cotización.</p>','_id':'e4f5a6b'}]}
 },drop=('b6bf83b','e425e9e'))
print(req('DELETE','elementor/v1/cache').get('code') or 'cache ok')
