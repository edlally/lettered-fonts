import os as _os
ROOT=_os.path.normpath(_os.path.join(_os.path.dirname(_os.path.abspath(__file__)),'..'))
INDEX_URL='file://'+_os.path.join(ROOT,'index.html')
import sys
from playwright.sync_api import sync_playwright
out=sys.argv[1]; js=sys.argv[2]; spp=int(sys.argv[3]); W=int(sys.argv[4]); H=int(sys.argv[5])
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--use-angle=swiftshader','--use-gl=angle','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--enable-webgl'])
    pg=b.new_page(viewport={'width':W,'height':H})
    logs=[]
    pg.on('console',lambda m:logs.append(m.text[:400]))
    pg.on('pageerror',lambda e:logs.append('ERR '+str(e)[:400]))
    pg.goto(INDEX_URL)
    pg.wait_for_function('window.__lettered && !window.__lettered.busy',timeout=90000)
    if js and js!='0': pg.evaluate(js)
    pg.wait_for_function(f'window.__lettered.count>={spp}',timeout=900000)
    pg.screenshot(path=out)
    print('\n'.join([l for l in logs if 'GL Driver' not in l][:12]))
    b.close()
