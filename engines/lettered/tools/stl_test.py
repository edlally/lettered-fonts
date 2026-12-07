import os as _os
ROOT=_os.path.normpath(_os.path.join(_os.path.dirname(_os.path.abspath(__file__)),'..'))
INDEX_URL='file://'+_os.path.join(ROOT,'index.html')
import sys,time,struct,numpy as np
from playwright.sync_api import sync_playwright
txt=sys.argv[1] if len(sys.argv)>1 else 'FOREVER'
q=sys.argv[2] if len(sys.argv)>2 else '0.12'
out=sys.argv[3] if len(sys.argv)>3 else 'ring.stl'
extra=sys.argv[4] if len(sys.argv)>4 else ''
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--use-angle=swiftshader','--use-gl=angle','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--enable-webgl'])
    ctx=b.new_context(viewport={'width':1100,'height':700},accept_downloads=True)
    pg=ctx.new_page();logs=[];pg.on('pageerror',lambda e:logs.append('ERR '+str(e)[:300]))
    pg.goto(INDEX_URL)
    pg.wait_for_function('window.__lettered && !window.__lettered.busy',timeout=90000)
    pg.evaluate('''async(a)=>{const L=window.__lettered;L.st.text=a[0];if(a[1])eval(a[1]);await L.rebuild();}''',[txt,extra])
    t0=time.time()
    with pg.expect_download(timeout=280000) as dl:
        stats=pg.evaluate('window.__lettered.exportSTL(%s)'%q) if False else None
        pg.evaluate('window.__stlp=window.__lettered.exportSTL(%s)'%q)
    d=dl.value; d.save_as(out)
    stats=pg.evaluate('window.__stlp'); 
    print('export s',round(time.time()-t0,1),stats,logs)
    b.close()
# independent validation with numpy
raw=open(out,'rb').read(); n=struct.unpack('<I',raw[80:84])[0]
a=np.frombuffer(raw[84:],dtype=np.dtype([('n','<3f4'),('v','<9f4'),('a','<u2')]),count=n)
V=a['v'].reshape(-1,3,3).astype(np.float64)
key=(V.reshape(-1,3).astype(np.float32)+np.float32(0)).view(np.int32).astype(np.int64)
u,inv=np.unique(key,axis=0,return_inverse=True); inv=inv.reshape(-1,3)
print('tris',n,'verts',len(u))
e=np.concatenate([inv[:,[0,1]],inv[:,[1,2]],inv[:,[2,0]]]); 
und=np.sort(e,axis=1); ids=und[:,0]*len(u)+und[:,1]
uu,cnt=np.unique(ids,return_counts=True)
print('edges',len(uu),'count!=2:',(cnt!=2).sum())
# directed consistency: each undirected edge should appear once in each direction
dids=e[:,0]*len(u)+e[:,1]; rev=e[:,1]*len(u)+e[:,0]
s=set(dids.tolist()); bad=sum(1 for r in rev.tolist() if r not in s)
print('edges lacking opposite-direction twin:',bad)
vol=np.einsum('ij,ij->i',V[:,0],np.cross(V[:,1],V[:,2])).sum()/6
print('volume mm3',round(vol,2),'bbox',V.reshape(-1,3).min(0).round(2),V.reshape(-1,3).max(0).round(2))
# shells
import scipy.sparse as sp, scipy.sparse.csgraph as cg
m=len(u); A=sp.coo_matrix((np.ones(len(e)),(e[:,0],e[:,1])),shape=(m,m))
print('components',cg.connected_components(A,directed=False)[0])
# degenerate tris
areas=np.linalg.norm(np.cross(V[:,1]-V[:,0],V[:,2]-V[:,0]),axis=1)/2
print('min tri area',areas.min(),'n<1e-6',(areas<1e-6).sum())
