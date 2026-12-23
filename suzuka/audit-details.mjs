import assert from 'node:assert/strict';
import {boxCorners} from './lib/geometry.mjs';
import {footprint} from './lib/domain.mjs';
import {clipPolygon,collisionSampler,inFootprint,topHeight} from './lib/surface-audit.mjs';
import {blocksView} from './circuit-details.mjs';

export function verifyDetails({meta,parts,centerline}){
  const {groups,circuitDetails,nonCollidingPartIndices}=meta;
  const {boards,wheel,trees}=circuitDetails;
  const paint=new Set(nonCollidingPartIndices);
  assert.equal(paint.size,nonCollidingPartIndices.length);
  assert.equal(new Set(parts.map(part=>JSON.stringify(part))).size,parts.length,'Duplicate blocks');
  const grouped=Object.values(groups).flat().sort((left,right)=>left-right);
  assert.ok(grouped.length===parts.length&&grouped.every((value,index)=>value===index),'Stale part groups');
  assert.equal(groups.gridPaint.length,24+24*3);
  assert.equal(groups.pitPaint.length,12*4+meta.pitBase.spans.length);
  const garage=meta.structures.find(site=>site.name==='Pit garages');
  assert.equal(garage.pairs.length,12);
  for(const [number,[start,stop]] of garage.pairs.entries()){
    const north=garage.origin[2]+(start+stop)/2/Math.hypot(1,garage.grade);
    for(const id of groups.pitPaint.slice(number*4,number*4+2)){
      assert.ok(Math.abs(parts[id][2]-north)<.005,'Pit box is off centre between its garage doors');
    }
  }
  for(const [group,surfaces] of [['gridPaint',groups.asphalt],['pitPaint',meta.pitBase.spans.map(span=>span.index)]]){
    const ground=collisionSampler(surfaces.map(index=>parts[index]));
    for(const index of groups[group]){
      assert.ok(paint.has(index),'Paint must never collide');
      for(const [east,height,north] of boxCorners(parts[index])){
        const clearance=height-ground(east,north);
        assert.ok(clearance>.01&&clearance<.09,`Paint ${index} misses the pavement: ${clearance}`);
      }
    }
  }
  const roads=[...groups.asphalt,...groups.pitLane,...groups.curbs].map(index=>{
    const part=parts[index];
    return {part,poly:footprint(part),radius:Math.hypot(...part.slice(3,6))/2};
  });
  let minimumClearance=Infinity;
  for(const group of ['gantry','brakeBoards','wheel','groves'])for(const index of groups[group]){
    const part=parts[index],poly=footprint(part),radius=Math.hypot(...part.slice(3,6))/2;
    assert.equal(meta.palette[part[6]-1]?.material,'Concrete');
    assert.ok(part[11]>0&&Math.abs(Math.hypot(...part.slice(7,10))-1)<.002&&Math.abs(Math.hypot(...part.slice(10))-1)<.002);
    for(const road of roads){
      if(Math.abs(part[0]-road.part[0])>radius+road.radius||Math.abs(part[2]-road.part[2])>radius+road.radius)continue;
      const overlap=clipPolygon(poly,road.poly);
      if(!overlap.length)continue;
      const floor=Math.max(...overlap.map(point=>topHeight(road.part,...point)));
      const gap=Math.min(...boxCorners(part).map(corner=>corner[1]))-floor;
      assert.ok(gap>=14.78,`${group} ${index} obstructs the track: ${gap}`);
      minimumClearance=Math.min(minimumClearance,gap);
    }
  }
  assert.ok(Number.isFinite(minimumClearance),'Start gantry missing');
  assert.equal(boards.length,18);
  const scale=meta.lapLengthStuds/meta.lapLengthMetres;
  let maximumDistanceError=0;
  for(const {turn,index,meters,post,wall} of boards){
    const [east,height,north]=parts[post];
    assert.ok(inFootprint(parts[wall],[east,north])&&Math.abs(height-topHeight(parts[wall],east,north)-1.4)<.001,'Board must sit on the wall');
    const position=centerline[index],before=centerline[index-1],after=centerline[index+1];
    const dx=after[0]-before[0],dz=after[2]-before[2];
    const along=((east-position[0])*dx+(north-position[2])*dz)/Math.hypot(dx,dz);
    const actual=(centerline[turn][5]-position[5]-along)/scale;
    maximumDistanceError=Math.max(maximumDistanceError,Math.abs(actual-meters));
  }
  assert.ok(maximumDistanceError<.01,`Board distance error: ${maximumDistanceError} m`);
  assert.equal(groups.groves.length,trees*2);
  const stands=meta.structures.filter(site=>site.group==='grandstands');
  for(let index=1;index<groups.groves.length;index+=2){
    const crown=parts[groups.groves[index]];
    assert.ok(!blocksView(stands,crown[0],crown[2],crown[3]*.72),'Tree blocks a grandstand view');
  }
  assert.ok(groups.gravel.length<1730&&groups.barriers.length<1193&&groups.terrain.length<2437,'Surface compaction regressed');
  return {boardCount:boards.length,maximumDistanceError,minimumClearance,trees,cabins:wheel.cabins};
}
