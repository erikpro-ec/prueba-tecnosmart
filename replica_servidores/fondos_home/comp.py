from PIL import Image,ImageFilter,ImageDraw
import numpy as np
def cut(f,size):
    im=Image.open(f).convert('RGB');im.thumbnail((size,size),Image.LANCZOS);a=np.asarray(im)
    m=Image.fromarray(((a.min(axis=2)>232)*255).astype('uint8'),'L').copy()
    for pt in [(0,0),(m.width-1,0),(0,m.height-1),(m.width-1,m.height-1),(m.width//2,0),(m.width//2,m.height-1),(0,m.height//2),(m.width-1,m.height//2)]:
        if m.getpixel(pt)==255:ImageDraw.floodfill(m,pt,128)
    bg=(np.asarray(m)==128)
    al=Image.fromarray(((~bg)*255).astype('uint8')).filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(1.2))
    o=im.convert('RGBA');o.putalpha(al);return o.crop(o.split()[3].getbbox())
def bgimg(w,h):
    y=np.linspace(0,1,h)[:,None];x=np.linspace(0,1,w)[None,:]
    c1=np.array([6,26,50]);c2=np.array([10,60,90]);t=np.clip(0.55*x+0.45*(1-y),0,1)[...,None]
    im=Image.fromarray((c1*(1-t)+c2*t).astype('uint8'),'RGB').convert('RGBA');d=ImageDraw.Draw(im,'RGBA');st=max(w//14,40)
    for gx in range(0,w,st):d.line([(gx,0),(gx,h)],fill=(0,180,216,22),width=1)
    for gy in range(0,h,st):d.line([(0,gy),(w,gy)],fill=(0,180,216,22),width=1)
    glow=Image.new('RGBA',(w,h),(0,0,0,0));g=ImageDraw.Draw(glow);r=int(min(w,h)*0.38)
    g.ellipse([w*0.55-r,h*0.62-r,w*0.55+r,h*0.62+r],fill=(0,180,216,70));im.alpha_composite(glow.filter(ImageFilter.GaussianBlur(r*0.45)));return im
def place(im,prod,cx,cy,scale):
    w=int(im.width*scale);p=prod.resize((w,int(prod.height*w/prod.width)),Image.LANCZOS)
    s=Image.new('RGBA',p.size,(0,0,0,170));s.putalpha(p.split()[3].point(lambda v:int(v*0.6)));sh=Image.new('RGBA',im.size,(0,0,0,0))
    sh.paste(s,(int(cx-w/2+10),int(cy-p.height/2+22)),s);im.alpha_composite(sh.filter(ImageFilter.GaussianBlur(14)));im.alpha_composite(p,(int(cx-w/2),int(cy-p.height/2)))
P={k:cut(f'{k}.jpg',900) for k in('nas1','nas2','ssd','syn','router','nvme')}
out={}
a=bgimg(1200,1200);place(a,P['nas1'],820,800,0.62);place(a,P['ssd'],330,1010,0.30);out['bg_nuevos']=a
b=bgimg(900,1400);place(b,P['ssd'],450,1000,0.80);place(b,P['nvme'],300,1250,0.45);out['bg_ofertas']=b
c=bgimg(800,800);place(c,P['nas2'],400,560,0.80);out['bg_ia']=c
d=bgimg(800,800);place(d,P['syn'],400,540,0.78);out['bg_servidores']=d
e=bgimg(800,1100);place(e,P['ssd'],400,780,0.85);out['bg_destacados']=e
f=bgimg(800,1100);place(f,P['nas1'],400,800,0.9);out['bg_nuevos2']=f
for k,v in out.items():v.convert('RGB').save(k+'.jpg',quality=90)
sheet=Image.new('RGB',(1800,500),(255,255,255));x=0
for k,v in out.items():
    t=v.convert('RGB');t.thumbnail((290,480));sheet.paste(t,(x,10));x+=300
sheet.save('sheet.png')
