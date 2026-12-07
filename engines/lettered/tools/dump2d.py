import os as _os
ROOT=_os.path.normpath(_os.path.join(_os.path.dirname(_os.path.abspath(__file__)),'..'))
INDEX_URL='file://'+_os.path.join(ROOT,'index.html')
import sys,json,numpy as np
from playwright.sync_api import sync_playwright
from PIL import Image
txt=sys.argv[1] if len(sys.argv)>1 else 'FOREVER'
out=sys.argv[2] if len(sys.argv)>2 else 'map2d.png'
js=sys.argv[3] if len(sys.argv)>3 else ''
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--use-angle=swiftshader','--use-gl=angle','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--enable-webgl'])
    pg=b.new_page(viewport={'width':1100,'height':700})
    logs=[];pg.on('pageerror',lambda e:logs.append('ERR '+str(e)[:300]))
    pg.goto(INDEX_URL)
    pg.wait_for_function('window.__lettered && !window.__lettered.busy',timeout=90000)
    r=pg.evaluate('''async(args)=>{const L=window.__lettered;const [txt,extra]=args;
      L.st.text=txt;if(extra)eval(extra);
      await L.rebuild();
      for(let i=0;i<200&&(L.fem.busy||!L.fem.res||L.fem.res.R!==L.ring||!L.ring.utilField);i++)await new Promise(r=>setTimeout(r,400));
      const R=L.ring,g=R.utilGrid;
      return {nx:g.nx,nz:g.nz,u:Array.from(R.utilField),te:Array.from(g.te),joints:R.joints.map(j=>({a:j.a,b:j.b,x:j.x,weak:j.weak,bar:j.bar,contactMM:j.contactMM,util:j.util})),W:R.W,H:R.H,ppm:R.ppm,an:R.analysis}}''',[txt,js])
    nx,nz=r['nx'],r['nz']
    u=np.array(r['u'],dtype=np.float32).reshape(nz,nx); te=np.array(r['te'],dtype=np.float32).reshape(nz,nx)
    def col(v):
        stops=[(0,(15,36,115)),(.2,(18,128,204)),(.4,(36,184,107)),(.6,(237,219,46)),(.8,(245,122,26)),(1.0,(204,20,26)),(1.3,(115,18,102))]
        v=np.clip(v,0,1.3); out=np.zeros(v.shape+(3,))
        for (a,ca),(b,cb) in zip(stops[:-1],stops[1:]):
            m=(v>=a)&(v<=b); t=((v-a)/(b-a))[m]; 
            for c in range(3): out[...,c][m]=ca[c]+(cb[c]-ca[c])*t
        return out
    img=col(u); img[te<=0]=(30,28,26)
    S=4
    im=Image.fromarray(img.astype(np.uint8)).resize((nx*S//2*1,nz*S//2*1),Image.NEAREST)
    im.save(out)
    for j in r['joints']: print(j['a']+j['b'],'weak' if j['weak'] else 'ok','contact',round(j['contactMM'],2),'util',round(j['util'],2),'bar' if j['bar'] else '')
    print(r['an'],logs)
    b.close()
