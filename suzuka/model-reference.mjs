import assert from 'node:assert/strict';
import fs from 'node:fs';
import {accessor,encodePng,multiply,nodeMatrix,rasterize,readGlb,transform} from './lib/mesh-geometry.mjs';
import {alignCenterline,KDTree,parseTrackCsv,transform2,unit} from './lib/track-geometry.mjs';
import {sha} from './lib/reference.mjs';
import {tidyLayout} from './tidy-layout.mjs';
import {buildingMeshes,measureBuildings} from './building-reference.mjs';

const here=new URL('./',import.meta.url),out=new URL('source/circuit/',here);
const model=readGlb(process.argv[2]??new URL('GLB NEW/suzuka_circuit.glb',here));
const gltf=model.json,sourceSha256=model.sha256,studsPerMetre=2.6884487795629512;
const csv=fs.readFileSync(new URL('source/Suzuka.csv',here)),rows=parseTrackCsv(csv.toString());
const layers={road:/^gnd_road_\d+_road_common/,pit:/^gnd_pit_road_/,gravel:/^gnd_sand_/,kerb:/^gnd_ripple_/,
  mainStand:/^arc_grandstand_main_building_/,garage:/^arc_suzuka_main_pit_building_/,wheel:/^prop_suzuka_ferris_wheel_/};
const primitives=[];
function visit(index,parent){
  const node=gltf.nodes[index],matrix=multiply(parent,nodeMatrix(node));
  const role=Object.keys(layers).find(key=>layers[key].test(node.name))??(buildingMeshes.test(node.name)?'architecture':undefined);
  if(role&&node.mesh!==undefined)for(const primitive of gltf.meshes[node.mesh].primitives){
    const positions=accessor(model,primitive.attributes.POSITION),indices=accessor(model,primitive.indices);
    for(let start=0;start<positions.length;start+=3){
      const point=transform(matrix,...positions.subarray(start,start+3));
      positions.set(point.map(value=>value*100),start);
    }
    primitives.push({name:node.name,role,positions,indices,color:[.55,.6,.65,1],material:{}});
  }
  for(const child of node.children??[])visit(child,matrix);
}
for(const root of gltf.scenes[gltf.scene??0].nodes)visit(root,nodeMatrix({}));
const layer=name=>primitives.filter(primitive=>primitive.role===name);
function boundsOf(meshes){
  const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
  for(const mesh of meshes)for(const [index,value] of mesh.positions.entries()){
    const axis=index%3;
    min[axis]=Math.min(min[axis],value);
    max[axis]=Math.max(max[axis],value);
  }
  assert.ok(min.every(Number.isFinite),'Missing source mesh');
  return {min,max};
}
function sampler(meshes){
  const cells=new Map(),cell=48;
  for(const {positions,indices} of meshes)for(let start=0;start<indices.length;start+=3){
    const vertices=Array.from(indices.subarray(start,start+3),index=>positions.subarray(index*3,index*3+3));
    const [[east,level,north],[nextEast,nextLevel,nextNorth],[endEast,endLevel,endNorth]]=vertices;
    const dx=nextEast-east,dz=nextNorth-north,ex=endEast-east,ez=endNorth-north,det=dx*ez-dz*ex;
    if(Math.abs(det)<1e-6)continue;
    const gx=((nextLevel-level)*ez-(endLevel-level)*dz)/det,gz=(dx*(endLevel-level)-ex*(nextLevel-level))/det;
    if(Math.hypot(gx,gz)>.5)continue;
    const face={east,north,level,dx,dz,ex,ez,det,gx,gz};
    for(let col=Math.floor(Math.min(east,nextEast,endEast)/cell);col<=Math.floor(Math.max(east,nextEast,endEast)/cell);col++){
      for(let row=Math.floor(Math.min(north,nextNorth,endNorth)/cell);row<=Math.floor(Math.max(north,nextNorth,endNorth)/cell);row++){
        const key=`${col}:${row}`;
        if(!cells.has(key))cells.set(key,[]);
        cells.get(key).push(face);
      }
    }
  }
  return (east,north,guide)=>{
    let best;
    for(const face of cells.get(`${Math.floor(east/cell)}:${Math.floor(north/cell)}`)??[]){
      const across=east-face.east,along=north-face.north;
      const first=(across*face.ez-along*face.ex)/face.det,second=(along*face.dx-across*face.dz)/face.det;
      if(Math.min(first,second,1-first-second)<-1e-6)continue;
      const height=face.level+across*face.gx+along*face.gz;
      if(!best||Math.abs(guide-height)<Math.abs(guide-best.height))best={height,gx:face.gx,gz:face.gz};
    }
    return best;
  };
}

const bounds=boundsOf(layer('road')),grid=rasterize({bounds,primitives:layer('road')},1450,1);
const alignment=alignCenterline(rows,grid);
assert.ok(alignment.p95/grid.scale<6,'Centreline could not be registered to the supplied road meshes');
const nativeRoute=rows.map(row=>transform2(row,alignment).map((value,axis)=>
  bounds.min[axis*2]+(value+(axis?grid.nz:grid.nx)/2)/grid.scale));
const road=sampler(layer('road'));
function section(index){
  const [east,north]=nativeRoute[index],before=nativeRoute[(index+rows.length-1)%rows.length],after=nativeRoute[(index+1)%rows.length];
  const right=unit([after[1]-before[1],before[0]-after[0]]),spans=[];
  for(let offset=-18;offset<=18;offset+=.25){
    if(!road(east+offset*right[0],north+offset*right[1]))continue;
    if(!spans.length||spans.at(-1).end<offset-.3)spans.push({start:offset,end:offset});
    else spans.at(-1).end=offset;
  }
  const span=spans.sort((left,right)=>Math.max(left.start,-left.end)-Math.max(right.start,-right.end))[0];
  if(!span||span.end-span.start<6||span.end-span.start>23)return [0,0];
  const middle=(span.start+span.end)/2;
  return right.map(value=>value*middle);
}
const offsets=nativeRoute.map((_,index)=>section(index));
const centered=nativeRoute.map((point,index)=>point.map((value,axis)=>{
  let sum=0,weight=0;
  for(let shift=-9;shift<=9;shift++){
    const factor=Math.exp(-.5*(shift/3)**2);
    sum+=offsets[(index+shift+rows.length)%rows.length][axis]*factor;
    weight+=factor;
  }
  return value+sum/weight;
}));
const heading=Math.atan2(centered[108][0]-centered[16][0],centered[108][1]-centered[16][1]);
const scale=studsPerMetre*grid.scale/alignment.scale,cosine=Math.cos(heading),sine=Math.sin(heading);
const rotate=([east,north])=>[east*cosine-north*sine,north*cosine+east*sine];
const origin=[rotate(centered[45])[0],rotate(centered[0])[1]];
const project=point=>rotate(point).map((value,axis)=>(value-origin[axis])*scale+(axis?632:1343));
const route=centered.map((point,index)=>{
  const [east,north]=project(point),distance=Math.max(0,Math.min(index-128,1150-index));
  const blend=Math.min(1,distance/6);
  return [1343+(east-1343)*blend*blend*(3-2*blend),north];
});
for(const mesh of primitives)for(let start=0;start<mesh.positions.length;start+=3){
  const [east,level,north]=mesh.positions.subarray(start,start+3),point=project([east,north]);
  mesh.positions.set([point[0],level*scale,point[1]],start);
}
const inventory=Object.fromEntries(Object.keys(layers).map(name=>[name,{...boundsOf(layer(name)),meshes:layer(name).length,
  triangles:layer(name).reduce((sum,mesh)=>sum+mesh.indices.length/3,0)}]));
const landmarks=Object.fromEntries(['mainStand','garage','wheel'].map(name=>[name,inventory[name]]));
const buildings=measureBuildings(primitives,sourceSha256);
const reference={sourceLayout:'suzuka-circuit',sourceSha256,centerlineSha256:sha(csv),studsPerMetre,scale,heading,origin,alignment,route,landmarks};
const points=tidyLayout(reference).points.slice(0,-1),pavement=sampler(layer('road')),sand=sampler(layer('gravel'));
const records=[],gravel=[],tree=new KDTree(points.map(({pos},index)=>[pos[0],pos[2],index]));
for(const [index,point] of points.entries()){
  const [east,,north]=point.pos,[dx,,dz]=point.right,guide=records.at(-1)?.height;
  let hit=pavement(east,north,guide),offset=0;
  for(let distance=.25;distance<=40&&!hit;distance+=.25)for(const side of [-1,1]){
    offset=side*distance;
    hit=pavement(east+dx*offset,north+dz*offset,guide);
    if(hit)break;
  }
  assert.ok(hit,`No GLB road at station ${index/8}`);
  const bank=hit.gx*dx+hit.gz*dz,height=hit.height-offset*bank;
  records.push({index,height,bank,gx:hit.gx,gz:hit.gz,distanceStuds:Math.abs(offset)});
  if(index%8)continue;
  for(const side of [-1,1]){
    const bands=[];
    for(let distance=26;distance<=350;distance+=2){
      const across=east+dx*side*distance,along=north+dz*side*distance,hit=sand(across,along,height);
      if(!hit||Math.abs(hit.height-height)>25)continue;
      const nearest=tree.nearest([across,along]),gap=Math.abs(nearest.point[2]-index);
      if(Math.min(gap,points.length-gap)>240&&Math.sqrt(nearest.distance)<distance-8)continue;
      if(bands.at(-1)?.outer>=distance-2)bands.at(-1).outer=distance+2;
      else bands.push({inner:distance,outer:distance+2});
    }
    gravel.push({index,side,band:bands.find(band=>band.outer-band.inner>=8&&band.inner<105)??null});
  }
}
const kerbs=[],ribbons=[];
for(const mesh of layer('kerb')){
  const stations=[];
  for(let start=0;start<mesh.positions.length;start+=3){
    const [east,level,north]=mesh.positions.subarray(start,start+3),nearest=tree.nearest([east,north]),index=nearest.point[2];
    if(nearest.distance>40**2||Math.abs(records[index].height-level)>7)continue;
    const {pos,right}=points[index];
    stations.push({index,side:Math.sign((east-pos[0])*right[0]+(north-pos[2])*right[2])});
  }
  for(const side of [-1,1]){
    const indices=stations.filter(station=>station.side===side).map(station=>station.index).sort((left,right)=>left-right);
    for(let first=0;first<indices.length;){
      let last=first;
      while(last+1<indices.length&&indices[last+1]-indices[last]<36)last++;
      if(indices[last]-indices[first]>=8)ribbons.push({side,start:indices[first],end:indices[last]});
      first=last+1;
    }
  }
}
for(const [index] of points.entries())for(const side of [-1,1]){
  kerbs.push({index,side,kerb:ribbons.some(ribbon=>side===ribbon.side&&index>=ribbon.start&&index<=ribbon.end)});
}
const elevation={sourceSha256,routeSha256:sha(JSON.stringify(points.map(({pos})=>[pos[0],pos[2]]))),method:'Ground road triangles; branch selected by continuous elevation',records};
const stats={sourceSha256,asset:gltf.asset.extras,inventory,alignment,scale,stations:records.length,
  maxFallbackStuds:Math.max(...records.map(row=>row.distanceStuds)),maxRise:Math.max(...records.map((row,index)=>Math.abs(row.height-records[(index+records.length-1)%records.length].height)))};
console.log(JSON.stringify(stats));
console.log('Kerbs',ribbons.map(run=>[run.side,run.start/8,run.end/8].join(':')).join(' '));
console.log('Elevation',records.filter(row=>row.index%400===0).map(row=>[row.index/8,+row.height.toFixed(1)].join(':')).join(' '));
const preview=rasterize({bounds:boundsOf(layer('road')),primitives:layer('road')},1100,1);
const min=boundsOf(layer('road')).min;
for(const {pos} of points){
  const col=Math.floor((pos[0]-min[0])*preview.scale),row=Math.floor((pos[2]-min[2])*preview.scale);
  preview.pixels.set([255,64,50,255],4*(row*preview.nx+col));
}
fs.mkdirSync(out,{recursive:true});
fs.writeFileSync(new URL('alignment.png',out),encodePng(preview.nx,preview.nz,preview.pixels));
for(const [name,data] of Object.entries({buildings,'suzuka-reference':reference,'glb-inventory':stats,'elevation-reference':elevation,
  'kerb-reference':{sourceSha256,method:'GLB gnd_ripple edge ribbons',ribbons,records:kerbs},
  'gravel-reference':{sourceSha256,method:'GLB gnd_sand_rough and gnd_sand_smooth cross sections',records:gravel}})){
  fs.writeFileSync(new URL(`${name}.json`,out),JSON.stringify(data));
}
