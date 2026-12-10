"""Fase 2 D/E: home de servidores.ec (barra superior, soluciones, cómo trabajamos, equipo, enlaces y redes reales)."""
import json,subprocess,secrets
B='https://servidores.ec/wp-json/'
def req(m,p,b=None):
    a=['curl','-s','-m','180','-X',m,B+p,'-H','Content-Type: application/json']
    if b is not None:a+=['-d',json.dumps(b)]
    o=subprocess.run(a,capture_output=True,text=True).stdout
    try:return json.loads(o)
    except Exception:return {'raw':o[:200]}
S=json.load(open('backup_fase2/sitio_antes_fase2.json'))
E=json.loads(S['page_912']['meta']['_elementor_data'])
H=lambda:secrets.token_hex(4)
WA='https://wa.me/593985085101?text=Hola%2C%20quiero%20cotizar%20un%20proyecto'
lk=lambda u,ext='':{'url':u,'is_external':ext,'nofollow':'','custom_attributes':''}
def edit(n,ed):
    if isinstance(n,dict):
        if n.get('id') in ed:n['settings'].update(ed[n['id']])
        for v in n.values():edit(v,ed)
    elif isinstance(n,list):
        for x in n:edit(x,ed)
soc=[{'social_icon':{'value':'fab fa-facebook','library':'fa-brands'},'_id':'a1f3c11','link':lk('https://www.facebook.com/Tecnosmartec','true')},
     {'social_icon':{'value':'fab fa-instagram','library':'fa-brands'},'_id':'b2e4d22','link':lk('https://www.instagram.com/tecnosmartec/','true')}]
edit(E,{
 '8e9b465':{'pre_heading':'Infraestructura TI','animated_heading':'Servidores, NAS, Almacenamiento','post_heading':'para tu empresa'},
 '01573b9':{'text':'Cotizar por WhatsApp','link':lk(WA,'true')},
 'eebe35e':{'text':'Cotiza tu proyecto','link':lk('https://servidores.ec/cotiza-tu-proyecto/')},
 '25d2ee4':{'front_description_text':'Almacenamiento para IA','back_title_text':'Ver equipos','back_description_text':'NAS y workstations para IA local','button_text':'Ver equipos'},
 '4db1396':{'front_description_text':'Almacenamiento empresarial','back_title_text':'Ver equipos','back_description_text':'Servidores, NAS y rack','button_text':'Ver equipos'},
 '0235237':{'front_description_text':'Equipos seleccionados','back_title_text':'Ver equipos','back_description_text':'Los más consultados','button_text':'Ver equipos'},
 '0727e85':{'front_description_text':'Últimos ingresos','back_title_text':'Ver equipos','back_description_text':'Novedades del catálogo','button_text':'Ver equipos'},
 '8976eb0':{'filter_by':'','orderby':'date','order':'DESC'},
 '7c3ae05':{'social_icon_list':soc},
 '9c0e4e7':{'icon_list':[{'text':'Av. Luis Plaza Dañin 820 y Miguel H. Alcívar, Guayaquil','selected_icon':{'value':'fas fa-map-marker-alt','library':'fa-solid'},'_id':'ebbc1f0'},{'text':'info@servidores.ec','selected_icon':{'value':'far fa-envelope','library':'fa-regular'},'_id':'aaeac9e'},{'text':'04-6042287 · 0998323437 · WhatsApp 098 508 5101','selected_icon':{'value':'fas fa-phone','library':'fa-solid'},'_id':'8390e38'}]},
 '3e160ce':{'address':'Av. Luis Plaza Dañin 820 y Miguel H. Alcívar, Guayaquil, Ecuador'}})
def box(t,d,ic,url=None,w=31):
    s={'selected_icon':{'value':ic,'library':'fa-solid'},'title_text':t,'description_text':d,'position':'top','title_color':'#0B2545','primary_color':'#13C4E3','_element_width':'initial','_element_custom_width':{'unit':'%','size':w},'text_align':'center'}
    if url:s['link']=lk(url)
    return {'id':H(),'elType':'widget','widgetType':'icon-box','settings':s,'elements':[]}
def head(t,sz='h2',col='#0B2545'):
    return {'id':H(),'elType':'widget','widgetType':'heading','settings':{'title':t,'header_size':sz,'align':'center','title_color':col,'_element_width':'initial','_element_custom_width':{'unit':'%','size':100}},'elements':[]}
def cont(els,bg=None):
    s={'content_width':'boxed','boxed_width':{'unit':'px','size':1200},'flex_direction':'row','flex_wrap':'wrap','flex_justify_content':'center','flex_gap':{'unit':'px','column':'20','row':'20','isLinked':True},'padding':{'unit':'px','top':'50','right':'20','bottom':'50','left':'20','isLinked':False}}
    if bg:s.update({'background_background':'classic','background_color':bg})
    return {'id':H(),'elType':'container','settings':s,'elements':els,'isInner':False}
base='https://servidores.ec/'
sol=cont([head('Soluciones para tu proyecto'),
 box('Servidores Dell PowerEdge','Rack y torre, configurados a tu carga.','fas fa-server',base+'servidores-dell-poweredge/'),
 box('Servidores HPE ProLiant','Cotización bajo pedido.','fas fa-server',base+'servidores-hpe-proliant/'),
 box('Servidores Lenovo ThinkSystem','Configuración según tu necesidad.','fas fa-server',base+'servidores-lenovo-thinksystem/'),
 box('NAS empresariales','Synology, QNAP y UGREEN.','fas fa-hdd',base+'nas-empresariales/'),
 box('Virtualización','Equipos para VMware, Proxmox y Hyper-V.','fas fa-layer-group',base+'servidores-para-virtualizacion/'),
 box('Backup empresarial','NAS, discos y software de respaldo.','fas fa-shield-alt',base+'soluciones-de-backup-empresarial/')])
como=cont([head('Cómo trabajamos'),
 box('1. Nos cuentas tu requerimiento','Por WhatsApp o con el formulario de cotización.','fas fa-comments'),
 box('2. Te enviamos la cotización','Con disponibilidad, precio y plazo estimado.','fas fa-file-invoice-dollar'),
 box('3. Coordinamos la entrega','Envíos a todo el Ecuador.','fas fa-truck')],bg='#F4F8FB')
eq={'id':H(),'elType':'widget','widgetType':'text-editor','settings':{'editor':'<p style="text-align:center">Erik Aldás, gerente general · Héctor Mendoza, subgerente B2B · Juan Zurita, proyectos corporativos · Isaías Ledesma y Sebastián Rodríguez, asesores comerciales.</p>','_element_width':'initial','_element_custom_width':{'unit':'%','size':100}},'elements':[]}
team=cont([head('Equipo comercial'),eq])
top=cont([{'id':H(),'elType':'widget','widgetType':'text-editor','settings':{'editor':'<p style="text-align:center;margin:0;color:#fff;font-size:14px">División especializada de Tecnosmart · Guayaquil · Envíos a todo Ecuador</p>'},'elements':[]}],bg='#0B2545')
top['settings']['padding']={'unit':'px','top':'8','right':'20','bottom':'8','left':'20','isLinked':False}
ids=[x['id'] for x in E]
E=[top,E[0],E[1],sol,como]+E[2:5]+[team]+E[5:]
r=req('PUT','wp/v2/pages/912',{'meta':{'_elementor_data':json.dumps(E,ensure_ascii=False)}});print(r.get('id'),r.get('code'),r.get('message'))
