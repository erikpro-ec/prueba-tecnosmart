"""Traduce títulos de menús/páginas de servidores.ec y limpia ítems de demostración (API WordPress)."""
import json,subprocess
W='https://servidores.ec/wp-json/wp/v2/'
def h(m,p,b=None):
    a=['curl','-s','-m','60','-X',m,W+p,'-H','Content-Type: application/json']+(['--data-binary',json.dumps(b)] if b else [])
    return json.loads(subprocess.run(a,capture_output=True,text=True).stdout)
TR={'Home':'Inicio','Shop':'Tienda','My account':'Mi cuenta','Checkout':'Finalizar compra','Cart':'Carrito','About Us':'Nosotros','Contact':'Contacto','Blog':'Blog'}
BORRAR_TITULOS={'Homepage #1','Homepage #2','Homepage #3','Products','Single Product','Variable Product','Grouped Product','Sale Product','External Product','Season Sale!','Black Friday','Technology','Devices','Drones'}
backup=[];n_tr=n_del=0
for m in h('GET','menus?per_page=50'):
    for x in h('GET',f"menu-items?per_page=100&menus={m['id']}&context=edit"):
        t=x['title']['raw']
        if t in BORRAR_TITULOS:
            backup.append(x);r=h('DELETE',f"menu-items/{x['id']}?force=true");n_del+=1 if r.get('deleted') else 0
        elif t in TR:
            r=h('PUT',f"menu-items/{x['id']}",{'title':TR[t]});n_tr+=1 if r.get('id') else 0
print('ítems de menú borrados',n_del,'traducidos',n_tr)
M=json.load(open('mapa_servidores.json'))['cat']
cats=[('152','Servidores'),('81','Servidores NAS'),('79','Discos Duros'),('142','Unidades SSD'),('27','PCs de escritorio'),('100','Memorias RAM'),('151','Redes y Networking'),('140','UPS e Inversores'),('564','Power Stations')]
ok=0
for i,(src,nombre) in enumerate(cats,1):
    r=h('POST','menu-items',{'title':nombre,'menus':27,'type':'taxonomy','object':'product_cat','object_id':int(M[src]),'status':'publish','menu_order':i});ok+=1 if r.get('id') else 0
    if not r.get('id'): print('error',nombre,str(r)[:120])
print('categorías añadidas al menú',ok)
PG={6:'Tienda',383:'Tienda',7:'Carrito',384:'Carrito',8:'Finalizar compra',385:'Finalizar compra',9:'Mi cuenta',454:'Mi cuenta',19:'Comparar',1062:'Lista de deseos',53:'Nosotros',48:'Contacto',10:'Política de devoluciones y reembolsos',3:'Política de privacidad'}
print('páginas traducidas',sum(1 for i,t in PG.items() if h('PUT',f'pages/{i}',{'title':t}).get('id')))
if backup: json.dump(backup,open('backup_menus_borrados.json','w'),ensure_ascii=False)
