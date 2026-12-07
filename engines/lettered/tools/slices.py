import os as _os
ROOT=_os.path.normpath(_os.path.join(_os.path.dirname(_os.path.abspath(__file__)),'..'))
INDEX_URL='file://'+_os.path.join(ROOT,'index.html')
import sys,numpy as np
from playwright.sync_api import sync_playwright
from PIL import Image, ImageDraw
txt=sys.argv[1] if len(sys.argv)>1 else 'FOREVER'; out=sys.argv[2] if len(sys.argv)>2 else 'slices.png'; extra=sys.argv[3] if len(sys.argv)>3 else ''
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--use-angle=swiftshader','--use-gl=angle','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--enable-webgl'])
    pg=b.new_page(viewport={'width':1100,'height':700}); logs=[];pg.on('pageerror',lambda e:logs.append(str(e)[:300]))
    pg.goto(INDEX_URL); pg.wait_for_function('window.__lettered && !window.__lettered.busy',timeout=90000)
    r=pg.evaluate('''async(a)=>{const L=window.__lettered;L.st.text=a[0];if(a[1])eval(a[1]);await L.rebuild();
      const R=L.ring,S=L.makeSDF(R),th=L.st.thick,Cm=2*Math.PI*R.rmid,NX=Math.round(Cm/0.1),NY=Math.round(R.Hs/0.1),res=[];
      const radii=[R.rin+th-0.08,R.rin+th-0.3,R.rin+th-0.55];
      for(const rr of radii){const arr=new Uint8Array(NX*NY);for(let j=0;j<NY;j++){const y=R.Hs/2-(j+0.5)*R.Hs/NY;for(let i=0;i<NX;i++){const ang=(i+0.5)/NX*2*Math.PI-Math.PI;arr[j*NX+i]=S.sdfAt(rr*Math.sin(ang),y,rr*Math.cos(ang))<0?255:0;}}res.push(Array.from(arr));}
      return {NX,NY,radii,res,th,rin:R.rin,bars:R.joints.filter(j=>j.bar).length,weak:R.joints.filter(j=>j.weak).length,bt:L.makeSDF(R).bt}}''',[txt,extra])
    NX,NY=r['NX'],r['NY']
    ims=[Image.fromarray(np.array(a,dtype=np.uint8).reshape(NY,NX)) for a in r['res']]
    W=NX; canvas=Image.new('L',(W,NY*3+8),90)
    for k,im in enumerate(ims): canvas.paste(im,(0,k*(NY+4)))
    canvas.save(out); print({k:r[k] for k in ['radii','th','rin','bars','weak','bt']},logs)
    b.close()
