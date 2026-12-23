import {topFootprint,topHeight,overlapVertices} from './lib/surface-audit.mjs';
const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
function clip(poly,a,b,sign){const out=[];for(let i=0;i<poly.length;i++){const p=poly[i],q=poly[(i+1)%poly.length],dp=sign*cross(a,b,p),dq=sign*cross(a,b,q);if(dp>=-1e-9)out.push(p);if((dp>=0)!==(dq>=0)){const t=dp/(dp-dq);out.push([p[0]+t*(q[0]-p[0]),p[1]+t*(q[1]-p[1])]);}}return out;}
const area=p=>Math.abs(p.reduce((s,a,i)=>{const b=p[(i+1)%p.length];return s+a[0]*b[1]-a[1]*b[0];},0))/2;
function subtract(poly,cover){const sign=Math.sign(cover.reduce((s,a,i)=>{const b=cover[(i+1)%cover.length];return s+a[0]*b[1]-a[1]*b[0];},0)),out=[];let remainder=poly;for(let i=0;i<cover.length&&remainder.length;i++){const a=cover[i],b=cover[(i+1)%cover.length],outside=clip(remainder,a,b,-sign);if(outside.length>=3&&area(outside)>.00001)out.push(outside);remainder=clip(remainder,a,b,sign);}return out;}
export function compactRunoff(plan){
  const {parts,meta}=plan,grass=meta.terrain.recoveryPartIndices,removed=new Set();
  const coverIds=[...meta.groups.gravel,...meta.groups.runoff,...meta.groups.asphalt,...meta.groups.pitLane];
  if(!meta.heightProfile)coverIds.push(...grass);
  const covers=coverIds.map(index=>({index,part:parts[index],polygon:topFootprint(parts[index])}));
  for(const index of grass){
    const slab=parts[index];
    let exposed=[topFootprint(slab)];
    for(const cover of covers){
      if(index===cover.index||removed.has(cover.index))continue;
      const other=cover.part,range=(slab[3]+slab[5]+other[3]+other[5])/2;
      if(Math.abs(slab[0]-other[0])>range||Math.abs(slab[2]-other[2])>range)continue;
      const overlap=overlapVertices(slab,other);
      if(!overlap.length||overlap.some(([east,north])=>{
        const gap=topHeight(other,east,north)-topHeight(slab,east,north);
        return meta.heightProfile?gap<.001:gap<0||gap>5;
      }))continue;
      exposed=exposed.flatMap(polygon=>subtract(polygon,cover.polygon));
      if(!exposed.length){removed.add(index);break;}
    }
  }
  removeParts(plan,removed);meta.terrain.removedBuriedRecoveryParts=removed.size;return plan;
}
export function removeParts(plan,removed){
  const {parts,meta}=plan;
  const indices=new Map();plan.parts=parts.filter((p,i)=>{if(removed.has(i))return false;indices.set(i,indices.size);return true;});const map=i=>{if(!indices.has(i))throw Error(`Missing surviving part ${i}`);return indices.get(i);};
  for(const key of Object.keys(meta.groups))meta.groups[key]=meta.groups[key].filter(i=>!removed.has(i)).map(map);
  for(const key of ['roadSegments','pitSegments','runoffSpans','kerbSpans','barrierSpans','edgeMarkingSegments','pitMarkingSegments'])meta[key]=meta[key].filter(s=>!removed.has(s.index)).map(s=>({...s,index:map(s.index)}));
  for(const key of ['apronRuns','kerbRuns','barrierRuns'])for(const run of meta[key])run.indices=run.indices.filter(i=>!removed.has(i)).map(map);
  meta.terrain.recoverySpans=meta.terrain.recoverySpans.filter(s=>!removed.has(s.index)).map(s=>({...s,index:map(s.index)}));meta.terrain.recoveryPartIndices=meta.terrain.recoveryPartIndices.filter(i=>!removed.has(i)).map(map);
  meta.nonCollidingPartIndices=meta.nonCollidingPartIndices.map(map);for(const role of meta.catalogRoles)role.partIndices=role.partIndices.map(map);
  for(const pair of meta.bridge.pairs){pair.lower=map(pair.lower);pair.upper=map(pair.upper);}meta.bridge.deckIndices=meta.bridge.deckIndices.map(map);for(const joins of Object.values(meta.surfaceSmoothing))joins.worst=joins.worst.map(map);
  if(meta.terrain.boundaryWelds)meta.terrain.boundaryWelds=meta.terrain.boundaryWelds.filter(s=>![s.index,s.higher,s.lower].some(i=>removed.has(i))).map(s=>({...s,index:map(s.index),higher:map(s.higher),lower:map(s.lower)}));
  if(meta.pitBase){
    meta.pitBase.spans=meta.pitBase.spans.map(s=>({...s,index:map(s.index),roadIndex:map(s.roadIndex)}));
    meta.pitBase.transitions=meta.pitBase.transitions.map(s=>({...s,index:map(s.index)}));
    meta.pitBase.supportIndices=meta.pitBase.supportIndices.filter(i=>!removed.has(i)).map(map);
  }
  meta.partCount=plan.parts.length;meta.groupCounts=Object.fromEntries(Object.entries(meta.groups).map(([k,v])=>[k,v.length]));return plan;
}
