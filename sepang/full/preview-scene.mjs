import assert from 'node:assert/strict';
import {sha} from '../../red-bull-ring/reference.mjs';
import {orbit} from '../../spa/preview-renderer.mjs';
import {verifyPair,read} from './prepare-runtime.mjs';
import {boxBasis,boxCorners} from '../../red-bull-ring/geometry.mjs';
import {cross,sub,unit} from '../../red-bull-ring/track-geometry.mjs';
import {collisionSampler} from '../../red-bull-ring/surface-audit.mjs';
import {packed} from '../../spa/strips.mjs';

export const previewRoot=new URL('../../../Sepang Newest/',import.meta.url);

// Instance geometry for offline inspection. Catalog meshes stay in the game.
// All local shapes share the same unit bounds and the scene uses plan studs.
function shapes() {
  const cube=boxCorners([0,0,0,1,1,1,1,1,0,0,0,1,0]);
  function face(a,b,c) {
    const n=unit(cross(sub(b,a),sub(c,a)));
    return [a,b,c].flatMap(v=>[...v,...n]);
  }
  const block=[[1,3,7,5],[0,4,6,2],[2,6,7,3],[0,1,5,4],[4,5,7,6],[0,2,3,1]]
    .flatMap(([a,b,c,d])=>[...face(cube[a],cube[b],cube[c]),...face(cube[a],cube[c],cube[d])]);
  // Rings with offset vertices give crowns a broken silhouette at low angles.
  function crown(n,rings) {
    const layers=rings.map(([y,radius],j)=>Array.from({length:n},(_,i)=>{
      const theta=(i+.21*j)*Math.PI*2/n, r=radius*(.93+.07*Math.sin(i*9+j*5));
      return [Math.cos(theta)*r,y+Math.sin(7*i+j)*r*.081,Math.sin(theta)*r];
    }));
    const triangles=[];
    for (let k=1;k<layers.length;k++) for (let i=0;i<n;i++) {
      const j=(i+1)%n,[a,b]=[layers[k-1],layers[k]];
      if (rings[k-1][1]) triangles.push(...face(a[i],b[i],a[j]));
      if (rings[k][1]) triangles.push(...face(a[j],b[i],b[j]));
    }
    return triangles;
  }
  return [block,crown(8,[[-.5,0],[-.37,.32],[-.07,.5],[.26,.42],[.46,.2],[.5,0]])];
}

// Both exporters consume only the geometry pinned by the local release pair.
export function loadPlans() {
  const base=read('sepang-plan.json'),walls=read('barriers/barrier-plan.json');
  const road=read('release-manifest.json'),scenery=read('barriers/release-manifest.json');
  assert.equal(scenery.requiredBase,road.version);
  assert.equal(scenery.combinedObjects,verifyPair(base,walls));
  for (const [plan,manifest] of [[base,road],[walls,scenery]]) {
    assert.equal(manifest.partsSha256,sha(JSON.stringify(plan.parts)));
    assert.equal(manifest.partCount,plan.parts.length);
  }
  return [base,walls];
}

// The native catalog props are represented with deterministic silhouettes.
// Sample at each trunk so a whole grove can follow a sloping grass terrace.
function vegetation(walls,terrain,colors) {
  const ground=collisionSampler(terrain),plants=[],bark=colors.push([79,59,44]);
  const leaf=colors.length+1;
  colors.push([44,92,48],[57,113,49],[47,98,55],[65,119,49],[46,100,42],[75,129,56]);
  let seed=1932;
  const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  for (const i of walls.meta.groups.vegetation) {
    const p=walls.parts[i],{right,back,up}=boxBasis(p),[w,h,d]=p.slice(3,6);
    const name=walls.meta.palette[p[6]-1].name,grove=name==='Others97',hedge=name==='Others107';
    const cols=grove?7:hedge?5:1,rows=grove?3:1;
    for (let a=0;a<cols;a++) for (let b=0;b<rows;b++) {
      const u=cols===1?0:(a-(cols-1)/2+(random()-.5)*.35)*w/cols;
      const v=rows===1?0:(b-(rows-1)/2+(random()-.5)*.45)*d/rows;
      const pos=k=>p[k]-up[k]*h/2+u*right[k]+v*back[k];
      const x=pos(0),z=pos(2),y=ground(x,z),theta=random()*2*Math.PI;
      assert(Number.isFinite(y),'Missing ground below vegetation '+i);
      const axis=[Math.cos(theta),0,Math.sin(theta)],vertical=[0,1,0];
      const height=h*(cols===1?1:.72+.28*random()),stem=hedge?0:height*(name==='Others106'?.34:.22);
      const width=grove?.73*height:hedge?.36*w:w,depth=grove||hedge?width:d;
      if (stem) plants.push(packed([x,y+stem*.55,z],height*.052,stem*1.3,height*.052,bark,axis,vertical));
      plants.push([...packed([x,y+(height+stem)/2-.22,z],width,height-stem,depth,leaf+Math.floor(random()*6),axis,vertical),1]);
    }
  }
  return plants;
}

export function cameras({meta,centerline}) {
  const {position:[x,,z]}=meta.placementAnchor;
  const [cx,,cz]=meta.buildings.canopy.center;
  const at=i=>centerline[i].slice(0,3);
  const views={
    'Overview':orbit([0,-12,0],5650,-.38,.64),
    'Top view':orbit([0,0,0],4380,0,Math.PI/2),
    'Grandstand':orbit([cx+60,33,cz-5],397,-1.03,.33),
    'Main straight':orbit([-95,8,-108],2220,-.22,.66),
    'Pit spawn':orbit([x+40,9,z-19],275,-2.39,.77,true),
    'Garages':orbit([163,12,3],304,-2.40,.50),
    'Pit entry':orbit([-988,2,22],695,.06,1.2),
    'Pit exit':orbit([1235,3,-60],790,.06,1.18),
    'Start lights':orbit([-97,17,-64],123,-1.511,.24),
    'Turns 1–2':orbit([1450,0,-38],770,-.83,.64),
    'Turn 4':orbit(at(2567),685,-.28,.55),
    'Turn 9':orbit(at(5071),575,2.19,.55),
    'Hill stands':orbit(at(5570),1030,.81,.44),
    'Turn 15':orbit(at(8315),720,-1.85,.57),
  };
  // The plan needs a taller frame to keep the entire terrain in view.
  // Use these same frames as minimum visible areas in the browser.
  for (const [name,view] of Object.entries(views)) {
    view.frame=name==='Top view'?[2048,1824]:name==='Overview'?[2048,1224]:[1664,984];
  }
  return views;
}

export function previewScene(base,walls) {
  const {meta}=base,anchor=meta.placementAnchor,[x,,z]=anchor.position;
  const colors=[...meta.palette,...walls.meta.palette].map(p=>p.rgb);
  const groups={};
  for (const [name,ids] of Object.entries(meta.groups)) groups[name]=ids.map(i=>base.parts[i]);
  for (const [name,ids] of Object.entries(walls.meta.groups)) {
    if (name==='vegetation') continue;
    groups[name]=ids.map(i=>walls.parts[i].map((v,k)=>k===6?v+meta.palette.length:v));
  }
  groups.vegetation=vegetation(walls,groups.terrain,colors);
  groups.marker=[[x,anchor.roadHeight+2,z,6,4,6,colors.push([255,88,30]),1,0,0,0,1,0]];
  return {groups,colors,shapes:shapes(),objects:1+base.parts.length+walls.parts.length,
    props:walls.meta.groups.vegetation.length,routeMetres:meta.lapLengthMetres,studsPerMetre:meta.studsPerMetre};
}
