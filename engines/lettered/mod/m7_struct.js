/* =====================================================================================
   Structure: weak-joint detection + inset bars, FEA stress heatmap, watertight STL export
   (shares the IIFE scope of the page: st, RING, METALS, gl, stressTex ...)
   ===================================================================================== */

/* ---------------------------------------------------------------- joints + bars */
function glyphRuns(rec){
  if(rec.runR)return;
  const d=rec.ctx.getImageData(0,0,rec.w,rec.h).data;rec.runR=new Int32Array(rec.h);rec.runL=new Int32Array(rec.h);
  for(let y=0;y<rec.h;y++){const o=y*rec.w*4,r=rec.right[y],l=rec.left[y];if(r<0)continue;
    let n=0;for(let x=r-1;x>=0;x--){if(d[o+x*4+3]>=128)n++;else break;}rec.runR[y]=n;
    n=0;for(let x=l;x<rec.w;x++){if(d[o+x*4+3]>=128)n++;else break;}rec.runL[y]=n;}
}
/* Every neighbouring pair of glyphs is a joint. A joint is "weak" when the two letters only kiss over a short run of rows.
   For each weak joint we look for a band of rows well away from the contact patch (the opposite side on the height axis,
   where there is open space and no material) and bridge it with a thin bar that sinks into both letters. */
/* Bar cross-section: 1 mm along the finger (hbMM) by 1 mm deep (barT(), engine.js; half the letter depth on deep
   letters). Owner, 2026-12-04: "Make bars 1mm by default" (they were at least 1.3 mm). */
function barDims(ppm,capMM){const hbMM=1.0;return {ppm,hbMM,hbPx:Math.max(3,Math.round(hbMM*ppm)),anchPx:0.55*ppm};}
/* the clear space kept between two bars in the same gap or letter space (so they stay two bars, and the slot casts) */
const barClr=d=>Math.max(2,Math.round(0.5*d.ppm));
/* band: in a word with a plain back band, the band as one more piece (same rows as the letters). It is judged like a
   letter: the joints last letter -> band and band -> first letter get the same weak test and automatic bars. Its contact
   can never be longer than the band is wide, so for the band the weak limit is also capped at 0.6 x its width. */
/* sp: the letters' and band's occupancy and open space ({occ, open}, rasterize), so each row of a gap knows whether the
   space between the two pieces is open (joined to the ring's top or bottom edge) or closed (enclosed, e.g. two letters
   touching above and below it): rows.cl[r] = 1 for a closed gap row; rows.nOpen / rows.nClosed count the gap rows.
   In a word that closes the ring (cyc) the joint from the last letter back to the first is jt.closing (every repeat). */
function analyseJoints(g,plan,inst,W,band,sp){
  const out=[];if(plan.mode==='plain'||inst.length<1)return out;
  const m=plan.pieces?plan.pieces.length:0,H=g.Hpx;let pi=-1;
  const ppm=g.ppm,capPx=plan.cap,capMM=capPx/ppm,wrapFirst=()=>Object.assign({},inst[0],{X:inst[0].X+W});
  const pairs=[];for(let i=0;i<inst.length-1;i++)pairs.push([inst[i],inst[i+1]]);
  if(plan.mode==='cyc')pairs.push([inst[inst.length-1],wrapFirst()]);
  if(band&&plan.mode==='shank'){pairs.push([inst[inst.length-1],band]);pairs.push([band,wrapFirst()]);}
  const {hbPx,anchPx}=barDims(ppm,capMM);
  for(const [A,B] of pairs){pi++;
    const isBand=A===band||B===band,weakMM=isBand?Math.min(0.34*capMM,0.6*band.hS/ppm):0.34*capMM;
    glyphRuns(A.rec);glyphRuns(B.rec);
    const h=A.rec.h,xa=new Float32Array(h),xb=new Float32Array(h),ra=new Float32Array(h),rb=new Float32Array(h),ok=new Uint8Array(h);
    for(let r=0;r<h;r++){const la=A.rec.right[r],lb=B.rec.left[r];if(la<0||lb<0)continue;ok[r]=1;
      xa[r]=A.X+la*A.s;xb[r]=B.X+lb*B.s;ra[r]=A.rec.runR[r]*A.s;rb[r]=B.rec.runL[r]*B.s;}
    let cnt=0,sum=0,xs=0,minGap=1e9;
    for(let r=0;r<h;r++)if(ok[r]){const gp=xb[r]-xa[r];if(gp<minGap)minGap=gp;if(gp<=0.75){cnt++;sum+=r;xs+=(xa[r]+xb[r])/2;}}
    const rc=cnt?sum/cnt:null,contactMM=cnt/ppm;
    /* vertical seam: the mid-line of every contiguous run of rows where the two glyphs are fused */
    const seam=[],minRun=Math.max(3,Math.round(0.9*ppm)),ext=0.2*ppm;let run=null;
    const flush=()=>{if(run&&run.length>=minRun){const a=run[0],b=run[run.length-1];seam.push([[a[0],a[1]-ext],...run,[b[0],b[1]+ext]]);}run=null;};
    if(!isBand)for(let r=0;r<h;r++){if(ok[r]&&xb[r]-xa[r]<=0.75){(run||(run=[])).push([(xa[r]+xb[r])/2,A.Y+r+0.5]);}else flush();}flush();
    /* open or closed: the empty pixels between the two pieces on a gap row are one run, so one open pixel decides */
    const cl=new Uint8Array(h);let nOpen=0,nClosed=0;
    for(let r=0;r<h;r++){if(!ok[r]||xb[r]-xa[r]<=0.75)continue;const y=Math.round(A.Y+r);if(!sp||y<0||y>=H){nOpen++;continue;}
      let empty=false,open=false;
      for(let x=Math.ceil(xa[r]);x<Math.floor(xb[r]);x++){const i=y*W+((x%W)+W)%W;if(!sp.occ[i]){empty=true;if(sp.open[i]){open=true;break;}}}
      if(open)nOpen++;else if(empty){cl[r]=1;nClosed++;}}
    const jt={seam:seam.length?seam:null,a:A.rec.ch,b:B.rec.ch,band:isBand,x:cnt?xs/cnt:(B.X+B.rec.minL*B.s),contactMM,weak:contactMM<weakMM,
      closing:plan.mode==='cyc'&&m>0&&pi%m===m-1,
      bar:null,barMM:0,barOn:false,connOn:false,rows:{xa,xb,ra,rb,ok,h,Y:A.Y,cl,nOpen,nClosed}};
    /* a thin joint: a bar where it scores best (it may cross the contact). The joint that closes the ring, if solid: a
       bar only across open space between the two letters (it must bridge a real gap, never a closed one) */
    if(jt.weak||(jt.closing&&nOpen)){const solid=!jt.weak;
      const tryBand=(minMeat,aMax)=>{let best=null;
        for(let s0=0;s0+hbPx<h;s0++){
          let good=true,xl=1e9,xr=-1e9,aM=1e9,bM=1e9,gMax=-1e9;
          for(let r=s0;r<s0+hbPx;r++){if(!ok[r]||(solid&&cl[r])){good=false;break;}xl=Math.min(xl,xa[r]);xr=Math.max(xr,xb[r]);aM=Math.min(aM,ra[r]);bM=Math.min(bM,rb[r]);gMax=Math.max(gMax,xb[r]-xa[r]);}
          if(!good||aM<minMeat*ppm||bM<minMeat*ppm||(solid&&(gMax<=0.75||xr-xl>capPx)))continue;
          const aE=Math.min(aMax,aM*0.85),bE=Math.min(aMax,bM*0.85),L=(xr+bE)-(xl-aE);
          const d=rc==null?0.5:Math.abs(s0+hbPx/2-rc)/capPx;
          /* far from the contact (the longest lever against the joint bending open), short (stiff), and sunk into
             thick strokes on both sides (a bar anchored in a hairline only moves the weak spot) */
          const score=Math.min(d,0.5)*2-0.9*Math.min(2,L/ppm/(0.5*capMM))+0.5*Math.min(1,Math.min(aM,bM)/(0.8*ppm));
          if(!best||score>best.score)best={score,s0,x0:xl-aE,x1:xr+bE};
        }return best;};
      const best=tryBand(0.35,anchPx)||tryBand(0.15,0.3*ppm);
      if(best){jt.bar={x0:best.x0,x1:best.x1,y0:A.Y+best.s0,y1:A.Y+best.s0+hbPx};jt.barMM=(best.x1-best.x0)/ppm;jt.barRow=best.s0+hbPx/2;}
    }
    out.push(jt);
  }
  return out;
}

/* ---------------------------------------------------------------- which thin joints really need a bar (2026-12-03)
   A thin joint is not by itself a weak point, and a bar does not always make the ring stronger. Squeezed, every
   cross-section of the ring carries the same load: many joints that only touch over a millimetre are no more strained
   than the letters' own strokes, and some hot spots sit in a letter or a word space next to a joint, where a bar
   changes nothing. So the stress check decides, with the heat map's plane-stress model (femSolve) on a ~0.2 mm grid
   unrolled from the strip, solved in background workers:
     A  the letters and band alone (no bars of either kind, so moving a connector never asks again);
     B  the same with an automatic bar at every thin joint that can take one (the strongest the bars can make it).
   A thin joint keeps its bar when
     - its pieces barely touch (< NEED_TOUCH mm): too fine to cast reliably, whatever the stress says, or
     - without the bar it would clearly be the ring's weakest point (its peak in A > NEED_GAIN x the peak of B, the
       best the ring can do), and the bar really relieves it (its peak in B < NEED_HELP x its peak in A).
   Bars move load: with the chosen bars in, a joint that was fine can become the weak point (FOREVER: once E-V and V-E
   are barred, R-band takes the strain). So the ring is solved again with the chosen bars (C), and a joint that now
   clearly needs one by the same test (its peak in C instead of A) gets it too; at most twice. With a repeated word
   every repeat of a gap gets the same answer. The answer is scale-free (any metal, any squeeze), so it depends on the shape alone and is cached by it.
   While a new shape is being checked, joints the last answer knew (same gap, same two pieces) keep its answer, new ones
   have no bar; when the answer arrives and differs, the ring is rebuilt (rasterize finds it in the cache).
   If the check can't run, every thin joint keeps its bar.
   The joint that closes the ring (a word all the way round: its last letter back to its first, jt.closing) always keeps
   its bar, thin or solid, whatever the stress says (why 'closing'). Owner, 2026-12-05: "make sure that auto bars are
   placed between the first and last letter of the word when its closing a ring, touching". */
const NEED_GAIN=1.15,NEED_HELP=0.7,NEED_TOUCH=0.5;
const NEED={cache:new Map(),last:new Map(),job:0,workers:[],pending:null};
/* element grid straight from the strip masks (full: 1 = letters, 2 = band only): the letters' depth, the band's (thinner
   by the inner step, as makeSDF draws it), sampled at 4 points per element like elementGrid; rows cropped to the occupied band */
function needGrid(W,H,ppm,full,r0,r1){
  const f=0.2*ppm,nx=Math.max(64,Math.round(W/f)),nz=Math.max(6,Math.round((r1-r0)/f)),fx=W/nx,fz=(r1-r0)/nz;
  const te=new Float32Array(nx*nz),t=st.thick,tb=st.thick-Math.min(0.4,st.thick*0.2);   /* the band is stepped in (makeSDF) */
  for(let j=0;j<nz;j++)for(let i=0;i<nx;i++){let v=0;
    for(let q=0;q<4;q++){const x=Math.min(W-1,Math.floor((i+((q&1)?0.75:0.25))*fx)),y=Math.min(H-1,Math.floor(r0+(j+((q&2)?0.75:0.25))*fz)),p=y*W+x;
      if(full[p]===1){v=t;break;}if(full[p]===2&&v<tb)v=tb;}
    te[j*nx+i]=v;}
  return {nx,nz,te,fx,fz,r0,hh:fx/ppm,hz:fz/ppm};
}
/* the same grid with bars added (strip-pixel rects, every copy around the seam) */
function needAddBars(G,rects,W){
  const te=G.te.slice(),bt=barT();
  for(const rc of rects)for(const o of [-W,0,W]){const x0=rc.x0+o,x1=rc.x1+o,y0=rc.y0-G.r0,y1=rc.y1-G.r0;if(x1<0||x0>W)continue;
    const i0=Math.max(0,Math.floor(x0/G.fx-0.75)),i1=Math.min(G.nx-1,Math.ceil(x1/G.fx)),j0=Math.max(0,Math.floor(y0/G.fz-0.75)),j1=Math.min(G.nz-1,Math.ceil(y1/G.fz));
    for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){
      for(let q=0;q<4;q++){const x=(i+((q&1)?0.75:0.25))*G.fx,y=(j+((q&2)?0.75:0.25))*G.fz;
        if(x>=x0&&x<x1&&y>=y0&&y<y1){const e=j*G.nx+i;if(te[e]<bt)te[e]=bt;break;}}}}
  return te;
}
/* runs in a worker (no outside references): solve, smooth over ~0.4 mm (the heat map's hot-spot averaging), normalise
   to a full-height band, then each joint's peak (columns within 1.1 mm, all rows) and the ring's peak (99.7th pct) */
function needPost(M,solve){
  const t0=performance.now(),r=solve({nx:M.nx,nz:M.nz,te:M.te,maxIter:400,tol:1e-4,cf:3}),nx=M.nx,nz=M.nz,te=M.te,vm=r.vm;
  if(!(r.Nav>1e-9)||!isFinite(r.Nav))return {ok:false};
  const rb=Math.max(1,Math.round(0.4/M.hh)),tmp=new Float32Array(nx*nz),sm=new Float32Array(nx*nz);
  for(let j=0;j<nz;j++)for(let i=0;i<nx;i++){const e=j*nx+i;if(te[e]<=0)continue;let a=0,c=0;
    for(let d=-rb;d<=rb;d++){const e2=j*nx+((i+d+nx)%nx);if(te[e2]>0){a+=vm[e2];c++;}}tmp[e]=a/c;}
  for(let j=0;j<nz;j++)for(let i=0;i<nx;i++){const e=j*nx+i;if(te[e]<=0)continue;let a=0,c=0;
    for(let d=-rb;d<=rb;d++){const j2=j+d;if(j2<0||j2>=nz)continue;const e2=j2*nx+i;if(te[e2]>0){a+=tmp[e2];c++;}}sm[e]=a/c;}
  const ref=r.Nav/((M.capMM/M.hz)*M.t),col=new Float32Array(nx),vals=[];
  for(let i=0;i<nx;i++){let m=0;for(let j=0;j<nz;j++){const v=sm[j*nx+i];if(te[j*nx+i]>0){vals.push(v);if(v>m)m=v;}}col[i]=m/ref;}
  vals.sort((a,b)=>a-b);const peak=vals.length?vals[Math.min(vals.length-1,Math.floor(vals.length*0.997))]/ref:0;
  const pk=M.cols.map(ci=>{let m=0;for(let d=-M.wJ;d<=M.wJ;d++){const v=col[((ci+d)%nx+nx)%nx];if(v>m)m=v;}return m;});
  return {ok:true,peak,pk,ms:performance.now()-t0};
}
function needHash(te){let h=2166136261;for(let i=0;i<te.length;i++)h=Math.imul(h^Math.round(te[i]*100),16777619);return (h>>>0).toString(36);}
/* the answer for one joint, by the result of both solves */
function needApply(R,ans){
  const J=R.joints;
  for(const a of ans){const jt=J[a.ji];if(!jt)continue;jt.need=a.need;jt.needWhy=a.why;jt.strain=a.strain;}
}
/* rasterize calls this between the customer's connectors and the automatic bars: sets jt.need for every joint now,
   from the cache, or for a shape not seen yet from the last answer, and queues the check (returns its key) */
function needDecide(R,cx){
  const J=R.joints,cand=[];J.forEach((jt,ji)=>{jt.need=false;jt.strain=0;jt.needWhy=null;if((jt.weak||jt.closing)&&jt.bar)cand.push(ji);});
  if(!cand.length)return null;
  const W=R.W,H=R.H,ppm=R.ppm,touch=ji=>J[ji].contactMM<NEED_TOUCH,fixed=ji=>touch(ji)?'touch':J[ji].closing?'closing':null;
  const ans0=cand.filter(fixed).map(ji=>({ji,need:true,why:fixed(ji),strain:0}));
  if(ans0.length===cand.length){needApply(R,ans0);return null;}
  const d=[0,3].map(c=>cx[c].getImageData(0,0,W,H).data),full=new Uint8Array(W*H);let r0=H,r1=0;
  for(let i=0,j=3;i<W*H;i++,j+=4)if(d[0][j]>=128||d[1][j]>=128){full[i]=d[0][j]>=128?1:2;const y=(i/W)|0;if(y<r0)r0=y;if(y>=r1)r1=y+1;}
  for(const ji of cand){const b=J[ji].bar;if(b.y0<r0)r0=Math.floor(b.y0);if(b.y1>r1)r1=Math.ceil(b.y1);}
  r0=Math.max(0,r0-2);r1=Math.min(H,r1+2);
  const G=needGrid(W,H,ppm,full,r0,r1),teB=needAddBars(G,cand.map(ji=>J[ji].bar),W);
  const cols=J.map(jt=>Math.round(((jt.x/W)%1+1)%1*G.nx)),wJ=Math.max(2,Math.round(1.1/G.hh));
  const key=needHash(G.te)+'|'+needHash(teB)+'|'+G.nx+'x'+G.nz+'|'+st.thick+'|'+barT();
  const hit=NEED.cache.get(key);
  if(hit){needApply(R,hit);return null;}
  /* not checked yet: what the last answers said about the same joints (gap + pieces), else no bar */
  needApply(R,cand.map(ji=>{const p=NEED.last.get(barKey(R,ji));return fixed(ji)?{ji,need:true,why:fixed(ji),strain:0}:p?Object.assign({ji},p):{ji,need:false,why:null,strain:0};}));
  return {key,cand,cols,wJ,nx:G.nx,nz:G.nz,hh:G.hh,hz:G.hz,teA:G.te,teB,capMM:R.plan.cap/ppm,t:st.thick,W,
    G:{nx:G.nx,nz:G.nz,fx:G.fx,fz:G.fz,r0:G.r0},rects:cand.map(ji=>J[ji].bar),
    mode:R.plan.mode,m:R.plan.pieces?R.plan.pieces.length:0,keys:cand.map(ji=>barKey(R,ji)),fixed:cand.map(fixed)};
}
/* every repeat of a gap: the same answer (its most strained repeat decides) */
function needCyc(job,ans){
  if(job.mode!=='cyc'||!(job.m>0))return;
  for(let k=0;k<job.m;k++){const g=ans.filter(a=>a.ji%job.m===k);if(!g.some(a=>a.need))continue;
    const top=g.reduce((a,b)=>b.need&&(!a.need||b.strain>a.strain)?b:a);for(const a of g){a.need=true;a.why=top.why;a.strain=Math.max(a.strain,top.strain);}}
}
/* both solves done: the answer per thin joint (first pass) */
function needAnswer(job,A,B){
  if(!A.ok||!B.ok)return job.cand.map((ji,q)=>({ji,need:true,why:job.fixed[q]||'unknown',strain:0}));
  const ans=job.cand.map((ji,q)=>{const uA=A.pk[ji],uB=B.pk[ji],strain=B.peak>0?+(uA/B.peak).toFixed(2):0;
    if(job.fixed[q])return {ji,need:true,why:job.fixed[q],strain};
    return {ji,need:uA>NEED_GAIN*B.peak&&uB<NEED_HELP*uA,why:'strain',strain};});
  needCyc(job,ans);
  return ans;
}
/* run the queued check (after the rebuild that queued it): two warm workers in parallel (kept between checks so the
   solver stays compiled; one still busy with an older check is replaced), the main thread if workers fail */
let NEED_SRC=null;
function needWorker(q){
  let w=NEED.workers[q];
  if(w&&w.busy){w.terminate();w=null;}                               /* still on an older shape: start afresh */
  if(!w){
    if(NEED_SRC===null){try{NEED_SRC=URL.createObjectURL(new Blob(['const solve='+femSolve.toString()+';'+needPost.toString()+
      ';onmessage=e=>{postMessage({id:e.data.id,r:needPost(e.data,solve)})}'],{type:'text/javascript'}));}catch(e){NEED_SRC='';}}
    if(!NEED_SRC)return null;
    try{w=new Worker(NEED_SRC);}catch(e){NEED_SRC='';return null;}
    NEED.workers[q]=w;
  }
  return w;
}
function needCancel(){NEED.job++;NEED.pending=null;NEED.workers.forEach((w,q)=>{if(w&&w.busy){w.terminate();NEED.workers[q]=null;}});}
function needRun(job){
  const id=++NEED.job,t0=performance.now();NEED.pending={id,key:job.key};
  const msg=te=>({id,nx:job.nx,nz:job.nz,te,hh:job.hh,hz:job.hz,capMM:job.capMM,t:job.t,cols:job.cols,wJ:job.wJ});
  const local=te=>new Promise(res=>setTimeout(()=>{let r;try{r=needPost(msg(te),femSolve);}catch(e){r={ok:false};}res(r);},10));
  const solveOn=(q,te)=>{const w=needWorker(q);if(!w)return local(te);
    return new Promise(res=>{w.busy=id;
      w.onmessage=e=>{if(e.data.id!==w.busy)return;w.busy=0;res(e.data.r);};
      w.onerror=()=>{w.terminate();if(NEED.workers[q]===w)NEED.workers[q]=null;local(te).then(res);};
      w.postMessage(msg(te));});};
  (async()=>{
    const [A,B]=await Promise.all([solveOn(0,job.teA),solveOn(1,job.teB)]);if(id!==NEED.job)return;
    const ans=needAnswer(job,A,B),solves=[A.ms,B.ms];
    /* load moves: with the chosen bars in, a joint that was fine can become the weak point. Solve again with them
       and add any joint that now clearly needs a bar (at most twice; the bars only ever get added). */
    for(let round=0;round<2&&A.ok&&B.ok;round++){
      const on=ans.filter(a=>a.need).map(a=>job.rects[job.cand.indexOf(a.ji)]),rest=ans.filter(a=>!a.need);
      if(!on.length||!rest.length)break;
      const C=await solveOn(0,needAddBars(Object.assign({te:job.teA},job.G),on,job.W));if(id!==NEED.job)return;
      solves.push(C.ms);if(!C.ok)break;
      let added=false;
      for(const a of rest){const uC=C.pk[a.ji],uB=B.pk[a.ji];
        if(uC>NEED_GAIN*B.peak&&uB<NEED_HELP*uC){a.need=true;a.why='strain';a.strain=+(uC/B.peak).toFixed(2);added=true;}}
      if(!added)break;
      needCyc(job,ans);
    }
    for(const a of ans)if(!a.need)a.why=null;
    NEED.pending=null;NEED.ms=performance.now()-t0;NEED.solveMs=solves;
    if(NEED.cache.size>=32)NEED.cache.delete(NEED.cache.keys().next().value);NEED.cache.set(job.key,ans);
    ans.forEach((a,q)=>{NEED.last.set(job.keys[q],{need:a.need,why:a.why,strain:a.strain});});
    needArrived(job.key,ans);
  })();
}
/* the answer for the ring on screen: rebuild if it changes any bar, else go on to the stress preview */
function needArrived(key,ans){
  if(!RING||RING.needKey!==key)return;
  const changed=ans.some(a=>{const jt=RING.joints[a.ji];return !jt||!!jt.need!==a.need;});
  RING.needKey=null;
  if(changed){clearTimeout(rbTimer);rebuild();return;}               /* at once: needWait sees the build start */
  needApply(RING,ans);                                               /* same bars: only the reasons are new */
  RING.evt=Object.assign({},RING.evt,{barsChecking:false});emitBars();
  clearTimeout(FEM_STATE.timer);FEM_STATE.timer=setTimeout(runAnalysis,30);
}
const needWait=()=>new Promise(res=>{const t0=performance.now();const tick=()=>{if((!RING||!RING.needKey)&&!building||performance.now()-t0>8000)res();else setTimeout(tick,50);};tick();});

/* ---------------------------------------------------------------- connectors (bars the customer places)
   st.conns = [{k, y}]: k = which gap (0 = between the 1st and 2nd letter; in a word with a back band, gap m-1 is last
   letter -> band and gap m is band -> first letter; with a repeated word, the same gap in every repeat), y = height of the
   bar's centre in mm from the ring's mid-plane (+ = towards the top edge).
   A connector is drawn like an automatic bar (mask channel 2, inset from the inside, barT() deep), so the renderer,
   stress analysis, STL and price all include it. A gap takes a connector wherever there is OPEN space between the two
   pieces, at a thin joint or a solid one (owner, 2026-12-05: "the user can place a bar anywhere that isnt a closed gap in
   a ring"); only a closed gap refuses one: space between the pieces that is enclosed (rows.cl, analyseJoints: e.g. two
   letters touching above and below it), and a joint fused over its whole height has no gap at all. An automatic bar
   there doesn't stop it (the customer's takes its place). A gap takes several (owner, 2026-12-04: "one at the top AND
   bottom of a letter or between") as long as they keep barClr apart. A connector also has to fit (both pieces have
   material to anchor to, span <= the letter height); a requested height that doesn't fit, or that overlaps an earlier
   connector in the gap, slides to the nearest one that does, never into a closed gap row. */
/* the bar rect with its top on gap row s0, null if it doesn't fit, {closed:true} if it would cross a closed gap row */
function connFit(jt,s0,d,capPx){
  const R=jt.rows;if(!R||s0<0||s0+d.hbPx>R.h)return null;
  let xl=1e9,xr=-1e9,aM=1e9,bM=1e9,gMax=-1e9;
  for(let r=s0;r<s0+d.hbPx;r++){if(!R.ok[r])return null;if(R.cl&&R.cl[r])return {closed:true};const ga=R.xa[r],gb=R.xb[r];
    if(ga<xl)xl=ga;if(gb>xr)xr=gb;if(R.ra[r]<aM)aM=R.ra[r];if(R.rb[r]<bM)bM=R.rb[r];if(gb-ga>gMax)gMax=gb-ga;}
  if(gMax<=0.75||aM<0.15*d.ppm||bM<0.15*d.ppm||xr-xl>capPx)return null;
  const aE=Math.min(d.anchPx,aM*0.85),bE=Math.min(d.anchPx,bM*0.85);
  return {x0:xl-aE,x1:xr+bE,y0:R.Y+s0,y1:R.Y+s0+d.hbPx};
}
/* busy: [y0, y1] strip rows of the other connectors in this joint */
const rowsFree=(jt,s,d,busy)=>{if(!busy||!busy.length)return true;const y0=jt.rows.Y+s,y1=y0+d.hbPx,c=barClr(d);
  return !busy.some(b=>y0<b[1]+c&&y1>b[0]-c);};
const fits=f=>!!(f&&!f.closed);
function connNearest(jt,s0,d,capPx,busy){const h=jt.rows?jt.rows.h:0;
  const ok=s=>rowsFree(jt,s,d,busy)&&fits(connFit(jt,s,d,capPx));
  for(let o=0;o<=h;o++){if(ok(s0-o))return s0-o;if(o&&ok(s0+o))return s0+o;}return -1;}
/* rows taken by the placed gap connectors at joint ji, except connector `skip` (the one being moved) */
function gapBusy(R,ji,skip){const o=[];(R.conns||[]).forEach((c,ci)=>{if(ci===skip||c.l!=null)return;
  for(const rc of c.rects||[])if(rc.ji===ji)o.push([rc.y0,rc.y1]);});return o;}
/* which joints gap k is: one in a word with a back band, the same gap in every repeat otherwise */
function connJoints(R,k){const J=R.joints||[];if(!(k>=0))return [];
  if(R.plan.mode==='cyc'){const m=R.plan.pieces.length;if(k>=m)return [];const o=[];for(let i=k;i<J.length;i+=m)o.push(i);return o;}
  return k<J.length?[k]:[];}
const jointGap=(R,ji)=>R.plan.mode==='cyc'?ji%R.plan.pieces.length:ji;
const connGapCount=R=>R.plan.mode==='plain'?0:R.plan.mode==='cyc'?Math.min(R.plan.pieces.length,(R.joints||[]).length):(R.joints||[]).length;
const connRowY=(R,row)=>(R.H/2-row)/R.ppm;                         /* strip row -> mm from the mid-plane */
/* a removed automatic bar is remembered as gap + the two pieces it joined ("3EV"; the band is "~"), so editing the word
   never silently takes away a bar at a joint the customer has not seen */
const pieceKey=c=>c==='band'?'~':String(c||' ').slice(0,1);
const barKey=(R,ji)=>{const jt=R.joints[ji];return jointGap(R,ji)+pieceKey(jt.a)+pieceKey(jt.b);};
/* an automatic bar is drawn at this joint: a thin joint, or the one that closes the ring, with a bar that fits, that the
   stress check wants (always at the closing joint), not removed by the customer */
const autoBarWanted=(R,ji,off)=>{const jt=R.joints[ji];return !!(st.bars&&(jt.weak||jt.closing)&&jt.bar&&jt.need&&!off.has(barKey(R,ji)));};
/* place every connector into the bar mask; returns what was placed, for the ring event, picking and the overlay.
   A connector takes the place of the automatic bar at its gap (bars switched back on, a bar restored, the word edited).
   why (when not placed): 'joined' = the pieces are fused over the gap's whole height (no space between them), 'closed'
   = the asked height is in a closed gap (or the gap has only closed space), 'twice' = no height left clear of the
   earlier connectors in the gap, 'room' = no height fits */
function placeConns(R,ctx){
  const out=[],d=R.barD,capPx=R.plan.cap,W=R.W,busy=new Map();
  (st.conns||[]).forEach(c=>{
    if(c.l!=null){out.push({l:c.l,x:c.x,y:c.y,ok:false,a:null,b:null,rects:[],why:null});return;}   /* inside a letter: placeInConns */
    const js=connJoints(R,c.k),j0=js.length?R.joints[js[0]]:null;
    const info={k:c.k,y:c.y,ok:false,a:j0?j0.a:null,b:j0?j0.b:null,rects:[],why:null};
    let sawClosed=false;
    if(!j0)info.why='room';
    else if(!js.some(ji=>gapAny(R,ji)))info.why='joined';
    else for(const ji of js){const jt=R.joints[ji];if(!gapOpen(R,ji)){sawClosed=true;continue;}
      const want=Math.round(R.H/2-c.y*R.ppm-jt.rows.Y-d.hbPx/2);
      if(gapClosedAt(jt,want+d.hbPx/2)){sawClosed=true;continue;}  /* never slide out of a closed gap into the open */
      const s0=connNearest(jt,want,d,capPx,busy.get(ji));if(s0<0)continue;
      const rc=connFit(jt,s0,d,capPx);ctx.fillStyle='#fff';for(const o of [-W,0,W])ctx.fillRect(rc.x0+o,rc.y0,rc.x1-rc.x0,rc.y1-rc.y0);
      jt.connOn=true;if(!busy.has(ji))busy.set(ji,[]);busy.get(ji).push([rc.y0,rc.y1]);
      if(!info.ok){info.ok=true;info.y=+connRowY(R,rc.y0+d.hbPx/2).toFixed(2);}
      info.rects.push(Object.assign({ji},rc));}
    if(!info.ok&&!info.why)info.why=sawClosed?'closed':js.some(ji=>busy.has(ji))?'twice':'room';
    out.push(info);});
  return out;
}
function connCanFit(R,ji,busy){const jt=R.joints[ji],d=R.barD;if(!jt.rows)return false;
  for(let s0=0;s0+d.hbPx<=jt.rows.h;s0++)if(rowsFree(jt,s0,d,busy)&&fits(connFit(jt,s0,d,R.plan.cap)))return true;return false;}
/* the automatic bars that are drawn: thin joints (and the closing one) with a bar that fits, not removed by the
   customer, no connector there.
   (Called after placeConns: a connector takes the place of the automatic bar at its gap.) */
function placeAutoBars(R,ctx){
  const out=[],off=new Set(st.noBars||[]);if(R.plan.mode==='plain')return out;
  R.joints.forEach((jt,ji)=>{jt.barOn=false;
    if(!autoBarWanted(R,ji,off)||jt.connOn)return;
    jt.barOn=true;ctx.fillStyle='#fff';for(const o of [-R.W,0,R.W])ctx.fillRect(jt.bar.x0+o,jt.bar.y0,jt.bar.x1-jt.bar.x0,jt.bar.y1-jt.bar.y0);
    out.push({k:jointGap(R,ji),ji,key:barKey(R,ji),a:jt.a,b:jt.b,rect:jt.bar});});
  return out;
}
/* every gap where an automatic bar is wanted (needDecide), once per gap: on (drawn), removed (st.noBars), conn (a
   connector took its place); why + strain say why it is wanted. The page lists the removed ones with a way to put them
   back. A thin joint that needs no bar is not listed: it is an open gap that can take a connector. */
function barList(R){
  const out=[],seen=new Set(),off=new Set(st.noBars||[]);if(!st.bars)return out;
  R.joints.forEach((jt,ji)=>{if(!(jt.weak||jt.closing)||!jt.bar||!jt.need)return;const k=jointGap(R,ji);if(seen.has(k))return;seen.add(k);
    const key=barKey(R,ji);out.push({k,key,a:jt.a,b:jt.b,on:!!jt.barOn,removed:off.has(key),conn:!!jt.connOn,
      why:jt.needWhy,strain:+(jt.strain||0).toFixed(2),y:+connRowY(R,(jt.bar.y0+jt.bar.y1)/2).toFixed(2)});});
  return out;
}
/* gap ji can take a connector: it has open space between its two pieces on some rows (thin joint or solid). An automatic
   bar there doesn't stop it: the customer's bar takes its place (placeConns before placeAutoBars), and the automatic
   one comes back if theirs is removed. Owner, 2026-12-04: "some times I cant put a bar between 'L' and the next letter.
   L's usually need a bar" (the stress check had put an automatic bar there, which used to close the gap to
   connectors). It may already hold connectors: another goes in where it keeps clear of them.
   gapAny: any space at all between the pieces (open or closed); gapClosedAt: gap row r (fractional) is closed */
const gapOpen=(R,ji)=>{const jt=R.joints[ji];return !!(jt&&jt.rows&&jt.rows.nOpen>0);};
const gapAny=(R,ji)=>{const jt=R.joints[ji];return !!(jt&&jt.rows&&jt.rows.nOpen+jt.rows.nClosed>0);};
const gapClosedAt=(jt,r)=>{const R=jt.rows,i=Math.round(r);return !!(R&&R.cl&&i>=0&&i<R.h&&R.cl[i]);};
/* how many places could take a connector now: open gaps between pieces, plus letters with an open space inside */
function connSpots(R){let n=0;
  for(let k=0;k<connGapCount(R);k++)if(gapOpen(R,k)&&connCanFit(R,k,gapBusy(R,k,-1)))n++;
  const m=R.plan.pieces?R.plan.pieces.length:0,open=ringOpenIn(R),busy=inBusy(R,-1);
  if(open)for(let l=0;l<m;l++){const it=letterInsts(R,l)[0];if(it&&inAny(R,it,open,busy))n++;}
  return n;
}

/* ---------------------------------------------------------------- connectors inside a letter (2026-12-03)
   st.conns entries {l, x, y}: l = which piece of the word (every repeat with a repeated word), x = where across the letter
   (0 = its left ink edge, 1 = its right), y = height as for gap connectors. The bar bridges two strokes of the same letter
   (the arms of a V or U, the leg and stem of an R below its bowl), from the stroke left of x to the stroke right of it.
   Only where that space is OPEN: the empty pixels between the strokes must connect to the ring's top or bottom edge
   through empty space (openSpace, a flood fill of the whole strip: letters, band, automatic bars and gap connectors). A
   closed space (inside an O, the triangle of an A) never takes one. The customer's own in-letter connectors don't close
   a space: a V can take one at the top AND one lower down (owner, 2026-12-04), kept barClr apart (inBusy). Bars in
   different spaces of one letter never clash, even at the same height where both sink into the stroke between them:
   the two spaces of an m (or M, w, W) each take one side by side (owner, 2026-12-06: "even two in one letter like
   might be done in an 'm'. Lowercase and upper"). Only bars in the same space keep barClr apart (rectHits). */
function inkRuns(rec){
  if(rec.runs)return rec.runs;const d=rec.ctx.getImageData(0,0,rec.w,rec.h).data;rec.runs=[];
  for(let y=0;y<rec.h;y++){const o=y*rec.w*4,row=[];let s0=-1;
    for(let x=0;x<rec.w;x++){const on=d[o+x*4+3]>=128;if(on&&s0<0)s0=x;else if(!on&&s0>=0){row.push(s0,x);s0=-1;}}
    if(s0>=0)row.push(s0,rec.w);rec.runs.push(row);}
  return rec.runs;
}
/* the drawn copies of piece l (one, or one per repeat); gap pieces (' ') have no inside */
function letterInsts(R,l){const I=R.inst||[],m=R.plan.pieces?R.plan.pieces.length:0;if(!(l>=0&&l<m))return [];
  const o=[];for(let i=l;i<I.length;i+=(R.plan.mode==='cyc'?m:I.length))if(I[i].rec.ch!==' ')o.push(I[i]);return o;}
/* material occupancy (letters, bars, band) and the open empty space: empty pixels joined to the strip's top or bottom
   rows (wrapping round the ring) through empty pixels, 4-connected */
function occupancy(m0,m2,m3){const o=new Uint8Array(m0.length);for(let i=0;i<o.length;i++)o[i]=m0[i]|m2[i]|m3[i];return o;}
function occFromCanvases(cx,W,H){const a=[0,2,3].map(c=>cx[c].getImageData(0,0,W,H).data),o=new Uint8Array(W*H);
  for(let i=0,j=3;i<W*H;i++,j+=4)o[i]=(a[0][j]>=128||a[1][j]>=128||a[2][j]>=128)?1:0;return o;}
function openSpace(occ,W,H){
  const open=new Uint8Array(W*H),stk=new Int32Array(W*H);let n=0;
  const push=i=>{if(!occ[i]&&!open[i]){open[i]=1;stk[n++]=i;}};
  for(let x=0;x<W;x++){push(x);push((H-1)*W+x);}
  while(n){const i=stk[--n],y=(i/W)|0,x=i-y*W;push(y*W+(x+1)%W);push(y*W+(x+W-1)%W);if(y>0)push(i-W);if(y<H-1)push(i+W);}
  return open;
}
const fillOcc=(occ,W,H,rc)=>{const y0=Math.max(0,Math.floor(rc.y0)),y1=Math.min(H,Math.ceil(rc.y1));
  for(let y=y0;y<y1;y++)for(let x=Math.floor(rc.x0);x<Math.ceil(rc.x1);x++)occ[y*W+((x%W)+W)%W]=1;};
/* the open space of the finished ring (cached), and of the ring before its in-letter connectors (what decides whether a
   space inside a letter is open) */
function ringOpen(R){if(!R.occ)return null;if(!R.open)R.open=openSpace(R.occ,R.W,R.H);return R.open;}
function ringOpenIn(R){if(!R.occIn)return ringOpen(R);if(!R.openIn)R.openIn=openSpace(R.occIn,R.W,R.H);return R.openIn;}
/* rects of the placed in-letter connectors, except connector `skip` (the one being moved) */
function inBusy(R,skip){const o=[];(R.conns||[]).forEach((c,ci)=>{if(ci!==skip&&c.l!=null)for(const rc of c.rects||[])o.push(rc);});return o;}
/* does bar rect rc clash with any rect in busy (also across the seam): within barClr above or below a bar in the same
   space. Bars inside letters carry their open span (g0..g1, between the two strokes, without the anchors): two bars
   clash only if those spans overlap, so bars in neighbouring spaces that share a stroke (the middle stem of an m) may
   sit at the same height, their anchors merging inside the stroke. Rects without a span compare whole, barClr apart. */
function rectHits(R,rc,busy,d){const c=barClr(d);
  return busy.some(b=>[-R.W,0,R.W].some(o=>{if(!(rc.y0<b.y1+c&&rc.y1>b.y0-c))return false;
    return rc.g0!=null&&b.g0!=null?rc.g0<b.g1+o&&rc.g1>b.g0+o:rc.x0<b.x1+o+c&&rc.x1>b.x0+o-c;}));}
const gxOf=(it,x)=>it.rec.minL+x*(it.rec.maxR-it.rec.minL);
const xOf=(it,gx)=>(gx-it.rec.minL)/Math.max(1,it.rec.maxR-it.rec.minL);
/* the strokes either side of glyph column gx on glyph row r: [left run start, left end, right start, right end] or null */
function sidesAt(rec,r,gx){const row=inkRuns(rec)[r];if(!row)return null;
  for(let i=1;i+1<row.length;i+=2)if(row[i]<=gx&&row[i+1]>gx)return [row[i-1],row[i],row[i+1],row[i+2]];return null;}
/* a bar inside letter copy `it` around column gx with its top on glyph row s0; why on failure ('closed' or null) */
function inFit(R,it,gx,s0,d,open){
  const rec=it.rec,s=it.s,W=R.W;if(s0<0||s0+d.hbPx>rec.h)return null;
  let xl=1e9,xr=-1e9,aM=1e9,bM=1e9,gMax=-1e9,closed=false;
  for(let r=s0;r<s0+d.hbPx;r++){const sd=sidesAt(rec,r,gx);if(!sd)return null;
    const sr=Math.round(it.Y+r);if(sr<0||sr>=R.H)return null;
    const xa=it.X+sd[1]*s,xb=it.X+sd[2]*s;
    for(let x=Math.ceil(xa)+1;x<Math.floor(xb)-1;x++)if(!open[sr*W+((x%W)+W)%W]){closed=true;break;}
    if(closed)return {closed:true};
    if(xa<xl)xl=xa;if(xb>xr)xr=xb;aM=Math.min(aM,(sd[1]-sd[0])*s);bM=Math.min(bM,(sd[3]-sd[2])*s);gMax=Math.max(gMax,xb-xa);}
  if(gMax<=0.75||aM<0.15*d.ppm||bM<0.15*d.ppm||xr-xl>R.plan.cap)return null;
  const aE=Math.min(d.anchPx,aM*0.85),bE=Math.min(d.anchPx,bM*0.85);
  return {x0:xl-aE,x1:xr+bE,y0:it.Y+s0,y1:it.Y+s0+d.hbPx,g0:xl,g1:xr};
}
/* the nearest height to top row s0 where a bar fits in the space around column gx, clear of the bars in busy: {s0, gx}
   or null. It slides through that space as it slants (italic strokes, the arms of a V): the column is followed row by
   row from the asked height (spaceTrack), so the bar stays in the same space instead of running into a stroke. */
function inNearest(R,it,gx,s0,d,open,busy){const h=it.rec.h,c0=s0+Math.round(d.hbPx/2),track=spaceTrack(it.rec,c0,gx);
  const colAt=t=>track?track.get(t+Math.round(d.hbPx/2)):gx;
  for(let o=0;o<=h;o++){for(const t of o?[s0-o,s0+o]:[s0]){const g=colAt(t);if(g==null)continue;
    const f=inFit(R,it,g,t,d,open);if(f&&!f.closed&&!(busy&&rectHits(R,f,busy,d)))return {s0:t,gx:g};}}return null;}
/* the middle column of the space around glyph column gx, row by row up and down from row r0 while that space goes on
   (on each next row: the empty run between two strokes that overlaps it most); null if gx is not in a space at r0 */
function spaceTrack(rec,r0,gx){const runs=inkRuns(rec);if(!runs[r0])return null;
  const spaceOf=(row,a,b)=>{let best=null,bo=0;for(let i=1;i+1<row.length;i+=2){const o=Math.min(b,row[i+1])-Math.max(a,row[i]);if(o>bo){bo=o;best=[row[i],row[i+1]];}}return best;};
  const row0=runs[r0];let start=null;for(let i=1;i+1<row0.length;i+=2)if(row0[i]<=gx&&row0[i+1]>gx)start=[row0[i],row0[i+1]];
  if(!start)return null;const m=new Map([[r0,gx]]);
  for(const dir of [-1,1]){let sp=start;for(let r=r0+dir;r>=0&&r<rec.h;r+=dir){sp=spaceOf(runs[r],sp[0],sp[1]);if(!sp)break;m.set(r,(sp[0]+sp[1])/2);}}
  return m;}
/* does letter copy `it` have any open inside space where a bar fits (clear of the bars in busy) */
function inAny(R,it,open,busy){const rec=it.rec,d=R.barD,runs=inkRuns(rec);
  for(let r=0;r+d.hbPx<=rec.h;r+=2){const row=runs[r];for(let i=1;i+1<row.length;i+=2){const f=inFit(R,it,(row[i]+row[i+1])/2,r,d,open);if(f&&!f.closed&&!(busy&&rectHits(R,f,busy,d)))return true;}}
  return false;
}
/* place the in-letter connectors (after the gap connectors and the automatic bars). Open vs closed is judged on the
   ring without in-letter connectors (occ); each keeps clear of the ones placed before it. */
function placeInConns(R,ctx,list,occ){
  const d=R.barD,W=R.W,H=R.H,open=openSpace(occ,W,H),busy=[];
  list.forEach(info=>{if(info.l==null)return;
    const its=letterInsts(R,info.l);if(!its.length){info.why='room';return;}
    info.a=its[0].rec.ch;let sawClosed=false,sawBusy=false;
    for(const it of its){const gx=gxOf(it,info.x),want=Math.round(H/2-info.y*R.ppm-it.Y-d.hbPx/2);
      const f0=inFit(R,it,gx,want,d,open);if(f0&&f0.closed){sawClosed=true;continue;}   /* never slide out of a closed space into another */
      if(f0&&rectHits(R,f0,busy,d))sawBusy=true;
      const q=inNearest(R,it,gx,want,d,open,busy);if(!q)continue;
      const rc=inFit(R,it,q.gx,q.s0,d,open);ctx.fillStyle='#fff';for(const o of [-W,0,W])ctx.fillRect(rc.x0+o,rc.y0,rc.x1-rc.x0,rc.y1-rc.y0);
      if(!info.ok){info.ok=true;info.y=+connRowY(R,rc.y0+d.hbPx/2).toFixed(2);}
      info.rects.push(rc);}
    busy.push(...info.rects);
    if(!info.ok)info.why=sawClosed?'closed':sawBusy?'twice':'room';});
}

/* ---------------------------------------------------------------- JS twin of the shader's ring SDF */
function sdTri(px,py,D){const ax=-0.62*(D+1),ay=-1,bx=0.62*(D+1),by=-1,cx=0,cy=D;
  const e=[[bx-ax,by-ay],[cx-bx,cy-by],[ax-cx,ay-cy]],P=[[ax,ay],[bx,by],[cx,cy]];
  const sg=Math.sign(e[0][0]*e[2][1]-e[0][1]*e[2][0]);let dd=1e18,ss=1e18;
  for(let i=0;i<3;i++){const vx=px-P[i][0],vy=py-P[i][1],ex=e[i][0],ey=e[i][1],t=Math.min(1,Math.max(0,(vx*ex+vy*ey)/(ex*ex+ey*ey))),qx=vx-ex*t,qy=vy-ey*t,d2=qx*qx+qy*qy,cr=sg*(vx*ey-vy*ex);
    if(d2<dd){dd=d2;}if(cr<ss)ss=cr;}
  return -Math.sqrt(dd)*Math.sign(ss);}
function makeSDF(R){
  const {data,W,H,Hs,rmid,rin}=R;
  const uRR=Math.min(0.34,st.thick*0.19),halfT=st.thick/2,step=Math.min(0.4,st.thick*0.2),bt=barT(),gd=grvD();
  const Q=new Float64Array(4);
  function planAt(u,y,out){
    u-=Math.floor(u);let v=0.5-y/Hs;v=v<0?0:v>1?1:v;
    const fx=u*W-0.5,fy=v*H-0.5;let x0=Math.floor(fx),y0=Math.floor(fy);const tx=fx-x0,ty=fy-y0;
    let x1=x0+1;x0=((x0%W)+W)%W;x1=((x1%W)+W)%W;let y1=y0+1;y0=y0<0?0:y0>=H?H-1:y0;y1=y1<0?0:y1>=H?H-1:y1;
    const i00=(y0*W+x0)*4,i10=(y0*W+x1)*4,i01=(y1*W+x0)*4,i11=(y1*W+x1)*4;
    const ex=Math.max(Math.abs(y)-0.5*Hs,0);
    for(let c=0;c<4;c++){const a=data[i00+c]+(data[i10+c]-data[i00+c])*tx,b=data[i01+c]+(data[i11+c]-data[i01+c])*tx;out[c]=a+(b-a)*ty+ex;}
  }
  function combine(s,r){
    const sc=r<rmid?r/rmid:1;
    const qy=Math.abs(r-rmid)-halfT+uRR,qb=Math.abs(r-(rmid-0.5*step))-(halfT-0.5*step)+uRR,qbar=Math.abs(r-(rin+0.5*bt))-0.5*bt+uRR;
    let best=1e9;
    for(let c=0;c<4;c++){if(c===1)continue;const qx=s[c]*sc+uRR,qv=c===0?qy:c===2?qbar:qb;const mx=qx>0?qx:0,my=qv>0?qv:0;
      const d=Math.sqrt(mx*mx+my*my)+Math.min(Math.max(qx,qv),0)-uRR;if(d<best)best=d;}
    if(gd>0){const tf=Math.min(1,Math.max(0,(-s[0]*sc-0.06)/0.36)),gD=gd*tf*tf*(3-2*tf);if(gD>0.004){const dg=sdTri(Math.max(s[1]*sc,0),rmid+halfT-r,gD);if(-dg>best)best=-dg;}}
    return best;
  }
  function sdfAt(x,y,z){const r=Math.hypot(x,z),a=Math.atan2(x,z);planAt(a/(2*Math.PI)+0.5,y,Q);return combine(Q,r);}
  return {planAt,combine,sdfAt,uRR,halfT,step,bt};
}

/* ---------------------------------------------------------------- FEA (plane-stress, Wilson Q4, periodic) */
function femSolve(M){
  const {nx,nz,te,maxIter,tol}=M;const nu=0.3,cc=1/(1-nu*nu);
  const D=[cc,cc*nu,0,cc*nu,cc,0,0,0,cc*(1-nu)/2];
  const gp=[-1/Math.sqrt(3),1/Math.sqrt(3)];
  const dNxi=(xi,eta)=>[-(1-eta)/4,(1-eta)/4,(1+eta)/4,-(1+eta)/4],dNeta=(xi,eta)=>[-(1-xi)/4,-(1+xi)/4,(1+xi)/4,(1-xi)/4];
  const Bm=(xi,eta)=>{const dx=dNxi(xi,eta),dy=dNeta(xi,eta),B=new Float64Array(24);
    for(let a=0;a<4;a++){B[0*8+2*a]=2*dx[a];B[1*8+2*a+1]=2*dy[a];B[2*8+2*a]=2*dy[a];B[2*8+2*a+1]=2*dx[a];}return B;};
  const Gm=(xi,eta)=>{const G=new Float64Array(12);G[0*4+0]=-4*xi;G[1*4+3]=-4*eta;G[2*4+1]=-4*eta;G[2*4+2]=-4*xi;return G;};
  const mulD=(B,cols)=>{const o=new Float64Array(3*cols);for(let c=0;c<cols;c++)for(let i=0;i<3;i++){let s=0;for(let k=0;k<3;k++)s+=D[i*3+k]*B[k*cols+c];o[i*cols+c]=s;}return o;};
  const Kuu=new Float64Array(64),Kua=new Float64Array(32),Kaa=new Float64Array(16),f0=new Float64Array(8);
  const Bg=[],Gg=[];
  for(const xi of gp)for(const eta of gp){const B=Bm(xi,eta),G=Gm(xi,eta),DB=mulD(B,8),DG=mulD(G,4);Bg.push(B);Gg.push(G);
    for(let a=0;a<8;a++){for(let b=0;b<8;b++){let s=0;for(let k=0;k<3;k++)s+=B[k*8+a]*DB[k*8+b];Kuu[a*8+b]+=s/4;}
      for(let b=0;b<4;b++){let s=0;for(let k=0;k<3;k++)s+=B[k*8+a]*DG[k*4+b];Kua[a*4+b]+=s/4;}
      f0[a]+=(B[0*8+a]*D[0]+B[1*8+a]*D[3]+B[2*8+a]*D[6])/4;}
    for(let a=0;a<4;a++)for(let b=0;b<4;b++){let s=0;for(let k=0;k<3;k++)s+=G[k*4+a]*DG[k*4+b];Kaa[a*4+b]+=s/4;}}
  /* invert Kaa (4x4) */
  const inv=(()=>{const n=4,A=Array.from({length:n},(_,i)=>Array.from({length:2*n},(_,j)=>j<n?Kaa[i*n+j]:(j-n===i?1:0)));
    for(let i=0;i<n;i++){let p=i;for(let r=i+1;r<n;r++)if(Math.abs(A[r][i])>Math.abs(A[p][i]))p=r;[A[i],A[p]]=[A[p],A[i]];const d=A[i][i];for(let j=0;j<2*n;j++)A[i][j]/=d;
      for(let r=0;r<n;r++)if(r!==i){const f=A[r][i];for(let j=0;j<2*n;j++)A[r][j]-=f*A[i][j];}}
    return A.map(r=>r.slice(n));})();
  const Cmat=new Float64Array(32); /* Kaa^-1 Kau */
  for(let i=0;i<4;i++)for(let b=0;b<8;b++){let s=0;for(let k=0;k<4;k++)s+=inv[i][k]*Kua[b*4+k];Cmat[i*8+b]=s;}
  const K0=new Float64Array(64);
  for(let a=0;a<8;a++)for(let b=0;b<8;b++){let s=0;for(let k=0;k<4;k++)s+=Kua[a*4+k]*Cmat[k*8+b];K0[a*8+b]=Kuu[a*8+b]-s;}
  /* mesh */
  const Nn=nx*(nz+1),ae=[];for(let e=0;e<nx*nz;e++)if(te[e]>0)ae.push(e);
  const ne=ae.length,en=new Int32Array(4*ne),et=new Float64Array(ne);
  for(let q=0;q<ne;q++){const e=ae[q],i=e%nx,j=(e/nx)|0,i1=(i+1)%nx;en[4*q]=j*nx+i;en[4*q+1]=j*nx+i1;en[4*q+2]=(j+1)*nx+i1;en[4*q+3]=(j+1)*nx+i;et[q]=te[e];}
  const nd=2*Nn,f=new Float64Array(nd),diag=new Float64Array(nd);
  for(let q=0;q<ne;q++){const t=et[q];for(let a=0;a<4;a++){const n=en[4*q+a];f[2*n]-=t*f0[2*a];f[2*n+1]-=t*f0[2*a+1];diag[2*n]+=t*K0[(2*a)*9];diag[2*n+1]+=t*K0[(2*a+1)*9];}}
  let dm=0,cntD=0;for(let i=0;i<nd;i++)if(diag[i]>0){dm+=diag[i];cntD++;}dm/=Math.max(1,cntD);
  const pinN=ne?en[0]:0,PEN=dm*1e3;diag[2*pinN]+=PEN;diag[2*pinN+1]+=PEN;
  const u8=new Float64Array(8);
  const matvec=(x,y)=>{y.fill(0);
    for(let q=0;q<ne;q++){const n0=en[4*q],n1=en[4*q+1],n2=en[4*q+2],n3=en[4*q+3],t=et[q];
      u8[0]=x[2*n0];u8[1]=x[2*n0+1];u8[2]=x[2*n1];u8[3]=x[2*n1+1];u8[4]=x[2*n2];u8[5]=x[2*n2+1];u8[6]=x[2*n3];u8[7]=x[2*n3+1];
      for(let a=0;a<8;a++){let s=0;const o=a*8;for(let b=0;b<8;b++)s+=K0[o+b]*u8[b];s*=t;const n=en[4*q+(a>>1)];y[2*n+(a&1)]+=s;}}
    y[2*pinN]+=PEN*x[2*pinN];y[2*pinN+1]+=PEN*x[2*pinN+1];};
  const dinv=new Float64Array(nd);for(let i=0;i<nd;i++)dinv[i]=diag[i]>0?1/diag[i]:0;
  /* Two-level preconditioner. Jacobi alone needs thousands of CG steps here: the band's long, soft bending modes
     barely shrink per step. So each step also solves the problem exactly on a grid ~CF times coarser (the Galerkin
     projection P^T A P of this mesh, bilinear P, periodic around the ring), between damped-Jacobi sweeps.
     The coarse matrix is factorised once (envelope Cholesky, nodes ordered around the ring so the band is narrow;
     only the rows that close the loop are long). Symmetric smoothing keeps it a valid CG preconditioner. */
  const CF=M.cf||4,two=CF>1&&ne>0;
  const ncx=Math.max(8,Math.round(nx/CF)),ncz=Math.max(1,Math.round(nz/CF)),mz=ncz+1,ndc=2*ncx*mz;
  const pi=new Int32Array(4*Nn),pw=new Float64Array(4*Nn);
  for(let j=0;j<=nz;j++){const zc=j*ncz/nz,J0=Math.min(Math.floor(zc),ncz-1),tz=zc-J0;
    for(let i=0;i<nx;i++){const xc=i*ncx/nx,fx=Math.floor(xc),I0=fx%ncx,tx=xc-fx,I1=(I0+1)%ncx,n=4*(j*nx+i);
      pi[n]=I0*mz+J0;pw[n]=(1-tx)*(1-tz);pi[n+1]=I1*mz+J0;pw[n+1]=tx*(1-tz);
      pi[n+2]=I0*mz+J0+1;pw[n+2]=(1-tx)*tz;pi[n+3]=I1*mz+J0+1;pw[n+3]=tx*tz;}}
  let Lc=null,cst=null,cof=null,omega=0.6;
  const rc=new Float64Array(two?ndc:0),qv=new Float64Array(nd),Aq=new Float64Array(nd);
  if(two){
    /* envelope: each coarse row starts at the lowest coarse node it shares an element with */
    const sn=new Int32Array(ncx*mz);for(let c=0;c<sn.length;c++)sn[c]=c;
    const U=new Int32Array(16),W=new Float64Array(64);let nU=0;
    const gather=(qq)=>{nU=0;W.fill(0);
      for(let a=0;a<4;a++){const n=en[4*qq+a];for(let m=0;m<4;m++){const w=pw[4*n+m];if(w<=1e-12)continue;const c=pi[4*n+m];
        let u=0;while(u<nU&&U[u]!==c)u++;if(u===nU)U[nU++]=c;W[a*16+u]+=w;}}};
    for(let qq=0;qq<ne;qq++){gather(qq);let mn=1<<30;for(let u=0;u<nU;u++)if(U[u]<mn)mn=U[u];for(let u=0;u<nU;u++)if(mn<sn[U[u]])sn[U[u]]=mn;}
    cst=new Int32Array(ndc);cof=new Int32Array(ndc+1);
    for(let r=0;r<ndc;r++){cst[r]=2*sn[r>>1];cof[r+1]=cof[r]+r-cst[r]+1;}
    Lc=new Float64Array(cof[ndc]);
    const at=(r,c)=>cof[r]+c-cst[r];
    for(let qq=0;qq<ne;qq++){gather(qq);const t=et[qq];
      for(let u=0;u<nU;u++)for(let v=0;v<nU;v++){const cu=U[u],cv=U[v];if(cv>cu)continue;
        for(let k=0;k<2;k++)for(let l=0;l<2;l++){const r=2*cu+k,c=2*cv+l;if(c>r)continue;let s=0;
          for(let a=0;a<4;a++){const wa=W[a*16+u];if(!wa)continue;const o=(2*a+k)*8+l;for(let b=0;b<4;b++){const wb=W[b*16+v];if(wb)s+=wa*wb*K0[o+2*b];}}
          Lc[at(r,c)]+=t*s;}}}
    for(let m=0;m<4;m++)for(let m2=0;m2<4;m2++){const cu=pi[4*pinN+m],cv=pi[4*pinN+m2];if(cv>cu)continue;const w=pw[4*pinN+m]*pw[4*pinN+m2];
      if(w)for(let k=0;k<2;k++)Lc[at(2*cu+k,2*cv+k)]+=PEN*w;}
    /* factorise in place; rows with nothing behind them (or pivots lost to a floating piece) are replaced by their diagonal */
    for(let r=0;r<ndc;r++){const sr=cst[r],or=cof[r],d0=Lc[or+r-sr];
      for(let c=sr;c<=r;c++){const sc=cst[c],oc=cof[c],k0=sr>sc?sr:sc;let s=Lc[or+c-sr];
        for(let k=k0;k<c;k++)s-=Lc[or+k-sr]*Lc[oc+k-sc];
        if(c<r)Lc[or+c-sr]=s/Lc[oc+c-sc];
        else Lc[or+r-sr]=Math.sqrt(s>1e-9*d0?s:(d0>0?d0:1));}}
    /* smoothing weight from the largest eigenvalue of D^-1 A (power iteration) */
    for(let i=0;i<nd;i++)qv[i]=dinv[i]?Math.sin(i*12.9898)+1.5:0;let lam=1;
    for(let k=0;k<12;k++){matvec(qv,Aq);let a=0,b=0;for(let i=0;i<nd;i++){const v=Aq[i]*dinv[i];a+=v*v;b+=qv[i]*qv[i];qv[i]=v;}lam=Math.sqrt(a/(b||1));
      let mx=0;for(let i=0;i<nd;i++)if(Math.abs(qv[i])>mx)mx=Math.abs(qv[i]);if(mx>0)for(let i=0;i<nd;i++)qv[i]/=mx;}
    omega=1.2/Math.max(lam,1e-9);
  }
  const coarseSolve=()=>{const L=Lc;
    for(let r=0;r<ndc;r++){const sr=cst[r],or=cof[r];let s=rc[r];for(let k=sr;k<r;k++)s-=L[or+k-sr]*rc[k];rc[r]=s/L[or+r-sr];}
    for(let r=ndc-1;r>=0;r--){const sr=cst[r],or=cof[r];const v=rc[r]/L[or+r-sr];rc[r]=v;for(let k=sr;k<r;k++)rc[k]-=L[or+k-sr]*v;}};
  const precond=(r,z)=>{
    if(!two){for(let i=0;i<nd;i++)z[i]=r[i]*dinv[i];return;}
    for(let i=0;i<nd;i++)z[i]=omega*r[i]*dinv[i];                      /* pre-smooth */
    matvec(z,Aq);rc.fill(0);
    for(let n=0;n<Nn;n++){const rx=r[2*n]-Aq[2*n],ry=r[2*n+1]-Aq[2*n+1];if(rx===0&&ry===0)continue;
      for(let m=0;m<4;m++){const w=pw[4*n+m];if(w){const c=2*pi[4*n+m];rc[c]+=w*rx;rc[c+1]+=w*ry;}}}
    coarseSolve();                                                       /* coarse correction */
    for(let n=0;n<Nn;n++){let ux=0,uy=0;for(let m=0;m<4;m++){const w=pw[4*n+m];if(w){const c=2*pi[4*n+m];ux+=w*rc[c];uy+=w*rc[c+1];}}
      if(dinv[2*n]||dinv[2*n+1]){z[2*n]+=ux;z[2*n+1]+=uy;}}
    matvec(z,Aq);for(let i=0;i<nd;i++)z[i]+=omega*(r[i]-Aq[i])*dinv[i];  /* post-smooth */
  };
  const x=new Float64Array(nd),r=new Float64Array(nd),z=new Float64Array(nd),p=new Float64Array(nd),Ap=new Float64Array(nd);
  let fn=0;for(let i=0;i<nd;i++){r[i]=f[i];fn+=f[i]*f[i];}fn=Math.sqrt(fn)||1;
  precond(r,z);let rz=0;for(let i=0;i<nd;i++){p[i]=z[i];rz+=r[i]*z[i];}
  let it=0,rel=1;
  for(;it<maxIter;it++){
    matvec(p,Ap);let pAp=0;for(let i=0;i<nd;i++)pAp+=p[i]*Ap[i];if(!(pAp>0))break;
    const al=rz/pAp;let rn=0;for(let i=0;i<nd;i++){x[i]+=al*p[i];r[i]-=al*Ap[i];rn+=r[i]*r[i];}
    rel=Math.sqrt(rn)/fn;if(rel<tol)break;
    precond(r,z);let rz2=0;for(let i=0;i<nd;i++)rz2+=r[i]*z[i];
    const be=rz2/rz;rz=rz2;for(let i=0;i<nd;i++)p[i]=z[i]+be*p[i];
  }
  /* stress recovery: von Mises at the 4 Gauss points (max) + centre hoop stress for the cut force */
  const vm=new Float32Array(nx*nz),cut=new Float64Array(nx);
  const Bc=Bm(0,0);
  for(let q=0;q<ne;q++){const e=ae[q],t=et[q];
    for(let a=0;a<4;a++){const n=en[4*q+a];u8[2*a]=x[2*n];u8[2*a+1]=x[2*n+1];}
    const al=[0,0,0,0];for(let i=0;i<4;i++){let s=0;for(let b=0;b<8;b++)s+=Cmat[i*8+b]*u8[b];al[i]=-s;}
    let mx=0;
    for(let g=0;g<4;g++){const B=Bg[g],G=Gg[g];const ep=[1,0,0];
      for(let k=0;k<3;k++){let s=0;for(let b=0;b<8;b++)s+=B[k*8+b]*u8[b];for(let b=0;b<4;b++)s+=G[k*4+b]*al[b];ep[k]+=s;}
      const sx=D[0]*ep[0]+D[1]*ep[1],sy=D[3]*ep[0]+D[4]*ep[1],tt=D[8]*ep[2];
      const v=Math.sqrt(Math.max(sx*sx-sx*sy+sy*sy+3*tt*tt,0));if(v>mx)mx=v;}
    vm[e]=mx;
    let sxc=0;{const e0=1;let s0=0;for(let b=0;b<8;b++)s0+=Bc[b]*u8[b];const s1=(()=>{let s=0;for(let b=0;b<8;b++)s+=Bc[8+b]*u8[b];return s;})();sxc=D[0]*(e0+s0)+D[1]*s1;}
    cut[e%nx]+=sxc*t;
  }
  let Nav=0;for(let i=0;i<nx;i++)Nav+=cut[i];Nav/=nx;
  return {vm,Nav,iters:it,rel};
}

/* ---------------------------------------------------------------- element grid + analysis driver */
const FEM_STATE={job:0,worker:null,res:null,timer:0,busy:false};
function elementGrid(R){
  const S=makeSDF(R),Cm=2*Math.PI*R.rmid;
  const h=Math.max(0.16,Math.sqrt(Cm*R.Hs/26000));
  const nx=Math.max(64,Math.round(Cm/h)),hh=Cm/nx,nz=Math.max(8,Math.round(R.Hs/hh)),hz=R.Hs/nz;
  const te=new Float32Array(nx*nz),s4=new Float64Array(4),rin=R.rin,span=st.thick+0.4,NR=14,r0=rin-0.2,dR=span/NR;
  let active=0,vol=0;                       /* vol: material volume (mm³), radial samples weighted by r/rmid (unrolled at rmid) */
  for(let j=0;j<nz;j++)for(let i=0;i<nx;i++){
    let tbest=0;
    for(let q=0;q<4;q++){const u=(i+0.5+((q&1)?0.25:-0.25))/nx,y=R.Hs/2-(j+0.5+((q&2)?0.25:-0.25))*hz;
      S.planAt(u,y,s4);if(s4[0]>0.02&&s4[2]>0.02&&s4[3]>0.02)continue;
      let n=0,wr=0;for(let k=0;k<NR;k++){const r=r0+(k+0.5)*dR;if(S.combine(s4,r)<0){n++;wr+=r;}}
      vol+=wr*dR/R.rmid*hh*hz/4;
      const t=n*dR;if(t>tbest)tbest=t;}
    te[j*nx+i]=tbest;if(tbest>0)active++;
  }
  return {nx,nz,hh,hz,te,active,vol};
}
function structureChanged(plan,cc){
  const J=RING.joints,weak=J.filter(j=>j.weak||(j.closing&&j.bar)),bars=J.filter(j=>j.barOn);
  emit('structure',{mode:plan.mode,joints:J.length,weak:weak.length,need:J.filter(j=>j.need).length,bars:bars.length});
  RING.nComp=cc.comps;
  clearTimeout(FEM_STATE.timer);emit('analysis',{state:'busy'});
  if(RING.needKey)return;                         /* the bar check is running: its answer starts the preview (needArrived) */
  FEM_STATE.timer=setTimeout(runAnalysis,30);    /* rebuilds are already debounced; the solve runs in a worker */
}
function runAnalysis(){
  if(!RING)return;const R=RING,job=++FEM_STATE.job;
  if(FEM_STATE.worker){FEM_STATE.worker.terminate();FEM_STATE.worker=null;}
  const grid=elementGrid(R);
  emit('volume',{mm3:grid.vol});
  const msg={nx:grid.nx,nz:grid.nz,te:grid.te,maxIter:800,tol:2e-6,cf:3};   /* cf: coarse-grid factor of the two-level preconditioner */
  const done=(res)=>{if(job!==FEM_STATE.job)return;FEM_STATE.res=Object.assign({grid,R,job},res);FEM_STATE.busy=false;applyStress();};
  FEM_STATE.busy=true;
  let ran=false;
  try{
    const src='const solve='+femSolve.toString()+';onmessage=e=>{postMessage(solve(e.data))}';
    const w=new Worker(URL.createObjectURL(new Blob([src],{type:'text/javascript'})));
    FEM_STATE.worker=w;ran=true;
    w.onmessage=e=>{w.terminate();if(FEM_STATE.worker===w)FEM_STATE.worker=null;done(e.data);};
    w.onerror=()=>{w.terminate();if(FEM_STATE.worker===w)FEM_STATE.worker=null;setTimeout(()=>done(femSolve(msg)),20);};
    w.postMessage(msg);
  }catch(e){}
  if(!ran)setTimeout(()=>done(femSolve(msg)),30);
}
/* convert the unit-load solution into physical stress for the chosen metal + squeeze, upload the heat texture, write the report */
function applyStress(){
  const F=FEM_STATE.res;if(!F||!RING||F.R!==RING)return;
  const {grid,vm,Nav}=F,mt=METALS[st.metal],R=RING;
  const capMM=R.cap/R.ppm,t=st.thick;
  const refStress=Nav/((capMM/grid.hh)*t);                       /* unit-load nominal stress of a full-height band */
  const broken=!(refStress>1e-9)||R.nComp>1;
  const Mmax=0.318*st.load*R.rmid;                                /* N·mm, diametral squeeze of a thin ring */
  const sNom=6*Mmax/(capMM*t*t);                                  /* MPa: outer-fibre bending stress in a solid full-height band */
  const k=broken?0:sNom/(refStress*mt.yld);
  const n=grid.nx*grid.nz,util=new Float32Array(n),vals=[];
  /* hot-spot averaging: sharp raster corners are mathematically singular in FE, so average over ~0.4 mm (as engineers do) */
  const rb=Math.max(1,Math.round(0.4/grid.hh)),sm=new Float32Array(n),nxg=grid.nx,nzg=grid.nz,tm=grid.te;
  const tmp=new Float32Array(n),wt=new Float32Array(n);
  for(let j=0;j<nzg;j++)for(let i=0;i<nxg;i++){const e=j*nxg+i;if(tm[e]<=0)continue;let a=0,c=0;for(let d=-rb;d<=rb;d++){const e2=j*nxg+((i+d+nxg)%nxg);if(tm[e2]>0){a+=vm[e2];c++;}}tmp[e]=a/c;}
  for(let j=0;j<nzg;j++)for(let i=0;i<nxg;i++){const e=j*nxg+i;if(tm[e]<=0)continue;let a=0,c=0;for(let d=-rb;d<=rb;d++){const j2=j+d;if(j2<0||j2>=nzg)continue;const e2=j2*nxg+i;if(tm[e2]>0){a+=tmp[e2];c++;}}sm[e]=a/c;}
  for(let e=0;e<n;e++){if(grid.te[e]>0){const v=sm[e]*k;util[e]=v;vals.push(v);}}
  gl.bindTexture(gl.TEXTURE_2D,stressTex);gl.texImage2D(gl.TEXTURE_2D,0,gl.R16F,grid.nx,grid.nz,0,gl.RED,gl.FLOAT,util);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.REPEAT);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  const sfv0=null;vals.sort((a,b)=>a-b);const peakU=vals.length?vals[Math.min(vals.length-1,Math.floor(vals.length*0.997))]:0,medU=vals.length?vals[(vals.length*0.5)|0]:0;
  /* per-joint peaks */
  let worst=null;
  for(const j of R.joints){const cx=((j.x/R.W)%1+1)%1*grid.nx,w=Math.max(2,Math.round(1.1/grid.hh));let pk=0;
    for(let di=-w;di<=w;di++){const i=(((Math.round(cx)+di)%grid.nx)+grid.nx)%grid.nx;for(let jr=0;jr<grid.nz;jr++){const v=util[jr*grid.nx+i];if(v>pk)pk=v;}}
    j.util=pk;if(!worst||pk>worst.util)worst=j;}
  RING.analysis={peakU,medU,broken,sNom,F:st.load,sf:sfv0};RING.utilField=util;RING.utilGrid={nx:grid.nx,nz:grid.nz,te:grid.te};
  const sfv=peakU>0?1/peakU:Infinity;
  const nBars=R.joints.filter(j=>j.barOn).length,nWeak=R.joints.filter(j=>j.need&&!j.barOn&&!j.connOn).length;
  emit('analysis',{state:'done',verdict:broken?'broken':sfv>=1.5?'good':sfv>=1?'marginal':'weak',broken,safety:sfv,
    peakMPa:Math.round(peakU*mt.yld),load:st.load,yieldMPa:mt.yld,bars:nBars,weakUnreinforced:nWeak,
    worst:worst&&R.joints.length?{a:worst.a,b:worst.b,mpa:Math.round(worst.util*mt.yld),bar:!!(worst.barOn||worst.connOn)}:null});
  if(st.heat)resetAccum();                       /* the stress texture is only visible with the heat map on */
}

/* ---------------------------------------------------------------- STL export (surface nets on the exact preview SDF) */
const yieldMicro=()=>new Promise(r=>setTimeout(r,0));
async function buildMesh(R,hT,progress){
  const S=makeSDF(R),rin=R.rin,thick=st.thick;
  const Cm=2*Math.PI*R.rmid,Ni=Math.max(96,Math.round(Cm/hT)),hz=hT;
  const zTop=R.Hs/2+hz,Nj=Math.ceil((R.Hs+2*hz)/hz)+2;
  const dr=Math.min(hT,0.09),padR=(Math.ceil(0.45/dr)+0.5)*dr,r0=rin-padR,Nk=Math.ceil((thick+2*padR)/dr)+2;
  const f=new Float32Array(Ni*Nj*Nk),s4=new Float64Array(4);
  for(let i=0;i<Ni;i++){
    for(let j=0;j<Nj;j++){S.planAt(i/Ni,zTop-j*hz,s4);const o=(i*Nj+j)*Nk;for(let k=0;k<Nk;k++)f[o+k]=S.combine(s4,r0+k*dr);}
    if((i&31)===0){progress&&progress(0.05+0.25*i/Ni);await yieldMicro();}
  }
  const NJ=Nj-1,NK=Nk-1,vid=new Int32Array(Ni*NJ*NK).fill(-1);
  const F=(i,j,k)=>f[(((i%Ni)+Ni)%Ni*Nj+j)*Nk+k];
  const cor=[[0,0,0],[1,0,0],[0,1,0],[1,1,0],[0,0,1],[1,0,1],[0,1,1],[1,1,1]];
  const edges=[];for(let c=0;c<8;c++)for(let b=0;b<3;b++){const bit=1<<b;if(!(c&bit))edges.push([c,c|bit]);}
  const vx=[],vy=[],vz=[];const cv=new Float64Array(8);
  for(let i=0;i<Ni;i++){
    for(let j=0;j<NJ;j++)for(let k=0;k<NK;k++){
      let m=0;for(let c=0;c<8;c++){const v=F(i+cor[c][0],j+cor[c][1],k+cor[c][2]);cv[c]=v;if(v<0)m|=1<<c;}
      if(m===0||m===255)continue;
      let sx=0,sy=0,sz=0,n=0;
      for(const [a,b] of edges){const ia=(m>>a)&1,ib=(m>>b)&1;if(ia===ib)continue;const t=cv[a]/(cv[a]-cv[b]);
        sx+=cor[a][0]+t*(cor[b][0]-cor[a][0]);sy+=cor[a][1]+t*(cor[b][1]-cor[a][1]);sz+=cor[a][2]+t*(cor[b][2]-cor[a][2]);n++;}
      vid[(i*NJ+j)*NK+k]=vx.length;vx.push(i+sx/n);vy.push(j+sy/n);vz.push(k+sz/n);
    }
    if((i&31)===0){progress&&progress(0.30+0.2*i/Ni);await yieldMicro();}
  }
  /* quads around every sign-changing grid edge */
  const tri=[];const V=(i,j,k)=>{if(j<0||k<0||j>=NJ||k>=NK)return -1;return vid[(((i%Ni)+Ni)%Ni*NJ+j)*NK+k];};
  const ring=[[-1,-1],[0,-1],[0,0],[-1,0]];
  const pushQuad=(q,flip)=>{if(q[0]<0||q[1]<0||q[2]<0||q[3]<0)return;if(flip)q.reverse();tri.push(q[0],q[1],q[2],q[0],q[2],q[3]);};
  for(let i=0;i<Ni;i++){
    for(let j=0;j<Nj;j++)for(let k=0;k<Nk;k++){
      const f0=f[(i*Nj+j)*Nk+k],in0=f0<0;
      if(j<Nj-1&&k<Nk-1){}
      /* X edge */
      {const f1=F(i+1,j,k);if((f1<0)!==in0){const q=ring.map(([b,c])=>V(i,j+b,k+c));pushQuad(q,!in0);}}
      /* Y edge: (b,c)=(Z,X) */
      if(j<Nj-1){const f1=f[(i*Nj+j+1)*Nk+k];if((f1<0)!==in0){const q=ring.map(([b,c])=>V(i+c,j,k+b));pushQuad(q,!in0);}}
      /* Z edge: (b,c)=(X,Y) */
      if(k<Nk-1){const f1=f[(i*Nj+j)*Nk+k+1];if((f1<0)!==in0){const q=ring.map(([b,c])=>V(i+b,j+c,k));pushQuad(q,!in0);}}
    }
    if((i&31)===0){progress&&progress(0.5+0.1*i/Ni);await yieldMicro();}
  }
  /* physical positions, projected onto the true surface */
  const nv=vx.length,P=new Float32Array(nv*3),RAW=new Float32Array(nv*3);
  for(let v=0;v<nv;v++){
    let a=2*Math.PI*vx[v]/Ni-Math.PI,y=zTop-vy[v]*hz,r=r0+vz[v]*dr;
    let x=r*Math.sin(a),z=r*Math.cos(a);
    RAW[3*v]=x;RAW[3*v+1]=-z;RAW[3*v+2]=y;
    for(let it=0;it<2;it++){
      const e=0.006,f0=S.sdfAt(x,y,z),gx=(S.sdfAt(x+e,y,z)-S.sdfAt(x-e,y,z))/(2*e),gy=(S.sdfAt(x,y+e,z)-S.sdfAt(x,y-e,z))/(2*e),gz=(S.sdfAt(x,y,z+e)-S.sdfAt(x,y,z-e))/(2*e);
      const g2=gx*gx+gy*gy+gz*gz;if(g2<0.2)break;let dx=-f0*gx/g2,dy=-f0*gy/g2,dz=-f0*gz/g2;const L=Math.hypot(dx,dy,dz),cap=0.5*hT;if(L>cap){const k=cap/L;dx*=k;dy*=k;dz*=k;}
      x+=dx;y+=dy;z+=dz;
    }
    /* local (x, y=axis, z) -> printer frame: X=x, Y=-z, Z=y  (a proper rotation) */
    P[3*v]=x;P[3*v+1]=-z;P[3*v+2]=y;
    if((v&16383)===0){progress&&progress(0.6+0.3*v/nv);await yieldMicro();}
  }
  /* the projection can land two neighbouring vertices on the very same point (a zero-area sliver, which slicers merge into a non-manifold edge):
     nudge any such vertex a hair back toward its un-projected position so every vertex stays distinct */
  {const q=1/4e-4,seen=new Map();let moved=0;
   for(let v=0;v<nv;v++){
     for(let pass=0;pass<4;pass++){
       const key=Math.round(P[3*v]*q)+','+Math.round(P[3*v+1]*q)+','+Math.round(P[3*v+2]*q);
       if(!seen.has(key)){seen.set(key,v);break;}
       const bl=[0.06,0.2,0.5,1][pass];moved++;
       for(let a=0;a<3;a++)P[3*v+a]+=bl*(RAW[3*v+a]-P[3*v+a]);
     }}
   M_DBG.moved=moved;}
  return {P,T:Int32Array.from(tri),nv};
}
const M_DBG={};
/* orientation, cleanup, watertightness report */
const EK=(a,b,nv)=>a<b?a*nv+b:b*nv+a;
function edgeMap(T,nv){const em=new Map(),nt=T.length/3;
  for(let t=0;t<nt;t++)for(let e=0;e<3;e++){const a=T[3*t+e],b=T[3*t+(e+1)%3],k=EK(a,b,nv),add=1024+(a<b?1:0),o=em.get(k);em.set(k,o===undefined?add:o+add);}
  return em;}
const edgeOK=v=>Math.floor(v/1024)===2&&(v%1024)===1;
function meshStats(P,T,nv){
  const nt=T.length/3,em=edgeMap(T,nv);let nonMan=0,boundary=0,degen=0;
  const par=new Int32Array(nv);for(let i=0;i<nv;i++)par[i]=i;const fd=x=>{while(par[x]!==x){par[x]=par[par[x]];x=par[x];}return x;};
  for(let t=0;t<nt;t++){
    const a=3*T[3*t],b=3*T[3*t+1],c=3*T[3*t+2];
    const ux=P[b]-P[a],uy=P[b+1]-P[a+1],uz=P[b+2]-P[a+2],vx=P[c]-P[a],vy=P[c+1]-P[a+1],vz=P[c+2]-P[a+2];
    const cx=uy*vz-uz*vy,cy=uz*vx-ux*vz,cz=ux*vy-uy*vx;if(cx*cx+cy*cy+cz*cz<1e-12)degen++;
    for(let e=0;e<3;e++){const ra=fd(T[3*t+e]),rb=fd(T[3*t+(e+1)%3]);if(ra!==rb)par[ra]=rb;}}
  for(const [,v] of em){if(!edgeOK(v)){if(Math.floor(v/1024)===1)boundary++;else nonMan++;}}
  const roots=new Set();for(let t=0;t<nt;t++)roots.add(fd(T[3*t]));
  return {boundary,nonManifold:nonMan,shells:roots.size,degen};
}
function volumeOf(P,T){let s=0;for(let t=0;t<T.length/3;t++){const a=3*T[3*t],b=3*T[3*t+1],c=3*T[3*t+2];
  s+=P[a]*(P[b+1]*P[c+2]-P[b+2]*P[c+1])-P[a+1]*(P[b]*P[c+2]-P[b+2]*P[c])+P[a+2]*(P[b]*P[c+1]-P[b+1]*P[c]);}return s/6;}
/* Where two sheets touch inside one voxel the surface-net leaves an edge shared by 4 faces (or a vertex pinched between two sheets).
   Pair the faces around every such edge by orientation, then give every separate fan of faces its own copy of the vertex
   (copies nudged a few microns apart so a slicer's vertex welding cannot re-merge them). Result: a proper 2-manifold. */
function repairNonManifold(P,T,nv,shift){shift=shift||0;
  const nt=T.length/3,em=edgeMap(T,nv),aff=new Uint8Array(nv);let nbad=0;
  for(const [k,v] of em)if(!edgeOK(v)){nbad++;aff[Math.floor(k/nv)]=1;aff[k%nv]=1;}
  if(!nbad)return {P,T,nv,fixed:0,copies:0};
  const ent=new Map();
  for(let t=0;t<nt;t++)for(let e=0;e<3;e++){const a=T[3*t+e],b=T[3*t+(e+1)%3];if(!aff[a]&&!aff[b])continue;const k=EK(a,b,nv);let l=ent.get(k);if(!l){l=[];ent.set(k,l);}l.push(3*t+e);}
  const par=new Int32Array(3*nt);for(let i=0;i<par.length;i++)par[i]=i;const fd=x=>{while(par[x]!==x){par[x]=par[par[x]];x=par[x];}return x;},un=(x,y)=>{x=fd(x);y=fd(y);if(x!==y)par[x]=y;};
  let unresolved=0;
  for(const [k,l] of ent){
    const lo=k%nv,hi=Math.floor(k/nv);
    const A=Math.min(lo,hi),B=Math.max(lo,hi),fw=[],bw=[];
    for(const id of l){const t=(id/3)|0,e=id%3;(T[3*t+e]===A?fw:bw).push(id);}
    if(fw.length!==bw.length||!fw.length){unresolved++;continue;}
    if(fw.length>1){
      const ax=[P[3*B]-P[3*A],P[3*B+1]-P[3*A+1],P[3*B+2]-P[3*A+2]],al=Math.hypot(...ax);ax[0]/=al;ax[1]/=al;ax[2]/=al;
      const h=Math.abs(ax[0])<0.9?[1,0,0]:[0,1,0];let r0=[ax[1]*h[2]-ax[2]*h[1],ax[2]*h[0]-ax[0]*h[2],ax[0]*h[1]-ax[1]*h[0]];const rl=Math.hypot(...r0);r0=r0.map(x=>x/rl);
      const r1=[ax[1]*r0[2]-ax[2]*r0[1],ax[2]*r0[0]-ax[0]*r0[2],ax[0]*r0[1]-ax[1]*r0[0]];
      const ang=id=>{const t=(id/3)|0,e=id%3,c=T[3*t+(e+2)%3];let w=[P[3*c]-P[3*A],P[3*c+1]-P[3*A+1],P[3*c+2]-P[3*A+2]];const d=w[0]*ax[0]+w[1]*ax[1]+w[2]*ax[2];w=[w[0]-d*ax[0],w[1]-d*ax[1],w[2]-d*ax[2]];
        return Math.atan2(w[0]*r1[0]+w[1]*r1[1]+w[2]*r1[2],w[0]*r0[0]+w[1]*r0[1]+w[2]*r0[2]);};
      fw.sort((x,y)=>ang(x)-ang(y));bw.sort((x,y)=>ang(x)-ang(y));
    }
    for(let i=0;i<fw.length;i++){const f=fw[i],b=bw[(i+shift)%bw.length],tf=(f/3)|0,ef=f%3,tb=(b/3)|0,eb=b%3;
      if(aff[A])un(3*tf+ef,3*tb+(eb+1)%3);
      if(aff[B])un(3*tf+(ef+1)%3,3*tb+eb);}
  }
  /* new vertex ids per fan */
  const first=new Int32Array(nv).fill(-1),idOf=new Map(),Tn=new Int32Array(T.length);let m=nv;const extra=[];
  for(let t=0;t<nt;t++)for(let k=0;k<3;k++){const v=T[3*t+k];let nid=v;
    if(aff[v]){const r=fd(3*t+k);if(first[v]<0)first[v]=r;else if(first[v]!==r){nid=idOf.get(r);if(nid===undefined){nid=m++;idOf.set(r,nid);extra.push(v);}}}
    Tn[3*t+k]=nid;}
  const P2=new Float32Array(m*3);P2.set(P);for(let i=0;i<extra.length;i++){const v=extra[i];P2[3*(nv+i)]=P[3*v];P2[3*(nv+i)+1]=P[3*v+1];P2[3*(nv+i)+2]=P[3*v+2];}
  /* nudge every copy of a split vertex toward the centroid of its own fan */
  const split=new Uint8Array(m);for(let i=0;i<extra.length;i++){split[extra[i]]=1;split[nv+i]=1;}
  const cs=new Float64Array(m*3),cn=new Float64Array(m);
  for(let t=0;t<nt;t++){const a=Tn[3*t],b=Tn[3*t+1],c=Tn[3*t+2];
    const cx=(P2[3*a]+P2[3*b]+P2[3*c])/3,cy=(P2[3*a+1]+P2[3*b+1]+P2[3*c+1])/3,cz=(P2[3*a+2]+P2[3*b+2]+P2[3*c+2])/3;
    for(const v of [a,b,c])if(split[v]){cs[3*v]+=cx;cs[3*v+1]+=cy;cs[3*v+2]+=cz;cn[v]++;}}
  for(let v=0;v<m;v++)if(split[v]&&cn[v]){const dx=cs[3*v]/cn[v]-P2[3*v],dy=cs[3*v+1]/cn[v]-P2[3*v+1],dz=cs[3*v+2]/cn[v]-P2[3*v+2],L=Math.hypot(dx,dy,dz);
    if(L>1e-9){const d=0.004/L;P2[3*v]+=dx*d;P2[3*v+1]+=dy*d;P2[3*v+2]+=dz*d;}}
  return {P:P2,T:Tn,nv:m,fixed:nbad,copies:extra.length,unresolved};
}
function finishMesh(M){
  let P=M.P,nv=M.nv,T=Int32Array.from(M.T);
  {const keep=[];for(let t=0;t<T.length/3;t++){const a=T[3*t],b=T[3*t+1],c=T[3*t+2];if(a!==b&&b!==c&&a!==c)keep.push(a,b,c);}T=Int32Array.from(keep);}
  let sts=meshStats(P,T,nv),repair={fixed:0,copies:0};
  for(let pass=0;pass<5&&(sts.boundary||sts.nonManifold);pass++){
    const R=repairNonManifold(P,T,nv,pass);if(pass===0)repair.fixed=R.fixed;repair.copies+=R.copies;P=R.P;T=R.T;nv=R.nv;sts=meshStats(P,T,nv);}
  /* last pass: any two vertices left on identical coordinates are pushed a few microns apart (slicers weld by position) */
  {const q=1/2e-4;for(let it=0;it<4;it++){const seen=new Map(),dup=[];
    for(let v=0;v<nv;v++){const key=Math.round(P[3*v]*q)+','+Math.round(P[3*v+1]*q)+','+Math.round(P[3*v+2]*q);if(seen.has(key))dup.push(v);else seen.set(key,v);}
    if(!dup.length)break;
    const isD=new Uint8Array(nv);for(const v of dup)isD[v]=1;const cs=new Float64Array(nv*3),cn=new Float64Array(nv);
    for(let t=0;t<T.length/3;t++){const a=T[3*t],b=T[3*t+1],c=T[3*t+2];
      const cx=(P[3*a]+P[3*b]+P[3*c])/3,cy=(P[3*a+1]+P[3*b+1]+P[3*c+1])/3,cz=(P[3*a+2]+P[3*b+2]+P[3*c+2])/3;
      for(const v of [a,b,c])if(isD[v]){cs[3*v]+=cx;cs[3*v+1]+=cy;cs[3*v+2]+=cz;cn[v]++;}}
    for(const v of dup)if(cn[v]){const dx=cs[3*v]/cn[v]-P[3*v],dy=cs[3*v+1]/cn[v]-P[3*v+1],dz=cs[3*v+2]/cn[v]-P[3*v+2],L=Math.hypot(dx,dy,dz);
      if(L>1e-9){const d=0.003*(it+1)/L;P[3*v]+=dx*d;P[3*v+1]+=dy*d;P[3*v+2]+=dz*d;}else P[3*v]+=0.003*(it+1);}
  }sts=meshStats(P,T,nv);}
  if(sts.boundary||sts.nonManifold){const em=edgeMap(T,nv),L=[];for(const [k,v] of em)if(!edgeOK(v)&&L.length<4){const a=Math.floor(k/nv),b=k%nv;L.push({cnt:Math.floor(v/1024),fw:v%1024,A:[...P.slice(3*a,3*a+3)].map(x=>+x.toFixed(3)),B:[...P.slice(3*b,3*b+3)].map(x=>+x.toFixed(3))});}window.__badE=L;}
  let V=volumeOf(P,T);if(V<0){for(let t=0;t<T.length/3;t++){const b=T[3*t+1];T[3*t+1]=T[3*t+2];T[3*t+2]=b;}V=-V;}
  let mn=[1e9,1e9,1e9],mx=[-1e9,-1e9,-1e9];for(let i=0;i<nv;i++)for(let a=0;a<3;a++){const v=P[3*i+a];if(v<mn[a])mn[a]=v;if(v>mx[a])mx[a]=v;}
  for(let i=0;i<nv;i++)P[3*i+2]-=mn[2];   /* sit the ring on the build plate */
  return {P,T,nt:T.length/3,volume:V,boundary:sts.boundary,nonManifold:sts.nonManifold,shells:sts.shells,degen:sts.degen,repaired:repair.fixed,copies:repair.copies,size:[mx[0]-mn[0],mx[1]-mn[1],mx[2]-mn[2]]};
}
function writeSTL(P,T,name){
  const nt=T.length/3,buf=new ArrayBuffer(84+50*nt),dv=new DataView(buf);
  const hd='Lettered ring - '+name;for(let i=0;i<80;i++)dv.setUint8(i,i<hd.length?hd.charCodeAt(i)&127:32);
  dv.setUint32(80,nt,true);let o=84;
  for(let t=0;t<nt;t++){const a=3*T[3*t],b=3*T[3*t+1],c=3*T[3*t+2];
    const ux=P[b]-P[a],uy=P[b+1]-P[a+1],uz=P[b+2]-P[a+2],vx=P[c]-P[a],vy=P[c+1]-P[a+1],vz=P[c+2]-P[a+2];
    let nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx;const L=Math.hypot(nx,ny,nz)||1;nx/=L;ny/=L;nz/=L;
    dv.setFloat32(o,nx,true);dv.setFloat32(o+4,ny,true);dv.setFloat32(o+8,nz,true);o+=12;
    for(const q of [a,b,c]){dv.setFloat32(o,P[q],true);dv.setFloat32(o+4,P[q+1],true);dv.setFloat32(o+8,P[q+2],true);o+=12;}
    dv.setUint16(o,0,true);o+=2;}
  return buf;
}
/* --- delivery: the artifact viewer only lets pages save files through claude.use('downloads'), whose allowlist has no .stl, so the STL travels inside a .zip.
   Outside the viewer (no window.claude) a plain .stl download is used. */
const CRC_T=(()=>{const t=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xEDB88320^(c>>>1):c>>>1;t[n]=c>>>0;}return t;})();
const crc32=u8=>{let c=0xFFFFFFFF;for(let i=0;i<u8.length;i++)c=CRC_T[(c^u8[i])&255]^(c>>>8);return (c^0xFFFFFFFF)>>>0;};
async function zipOne(name,u8){
  let comp=u8,method=0;
  if(typeof CompressionStream!=='undefined'){try{comp=new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());method=8;}catch(e){comp=u8;method=0;}}
  const nb=new TextEncoder().encode(name),n=nb.length,crc=crc32(u8),cs=comp.length,us=u8.length,DATE=0x21;
  const lh=new DataView(new ArrayBuffer(30));lh.setUint32(0,0x04034b50,true);lh.setUint16(4,20,true);lh.setUint16(6,0x0800,true);lh.setUint16(8,method,true);lh.setUint16(10,0,true);lh.setUint16(12,DATE,true);
  lh.setUint32(14,crc,true);lh.setUint32(18,cs,true);lh.setUint32(22,us,true);lh.setUint16(26,n,true);lh.setUint16(28,0,true);
  const ch=new DataView(new ArrayBuffer(46));ch.setUint32(0,0x02014b50,true);ch.setUint16(4,20,true);ch.setUint16(6,20,true);ch.setUint16(8,0x0800,true);ch.setUint16(10,method,true);ch.setUint16(12,0,true);ch.setUint16(14,DATE,true);
  ch.setUint32(16,crc,true);ch.setUint32(20,cs,true);ch.setUint32(24,us,true);ch.setUint16(28,n,true);ch.setUint32(42,0,true);
  const eo=new DataView(new ArrayBuffer(22));eo.setUint32(0,0x06054b50,true);eo.setUint16(8,1,true);eo.setUint16(10,1,true);eo.setUint32(12,46+n,true);eo.setUint32(16,30+n+cs,true);
  return new Blob([lh,nb,comp,ch,nb,eo],{type:'application/zip'});
}
let LAST=null;
async function deliverSTL(){
  const L=LAST;if(!L)return {how:'none'};
  let dl=null;try{if(window.claude&&typeof window.claude.use==='function')dl=await window.claude.use('downloads');}catch(e){dl=null;}
  if(!dl){const url=URL.createObjectURL(new Blob([L.buf],{type:'model/stl'})),a=document.createElement('a');a.href=url;a.download=L.fn;document.body.appendChild(a);a.click();setTimeout(()=>{a.remove();URL.revokeObjectURL(url);},4000);return {how:'file',name:L.fn};}
  const zn=L.fn.replace(/\.stl$/,'.zip');
  try{const z=await zipOne(L.fn,new Uint8Array(L.buf));await dl.save({filename:zn,data:z});return {how:'saved',name:zn};}
  catch(e){const c=e&&e.code;return {how:c==='declined'?'declined':c==='rate_limited'?'busy':'blocked',name:zn,code:c};}
}
let stlBusy=false;
/* The mesh build is pure number-crunching, so it runs in a Web Worker (the page stays responsive); if workers are unavailable it falls back to the main thread. */
function meshWorkerSource(){
  return ['const window=self;let st={};',
    'const barT='+barT.toString()+';',
    'const grvD=()=>st.bevel?Math.min(0.24,0.13*st.thick):0;',
    'const yieldMicro=()=>new Promise(r=>setTimeout(r,0));','const M_DBG={};',
    'const EK='+EK.toString()+';','const edgeOK='+edgeOK.toString()+';',
    sdTri,makeSDF,buildMesh,edgeMap,meshStats,volumeOf,repairNonManifold,finishMesh,writeSTL].map(f=>typeof f==='string'?f:f.toString()).concat([
    'onmessage=async e=>{const m=e.data;try{st=m.st;const R={data:m.data,W:m.W,H:m.H,Hs:m.Hs,rmid:m.rmid,rin:m.rin};',
    'const M=await buildMesh(R,m.hT,p=>postMessage({p}));postMessage({p:0.92});const F=finishMesh(M);const buf=writeSTL(F.P,F.T,m.name);',
    'delete F.P;delete F.T;postMessage({done:{buf,F}},[buf]);}catch(err){postMessage({err:String(err&&err.message||err)});}};']).join('\n');
}
function meshJob(R,hT,name,progress){
  const direct=async()=>{const M=await buildMesh(R,hT,progress);progress(0.92);await yieldMicro();const F=finishMesh(M);const buf=writeSTL(F.P,F.T,name);delete F.P;delete F.T;return {buf,F};};
  return new Promise(resolve=>{
    let w=null,settled=false;
    const fall=()=>{if(settled)return;settled=true;try{w&&w.terminate();}catch(e){}resolve(direct().catch(err=>({err})));};
    try{
      w=new Worker(URL.createObjectURL(new Blob([meshWorkerSource()],{type:'text/javascript'})));
      w.onmessage=e=>{const m=e.data;if(m.p!==undefined){progress(m.p);return;}
        if(m.done){settled=true;w.terminate();resolve(m.done);}
        else if(m.err){settled=true;w.terminate();resolve({err:new Error(m.err)});}};
      w.onerror=()=>fall();
      w.postMessage({st:{thick:st.thick,bevel:st.bevel},data:R.data,W:R.W,H:R.H,Hs:R.Hs,rmid:R.rmid,rin:R.rin,hT,name});
    }catch(e){fall();}
  });
}
async function exportSTL(hT){
  if(stlBusy||!RING)return null;stlBusy=true;
  const prog=p=>{emit('stl',{phase:'progress',progress:p});};
  let stats=null;
  try{
    prog(0);await yieldMicro();await buildSettled();await needWait();   /* a design just set is built, and its automatic bars are settled */
    const R=RING,mt=METALS[st.metal];
    const nm=(st.text.trim().replace(/[^A-Z0-9]+/g,'-').replace(/^-|-$/g,'')||'RING')+'_UK-'+ukLabel(st.uk).replace('½','-half');
    const job=meshJob(R,hT||0.08,nm,prog);
    const res=await job;
    if(res.err)throw res.err;
    const F=res.F,buf=res.buf;
    const fn=`lettered_${nm}.stl`;LAST={fn,buf};
    const dres=await deliverSTL();window.__lastDeliver=dres;
    const cm3=F.volume/1000,grams=cm3*mt.dens,ok=F.boundary===0&&F.nonManifold===0&&F.shells===1&&F.volume>0;
    stats={repaired:F.repaired,copies:F.copies,degenerate:F.degen,triangles:F.nt,volume_mm3:F.volume,boundaryEdges:F.boundary,nonManifoldEdges:F.nonManifold,shells:F.shells,size:F.size,grams,ok,file:fn,bytes:buf.byteLength};
    emit('stl',{phase:'done',stats,delivery:dres});
  }catch(e){console.error(e);emit('stl',{phase:'error',message:e.message});}
  stlBusy=false;return stats;
}
