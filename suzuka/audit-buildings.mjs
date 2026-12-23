import assert from 'node:assert/strict';
import {boxCorners} from './lib/geometry.mjs';
import {footprint} from './lib/domain.mjs';
import {clipPolygon,collisionSampler} from './lib/surface-audit.mjs';

function checkBays({meta,parts},garage){
  const {origin,grade,bays,bayPitch,first,count}=garage;
  const scale=Math.hypot(1,grade),floor=collisionSampler(meta.pitBase.spans.map(span=>parts[span.index]));
  const solids=parts.slice(first,first+count).map(part=>boxCorners(part).map(([east,height,north])=>[
    east-origin[0],(height-origin[1]-grade*(north-origin[2]))/scale,
    (north-origin[2]+grade*(height-origin[1]))/scale
  ]));
  let maximumFloorError=0;
  for(let index=0;index<bays;index++){
    const center=(index+.5-bays/2)*bayPitch;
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
    assert.ok(boxCorners(parts[index]).every(corner=>corner[1]>=.25),'Garage support extends below the foundation');
  }
  const mainSlabs=meta.roadSegments.filter(span=>meta.layoutTidy.mainStraightRanges.some(([start,end])=>span.start<end&&span.end>start));
  const pitSlabs=meta.pitSegments.filter(span=>span.start<pitBase.endIndex&&span.end>pitBase.startIndex);
  assert.ok(mainSlabs.length<=4&&pitSlabs.length<=4&&pitBase.spans.length<=4,'Too many straight slabs');
  const garage=structures.find(site=>site.name==='Pit garages');
  assert.equal(garage?.bays,24);
  assert.ok(structures.some(site=>site.name==='Main grandstand'&&site.roof&&site.rows>=20));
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
    if(site.group==='pitBuildings'){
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
    grandstands:structures.filter(site=>site.group==='grandstands').length,...checkBays(plan,garage)};
}
