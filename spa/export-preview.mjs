import fs from 'node:fs';
import assert from 'node:assert/strict';
import {here,read} from './model.mjs';
import {previewScene} from './preview-scene.mjs';
import {orbit} from './preview-renderer.mjs';
import {boxBasis} from '../red-bull-ring/geometry.mjs';
import {unit} from '../red-bull-ring/track-geometry.mjs';

const base=read('spa-plan.json'),walls=read('barriers/barrier-plan.json');
assert.equal(read('release-manifest.json').version,walls.meta.requiredBase.version);
assert.equal(read('barriers/release-manifest.json').partsSha256,walls.meta.partsSha256);
const {meta,centerline}=base,scene=previewScene(base,walls);
const output=new URL('../../Spa-Francorchamps/',here);
const {groups,colors,shapes,...info}=scene;
const {position:[x,,z],roadHeight}=meta.placementAnchor;
const target=row=>centerline[row*8].slice(0,3);
const views={
  'Overview':orbit([0,0,0],7600,.56,.59),
  'Pit spawn':orbit([x-19,roadHeight+4,z-20],260,-1.22,.64),
  'Pit entry':orbit(meta.pitPoints[145].pos,664,-1.14,.93),
  'La Source':orbit(target(78),595,-2.2,.87),
  'Eau Rouge':orbit(target(231),1090,-1.93,.54),
  'Raidillon':orbit(target(257),595,1.32,.54),
  'Kemmel':orbit(target(377),1000,-.73,.68),
  'Les Combes':orbit(target(488),870,2.7,.7),
  'Bruxelles':orbit(target(623),325,2.17,.32),
  'Pouhon':orbit(target(808),930,-.38,.54),
  'Bus Stop':orbit(target(1353),655,-.41,.7),
};
const line=centerline.filter((_,i)=>!(i%8)).map(p=>[p[0],p[1],p[2],p[5]/meta.studsPerMetre].map(v=>Math.round(v*100)/100));
const layers=new Map();
for(const [name,parts] of Object.entries(groups)) for(const p of parts) {
  const role=['woodland','marker'].includes(name)?name:'track',shape=p[13]??0;
  const key=role+shape;
  if(!layers.has(key))layers.set(key,[role,shape,[]]);
  layers.get(key)[2].push(...p.slice(0,6),...colors[p[6]-1].map(v=>v/255),...p.slice(7,13));
}
const batches=[...layers.values()].map(([name,shape,arr])=>[name,shape,Buffer.from(Float32Array.from(arr).buffer).toString('base64')]);
const script=Object.entries({info,views,line,shapes,batches}).map(([name,data])=>'const '+name+'='+JSON.stringify(data)+';').join('\n');
const html=fs.readFileSync(new URL('viewer-template.html',here),'utf8').replace('/* SCENE */',()=>script);
new Function(html.split('<script>')[1].split('</script>')[0]);
fs.writeFileSync(new URL('Spa-3D.html',output),html);

// Portable glTF 2.0. Batch by build group with independent flat face normals
// and linear vertex colours. Length uses the same conversion as the lap.
const doc={asset:{version:'2.0',generator:'Claris Track Project / Spa'},scene:0,scenes:[{name:'Spa-Francorchamps',nodes:[]}],
  nodes:[],meshes:[],buffers:[],bufferViews:[],accessors:[],materials:[{name:'Circuit',doubleSided:true,
    pbrMetallicRoughness:{metallicFactor:0,roughnessFactor:.92}}],extras:{...info,anchor:meta.placementAnchor,
    notes:'Dimensions in metres. Tree silhouettes approximate native meshes. Spawn marker is a preview overlay.'}};
const chunks=[];let bytes=0;
function accessor(arr,type,components,min,max) {
  const data=Buffer.from(arr.buffer,arr.byteOffset,arr.byteLength);
  assert.equal(data.length%4,0);
  const bufferView=doc.bufferViews.push({buffer:0,byteOffset:bytes,byteLength:data.length,target:34962})-1;
  bytes+=data.length;chunks.push(data);
  return doc.accessors.push({bufferView,componentType:arr instanceof Float32Array?5126:5121,
    ...(arr instanceof Uint8Array?{normalized:true}:{}),count:arr.length/components,type,min,max})-1;
}
for (const [name,parts] of Object.entries(groups)) {
  const count=parts.reduce((n,p)=>n+shapes[p[13]??0].length/6,0);
  const points=new Float32Array(count*3),normals=new Float32Array(count*3),tint=new Uint8Array(count*4);
  const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
  let at=0;
  for (const p of parts) {
    const {right,up,back}=boxBasis(p),mesh=shapes[p[13]??0];
    const rgb=colors[p[6]-1].map(v=>Math.round(255*(v/255)**2.2));
    for (let i=0;i<mesh.length;i+=6) {
      const normal=unit([0,1,2].map(k=>right[k]*mesh[i+3]/p[3]+up[k]*mesh[i+4]/p[4]+back[k]*mesh[i+5]/p[5]));
      for(let k=0;k<3;k++) {
        const q=(p[k]+right[k]*mesh[i]*p[3]+up[k]*mesh[i+1]*p[4]+back[k]*mesh[i+2]*p[5])/meta.studsPerMetre;
        points[at*3+k]=q;
        min[k]=Math.min(min[k],points[at*3+k]);max[k]=Math.max(max[k],points[at*3+k]);
        normals[at*3+k]=normal[k];tint[at*4+k]=rgb[k];
      }
      tint[at*4+3]=255;at++;
    }
  }
  assert(at===count && count>0 && count%3===0 && points.every(Number.isFinite) && normals.every(Number.isFinite));
  const attributes={POSITION:accessor(points,'VEC3',3,min,max),NORMAL:accessor(normals,'VEC3',3),COLOR_0:accessor(tint,'VEC4',4)};
  const mesh=doc.meshes.push({name,primitives:[{attributes,material:0}]})-1;
  doc.scenes[0].nodes.push(doc.nodes.push({name,mesh})-1);
}
doc.buffers.push({byteLength:bytes});
let json=JSON.stringify(doc);json+=' '.repeat((4-Buffer.byteLength(json)%4)%4);
const j=Buffer.from(json),u32=n=>{const b=Buffer.alloc(4);b.writeUInt32LE(n);return b;};
const glb=Buffer.concat([Buffer.from('glTF'),u32(2),u32(28+j.length+bytes),u32(j.length),Buffer.from('JSON'),j,u32(bytes),u32(0x004e4942),...chunks]);
assert.equal(glb.length,glb.readUInt32LE(8));
fs.writeFileSync(new URL('Spa-Final.glb',output),glb);
console.log('Exported',doc.meshes.length,'groups,',glb.length,'GLB bytes,',html.length,'HTML characters');
