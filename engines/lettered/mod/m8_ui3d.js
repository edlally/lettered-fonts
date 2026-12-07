/* ====================================================================
   PART 8 — direct manipulation in 3D
   Hover / select the ring's parts (the lettering, the plain back band), a text caret drawn on the face of the letters
   while the page edits the word, and an up/down gumball on the selected part: the letter height on the lettering,
   the width of the plain band on the band (shank, % of the letter height, shown in mm), the height of a connector.
   Parts are 'letters', 'band', 'conn:<i>' (the i-th entry of st.conns) and 'bar:<k>' (the automatic bar at gap k; its
   gumball moves it up or down, which turns it into a connector at the new height, see barToConn). The connector tool (setTool('connector')) previews where a bar would land
   (two dashed lines) in an open gap between pieces, or between two strokes of one letter where that space is open to the
   ring's edge, and places it on click; over a closed gap or a closed space the cursor says no.
   Drawn on the host's overlay canvas (2D, CSS pixels, above the path-traced canvas); it never touches the path tracer.
   Picking ray-marches the exact CPU twin of the ring SDF (makeSDF, m7) through the same camera + lens as the shader.
   Pointer input arrives from the interaction section of engine.js (uiHover / uiClick / uiGizmo*).
   ==================================================================== */
const TAU=Math.PI*2;
const ui={interactive:false,overlay:null,ctx:null,drawn:false,hover:null,sel:null,edit:null,editAt:0,azGoal:null,
  gizmo:null,gizmoHot:null,hoverPt:null,hoverRaf:0,sdf:null,sdfFor:null,
  tool:null,preview:null,toolHit:false,pendingConn:null,connY:null,
  style:{line:'rgba(38,38,40,0.92)',wall:'rgba(38,38,40,0.045)',ink:'#1d1d1f',halo:'rgba(255,255,255,0.9)',accent:'#a8834c',
    label:'#1d1d1f',labelBg:'rgba(255,255,255,0.88)',font:'500 12px Inter, system-ui, sans-serif'}};

/* ---- frames: ring-local (axis = +y) <-> world (mm) ---- */
const localToWorld=p=>{const q=ringInfo.standing?[p[0],p[2],-p[1]]:p;return [q[0],q[1]+ringInfo.cy,q[2]];};
const worldToLocal=p=>{const q=[p[0],p[1]-ringInfo.cy,p[2]];return ringInfo.standing?[q[0],-q[2],q[1]]:q;};
const localDirToWorld=d=>ringInfo.standing?[d[0],d[2],-d[1]]:d;
const worldDirToLocal=d=>ringInfo.standing?[d[0],-d[2],d[1]]:d;
const onRing=(r,a,y)=>localToWorld([r*Math.sin(a),y,r*Math.cos(a)]);

/* ---- camera + lens, exactly as the shader's primary rays ---- */
function cssToNDC(x,y){const W=Math.max(1,canvas.clientWidth),H=Math.max(1,canvas.clientHeight),sh=shiftNDC();
  return [(x-0.5*W)/(0.5*H)-sh[0],(0.5*H-y)/(0.5*H)-sh[1]];}
function screenRay(x,y){
  const C=getCamera(),n=cssToNDC(x,y),T=Math.tan(0.2);
  let rd=vN(vA(C.f,vA(vM(C.r,n[0]*T),vM(C.u,n[1]*T))));
  if(fishMix>0){const g=fishGeom(),rq=Math.hypot(n[0],n[1]),th=2*Math.asin(Math.min(rq/(2*g.f),0.99905));
    const dx=rq>1e-7?n[0]/rq:0,dy=rq>1e-7?n[1]/rq:0;
    const rf=vA(vM(C.f,Math.cos(th)),vM(vA(vM(C.r,dx),vM(C.u,dy)),Math.sin(th)));rd=vN(vA(vM(rd,1-fishMix),vM(rf,fishMix)));}
  return {ro:C.pos,rd};
}
/* world point -> [cssX, cssY, camera-space depth], or null if it cannot be shown */
function project(p,C){
  C=C||getCamera();const v=vS(p,C.pos),x=vD(v,C.r),y=vD(v,C.u),z=vD(v,C.f),T=Math.tan(0.2);
  const rect=z>1e-6?[x/(z*T),y/(z*T)]:null;let n=rect;
  if(fishMix>0){const g=fishGeom(),l=Math.hypot(x,y,z)||1e-9,th=Math.acos(Math.max(-1,Math.min(1,z/l)));
    const rr=2*g.f*Math.sin(th/2),q=Math.hypot(x,y)||1e-9,fn=[x/q*rr,y/q*rr];
    n=(fishMix>=1||!rect)?fn:[rect[0]+(fn[0]-rect[0])*fishMix,rect[1]+(fn[1]-rect[1])*fishMix];}
  if(!n)return null;
  const W=canvas.clientWidth,H=canvas.clientHeight,sh=shiftNDC();
  return [(n[0]+sh[0])*0.5*H+0.5*W,0.5*H-(n[1]+sh[1])*0.5*H,z];
}

/* ---- the word: which raw character each glyph piece came from (same trimming/collapsing as planRing) ---- */
function pieceRawOf(text,gap){
  const raw=String(text).toUpperCase(),out=[];let started=false,space=-1;
  for(let j=0;j<raw.length;j++){const ch=raw[j];
    if(/\s/.test(ch)){if(started&&space<0)space=j;continue;}
    if(space>=0){if(gap!=='close')out.push(space);space=-1;}
    out.push(j);started=true;}
  return out;
}
const inkSpan=it=>[it.X+it.rec.minL*it.s,it.X+it.rec.maxR*it.s];
function caretX(c){
  const R=RING,ins=R&&R.inst,map=R&&R.pieceRaw;if(!ins||!map||!map.length||ins.length<map.length)return null;
  const m=map.length;c=Math.max(0,Math.min(c,R.text.length));
  let j=0;while(j<m&&map[j]<c)j++;
  if(j===0)return inkSpan(ins[0])[0];
  const right=inkSpan(ins[j-1])[1];
  if(j===m)return right+(c>0&&/\s/.test(R.text[c-1])?0.32*R.cap:0);
  return 0.5*(right+inkSpan(ins[j])[0]);
}
/* strip position u (0..1 around the ring) -> caret index in the raw text */
function caretFromU(u){
  const R=RING,ins=R&&R.inst,map=R&&R.pieceRaw;if(!ins||!map||!map.length)return R?R.text.length:0;
  const m=map.length,x=u*R.W;let best=null;
  for(let i=0;i<ins.length;i++){const s=inkSpan(ins[i]);
    for(const o of [-R.W,0,R.W]){const a=s[0]+o,b=s[1]+o,d=x<a?a-x:x>b?x-b:0;if(!best||d<best.d)best={d,j:i%m,after:x>0.5*(a+b)};}}
  const j=best.j;return best.after?(j+1<m?map[j+1]:R.text.length):map[j];
}

/* ---- parts as annular-sector boxes in ring-local space (angles a, radii r, heights y; mm) ---- */
const partKind=p=>p&&p.startsWith('conn:')?'conn':p&&p.startsWith('bar:')?'bar':p;
const partIdx=p=>p&&p.startsWith('conn:')?+p.slice(5):p&&p.startsWith('bar:')?+p.slice(4):-1;
const partInfo=p=>{const k=partKind(p);return k==='conn'||k==='bar'?{part:k,index:partIdx(p)}:{part:p||null};};
/* the drawn copy (nearest the camera) of a rect list: a repeated word has one per repeat */
function nearestRect(list){
  const R=RING;if(!list.length)return null;const lc=worldToLocal(getCamera().pos),ac=Math.atan2(lc[0],lc[2]);let best=null,bd=9;
  for(const rc of list){const a=((rc.x0+rc.x1)/2/R.W-0.5)*TAU,d=Math.abs(((a-ac+Math.PI)%TAU+TAU)%TAU-Math.PI);if(d<bd){bd=d;best=rc;}}return best;
}
const autoBarsAt=k=>RING&&RING.autoBars?RING.autoBars.filter(b=>b.k===k):[];
/* the placed copy of connector ci nearest the camera (a repeated word has one per repeat) */
function connRect(ci){
  const R=RING,pc=R&&R.conns&&R.conns[ci];
  if(pc&&pc.ok&&pc.rects.length)return nearestRect(pc.rects);
  const pd=ui.pendingConn;return pd&&pd.ci===ci?pd.rect:null;
}
function partBox(part){
  const R=RING;if(!R)return null;const pl=R.plan,g=R.g,mm=0.35,hl=R.halfMM,ins=R.inst||[],pad=mm/g.rmid;
  const ang=x=>(x/R.W-0.5)*TAU;
  if(partKind(part)==='conn'){
    const ci=partIdx(part),c=st.conns[ci],rc=connRect(ci);if(!c||!rc)return null;
    const pc=R.conns&&R.conns[ci],moved=ui.connY&&ui.connY.ci===ci&&ui.connY.ring===R;
    const yc=moved||!(pc&&pc.ok)?c.y:pc.y,hh=(rc.y1-rc.y0)/R.ppm/2,m=0.15,pa=m/g.rin;
    return {a0:ang(rc.x0)-pa,a1:ang(rc.x1)+pa,full:false,y0:yc-hh-m,y1:yc+hh+m,ri:g.rin-m,ro:g.rin+barT()+m};
  }
  if(partKind(part)==='bar'){
    const rc=nearestRect(autoBarsAt(partIdx(part)).map(b=>b.rect));if(!rc)return null;const m=0.15,pa=m/g.rin;
    return {a0:ang(rc.x0)-pa,a1:ang(rc.x1)+pa,full:false,y0:connRowY(R,rc.y1)-m,y1:connRowY(R,rc.y0)+m,ri:g.rin-m,ro:g.rin+barT()+m};
  }
  const ext=()=>{let x0=1e9,x1=-1e9;for(const it of ins){const s=inkSpan(it);x0=Math.min(x0,s[0]);x1=Math.max(x1,s[1]);}return [x0,x1];};
  if(part==='letters'){
    if(pl.mode==='shank'&&ins.length){const [x0,x1]=ext();return {a0:ang(x0)-pad,a1:ang(x1)+pad,full:false,y0:-hl-mm,y1:hl+mm,ri:g.rin-mm,ro:g.rout+mm};}
    return {a0:-Math.PI,a1:Math.PI,full:true,y0:-hl-mm,y1:hl+mm,ri:g.rin-mm,ro:g.rout+mm};
  }
  if(part==='band'&&pl.mode==='shank'&&ins.length){
    const [x0,x1]=ext(),hS=Math.max(6,Math.round(st.shank/100*R.cap))/R.ppm,step=Math.min(0.4,0.2*(g.rout-g.rin));
    return {a0:ang(x1)+pad,a1:ang(x0+R.W)-pad,full:false,y0:-hS/2-mm,y1:hS/2+mm,ri:g.rin-mm,ro:g.rout-step+mm};
  }
  return null;
}
function boxScreen(b,C){
  const N=Math.max(8,Math.ceil((b.a1-b.a0)/TAU*120));
  const arc=(r,y)=>{const o=[];for(let i=0;i<=N;i++)o.push(project(onRing(r,b.a0+(b.a1-b.a0)*i/N,y),C));return o;};
  return {N,ot:arc(b.ro,b.y1),ob:arc(b.ro,b.y0),it:arc(b.ri,b.y1),ib:arc(b.ri,b.y0)};
}
/* screen boxes (CSS px) of the whole ring and of the selected part, for page UI that must keep clear of the ring */
function layout(){
  const R=RING;if(!R)return {ring:null,part:null};const C=getCamera(),g=R.g,h=ringInfo.boundH||R.halfMM+0.3,ro=ringInfo.boundR||g.rout+0.3;
  let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;
  for(let i=0;i<32;i++){const a=i/32*TAU;for(const y of [-h,h]){const q=project(onRing(ro,a,y),C);if(q){x0=Math.min(x0,q[0]);y0=Math.min(y0,q[1]);x1=Math.max(x1,q[0]);y1=Math.max(y1,q[1]);}}}
  return {ring:x0<x1?{x0,y0,x1,y1}:null,part:ui.sel?bboxOf(ui.sel):null};
}
function bboxOf(part){
  const b=partBox(part);if(!b)return null;const s=boxScreen(b);let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;
  for(const k of ['ot','ob','it','ib'])for(const p of s[k])if(p){x0=Math.min(x0,p[0]);y0=Math.min(y0,p[1]);x1=Math.max(x1,p[0]);y1=Math.max(y1,p[1]);}
  return x0<x1?{x0,y0,x1,y1}:null;
}

/* ---- picking ---- */
function ringSDF(){if(ui.sdfFor!==RING){ui.sdfFor=RING;ui.sdf=RING?makeSDF(RING):null;}return ui.sdf;}
function pickAt(x,y){
  const S=ringSDF();if(!S||!RING)return null;
  const {ro,rd}=screenRay(x,y),lo=worldToLocal(ro),ld=worldDirToLocal(rd);
  const Rb=ringInfo.boundR||ringInfo.rout+0.4,hh=ringInfo.boundH;
  const a=ld[0]*ld[0]+ld[2]*ld[2],bq=lo[0]*ld[0]+lo[2]*ld[2],cq=lo[0]*lo[0]+lo[2]*lo[2]-Rb*Rb;
  let t0=-1e9,t1=1e9;
  if(a>1e-9){const di=bq*bq-a*cq;if(di<0)return null;const s=Math.sqrt(di);t0=(-bq-s)/a;t1=(-bq+s)/a;}else if(cq>0)return null;
  if(Math.abs(ld[1])>1e-9){const ta=(-hh-lo[1])/ld[1],tb=(hh-lo[1])/ld[1];t0=Math.max(t0,Math.min(ta,tb));t1=Math.min(t1,Math.max(ta,tb));}
  else if(Math.abs(lo[1])>hh)return null;
  if(t1<0||t0>t1)return null;
  let t=Math.max(t0,0);
  for(let i=0;i<240&&t<=t1;i++){
    const p=[lo[0]+ld[0]*t,lo[1]+ld[1]*t,lo[2]+ld[2]*t],d=S.sdfAt(p[0],p[1],p[2]);
    if(d<0.005){
      const u=Math.atan2(p[0],p[2])/TAU+0.5,s4=new Float64Array(4);S.planAt(u,p[1],s4);
      const mode=RING.plan.mode;
      let part=mode==='shank'&&s4[3]<0.05&&s4[3]<s4[0]-0.02&&s4[3]<s4[2]?'band':'letters';
      if(s4[2]<0.06&&s4[0]>0.02&&(mode!=='shank'||s4[3]>0.02)){          /* on a bar: one of the customer's connectors, or an automatic bar? */
        const R=RING,x=u*R.W,row=R.H/2-p[1]*R.ppm,inR=rc=>{for(const o of [-R.W,0,R.W])if(x>=rc.x0+o-2&&x<=rc.x1+o+2&&row>=rc.y0-2&&row<=rc.y1+2)return true;return false;};
        (R.conns||[]).forEach((c,i)=>{if(part.includes(':'))return;if(c.rects.some(inR))part='conn:'+i;});
        if(!part.includes(':'))for(const b of R.autoBars||[])if(inR(b.rect)){part='bar:'+b.k;break;}
      }
      return {part,u,local:p};
    }
    t+=Math.max(d*0.9,0.003);
  }
  return null;
}

/* ---- the gumball (screen-space, anchored to the top edge of the selected part) ----
   Letters and band are centred on the ring's mid-plane, so their value changes by twice the edge movement (the edge
   follows the pointer); a connector simply moves with the pointer. */
const bandMM=()=>RING?st.shank/100*(RING.cap/RING.ppm):0;   /* exactly as the site works it out (shank% × letterHeight) */
function putNum(key,v,step,min,max){v=Math.max(min,Math.min(max,Math.round(v/step)*step));v=+v.toFixed(3);if(v===st[key])return;set({[key]:v});emit('params',{[key]:v});}
/* move connector ci to height y, sliding to the nearest height where it fits */
function putConnY(ci,y){
  const R=RING,c=st.conns[ci];if(!R||!c||!R.barD)return;const d=R.barD;let ny,nx=null;
  if(c.l!=null){                                                 /* inside a letter: only through open space (itself left out) */
    const it=letterInsts(R,c.l)[0],open=ringOpenIn(R);if(!it||!open)return;const gx=gxOf(it,c.x);
    const q=inNearest(R,it,gx,Math.round(R.H/2-y*R.ppm-it.Y-d.hbPx/2),d,open,inBusy(R,ci));if(!q)return;
    ny=+connRowY(R,it.Y+q.s0+d.hbPx/2).toFixed(2);nx=+xOf(it,q.gx).toFixed(3);   /* it follows a slanted space across */
  }else{
    const ji=connJoints(R,c.k)[0],jt=ji!=null?R.joints[ji]:null;if(!jt||!jt.rows)return;
    const s0=connNearest(jt,Math.round(R.H/2-y*R.ppm-jt.rows.Y-d.hbPx/2),d,R.plan.cap,gapBusy(R,ji,ci));if(s0<0)return;
    ny=+connRowY(R,jt.rows.Y+s0+d.hbPx/2).toFixed(2);
  }
  if(ny===c.y&&(nx==null||nx===c.x))return;
  const list=st.conns.map((o,i)=>i===ci?Object.assign({},o,nx==null?{y:ny}:{y:ny,x:nx}):o);ui.connY={ci,ring:R};set({conns:list});emit('params',{conns:list});
}
const connPos=y=>Math.abs(y)<0.05?'centred':`${Math.abs(y).toFixed(1)} mm ${y>0?'up':'down'}`;
/* an automatic bar has a gumball too. It stays automatic until it moves: the first move turns it into a connector of
   the customer's at the new height (same gap, same size), and the automatic bar is switched off for that joint
   (st.noBars), so deleting the moved bar later really removes it. The drag carries on as that connector. */
const autoBarY=k=>{const b=autoBarsAt(k),rc=b.length?nearestRect(b.map(o=>o.rect)):null;return rc&&RING?connRowY(RING,(rc.y0+rc.y1)/2):0;};
const barMovable=k=>autoBarsAt(k).length>0&&(st.conns||[]).length<8;
function barToConn(k,y){
  const R=RING,b=autoBarsAt(k)[0];if(!R||!R.barD||!b||!barMovable(k))return null;const d=R.barD;
  const rects=[];let ny=null;
  for(const ji of connJoints(R,k)){const jt=R.joints[ji];if(!gapOpen(R,ji))continue;     /* every repeat of the gap */
    const s0=connNearest(jt,Math.round(R.H/2-y*R.ppm-jt.rows.Y-d.hbPx/2),d,R.plan.cap);if(s0<0)continue;
    rects.push(connFit(jt,s0,d,R.plan.cap));if(ny==null)ny=+connRowY(R,jt.rows.Y+s0+d.hbPx/2).toFixed(2);}
  if(ny==null||Math.abs(ny-autoBarY(k))<0.01)return null;         /* nowhere to go, or not moved (yet) */
  const live=new Set((R.bars||[]).map(o=>o.key)),off=(st.noBars||[]).filter(x=>live.has(x)&&x!==b.key);
  if(off.length<8)off.push(b.key);                                 /* the list is full: the bar comes back if the connector goes */
  const conns=(st.conns||[]).concat([{k,y:ny}]),ci=conns.length-1;
  ui.pendingConn={ci,rect:nearestRect(rects)};ui.connY={ci,ring:R};      /* the copy the customer was looking at */
  set({conns,noBars:off});emit('params',{conns,noBars:off});
  ui.sel='conn:'+ci;emit('select',{part:'conn',index:ci,bbox:bboxOf(ui.sel),a:b.a,b:b.b,inside:false});
  return {P:GIZMO.conn,ci};
}
const GIZMO={
  letters:{name:'Letters',get:()=>st.width,put:v=>putNum('width',v,0.5,4,12),perMM:()=>2,step:0.5,label:()=>`${st.width.toFixed(1)} mm`},
  band:{name:'Band',get:()=>st.shank,put:v=>putNum('shank',v,5,15,100),perMM:()=>RING?200/(RING.cap/RING.ppm):10,step:5,label:()=>`${bandMM().toFixed(1)} mm`},
  conn:{name:'Connector',get:ci=>st.conns[ci]?st.conns[ci].y:0,put:(v,ci)=>putConnY(ci,v),perMM:()=>1,step:0.25,label:ci=>connPos(st.conns[ci]?st.conns[ci].y:0)},
  bar:{name:'Bar',get:k=>autoBarY(k),put:(v,k)=>barToConn(k,v),perMM:()=>1,step:0.25,label:k=>connPos(autoBarY(k))},
};
function gizmoGeom(C){
  const kind=partKind(ui.sel);if(!GIZMO[kind])return null;
  if(kind==='bar'&&!barMovable(partIdx(ui.sel)))return null;        /* eight connectors already: an automatic bar can't move */
  const b=ui.sel&&partBox(ui.sel);if(!b)return null;
  const lc=worldToLocal(C.pos);let ac=Math.atan2(lc[0],lc[2]);if(ui.edit)ac+=0.3;   /* beside the caret while typing */
  if(kind==='conn'||kind==='bar')ac=0.5*(b.a0+b.a1);
  let a=ac;
  if(!b.full){const mid=0.5*(b.a0+b.a1),half=Math.max(0,0.5*(b.a1-b.a0)-0.06);let d=((ac-mid+Math.PI)%TAU+TAU)%TAU-Math.PI;d=Math.max(-half,Math.min(half,d));a=mid+d;}
  const B=onRing(b.ro-0.35,a,b.y1),A=localDirToWorld([0,1,0]);
  const p0=project(B,C),p1=project(vA(B,A),C);if(!p0||!p1)return null;
  let dx=p1[0]-p0[0],dy=p1[1]-p0[1];const ppm=Math.hypot(dx,dy);if(ppm<0.05)return null;dx/=ppm;dy/=ppm;
  const s0=[p0[0]+dx*16,p0[1]+dy*16],s1=[p0[0]+dx*76,p0[1]+dy*76];
  return {base:[p0[0],p0[1]],dir:[dx,dy],ppm,s0,s1};
}
function gizmoZone(pt){
  const g=ui.gizmo;if(!g||!pt)return null;
  const L=Math.hypot(g.s1[0]-g.s0[0],g.s1[1]-g.s0[1]),vx=pt[0]-g.s0[0],vy=pt[1]-g.s0[1];
  const along=vx*g.dir[0]+vy*g.dir[1],across=Math.abs(-vx*g.dir[1]+vy*g.dir[0]);
  if(across>13||along<-14||along>L+14)return null;
  return along>L-16?'up':along<16?'down':'drag';
}

/* ---- pointer hooks (called from engine.js) ---- */
function setCursor(){
  const g=ui.gizmo;
  if(ui.tool){canvas.style.cursor=ui.preview?'copy':ui.toolHit?'not-allowed':'crosshair';return;}
  canvas.style.cursor=ui.gizmoHot?(g&&Math.abs(g.dir[1])>=Math.abs(g.dir[0])?'ns-resize':'ew-resize')
    :ui.hover==='letters'?'text':ui.hover?'pointer':'';
}
/* ---- the connector tool ---- */
function setTool(t){
  ui.tool=t==='connector'?'connector':null;ui.preview=null;ui.toolHit=false;
  if(ui.tool){ui.edit=null;ui.sel=null;ui.hover=null;ui.gizmoHot=null;}
  setCursor();
}
/* first point of the lettering band (letters or the gaps between them) along the pointer ray */
function ringPointAt(x,y){
  const R=RING;if(!R)return null;const g=R.g,{ro,rd}=screenRay(x,y),lo=worldToLocal(ro),ld=worldDirToLocal(rd);
  const Rb=g.rout+0.05,hh=R.halfMM+0.2;
  const a=ld[0]*ld[0]+ld[2]*ld[2],bq=lo[0]*ld[0]+lo[2]*ld[2],cq=lo[0]*lo[0]+lo[2]*lo[2]-Rb*Rb;let t0=-1e9,t1=1e9;
  if(a>1e-9){const di=bq*bq-a*cq;if(di<0)return null;const sq=Math.sqrt(di);t0=(-bq-sq)/a;t1=(-bq+sq)/a;}else if(cq>0)return null;
  if(Math.abs(ld[1])>1e-9){const ta=(-hh-lo[1])/ld[1],tb=(hh-lo[1])/ld[1];t0=Math.max(t0,Math.min(ta,tb));t1=Math.min(t1,Math.max(ta,tb));}
  else if(Math.abs(lo[1])>hh)return null;
  if(t1<0||t0>t1)return null;
  for(let t=Math.max(t0,0);t<=t1;t+=0.03){const px=lo[0]+ld[0]*t,py=lo[1]+ld[1]*t,pz=lo[2]+ld[2]*t;
    if(Math.hypot(px,pz)>=g.rin-0.02)return {u:Math.atan2(px,pz)/TAU+0.5,y:py};}
  return null;
}
/* where a connector would land for the pointer at pt: the nearest gap, at the nearest height where one fits clear of
   the connectors already there. Any gap with open space between its pieces takes one, thin joint or solid (gapOpen,
   m7; an automatic bar there is replaced by the customer's); a closed gap doesn't ({hit, closed}: the pointer is on a
   closed gap row, or the gap has no open space). */
function connCandidate(pt){
  const R=RING;if(!R||!R.barD||!pt||R.plan.mode==='plain')return null;const h=ringPointAt(pt[0],pt[1]);if(!h)return null;
  const x=h.u*R.W,d=R.barD,J=R.joints;let best=-1,bd=1e9;
  const inside=inLetterCandidate(R,x,h.y);if(inside)return inside;
  /* the gap whose open space the pointer is in (between A's right edge and B's left edge on the pointer's row) wins;
     otherwise the gap nearest to where the pieces touch. For an L the touch is at the tip of its foot, so the open
     space above the foot, near the upright, used to fall to the joint before the L (often solid: blocked) */
  const row=R.H/2-h.y*R.ppm;
  for(let i=0;i<J.length&&best<0;i++){const rs=J[i].rows;if(!rs)continue;const r=Math.round(row-rs.Y);if(r<0||r>=rs.h||!rs.ok[r])continue;
    for(const o of [0,R.W,-R.W]){const xx=x+o;if(xx>=rs.xa[r]-0.15*R.ppm&&xx<=rs.xb[r]+0.15*R.ppm&&rs.xb[r]-rs.xa[r]>0.75){best=i;bd=0;break;}}}
  if(best<0)for(let i=0;i<J.length;i++){const dx=Math.abs((((x-J[i].x)%R.W)+R.W*1.5)%R.W-R.W/2);if(dx<bd){bd=dx;best=i;}}
  if(best<0||bd>0.8*R.cap||!J[best].rows)return {hit:true};
  const jt=J[best];if(gapClosedAt(jt,row-jt.rows.Y)||!gapOpen(R,best))return gapAny(R,best)?{hit:true,closed:true}:{hit:true};
  const s0=connNearest(jt,Math.round(row-jt.rows.Y-d.hbPx/2),d,R.plan.cap,gapBusy(R,best,-1));if(s0<0)return {hit:true};
  const rect=connFit(jt,s0,d,R.plan.cap);
  return {hit:true,ji:best,k:R.plan.mode==='cyc'?best%R.plan.pieces.length:best,rect,y:+connRowY(R,rect.y0+d.hbPx/2).toFixed(2),a:jt.a,b:jt.b};
}
/* the pointer between two strokes of one letter: a bar there if the space is open ({hit} = closed, no bar), else null */
function inLetterCandidate(R,x,y){
  const row=R.H/2-y*R.ppm,d=R.barD,m=R.plan.pieces?R.plan.pieces.length:0;
  for(let i=0;i<(R.inst||[]).length;i++){const it=R.inst[i];if(it.rec.ch===' ')continue;
    for(const o of [0,R.W,-R.W]){const gx=(x+o-it.X)/it.s,gr=Math.round(row-it.Y);
      if(gx<0||gx>=it.rec.w||!sidesAt(it.rec,gr,gx))continue;
      const open=ringOpenIn(R);if(!open)return null;
      const want=Math.round(row-it.Y-d.hbPx/2),f0=inFit(R,it,gx,want,d,open);
      if(f0&&f0.closed)return {hit:true,closed:true};
      const q=inNearest(R,it,gx,want,d,open,inBusy(R,-1));if(!q)return {hit:true};
      const rect=inFit(R,it,q.gx,q.s0,d,open),l=R.plan.mode==='cyc'?i%m:i;
      return {hit:true,l,x:+xOf(it,q.gx).toFixed(3),rect,y:+connRowY(R,rect.y0+d.hbPx/2).toFixed(2),a:it.rec.ch,b:null};}}
  return null;
}
function placeConn(c){
  const list=(st.conns||[]).slice();
  if(list.length>=8){setTool(null);emit('tool',{tool:null,full:true});return;}   /* a gap or space takes several (connCandidate keeps them apart) */
  list.push(c.l!=null?{l:c.l,x:c.x,y:c.y}:{k:c.k,y:c.y});const ci=list.length-1;ui.pendingConn={ci,rect:c.rect};set({conns:list});emit('params',{conns:list});
  setTool(null);emit('tool',{tool:null});
  ui.sel='conn:'+ci;
  emit('select',{part:'conn',index:ci,bbox:bboxOf(ui.sel),a:c.a,b:c.b,inside:c.l!=null});
}
function uiHover(pt){
  if(!ui.interactive)return;
  ui.hoverPt=pt;if(ui.hoverRaf)return;
  ui.hoverRaf=requestAnimationFrame(()=>{ui.hoverRaf=0;if(!alive)return;
    const p=ui.hoverPt;
    if(ui.tool){const c=p?connCandidate(p):null;ui.preview=c&&c.rect?c:null;ui.toolHit=!!(c&&c.hit);setCursor();return;}
    ui.gizmoHot=gizmoZone(p);
    const h=p&&!ui.gizmoHot?pickAt(p[0],p[1]):null,part=h?h.part:null;
    if(part!==ui.hover){ui.hover=part;emit('hover',partInfo(part));}
    setCursor();});
}
function uiPointerDown(pt){
  ui.azGoal=null;
  if(!ui.interactive||ui.tool)return null;
  const z=gizmoZone(pt);
  if(!z){if(ui.hover){ui.hover=null;emit('hover',{part:null});}canvas.style.cursor='';return null;}
  const P=GIZMO[partKind(ui.sel)];if(!P)return null;const ci=partIdx(ui.sel);
  return {zone:z,start:pt,P,ci,v0:P.get(ci),perMM:P.perMM(),ppm:ui.gizmo.ppm,dir:ui.gizmo.dir.slice()};
}
function uiGizmoDrag(pt,g){
  const along=(pt[0]-g.start[0])*g.dir[0]+(pt[1]-g.start[1])*g.dir[1];
  g.dragging=true;const r=g.P.put(g.v0+along/g.ppm*g.perMM,g.ci);
  if(r&&r.P){g.P=r.P;g.ci=r.ci;}                                   /* an automatic bar became a connector: keep dragging it */
}
function uiGizmoUp(g,click){if(click&&!g.dragging&&g.zone!=='drag')g.P.put(g.P.get(g.ci)+(g.zone==='up'?g.P.step:-g.P.step),g.ci);}
/* the two pieces a connector or an automatic bar joins (a piece is a character, ' ' for a gap bar, 'band' for the band) */
function partPair(part){
  const k=partKind(part),i=partIdx(part);
  if(k==='conn'){const pc=RING&&RING.conns?RING.conns[i]:null;return pc?{a:pc.a,b:pc.b,inside:pc.l!=null}:{};}
  if(k==='bar'){const b=autoBarsAt(i)[0];return b?{a:b.a,b:b.b,key:b.key}:{};}
  return {};
}
function uiClick(pt){
  if(!ui.interactive)return;
  if(ui.tool){const c=connCandidate(pt);if(c&&c.rect){placeConn(c);return;}
    if(c&&c.hit)return;                                  /* on the letters, but nowhere a connector fits: keep the tool */
    setTool(null);emit('tool',{tool:null});return;}
  const h=pickAt(pt[0],pt[1]);
  if(!h){if(ui.sel||ui.edit){ui.sel=null;ui.edit=null;emit('select',{part:null});}return;}
  ui.sel=h.part;if(h.part!=='letters')ui.edit=null;
  emit('select',Object.assign(partInfo(h.part),{bbox:bboxOf(h.part),caret:h.part==='letters'?caretFromU(h.u):null},partPair(h.part)));
}

/* ---- drawing ---- */
function strokeRuns(c,pts,zc,alpha){
  /* one dashed polyline, split into runs nearer / further than the ring's centre (further = fainter) */
  let run=[],back=null;
  const flush=()=>{if(run.length>1){c.globalAlpha=alpha*(back?0.3:1);c.beginPath();c.moveTo(run[0][0],run[0][1]);for(let i=1;i<run.length;i++)c.lineTo(run[i][0],run[i][1]);c.stroke();}};
  for(let i=0;i<pts.length;i++){
    const p=pts[i];if(!p){flush();run=[];back=null;continue;}
    const q=pts[i+1],isBack=(q?0.5*(p[2]+q[2]):p[2])>zc;
    if(back===null)back=isBack;
    if(isBack!==back){run.push(p);flush();run=[p];back=isBack;}else run.push(p);
  }
  flush();c.globalAlpha=1;
}
function fillPoly(c,pts){if(pts.some(p=>!p))return;c.beginPath();c.moveTo(pts[0][0],pts[0][1]);for(let i=1;i<pts.length;i++)c.lineTo(pts[i][0],pts[i][1]);c.closePath();c.fill();}
function drawBox(c,b,C,strong){
  const s=boxScreen(b,C),zc=(project(localToWorld([0,0,0]),C)||[0,0,0])[2],N=s.N,rev=a=>a.slice().reverse();
  c.fillStyle=ui.style.wall;c.globalAlpha=strong?1:0.75;
  fillPoly(c,s.ot.concat(rev(s.ob)));fillPoly(c,s.it.concat(rev(s.ib)));fillPoly(c,s.ot.concat(rev(s.it)));fillPoly(c,s.ob.concat(rev(s.ib)));
  if(!b.full)for(const i of [0,N])fillPoly(c,[s.ot[i],s.ob[i],s.ib[i],s.it[i]]);
  c.globalAlpha=1;c.strokeStyle=ui.style.line;c.lineWidth=1;c.setLineDash([4,4]);c.lineCap='butt';
  const a=strong?1:0.7;
  for(const k of ['ot','ob','it','ib'])strokeRuns(c,s[k],zc,a);
  if(!b.full)for(const i of [0,N]){strokeRuns(c,[s.ot[i],s.ob[i]],zc,a);strokeRuns(c,[s.it[i],s.ib[i]],zc,a);strokeRuns(c,[s.ot[i],s.it[i]],zc,a);strokeRuns(c,[s.ob[i],s.ib[i]],zc,a);}
  c.setLineDash([]);
}
function drawCaret(c,C,now){
  if(!ui.edit||ui.sel!=='letters'||!RING)return;
  const x=caretX(ui.edit.caret),g=RING.g,hl=RING.halfMM;
  const a=x==null?Math.atan2(worldToLocal(C.pos)[0],worldToLocal(C.pos)[2]):(x/RING.W-0.5)*TAU;
  const pts=[];for(let i=0;i<=6;i++)pts.push(project(onRing(g.rout+0.25,a,-1.12*hl+2.24*hl*i/6),C));
  if(pts.some(p=>!p))return;
  if(((now-ui.editAt)%1060)>560)return;                         /* blink, solid right after each change */
  c.lineCap='round';
  for(const [w,col] of [[4.5,ui.style.halo],[2,ui.style.ink]]){c.strokeStyle=col;c.lineWidth=w;c.beginPath();c.moveTo(pts[0][0],pts[0][1]);for(const p of pts)c.lineTo(p[0],p[1]);c.stroke();}
}
function arrowHead(c,tip,dir,size){const px=-dir[1],py=dir[0];c.beginPath();c.moveTo(tip[0],tip[1]);
  c.lineTo(tip[0]-dir[0]*size+px*size*0.62,tip[1]-dir[1]*size+py*size*0.62);c.lineTo(tip[0]-dir[0]*size-px*size*0.62,tip[1]-dir[1]*size-py*size*0.62);c.closePath();}
function drawGizmo(c,g,dragging){
  const d=g.dir,hot=ui.gizmoHot||dragging,ink=hot?ui.style.accent:ui.style.ink;
  const up=[g.s1[0]+d[0]*11,g.s1[1]+d[1]*11],dn=[g.s0[0]-d[0]*11,g.s0[1]-d[1]*11],mid=[0.5*(g.s0[0]+g.s1[0]),0.5*(g.s0[1]+g.s1[1])];
  c.lineCap='round';
  for(const [w,col] of [[5,ui.style.halo],[1.6,ink]]){c.strokeStyle=col;c.lineWidth=w;c.beginPath();c.moveTo(g.s0[0],g.s0[1]);c.lineTo(g.s1[0],g.s1[1]);c.stroke();}
  for(const [tip,dir] of [[up,d],[dn,[-d[0],-d[1]]]]){arrowHead(c,tip,dir,11);c.fillStyle=ink;c.strokeStyle=ui.style.halo;c.lineWidth=2;c.stroke();c.fill();}
  c.beginPath();c.arc(mid[0],mid[1],4.5,0,TAU);c.fillStyle=ui.style.halo;c.fill();c.strokeStyle=ink;c.lineWidth=1.5;c.stroke();
  const P=GIZMO[partKind(ui.sel)];
  if(P){                                                              /* what it changes, always shown while selected */
    const txt=`${P.name} ${P.label(partIdx(ui.sel))}`;c.font=ui.style.font;const tw=c.measureText(txt).width;
    /* beside the handle, on the side with room (phones are narrow); kept inside the view */
    const Wv=c.canvas.clientWidth||c.canvas.width,half=tw/2+8,px=-d[1],py=d[0],at=sd=>mid[0]+px*sd*(16+half);
    let side=px>0?1:-1;if(at(side)+half>Wv-6||at(side)-half<6)side=-side;
    const cx=Math.min(Wv-6-half,Math.max(6+half,at(side))),cy=mid[1]+py*side*16;
    c.globalAlpha=hot?1:0.86;
    c.fillStyle=ui.style.labelBg;c.beginPath();c.roundRect(cx-tw/2-8,cy-11,tw+16,22,11);c.fill();
    c.fillStyle=hot?ui.style.accent:ui.style.label;c.textAlign='center';c.textBaseline='middle';c.fillText(txt,cx,cy+0.5);
    c.globalAlpha=1;
  }
}
/* while typing on a lying ring, turn the camera (like a text field scrolling) when the caret moves out of view */
function followCaret(C){
  const e=ui.edit;if(!e||e.followed||ringInfo.standing||!RING||RING.text!==st.text||building)return;
  e.followed=true;const x=caretX(e.caret);if(x==null)return;
  const a=(x/RING.W-0.5)*TAU,lc=worldToLocal(C.pos),d=((a-Math.atan2(lc[0],lc[2])+Math.PI)%TAU+TAU)%TAU-Math.PI;
  if(Math.abs(d)>0.8)ui.azGoal=cam.az+d;
}
function stepCaretFollow(dt){
  if(ui.azGoal==null)return;const d=ui.azGoal-cam.az;
  if(Math.abs(d)<0.004){cam.az=ui.azGoal;ui.azGoal=null;}else cam.az+=d*(1-Math.exp(-dt*14));
  resetAccum();bump();
}
/* the connector tool's preview: the bar's top and bottom edges on its outer face, as two dashed lines */
function drawConnPreview(c,pv,C){
  const R=RING,g=R.g,ang=x=>(x/R.W-0.5)*TAU,r=g.rin+barT(),a0=ang(pv.rect.x0),a1=ang(pv.rect.x1),N=14;
  c.strokeStyle=ui.style.line;c.lineWidth=1.3;c.setLineDash([4,3]);c.lineCap='butt';
  for(const y of [connRowY(R,pv.rect.y1),connRowY(R,pv.rect.y0)]){
    c.beginPath();let on=false;
    for(let i=0;i<=N;i++){const q=project(onRing(r,a0+(a1-a0)*i/N,y),C);if(!q){on=false;continue;}on?c.lineTo(q[0],q[1]):c.moveTo(q[0],q[1]);on=true;}
    c.stroke();}
  c.setLineDash([]);
}
/* called every animation frame */
function drawOverlay(now,dragging){
  if(ui.pendingConn&&RING&&RING.conns&&RING.conns[ui.pendingConn.ci]&&RING.conns[ui.pendingConn.ci].ok)ui.pendingConn=null;
  const o=ui.overlay;if(!o)return;const c=ui.ctx;
  if(ui.sel&&RING&&!partBox(ui.sel)){ui.sel=null;ui.edit=null;emit('select',{part:null});}
  const want=ui.interactive&&RING&&(ui.hover||ui.sel||(ui.tool&&ui.preview))&&(fishMix===0||fishMix===1);
  if(!want){if(ui.drawn){c.setTransform(1,0,0,1,0,0);c.clearRect(0,0,o.width,o.height);ui.drawn=false;}ui.gizmo=null;return;}
  const W=canvas.clientWidth,H=canvas.clientHeight,dpr=Math.min(2,window.devicePixelRatio||1);
  /* redrawn only when something it shows has changed (and at least once a second): an unchanged overlay costs nothing,
     so a selected part no longer keeps the page drawing every frame once the render has settled */
  const blink=ui.edit&&ui.sel==='letters'?(((now-ui.editAt)%1060)>560?1:0):0;
  const sig=[W,H,dpr,cam.az,cam.el,cam.dist,ringInfo.cy,fishMix,insets.left,insets.top,insets.right,insets.bottom,RING,RING&&RING.evt,
    ui.hover,ui.sel,ui.tool,ui.preview,ui.gizmoHot,blink,ui.edit&&ui.edit.caret,ui.edit&&ui.edit.text,ui.connY,ui.styleV,st.conns,st.noBars,st.shank,st.width,st.thick,ui.pendingConn];
  if(!dragging&&!down&&ui.drawn&&ui.sig&&now-ui.drawnAt<1000&&sig.every((v,i)=>v===ui.sig[i])){followCaret(getCamera());return;}
  ui.sig=sig;ui.drawnAt=now;
  if(o.width!==Math.round(W*dpr)||o.height!==Math.round(H*dpr)){o.width=Math.round(W*dpr);o.height=Math.round(H*dpr);}
  c.setTransform(1,0,0,1,0,0);c.clearRect(0,0,o.width,o.height);c.setTransform(dpr,0,0,dpr,0,0);
  const C=getCamera();
  if(ui.tool){ui.gizmo=null;if(ui.preview)drawConnPreview(c,ui.preview,C);ui.drawn=true;return;}
  if(ui.hover&&ui.hover!==ui.sel){const b=partBox(ui.hover);if(b)drawBox(c,b,C,false);}
  if(ui.sel){const b=partBox(ui.sel);if(b)drawBox(c,b,C,true);}
  followCaret(C);drawCaret(c,C,now);
  ui.gizmo=ui.sel?gizmoGeom(C):null;
  if(ui.gizmo)drawGizmo(c,ui.gizmo,dragging);
  ui.drawn=true;
}
