"""Copia entradas del blog de tecnosmart.com.ec (feed) a servidores.ec, subiendo imágenes."""
import re,json,subprocess,html,xml.etree.ElementTree as ET,email.utils,datetime,os,sys
S='/tmp/claude-0/s/749394754547/scratchpad/r2/blog/'
H='https://servidores.ec/wp-json/wp/v2/'
SKIP=('Resultado de Pago','Catálogo de PCs')
def curl(a,inp=None):return subprocess.run(['curl','-s','-m','120']+a,capture_output=True,input=inp).stdout
def post(p,b):return json.loads(curl(['-X','POST','-H','Content-Type: application/json','-d',json.dumps(b),H+p]))
def upload(url,cache={}):
    if url in cache:return cache[url]
    raw=curl([url]);ext=(os.path.splitext(url.split('?')[0])[1] or '.jpg')[:5]
    ct={'.png':'image/png','.webp':'image/webp','.gif':'image/gif'}.get(ext.lower(),'image/jpeg')
    nm='blog-'+re.sub(r'[^a-z0-9.-]','-',os.path.basename(url.split('?')[0]).lower())
    r=json.loads(curl(['-X','POST','-H','Content-Type: '+ct,'-H',f'Content-Disposition: attachment; filename="{nm}"','--data-binary','@-',H+'media'],raw))
    cache[url]=(r.get('id'),r.get('source_url'));return cache[url]
def terms(kind,names):
    ids=[]
    for n in names:
        n=html.unescape(n)
        r=post(kind,{'name':n})
        if r.get('id'):ids.append(r['id'])
        elif r.get('data',{}).get('term_id'):ids.append(r['data']['term_id'])
    return ids
ns={'c':'http://purl.org/rss/1.0/modules/content/'}
items=[]
for f in ('f.xml','f2.xml'):
    items+=list(ET.parse(S+f).getroot().iter('item'))
mapa={}
for it in items:
    t=it.find('title').text
    if t.startswith(SKIP):print('omitido',t);continue
    link=it.find('link').text;body=it.find('c:encoded',ns).text or ''
    for u in set(re.findall(r'<img[^>]+src="([^"]+)"',body)):
        i,new=upload(u)
        if new:body=body.replace(u,new)
    body=re.sub(r'\s(srcset|sizes)="[^"]*"','',body)
    og=re.search(r'property="og:image" content="([^"]+)"',curl([link]).decode('utf8','ignore'))
    fid=upload(og.group(1))[0] if og else None
    cats=[c.text for c in it.findall('category')]
    d=email.utils.parsedate_to_datetime(it.find('pubDate').text).replace(tzinfo=None).isoformat()
    cat=[c for c in cats][:1];tags=cats[1:]
    b={'title':html.unescape(t),'content':body,'status':'publish','date':d,'slug':link.rstrip('/').split('/')[-1],
       'categories':terms('categories',cat),'tags':terms('tags',tags)}
    if fid:b['featured_media']=fid
    r=post('posts',b);mapa[link]=r.get('id');print(r.get('id'),r.get('link'),r.get('message',''),flush=True)
json.dump(mapa,open('mapa_blog.json','w'))
