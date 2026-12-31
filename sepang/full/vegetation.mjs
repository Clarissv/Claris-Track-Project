import assert from 'node:assert/strict';
import {boxBasis} from '../../red-bull-ring/geometry.mjs';
import {unit} from '../../red-bull-ring/track-geometry.mjs';
import {collisionSampler} from '../../red-bull-ring/surface-audit.mjs';
import {packed} from '../../spa/strips.mjs';
import {read} from './profile.mjs';

// Native envelopes from the Jakarta Build Inspector captures. The broadleaf
// props stand in for the palms on the GLB rows, keeping the paddock open.
const species = {
  Others97:  {size:[209,69,105],rgb:[42,90,44],spread:true,share:.29},
  Others106: {size:[48,42,45],rgb:[60,102,42],share:.23},
  Others108: {size:[43,45,43],rgb:[49,105,46],share:.23},
  Others107: {size:[53,15,24],rgb:[67,119,45],spread:true,share:.25},
};

// Use the complete oriented part envelope. Pitched embankments and buildings
// can project beyond their top face. The two horizontal axes suffice for a
// separating-axis test against the enclosing rectangle of each obstacle.
function footprint(p,margin=0) {
  const {right,up,back}=boxBasis(p),l=Math.hypot(right[0],right[2]);
  const a=l>1e-6?right[0]/l:1,b=l>1e-6?right[2]/l:0;
  const extent=(x,z)=>margin+[right,up,back].reduce((s,v,k)=>s+Math.abs(x*v[0]+z*v[2])*p[k+3]/2,0);
  const w=extent(a,b),d=extent(-b,a);
  return {x:p[0],z:p[2],a,b,w,d,dx:w*Math.abs(a)+d*Math.abs(b),dz:d*Math.abs(a)+w*Math.abs(b)};
}

function intersects(p,q) {
  const x=p.x-q.x,z=p.z-q.z;
  if (Math.abs(x)>p.dx+q.dx||Math.abs(z)>p.dz+q.dz) return false;
  const c=Math.abs(p.a*q.a+p.b*q.b),s=Math.abs(p.a*q.b-p.b*q.a);
  return Math.abs(x*p.a+z*p.b)<=p.w+q.w*c+q.d*s && Math.abs(z*p.a-x*p.b)<=p.d+q.d*c+q.w*s &&
    Math.abs(x*q.a+z*q.b)<=q.w+p.w*c+p.d*s && Math.abs(z*q.a-x*q.b)<=q.d+p.d*c+p.w*s;
}

// Trace the actual barriers, including the wide grass runoffs. Join the two
// open ends of the inner run across the pit apron, already blocked below.
function wallLoop(walls,name) {
  const run=walls.meta.runs.find(r=>r.name===name);
  return run.indices.flatMap(i=>{
    const p=walls.parts[i],{back}=boxBasis(p);
    return [-.5,.5].map(t=>[p[0]+t*p[5]*back[0],p[2]+t*p[5]*back[2]]);
  });
}

function inside(loop,{x,z}) {
  let odd=false;
  for(let i=0,j=loop.length-1;i<loop.length;j=i++) {
    const [u,v]=loop[j],[a,b]=loop[i];
    if((v>z)!==(b>z) && x<u+(z-v)*(a-u)/(b-v)) odd=!odd;
  }
  return odd;
}

function site(base,walls) {
  const grass=[],blocks=[];
  const outer=wallLoop(walls,'outer'),inner=wallLoop(walls,'inner');
  const turf=new Set(base.meta.groups.terrain.filter(i=>[5,6,7].includes(base.parts[i][6])));
  for (let i=0;i<base.parts.length;i++) {
    if (turf.has(i)) grass.push(base.parts[i]);
    else blocks.push(footprint(base.parts[i],10));
  }
  const props=new Set(walls.meta.groups.vegetation);
  for (let i=0;i<walls.parts.length;i++) if (!props.has(i)) blocks.push(footprint(walls.parts[i],6));
  const {position,spawnSizeStuds,clearanceStuds}=base.meta.placementAnchor;
  if (spawnSizeStuds) blocks.push(footprint([...position,spawnSizeStuds[0],1,spawnSizeStuds[1],1,1,0,0,0,1,0],clearanceStuds));
  return {ground:collisionSampler(grass),clear:p=>{
    const q=footprint(p);
    // First exclude any envelope touching a wall, apron or runoff. The whole
    // remaining rectangle then lies on the same side as its centre.
    return Math.abs(q.x)+q.dx<2010 && Math.abs(q.z)+q.dz<1750 && !blocks.some(b=>intersects(b,q)) &&
      (!inside(outer,q)||inside(inner,q));
  }};
}

function roots(part,ground,spread) {
  const {right,back,up}=boxBasis(part),[w,h,d]=part.slice(3,6);
  const m=spread?Math.ceil(w/7):1,n=spread?Math.ceil(d/7):1;
  let low=Infinity,high=-Infinity;
  for(let i=-m;i<=m;i++) for(let j=-n;j<=n;j++) {
    const u=spread?i*w/(2*m):i,v=spread?j*d/(2*n):j;
    const axis=k=>part[k]-h*up[k]/2+u*right[k]+v*back[k];
    const root=ground(axis(0),axis(2))-axis(1);
    low=Math.min(low,root);high=Math.max(high,root);
  }
  return {low,high};
}

function fit({x,z,yaw,scale},model,color,{ground,clear}) {
  const [w,h,d]=model.size.map(v=>v*scale),a=Math.cos(yaw),b=Math.sin(yaw);
  const y=ground(x,z);
  if (!Number.isFinite(y)) return;
  // Singles remain upright. A grove has many roots, so fit its ground plane
  // across the long and short directions and reject steps through that plane.
  const slope=(dx,dz,r)=>model.spread?(ground(x+dx*r,z+dz*r)-ground(x-dx*r,z-dz*r))/(2*r):0;
  const du=slope(a,b,w*.4),dv=slope(-b,a,d*.4);
  if (!Number.isFinite(du+dv)||Math.hypot(du,dv)>.2) return;
  const right=unit([a,du,b]),up=unit([b*dv-a*du,1,-a*dv-b*du]);
  const center=[x,y,z].map((v,k)=>v+up[k]*h/2);
  const p=packed(center,w,h,d,color,right,up);
  if(!clear(p)) return;
  const {low,high}=roots(p,ground,model.spread);
  if(!Number.isFinite(low)||high-low>h*.235) return;
  p[1]=Math.round(1e4*(p[1]+low-Math.min(1.4,h*.04)))/1e4;
  return p;
}

// Principal direction of a local group of occupied cells. This follows the
// curves of the hedges and stands even where the crash barrier has a gate.
function rows(cells) {
  return cells.map(([x,z,palms,hedge,canopy])=>{
    let xx=0,zz=0,xz=0;
    for(const [u,v,p,h] of cells) {
      const a=u-x,b=v-z,r=a*a+b*b;
      if (r>112**2 || Boolean(h)!==Boolean(hedge)) continue;
      const weight=(p?1:.75)*(1-r/112**2);
      xx+=a*a*weight;zz+=b*b*weight;xz+=a*b*weight;
    }
    return {x,z,palms,hedge,canopy,yaw:.5*Math.atan2(2*xz,xx-zz)};
  });
}

export function addVegetation(base,walls,budget=280) {
  const {meta,parts}=walls,survey=read('source/site.json');
  assert.equal(survey.sourceSha256,base.meta.sourceSha256);
  assert.equal(survey.centerlineSha256,base.meta.centerlineSha256);
  assert(!meta.groups.vegetation?.length,'Vegetation already placed');
  const terrain=site(base,walls),seeds=rows(survey.vegetation),placed=[],counts={};
  let seed=2708,remaining=budget;
  const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  const ids=meta.groups.vegetation=[];
  for(const [name,model] of Object.entries(species)) {
    const shrub=name==='Others107',grove=name==='Others97';
    const target=shrub?remaining:Math.round(model.share*budget);
    const color=meta.palette.push({name,rgb:model.rgb,material:'Grass'}),partIndices=[];
    const choices=[];
    for(const row of seeds) {
      if (grove&&row.hedge) continue;
      const priority=shrub?(row.hedge?3:1):grove?(row.canopy?1.25:1):(row.palms?2:1);
      const jitter=grove?36:shrub?12:19;
      const x=row.x+jitter*(random()-.5),z=row.z+jitter*(random()-.5);
      const yaw=row.yaw+(random()-.5)*(model.spread?.4:Math.PI*2)+(random()<.5?Math.PI:0);
      const scale=grove?.59+.28*random():.78+.35*random();
      choices.push({x,z,yaw,scale,merit:priority*random(),radius:model.size[0]*scale/2});
    }
    choices.sort((a,b)=>b.merit-a.merit);
    for(const spacing of [1,.8,.64,.48]) for(const q of choices) {
      if(partIndices.length>=target) break;
      if(q.used||placed.some(p=>Math.hypot(q.x-p.x,q.z-p.z)<spacing*(q.radius+p.radius))) continue;
      q.used=true;
      const part=fit(q,model,color,terrain);
      if(!part) continue;
      const i=parts.push(part)-1;
      ids.push(i);partIndices.push(i);meta.nonCollidingPartIndices.push(i);placed.push(q);
    }
    remaining-=partIndices.length;
    counts[name]=partIndices.length;
    if(partIndices.length) meta.catalogRoles.push({name,appearance:'template',partIndices});
  }
  assert.equal(remaining,0,'Insufficient grounded vegetation sites');
  meta.vegetation={source:'source/site.json',cells:seeds.length,counts};
}

export function auditVegetation(base,walls) {
  const {meta,parts}=walls,{ground,clear}=site(base,walls);
  const visual=new Set(meta.nonCollidingPartIndices),seen=new Set();
  let minRootDepth=Infinity,maxBuriedFraction=0;
  for(const role of meta.catalogRoles.filter(r=>r.appearance==='template')) {
    const model=species[role.name];
    assert(model&&role.partIndices.length===meta.vegetation.counts[role.name]);
    for(const i of role.partIndices) {
      const part=parts[i];
      assert(!seen.has(i)&&visual.has(i)&&meta.palette[part[6]-1].name===role.name);
      assert(clear(part),'Overlapping vegetation at '+i);
      const {low,high}=roots(part,ground,model.spread);
      assert(low>.1&&high<part[4]*.28,'Ungrounded vegetation at '+i);
      minRootDepth=Math.min(minRootDepth,low);maxBuriedFraction=Math.max(maxBuriedFraction,high/part[4]);
      seen.add(i);
    }
  }
  assert.deepEqual(seen,new Set(meta.groups.vegetation));
  return {objects:seen.size,minRootDepth,maxBuriedFraction};
}
