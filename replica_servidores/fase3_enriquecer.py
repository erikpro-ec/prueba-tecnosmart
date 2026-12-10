"""Completa en servidores.ec: descripción corta/larga, imagen principal cuadrada fondo blanco (tarjeta referencial si no hay foto), alt de imágenes y SEO (meta descripción).
SOLO escribe en servidores.ec. Uso: python3 -I fase3_enriquecer.py [--aplica] [--limite N]"""
import sys,json,re,html,io,subprocess,textwrap
from PIL import Image,ImageDraw,ImageFont
B='https://servidores.ec/wp-json/'
import time
def curl(a,inp=None):
    for i in range(5):
        o=subprocess.run(['curl','-s','-m','150']+a,capture_output=True,input=inp).stdout
        if o.strip()[:1] in (b'{',b'['):return o
        time.sleep(4*(i+1))
    return b'{}'
def jget(p):
    try:return json.loads(curl([B+p]))
    except Exception:return None
def jsend(m,p,b):
    try:return json.loads(curl(['-X',m,'-H','Content-Type: application/json','-d',json.dumps(b),B+p]))
    except Exception:return {}
def allprods():
    out=[];pg=1
    while True:
        d=jget(f'wc/v3/products?status=publish&per_page=100&page={pg}&_fields=id,name,sku,short_description,description,images,categories,brands,attributes,meta_data,permalink')
        if not d:break
        out+=d
        if len(d)<100:break
        pg+=1
    return out
def txt(h):return re.sub(r'\s+',' ',html.unescape(re.sub(r'<[^>]+>',' ',h or ''))).strip()
def partes(name):
    n=html.unescape(name);ps=[x.strip(' -–') for x in re.split(r'\s*[|–—]\s*',n) if x.strip(' -–')]
    return ps[0],ps[1:]
def cortas(p):
    t,sp=partes(p['name']);marca=(p['brands'][0]['name'] if p['brands'] else '');cat=p['categories'][0]['name'] if p['categories'] else 'equipo'
    li=''.join(f'<li>{html.escape(s)}</li>' for s in sp[:6])
    return f'<p><strong>{html.escape(t)}</strong>'+(f' de {html.escape(marca)}' if marca and marca.lower() not in t.lower() else '')+f'. Categoría: {html.escape(cat)}.</p>'+(f'<ul>{li}</ul>' if li else '')+'<p>Cotiza por WhatsApp. Precio referencial + IVA. Entrega bajo pedido o en tránsito según disponibilidad.</p>'
def largas(p):
    t,sp=partes(p['name']);marca=(p['brands'][0]['name'] if p['brands'] else '');cat=p['categories'][0]['name'] if p['categories'] else 'equipo'
    sku=p['sku'] or ''
    at=''.join(f"<li>{html.escape(a['name'])}: {html.escape(', '.join(a['options']))}</li>" for a in p['attributes'] if a.get('options') and a['name'].lower()!='brand')
    li=''.join(f'<li>{html.escape(s)}</li>' for s in sp)
    h=f'<p><strong>{html.escape(t)}</strong>'+(f', marca {html.escape(marca)},' if marca else '')+f' disponible en SERVIDORES.EC, la división de infraestructura TI de Tecnosmart en Guayaquil. Lo cotizamos para empresas, sector público y profesionales de todo el Ecuador.</p>'
    if li:h+=f'<h3>Características principales</h3><ul>{li}</ul>'
    if at:h+=f'<h3>Especificaciones</h3><ul>{at}</ul>'
    h+=f'<h3>Para quién es</h3><p>Pensado para proyectos de {html.escape(cat.lower())}. Si no estás seguro de que sea el modelo adecuado, nuestros asesores te ayudan a dimensionarlo según tu carga de trabajo y tu presupuesto.</p>'
    h+='<h3>Cómo comprar</h3><ul><li>Escríbenos por WhatsApp o usa el formulario "Cotiza tu proyecto".</li><li>Te confirmamos disponibilidad, precio y plazo estimado.</li><li>Coordinamos la entrega en todo el Ecuador.</li></ul>'
    h+='<h3>Precio y disponibilidad</h3><p>Los precios se muestran como "Desde $" + IVA. Si el equipo no está en bodega, se atiende bajo pedido o en tránsito; los plazos son estimados y se confirman al cotizar.</p>'
    if sku:h+=f'<p>Código de producto: {html.escape(sku)}.</p>'
    return h
def tarjeta(p):
    t,sp=partes(p['name']);W=1000;im=Image.new('RGB',(W,W),'white');d=ImageDraw.Draw(im)
    F=lambda s,b=True:ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans%s.ttf'%('-Bold' if b else ''),s)
    marca=(p['brands'][0]['name'] if p['brands'] else '')
    y=250
    if marca:d.text((W//2,y),marca.upper(),font=F(54),fill='#0B2545',anchor='mm');y+=90
    for ln in textwrap.wrap(t,26)[:5]:d.text((W//2,y),ln,font=F(52),fill='#0B2545',anchor='mm');y+=70
    d.line([(300,y+10),(700,y+10)],fill='#13C4E3',width=6)
    d.text((W//2,900),'SERVIDORES.EC · Imagen referencial',font=F(30,False),fill='#5b6472',anchor='mm')
    b=io.BytesIO();im.save(b,'JPEG',quality=88);return b.getvalue()
def cuadrada(raw):
    im=Image.open(io.BytesIO(raw)).convert('RGBA');bg=Image.new('RGBA',im.size,'white');bg.alpha_composite(im);im=bg.convert('RGB')
    w,h=im.size;s=max(w,h);c=Image.new('RGB',(s,s),'white');c.paste(im,((s-w)//2,(s-h)//2));c=c.resize((1000,1000));b=io.BytesIO();c.save(b,'JPEG',quality=88);return b.getvalue()
def subir(data,nombre,alt):
    r=json.loads(curl(['-X','POST','-H','Content-Type: image/jpeg','-H',f'Content-Disposition: attachment; filename="{nombre}"','--data-binary','@-',B+'wp/v2/media'],data))
    if r.get('id'):jsend('POST',f"wp/v2/media/{r['id']}",{'alt_text':alt[:120]})
    return r.get('id')
def meta(p):
    t,sp=partes(p['name']);base=f"{t}. Cotiza en Ecuador con SERVIDORES.EC: precio + IVA, envíos a todo el país y asesoría por WhatsApp."
    return base[:158]
if __name__=='__main__':
    ap='--aplica' in sys.argv;lim=int(sys.argv[sys.argv.index('--limite')+1]) if '--limite' in sys.argv else 10**6
    P=allprods();print('productos publicados',len(P));n=dict(corta=0,larga=0,img=0,seo=0,alt=0);hecho=0;log=[]
    for p in P:
        if hecho>=lim:break
        up={};md={m['key']:m['value'] for m in p['meta_data']}
        if len(txt(p['short_description']))<15:up['short_description']=cortas(p);n['corta']+=1
        if len(txt(p['description']))<80:up['description']=largas(p);n['larga']+=1
        if not md.get('_yoast_wpseo_metadesc'):up['meta_data']=[{'key':'_yoast_wpseo_metadesc','value':meta(p)}];n['seo']+=1
        if not p['images']:
            n['img']+=1
            if ap:
                i=subir(tarjeta(p),f"ref-{(p['sku'] or p['id'])}.jpg",html.unescape(p['name']));
                if i:up['images']=[{'id':i}];log.append(p['id'])
        elif not p['images'][0].get('alt'):
            n['alt']+=1
            if ap:jsend('POST',f"wp/v2/media/{p['images'][0]['id']}",{'alt_text':html.unescape(p['name'])[:120]})
        if up and ap:jsend('PUT',f"wc/v3/products/{p['id']}",up);hecho+=1
    print(n);json.dump(log,open('backup_fase2/ids_con_tarjeta_referencial.json','w'))
