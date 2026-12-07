import os as _os
ROOT=_os.path.normpath(_os.path.join(_os.path.dirname(_os.path.abspath(__file__)),'..'))
INDEX_URL='file://'+_os.path.join(ROOT,'index.html')
import sys
from playwright.sync_api import sync_playwright
page,out,txt,mm,az,el,spp,W,H=sys.argv[1],sys.argv[2],sys.argv[3],sys.argv[4],sys.argv[5],sys.argv[6],int(sys.argv[7]),int(sys.argv[8]),int(sys.argv[9])
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--use-angle=swiftshader','--use-gl=angle','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--enable-webgl'])
    pg=b.new_page(viewport={'width':W,'height':H}); logs=[]
    pg.on('pageerror',lambda e:logs.append('ERR '+str(e)[:300]))
    pg.goto('file://'+ROOT+'/'+page)
    pg.wait_for_function('window.__lettered && !window.__lettered.busy',timeout=90000)
    pg.evaluate('t=>window.__lettered.api.set({text:t})',txt); pg.wait_for_timeout(1500)
    pg.wait_for_function('!window.__lettered.busy',timeout=90000)
    pg.evaluate(f'window.__lettered.zoom({mm},{az},{el})')
    pg.wait_for_function(f'window.__lettered.count>={spp}',timeout=900000)
    pg.screenshot(path=out); print(logs); b.close()
