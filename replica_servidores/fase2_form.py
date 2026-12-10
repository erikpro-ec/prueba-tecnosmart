"""Crea /cotiza-tu-proyecto/ con widget Form de PRO Elements (correo a info@servidores.ec) y salto a WhatsApp."""
import json,subprocess,secrets
B='https://servidores.ec/wp-json/'
def req(m,p,b=None):
    a=['curl','-s','-m','120','-X',m,B+p,'-H','Content-Type: application/json']
    if b is not None:a+=['-d',json.dumps(b)]
    o=subprocess.run(a,capture_output=True,text=True).stdout
    try:return json.loads(o)
    except Exception:return {'raw':o[:200]}
def f(cid,label,t='text',req_=True,opts=None,ph='',w='50'):
    d={'custom_id':cid,'field_label':label,'field_type':t,'required':'true' if req_ else '','placeholder':ph,'width':w,'_id':secrets.token_hex(3),'field_options':opts or '','css_classes':''}
    return d
fields=[f('nombre','Nombre y apellido *'),f('empresa','Empresa / institución *'),f('cargo','Cargo','text',False,ph='Ej.: Jefe de TI'),f('ciudad','Ciudad *'),
 f('whatsapp','WhatsApp *','tel',ph='09XXXXXXXX'),f('correo','Correo corporativo *','email'),
 f('tipo','¿Qué necesitas? *','select',opts='Servidor (rack / torre)\nNAS / almacenamiento / backups\nRedes y networking (switches, Wi-Fi, firewall)\nUPS / protección eléctrica\nWorkstation / PC / IA\nProyecto integral (varios)\nSoporte / implementación'),
 f('tipo_compra','Tipo de compra *','select',opts='Empresa privada\nSector público / compras públicas\nProfesional independiente'),
 f('presupuesto','Presupuesto estimado *','select',opts='Menos de $1.000\n$1.000 – $3.000\n$3.000 – $10.000\n$10.000 – $30.000\nMás de $30.000\nAún no definido'),
 f('plazo','¿Para cuándo lo necesitas? *','select',opts='Urgente (hasta 7 días)\n2 a 3 semanas\n1 a 2 meses\nProyecto planificado (más de 2 meses)\nSolo estoy cotizando'),
 f('detalle','Detalle del requerimiento *','textarea',ph='Ej.: NAS de 8 bahías, 40 TB útiles, backup de 25 usuarios. Modelo o enlace si lo tienes.',w='100'),
 f('lopdp','Acepto que SERVIDORES.EC use mis datos para responder esta cotización, según la Ley Orgánica de Protección de Datos Personales.','acceptance',w='100')]
for x in fields[:-1]:x['field_label']=x['field_label'].replace(' *','')
fields[-1]['acceptance_text']=fields[-1]['field_label'];fields[-1]['field_label']='Consentimiento'
JS='''<script>
(function($){
 var WA="593985085101";
 function val(id){var e=document.querySelector('[name="form_fields['+id+']"]');return e?(e.value||'').trim():'';}
 var snap=null;
 document.addEventListener('submit',function(){snap={};['nombre','empresa','cargo','ciudad','correo','tipo','tipo_compra','presupuesto','plazo','detalle'].forEach(function(k){snap[k]=val(k);});},true);
 $(document).on('submit_success',function(){
  if(!snap)return;var d=snap;
  var m="Hola SERVIDORES.EC, quiero cotizar un proyecto:\\n\\n*Nombre:* "+d.nombre+"\\n*Empresa:* "+d.empresa+(d.cargo?" ("+d.cargo+")":"")+"\\n*Ciudad:* "+d.ciudad+"\\n*Necesito:* "+d.tipo+"\\n*Tipo de compra:* "+d.tipo_compra+"\\n*Presupuesto:* "+d.presupuesto+"\\n*Plazo:* "+d.plazo+"\\n*Detalle:* "+d.detalle+"\\n*Correo:* "+d.correo;
  setTimeout(function(){window.location.href="https://wa.me/"+WA+"?text="+encodeURIComponent(m);},800);
 });
})(jQuery);
</script>'''
data=[{'id':secrets.token_hex(4),'elType':'container','settings':{'content_width':'boxed','boxed_width':{'unit':'px','size':760},'padding':{'unit':'px','top':'40','right':'20','bottom':'60','left':'20','isLinked':False}},'elements':[
 {'id':secrets.token_hex(4),'elType':'widget','widgetType':'heading','settings':{'title':'Cotiza tu proyecto','header_size':'h1','title_color':'#0B2545'},'elements':[]},
 {'id':secrets.token_hex(4),'elType':'widget','widgetType':'text-editor','settings':{'editor':'<p>Cuéntanos qué necesitas. Un asesor te responde por WhatsApp con disponibilidad, precio y plazo. Horario: lunes a viernes; fuera de horario respondemos el siguiente día hábil.</p>'},'elements':[]},
 {'id':secrets.token_hex(4),'elType':'widget','widgetType':'form','settings':{'form_name':'Cotiza tu proyecto','form_fields':fields,'button_text':'Enviar y continuar por WhatsApp','button_background_color':'#128045','submit_actions':['email'],
  'email_to':'info@servidores.ec','email_subject':'Nueva cotización desde servidores.ec','email_from_name':'SERVIDORES.EC','email_content':'[all-fields]','email_content_type':'plain','success_message':'Gracias. Te llevamos a WhatsApp para continuar.','show_labels':'true','label_position':'above'},'elements':[]},
 {'id':secrets.token_hex(4),'elType':'widget','widgetType':'html','settings':{'html':JS},'elements':[]}]}]
body={'title':'Cotiza tu proyecto','slug':'cotiza-tu-proyecto','status':'publish','template':'templates/template-page-builders.php','meta':{'_elementor_edit_mode':'builder','_elementor_template_type':'wp-page','_elementor_data':json.dumps(data,ensure_ascii=False)}}
r=req('POST','wp/v2/pages',body);print(r.get('id'),r.get('link'),r.get('code'),r.get('message'))
json.dump(r.get('id'),open('backup_fase2/id_pagina_cotiza.json','w'))
