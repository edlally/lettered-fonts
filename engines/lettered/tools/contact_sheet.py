# Contact sheet of studio frames: argv = out.png, spec JSON [[js, frames], ...] (negative frames = wait for that many PT samples), W, H, frames, pre-js, cols
import os as _os
ROOT=_os.path.normpath(_os.path.join(_os.path.dirname(_os.path.abspath(__file__)),'..'))
INDEX_URL='file://'+_os.path.join(ROOT,'index.html')
import sys,json
from playwright.sync_api import sync_playwright
from PIL import Image
out=sys.argv[1]; spec=json.loads(sys.argv[2]); W=int(sys.argv[3]) if len(sys.argv)>3 else 1100; H=int(sys.argv[4]) if len(sys.argv)>4 else 700
frames=int(sys.argv[5]) if len(sys.argv)>5 else 4
pre=sys.argv[6] if len(sys.argv)>6 else ''
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--use-angle=swiftshader','--use-gl=angle','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--enable-webgl'])
    pg=b.new_page(viewport={'width':W,'height':H})
    logs=[]
    pg.on('console',lambda m:logs.append(m.text[:500]))
    pg.on('pageerror',lambda e:logs.append('ERR '+str(e)[:500]))
    pg.goto(INDEX_URL)
    pg.wait_for_function('window.__lettered && !window.__lettered.busy',timeout=90000)
    if pre: pg.evaluate(pre)
    box=pg.evaluate('(()=>{const r=document.getElementById("gl").getBoundingClientRect();return [r.x,r.y,r.width,r.height]})()')
    imgs=[]
    for i,(js,fr) in enumerate(spec):
        pg.evaluate(js)
        f0=pg.evaluate('window.__lettered.fc')
        pg.wait_for_function(f'window.__lettered.count>={-fr}' if (fr or 0)<0 else f'window.__lettered.fc>={f0+(fr or frames)}',timeout=900000)
        pg.screenshot(path=f'/tmp/cs_{i}.png',clip={'x':box[0],'y':box[1],'width':box[2],'height':box[3]})
        imgs.append(Image.open(f'/tmp/cs_{i}.png').copy())
    print('\n'.join([l for l in logs if 'GL Driver' not in l][:12]))
    b.close()
cols=int(sys.argv[7]) if len(sys.argv)>7 else 2
w,h=imgs[0].size; rows=(len(imgs)+cols-1)//cols
sheet=Image.new('RGB',(w*cols,h*rows))
for i,im in enumerate(imgs): sheet.paste(im,((i%cols)*w,(i//cols)*h))
sheet.save(out)
print(sheet.size)
