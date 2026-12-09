"""Marca de agua en imágenes de producto de servidores.ec (sube copias 'wm-*', respalda ids originales)."""
import sys,json,subprocess,io,os,concurrent.futures as cf
from PIL import Image,ImageEnhance
H='https://servidores.ec/wp-json/'
LOGO=Image.open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'marca_agua_logo.png')).convert('RGBA')
BK=os.path.join(os.path.dirname(os.path.abspath(__file__)),'backup_imagenes_originales.json')
def curl(a,inp=None):return subprocess.run(['curl','-s','-m','120']+a,capture_output=True,input=inp).stdout
def jget(p):return json.loads(curl([H+p]))
def jput(p,b):return json.loads(curl(['-X','PUT','-H','Content-Type: application/json','-d',json.dumps(b),H+p]))
def marca(raw):
    im=Image.open(io.BytesIO(raw));im=im.convert('RGBA') if im.mode in('RGBA','LA','P') else im.convert('RGB')
    if im.mode=='RGBA':
        bg=Image.new('RGB',im.size,(255,255,255));bg.paste(im,mask=im.split()[3]);im=bg
    w,h=im.size;lw=max(int(w*0.30),90);lh=int(LOGO.height*lw/LOGO.width)
    lg=LOGO.resize((lw,lh),Image.LANCZOS);a=lg.split()[3].point(lambda v:int(v*0.45));lg.putalpha(a)
    m=int(w*0.03);base=im.convert('RGBA');base.alpha_composite(lg,(w-lw-m,h-lh-m))
    out=io.BytesIO();base.convert('RGB').save(out,'JPEG',quality=90);return out.getvalue()
def proc(p):
    imgs=p['images']
    if not imgs or all(i['name'].startswith('wm-') for i in imgs):return p['id'],'omitido',None
    nuevos=[];orig=[]
    for k,i in enumerate(imgs):
        if i['name'].startswith('wm-'):nuevos.append({'id':i['id']});continue
        raw=curl([i['src']]);
        try:data=marca(raw)
        except Exception as e:return p['id'],'error img '+str(e)[:60],None
        nm=f"wm-{p['sku'] or p['id']}-{k+1}.jpg".replace(' ','-')
        r=json.loads(curl(['-X','POST','-H','Content-Type: image/jpeg','-H',f'Content-Disposition: attachment; filename="{nm}"','--data-binary','@-',H+'wp/v2/media'],data))
        if 'id' not in r:return p['id'],'error subida '+str(r)[:80],None
        curl(['-X','POST','-H','Content-Type: application/json','-d',json.dumps({'alt_text':i.get('alt') or p['name'][:100]}),H+f"wp/v2/media/{r['id']}"])
        nuevos.append({'id':r['id']});orig.append(i['id'])
    r=jput(f"wc/v3/products/{p['id']}?_fields=id",{'images':nuevos})
    return p['id'],('ok' if r.get('id') else 'error put '+str(r)[:80]),orig
if __name__=='__main__':
    lim=int(sys.argv[1]) if len(sys.argv)>1 else 10**6
    P=[];pg=1
    while True:
        r=jget(f'wc/v3/products?per_page=100&page={pg}&status=publish&_fields=id,sku,name,images')
        P+=r;pg+=1
        if len(r)<100:break
    P=P[:lim];bk=json.load(open(BK)) if os.path.exists(BK) else {}
    res={}
    with cf.ThreadPoolExecutor(4) as ex:
        for pid,st,orig in ex.map(proc,P):
            res[st]=res.get(st,0)+1
            if orig:bk[str(pid)]=orig;json.dump(bk,open(BK,'w'))
            print(pid,st,flush=True)
    print(res)
