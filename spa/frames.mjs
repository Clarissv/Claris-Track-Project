import {station} from './strips.mjs';

// Survey coordinates stay fixed as the pit line moves. Terrain and barrier
// control points are specified in this frame, not relative to the car path.
export function siteFrame(meta) {
  const {origin,direction}=meta.pitLayout.site;
  return pitFrame({pitLayout:{straightOrigin:origin,straightDirection:direction}});
}

export function pitFrame(meta) {
  const {straightOrigin:[x,z],straightDirection:[dx,dz]}=meta.pitLayout;
  return {
    forward:[dx,0,dz], across:[dz,0,-dx],
    local:([px,,pz]) => [dx*(px-x)+dz*(pz-z),dz*(px-x)-dx*(pz-z)],
    world:(u,v) => [x+u*dx+v*dz,z+u*dz-v*dx],
  };
}

export function roadFrames(plan) {
  return plan.centerline.map((q,i,line) => {
    const a=line[(i+line.length-2)%(line.length-1)],b=line[(i+1)%(line.length-1)];
    const dx=b[0]-a[0], dz=b[2]-a[2], length=Math.hypot(dx,dz);
    const right=[dz/length,0,-dx/length], normal=q.slice(6);
    const bank=-(normal[0]*right[0]+normal[2]*right[2])/normal[1];
    return {pos:q.slice(0,3),right,bank,normal,s:q[5],wr:q[3],wl:q[4]};
  });
}
export const lateral = (p,d) => { const [x,,z]=station(p,d); return [x,z]; };
export const distance = (a,b) => Math.hypot(a[0]-b[0],a[1]-b[1]);
export const mix = (a,b,t) => [a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1])];
export function project(q,a,b) {
  const dx=b[0]-a[0], dz=b[1]-a[1];
  const t=Math.min(1,Math.max(0,((q[0]-a[0])*dx+(q[1]-a[1])*dz)/(dx*dx+dz*dz || 1)));
  return {t,distance:distance(q,mix(a,b,t))};
}
