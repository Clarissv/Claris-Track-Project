import assert from 'node:assert/strict';
import fs from 'node:fs';
import {boxBasis,boxCorners} from './lib/geometry.mjs';
import {cross,dot,sub} from './lib/track-geometry.mjs';
import {footprint} from './lib/domain.mjs';
import {clipPolygon,collisionSampler} from './lib/surface-audit.mjs';

function block(part,index){
  const {right,up,back}=boxBasis(part);
  const corners=boxCorners(part),extent=[0,1,2].map(axis=>Math.max(...corners.map(point=>point[axis]-part[axis])));
  return {index,center:part.slice(0,3),extent,basis:[right,up,back],half:part.slice(3,6).map(value=>value/2)};
}

function connected(first,second,tolerance=.002){
  const delta=sub(second.center,first.center);
  if(delta.some((distance,axis)=>Math.abs(distance)>first.extent[axis]+second.extent[axis]+tolerance))return false;
  const radius=(box,axis)=>box.basis.reduce((reach,vector,index)=>reach+box.half[index]*Math.abs(dot(vector,axis)),0);
  const overlaps=axis=>Math.abs(dot(delta,axis))<=radius(first,axis)+radius(second,axis)+tolerance*Math.hypot(...axis);
  return first.basis.every(overlaps)&&second.basis.every(overlaps)&&
    first.basis.every(left=>second.basis.every(right=>overlaps(cross(left,right))));
}

function components(boxes){
  const remaining=new Set(boxes),groups=[];
  for(const box of remaining){
    const group=[box];
    remaining.delete(box);
    for(const member of group)for(const other of remaining)if(connected(member,other)){
      group.push(other);
      remaining.delete(other);
    }
    groups.push(group);
  }
  return groups;
}

function checkArchitecture({meta,parts},garage,stand){
  const sites=meta.structures,house=sites.find(site=>site.base==='infield');
  const source=JSON.parse(fs.readFileSync(new URL('source/circuit/buildings.json',import.meta.url)));
  assert.equal(source.sourceSha256,meta.sourceSha256);
  const {pit,mainStand}=source;
  assert.equal(garage.roofCores.length,7);
  assert.equal(garage.canopy.length,4);
  assert.equal(garage.endRibs.length,2);
  assert.ok(garage.endRibs.every(ribs=>ribs.length===pit.curve.length+1));
  assert.equal(garage.endWindows.length,2);
  for(const panes of garage.endWindows){
    assert.ok(panes.length>=5&&panes.every(id=>meta.palette[parts[id][6]-1].name==='glass'),'Rounded end glazing missing');
  }
  assert.deepEqual(garage.terraces.map(rows=>rows.length),[4,4]);
  const basis=boxBasis(parts[garage.first]);
  for(const [number,id] of garage.roofCores.entries()){
    const [start,stop]=pit.cores[number];
    const station=dot(sub(parts[id].slice(0,3),garage.origin),basis.back);
    const north=garage.origin[2]+station/Math.hypot(1,garage.grade);
    assert.ok(Math.abs(north-(start+stop)/2)<.001,'Pit roof core shifted');
  }
  for(const id of garage.canopy)assert.ok(parts[id][5]>=pit.canopy.max[2]-pit.canopy.min[2],'Pit roof is too short');
  assert.ok(garage.canopy.every((id,index)=>!index||parts[id][1]>parts[garage.canopy[index-1]][1]),'Pit canopy profile lost');
  assert.deepEqual([stand.masts.length,stand.suiteMasts.length,stand.canopy.length],[17,10,2]);
  for(const key of ['masts','suiteMasts']){
    for(const [number,id] of stand[key].entries()){
      assert.ok(Math.abs(parts[id][2]-mainStand[key][number])<.001,'Roof mast moved');
    }
  }
  for(const [section,ids] of Object.entries(stand.seats)){
    assert.equal(ids.length,mainStand[section].length);
    for(const [number,id] of ids.entries()){
      const row=mainStand[section][number];
      assert.ok(Math.abs(parts[id][2]-parts[id][5]/2-row.start)<.001&&
        Math.abs(parts[id][2]+parts[id][5]/2-row.end)<.001,'Seat row does not follow its GLB span');
    }
  }
  assert.ok(stand.suiteGlass.length&&parts[stand.canopy[1]][2]>parts[stand.canopy[0]][2]);
  assert.ok(house?.link.length===3&&house.arc.length===9,'Paddock link or curved wall missing');
  const terraces=sites.filter(site=>site.base==='terrain');
  assert.deepEqual(terraces.map(site=>site.name),[...source.terraces.map(site=>site.name),'Spoon']);
  const annexes=sites.filter(site=>site.base==='service');
  assert.equal(annexes.length,4);
  const boxes=meta.groups.pitBuildings.filter(index=>index<annexes[0].first).map(index=>block(parts[index],index));
  const connectedPit=components(boxes);
  assert.equal(connectedPit.length,2,'The linked paddock and timing pylon should form two grounded structures');
  const tower=sites.find(site=>site.base==='median');
  assert.ok(connectedPit[1].length===tower.count&&connectedPit[1].every(box=>box.index>=tower.first),'Detached pit block');
  const stands=sites.filter(site=>site.group==='grandstands');
  for(const site of [...stands,...annexes]){
    const solids=Array.from({length:site.count},(_,offset)=>block(parts[site.first+offset],site.first+offset));
    assert.equal(components(solids).length,1,`Detached element on ${site.name}`);
  }
  return {roofCores:garage.roofCores.length,pitEndCaps:garage.endRibs.length,
    roofMasts:stand.masts.length,suiteMasts:stand.suiteMasts.length,serviceBuildings:annexes.length,grandstands:stands.length};
}

function checkBays({meta,parts},garage){
  const {origin,grade,bays,bayCenters,pairs,first,count}=garage;
  assert.equal(pairs.length,12);
  assert.equal(bayCenters.length,bays);
  const scale=Math.hypot(1,grade),floor=collisionSampler(meta.pitBase.spans.map(span=>parts[span.index]));
  const solids=parts.slice(first,first+count).map(part=>boxCorners(part).map(([east,height,north])=>[
    east-origin[0],(height-origin[1]-grade*(north-origin[2]))/scale,
    (north-origin[2]+grade*(height-origin[1]))/scale
  ]));
  let maximumFloorError=0;
  for(let index=0;index<bays;index++){
    const center=bayCenters[index];
    const [start,end]=pairs[Math.floor(index/2)];
    assert.ok(Math.abs(center-start-(end-start)*(index%2? .75 : .25))<.0001);
    for(const offset of [-10,0,10]){
      const north=origin[2]+(center+offset)/scale;
      const error=origin[1]+grade*(north-origin[2])-floor(origin[0],north);
      maximumFloorError=Math.max(maximumFloorError,Math.abs(error));
    }
    for(const corners of solids){
      const clear=corners.every(point=>point[0]<=-36)||corners.every(point=>point[1]>=12)||
        corners.every(point=>point[2]<=center-10)||corners.every(point=>point[2]>=center+10);
      assert.ok(clear,`Garage bay ${index+1} is obstructed`);
    }
  }
  assert.ok(maximumFloorError<.5,'Garage row does not follow the apron');
  return {openBays:bays,clearWidthStuds:20,clearHeightStuds:11.5,clearDepthStuds:36,maximumFloorError};
}

export function verifyBuildings(plan){
  const {meta,parts}=plan,{pitBase,structures,groups}=meta;
  for(const index of pitBase.supportIndices){
    assert.ok(boxCorners(parts[index]).every(corner=>corner[1]>=meta.planBounds.min[1]),'Garage support extends below the foundation');
  }
  const mainSlabs=meta.roadSegments.filter(span=>meta.layoutTidy.mainStraightRanges.some(([start,end])=>span.start<end&&span.end>start));
  const pitSlabs=meta.pitSegments.filter(span=>span.start<pitBase.endIndex&&span.end>pitBase.startIndex);
  assert.ok(mainSlabs.length<=4&&pitSlabs.length<=4&&pitBase.spans.length<=4,'Too many straight slabs');
  const garage=structures.find(site=>site.name==='Pit garages');
  assert.equal(garage?.bays,24);
  const stand=structures.find(site=>site.name==='Main grandstand');
  assert.ok(stand?.roof&&stand.rows===35);
  const shape=checkArchitecture(plan,garage,stand);
  const ground=collisionSampler(groups.terrain.map(id=>parts[id]));
  const neighbours=[];
  let foundations=0;
  const protectedSurfaces=['asphalt','pitLane','barriers','curbs','gravel','runoff','bridgeDeck']
    .flatMap(group=>groups[group]).map(index=>footprint(parts[index]));
  const apronStart=meta.pitPoints[pitBase.startIndex].pos[2],apronEnd=meta.pitPoints[pitBase.endIndex].pos[2];
  let minimumApron=Infinity;
  for(const site of structures){
    const solids=parts.slice(site.first,site.first+site.count);
    const polygons=solids.map(footprint),vertices=polygons.flat();
    const low=[0,1].map(axis=>Math.min(...vertices.map(point=>point[axis])));
    const high=[0,1].map(axis=>Math.max(...vertices.map(point=>point[axis])));
    const nearby=protectedSurfaces.filter(poly=>low.every((value,axis)=>
      poly.some(point=>point[axis]>=value)&&poly.some(point=>point[axis]<=high[axis])));
    for(const [index,polygon] of polygons.entries()){
      const part=solids[index];
      assert.equal(meta.palette[part[6]-1]?.material,'Concrete');
      assert.ok(part[11]>0&&Math.abs(Math.hypot(...part.slice(7,10))-1)<.002&&Math.abs(Math.hypot(...part.slice(10))-1)<.002);
      assert.ok(!nearby.some(surface=>clipPolygon(polygon,surface).length),`${site.name} obstructs the circuit`);
    }
    for(const [corner,point] of boxCorners(parts[site.foundation??site.first]).entries()){
      if(corner&2)continue;
      assert.ok(point[1]<=ground(point[0],point[2])+.001,`Unsupported foundation at ${site.name}`);
      foundations++;
    }
    for(const other of neighbours){
      if(other.linked&&['apron','infield'].includes(site.base))continue;
      if(low.some((value,axis)=>value>other.high[axis]||high[axis]<other.low[axis]))continue;
      assert.ok(!polygons.some(poly=>other.polygons.some(otherPoly=>clipPolygon(poly,otherPoly).length)),
        `${site.name} intersects ${other.name}`);
    }
    neighbours.push({name:site.name,linked:['apron','infield'].includes(site.base),low,high,polygons});
    if(site.base==='apron'){
      assert.ok(low[0]>=pitBase.outerX&&low[1]>=apronStart&&high[1]<=apronEnd,`${site.name} extends beyond the apron`);
      minimumApron=Math.min(minimumApron,pitBase.edgeX-high[0]);
    }
  }
  assert.ok(minimumApron>=8,'Insufficient pit lane setback');
  for(const group of ['pitBuildings','grandstands']){
    const indices=structures.filter(site=>site.group===group).flatMap(site=>Array.from({length:site.count},(_,index)=>site.first+index));
    assert.deepEqual(indices,groups[group]);
  }
  return {mainStraightSlabs:mainSlabs.length,pitStraightSlabs:pitSlabs.length,minimumApron,
    ...shape,foundationCorners:foundations,...checkBays(plan,garage)};
}
