import os as _os
ROOT=_os.path.normpath(_os.path.join(_os.path.dirname(_os.path.abspath(__file__)),'..'))
INDEX_URL='file://'+_os.path.join(ROOT,'index.html')
import sys,time,struct,json,numpy as np
from playwright.sync_api import sync_playwright
cases=[
 ('LOVE repeat','LOVE',"L.st.repeat=true",'0.12'),
 ('BEST FRIEND','BEST FRIEND',"",'0.12'),
 ('MR & MRS narrow band','MR & MRS',"L.st.shank=20",'0.12'),
 ('67 size4','67',"L.st.us=4;L.st.width=5",'0.12'),
 ('EST 2026 thin','EST 2026',"L.st.thick=1.2",'0.12'),
 ('A single','A',"",'0.12'),
]
import scipy.sparse as sp, scipy.sparse.csgraph as cg
def validate(path):
    raw=open(path,'rb').read(); n=struct.unpack('<I',raw[80:84])[0]
    a=np.frombuffer(raw[84:],dtype=np.dtype([('n','<3f4'),('v','<9f4'),('a','<u2')]),count=n)
    V=a['v'].reshape(-1,3,3).astype(np.float64)
    key=(V.reshape(-1,3).astype(np.float32)+np.float32(0)).view(np.int32).astype(np.int64)
    u,inv=np.unique(key,axis=0,return_inverse=True); inv=inv.reshape(-1,3)
    e=np.concatenate([inv[:,[0,1]],inv[:,[1,2]],inv[:,[2,0]]]); m=len(u)
    und=np.sort(e,axis=1); uu,cnt=np.unique(und[:,0]*m+und[:,1],return_counts=True)
    d=set((e[:,0]*m+e[:,1]).tolist()); bad=sum(1 for r in (e[:,1]*m+e[:,0]).tolist() if r not in d)
    vol=np.einsum('ij,ij->i',V[:,0],np.cross(V[:,1],V[:,2])).sum()/6
    comp=cg.connected_components(sp.coo_matrix((np.ones(len(e)),(e[:,0],e[:,1])),shape=(m,m)),directed=False)[0]
    ar=np.linalg.norm(np.cross(V[:,1]-V[:,0],V[:,2]-V[:,0]),axis=1)/2
    chi=m-len(uu)+n
    return dict(tris=n,badEdges=int((cnt!=2).sum()),noTwin=bad,vol=round(vol,1),comps=int(comp),zeroArea=int((ar<1e-9).sum()),genus=(2-chi)/2*1.0/ max(1,comp) if comp else None)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--use-angle=swiftshader','--use-gl=angle','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--enable-webgl'])
    ctx=b.new_context(viewport={'width':1100,'height':700},accept_downloads=True)
    pg=ctx.new_page();logs=[];pg.on('pageerror',lambda e:logs.append('ERR '+str(e)[:300]))
    pg.goto(INDEX_URL); pg.wait_for_function('window.__lettered && !window.__lettered.busy',timeout=90000)
    for name,txt,extra,q in cases:
        t0=time.time()
        pg.evaluate('''async(a)=>{const L=window.__lettered;L.st.repeat=false;L.st.font='archivo';L.st.us=7;L.st.width=7;L.st.thick=1.8;
          L.st.text=a[0];eval(a[1]);await L.rebuild();
          for(let i=0;i<150&&(L.fem.busy||!L.fem.res||L.fem.res.R!==L.ring);i++)await new Promise(r=>setTimeout(r,300));}''',[txt,extra])
        info=pg.evaluate('''(()=>{const L=window.__lettered,R=L.ring;return JSON.stringify({j:R.joints.length,weak:R.joints.filter(j=>j.weak).length,bars:R.joints.filter(j=>j.bar).length,comp:R.nComp,an:R.analysis&&{pk:+R.analysis.peakU.toFixed(2),broken:R.analysis.broken},it:L.fem.res&&L.fem.res.iters})})()''')
        with pg.expect_download(timeout=280000) as dl:
            pg.evaluate('window.__stlp=window.__lettered.exportSTL(%s)'%q)
        f='m_%s.stl'%name.split()[0].replace('&','and'); dl.value.save_as(f)
        s=pg.evaluate('window.__stlp')
        print(name,info,'| internal ok',s and s['ok'],'| ext',validate(f),'| %.0fs'%(time.time()-t0),flush=True)
    print(logs); b.close()
