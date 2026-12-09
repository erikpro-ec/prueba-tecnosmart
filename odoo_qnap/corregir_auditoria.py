"""Corrige 3 fichas QNAP (y sus hermanas con el mismo texto) según auditoría contra qnap.com. Odoo + Woo tecnosmart + servidores.ec."""
import sys,re,json,html,subprocess
sys.path.insert(0,'/tmp/claude-0/s/749394754547/scratchpad')
from od import call
AP='--aplica' in sys.argv
NOTA={ # ref -> (reemplazos de <li>, líneas de la descripción corta, notas)
 'h1277':dict(refs=['SRV0136'],
  li={'Capacidad:':'Capacidad: 12 bahías SATA de 2,5" exclusivas para SSD (no admite discos duros de 3,5").',
      'Ranuras M.2:':'Ranuras M.2: opcional mediante adaptadores PCIe (compatible con SSD NVMe PCIe Gen 3 y Gen 4).',
      'Ranuras PCIe:':'Ranuras PCIe: 3. Ranura 1: Gen 4 x4. Ranura 2: Gen 4 x8 (o Gen 4 x4 si la ranura 1 está en uso). Ranura 3: Gen 4 x8.'},
  corta={'12 bahías SATA 2.5"':'12 bahías SATA 2.5" (solo SSD, no admite discos de 3.5")','CPU AMD 8 núcleos':'CPU AMD Ryzen 7 serie 9000, 8 núcleos','Memoria RAM de 32 GB':'Memoria RAM de 32 GB DDR5 ECC (hasta 192 GB)','Red: 2x 2.5GbE, 2x 10GbE':'Red: 2x 10GbE (10GBASE-T) + 2x 2.5GbE','Factor de forma: Torre':'Sin ranuras M.2 integradas (opcional con adaptador PCIe)\nFactor de forma: Torre'},
  notas=['Es un NAS all-flash: las 12 bahías admiten únicamente SSD SATA de 2,5". No acepta discos duros de 3,5".','No incluye ranuras M.2 integradas; se pueden agregar mediante adaptadores PCIe opcionales.','Incluye 2 puertos 10GBASE-T y 2 puertos 2,5GbE de fábrica. Memoria DDR5 ECC UDIMM, ampliable hasta 192 GB.']),
 'h874':dict(refs=['SRV0133','SRV0135'],
  li={'Ranuras PCIe:':'Ranuras PCIe: 2. Ranura 1: PCIe Gen 4 x16. Ranura 2: PCIe Gen 4 x4, con la tarjeta Thunderbolt 4 preinstalada.',
      'Thunderbolt:':'Thunderbolt: 2 puertos Thunderbolt 4. Solo admite conexiones a equipos Windows y Mac y dispositivos de almacenamiento USB; no admite almacenamiento externo Thunderbolt de terceros.'},
  corta={'Red: 2x 2.5GbE':'Red: 2x 2.5GbE (10GbE/25GbE opcional con tarjeta PCIe)'},
  memo=True,
  notas=['Usa memoria SODIMM DDR4 sin ECC, con un máximo de 64 GB (2 x 32 GB).','No incluye puertos 10GbE integrados: tiene 2 puertos 2,5GbE; 10GbE o 25GbE requieren una tarjeta PCIe.','Trae 2 puertos Thunderbolt 4 en una tarjeta preinstalada. No son compatibles con almacenamiento externo Thunderbolt de terceros.']),
 'h1688':dict(refs=['SRV0138','SRV0140'],
  li={'Capacidad:':'Capacidad: 16 bahías SATA: 12 de 3,5" (aceptan discos de 3,5" o 2,5") y 4 de 2,5" exclusivas para SSD, más 2 ranuras M.2 para caché o almacenamiento rápido.',
      'Ranuras de memoria:':'Ranuras de memoria: 4 x DDR4 UDIMM. En configuraciones de doble DIMM use un par de módulos DDR4 idénticos.',
      'Ranuras PCIe:':'Ranuras PCIe: 3. Ranura 1: PCIe Gen 3 x8 (con adaptador de red 10GbE de 2 puertos preinstalado). Ranura 2: PCIe Gen 3 x4. Ranura 3: PCIe Gen 3 x4.',
      'Thunderbolt:':'Thunderbolt: opcional mediante el adaptador PCIe Thunderbolt 3 de 2 puertos QXP-T32P (no incluido). Solo admite conexiones a equipos Windows y Mac y dispositivos USB; no admite almacenamiento externo Thunderbolt de terceros.'},
  corta={'16 bahías SATA 3.5/2.5"':'16 bahías SATA: 12 de 3.5" + 4 de 2.5" (solo SSD)','Memoria RAM de 32 GB':'Memoria RAM de 32 GB ECC UDIMM DDR4 (hasta 128 GB)','Factor de forma: Torre':'Thunderbolt 3 opcional (adaptador QXP-T32P)\nFactor de forma: Torre'},
  notas=['Las 16 bahías se dividen en 12 de 3,5" SATA y 4 de 2,5" exclusivas para SSD.','Thunderbolt 3 es opcional mediante la tarjeta PCIe QXP-T32P; no viene de fábrica.','QNAP lo clasifica como producto Legacy. Las unidades fabricadas desde el 1 de enero de 2021 ya no incluyen puertos de audio.'])}
def fix_long(l,c):
    for pre,new in c['li'].items():
        l,n=re.subn(r'<li>'+re.escape(pre)+r'.*?</li>','<li>'+html.escape(new,quote=False)+'</li>',l,flags=re.S)
    if c.get('memo'): l=l.replace('Memoria del sistema: 32 GB SODIMM DDR4','Memoria del sistema: 32 GB SODIMM DDR4 (sin ECC, máx. 64 GB)')
    nota='<h4>A tener en cuenta</h4><ul>'+''.join(f'<li>{html.escape(x,quote=False)}</li>' for x in c['notas'])+'</ul>'
    if 'A tener en cuenta' not in l: l=l.replace('<h4>Garantía y servicio</h4>',nota+'<h4>Garantía y servicio</h4>')
    return l
def fix_short(s,c):
    out=[]
    for ln in s.split('\n'):
        out+=c['corta'].get(ln,ln).split('\n')
    return '\n'.join(out)
W='https://servidores.ec/wp-json/wc/v3/'
def wp(m,u,b=None):
    a=['curl','-s','-m','60','-X',m,u,'-H','Content-Type: application/json']+(['--data-binary',json.dumps(b)] if b else [])
    return json.loads(subprocess.run(a,capture_output=True,text=True).stdout)
for k,c in NOTA.items():
    for ref in c['refs']:
        t=call('product.template','search_read',{'domain':[('default_code','=',ref)],'fields':['id','catalog_editorial_description_long','description_sale']})[0]
        L=fix_long(t['catalog_editorial_description_long'],c);S=fix_short(t['description_sale'],c)
        print(ref,'cambios largo:',L!=t['catalog_editorial_description_long'],'corta:',S!=t['description_sale'])
        if not AP: continue
        call('product.template','write',{'ids':[t['id']],'vals':{'catalog_editorial_description_long':L,'description_sale':S,'catalog_editorial_description_short':'<p>'+'<br>\n'.join(map(html.escape,S.split('\n')[1:]))+'</p>'}})
        call('product.template','action_woo_publish',{'ids':[t['id']]})
        d=wp('GET',W+f'products?sku={ref}&status=any&_fields=id')
        if d: print('  servidores.ec',wp('PUT',W+f"products/{d[0]['id']}",{'description':L,'short_description':'<p>'+'<br>\n'.join(map(html.escape,S.split('\n')[1:]))+'</p>'}).get('id'))
