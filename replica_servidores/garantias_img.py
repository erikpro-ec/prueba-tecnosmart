"""Crea imágenes de tarjeta para las 15 extensiones de garantía Dell (años + nivel) y las pone como imagen principal; conserva las del servidor en la galería."""
import csv,json,re,io,subprocess,time,sys
from PIL import Image,ImageDraw,ImageFont
SC='/tmp/claude-0/s/749394754547/scratchpad/carga/';W='https://servidores.ec/wp-json/'
R=[r for r in csv.DictReader(open(SC+'imp.csv',encoding='utf-8-sig')) if r['Categories']=='Servicios > Garantías Dell']
M=json.load(open('backup_fase2/carga_dell_kaspersky_mapa.json'))
def curl(a,inp=None):
    for i in range(5):
        o=subprocess.run(['curl','-s','-m','150']+a,capture_output=True,input=inp).stdout
        if o.strip()[:1] in(b'{',b'['):return json.loads(o)
        time.sleep(3*(i+1))
    return {}
B='/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf';N='/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf'
def F(p,s):return ImageFont.truetype(p,s)
def parse(sku):
    t=sku.split('_')[-1]
    m=re.match(r'(N|P4H|P)(\d)',t);k,y=m[1],int(m[2])
    return y,('Básica' if k=='N' else 'ProSupport'),('Respuesta en 4 horas' if k=='P4H' else 'Siguiente día hábil')
def card(modelo,y,nivel,resp,sku):
    S=1000;im=Image.new('RGB',(S,S),'#0672CB');d=ImageDraw.Draw(im)
    d.text((80,90),'Dell Technologies',font=F(N,64),fill='white');d.text((80,175),'SERVICIOS',font=F(B,40),fill='white')
    d.text((80,330),f'{y} años',font=F(N,170),fill='white');d.text((80,520),nivel,font=F(B,120),fill='white')
    d.rectangle([80,690,200,700],fill='white')
    d.text((80,740),resp+' · soporte en sitio',font=F(N,44),fill='white')
    d.text((80,820),f'Extensión de garantía · PowerEdge {modelo}',font=F(N,38),fill='white')
    d.text((80,890),f'Código de servicio: {sku}',font=F(N,30),fill='#cfe6fb')
    b=io.BytesIO();im.save(b,'WEBP',quality=88);return b.getvalue()
for r in R:
    sku=r['SKU'];modelo=re.search(r'\b([TR]\d{3})\b',r['Name'])[1];y,nivel,resp=parse(sku)
    nm=f'dell-garantia-{modelo.lower()}-{nivel.lower().replace("á","a")}-{y}-anos-{"4h" if "4" in resp else "nbd"}'
    med=curl(['-X','POST','-H','Content-Type: image/webp','-H',f'Content-Disposition: attachment; filename="{nm}.webp"','--data-binary','@-',W+'wp/v2/media'],card(modelo,y,nivel,resp,sku))
    if not med.get('id'):print('ERROR media',sku);continue
    curl(['-X','POST','-H','Content-Type: application/json','-d',json.dumps({'alt_text':f'Extensión de garantía Dell PowerEdge {modelo}: {y} años {nivel}, {resp.lower()}'}),W+f"wp/v2/media/{med['id']}"])
    pid=M['prod'][sku];cur=curl([W+f'wc/v3/products/{pid}?_fields=images']).get('images',[]);have=[x['id'] for x in cur]
    curl(['-X','PUT','-H','Content-Type: application/json','-d',json.dumps({'images':[{'id':med['id']}]+[{'id':i} for i in have if i!=med['id']]}),W+f'wc/v3/products/{pid}'])
    print(sku,modelo,y,nivel,resp)
