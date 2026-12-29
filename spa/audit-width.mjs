import {collisionSampler,topFootprint} from '../red-bull-ring/surface-audit.mjs';
import {roadFrames} from './frames.mjs';
import {edgeInset} from './road-width.mjs';

// Each half-width is smaller than one 64-stud cell. Include adjacent cells
// so long slabs and the inside fillet are tested across their full extent.
function footprints(parts,ids) {
  const cells=new Map();
  for (const id of ids) {
    const poly=topFootprint(parts[id]);
    const xs=poly.map(q=>q[0]/64),zs=poly.map(q=>q[1]/64);
    for (let i=Math.floor(Math.min(...xs));i<=Math.max(...xs);i++)
      for (let j=Math.floor(Math.min(...zs));j<=Math.max(...zs);j++) {
        const key=i*2048+j;
        if (!cells.has(key)) cells.set(key,[]);
        cells.get(key).push(poly);
      }
  }
  return (x,z)=>{
    const cx=Math.floor(x/64),cz=Math.floor(z/64),seen=new Set();
    for (let u=cx-1;u<=cx+1;u++) for (let v=cz-1;v<=cz+1;v++)
      for (const poly of cells.get(u*2048+v)??[]) seen.add(poly);
    return seen;
  };
}

// Signed distances along a horizontal cut through the actual part tops.
function intervals(polys,x,z,rx,rz) {
  const ranges=[];
  for (const poly of polys) {
    let lo=Infinity,hi=-Infinity;
    for (let k=0;k<4;k++) {
      const p=poly[k],q=poly[(k+1)%4];
      const u=(p[0]-x)*rz-(p[1]-z)*rx,v=(q[0]-x)*rz-(q[1]-z)*rx;
      if ((u<0)===(v<0)) continue;
      const s=u/(u-v),d=(p[0]-x+(q[0]-p[0])*s)*rx+(p[1]-z+(q[1]-p[1])*s)*rz;
      lo=Math.min(lo,d); hi=Math.max(hi,d);
    }
    if (lo<hi) ranges.push([lo,hi]);
  }
  const runs=[];
  for (const [lo,hi] of ranges.sort((u,v)=>u[0]-v[0])) {
    const prev=runs.at(-1);
    if (prev && lo<=prev[1]+1e-5) prev[1]=Math.max(prev[1],hi);
    else runs.push([lo,hi]);
  }
  return runs;
}

export function auditRacingWidth(plan) {
  const {parts,meta:m}=plan,road=roadFrames(plan);
  const stripes=side=>m.edgeMarkingSegments.filter(s=>s.side===side).map(s=>s.index);
  const left=stripes(-1).concat(m.circuitDetails.pitStripeJoins.map(q=>q.main));
  const layers=[m.groups.asphalt,left,stripes(1)].map(ids=>footprints(parts,ids));
  const pit=collisionSampler(m.groups.pitLane.map(i=>parts[i]));
  let samples=0,openings=0,minClearStuds=Infinity,maxClearStuds=0,minRow,maxRow;
  let minAsphaltStuds=Infinity,maxAsphaltStuds=0;
  const clearAtRow={};
  for (let i=0;i<road.length-1;i++) {
    const a=road[i],b=road[i+1],steps=Math.ceil((b.s-a.s)/.5);
    const nearby=layers.map(find=>find(a.pos[0],a.pos[2]));
    for (let j=0;j<steps;j++) {
      const t=j/steps,row=(i+t)/8,lerp=(u,v)=>u+(v-u)*t;
      const x=lerp(a.pos[0],b.pos[0]),z=lerp(a.pos[2],b.pos[2]);
      const dx=lerp(a.right[0],b.right[0]),dz=lerp(a.right[2],b.right[2]),h=Math.hypot(dx,dz);
      const rx=dx/h,rz=dz/h;
      const [slabs,ls,rs]=nearby.map(polys=>intervals(polys,x,z,rx,rz));
      // Ignore the opposite leg and the pit. Only count the continuous
      // main asphalt under the car, bounded by the inside of each stripe.
      const lane=slabs.find(([l,r])=>l<=0 && r>=0);
      if (!lane) throw Error('No asphalt at Spa row '+row);
      const l=ls.findLast(([,v])=>v<0 && v>=lane[0])?.[1];
      const r=rs.find(([u])=>u>0 && u<=lane[1])?.[0];
      if (l===undefined) {
        const d=-lerp(a.wl,b.wl)+edgeInset;
        if (!Number.isFinite(pit(x+rx*d,z+rz*d))) throw Error('Missing left stripe at Spa row '+row);
        openings++;
      }
      if (r===undefined) throw Error('Missing right stripe at Spa row '+row);
      const clear=r-(l??lane[0]),width=lane[1]-lane[0];
      if (clear<minClearStuds) { minClearStuds=clear;minRow=row; }
      if (clear>maxClearStuds) { maxClearStuds=clear;maxRow=row; }
      minAsphaltStuds=Math.min(minAsphaltStuds,width);
      maxAsphaltStuds=Math.max(maxAsphaltStuds,width);
      if (!j && [0,84,150,175,200,250,400,904,1350].includes(row)) clearAtRow[row]=clear;
      samples++;
    }
  }
  return {samples,openings,minClearStuds,maxClearStuds,minRow,maxRow,minAsphaltStuds,maxAsphaltStuds,clearAtRow};
}
