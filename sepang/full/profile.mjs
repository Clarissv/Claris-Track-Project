import fs from 'node:fs';
import assert from 'node:assert/strict';
import {sha,finishPoints} from '../../red-bull-ring/reference.mjs';
import {unit} from '../../red-bull-ring/track-geometry.mjs';
import {smoothDrivingPoints} from '../../red-bull-ring/smooth-surface.mjs';
import {fitSourceRamps} from '../../suzuka/source-ramps.mjs';
import {onPlane} from '../../spa/strips.mjs';
import {metresPerWidthStud} from '../../spa/road-width.mjs';

export const here=new URL('./',import.meta.url);
export const read=name=>JSON.parse(fs.readFileSync(new URL(name,here)));
export const write=(name,data)=>fs.writeFileSync(new URL(name,here),data);
const norm=Math.hypot(1,.06);
export const axis=[1/norm,0,-.06/norm];
export const world=(u,v)=>[(u+.06*v)/norm,-6+(v-.06*u)/norm];
export const local=([x,,z])=>[(x-.06*(z+6))/norm,(z+6+.06*x)/norm];
export const spawn=world(-284,60);

export function drivingProfile() {
  const {meta,centerline}=read('../flat/source/sepang-reference.json');
  // Reuse only the registered XY samples, GLB heights, normals and survey widths.
  // Undo the legacy width multiplier before applying Spa's width conversion.
  const scale=meta.alignment.scale*meta.outputScale;
  const convert=1/(scale*meta.settings.roadWidthMultiplier*metresPerWidthStud);
  const samples=centerline.slice(0,-1).filter((_,i)=>i%2===0);
  const n=samples.length;
  assert.equal(n,1108*8);
  const points=samples.map((p,i)=>{
    const a=samples[(i+n-1)%n],b=samples[(i+1)%n],dx=b[0]-a[0],dz=b[2]-a[2];
    const bank=(dx*p[8]-dz*p[6])/Math.hypot(dx,dz)/p[7];
    return {pos:p.slice(0,3),wr:p[3]*convert,wl:p[4]*convert,bank};
  });
  const road=smoothDrivingPoints(finishPoints(points),{heightSigma:36,bankSigma:48});
  // Place the cyclic solver seam away from the garage straight. The two
  // branches share a plane at each mouth and a third along the garages.
  const seam=3200,at=i=>(i+n-seam)%n;
  const rotated=road.slice(seam,n).concat(road.slice(0,seam+1));
  const settings={length:28,gradientWeight:133,bankWeight:.13,maxGradientChange:.012,
    hingeRadius:4,hingeTurn:.078,maxJoinStep:.009,
    sharedBranchRanges:[[8220,8400],[8520,648],[730,970]].map(pair=>pair.map(at))};
  const input=sha(JSON.stringify({road,seam,settings})),file='source/road-planes.json';
  let fit=fs.existsSync(new URL(file,here))&&!process.argv.includes('--refit')&&read(file);
  if(fit?.input!==input){
    const line=structuredClone(rotated),{knots,...metrics}=fitSourceRamps(line,settings);
    fit={input,metrics,planes:knots.map(start=>({start,...line[start].surfacePlane}))};
    write(file,JSON.stringify(fit));
  }
  const {planes,metrics}=fit;
  // The spawn point lives on the apron, 0.03 studs below the shared road plane.
  const groundLift=.03-onPlane(planes.findLast(p=>p.start<=at(0)),...spawn);
  for(const [j,plane] of planes.entries()){
    plane.height+=groundLift;
    const {gx,gz}=plane;
    for(let i=plane.start;i<(planes[j+1]?.start??n);i++){
      const p=rotated[i],[x,,z]=p.pos,[rx,,rz]=p.right,len=Math.hypot(rx,rz);
      p.pos[1]=onPlane(plane,x,z);p.surfacePlane=plane;
      p.bank=(rx*gx+rz*gz)/len;p.right=unit([rx/len,p.bank,rz/len]);p.normal=unit([-gx,1,-gz]);
    }
  }
  road[n]=structuredClone(road[0]);
  for(let i=1;i<=n;i++)road[i].s=road[i-1].s+Math.hypot(...road[i].pos.map((v,j)=>v-road[i-1].pos[j]));
  const error=samples.map((p,i)=>Math.abs(p[1]+groundLift-road[i].pos[1]));
  return {road,source:meta,groundLift,scale,gradedSurface:{...metrics,
    maxBank:Math.max(...road.map(p=>Math.abs(p.bank))),glbMaxStuds:Math.max(...error),
    glbRmsStuds:Math.sqrt(error.reduce((s,v)=>s+v*v,0)/n)}};
}
