import os as _os
ROOT=_os.path.normpath(_os.path.join(_os.path.dirname(_os.path.abspath(__file__)),'..'))
INDEX_URL='file://'+_os.path.join(ROOT,'index.html')
import sys,json,asyncio
from playwright.sync_api import sync_playwright
out=sys.argv[1]; js=sys.argv[2] if len(sys.argv)>2 else ''; samples=int(sys.argv[3]) if len(sys.argv)>3 else 24
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--use-angle=swiftshader','--use-gl=angle','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--enable-webgl'])
    pg=b.new_page(viewport={'width':1100,'height':640})
    logs=[]
    pg.on('console',lambda m:logs.append(m.text[:300]))
    pg.on('pageerror',lambda e:logs.append('ERR '+str(e)[:300]))
    pg.goto(INDEX_URL)
    try:
        pg.wait_for_function('window.__lettered && !window.__lettered.busy',timeout=40000)
    except Exception as e:
        print('TIMEOUT',logs, pg.evaluate('document.getElementById("err").textContent'), pg.evaluate('!!window.__lettered')); pg.screenshot(path=out); sys.exit(1)
    if js: pg.evaluate(js); pg.wait_for_timeout(500); pg.wait_for_function('!window.__lettered.busy',timeout=120000)
    pg.wait_for_function(f'window.__lettered.count>={samples}',timeout=600000)
    pg.screenshot(path=out)
    print('\n'.join(logs[:15]))
    b.close()
