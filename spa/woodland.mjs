import assert from 'node:assert/strict';
import {boxBasis} from '../red-bull-ring/geometry.mjs';
import {unit} from '../red-bull-ring/track-geometry.mjs';
import {collisionSampler} from '../red-bull-ring/surface-audit.mjs';
import {read} from './model.mjs';
import {packed} from './strips.mjs';

// Native catalog names from the supplied Build Inspector captures. Dimensions
// are target envelopes in studs. Models are uniformly fitted at placement.
const species={
  Others97:  {size:[209,69,105],count:212,rgb:[39,81,40]},
  Others102: {size:[22,58,22],count:15,rgb:[30,62,43]},
  Others103: {size:[19,44,19],count:9,rgb:[51,85,46]},
  Tree1:     {size:[29,66,29],count:12,rgb:[44,85,52]},
  Others106: {size:[48,42,45],count:8,rgb:[57,82,41]},
  Others108: {size:[43,45,43],count:9,rgb:[43,91,40]},
  Others107: {size:[53,15,24],count:15,rgb:[60,101,43]},
};

function density(survey) {
  const {cell,cells}=survey, grid=new Map(cells.map(([x,z,a,b,c,d])=>[x*512+z,[a,b,c,d]]));
  return (x,z,brush)=>{
    const q=grid.get(Math.floor(x/cell)*512+Math.floor(z/cell));
    if (!q) return 0;
    return brush?Math.min(1,q[3]/8):Math.min(1,q[0]/11+q[1]/19+q[2]/3);
  };
}

// A horizontal enclosure of all eight corners. Include the shift between
// the top and bottom of pitched parts, even when the canopy is above a wall.
function footprint(p,margin=0) {
  const {right,up,back}=boxBasis(p), l=Math.hypot(right[0],right[2]);
  const a=l>1e-6?right[0]/l:1,b=l>1e-6?right[2]/l:0;
  const extent=(x,z)=>margin+[right,up,back].reduce((s,d,k)=>s+Math.abs(x*d[0]+z*d[2])*p[k+3]/2,0);
  const w=extent(a,b),d=extent(-b,a);
  return {x:p[0],z:p[2],a,b,w,d,dx:w*Math.abs(a)+d*Math.abs(b),dz:d*Math.abs(a)+w*Math.abs(b)};
}

function overlaps(p,q) {
  const x=p.x-q.x,z=p.z-q.z;
  if (Math.abs(x)>p.dx+q.dx || Math.abs(z)>p.dz+q.dz) return false;
  const c=Math.abs(p.a*q.a+p.b*q.b),s=Math.abs(p.a*q.b-p.b*q.a);
  return Math.abs(x*p.a+z*p.b)<=p.w+q.w*c+q.d*s && Math.abs(z*p.a-x*p.b)<=p.d+q.d*c+q.w*s &&
    Math.abs(x*q.a+z*q.b)<=q.w+p.w*c+p.d*s && Math.abs(z*q.a-x*q.b)<=q.d+p.d*c+p.w*s;
}

function site(base,walls,survey) {
  const {meta,parts}=base, grass=[],obstacles=[];
  for (const [name,ids] of Object.entries(meta.groups)) for (const i of ids) {
    const p=parts[i];
    if (name==='terrain' && [5,6,7].includes(p[6])) grass.push(p);
    else obstacles.push(footprint(p,10));
  }
  for (const i of walls.meta.catalogRoles[0].partIndices) obstacles.push(footprint(walls.parts[i],6));
  const anchor=meta.placementAnchor;
  if (anchor.spawnSizeStuds) obstacles.push(footprint([anchor.position[0],0,anchor.position[2],
    anchor.spawnSizeStuds[0],1,anchor.spawnSizeStuds[1],1,1,0,0,0,1,0],anchor.clearanceStuds));
  // Match the two closed barrier circuits, including the pit branches and
  // tight turns where a nearest-centreline normal can face the wrong side.
  const loops=walls.meta.runs.filter(r=>r.closed).map(r=>r.indices.map(i=>walls.parts[i]));
  const inside=(x,z,points)=>{
    let hit=false, a=points.at(-1);
    for (const b of points) {
      if ((a[2]>z)!==(b[2]>z) && x<(b[0]-a[0])*(z-a[2])/(b[2]-a[2])+a[0]) hit=!hit;
      a=b;
    }
    return hit;
  };
  const [outer,inner]=loops;
  return {ground:collisionSampler(grass),score:survey && density(survey),
    allowed:(x,z)=>!inside(x,z,outer)||inside(x,z,inner),
    clear:p=>{
      const r=footprint(p);
      return Math.abs(r.x)+r.dx<2048 && Math.abs(r.z)+r.dz<3072 && !obstacles.some(q=>overlaps(r,q));
    }};
}

// Measure the underside in the part's own frame. Grove roots occupy most of
// the footprint. A single trunk only needs contact at the central root flare.
function roots(p,ground,spread,coarse=false) {
  const {right,up,back}=boxBasis(p), m=spread?(coarse?5:Math.ceil(p[3]/6)):1,n=spread?(coarse?3:Math.ceil(p[5]/6)):1;
  let low=Infinity,high=-Infinity;
  for (let i=-m;i<=m;i++) for (let j=-n;j<=n;j++) {
    const a=i*(spread?.5*p[3]/m:1),b=j*(spread?.5*p[5]/n:1);
    const q=k=>p[k]-up[k]*p[4]/2+right[k]*a+back[k]*b;
    const drop=ground(q(0),q(2))-q(1);
    low=Math.min(low,drop);high=Math.max(high,drop);
  }
  return {low,high};
}

function fit(q,{ground,clear}) {
  const {x,z,a,b,w,d,h,spread,color}=q;
  const y=ground(x,z);
  if (!Number.isFinite(y)) return;
  // Rise along the long and short axes. A small lean lets grouped trunks
  // follow a hillside. Individual trees stay vertical.
  const slope=(u,v,r)=>{
    if (!spread) return 0;
    const sample=t=>ground(x+u*t,z+v*t);
    return (sample(.39*r)-sample(-.39*r))/(.78*r);
  };
  let du=slope(a,b,w),dv=slope(-b,a,d);
  const factor=Math.max(1,Math.hypot(du,dv)/.17);
  du/=factor;dv/=factor;
  const up=unit([b*dv-a*du,1,-a*dv-b*du]),right=unit([a,du,b]);
  const p=packed([x+up[0]*h/2,y+up[1]*h/2,z+up[2]*h/2],w,h,d,color,right,up);
  if (!clear(p)) return;
  if (spread) {
    const rough=roots(p,ground,true,true);
    if (rough.high-rough.low>h*.275) return;
  }
  const {low,high}=roots(p,ground,spread);
  if (!Number.isFinite(low) || high-low>h*(spread?.275:.16)) return;
  p[1]=Math.round((p[1]+low-Math.min(1.35,h*.032))*1e4)/1e4;
  return p;
}

function candidates(walls,site,names,random) {
  const grove=names[0]==='Others97',brush=names[0]==='Others107',spread=grove||brush;
  const offsets=grove?[77,99,126,166,218,305]:brush?[24,39,60,84]:[31,51,76,99];
  const out=[];
  for (const run of walls.meta.runs.filter(r=>r.closed)) {
    const side=run.name==='outer'?1:-1;
    for (const index of run.indices) {
      const wall=walls.parts[index], {right,back}=boxBasis(wall);
      const n=Math.ceil(wall[5]/(grove?28:27));
      for (let j=0;j<n;j++) for (const offset of offsets) {
        const t=wall[5]*((j+.2+.6*random())/n-.5), s=side*offset*(.94+.12*random());
        const x=wall[0]+back[0]*t+right[0]*s,z=wall[2]+back[2]*t+right[2]*s;
        const name=names[Math.floor(random()*names.length)], scale=.82+.39*random();
        const [w,h,d]=species[name].size.map(v=>v*scale);
        const yaw=Math.atan2(back[2],back[0])+(random()-.5)*(spread?.44:Math.PI*2)+(random()<.5?Math.PI:0);
        const a=Math.cos(yaw),b=Math.sin(yaw);
        let vote=site.score(x,z,brush);
        if (grove) for (const u of [-.34,0,.34]) for (const v of [-.31,.31])
          vote+=site.score(x+w*u*a-d*v*b,z+w*u*b+d*v*a,false);
        if (vote<(grove?1:.1) || !site.allowed(x,z)) continue;
        const merit=(vote/(grove?7:1)+.28)*(.9+.2*random())/(1+offset/(grove?75:95));
        out.push({name,x,z,a,b,w,h,d,spread,merit,run:run.name,wall:index});
      }
    }
  }
  return out.sort((a,b)=>b.merit-a.merit);
}

export function addWoodland(base,walls) {
  const {meta,parts}=walls, survey=read('source/woodland.json');
  assert(survey.sourceSha256===base.meta.sourceSha256 && survey.centerlineSha256===base.meta.centerlineSha256,
    'The woodland survey belongs to another Spa layout');
  let seed=7291;
  const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  const terrain=site(base,walls,survey), accepted=[], colors={},roles={},remaining={};
  for (const [name,{rgb,count}] of Object.entries(species)) {
    colors[name]=meta.palette.push({name,rgb,material:'Grass'});
    remaining[name]=count;
    roles[name]={name,appearance:'template',partIndices:[]};
  }
  for (const names of [['Others97'],['Others102','Others103','Tree1','Others106','Others108'],['Others107']]) {
    const choices=candidates(walls,terrain,names,random);
    // First distribute the skyline, then infill along the surveyed forest
    // edge. Avoid lattice patterns and leave space between adjacent trunks.
    for (const spacing of (names[0]==='Others97'?[.76,.61,.52]:[1.14,.88,.68,.5])) for (const q of choices) {
      if (!remaining[q.name] || q.rejected) continue;
      if (accepted.some(r=>Math.hypot(q.x-r.x,q.z-r.z)<(q.w+r.w)*.5*spacing)) continue;
      const p=fit({...q,color:colors[q.name]},terrain);
      if (!p) { q.rejected=true;continue; }
      accepted.push({...q,part:p});remaining[q.name]--;
    }
  }
  assert(Object.values(remaining).every(n=>!n),'Insufficient grounded sites '+JSON.stringify(remaining));
  accepted.sort((a,b)=>a.wall-b.wall);
  const ids=meta.groups.vegetation=[];
  for (const q of accepted) {
    const i=parts.push(q.part)-1;
    ids.push(i);roles[q.name].partIndices.push(i);meta.nonCollidingPartIndices.push(i);
  }
  meta.catalogRoles.push(...Object.values(roles));
  meta.woodland={source:'source/woodland.json',materials:survey.materials,cells:survey.cells.length,
    counts:Object.fromEntries(Object.values(roles).map(r=>[r.name,r.partIndices.length])),
    inner:accepted.filter(q=>q.run==='inner').length,outer:accepted.filter(q=>q.run==='outer').length};
}

export function auditWoodland(base,walls) {
  const {meta,parts}=walls, {ground,clear,allowed}=site(base,walls);
  const visual=new Set(meta.nonCollidingPartIndices), seen=new Set();
  let minRootDepth=Infinity,maxBuriedFraction=0;
  for (const role of meta.catalogRoles.slice(1)) {
    assert(species[role.name] && role.appearance==='template');
    assert.equal(role.partIndices.length,species[role.name].count);
    for (const index of role.partIndices) {
      const p=parts[index],spread=['Others97','Others107'].includes(role.name);
      assert(!seen.has(index) && visual.has(index) && meta.palette[p[6]-1].name===role.name);
      assert(clear(p) && allowed(p[0],p[2]),'Vegetation enters the circuit at '+index);
      const {low,high}=roots(p,ground,spread);
      assert(low>.1 && high<p[4]*.32,'Floating or buried vegetation at '+index);
      minRootDepth=Math.min(low,minRootDepth);maxBuriedFraction=Math.max(high/p[4],maxBuriedFraction);
      seen.add(index);
    }
  }
  assert.deepEqual(seen,new Set(meta.groups.vegetation));
  return {objects:seen.size,minRootDepth,maxBuriedFraction};
}
