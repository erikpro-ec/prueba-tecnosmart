"""Crea (y opcionalmente publica en WooCommerce) los QNAP de la hoja en Odoo 20.
Uso: python -I publicar.py ARCHIVO.xlsx [--solo SRV0001,SRV0002] [--aplica] [--publicar]
Sin --aplica solo muestra lo que haría. Nunca toca productos existentes (referencia ya usada).
Credencial: la inyecta el proxy (cabecera Bearer); no se guarda en archivos.
Respaldo: backup_qnap_<fecha>.json con los ids creados (para revertir)."""
import sys,re,io,json,base64,urllib.request,subprocess
from datetime import date
from decimal import Decimal,ROUND_HALF_UP
import openpyxl
from PIL import Image
URL='https://newerp.tecnosmart.com.ec/json/2/';DB='newerp_tecnosmart_com_ec'
BR={'QNAP':(71,621),'Synology':(50,622),'UGREEN':(98,694)};CATEG=50;MARCA=71;TAX_V=5;TAX_C=30;TERM_MARCA=621;TERM_CATEG=21;TERM_ETIQ=[129,135];ENTRY_REF=41
def call(model,method,body):
    r=subprocess.run(['curl','-s','-m','120','-X','POST',URL+f'{model}/{method}','-H','X-Odoo-Database: '+DB,'-H','Content-Type: application/json','--data-binary','@-'],input=json.dumps(body),capture_output=True,text=True)
    d=json.loads(r.stdout)
    if isinstance(d,dict) and d.get('name') and 'debug' in d: raise RuntimeError(d['message'][:300])
    return d
def r1(v): return float(Decimal(str(v)).quantize(Decimal('0.1'),rounding=ROUND_HALF_UP))
def imagen(url):
    raw=urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':'Mozilla/5.0'}),timeout=60).read()
    im=Image.open(io.BytesIO(raw))
    if im.mode in('RGBA','LA','P'): im=im.convert('RGBA'); bg=Image.new('RGB',im.size,'white'); bg.paste(im,mask=im.getchannel('A')); im=bg
    im=im.convert('RGB'); s=900/max(im.size); im=im.resize((int(im.width*s),int(im.height*s)),Image.LANCZOS)
    c=Image.new('RGB',(1000,1000),'white'); c.paste(im,((1000-im.width)//2,(1000-im.height)//2))
    b=io.BytesIO(); c.save(b,'WEBP',quality=85); return base64.b64encode(b.getvalue()).decode()
def galeria(tid,ref,v,row,ix,ent):
    urls=[u for u in [row[ix['Imagen principal (URL)']]]+[u.strip() for u in (row[ix['Imágenes adicionales (URLs)']] or '').split('|') if u.strip()] if u]
    ex=call('product.catalog.product.entry','search',{'domain':[['product_tmpl_id','=',tid]]})
    e=ex[0] if ex else call('product.catalog.product.entry','create',{'vals_list':[{'product_tmpl_id':tid,'company_id':ent['company_id'][0],'language_code':ent['language_code'],'state':'draft'}]})[0]
    for i,u in enumerate(urls):
        try:
            w=call('product.catalog.gallery.quick.upload','create',{'vals_list':[{'product_tmpl_id':tid,'product_entry_id':e,'image':imagen(u),'image_filename':f'{ref}-{i+1}.webp','alt_text':v['catalog_editorial_title'][:120],'featured':i==0}]})[0]
            call('product.catalog.gallery.quick.upload','action_confirm',{'ids':[w]})
        except Exception as ex_: print('  imagen falló',u,str(ex_)[:100])
    print('  galería:',len(urls))
def main():
    a=sys.argv; xl=a[1]; aplica='--aplica' in a; publicar='--publicar' in a
    solo=set(a[a.index('--solo')+1].split(',')) if '--solo' in a else None
    ws=openpyxl.load_workbook(xl)['Productos']; H=[c.value for c in ws[1]]; ix={h:i for i,h in enumerate(H)}
    usadas={x['default_code'] for x in call('product.product','search_read',{'domain':[['default_code','=ilike','SRV%']],'fields':['default_code'],'context':{'active_test':False}})}
    ent=call('product.catalog.product.entry','read',{'ids':[ENTRY_REF],'fields':['company_id','language_code']})[0]
    mapa={}
    nums=[int(m.group(1)) for c in usadas|{r[ix['Referencia Odoo (SRV)']] for r in ws.iter_rows(min_row=2,values_only=True)} if (m:=re.fullmatch(r'SRV(\d+)',c or ''))]
    cont=[max(nums)]
    def siguiente():
        cont[0]+=1; return f'SRV{cont[0]:04d}'
    bk={};lim=int(a[a.index('--limite')+1]) if '--limite' in a else 10**6;hechos=0
    for row in ws.iter_rows(min_row=2,values_only=True):
        ref=row[ix['Referencia Odoo (SRV)']]
        if solo and ref not in solo: continue
        if '--solo-galeria' in a and ref==a[a.index('--solo-galeria')+1]:
            t=call('product.template','search_read',{'domain':[['default_code','=',ref]],'fields':['id','catalog_editorial_title','catalog_gallery_line_ids']})[0]
            if not t['catalog_gallery_line_ids']: galeria(t['id'],ref,{'catalog_editorial_title':t['catalog_editorial_title']},row,ix,ent)
            continue
        if '--solo-galeria' in a: continue
        if ref in usadas or row[ix['¿Existe en Odoo?']]=='Sí': print(ref,'YA EXISTE -> se omite'); continue
        peso=row[ix['Peso (kg)']]; pb=row[ix['Precio B&H USD (ref.)']]
        if peso is None: print(ref,'SIN PESO -> se omite (completar peso)'); continue
        if hechos>=lim: break
        hechos+=1
        costo=round(peso*6+pb*0.11+pb,2); precio=r1(costo*1.3)
        li=[re.sub(r'<[^>]+>','',x) for x in re.findall(r'<li>(.*?)</li>',row[ix['Descripción larga web (HTML)']])]
        v={'name':row[ix['Nombre Odoo']],'default_code':ref,'categ_id':CATEG,'type':'consu','is_storable':True,'tracking':'serial','sale_ok':True,'purchase_ok':True,
           'taxes_id':[[6,0,[TAX_V]]],'supplier_taxes_id':[[6,0,[TAX_C]]],'product_brand_id':BR[row[ix['Marca']]][0],'standard_price':costo,'list_price':precio,'weight':peso,
           'description_sale':row[ix['Descripción corta']],'catalog_editorial_title':row[ix['Título Web']],
           'catalog_editorial_description_short':'<p>'+'<br>\n'.join(row[ix['Descripción corta']].split('\n'))+'</p>','catalog_editorial_description_long':row[ix['Descripción larga web (HTML)']],
           'catalog_editorial_marca_ids':[[6,0,[BR[row[ix['Marca']]][1]]]],'catalog_editorial_categoria_ids':[[6,0,[TERM_CATEG]]],'catalog_editorial_etiqueta_ids':[[6,0,TERM_ETIQ]]}
        print(ref,v['name'][:70],'| costo',costo,'| precio',precio)
        if not aplica: continue
        tid=call('product.template','create',{'vals_list':[v]})[0]; bk[ref]=tid
        galeria(tid,ref,v,row,ix,ent)
        if publicar:
            for intento in range(40):
                try: print('  action_woo_publish ->',call('product.template','action_woo_publish',{'ids':[tid]})); break
                except RuntimeError as ex:
                    if 'SKU' not in str(ex): raise
                    nuevo=siguiente(); call('product.template','write',{'ids':[tid],'vals':{'default_code':nuevo}}); print('  SKU',ref,'ya ocupado en la tienda ->',nuevo); bk[ref]=tid; ref=nuevo; mapa[v['default_code']]=nuevo
    if mapa: json.dump(mapa,open('mapa_sku.json','a'));print('SKU cambiados:',mapa)
    if aplica and bk: json.dump(bk,open(f'backup_qnap_{date.today():%Y%m%d}_{len(bk)}.json','w'),indent=1)
main()
