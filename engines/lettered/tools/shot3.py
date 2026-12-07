import os as _os
ROOT=_os.path.normpath(_os.path.join(_os.path.dirname(_os.path.abspath(__file__)),'..'))
INDEX_URL='file://'+_os.path.join(ROOT,'index.html')
import sys
from playwright.sync_api import sync_playwright
out=sys.argv[1]; js=sys.argv[2]; samples=int(sys.argv[3])
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--use-angle=swiftshader','--use-gl=angle','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
    pg=b.new_page(viewport={'width':1200,'height':700})
    pg.goto(INDEX_URL)
    pg.wait_for_function('window.__lettered && !window.__lettered.busy',timeout=60000)
    pg.evaluate(js)
    pg.wait_for_function(f'window.__lettered.count>={samples}',timeout=300000)
    pg.wait_for_timeout(300)
    pg.screenshot(path=out); b.close()
