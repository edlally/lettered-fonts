import os as _os
ROOT=_os.path.normpath(_os.path.join(_os.path.dirname(_os.path.abspath(__file__)),'..'))
INDEX_URL='file://'+_os.path.join(ROOT,'index.html')
import sys,json
from playwright.sync_api import sync_playwright
js=sys.argv[1] if len(sys.argv)>1 else '0'
out=sys.argv[2] if len(sys.argv)>2 else 't_struct.png'
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--use-angle=swiftshader','--use-gl=angle','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--enable-webgl'])
    pg=b.new_page(viewport={'width':1100,'height':700})
    logs=[]
    pg.on('console',lambda m:logs.append(m.text[:500]))
    pg.on('pageerror',lambda e:logs.append('ERR '+str(e)[:500]))
    pg.goto(INDEX_URL)
    pg.wait_for_function('window.__lettered && !window.__lettered.busy',timeout=90000)
    if js!='0': print(pg.evaluate(js))
    pg.wait_for_timeout(1500)
    pg.screenshot(path=out)
    print('\n'.join([l for l in logs if 'GL Driver' not in l][:15]))
    b.close()
