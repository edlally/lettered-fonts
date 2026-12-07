(()=>{
'use strict';
/* Lettered ring engine (headless).
   The page loads this script, then calls  RingEngines.lettered.mount({canvas, overlay, initial, insets, on})  and drives the
   returned api with  api.set({...}).  Everything it reports goes through  on(type, data):
     ready · busy · ring · structure · analysis · volume · samples · stl · interact · hover · select · params · error
   See HANDOFF.md §10 for the full contract. */
const ENGINE={id:'lettered',version:3};
let host={on:null},mounted=false;
const emit=(type,data)=>{if(host.on)try{host.on(type,data);}catch(e){console.error(e);}};
/* ---------------------------------------------------------------- fonts */
/* lower: the style is drawn in lower case (the text itself stays in capitals: the site, links and bags store it so).
   borrow: characters the font lacks, drawn from another style, slanted to sit with the italic */
const FONTS={
  archivo:{label:'Block',b64:'__F_ARCHIVO__'},
  helvetica:{label:'Italic',b64:'__F_HELVETICA__',lower:true,borrow:{chars:'+#',from:'archivo',skew:0.2}}
};
const FALL={archivo:'"Arial Black",Impact,sans-serif',helvetica:'"Helvetica Neue",Helvetica,Arial,sans-serif'};
const fam=k=>`"RF-${k}",${FALL[k]}`;
let fontsP=null;const fontsReady=()=>fontsP||(fontsP=loadFonts());
async function loadFonts(){
  await Promise.all(Object.keys(FONTS).map(async k=>{
    try{
      const bin=Uint8Array.from(atob(FONTS[k].b64),c=>c.charCodeAt(0));
      const ff=new FontFace('RF-'+k,bin.buffer);
      await ff.load(); document.fonts.add(ff);
    }catch(e){console.warn('font failed',k,e)}
  }));
  fontsLoaded=true;
}
let fontsLoaded=false;
/* ---------------------------------------------------------------- state */
const st={text:'SOFT',repeat:false,font:'archivo',gap:'low',uk:13,width:5,thick:1.8,shank:45,bandFit:true,
  metal:'yellow18',finish:'polished',surface:'studio',pose:'lying',dof:0.45,exposure:1,bars:true,bevel:true,heat:false,load:20,lens:'standard',fov:170,
  conns:[],noBars:[]};
/* UK (BS 6820) ring sizes: A = 0, B = 1, ... in half-size steps; inside circumference 37.5 mm + 1.25 mm a size */
const ukDiameter=k=>(37.5+1.25*k)/Math.PI;
const usToUk=us=>Math.round(((11.63+0.8128*us)*Math.PI-37.5)/1.25*2)/2;
const ukLabel=k=>{const i=Math.floor(k),l='ABCDEFGHIJKLMNOPQRSTUVWXYZ';return (i<26?l[i]:'Z+'+(i-25))+(k-i>=0.5?'½':'');};
/* one entry per colour + grade. f0 = reflectance at normal incidence (lower carats are paler, 22ct is richer);
   yld = yield strength in MPa of the cast alloy, used for the stress view; dens in g/cm³ */
const METALS={
  yellow9:{n:'9ct yellow gold',f0:[0.94,0.78,0.48],yld:280,dens:11.1,c:'linear-gradient(135deg,#fbecc0,#d2ae62 55%,#8a6a2c)'},
  yellow14:{n:'14ct yellow gold',f0:[0.97,0.76,0.39],yld:250,dens:13.0,c:'linear-gradient(135deg,#feeab4,#d6aa4c 55%,#8c6824)'},
  yellow18:{n:'18ct yellow gold',f0:[1.0,0.74,0.30],yld:170,dens:15.5,c:'linear-gradient(135deg,#ffe9a8,#d9a63a 55%,#8f661b)'},
  yellow22:{n:'22ct yellow gold',f0:[1.0,0.70,0.22],yld:110,dens:17.8,c:'linear-gradient(135deg,#ffe49a,#dc9c26 55%,#8f5e10)'},
  white9:{n:'9ct white gold',f0:[0.87,0.85,0.80],yld:290,dens:11.9,c:'linear-gradient(135deg,#fbfaf6,#c9c3b6 55%,#88837a)'},
  white18:{n:'18ct white gold',f0:[0.90,0.88,0.84],yld:200,dens:15.6,c:'linear-gradient(135deg,#ffffff,#cfcac1 55%,#8d8981)'},
  rose9:{n:'9ct rose gold',f0:[0.95,0.60,0.48],yld:300,dens:11.1,c:'linear-gradient(135deg,#ffdccd,#d99c88 55%,#8f5a48)'},
  rose18:{n:'18ct rose gold',f0:[0.95,0.55,0.42],yld:190,dens:15.1,c:'linear-gradient(135deg,#ffd9c9,#d89480 55%,#8f5444)'},
  platinum:{n:'Platinum',f0:[0.73,0.71,0.68],yld:160,dens:20.7,c:'linear-gradient(135deg,#f2f0ee,#aaa8a4 55%,#6b6965)'},
  silver:{n:'Sterling silver',f0:[0.96,0.95,0.92],yld:120,dens:10.4,c:'linear-gradient(135deg,#ffffff,#d6d6d6 55%,#8e8e8e)'},
  'silver-tr':{n:'Tarnish-resistant silver',f0:[0.95,0.95,0.93],yld:140,dens:10.3,c:'linear-gradient(135deg,#ffffff,#dadad8 55%,#909090)'}
};
const FINISH={polished:{n:'Polished',r:0.05},satin:{n:'Satin',r:0.26},matte:{n:'Matte',r:0.48}};
/* Studio surfaces. alb/rough: the floor; hi/lo: the backdrop seen directly (top / horizon); amb + envI: the light.
   key 1 = the high-key white studio (envKey: a bright sweep and big soft scrims), 0 = the original softbox rig (envMap).
   Floor gloss: Fresnel f0 + fr·(1-cos)^5 (0.03 + 0.5 = the matte sheen); tex scales the floor's texture (1 = full);
   near tints the floor close to the camera (seen directly); vig = vignette strength. */
const SURF={
  /* 2026-12-04, from the owner's reference photo: bright white studio, glossy white floor with a soft reflection of
     the ring, cool white above, a faint warm tint in the foreground, very soft light */
  studio:{alb:[0.86,0.855,0.85],rough:0.2,hi:[1.02,1.14,1.36],lo:[1.62,1.6,1.56],amb:[0,0,0],envI:1.0,key:1,f0:0.14,fr:0.86,tex:0.22,near:[1.04,0.975,0.95],vig:0.16,see:0.5},
  onyx:{alb:[0.018,0.018,0.02],rough:0.3,hi:[0.05,0.05,0.056],lo:[0.012,0.012,0.014],amb:[0.045,0.045,0.05],envI:1.0,key:0,f0:0.03,fr:0.5,tex:1,near:[1,1,1],vig:0.55,see:1},
  blush:{alb:[0.52,0.34,0.31],rough:0.82,hi:[0.50,0.34,0.32],lo:[0.34,0.22,0.21],amb:[0.34,0.27,0.27],envI:1.0,key:0,f0:0.03,fr:0.5,tex:1,near:[1,1,1],vig:0.55,see:1}
};

/* ------------------------------------------------------------------ mount: everything below is per mounted canvas */
function mount(opts){
if(mounted)throw new Error('The Lettered engine is already mounted; dispose() it first.');
host=opts||{};
/* -------------------------------------------------------- ring geometry */
const barT=()=>Math.min(st.thick,Math.max(1.0,0.5*st.thick));   /* radial depth of bars and connectors: 1 mm (half the depth on deep letters) */
const grvD=()=>st.bevel?Math.min(0.24,0.13*st.thick):0;
function geometry(){
  const D=ukDiameter(st.uk), rin=D/2, rout=rin+st.thick, rmid=(rin+rout)/2, Cmid=2*Math.PI*rmid;
  const ppm=Math.min(46,4000/Cmid);
  const Wpx=Math.round(Cmid*ppm);
  const pad=1.2, fm=fontMetrics(st.font);
  const Hpx=Math.round((st.width*(fm.asc+fm.dsc)+2*pad)*ppm);
  return {D,rin,rout,rmid,Cmid,ppm,Wpx,Hpx,Hs:Hpx/ppm};
}
/* ------------------------------------------------------------- glyphs */
const gcv=document.createElement('canvas'); const gctx=gcv.getContext('2d',{willReadFrequently:true});
const capRatio={}; let gcache=new Map();
function getCapRatio(k){
  if(!capRatio[k]){gctx.font=`200px ${fam(k)}`; const m=gctx.measureText('H'); capRatio[k]=(m.actualBoundingBoxAscent/200)||0.72;}
  return capRatio[k];
}
/* a style's heights, as fractions of its cap height (the letter height): the top of its tallest letters (asc), the foot
   of its descenders (dsc) and its x-height (xh, where the mid bar between words is centred). Capitals: 1, 0, 1, so the
   cap height is the whole row. Lower case: the ring's mid-plane runs halfway between ascender and descender. */
const fmet={};
function fontMetrics(k){
  if(fmet[k])return fmet[k];
  if(!FONTS[k]||!FONTS[k].lower)return {asc:1,dsc:0,xh:1};
  const cap=getCapRatio(k)*200; gctx.font=`200px ${fam(k)}`;
  const most=(s,f)=>Math.max(...[...s].map(c=>gctx.measureText(c)[f]));
  const m={asc:Math.max(1,most('bdfhklt','actualBoundingBoxAscent')/cap),dsc:Math.min(0.5,Math.max(0,most('gjpqy','actualBoundingBoxDescent')/cap)),
    xh:Math.min(1,most('xvwz','actualBoundingBoxAscent')/cap)||0.73};
  if(fontsLoaded)fmet[k]=m;   /* measured before the font loaded would be the fallback's */
  return m;
}
function profile(rec){
  const {w,h}=rec; const d=rec.ctx.getImageData(0,0,w,h).data;
  rec.left=new Int32Array(h).fill(-1); rec.right=new Int32Array(h).fill(-1);
  let minL=1e9,maxR=-1e9;
  for(let y=0;y<h;y++){
    let l=-1,r=-1; const o=y*w*4;
    for(let x=0;x<w;x++){ if(d[o+x*4+3]>=128){ l=x; break; } }
    if(l>=0){ for(let x=w-1;x>=0;x--){ if(d[o+x*4+3]>=128){ r=x+1; break; } }
      rec.left[y]=l; rec.right[y]=r; if(l<minL)minL=l; if(r>maxR)maxR=r; }
  }
  rec.minL=minL; rec.maxR=maxR; return rec;
}
function frameDims(cap){return {bl:Math.ceil(cap*1.25),h:Math.ceil(cap*1.25+cap*0.5)};}
function getGlyph(font,cap,ch){
  const key=font+'|'+Math.round(cap)+'|'+ch; if(gcache.has(key))return gcache.get(key);
  const bo=FONTS[font].borrow, b=bo&&bo.chars.includes(ch)?bo:null, src=b?b.from:font;
  const fs=cap/getCapRatio(src);
  gctx.font=`${fs}px ${fam(src)}`; const adv=gctx.measureText(ch).width;
  const fd=frameDims(cap); const padL=Math.ceil(fs*0.25), w=Math.ceil(adv+fs*0.5+(b?b.skew*cap:0));
  const c=document.createElement('canvas'); c.width=w; c.height=fd.h;
  const ctx=c.getContext('2d',{willReadFrequently:true});
  if(b)ctx.setTransform(1,0,-b.skew,1,b.skew*fd.bl,0);   /* slanted about the baseline */
  ctx.font=`${fs}px ${fam(src)}`; ctx.fillStyle='#fff'; ctx.textBaseline='alphabetic'; ctx.fillText(ch,padL,fd.bl);
  if(FONTS[font].lower){ctx.setTransform(1,0,0,1,0,0);joinIslands(ctx,w,fd.h);}
  const rec=profile({canvas:c,ctx,w,h:fd.h,bl:fd.bl,ch}); gcache.set(key,rec); return rec;
}
/* the dot of a lower-case i or j would be a loose piece of metal: a neck about half the dot's width joins it to the
   stem below (so it still reads as a dot). Any other island in a glyph is joined the same way. */
function joinIslands(ctx,w,h){
  const d=ctx.getImageData(0,0,w,h).data,N=w*h,lab=new Int32Array(N).fill(-1),stack=new Int32Array(N),comps=[];
  for(let i=0;i<N;i++){
    if(lab[i]>=0||d[i*4+3]<128)continue;
    const c={id:comps.length,n:0,x0:w,x1:-1,y0:h,y1:-1};let sp=0;stack[sp++]=i;lab[i]=c.id;
    while(sp){const p=stack[--sp];c.n++;const y=(p/w)|0,x=p-y*w;
      if(x<c.x0)c.x0=x;if(x>c.x1)c.x1=x;if(y<c.y0)c.y0=y;if(y>c.y1)c.y1=y;
      for(const q of [x>0?p-1:-1,x<w-1?p+1:-1,y>0?p-w:-1,y<h-1?p+w:-1])if(q>=0&&lab[q]<0&&d[q*4+3]>=128){lab[q]=c.id;stack[sp++]=q;}}
    comps.push(c);
  }
  if(comps.length<2)return;
  const main=comps.reduce((a,b)=>b.n>a.n?b:a);
  for(const c of comps){
    if(c===main||c.n<20)continue;
    const yb=c.y1;let l=-1,r=-1;for(let x=c.x0;x<=c.x1;x++)if(lab[yb*w+x]===c.id){if(l<0)l=x;r=x;}
    const xb=(l+r)/2;let best=Infinity,bx=0,by=0;          /* the island's foot, then the nearest point of the letter */
    for(let y=main.y0;y<=main.y1;y++)for(let x=main.x0;x<=main.x1;x++)
      if(lab[y*w+x]===main.id){const q=(x-xb)*(x-xb)+(y-yb)*(y-yb);if(q<best){best=q;bx=x;by=y;}}
    let ml=bx,mr=bx;while(ml>0&&lab[by*w+ml-1]===main.id)ml--;while(mr<w-1&&lab[by*w+mr+1]===main.id)mr++;
    const xm=(ml+mr)/2,nw=Math.max(2,0.55*(c.x1-c.x0+1)),dip=Math.max(2,0.25*(c.y1-c.y0+1));   /* the stem's middle */
    ctx.beginPath();ctx.moveTo(xb-nw/2,yb-dip);ctx.lineTo(xb+nw/2,yb-dip);ctx.lineTo(xm+nw/2,by+dip);ctx.lineTo(xm-nw/2,by+dip);ctx.closePath();ctx.fill();
  }
}
function getBar(kind,cap){
  const mid=fontMetrics(st.font).xh*cap;
  const key='bar|'+kind+'|'+Math.round(cap)+(kind==='mid'?'|'+Math.round(mid):''); if(gcache.has(key))return gcache.get(key);
  const fd=frameDims(cap); const w=Math.ceil(cap*0.42);
  const c=document.createElement('canvas'); c.width=w; c.height=fd.h; const ctx=c.getContext('2d',{willReadFrequently:true});
  ctx.fillStyle='#fff'; const bh=Math.round(cap*0.2);
  const y=kind==='mid'?Math.round(fd.bl-mid/2-bh/2):Math.round(fd.bl-bh);
  ctx.fillRect(0,y,w,bh);
  const rec=profile({canvas:c,ctx,w,h:fd.h,bl:fd.bl,ch:' '}); gcache.set(key,rec); return rec;
}
function kth(arr,k){return arr.slice().sort((a,b)=>a-b)[Math.min(k,arr.length-1)];}
let OVPX=2;
function kern(A,B,cap){
  const ov=Math.max(OVPX,0.006*cap), k=Math.max(3,Math.round(0.10*cap))-1;
  const gaps=[];
  for(let r=0;r<A.h;r++) if(A.right[r]>=0&&B.left[r]>=0) gaps.push(B.left[r]-A.right[r]);
  if(!gaps.length) return A.maxR-B.minL-ov;
  return -ov-kth(gaps,k);
}
/* ------------------------------------------------------------- planning */
function makePieces(txt,cap){
  const out=[];
  for(const ch of txt){
    if(ch===' '){ if(st.gap==='close')continue; out.push(getBar(st.gap,cap)); }
    else out.push(getGlyph(st.font,cap,ch));
  }
  return out;
}
function planRing(g){
  OVPX=Math.max(2,0.22*g.ppm);
  const t0=st.text.trim().replace(/\s+/g,' '), txt=FONTS[st.font].lower?t0.toLowerCase():t0.toUpperCase();
  let cap=st.width*g.ppm; const minCap=1.5*g.ppm;
  for(let it=0;it<6;it++){
    const pieces=makePieces(txt,cap);
    if(!pieces.length) return {mode:'plain',cap,n:1,s:1};
    const xs=[0]; for(let i=1;i<pieces.length;i++) xs.push(xs[i-1]+kern(pieces[i-1],pieces[i],cap));
    let inkMin=1e9,inkMax=-1e9; pieces.forEach((p,i)=>{inkMin=Math.min(inkMin,xs[i]+p.minL);inkMax=Math.max(inkMax,xs[i]+p.maxR);});
    const m=pieces.length, P=xs[m-1]+kern(pieces[m-1],pieces[0],cap);
    const Lt=inkMax-inkMin, minShank=0.9*cap;
    if(!st.repeat && Lt<=g.Wpx-minShank) return {mode:'shank',cap,pieces,xs,inkMin,inkMax,n:1,s:1,P};
    const n=st.repeat?Math.max(1,Math.ceil(g.Wpx/(1.14*P))):1;
    const q=g.Wpx/(n*P);
    if(q<0.88&&cap>minCap+0.5&&it<5){ cap=Math.max(minCap,cap*q/0.88*0.995); continue; }
    return {mode:'cyc',cap,pieces,xs,inkMin,inkMax,n,s:q,P};
  }
}
/* ------------------------------------------------------------ rasterise */
function rasterize(g,plan){
  const W=g.Wpx,H=g.Hpx;
  const cvs=[0,1,2,3].map(()=>{const c=document.createElement('canvas');c.width=W;c.height=H;return c;});
  const cx=cvs.map(c=>c.getContext('2d',{willReadFrequently:true}));
  const cap=plan.cap, fm=fontMetrics(st.font), baseRow=H/2+cap*(fm.asc-fm.dsc)/2;   /* capitals: H/2+cap/2 */
  const inst=[];
  const draw=(rec,X,ch,s)=>{const Y=baseRow-rec.bl; for(const o of [-W,0,W]) cx[ch].drawImage(rec.canvas,X+o,Y,rec.w*s,rec.h); inst.push({rec,X,s,Y});};
  let info={},band=null;
  const ov=Math.max(OVPX,0.006*cap);
  if(plan.mode==='plain'){
    cx[3].fillStyle='#fff'; cx[3].fillRect(0,H/2-cap/2,W,cap);
  } else if(plan.mode==='shank'){
    const {pieces,xs}=plan, m=pieces.length;
    const shift=W/2-(plan.inkMin+plan.inkMax)/2;
    pieces.forEach((p,i)=>draw(p,shift+xs[i],0,1));
    const hS=Math.max(6,Math.round(st.shank/100*cap)); const r0=Math.round(H/2-hS/2);
    const off=baseRow-pieces[0].bl; const N=Math.max(3,Math.round(0.10*cap));
    const last=pieces[m-1],first=pieces[0]; const Rv=[],Lv=[];
    for(let r=r0;r<r0+hS;r++){ const fr=Math.round(r-off);
      if(fr>=0&&fr<last.h&&last.right[fr]>=0) Rv.push(xs[m-1]+last.right[fr]);
      if(fr>=0&&fr<first.h&&first.left[fr]>=0) Lv.push(xs[0]+W+first.left[fr]); }
    /* the band's ends: normally flat, a little into the N outermost rows of the end letters; with bandFit they run on
       into each end letter until they meet it on every row of the band (no gap left between band and letter) */
    const S0=Rv.length?(st.bandFit?Math.min(...Rv):-kth(Rv.map(v=>-v),N-1))-ov:xs[m-1]+last.maxR-ov;
    const E=Lv.length?(st.bandFit?Math.max(...Lv):kth(Lv,N-1))+ov:xs[0]+W+first.minL+ov;
    cx[3].fillStyle='#fff';
    for(const o of [-W,0,W]) cx[3].fillRect(shift+S0+o,r0,Math.max(1,E-S0),hS);
    info.shankMM=(E-S0)/g.ppm;
    /* the band as a piece of its own (same frame as the letters), so its joints are judged like letter joints */
    const bw=Math.max(1,Math.ceil(E-S0)),bc=document.createElement('canvas');bc.width=bw;bc.height=first.h;
    const bctx=bc.getContext('2d',{willReadFrequently:true});bctx.fillStyle='#fff';bctx.fillRect(0,Math.round(r0-off),bw,hS);
    band={rec:profile({canvas:bc,ctx:bctx,w:bw,h:first.h,bl:first.bl,ch:'band'}),X:shift+S0,s:1,Y:off,hS};
  } else {
    const {pieces,xs,n,s,P}=plan, m=pieces.length, Ntot=n*m;
    const shift=W/2-((plan.inkMin+plan.inkMax)/2)*s;
    for(let k=0;k<n;k++) for(let i=0;i<m;i++){
      draw(pieces[i],shift+(xs[i]+k*P)*s,0,s);
    }
  }
  /* the letters' and band's own open space (no bars yet): what decides whether a gap between two pieces is closed */
  let sp=null;if(plan.mode!=='plain'){const a=[0,3].map(c=>cx[c].getImageData(0,0,W,H).data),occ=new Uint8Array(W*H);
    for(let i=0,j=3;i<W*H;i++,j+=4)occ[i]=(a[0][j]>=128||a[1][j]>=128)?1:0;sp={occ,open:openSpace(occ,W,H)};}
  info.joints=analyseJoints(g,plan,inst,W,band,sp);info.inst=inst;
  /* bars (mask channel 2): the customer's connectors first, then the automatic bars at the gaps still open where the
     stress check says a bar is needed (needDecide, m7: from its cache, or queued for after this rebuild), then the
     connectors inside letters, each only into open space (m7) */
  let R0=null;
  {R0={W,H,ppm:g.ppm,plan,joints:info.joints,inst,barD:barDims(g.ppm,cap/g.ppm)};
    info.conns=placeConns(R0,cx[2]);R0.conns=info.conns;
    info.needJob=plan.mode==='plain'?null:needDecide(R0,cx);
    info.autoBars=placeAutoBars(R0,cx[2]);
    if(plan.mode!=='plain'&&info.conns.some(c=>c.l!=null)){info.occIn=occFromCanvases(cx,W,H);placeInConns(R0,cx[2],info.conns,info.occIn.slice());}
    info.bars=barList(R0);info.barD=R0.barD;}
  if(st.bevel&&plan.mode!=='plain'){const c1=cx[1];c1.strokeStyle='#fff';c1.lineWidth=2;c1.lineCap='round';c1.lineJoin='round';
    for(const j of info.joints)if(j.seam)for(const run of j.seam)for(const o of [-W,0,W]){c1.beginPath();run.forEach((q,i)=>i?c1.lineTo(q[0]+o,q[1]):c1.moveTo(q[0]+o,q[1]));c1.stroke();}}
  const masks=cx.map(c=>{const d=c.getImageData(0,0,W,H).data;const mk=new Uint8Array(W*H);for(let i=0,j=3;i<W*H;i++,j+=4)mk[i]=d[j]>=128?1:0;return mk;});
  if(plan.mode!=='plain'){info.occ=occupancy(masks[0],masks[2],masks[3]);R0.occ=info.occ;}
  info.connSpots=plan.mode==='plain'?0:connSpots(R0);
  return {masks,info};
}
function countComponents(masks,W,H){
  const u=new Uint8Array(W*H); for(const mk of [masks[0],masks[2],masks[3]]) for(let i=0;i<u.length;i++) if(mk[i]) u[i]=1;
  const seen=new Uint8Array(W*H), stack=new Int32Array(W*H); let comps=0;
  let rmin=H,rmax=-1;
  for(let i=0;i<u.length;i++){
    if(u[i]){const y=(i/W)|0; if(y<rmin)rmin=y; if(y>rmax)rmax=y;}
    if(u[i]&&!seen[i]){
      let sp=0,cnt=0; stack[sp++]=i; seen[i]=1;
      while(sp){ const p=stack[--sp]; cnt++; const y=(p/W)|0, x=p-y*W;
        const xl=x===0?p+W-1:p-1, xr=x===W-1?p-W+1:p+1;
        if(u[xl]&&!seen[xl]){seen[xl]=1;stack[sp++]=xl;}
        if(u[xr]&&!seen[xr]){seen[xr]=1;stack[sp++]=xr;}
        if(y>0&&u[p-W]&&!seen[p-W]){seen[p-W]=1;stack[sp++]=p-W;}
        if(y<H-1&&u[p+W]&&!seen[p+W]){seen[p+W]=1;stack[sp++]=p+W;} }
      if(cnt>60) comps++;
    }
  }
  return {comps,rmin,rmax};
}
/* ------------------------------------------------------------------ EDT */
const INF=1e10;
function edt1d(f,n,d,v,z){
  let k=0; v[0]=0; z[0]=-INF; z[1]=INF;
  for(let q=1;q<n;q++){
    let s=((f[q]+q*q)-(f[v[k]]+v[k]*v[k]))/(2*q-2*v[k]);
    while(s<=z[k]){k--; s=((f[q]+q*q)-(f[v[k]]+v[k]*v[k]))/(2*q-2*v[k]);}
    k++; v[k]=q; z[k]=s; z[k+1]=INF;
  }
  k=0;
  for(let q=0;q<n;q++){ while(z[k+1]<q)k++; const dq=q-v[k]; d[q]=dq*dq+f[v[k]]; }
}
function edt2d(f,w,h){
  const n=Math.max(w,h), v=new Int32Array(n), z=new Float64Array(n+1), d=new Float64Array(n);
  const col=new Float64Array(h);
  for(let x=0;x<w;x++){ for(let y=0;y<h;y++)col[y]=f[y*w+x]; edt1d(col,h,d,v,z); for(let y=0;y<h;y++)f[y*w+x]=d[y]; }
  const row=new Float64Array(w);
  for(let y=0;y<h;y++){ const o=y*w; for(let x=0;x<w;x++)row[x]=f[o+x]; edt1d(row,w,d,v,z); for(let x=0;x<w;x++)f[o+x]=d[x]; }
}
function sdfChannel(mask,W,H,ppm){
  let any=false; for(let i=0;i<mask.length;i++) if(mask[i]){any=true;break;}
  if(!any) return null;
  const P=Math.min(W>>1,Math.ceil(2.1*ppm)), We=W+2*P;
  const f1=new Float32Array(We*H), f2=new Float32Array(We*H);
  for(let y=0;y<H;y++){ const ro=y*W, eo=y*We;
    for(let x=0;x<We;x++){ const src=mask[ro+((x-P+W)%W)]; f1[eo+x]=src?0:INF; f2[eo+x]=src?INF:0; } }
  edt2d(f1,We,H); edt2d(f2,We,H);
  const out=new Float32Array(W*H);
  for(let y=0;y<H;y++) for(let x=0;x<W;x++){
    const i=y*W+x, e=y*We+x+P;
    let d=mask[i]?-(Math.sqrt(f2[e])-0.5):(Math.sqrt(f1[e])-0.5);
    d/=ppm; out[i]=d>2?2:d<-2?-2:d;
  }
  return out;
}
/* The four distance fields are independent and cost ~85% of a rebuild, so they run in parallel in background
   workers (kept for the engine's life) instead of blocking the page. Same code, so the result is identical;
   if workers are unavailable they run here as before. */
const SDFW={pool:null,ok:true,seq:0};
function sdfPool(){
  if(SDFW.pool||!SDFW.ok)return SDFW.pool;
  try{
    const src='const INF='+INF+';'+edt1d+';'+edt2d+';'+sdfChannel+
      ';onmessage=e=>{const d=e.data,s=sdfChannel(d.mask,d.W,d.H,d.ppm);postMessage({id:d.id,s},s?[s.buffer]:[]);}';
    const url=URL.createObjectURL(new Blob([src],{type:'text/javascript'}));
    SDFW.pool=[0,1,2,3].map(()=>new Worker(url));
  }catch(e){SDFW.ok=false;SDFW.pool=null;}
  return SDFW.pool;
}
function sdfAll(masks,W,H,ppm){
  const local=()=>masks.map(m=>sdfChannel(m,W,H,ppm)),pool=sdfPool();
  if(!pool)return Promise.resolve(local());
  return Promise.all(masks.map((m,c)=>new Promise((res,rej)=>{const w=pool[c],id=++SDFW.seq;
    w.onmessage=e=>{if(e.data.id===id)res(e.data.s);};w.onerror=ev=>{ev.preventDefault&&ev.preventDefault();rej(ev);};
    w.postMessage({id,mask:m,W,H,ppm});})))
    .catch(()=>{SDFW.ok=false;if(SDFW.pool)SDFW.pool.forEach(w=>w.terminate());SDFW.pool=null;return local();});
}
/* ------------------------------------------------------------------- GL */
const canvas=host.canvas;
const gl=canvas.getContext('webgl2',{antialias:false,alpha:false,powerPreference:'high-performance'});
function fatal(msg,recoverable){emit('error',{message:msg,recoverable:!!recoverable});}
if(!gl){fatal('This preview needs WebGL2, which your browser or device does not support.');return null;}
const extF=gl.getExtension('EXT_color_buffer_float'), extH=gl.getExtension('EXT_color_buffer_half_float');
if(!extF&&!extH){fatal('This preview needs floating-point render targets (EXT_color_buffer_float), which are unavailable here.');return null;}
const ACC_FMT=extF?{i:gl.RGBA32F,t:gl.FLOAT}:{i:gl.RGBA16F,t:gl.HALF_FLOAT};

const VS=`#version 300 es
void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.0-1.0,0.0,1.0);}`;

/* Adaptive sampling. The accumulation keeps the running mean colour (rgb) and the running mean of the squared
   luminance (a), so each pixel knows its own noise. Once a pixel's remaining error, taken through the display's tone
   curve, is below uConv of one 8-bit level (and it has at least uMinN samples), it is settled: it keeps its value and
   costs one read from then on. Rare bright paths keep a pixel's variance high, so it keeps sampling. */
const CONV_GLSL=`
const vec3 LUMA=vec3(0.2126,0.7152,0.0722);
float dispL(float x){x=max(x,0.0)*uExpo;return pow(clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14),0.0,1.0),1.0/2.2);}
bool settled(vec4 p,float n){
  if(uConv<=0.0||n<uMinN)return false;
  float m=dot(p.rgb,LUMA),se=sqrt(max(p.a-m*m,0.0)/n);
  return (dispL(m+se)-dispL(m-se))*127.5<uConv;
}`;
const FS_PT=`#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
uniform sampler2D uSDF; uniform sampler2D uPrev;
uniform vec2 uRes; uniform float uCount; uniform uint uSeed; uniform int uMaxB;
uniform vec3 uCam,uRight,uUp,uFwd; uniform float uTan,uAperture,uFocus,uCamD; uniform vec2 uShift; uniform float uFishF,uFishMix,uFishEdge,uFogD;
uniform float uStep,uRmid,uHalfT,uStripH,uRR,uBoundR,uBoundH,uCy,uStanding,uBarT,uHeat,uGrvD;
uniform sampler2D uStress;
uniform vec3 uF0; uniform float uRough;
uniform vec3 uFloorAlb; uniform float uFloorRough;
uniform vec3 uBgLo,uBgHi,uAmb; uniform float uEnvI;
uniform float uKey,uFloorF0,uFloorFr,uFloorTex,uFloorSee; uniform vec3 uNearTint;
uniform float uConv,uMinN,uExpo;
out vec4 outc;
const float PI=3.14159265359;
uint rs;
${CONV_GLSL}
uint pcg(uint v){uint s=v*747796405u+2891336453u;uint w=((s>>((s>>28u)+4u))^s)*277803737u;return (w>>22u)^w;}
float rnd(){rs=pcg(rs);return float(rs)*(1.0/4294967295.0);}

/* ---------- ring signed distance (local space, ring axis = +y) ---------- */
float sdTri(vec2 p,vec2 a,vec2 b,vec2 c){vec2 e0=b-a,e1=c-b,e2=a-c,v0=p-a,v1=p-b,v2=p-c;
  vec2 q0=v0-e0*clamp(dot(v0,e0)/dot(e0,e0),0.0,1.0),q1=v1-e1*clamp(dot(v1,e1)/dot(e1,e1),0.0,1.0),q2=v2-e2*clamp(dot(v2,e2)/dot(e2,e2),0.0,1.0);
  float sg=sign(e0.x*e2.y-e0.y*e2.x);
  vec2 d=min(min(vec2(dot(q0,q0),sg*(v0.x*e0.y-v0.y*e0.x)),vec2(dot(q1,q1),sg*(v1.x*e1.y-v1.y*e1.x))),vec2(dot(q2,q2),sg*(v2.x*e2.y-v2.y*e2.x)));
  return -sqrt(d.x)*sign(d.y);}
float ringSDF(vec3 p){
  float r=length(p.xz);
  float a=atan(p.x,p.z);
  vec2 uv=vec2(a*(0.5/PI)+0.5,clamp(0.5-p.y/uStripH,0.0,1.0));
  float ex=max(abs(p.y)-0.5*uStripH,0.0);
  vec4 s=(textureLod(uSDF,uv,0.0)+ex)*min(1.0,r/uRmid);
  float qy=abs(r-uRmid)-uHalfT+uRR;
  float qb=abs(r-(uRmid-0.5*uStep))-(uHalfT-0.5*uStep)+uRR;
  float qbar=abs(r-(uRmid-uHalfT+0.5*uBarT))-0.5*uBarT+uRR;
  vec4 qv=vec4(qy,qy,qbar,qb);
  vec4 qx=s+uRR;
  vec4 mx=max(qx,0.0); vec4 my=max(qv,0.0);
  vec4 d=sqrt(mx*mx+my*my)+min(max(qx,qv),0.0)-uRR;
  float dm=min(min(d.x,d.z),d.w);
  if(uGrvD>0.0){float gD=uGrvD*smoothstep(0.06,0.42,-s.x);if(gD>0.004){float dg=sdTri(vec2(max(s.y,0.0),uRmid+uHalfT-r),vec2(-0.62*(gD+1.0),-1.0),vec2(0.62*(gD+1.0),-1.0),vec2(0.0,gD));dm=max(dm,-dg);}}
  return dm;
}
/* world -> ring local space (ring axis = +y); the standing pose turns the ring onto its edge */
vec3 toLocal(vec3 p){vec3 q=p-vec3(0.0,uCy,0.0);return uStanding>0.5?vec3(q.x,-q.z,q.y):q;}
vec3 toLocalDir(vec3 d){return uStanding>0.5?vec3(d.x,-d.z,d.y):d;}
vec3 toWorldDir(vec3 n){return uStanding>0.5?vec3(n.x,n.z,-n.y):n;}
vec3 ringNormal(vec3 p){
  const float e=0.06; vec2 k=vec2(1.0,-1.0);
  return normalize(k.xyy*ringSDF(p+k.xyy*e)+k.yyx*ringSDF(p+k.yyx*e)+k.yxy*ringSDF(p+k.yxy*e)+k.xxx*ringSDF(p+k.xxx*e));
}
vec2 cylHit(vec3 ro,vec3 rd,float R,float hh){
  float a=dot(rd.xz,rd.xz),b=dot(ro.xz,rd.xz),c=dot(ro.xz,ro.xz)-R*R;
  float t0=-1e9,t1=1e9;
  if(a>1e-8){float di=b*b-a*c; if(di<0.0)return vec2(1.0,-1.0); float s=sqrt(di); t0=(-b-s)/a; t1=(-b+s)/a;}
  else if(c>0.0)return vec2(1.0,-1.0);
  if(abs(rd.y)>1e-8){float ta=(-hh-ro.y)/rd.y,tb=(hh-ro.y)/rd.y; t0=max(t0,min(ta,tb)); t1=min(t1,max(ta,tb));}
  else if(abs(ro.y)>hh)return vec2(1.0,-1.0);
  return vec2(t0,t1);
}
/* ----------------------------- studio environment ----------------------------- */
float rectL(vec3 d,vec3 c,vec3 up,vec2 hf,float soft){
  vec3 t=normalize(cross(up,c)); vec3 b=cross(c,t);
  float z=dot(d,c); if(z<=0.02)return 0.0;
  vec2 p=vec2(dot(d,t),dot(d,b))/z; vec2 q=abs(p)-hf; float m=max(q.x,q.y);
  return 1.0-smoothstep(-soft,soft,m);
}
/* high-key white studio (key 1): the sweep a little dimmer than the lit backdrop, a big soft scrim overhead, a softbox
   either side for the metal's highlights and a glow off the backdrop. Large and soft, so it converges fast. */
vec3 envKey(vec3 d){
  vec3 col=mix(vec3(0.10,0.098,0.095),vec3(0.06,0.066,0.078),smoothstep(-0.2,0.75,d.y));   /* the room: darker grey, cooler above (the metal's grey edges) */
  col+=vec3(1.0,0.99,0.97)*4.3*rectL(d,normalize(vec3(0.0,1.0,0.15)),vec3(0,0,1),vec2(1.3,1.0),0.6);   /* overhead scrim */
  col+=vec3(1.0,0.985,0.96)*3.2*rectL(d,normalize(vec3(-0.85,0.5,0.7)),vec3(0,1,0),vec2(0.55,0.8),0.3);
  col+=vec3(0.96,0.98,1.0)*3.2*rectL(d,normalize(vec3(0.9,0.35,0.3)),vec3(0,1,0),vec2(0.3,0.85),0.2);
  col+=vec3(1.0)*1.4*rectL(d,normalize(vec3(0.1,0.25,-1.0)),vec3(0,1,0),vec2(1.4,0.3),0.3);
  return col*uEnvI;
}
vec3 envMap(vec3 d){
  if(uKey>0.5)return envKey(d);
  vec3 col=uAmb*(0.55+0.45*smoothstep(-0.3,0.9,d.y));
  col+=vec3(1.0,0.97,0.92)*7.0*rectL(d,normalize(vec3(0.0,1.0,0.12)),vec3(0,0,1),vec2(0.85,0.55),0.18);
  col+=vec3(1.0,0.95,0.88)*9.0*rectL(d,normalize(vec3(-0.85,0.55,0.8)),vec3(0,1,0),vec2(0.40,0.65),0.12);
  col+=vec3(0.92,0.96,1.0)*11.0*rectL(d,normalize(vec3(0.95,0.28,0.12)),vec3(0,1,0),vec2(0.12,0.80),0.07);
  col+=vec3(1.0,1.0,1.0)*8.0*rectL(d,normalize(vec3(0.1,0.30,-1.0)),vec3(0,1,0),vec2(0.95,0.12),0.08);
  col+=vec3(1.0,0.98,0.95)*2.2*rectL(d,normalize(vec3(0.15,0.12,1.0)),vec3(0,1,0),vec2(1.2,0.16),0.10);
  return col*uEnvI;
}
vec3 bgPrimary(vec3 rd){return mix(uBgLo,uBgHi,smoothstep(-0.25,0.55,rd.y));}
/* --------------------------------- sampling --------------------------------- */
void basis(vec3 n,out vec3 t,out vec3 b){
  float s=n.z>=0.0?1.0:-1.0; float a=-1.0/(s+n.z); float bb=n.x*n.y*a;
  t=vec3(1.0+s*n.x*n.x*a,s*bb,-s*n.x); b=vec3(bb,s+n.y*n.y*a,-n.y);
}
vec3 sampleVNDF(vec3 Ve,float al,vec2 u){
  vec3 Vh=normalize(vec3(al*Ve.x,al*Ve.y,Ve.z));
  float l2=Vh.x*Vh.x+Vh.y*Vh.y;
  vec3 T1=l2>0.0?vec3(-Vh.y,Vh.x,0.0)*inversesqrt(l2):vec3(1,0,0);
  vec3 T2=cross(Vh,T1);
  float r=sqrt(u.x),ph=2.0*PI*u.y; float t1=r*cos(ph),t2=r*sin(ph);
  float s=0.5*(1.0+Vh.z); t2=(1.0-s)*sqrt(max(0.0,1.0-t1*t1))+s*t2;
  vec3 Nh=t1*T1+t2*T2+sqrt(max(0.0,1.0-t1*t1-t2*t2))*Vh;
  return normalize(vec3(al*Nh.x,al*Nh.y,max(0.0,Nh.z)));
}
float G1(float c,float al){return 2.0*c/(c+sqrt(al*al+(1.0-al*al)*c*c));}
/* ----- studio floor: very subtle real-world imperfection (coordinates in mm) -----
   soft patches where the finish is a touch rougher, faint tonal mottling, and a fine micro-grain that tilts the normal
   by a degree or two, which only shows in glossy reflections. */
float h21(vec2 i){uvec2 q=uvec2(mod(i,65536.0));return float(pcg(q.x*1597334677u^pcg(q.y)))*(1.0/4294967295.0);}
float vnoise(vec2 x){vec2 i=floor(x),f=fract(x),u=f*f*(3.0-2.0*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),u.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),u.x),u.y);}
float fbm3(vec2 x){return 0.5*vnoise(x)+0.3*vnoise(x*2.07+11.3)+0.2*vnoise(x*4.13+5.7);}
void floorMat(vec2 x,inout vec3 N,inout float rough,inout vec3 alb){
  float tx=uFloorTex;                                             /* 1 = full texture; the white studio keeps a trace */
  float patchy=smoothstep(0.38,0.78,fbm3(x*(1.0/38.0)));        /* ~4 cm patches */
  rough*=mix(1.0,0.84+0.6*patchy,tx);
  alb*=1.0+tx*0.07*(fbm3(x*(1.0/7.0)+31.0)-0.5);                 /* faint mottling, about ±3 % */
  vec2 c=x-vec2(-6.0,4.0);alb*=mix(1.0,0.88+0.18*exp(-dot(c,c)*(1.0/7200.0)),tx);   /* soft studio light pool under the ring */
  vec2 d=vec2(0.62,-0.78);float u=dot(x,d),w=0.5+0.5*sin((dot(x,vec2(0.78,0.62))+6.0*fbm3(x*0.02))*0.2618);
  alb*=1.0+tx*0.06*smoothstep(0.35,0.75,w)*smoothstep(15.0,60.0,u)*(1.0-smoothstep(110.0,220.0,u));   /* faint gobo light slats */
  vec2 g=x*(1.0/0.42);const float e=0.25;                        /* micro-grain, ~0.4 mm */
  float n0=vnoise(g),nx=vnoise(g+vec2(e,0.0)),nz=vnoise(g+vec2(0.0,e));
  float k=tx*0.012*(0.6+0.8*patchy);
  N=normalize(vec3(-(nx-n0)/e*k,1.0,-(nz-n0)/e*k));
}

vec3 heatCol(float u){
  u=clamp(u,0.0,1.3);
  vec3 c0=vec3(0.06,0.14,0.45),c1=vec3(0.07,0.50,0.80),c2=vec3(0.14,0.72,0.42),c3=vec3(0.93,0.86,0.18),c4=vec3(0.96,0.48,0.10),c5=vec3(0.80,0.08,0.10),c6=vec3(0.45,0.02,0.40);
  vec3 c=c0;
  c=mix(c,c1,smoothstep(0.0,0.2,u));c=mix(c,c2,smoothstep(0.2,0.4,u));c=mix(c,c3,smoothstep(0.4,0.6,u));
  c=mix(c,c4,smoothstep(0.6,0.8,u));c=mix(c,c5,smoothstep(0.8,1.0,u));c=mix(c,c6,smoothstep(1.0,1.3,u));
  return pow(c,vec3(2.2));
}
vec3 trace(vec3 ro,vec3 rd){
  vec3 L=vec3(0.0),T=vec3(1.0); float fog=0.0; vec3 bgc=bgPrimary(rd); bool viaRing=false;
  for(int b=0;b<8;b++){
    if(b>=uMaxB)break;
    float tR=1e9; vec3 nR=vec3(0.0); vec3 heatAlb=vec3(0.0);
    vec3 lo=toLocal(ro),ld=toLocalDir(rd);
    vec2 iv=cylHit(lo,ld,uBoundR,uBoundH);
    if(iv.y>0.0){
      float t=max(iv.x,0.0);
      for(int i=0;i<150;i++){
        float d=ringSDF(lo+ld*t);
        if(d<0.0012+0.00015*t){tR=t;break;}
        t+=d*0.92; if(t>iv.y)break;
      }
      if(tR<1e8){ nR=toWorldDir(ringNormal(lo+ld*tR));
        if(uHeat>0.5){vec3 hp=lo+ld*tR;vec2 uvh=vec2(atan(hp.x,hp.z)*(0.5/PI)+0.5,clamp(0.5-hp.y/uStripH,0.0,1.0));heatAlb=heatCol(texture(uStress,uvh).r);} }
    }
    float tF=rd.y<-1e-5?-ro.y/rd.y:1e9;
    if(tR>=1e8&&tF>=1e8){ L+=T*(b==0?bgc:envMap(rd)); break; }
    vec3 p,N; bool floorHit=tF<tR;
    float fRough=uFloorRough; vec3 fAlb=uFloorAlb;
    if(floorHit){p=ro+rd*tF;N=vec3(0,1,0); if(b==0){fog=1.0-exp(-tF/uFogD);fAlb*=mix(uNearTint,vec3(1.0),smoothstep(0.55*uCamD,1.15*uCamD,tF));} floorMat(p.xz,N,fRough,fAlb);}
    else{p=ro+rd*tR;N=nR;viaRing=true;}
    /* the floor as the metal sees it is a shade darker: a white set still gives the ring dark edges (photographers flag it) */
    if(floorHit&&viaRing)T*=uFloorSee;
    vec3 V=-rd; if(dot(N,V)<0.0)N=-N;
    vec3 tt,bt; basis(N,tt,bt);
    vec3 Vt=vec3(dot(V,tt),dot(V,bt),dot(V,N));
    if(floorHit||uHeat>0.5){
      float frg=floorHit?fRough:0.3; vec3 fal=floorHit?fAlb:heatAlb*0.92;
      float F=floorHit?uFloorF0+uFloorFr*pow(1.0-max(Vt.z,0.0),5.0):0.04+0.96*pow(1.0-max(Vt.z,0.0),5.0);   /* floor gloss per surface (matte: faint sheen only) */
      if(rnd()<F){
        float al=max(frg*frg,0.003);
        vec3 Ht=sampleVNDF(Vt,al,vec2(rnd(),rnd())); vec3 Lt=reflect(-Vt,Ht);
        if(Lt.z<=0.0)break;
        T*=G1(Lt.z,al); rd=tt*Lt.x+bt*Lt.y+N*Lt.z;
      }else{
        float r1=rnd(),r2=rnd(); float rr=sqrt(r1),ph=2.0*PI*r2;
        vec3 Lt=vec3(rr*cos(ph),rr*sin(ph),sqrt(max(0.0,1.0-r1)));
        T*=fal; rd=tt*Lt.x+bt*Lt.y+N*Lt.z;
      }
      ro=p+N*0.01;
    }else{
      float al=max(uRough*uRough,0.0008);
      vec3 Ht=sampleVNDF(Vt,al,vec2(rnd(),rnd())); vec3 Lt=reflect(-Vt,Ht);
      if(Lt.z<=0.0)break;
      float VoH=max(dot(Vt,Ht),0.0);
      vec3 F=uF0+(1.0-uF0)*pow(1.0-VoH,5.0);
      T*=F*G1(Lt.z,al); rd=tt*Lt.x+bt*Lt.y+N*Lt.z;
      ro=p+N*0.012;
    }
    if(b>=2){float q=clamp(max(T.r,max(T.g,T.b)),0.05,1.0); if(rnd()>q)break; T/=q;}
  }
  L=min(L,vec3(24.0));
  return mix(L,bgc,fog);
}
void main(){
  vec4 prev=uCount>0.0?texelFetch(uPrev,ivec2(gl_FragCoord.xy),0):vec4(0.0);
  if(settled(prev,uCount)){outc=prev;return;}
  rs=pcg(uint(gl_FragCoord.x)+uint(gl_FragCoord.y)*uint(uRes.x)+pcg(uSeed));
  vec2 jit=vec2(rnd(),rnd());
  vec2 ndc=((gl_FragCoord.xy+jit)-0.5*uRes)/(0.5*uRes.y)-uShift;
  vec3 rd=normalize(uFwd+ndc.x*uTan*uRight+ndc.y*uTan*uUp);
  float lensW=1.0;
  if(uFishMix>0.0){
    /* Fisheye: equisolid-angle projection r = 2f·sin(θ/2), as used by most real full-frame fisheyes, traced per ray.
       Like a real lens the corners are a little softer (larger sampling footprint) and darker (natural falloff, held at
       the visible corners). Beyond 175° from the axis (only ever under the page's UI) the angle is held, so nothing goes
       black. uFishMix blends from the standard lens. */
    vec2 c0=(gl_FragCoord.xy-0.5*uRes)/(0.5*uRes.y)-uShift;
    float th0=2.0*asin(min(length(c0)/(2.0*uFishF),1.0));
    vec2 q=c0+(jit-0.5)*(1.0+1.6*th0*th0*0.405)/(0.5*uRes.y);
    float rq=length(q),sq=min(rq/(2.0*uFishF),0.99905);
    float th=2.0*asin(sq); vec2 d2=rq>1e-7?q/rq:vec2(0.0);
    vec3 rf=uFwd*cos(th)+(uRight*d2.x+uUp*d2.y)*sin(th);
    rd=normalize(mix(rd,rf,uFishMix));
    lensW=mix(1.0,pow(cos(0.5*min(th,uFishEdge)),2.2),uFishMix);
  }
  vec3 ro=uCam;
  if(uAperture>0.0){
    float fd=uFocus/dot(rd,uFwd);
    if(uFishMix>0.0)fd=mix(uFocus/max(dot(rd,uFwd),0.05),uFocus,uFishMix);   /* spherical focus surface for wide rays */
    vec3 fp=ro+rd*fd;
    float r=sqrt(rnd())*uAperture,a=2.0*PI*rnd();
    ro+=uRight*r*cos(a)+uUp*r*sin(a); rd=normalize(fp-ro);
  }
  vec3 c=trace(ro,rd)*lensW;
  float L=dot(c,LUMA);
  outc=prev+(vec4(c,L*L)-prev)/(uCount+1.0);
}`;
/* the occlusion check behind "every pixel has settled": draws nothing, and only unsettled pixels pass */
const FS_LEFT=`#version 300 es
precision highp float; uniform sampler2D uAcc; uniform float uCount,uConv,uMinN,uExpo; out vec4 o;
${CONV_GLSL}
void main(){if(settled(texelFetch(uAcc,ivec2(gl_FragCoord.xy),0),uCount))discard;o=vec4(0.0);}`;

const FS_DISP=`#version 300 es
precision highp float; uniform sampler2D uAcc; uniform vec2 uRes; uniform float uExp,uVig; out vec4 o;
vec3 aces(vec3 x){return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14),0.0,1.0);}
void main(){
  vec3 c=texelFetch(uAcc,ivec2(gl_FragCoord.xy),0).rgb*uExp;
  c=aces(c); c=pow(c,vec3(1.0/2.2));
  vec2 q=gl_FragCoord.xy/uRes-0.5; c*=1.0-uVig*dot(q,q);
  float n=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453); c+=(n-0.5)/255.0;
  o=vec4(c,1.0);
}`;

function compile(type,src){const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);
  if(!gl.getShaderParameter(s,gl.COMPILE_STATUS)){const l=gl.getShaderInfoLog(s);console.error(l);throw new Error('Shader error: '+l);}return s;}
function program(fs){const p=gl.createProgram();gl.attachShader(p,compile(gl.VERTEX_SHADER,VS));gl.attachShader(p,compile(gl.FRAGMENT_SHADER,fs));gl.linkProgram(p);
  if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw new Error('Link error: '+gl.getProgramInfoLog(p));
  const u={};const n=gl.getProgramParameter(p,gl.ACTIVE_UNIFORMS);for(let i=0;i<n;i++){const a=gl.getActiveUniform(p,i);u[a.name.replace(/\[0\]$/,'')]=gl.getUniformLocation(p,a.name);}return {p,u};}
let PT,DISP,LEFT;
try{PT=program(FS_PT);DISP=program(FS_DISP);LEFT=program(FS_LEFT);}catch(e){fatal(String(e.message||e));console.error(e);return null;}
gl.bindVertexArray(gl.createVertexArray());

let sdfTex=gl.createTexture();
let stressTex=gl.createTexture();
gl.bindTexture(gl.TEXTURE_2D,stressTex);gl.texImage2D(gl.TEXTURE_2D,0,gl.R16F,1,1,0,gl.RED,gl.FLOAT,new Float32Array([0]));
gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.REPEAT);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
let targets=[null,null],cur=0,rw=0,rh=0;
function makeTarget(w,h){
  const tex=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,tex);
  gl.texImage2D(gl.TEXTURE_2D,0,ACC_FMT.i,w,h,0,gl.RGBA,ACC_FMT.t,null);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  const fbo=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,fbo);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,tex,0);
  return {tex,fbo};
}
function freeTargets(){for(const t of targets)if(t){gl.deleteTexture(t.tex);gl.deleteFramebuffer(t.fbo);}}
/*@@INCLUDE@@*/

/* ------------------------------------------------------------ camera/state */
const cam={az:0,el:0.5,dist:90,dgoal:90,tx:0,ty:0,tz:0};
let count=0,draft=false,interacting=false,idleTimer=0,passes=1,maxSamples=1500,dirtyUniforms=true;
/* Pacing (owner, 2026-12-05: "The rendering reduces the frame rate, and makes mobile devices get warm"). The GPU gets
   PACE.duty of each refresh interval: a fence put after each frame's passes is looked at that far into the frame. In
   time, one more pass may go in; late twice, fewer passes (and below one pass a frame, passes every 2nd-4th frame). A
   frame whose last work is still running on the GPU renders nothing, so no queue builds up and the page keeps its frame
   rate. CONV: adaptive sampling (FS_PT); when every pixel has settled the render stops before maxSamples. */
const PACE={duty:0.7,first:0.9,firstN:48,on:true}, CONV={tau:0.5,minN:192};   /* the first 48 samples (the first look) get 90% */
let fenceO=null,stride=1,skipN=0,paceOK=0,paceLate=0,vsync=16.7;
let allSettled=false,gen=0;
/* left: the part of the frame still sampling. Every 16 samples, occlusion queries over 32 px column and row strips find
   the box around every unsettled pixel; passes are then scissored to it. Pixels outside it are settled, and settled
   pixels hold the same value in both accumulation targets once a pass has run over them, so the box only takes effect
   two passes after the answer arrives. */
const left={qs:null,gen:0,at:0,box:null,pend:null};
let ringInfo={rout:10,cy:3.5,Hs:10,rmid:9,halfT:0.9,boundH:5,standing:0};
/* The page may cover parts of the canvas with its UI (insets, CSS px). The ring is framed in the free area that is left:
   the camera keeps its distance maths but the image is shifted (an off-axis "shift lens"), so perspective stays natural.
   setInsets(o,{shiftOnly:true}) only slides the ring over (a card opening beside it) and keeps the framing distance. */
const insets={top:0,right:0,bottom:0,left:0},zoomInsets={top:0,right:0,bottom:0,left:0};
function freeArea(ins){ins=ins||zoomInsets;const W=Math.max(1,canvas.clientWidth),H=Math.max(1,canvas.clientHeight);
  return {W,H,w:Math.max(1,W-ins.left-ins.right),h:Math.max(1,H-ins.top-ins.bottom)};}
function shiftNDC(){const a=freeArea(insets);return [(insets.left+a.w/2-a.W/2)/(0.5*a.H),-(insets.top+a.h/2-a.H/2)/(0.5*a.H)];}
/* home distance frames the whole ring in the free area (further back on narrow areas); zoom runs from 32 mm to 2.5x home */
function homeDist(){if(st.lens==='fisheye')return fishHome();const a=freeArea();const asp=a.w/a.h;return Math.max(60,8.4*ringInfo.rout)*Math.max(1,1.2/asp)*(a.H/a.h);}
let userZoomed=false;
const minDist=()=>st.lens==='fisheye'?Math.max(14,1.25*ringBound()):32, maxDist=()=>2.5*homeDist();
/* ---- fisheye lens (st.lens) ----
   Focal length f in NDC units (canvas half-height = 1), chosen so the free area's diagonal spans st.fov degrees.
   The camera moves in close, as with a real fisheye. */
let fishMix=0;
/* lens change (owner, 2026-12-05: "make the transition between lenses quick and smooth"): one tween in wall-clock time
   moves the lens blend and the camera distance (to the new lens's home view) together, eased in and out, so it takes
   the same LENS_MS on a fast or a slow screen (the old exponential ease took about 1.4 s, more when frames were slow,
   and the re-framing ran on its own quicker ease). A change of mind mid-way starts from where it is, in proportion. */
const LENS_MS=420;
let lensTw=null;
const easeInOut=k=>k<0.5?4*k*k*k:1-Math.pow(-2*k+2,3)/2;
function startLensTween(now,goal){
  lensTw={t0:now,dur:Math.max(150,LENS_MS*Math.abs(goal-fishMix)),m0:fishMix,m1:goal,d0:cam.dist,d1:cam.dgoal};
}
const ringBound=()=>Math.hypot(ringInfo.rout,ringInfo.Hs/2);
function fishGeom(){const a=freeArea(),u=0.5*a.H;
  const hd=Math.hypot(a.w/2,a.h/2)/u,f=hd/(2*Math.sin(st.fov*Math.PI/720));
  return {f,edge:st.fov*Math.PI/360,u,a};}
function fishHome(){const g=fishGeom();
  const rt=0.5*Math.min(g.a.h,g.a.w)/(2*g.u);                         /* the ring fills about half the free area */
  const al=2*Math.asin(Math.min(0.99,rt/(2*g.f)));
  return Math.max(minDist(),ringBound()/Math.sin(al));}
function defaultView(smoothReset){
  cam.az=0; cam.el=st.pose==='lying'?0.52:0.75; const dd=homeDist();cam.dgoal=dd;if(!smoothReset)cam.dist=dd;
  cam.ty=ringInfo.cy; resetAccum();
}
/* orbit camera about the ring centre (mm): pos, forward, right, up */
function getCamera(){
  const d=cam.dist,pivot=[0,ringInfo.cy,0],el=cam.el,ce=Math.cos(el);
  const pos=[pivot[0]+d*Math.sin(cam.az)*ce,pivot[1]+d*Math.sin(el),pivot[2]+d*Math.cos(cam.az)*ce];
  const f=vN(vS(pivot,pos)),r=vN([-f[2],0,f[0]]),u=vX(r,f);
  return {pos,f,r,u};
}
function resetAccum(){count=0;allSettled=false;gen++;left.at=0;left.box=null;left.pend=null;}
/* focus: automatic as you zoom in (owner, 2026-12-04: "make the focus automatic when zooming. Not total focus tho").
   At the home view and further out the lens is focused on the ring's centre (the camera distance), as before. Zooming in
   moves the focus towards the nearest point of the ring's centre line (the part facing you), all the way there at the
   closest zoom, so what is in front is sharp close up. The aperture is unchanged, so the rest of the ring still falls
   out of focus (a shallow depth of field, not everything sharp). Worked out every frame from the camera: instant, with
   no lag, hunting or overshoot (the owner asked for that on 2026-12-03). */
function focusDist(pos,f){
  const d=Math.max(1,cam.dist), h=homeDist(), m=minDist();
  if(lensTw)return d;   /* mid lens change: the view is going to the new lens's home, where the focus is the centre */
  const t=h>m*1.001?Math.min(1,Math.max(0,Math.log(h/d)/Math.log(h/m))):0;
  if(t<=0)return d;
  let near=Infinity,nearR=d;
  for(let i=0;i<64;i++){
    const a=i/64*2*Math.PI, x=ringInfo.rmid*Math.cos(a), z=ringInfo.rmid*Math.sin(a);
    const w=ringInfo.standing?[x,ringInfo.cy+z,0]:[x,ringInfo.cy,z];   /* the centre line in world space (ring axis y lying, z standing) */
    const v=vS(w,pos), depth=vD(v,f);
    if(depth<near){near=depth;nearR=vL(v);}
  }
  const front=lerp(near,nearR,fishMix);   /* the fisheye focuses on a sphere: its distance is along the ray */
  return Math.max(1,lerp(d,front,t));
}
function sizeTargets(){
  const cw=canvas.clientWidth, ch=canvas.clientHeight;
  const dpr=Math.min(window.devicePixelRatio||1,1.5);
  let sc=draft?0.5:1; sc*=dpr;
  let w=Math.max(64,Math.round(cw*sc)), h=Math.max(64,Math.round(ch*sc));
  const maxPx=1.9e6; if(w*h>maxPx){const k=Math.sqrt(maxPx/(w*h));w=Math.round(w*k);h=Math.round(h*k);}
  if(w===rw&&h===rh)return; rw=w;rh=h; canvas.width=w;canvas.height=h;
  freeTargets(); targets=[makeTarget(w,h),makeTarget(w,h)]; cur=0; resetAccum();
}
/* ---------------------------------------------------------- build ring SDF */
let building=false,pending=false,RING=null;
async function rebuild(){
  if(building){pending=true;return;} building=true;
  emit('busy',true); await new Promise(r=>setTimeout(r,30));
  try{
    const g=geometry(); const plan=planRing(g);
    const {masks,info}=rasterize(g,plan);
    const cc=countComponents(masks,g.Wpx,g.Hpx);
    const W=g.Wpx,H=g.Hpx; const data=new Float32Array(W*H*4).fill(2);
    const fields=await sdfAll(masks,W,H,g.ppm); if(!alive){building=false;return;}
    for(let c=0;c<4;c++){const s=fields[c]; if(s) for(let i=0;i<W*H;i++)data[i*4+c]=s[i];}
    RING={data,W,H,ppm:g.ppm,Hs:g.Hs,rmid:g.rmid,rin:g.rin,g,plan,joints:info.joints||[],cap:plan.cap,
      inst:info.inst||[],text:st.text,pieceRaw:pieceRawOf(st.text,st.gap),conns:info.conns||[],autoBars:info.autoBars||[],bars:info.bars||[],occ:info.occ||null,occIn:info.occIn||null,
      barD:info.barD,connSpots:info.connSpots||0,
      /* half the lettering row's height (mm): ascender to descender in a lower-case style, else half the cap height */
      halfMM:(()=>{const fm=fontMetrics(st.font);return (fm.asc+fm.dsc)/2*plan.cap/g.ppm;})()};
    gl.bindTexture(gl.TEXTURE_2D,sdfTex);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA16F,W,H,0,gl.RGBA,gl.FLOAT,data);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.REPEAT);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    const standing=st.pose==='standing'?1:0;
    const botMM=(cc.rmax+1-H/2)/g.ppm;
    ringInfo={rout:g.rout,rmid:g.rmid,halfT:st.thick/2,Hs:g.Hs,standing,
      cy:standing?g.rout:Math.max(0.5,botMM),boundH:g.Hs/2+0.4,boundR:g.rout+0.4};
    cam.ty=ringInfo.cy;
    const letters=plan.mode==='plain'?100:Math.round(plan.cap/(st.width*g.ppm)*100);
    RING.evt={ok:cc.comps===1,pieces:cc.comps,mode:plan.mode,diameter:g.D,letterHeight:plan.cap/g.ppm,letterScale:letters,
      repeats:plan.n||1,widthScale:plan.mode==='cyc'?plan.s:1,shank:plan.mode==='shank'?info.shankMM:null,
      bandWidth:plan.mode==='shank'?Math.max(6,Math.round(st.shank/100*plan.cap))/g.ppm:null,
      conns:(info.conns||[]).map(c=>c.l!=null?{l:c.l,x:c.x,y:c.y,ok:c.ok,a:c.a,b:null,why:c.why}:{k:c.k,y:c.y,ok:c.ok,a:c.a,b:c.b,why:c.why}),connSpots:info.connSpots||0,
      bars:barsEvt(info.bars),barsChecking:!!info.needJob};
    emit('ring',RING.evt);
    resetAccum();
    /* the stress check for the automatic bars of a shape not seen yet (m7): queued now, answered from workers */
    RING.needKey=info.needJob?info.needJob.key:null;
    if(info.needJob){const job=info.needJob;setTimeout(()=>{if(RING&&RING.needKey===job.key)needRun(job);},0);}
    else needCancel();
    if(typeof structureChanged==='function')structureChanged(plan,cc);
  }catch(e){console.error(e);fatal('Could not build the ring: '+e.message,true);}
  emit('busy',false); building=false;
  if(pending){pending=false;rebuild();}
}
const barsEvt=bars=>(bars||[]).map(b=>({k:b.k,key:b.key,a:b.a,b:b.b,on:b.on,removed:b.removed,conn:b.conn,why:b.why||null,strain:b.strain||0,y:b.y}));
/* the bars' reasons changed without a rebuild (the stress check agreed with what is drawn): send the ring info again */
function emitBars(){if(!RING||!RING.evt)return;RING.bars=barList(RING);RING.evt=Object.assign({},RING.evt,{bars:barsEvt(RING.bars)});emit('ring',RING.evt);}
let rbTimer=0,rbArmed=false; function scheduleRebuild(d=160){clearTimeout(rbTimer);rbArmed=true;rbTimer=setTimeout(()=>{rbArmed=false;if(alive)rebuild();},d);}
/* resolves once no rebuild is waiting or running, so exportSTL() straight after set() exports the design just set */
const buildSettled=()=>new Promise(res=>{const t0=performance.now();const tick=()=>{if(!rbArmed&&!building&&!pending||performance.now()-t0>20000)res();else setTimeout(tick,40);};tick();});

/* ------------------------------------------------------------------ render */
function setU(u,name,v){const l=u[name];if(l==null)return;
  if(typeof v==='number')gl.uniform1f(l,v);else if(v.length===2)gl.uniform2fv(l,v);else gl.uniform3fv(l,v);}
function renderPass(){
  const sf=SURF[st.surface],mt=METALS[st.metal];
  const CC=getCamera();const pos=CC.pos,f=CC.f,r=CC.r,up=CC.u;
  const P=PT.u;gl.useProgram(PT.p);
  gl.bindFramebuffer(gl.FRAMEBUFFER,targets[cur^1].fbo);gl.viewport(0,0,rw,rh);
  gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,sdfTex);gl.uniform1i(P.uSDF,0);
  gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,targets[cur].tex);gl.uniform1i(P.uPrev,1);
  gl.uniform2f(P.uRes,rw,rh);gl.uniform1f(P.uCount,count);gl.uniform1ui(P.uSeed,(count*2654435761+((Math.random()*4294967295)>>>0))>>>0);
  gl.uniform1i(P.uMaxB,sf.key?(draft?4:6):(draft?5:7));   /* bright studio: soft light converges in fewer bounces */
  setU(P,'uCam',pos);setU(P,'uRight',r);setU(P,'uUp',up);setU(P,'uFwd',f);
  setU(P,'uTan',Math.tan(0.2));setU(P,'uShift',shiftNDC());setU(P,'uFocus',focusDist(pos,f));setU(P,'uCamD',Math.max(1,cam.dist));
  if(fishMix>0){const g=fishGeom();setU(P,'uFishF',g.f);setU(P,'uFishEdge',g.edge);setU(P,'uAperture',st.dof*(cam.dist/90)*lerp(1,g.f*Math.tan(0.2),fishMix));}
  else setU(P,'uAperture',st.dof*(cam.dist/90));
  setU(P,'uFishMix',fishMix);setU(P,'uFogD',fishMix>0?lerp(650,240,fishMix):650);   /* fisheye: floor melts into the backdrop sooner, like a studio sweep */
  setU(P,'uRmid',ringInfo.rmid);setU(P,'uHalfT',ringInfo.halfT);setU(P,'uStripH',ringInfo.Hs);setU(P,'uRR',Math.min(0.34,st.thick*0.19));setU(P,'uStep',Math.min(0.4,st.thick*0.2));setU(P,'uBarT',barT());setU(P,'uGrvD',grvD());
  setU(P,'uHeat',st.heat?1:0);gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_2D,stressTex);gl.uniform1i(P.uStress,2);
  setU(P,'uBoundR',ringInfo.boundR||ringInfo.rout+0.4);setU(P,'uBoundH',ringInfo.boundH);setU(P,'uCy',ringInfo.cy);setU(P,'uStanding',ringInfo.standing);
  setU(P,'uF0',mt.f0);setU(P,'uRough',FINISH[st.finish].r);
  setU(P,'uKey',sf.key);setU(P,'uFloorF0',sf.f0);setU(P,'uFloorFr',sf.fr);setU(P,'uFloorTex',sf.tex);setU(P,'uNearTint',sf.near);setU(P,'uFloorSee',sf.see);
  setU(P,'uFloorAlb',sf.alb);setU(P,'uFloorRough',sf.rough);setU(P,'uBgLo',sf.lo);setU(P,'uBgHi',sf.hi);setU(P,'uAmb',sf.amb);setU(P,'uEnvI',sf.envI);
  setU(P,'uConv',convOn()?CONV.tau:0);setU(P,'uMinN',CONV.minN);setU(P,'uExpo',st.exposure);
  if(left.pend&&count>=left.pend.at){left.box=left.pend.box;left.pend=null;}
  const bx=convOn()?left.box:null;
  if(bx){gl.enable(gl.SCISSOR_TEST);gl.scissor(bx[0],bx[1],bx[2]-bx[0],bx[3]-bx[1]);}
  gl.drawArrays(gl.TRIANGLES,0,3);cur^=1;count++;
  if(bx)gl.disable(gl.SCISSOR_TEST);
}
/* settling needs the 32-bit accumulation (the squared luminance could overflow half floats); never while dragging */
const convOn=()=>CONV.tau>0&&!!extF&&!draft;
/* the strips' queries are answered a frame or two later: then the box (or "all settled") follows */
function checkLeft(){
  const Q=gl.ANY_SAMPLES_PASSED_CONSERVATIVE;
  if(left.qs){
    if(!left.qs.every(q=>gl.getQueryParameter(q.q,gl.QUERY_RESULT_AVAILABLE)))return;
    let x0=1e9,x1=-1,y0=1e9,y1=-1;
    for(const q of left.qs){if(gl.getQueryParameter(q.q,gl.QUERY_RESULT)){
      if(q.col){x0=Math.min(x0,q.a);x1=Math.max(x1,q.b);}else{y0=Math.min(y0,q.a);y1=Math.max(y1,q.b);}}gl.deleteQuery(q.q);}
    const g=left.gen;left.qs=null;
    if(g!==gen)return;
    if(x1<0||y1<0)allSettled=true;else left.pend={box:[x0,y0,x1,y1],at:count+2};
    return;
  }
  if(!convOn()||count<CONV.minN||count-left.at<16)return;
  left.at=count;left.gen=gen;left.qs=[];
  const b=left.pend?left.pend.box:left.box||[0,0,rw,rh],S=32;
  gl.bindFramebuffer(gl.FRAMEBUFFER,targets[cur^1].fbo);gl.viewport(0,0,rw,rh);gl.colorMask(false,false,false,false);gl.enable(gl.SCISSOR_TEST);
  gl.useProgram(LEFT.p);gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,targets[cur].tex);gl.uniform1i(LEFT.u.uAcc,0);
  gl.uniform1f(LEFT.u.uCount,count);gl.uniform1f(LEFT.u.uConv,CONV.tau);gl.uniform1f(LEFT.u.uMinN,CONV.minN);gl.uniform1f(LEFT.u.uExpo,st.exposure);
  const strip=(col,a,c)=>{const q=gl.createQuery();
    if(col)gl.scissor(a,b[1],c-a,b[3]-b[1]);else gl.scissor(b[0],a,b[2]-b[0],c-a);
    gl.beginQuery(Q,q);gl.drawArrays(gl.TRIANGLES,0,3);gl.endQuery(Q);left.qs.push({q,col,a,b:c});};
  for(let x=b[0];x<b[2];x+=S)strip(true,x,Math.min(b[2],x+S));
  for(let y=b[1];y<b[3];y+=S)strip(false,y,Math.min(b[3],y+S));
  gl.disable(gl.SCISSOR_TEST);gl.colorMask(true,true,true,true);
}
/* o: the fence of a frame that started at t0 with a GPU budget of `due` ms. A probe that runs late (the page was busy)
   only counts when the work is still unfinished. */
function paceProbe(o,t0,due){
  if(o.dead||!PACE.on)return;
  const done=gl.getSyncParameter(o.s,gl.SYNC_STATUS)===gl.SIGNALED;
  if(!done)paceVote(false);else if(performance.now()-t0<=due+4)paceVote(true);
}
function paceVote(inTime){
  if(inTime)paceOK++;else paceLate++;
  if(paceLate>=2){if(passes>1)passes=Math.max(1,Math.floor(passes*0.75));else stride=Math.min(4,stride+1);paceOK=paceLate=0;}
  else if(paceOK>=10){if(stride>1)stride--;else passes=Math.min(32,passes+1);paceOK=paceLate=0;}
}
function dropFence(){if(fenceO){fenceO.dead=true;gl.deleteSync(fenceO.s);fenceO=null;}}
function displayPT(){
  gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,rw,rh);gl.useProgram(DISP.p);
  gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,targets[cur].tex);gl.uniform1i(DISP.u.uAcc,0);
  gl.uniform2f(DISP.u.uRes,rw,rh);gl.uniform1f(DISP.u.uExp,st.exposure);gl.uniform1f(DISP.u.uVig,SURF[st.surface].vig);gl.drawArrays(gl.TRIANGLES,0,3);
}
let last=performance.now(),fc=0,alive=true,lastSamples=-1,lastSettled=false;
function frame(now){
  if(!alive)return;
  requestAnimationFrame(frame);
  const dt=Math.min(0.05,(now-last)/1000),gap=now-last;last=now;
  /* the refresh interval: falls at once to a shorter frame gap, creeps back up slowly (a display that drops to 60 Hz) */
  if(gap>2&&gap<40)vsync=gap<vsync?Math.max(6,gap):Math.min(34,vsync+(Math.min(gap,1.5*vsync)-vsync)*0.002);
  drawOverlay(now,!!(down&&down.gizmo&&down.gizmo.dragging));stepCaretFollow(dt);
  if(building||!targets[0])return;
  const fishGoal=st.lens==='fisheye'?1:0;
  if(fishMix!==fishGoal&&(!lensTw||lensTw.m1!==fishGoal))startLensTween(now,fishGoal);
  let lensZoom=false;
  if(lensTw){
    const k=Math.min(1,Math.max(0,(now-lensTw.t0)/lensTw.dur)),e=easeInOut(k);
    fishMix=k>=1?lensTw.m1:lerp(lensTw.m0,lensTw.m1,e);
    /* the camera rides the same curve unless something else has since set a new goal (a zoom, a resize) */
    if(cam.dgoal===lensTw.d1){cam.dist=k>=1?lensTw.d1:Math.exp(lerp(Math.log(lensTw.d0),Math.log(lensTw.d1),e));lensZoom=true;}
    if(k>=1)lensTw=null;
    resetAccum();bump();
  }
  /* zoom: a short ease (most of it within about 0.15 s) that lands exactly on the goal, so the frame starts settling at once */
  if(!lensZoom&&cam.dist!==cam.dgoal){
    cam.dist=Math.abs(Math.log(cam.dgoal/cam.dist))<0.004?cam.dgoal:Math.exp(lerp(Math.log(cam.dist),Math.log(cam.dgoal),1-Math.exp(-dt*24)));
    resetAccum();bump();
  }
  if(left.qs)checkLeft();
  if(count<maxSamples&&!allSettled){
    let go=true;
    if(fenceO){if(PACE.on&&gl.getSyncParameter(fenceO.s,gl.SYNC_STATUS)!==gl.SIGNALED){go=false;if(!fenceO.waited){fenceO.waited=true;if(!draft)paceVote(false);}}else dropFence();}
    if(go&&!draft&&PACE.on&&++skipN<stride)go=false;
    if(go){
      skipN=0;
      const np=draft?1:passes;
      for(let i=0;i<np&&count<maxSamples;i++)renderPass();
      displayPT();
      checkLeft();
      fenceO={s:gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0),dead:false};gl.flush();
      if(!draft&&PACE.on){const o=fenceO,due=(count<=PACE.firstN?PACE.first:PACE.duty)*vsync;setTimeout(()=>paceProbe(o,now,due),Math.max(1,due-(performance.now()-now)));}
    }
  }else dropFence();
  fc++;
  if(count!==lastSamples||allSettled!==lastSettled){lastSamples=count;lastSettled=allSettled;emit('samples',{count,max:allSettled?count:maxSamples});}
}
/* -------------------------------------------------------------- interaction */
function bump(){interacting=true;if(!draft){draft=true;sizeTargets();}clearTimeout(idleTimer);
  idleTimer=setTimeout(()=>{interacting=false;draft=false;sizeTargets();resetAccum();},260);resetAccum();}
const ptrs=new Map();let pinch0=0,dist0=0,down=null;const ac=new AbortController(),on={signal:ac.signal};
const cssPt=e=>{const r=canvas.getBoundingClientRect();return [e.clientX-r.left,e.clientY-r.top];};
canvas.addEventListener('pointerdown',e=>{e.preventDefault();/* no compatibility mouse events: a tap must not take focus away from the word being typed */canvas.setPointerCapture(e.pointerId);ptrs.set(e.pointerId,[e.clientX,e.clientY]);
  down=ptrs.size===1?{x:e.clientX,y:e.clientY,moved:false,gizmo:uiPointerDown(cssPt(e))}:null;
  if(ptrs.size===2){const [a,b]=[...ptrs.values()];pinch0=Math.hypot(a[0]-b[0],a[1]-b[1]);dist0=cam.dgoal;}emit('interact',{kind:'pointer'});},on);
canvas.addEventListener('pointermove',e=>{
  if(!ptrs.has(e.pointerId)){uiHover(cssPt(e));return;}
  const p=ptrs.get(e.pointerId);
  if(down&&!down.moved&&Math.hypot(e.clientX-down.x,e.clientY-down.y)>4)down.moved=true;
  if(ptrs.size===1&&down&&down.gizmo){if(down.moved)uiGizmoDrag(cssPt(e),down.gizmo);ptrs.set(e.pointerId,[e.clientX,e.clientY]);return;}
  if(ptrs.size===1&&(!down||down.moved)){cam.az-=(e.clientX-p[0])*0.006;cam.el=Math.min(1.5,Math.max(0.03,cam.el+(e.clientY-p[1])*0.005));bump();}
  ptrs.set(e.pointerId,[e.clientX,e.clientY]);
  if(ptrs.size===2){const [a,b]=[...ptrs.values()];const d=Math.hypot(a[0]-b[0],a[1]-b[1]);cam.dist=cam.dgoal=Math.min(maxDist(),Math.max(minDist(),dist0*pinch0/Math.max(d,1)));userZoomed=true;bump();}
},on);
const endp=e=>{
  const d=down,click=!!d&&!d.moved&&ptrs.size===1&&e.type==='pointerup';ptrs.delete(e.pointerId);down=null;
  if(d&&d.gizmo){uiGizmoUp(d.gizmo,click);uiHover(cssPt(e));return;}
  if(click)uiClick(cssPt(e));
  if(e.pointerType==='mouse')uiHover(cssPt(e));
};
canvas.addEventListener('pointerup',endp,on);canvas.addEventListener('pointercancel',endp,on);
canvas.addEventListener('pointerleave',()=>{if(!ptrs.size&&ui.hover){ui.hover=null;ui.gizmoHot=null;emit('hover',{part:null});setCursor();}},on);
canvas.addEventListener('wheel',e=>{e.preventDefault();const dy=e.deltaY*(e.deltaMode===1?33:1)*(e.ctrlKey?2.2:1);cam.dgoal=Math.min(maxDist(),Math.max(minDist(),cam.dgoal*Math.exp(dy*0.0017)));userZoomed=true;bump();emit('interact',{kind:'zoom'});},{passive:false,signal:ac.signal});
const ro=new ResizeObserver(()=>{rw=0;sizeTargets();if(!userZoomed&&RING)cam.dgoal=homeDist();});ro.observe(canvas);

/* ---------------------------------------------------------------------- API */
const NUM={uk:[0,30,0.5],width:[4,12,0.5],thick:[1.4,3.2,0.1],shank:[15,100,5],load:[5,80,5],exposure:[0.4,2.2,0.05],dof:[0,1.5,0.05],fov:[120,180,5]};
const ENUM={font:Object.keys(FONTS),gap:['low','mid','close'],metal:Object.keys(METALS),finish:Object.keys(FINISH),surface:Object.keys(SURF),pose:['lying','standing'],lens:['standard','fisheye']};
const BOOL=['repeat','bars','bevel','heat','bandFit'];
const cleanText=v=>String(v==null?'':v).toUpperCase().replace(/[^A-Z0-9 &+\-#\/@$]/g,'').slice(0,24);
/* connectors: at most 8, each {k: gap index, y: mm from the mid-plane} or, inside a letter, {l: piece index, x: 0..1 across it, y} */
const cleanConns=v=>Array.isArray(v)?v.slice(0,8).filter(c=>c&&Number.isFinite(+c.y)&&(c.l!=null?Number.isInteger(+c.l)&&+c.l>=0&&+c.l<64&&Number.isFinite(+c.x):Number.isInteger(+c.k)&&+c.k>=0&&+c.k<64))
  .map(c=>{const y=Math.max(-8,Math.min(8,Math.round(+c.y*100)/100));return c.l!=null?{l:+c.l,x:Math.max(0,Math.min(1,Math.round(+c.x*1000)/1000)),y}:{k:+c.k,y};}):null;
/* removed automatic bars: gap + the two pieces it joined ("3EV", "6R~"), at most 8 */
const cleanNoBars=v=>Array.isArray(v)?[...new Set(v.filter(x=>typeof x==='string'&&/^\d{1,2}[A-Z0-9 &+\-#\/@$~]{2}$/.test(x)))].slice(0,8):null;
const snap=(v,[lo,hi,stp])=>{v=Math.min(hi,Math.max(lo,+v));return +(Math.round((v-lo)/stp)*stp+lo).toFixed(4);};
/* write a patch into st; returns what has to happen next (geometry delay, pose change, …) */
function applyPatch(patch){
  const r={geo:-1,pose:false,stress:false,accum:false,lens:false};
  for(let [k,v] of Object.entries(patch||{})){
    let nv;
    if(k==='us'){if(patch.uk!=null||!Number.isFinite(+v))continue;k='uk';v=usToUk(+v);}   /* older pages sent US sizes */
    if(k==='text')nv=cleanText(v);
    else if(NUM[k]){if(v==null||v===''||!Number.isFinite(+v))continue;nv=snap(v,NUM[k]);}
    else if(ENUM[k]){if(!ENUM[k].includes(v))continue;nv=v;}
    else if(BOOL.includes(k))nv=!!v;
    else if(k==='conns'){nv=cleanConns(v);if(!nv||JSON.stringify(nv)===JSON.stringify(st.conns))continue;}
    else if(k==='noBars'){nv=cleanNoBars(v);if(!nv||JSON.stringify(nv)===JSON.stringify(st.noBars))continue;}
    else continue;
    if(st[k]===nv)continue;
    st[k]=nv;
    if(k==='text')r.geo=r.geo<0?220:Math.min(r.geo,220);
    else if(k==='uk'||k==='width'||k==='thick'||k==='shank')r.geo=r.geo<0?120:Math.min(r.geo,120);
    else if(k==='repeat'||k==='font'||k==='gap'||k==='bars'||k==='bevel'||k==='bandFit'||k==='conns'||k==='noBars')r.geo=r.geo<0?10:Math.min(r.geo,10);
    else if(k==='pose')r.pose=true;
    else if(k==='metal'||k==='load'){r.stress=true;r.accum=true;}
    else if(k==='lens'||k==='fov')r.lens=true;
    else r.accum=true;                                   /* finish, surface, exposure, dof, heat */
  }
  return r;
}
function set(patch){
  const r=applyPatch(patch);
  if(r.pose){userZoomed=false;clearTimeout(rbTimer);rebuild().then(()=>defaultView());}
  else if(r.geo>=0)scheduleRebuild(r.geo);
  if(r.stress&&typeof applyStress==='function')applyStress();
  if(r.lens){userZoomed=false;if(RING)cam.dgoal=homeDist();}
  if(r.accum||r.lens)resetAccum();
  return Object.assign({},st);
}
function setInsets(o,opt){
  const shiftOnly=!!(opt&&opt.shiftOnly);let ch=false,chz=false;
  for(const k of ['top','right','bottom','left']){const v=Math.max(0,Math.round(+(o&&o[k])||0));
    if(insets[k]!==v){insets[k]=v;ch=true;}if(!shiftOnly&&zoomInsets[k]!==v){zoomInsets[k]=v;chz=true;}}
  if(ch||chz)resetAccum();
  if(chz&&!userZoomed&&RING)cam.dgoal=homeDist();
}
/* the current render as an image; with size, a square crop around the ring scaled to size px */
function snapshot(o){
  o=o||{};displayPT();
  if(!o.size)return new Promise(res=>canvas.toBlob(res,o.type||'image/png',o.quality));
  const sh=shiftNDC(),cx=rw/2+sh[0]*rh/2,cy=rh/2-sh[1]*rh/2,side=Math.min(rw,rh)*(o.crop||0.82);
  const c=document.createElement('canvas');c.width=c.height=o.size;
  c.getContext('2d').drawImage(canvas,cx-side/2,cy-side/2,side,side,0,0,o.size,o.size);
  return new Promise(res=>c.toBlob(res,o.type||'image/jpeg',o.quality||0.86));
}
function dispose(){
  if(!alive)return;alive=false;mounted=false;
  ac.abort();ro.disconnect();clearTimeout(rbTimer);clearTimeout(idleTimer);if(ui.hoverRaf)cancelAnimationFrame(ui.hoverRaf);
  dropFence();if(left.qs){left.qs.forEach(q=>gl.deleteQuery(q.q));left.qs=null;}
  if(ui.ctx){ui.ctx.setTransform(1,0,0,1,0,0);ui.ctx.clearRect(0,0,ui.overlay.width,ui.overlay.height);}canvas.style.cursor='';
  if(typeof FEM_STATE!=='undefined'){clearTimeout(FEM_STATE.timer);if(FEM_STATE.worker){FEM_STATE.worker.terminate();FEM_STATE.worker=null;}}
  if(SDFW.pool){SDFW.pool.forEach(w=>w.terminate());SDFW.pool=null;}SDFW.ok=false;
  if(window.__lettered&&window.__lettered.api===api)delete window.__lettered;
  host={on:null};
}
/* direct manipulation (m8): the page turns it on, reports the caret while it edits the word, and may clear the selection */
function setInteractive(v){ui.interactive=!!v;if(!ui.interactive){ui.hover=null;ui.sel=null;ui.edit=null;ui.gizmoHot=null;ui.tool=null;ui.preview=null;canvas.style.cursor='';}}
function setEditing(o){
  if(o&&o.active){const c=Math.max(0,o.caret|0);if(!ui.edit||ui.edit.caret!==c||ui.edit.text!==st.text){ui.edit={caret:c,text:st.text,followed:false};ui.editAt=performance.now();}if(ui.sel!=='letters')ui.sel='letters';}
  else ui.edit=null;
}
function select(part,index){ui.sel=part==='letters'||part==='band'?part:part==='conn'&&st.conns[index]?'conn:'+index
  :part==='bar'&&RING&&(RING.autoBars||[]).some(b=>b.k===index)?'bar:'+index:null;if(ui.sel!=='letters')ui.edit=null;return ui.sel?bboxOf(ui.sel):null;}
const api={id:ENGINE.id,version:ENGINE.version,set,get:()=>Object.assign({},st),setInsets,
  setInteractive,setEditing,select,setTool,layout,setOverlayStyle:o=>{Object.assign(ui.style,o||{});ui.styleV=(ui.styleV||0)+1;},
  snapshot,exportSTL,saveSTLAgain:()=>deliverSTL(),
  catalog:()=>({fonts:Object.keys(FONTS).map(k=>({id:k,label:FONTS[k].label,family:`RF-${k}`})),metals:Object.keys(METALS),finishes:Object.keys(FINISH),surfaces:Object.keys(SURF)}),
  dispose};

/* --------------------------------------------------------------------- boot */
applyPatch(host.initial);setInsets(host.insets);fishMix=st.lens==='fisheye'?1:0;
if(host.overlay&&host.overlay.getContext){ui.overlay=host.overlay;ui.ctx=host.overlay.getContext('2d');}
window.__lettered={api,st,rebuild,cam,defaultView,resetAccum,get count(){return count},get fc(){return fc},get busy(){return building},get focus(){const c=getCamera();return focusDist(c.pos,c.f);},get fishMix(){return fishMix},render:()=>{renderPass();displayPT();},sizeTargets,zoom:(mm,az,el)=>{cam.dist=cam.dgoal=mm;if(az!==undefined)cam.az=az;if(el!==undefined)cam.el=el;userZoomed=true;resetAccum();},set maxSamples(v){maxSamples=v},get maxSamples(){return maxSamples},CONV,PACE,get passes(){return passes},set passes(v){passes=v},get stride(){return stride},get vsync(){return vsync},get allSettled(){return allSettled},targetsNow:()=>({fbo:targets[cur].fbo,w:rw,h:rh}),get leftBox(){return left.box},get ring(){return RING},get fem(){return FEM_STATE},get need(){return NEED},exportSTL,applyStress,runAnalysis,femSolve,makeSDF,pick:(x,y)=>pickAt(x,y),connAt:(x,y)=>connCandidate([x,y]),get ui(){return ui},project:p=>project(p),caretX:c=>caretX(c)};
mounted=true;
(async()=>{
  await fontsReady(); if(!alive)return;
  sizeTargets();
  await rebuild(); if(!alive)return;
  await needWait(); if(!alive)return;          /* the first ring shows with its automatic bars settled (no pop-in) */
  defaultView(); emit('ready',{id:ENGINE.id,version:ENGINE.version,state:Object.assign({},st)}); requestAnimationFrame(frame);
})();
return api;
}

(window.RingEngines=window.RingEngines||{})[ENGINE.id]={id:ENGINE.id,version:ENGINE.version,mount};
window.dispatchEvent(new CustomEvent('ringengine:loaded',{detail:{id:ENGINE.id}}));
})();
