import fs from 'node:fs';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {boxBasis} from '../../red-bull-ring/geometry.mjs';
import {unit} from '../../red-bull-ring/track-geometry.mjs';
import {text} from './prepare-runtime.mjs';
import {cameras,loadPlans,previewRoot,previewScene} from './preview-scene.mjs';

// The offline viewer keeps the plan's stud units and instances the geometry.
function makeViewer({meta,centerline},views,{groups,colors,shapes,...info}) {
  const line=centerline.filter((_,i)=>!(i%8)).map(p=>[p[0],p[1],p[2],p[5]/meta.studsPerMetre].map(v=>Math.round(v*100)/100));
  const layers=new Map();
  for(const [name,parts] of Object.entries(groups)) for(const p of parts) {
    const role=['vegetation','marker'].includes(name)?name:
      ['walls','railEdges','fencing'].includes(name)?'barriers':'track';
    const shape=p[13]??0;
    const key=role+shape;
    if(!layers.has(key))layers.set(key,[role,shape,[]]);
    layers.get(key)[2].push(...p.slice(0,6),...colors[p[6]-1].map(v=>v/255),...p.slice(7,13));
  }
  const batches=[...layers.values()].map(([name,shape,arr])=>[name,shape,Buffer.from(Float32Array.from(arr).buffer).toString('base64')]);
  const script=Object.entries({info,views,line,shapes,batches}).map(([name,data])=>'const '+name+'='+JSON.stringify(data)+';').join('\n');
  const html=text('viewer-template.html').replace('/* SCENE */',()=>script);
  new Function(html.split('<script>')[1].split('</script>')[0]);
  return html;
}

// glTF stores linear vertex colours. The palette is in sRGB.
function linearByte(byte) {
  const c=byte/255;
  return Math.round(255*(c<=.04045?c/12.92:((c+.055)/1.055)**2.4));
}

// Flatten each build group into one mesh in metres. Keep flat face normals
// so imported concrete, kerbs and buildings retain their hard edges.
function makeModel({meta},{groups,colors,shapes,...info}) {
  const doc={asset:{version:'2.0',generator:'Claris Track Project / Sepang'},scene:0,scenes:[{name:meta.name,nodes:[]}],
    nodes:[],meshes:[],buffers:[],bufferViews:[],accessors:[],materials:[{name:'Circuit',doubleSided:true,
      pbrMetallicRoughness:{metallicFactor:0,roughnessFactor:.92}}],extras:{...info,anchorStuds:meta.placementAnchor,
      notes:'Dimensions in metres. Tree silhouettes approximate native meshes. The browser adds a spawn marker.'}};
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
    if (name==='marker'||!parts.length) continue;
    const count=parts.reduce((n,p)=>n+shapes[p[13]??0].length/6,0);
    const points=new Float32Array(count*3),normals=new Float32Array(count*3),tint=new Uint8Array(count*4);
    const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
    let at=0;
    for (const p of parts) {
      const {right,up,back}=boxBasis(p),mesh=shapes[p[13]??0];
      const rgb=colors[p[6]-1].map(linearByte);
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
  return glb;
}

export function exportPreview(base,walls,output=previewRoot) {
  const scene=previewScene(base,walls);
  const html=makeViewer(base,cameras(base),scene),glb=makeModel(base,scene);
  fs.mkdirSync(output,{recursive:true});
  fs.writeFileSync(new URL('Sepang-3D.html',output),html);
  fs.writeFileSync(new URL('Sepang-Final.glb',output),glb);
  console.log('Exported',glb.length,'GLB bytes,',Buffer.byteLength(html),'HTML bytes to',fileURLToPath(output));
}

if (process.argv[1]===fileURLToPath(import.meta.url)) exportPreview(...loadPlans());
