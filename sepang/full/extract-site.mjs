import fs from 'node:fs';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {readGlb, loadScene, rasterize} from '../flat/mesh-geometry.mjs';
import {sha} from '../../red-bull-ring/reference.mjs';

const read = path => JSON.parse(fs.readFileSync(new URL(path, import.meta.url)));
const round = n => Math.round(n*100)/100;
const distance = (a,b) => Math.hypot(a[0]-b[0],a[2]-b[2]);
const materials = {
  rail:'Sepang1121Mtl', impact:'Sepang631Mtl',
  road:'Sepang31Mtl', tarmac:'Sepang1401Mtl', gravel:'Sepang1641Mtl', apron:'Sepang1631Mtl',
  base:'Sepang271Mtl', banks:'Sepang1651Mtl',
  palms:'Sepang1411Mtl', hedge:'Sepang1551Mtl', canopy:'Sepang1531Mtl', treeline:'Sepang1491Mtl',
};

// The source places palm cards along the two straights and the spectator
// banks. Keep their density and the alignment of the perimeter tree strips.
function vegetationCells(faces) {
  const cell=24, samples=new Map();
  for (const role of ['palms','hedge','canopy','treeline']) for (const t of faces[role]) {
    const edges=t.map((p,i)=>[p,t[(i+1)%3]]);
    const [p,q]=edges.sort(([a,b],[c,d])=>distance(c,d)-distance(a,b))[0];
    const n=Math.ceil(distance(p,q)/cell);
    for(let i=0;i<n;i++) {
      const f=(i+.5)/n, x=p[0]+(q[0]-p[0])*f, z=p[2]+(q[2]-p[2])*f;
      if (Math.abs(x)>2048||Math.abs(z)>1792) continue;
      const k=Math.floor(x/cell)*512+Math.floor(z/cell);
      if(!samples.has(k)) samples.set(k,[0,0,0,0,0]);
      const row=samples.get(k);
      row[0]+=x;row[1]+=z;row[role==='palms'?2:role==='hedge'?3:4]++;
    }
  }
  return Array.from(samples.values(),([x,z,p,h,t])=>[round(x/(p+h+t)),round(z/(p+h+t)),p,h,t]);
}

// Each crash barrier has a long vertical face. Join its ends in 3D using
// their horizontal footprint. A rail contains multiple slats, and each tyre
// stack has two parallel faces about 2.7 studs apart. Collapse those layers
// into one chain through their mean XZ, keeping the lowest Y for its footing.
function barriers(role,faces) {
  const tolerance=role==='rail'?2:4, nodes=[], cells=new Map();
  function weld(p) {
    const x=Math.floor(p[0]/4), z=Math.floor(p[2]/4);
    let node, best=tolerance;
    for (let i=x-1;i<=x+1;i++) for (let j=z-1;j<=z+1;j++) {
      for (const q of cells.get(i*2048+j)??[]) {
        const d=distance(p,q.first);
        if (d<best) {node=q;best=d;}
      }
    }
    if (!node) {
      const key=x*2048+z;
      node={first:p, x:0, y:Infinity, z:0, count:0, neighbours:new Set()};
      if (!cells.has(key)) cells.set(key,[]);
      cells.get(key).push(node);nodes.push(node);
    }
    node.x+=p[0];node.y=Math.min(node.y,p[1]);node.z+=p[2];node.count++;
    return node;
  }
  for (const t of faces) {
    // Exclude posts, end plates and the decorative detail on top of tyres.
    if (role==='impact' && Math.max(...t.map(p=>p[1]))-Math.min(...t.map(p=>p[1]))<1.7) continue;
    for (let i=0;i<3;i++) {
      const p=t[i], q=t[(i+1)%3];
      if (distance(p,q)<8) continue;
      const a=weld(p),b=weld(q);
      a.neighbours.add(b);b.neighbours.add(a);
    }
  }
  const paths=[];
  const point = n=>[n.x/n.count,n.y,n.z/n.count].map(round);
  function follow(first,next) {
    const path=[point(first)];let previous=first, current=next;
    for (;;) {
      previous.neighbours.delete(current); current.neighbours.delete(previous);
      path.push(point(current));
      if (current===first || current.neighbours.size!==1) break;
      previous=current;current=current.neighbours.values().next().value;
    }
    const sourceLength=round(path.slice(1).reduce((s,p,i)=>s+distance(path[i],p),0));
    paths.push({role,closed:first===current,sourceLength,path});
  }
  // Stop at gates and forks. Handle any isolated loops in a second pass.
  for (const p of nodes) if (p.neighbours.size!==2) while (p.neighbours.size) follow(p,p.neighbours.values().next().value);
  for (const p of nodes) if (p.neighbours.size) follow(p,p.neighbours.values().next().value);
  return paths;
}

// Measure signed lateral intervals on the original GLB. The CSV line can
// leave the mesh at a tight bend, so retain even negative edge radii and
// identify the racing strip before splitting each cut into left and right.
function crossSections(centerline,stride,faces,paths) {
  const cells=new Map(), cell=48, reach=300;
  function insert(role,t) {
    const item={role,t,last:-1}, rows=k=>t.map(p=>Math.floor(p[k]/cell));
    const xs=rows(0),zs=rows(2);
    for(let i=Math.min(...xs);i<=Math.max(...xs);i++) for(let j=Math.min(...zs);j<=Math.max(...zs);j++) {
      const k=i*2048+j;
      if (!cells.has(k)) cells.set(k,[]);
      cells.get(k).push(item);
    }
  }
  for (const role of ['road','tarmac','gravel','apron']) for (const t of faces[role]) insert(role,t);
  for (const {role,path} of paths) for(let i=1;i<path.length;i++) insert(role,[path[i-1],path[i]]);
  function measure(idx) {
    const n=centerline.length-1, [x,y,z]=centerline[idx];
    const a=centerline[(idx+n-1)%n],b=centerline[(idx+1)%n];
    const rx=(b[2]-a[2])/distance(a,b), rz=(a[0]-b[0])/distance(a,b);
    const along=p=>(p[2]-z)*rx-(p[0]-x)*rz;
    const radial=p=>(p[0]-x)*rx+(p[2]-z)*rz;
    const hits={road:[],tarmac:[],gravel:[],apron:[]},walls=[];
    for (let d=-reach;d<=reach;d+=40) {
      const ix=Math.floor((x+d*rx)/cell), iz=Math.floor((z+d*rz)/cell);
      for (let i=ix-1;i<=ix+1;i++) for (let j=iz-1;j<=iz+1;j++) {
        for (const item of cells.get(i*2048+j)??[]) {
          if (item.last===idx) continue;
          item.last=idx;
          const {role,t}=item, s=t.map(along);
          if (Math.min(...s)>=0 || Math.max(...s)<0) continue;
          let lo=Infinity,hi=-Infinity;
          for (let k=0;k<t.length;k++) {
            const m=(k+1)%t.length;
            if ((s[k]<0)===(s[m]<0)) continue;
            const f=s[k]/(s[k]-s[m]),r=radial(t[k])*(1-f)+radial(t[m])*f;
            const dy=t[k][1]*(1-f)+t[m][1]*f-y;
            if (Math.abs(dy)>6+.15*Math.abs(r)) continue;
            lo=Math.min(lo,r);hi=Math.max(hi,r);
          }
          if (lo>reach||hi< -reach) continue;
          if (t.length===2) walls.push([lo,role]);
          else hits[role].push([lo,hi]);
        }
      }
    }
    const runs={};
    for (const [role,intervals] of Object.entries(hits)) {
      const merged=runs[role]=[];
      for (const [a,b] of intervals.sort((a,b)=>a[0]-b[0])) {
        const prev=merged.at(-1);
        if (prev&&a<prev[1]+.35) prev[1]=Math.max(prev[1],b);
        else merged.push([a,b]);
      }
    }
    const road=runs.road.filter(([a,b])=>b-a>16).sort(([a,b],[c,d])=>Math.abs(a+b)-Math.abs(c+d))[0];
    assert(road&&Math.abs(road[0]+road[1])<150,'Missing driving strip at '+idx);
    return [-1,1].map(side=>{
      const edge=side>0?road[1]:-road[0];
      const center=(road[0]+road[1])*side/2;
      const ordered=walls.map(([d,k])=>[round(d*side),k]).filter(([r])=>r>center&&r<reach).sort((a,b)=>a[0]-b[0]);
      const result={edge:round(edge),walls:ordered};
      for(const role of ['tarmac','gravel','apron']) {
        result[role]=runs[role].map(([a,b])=>side>0?[a,b]:[-b,-a])
          .map(([a,b])=>[round(Math.max(edge,a)),round(Math.min(reach,b))])
          .filter(([a,b])=>b-a>1).sort((a,b)=>a[0]-b[0]);
      }
      return result;
    });
  }
  const sections=Array.from({length:(centerline.length-1)/stride},(_,i)=>measure(i*stride));
  // A seam in material 31 on the back straight splits a single transverse
  // cut into two lengths. Only repair isolated deficits bounded by intact cuts.
  for (let i=1;i<sections.length-1;i++) for(const side of [0,1]) {
    const a=sections[i-1][side].edge, b=sections[i+1][side].edge, s=sections[i][side];
    if (Math.abs(a-b)<1 && Math.min(a,b)>s.edge+5) {
      s.edge=round((a+b)/2);
      s.tarmac=s.tarmac.filter(([,far])=>far>s.edge+1);
    }
  }
  return sections;
}

export function extractSite(filename) {
  const {meta,centerline}=read('../flat/source/sepang-reference.json');
  const trace=read('../flat/source/sepang-kerbs.json'), glb=readGlb(filename);
  assert.equal(glb.sha256,meta.sourceSha256);
  assert.equal(glb.sha256,trace.sourceSha256);
  assert.equal(sha(JSON.stringify(centerline)),trace.centerlineSha256);
  const {bounds,sourceWidth,sourceCell,outputScale}=trace.coordinateFrame;
  const pitch=sourceCell*outputScale, width=sourceWidth*outputScale;
  const scale=width/(bounds.max[0]-bounds.min[0]);
  const x0=-Math.ceil(width/pitch)*pitch/2, z0=-Math.ceil((bounds.max[2]-bounds.min[2])*scale/pitch)*pitch/2;
  const {primitives}=loadScene(glb), faces={},groundPrimitives=[];
  for (const [role,material] of Object.entries(materials)) {
    const tris=faces[role]=[];
    for (const p of primitives.filter(p=>p.material.name===material)) {
      if (role==='base'||role==='banks') {
        // Baked alpha masks affect appearance only. Sample the full ground.
        groundPrimitives.push({...p,role,material:{},image:null});
        continue;
      }
      const pos=p.positions,vertices=[];
      for (let i=0;i<pos.length;i+=3) vertices.push([
        (pos[i]-bounds.min[0])*scale+x0,pos[i+1]*scale+meta.groundLift,(pos[i+2]-bounds.min[2])*scale+z0]);
      for (let i=0;i<p.indices.length;i+=3) tris.push([
        vertices[p.indices[i]],vertices[p.indices[i+1]],vertices[p.indices[i+2]]]);
    }
  }
  const cell=16,margin=240;
  const groundBounds={min:bounds.min.map((v,i)=>i===1?v:v-margin/scale),max:bounds.max.map((v,i)=>i===1?v:v+margin/scale)};
  const {nx,nz,heights}=rasterize({primitives:groundPrimitives,bounds:groundBounds},width+2*margin,cell);
  const ground={x0:x0-margin,z0:z0-margin,nx,nz,cell,heights:Array.from(heights,y=>Number.isFinite(y)?round(y+meta.groundLift):null)};
  const paths=['rail','impact'].flatMap(role=>barriers(role,faces[role]));
  const stride=4,sections=crossSections(centerline,stride,faces,paths);
  return {format:'sepang-site-v1',sourceSha256:glb.sha256,centerlineSha256:meta.centerlineSha256,
    samplesSha256:trace.centerlineSha256,materials,scale,groundLift:meta.groundLift,ground,paths,stride,sections,
    vegetation:vegetationCells(faces)};
}

if (process.argv[1]===fileURLToPath(import.meta.url)) {
  const file=process.argv[2]??new URL('../../../Sepang Old/source/sepang.glb',import.meta.url);
  const site=extractSite(file);
  fs.mkdirSync(new URL('source/',import.meta.url),{recursive:true});
  fs.writeFileSync(new URL('source/site.json',import.meta.url),JSON.stringify(site));
  console.log('Measured',site.paths.length,'barrier paths,',site.sections.length,'sections,',
    site.ground.heights.filter(Number.isFinite).length,'ground samples');
}
