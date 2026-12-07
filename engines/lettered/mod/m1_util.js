/* ====================================================================
   PART 1 — small maths helpers (camera, picking, overlay)
   ==================================================================== */
const lerp=(a,b,t)=>a+(b-a)*t;
const vS=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]], vA=(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]];
const vM=(a,s)=>[a[0]*s,a[1]*s,a[2]*s], vD=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const vX=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const vL=a=>Math.hypot(a[0],a[1],a[2]), vN=a=>{const l=vL(a)||1;return [a[0]/l,a[1]/l,a[2]/l];};
