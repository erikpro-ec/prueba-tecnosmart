"""Publica discos HDD/SSD y routers Synology/WD (listados B&H guardados por el usuario).
Uso: python3 -I publicar_discos.py [--aplica] [--solo PN,PN]   (sin --aplica solo muestra)
Existentes (por P/N exacto en el nombre/título): se enriquecen sin tocar nombre, costo ni precio."""
import sys,re,json,html,io,base64,urllib.request,subprocess
from decimal import Decimal,ROUND_HALF_UP
from PIL import Image
D='/tmp/claude-0/s/749394754547/scratchpad/hd/';URL='https://newerp.tecnosmart.com.ec/json/2/';DB='newerp_tecnosmart_com_ec'
def call(model,method,body):
    r=subprocess.run(['curl','-s','-m','120','-X','POST',URL+f'{model}/{method}','-H','X-Odoo-Database: '+DB,'-H','Content-Type: application/json','--data-binary','@-'],input=json.dumps(body),capture_output=True,text=True)
    d=json.loads(r.stdout)
    if isinstance(d,dict) and d.get('name') and 'debug' in d: raise RuntimeError(d['message'][:300])
    return d
def imagen(url):
    raw=urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':'Mozilla/5.0'}),timeout=60).read()
    im=Image.open(io.BytesIO(raw)).convert('RGB');s=900/max(im.size);im=im.resize((int(im.width*s),int(im.height*s)),Image.LANCZOS)
    c=Image.new('RGB',(1000,1000),'white');c.paste(im,((1000-im.width)//2,(1000-im.height)//2));b=io.BytesIO();c.save(b,'WEBP',quality=85);return base64.b64encode(b.getvalue()).decode()
BR={'Synology':(50,622),'WD':(48,618)}
CAT={'HDD':(27,20,'HDD'),'SSD':(28,49,'SSD'),'RED':(53,42,'RED')}   # categ Odoo, término web, prefijo SRV
def r1(v): return float(Decimal(str(v)).quantize(Decimal('0.1'),rounding=ROUND_HALF_UP))
def parse():
    rows=json.load(open(D+'rows.json'));it=json.load(open(D+'items.json'));out=[]
    for r in rows:
        if r['pack'] or not r['mfr'] or not r['price']: continue
        n=r['name'].replace('�','');pn=r['mfr'];b=r['b']
        x=next(i for k in it for i in it[k] if i['link']==r['link']);txt=x['txt']
        cap=re.search(r'Capacidad de almacenamiento de ([\d,\.]+) (TB|GB)',txt) or re.search(r'(1,92|3,84|960)()',txt) if False else re.search(r'Capacidad de almacenamiento de ([\d,\.]+) (TB|GB)',txt)
        if not cap: cap=re.search(r'(\d+)()','0');capv=0;cu='TB'
        else: capv=float(cap.group(1).replace(',','.'));cu=cap.group(2)
        if cu=='GB' and capv>=1000 and capv%1000==0 or cu=='GB' and capv>=1000: pass
        capt=f"{capv:g}TB" if cu=='TB' else (f"{capv/1000:g}TB" if capv>=1000 else f"{capv:g}GB")
        capl=capt.replace('TB',' TB').replace('GB',' GB')
        if pn=='SAT5221-1920G': capt='1.92TB';capl='1,92 TB'
        cache=re.search(r'Cach.{1,3} de (\d+ [MG]B)',txt);cache=cache.group(1) if cache else None
        d=dict(pn=pn,price=r['price'],link=r['link'],img=r['img'],brand='Synology' if b=='syn' else 'WD',cap=capt,capl=capl,cache=cache)
        mm=re.search(r'(HAT\d+|HAS\d+|SNV\d+|SAT\d+|RT6600|WRX560)',n) if b=='syn' else re.search(r'Red (Plus|Pro)',n)
        d['fam']=mm.group(1) if b=='syn' else 'Red '+mm.group(1)
        rp=re.search(r'(\d{4}) rpm',n)
        if 'Router' in n or 'router' in n:
            d.update(kind='RED',w=1.0,nm='RT6600ax' if 'RT6600' in n else 'WRX560');
            if 'RT6600' in n: d.update(t=f"Router inalámbrico Synology RT6600ax Wi-Fi 6 tribanda | AX6600 | 2.5GbE ({pn})",feat=['Wi-Fi 6 (802.11ax) tribanda: 2,4 GHz, 5 GHz y 5 GHz','Velocidad combinada hasta 6600 Mb/s (AX6600)','Puerto WAN/LAN de 2.5GbE y puertos Gigabit','6 antenas externas','Sistema SRM de Synology: control parental, VPN, seguridad y Mesh'],uso='hogares y oficinas con muchos dispositivos y cobertura Mesh con Synology')
            else: d.update(t=f"Router inalámbrico Synology WRX560 Wi-Fi 6 doble banda | AX3000 | 2.5GbE ({pn})",feat=['Wi-Fi 6 (802.11ax) doble banda: 2,4 GHz y 5 GHz','Velocidad combinada hasta 3000 Mb/s (AX3000)','Puerto WAN de 2.5GbE y 3 puertos LAN Gigabit','Sistema SRM de Synology: control parental, VPN, seguridad y Mesh'],uso='hogares y oficinas pequeñas con cobertura Mesh con Synology')
        elif 'M.2' in txt.split('Mostrar')[0]+n:
            d.update(kind='SSD',w=0.5);pci='PCIe 3.0 x4'
            d.update(t=f"SSD interno Synology {d['fam']} {capt} NVMe M.2 2280 para NAS | {pci} ({pn})",feat=[f"Capacidad {capl}",'Formato M.2 2280','Interfaz NVMe PCIe 3.0 x4','Diseñado para caché SSD en NAS Synology compatibles'+(' (serie empresarial)' if '5420' in d['fam'] else '')],uso='caché de lectura/escritura de NAS Synology')
        elif 'SSD' in n or 'SAT' in d['fam']:
            d.update(kind='SSD',w=0.5)
            d.update(t=f"SSD interno Synology {d['fam']} {capt} para NAS | 2.5\" SATA ({pn})",feat=[f"Capacidad {capl}",'Formato 2,5" de 7 mm','Interfaz SATA III de 6 Gb/s','Diseñado para sistemas Synology, uso empresarial'],uso='volúmenes SSD y caché en NAS y servidores Synology')
        else:
            d.update(kind='HDD',w=0.5);sas=d['fam'].startswith('HAS');rpm=rp.group(1) if rp else ('5400' if d['fam']=='HAT3300' else '7200')
            bus='SAS' if sas else 'SATA'
            if b=='syn':
                emp='NAS' if 'Plus' in n else ''
                nm=f"Disco duro interno {'empresarial ' if not emp else ''}Synology {d['fam']}{' Plus' if emp else ''} {capt}{' para NAS' if emp else ''} | 3.5\" {bus} | {rpm} RPM ({pn})"
            else: nm=f"Disco duro interno WD {d['fam']} {capt} para NAS | 3.5\" SATA | {rpm} RPM ({pn})"
            d['t']=nm;d['rpm']=rpm
            d['feat']=[f"Capacidad {capl}",'Formato 3,5"',f"Interfaz {'SAS-3 de 12 Gb/s' if sas else 'SATA III de 6 Gb/s'}"]+([f"Caché de {cache.group(1)}".replace('Cach','Cach')] if (cache:=re.search(r'Cach.{1,3} de (\d+ [MG]B)',txt)) else [])+[f"{rpm} RPM"]
            d['uso']='NAS y servidores de almacenamiento 24/7' if b=='syn' else 'NAS de 1 a '+('8' if 'Plus' in d['fam'] else '24')+' bahías, funcionamiento continuo 24/7'
        d['syn']=b=='syn';out.append(d)
    return out
def textos(d):
    t=d['t'];pn=d['pn'];tipo={'HDD':'disco duro','SSD':'SSD','RED':'router'}[d['kind']]
    cor=[t]+d['feat']+(['Garantía de 1 año, expandible hasta 3 o 5 años'] if d['syn'] else [])+[f'P/N: {pn}']
    return cor
def larga(d,titulo):
    f=d['feat'];pn=d['pn'];b=d['brand'];k=d['kind']
    li=lambda L:''.join(f'<li>{html.escape(x)}</li>' for x in L)
    uso={'HDD':['Servidores NAS y respaldo centralizado','Videovigilancia y almacenamiento continuo','Reemplazo o ampliación de discos de NAS','Archivos de empresas y estudios creativos','Nube privada y almacenamiento compartido'],'SSD':['Caché de lectura/escritura para NAS','Aceleración de bases de datos y máquinas virtuales','Volúmenes de alto rendimiento','Edición de video con acceso rápido a archivos','Cargas de trabajo con muchas operaciones por segundo'],'RED':['Red inalámbrica de alta velocidad para el hogar','Oficinas pequeñas con muchos dispositivos','Cobertura Mesh ampliable','Control parental y filtrado web','VPN y acceso remoto seguro']}[k]
    gar=(['Garantía de 1 año, expandible hasta 3 o 5 años (Synology).'] if d['syn'] else ['Producto nuevo con garantía del fabricante.'])+['Asesoría de compatibilidad con tu NAS o equipo antes de comprar.','Envío a todo el Ecuador.']
    intro=f"<p>{html.escape(titulo)}. {html.escape(b)} {pn}: {'unidad' if k!='RED' else 'equipo'} pensad{'a' if k!='RED' else 'o'} para {d['uso']}.</p><p>Referencia del fabricante (P/N): <strong>{pn}</strong>. Úsala para ubicar exactamente este modelo.</p>"
    return (f"<h3>{html.escape(titulo)}</h3>"+intro+f"<h4>Características destacadas</h4><ul>{li(f)}</ul>"
      f"<h4>Especificaciones</h4><ul>{li(['Marca: '+b,'Modelo: '+d['fam'] if k!='RED' else 'Modelo: '+d['nm'],'P/N (MFR#): '+pn]+f)}</ul>"
      f"<h4>Ideal para</h4><ul>{li(uso)}</ul><h4>Garantía y servicio</h4><ul>{li(gar)}</ul>")
def main():
    a=sys.argv;aplica='--aplica' in a;solo=set(a[a.index('--solo')+1].split(',')) if '--solo' in a else None
    L=parse();ent=call('product.catalog.product.entry','read',{'ids':[41],'fields':['company_id','language_code']})[0]
    mx={p:max(int(x['default_code'][3:]) for x in call('product.template','search_read',{'domain':[('default_code','=ilike',p+'%')],'fields':['default_code'],'context':{'active_test':False}}) if x['default_code'][3:].isdigit()) for p in CAT}
    bk={}
    for d in L:
        if solo and d['pn'] not in solo: continue
        pn=d['pn'];base=pn.split('-SP')[0]
        ex=[e for e in call('product.template','search_read',{'domain':[('name','ilike',base)],'fields':['default_code','name','catalog_editorial_title','catalog_store_published','barcode','description_sale','catalog_gallery_line_ids']}) if re.search(re.escape(base)+r'(?![\w-]*-\d)',e['name'])]
        # exacto: el P/N (corto o largo) aparece como token y no es otra capacidad
        ex=[e for e in ex if re.search(r'(?<![\w-])'+re.escape(base)+r'(?![\w-])',e['name']+' '+(e['catalog_editorial_title'] or ''))]
        cor=textos(d);c=call
        categ,tcat,pre=CAT[d['kind']];bid,bterm=BR[d['brand']]
        if ex:
            e=ex[0];tit=e['catalog_editorial_title'] or d['t'];cor2=[tit]+cor[1:]
            v={'barcode':pn,'product_brand_id':bid,'description_sale':'\n'.join(cor2),'catalog_editorial_title':tit,'catalog_editorial_description_short':'<p>'+'<br>\n'.join(map(html.escape,cor2))+'</p>','catalog_editorial_description_long':larga(d,tit),'catalog_editorial_marca_ids':[[6,0,[bterm]]],'catalog_editorial_categoria_ids':[[6,0,[tcat]]]}
            if e['barcode'] and e['barcode']!=pn: v.pop('barcode')
            print('EXISTE',e['default_code'],'<-',pn,'| publicado' if e['catalog_store_published'] else '| sin publicar -> título',tit[:70])
            if not aplica: continue
            call('product.template','write',{'ids':[e['id']],'vals':v});tid=e['id']
            if not e['catalog_gallery_line_ids']: gal(tid,e['default_code'],tit,d,ent)
            if not e['catalog_store_published']: pub(tid)
            bk[e['default_code']]=tid;continue
        mx[pre]+=1;ref=f"{pre}{mx[pre]:04d}";costo=round(d['w']*6+d['price']*0.11+d['price'],2);precio=r1(costo*1.3)
        v={'name':d['t'],'default_code':ref,'barcode':pn,'categ_id':categ,'type':'consu','is_storable':True,'tracking':'serial' if d['kind']!='SSD' or True else 'none','sale_ok':True,'purchase_ok':True,'taxes_id':[[6,0,[5]]],'supplier_taxes_id':[[6,0,[30]]],'product_brand_id':bid,'standard_price':costo,'list_price':precio,'weight':d['w'],
           'description_sale':'\n'.join(cor),'catalog_editorial_title':d['t'],'catalog_editorial_description_short':'<p>'+'<br>\n'.join(map(html.escape,cor))+'</p>','catalog_editorial_description_long':larga(d,d['t']),'catalog_editorial_marca_ids':[[6,0,[bterm]]],'catalog_editorial_categoria_ids':[[6,0,[tcat]]]}
        print('NUEVO',ref,d['t'][:85],'| costo',costo,'| precio',precio)
        if not aplica: continue
        tid=call('product.template','create',{'vals_list':[v]})[0];bk[ref]=tid;gal(tid,ref,d['t'],d,ent);pub(tid)
    if aplica: json.dump(bk,open('backup_discos_20261204_%d.json'%len(bk),'w'),indent=1)
def gal(tid,ref,tit,d,ent):
    ex=call('product.catalog.product.entry','search',{'domain':[['product_tmpl_id','=',tid]]})
    e=ex[0] if ex else call('product.catalog.product.entry','create',{'vals_list':[{'product_tmpl_id':tid,'company_id':ent['company_id'][0],'language_code':ent['language_code'],'state':'draft'}]})[0]
    u='https://static.bhphoto.com/images/images500x500/'+d['img']
    try:
        w=call('product.catalog.gallery.quick.upload','create',{'vals_list':[{'product_tmpl_id':tid,'product_entry_id':e,'image':imagen(u),'image_filename':f'{ref}-1.webp','alt_text':tit[:120],'featured':True}]})[0]
        call('product.catalog.gallery.quick.upload','action_confirm',{'ids':[w]})
    except Exception as x: print('  imagen falló',str(x)[:100])
def pub(tid):
    try: print('  woo ->',call('product.template','action_woo_publish',{'ids':[tid]}))
    except RuntimeError as x: print('  woo ERROR',str(x)[:200])
main()
