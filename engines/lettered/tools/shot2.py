import os as _os
ROOT=_os.path.normpath(_os.path.join(_os.path.dirname(_os.path.abspath(__file__)),'..'))
INDEX_URL='file://'+_os.path.join(ROOT,'index.html')
import sys,json
from playwright.sync_api import sync_playwright
out=sys.argv[1]; js=sys.argv[2]; frames=int(sys.argv[3]) if len(sys.argv)>3 else 3
W=int(sys.argv[4]) if len(sys.argv)>4 else 960; H=int(sys.argv[5]) if len(sys.argv)>5 else 600
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--use-angle=swiftshader','--use-gl=angle','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--enable-webgl'])
    pg=b.new_page(viewport={'width':W,'height':H})
    logs=[]
    pg.on('console',lambda m:logs.append(m.text[:600]))
    pg.on('pageerror',lambda e:logs.append('ERR '+str(e)[:600]))
    pg.goto(INDEX_URL)
    try:
        pg.wait_for_function('window.__lettered && !window.__lettered.busy',timeout=60000)
    except Exception as e:
        print('TIMEOUT',[l for l in logs if 'GL Driver' not in l][:8], pg.evaluate('document.getElementById("err").textContent')); pg.screenshot(path=out); b.close(); sys.exit(1)
    pg.evaluate(js)
    f0=pg.evaluate('window.__lettered.fc')
    try:
        pg.wait_for_function(f'window.__lettered.fc>={f0+frames}',timeout=300000)
    except Exception as e:
        print('FRAME TIMEOUT'); 
    pg.screenshot(path=out)
    print('\n'.join([l for l in logs if 'GL Driver' not in l][:12]))
    b.close()
