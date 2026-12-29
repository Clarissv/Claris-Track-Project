import fs from 'node:fs';
import {openModel,here} from './model.mjs';
import {KDTree} from '../red-bull-ring/track-geometry.mjs';

// The GLB uses intersecting cards for individual crowns and long strips for
// the background. Keep their density in plan space, without shipping meshes.
const {mesh,ref}=openModel(process.argv[2]);
const materials={tall:72,mixed:73,backdrop:74,shrubs:83,hedge:50};
const cell=24, grid=new Map();
const route=new KDTree(ref.points.filter((_,i)=>i%4===0).map(({pos})=>[pos[0],pos[2]]));
for (const [layer,id] of Object.values(materials).entries()) {
  const {vertices,indices}=mesh(id);
  for (let i=0;i<indices.length;i+=3) {
    const a=vertices[indices[i]],b=vertices[indices[i+1]],c=vertices[indices[i+2]];
    // Stratify long treeline faces so a single triangle cannot leave a
    // hundred-stud gap between two occupied cells.
    const length=(p,q)=>Math.hypot(p[0]-q[0],p[2]-q[2]);
    const n=layer===2?Math.max(1,Math.ceil(Math.max(length(a,b),length(a,c),length(b,c))/cell)):1;
    for (let j=0;j<n;j++) {
      const t=(j+.5)/n, sample=k=>(a[k]*(1-t)+b[k]*t)*2/3+c[k]/3;
      const x=Math.floor(sample(0)/cell),z=Math.floor(sample(2)/cell);
      if (Math.abs(x)>86 || Math.abs(z)>129) continue;
      const key=x*512+z;
      if (!grid.has(key)) grid.set(key,[x,z,0,0,0,0]);
      grid.get(key)[2+Math.min(3,layer)]++;
    }
  }
}
const cells=[...grid.values()].filter(([x,z])=>route.nearest([(x+.5)*cell,(z+.5)*cell]).distance<440**2)
  .sort((a,b)=>a[0]-b[0] || a[1]-b[1]);
const survey={sourceSha256:ref.sourceSha256,centerlineSha256:ref.centerlineSha256,cell,materials,cells};
fs.writeFileSync(new URL('source/woodland.json',here),JSON.stringify(survey));
console.log('Spa woodland survey',cells.length,'occupied cells');
