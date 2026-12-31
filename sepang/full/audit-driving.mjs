import assert from 'node:assert/strict';
import {auditDriving as auditSlabs,auditKerbCoverage,auditPitConnections} from '../../red-bull-ring/audit-driving.mjs';
import {auditLowClearance} from '../../red-bull-ring/clear-start/compact/audit-low-clearance.mjs';
import {clearanceAudit} from '../../red-bull-ring/bulk-terrain.mjs';
import {collisionSampler,topFootprint} from '../../red-bull-ring/surface-audit.mjs';
import {auditPitShape} from '../../spa/audit.mjs';
import {auditRacingWidth} from '../../spa/audit-width.mjs';
import {roadFrames} from '../../spa/frames.mjs';
import {read} from './profile.mjs';

const partsFor=(plan,...groups)=>groups.flatMap(name=>plan.meta.groups[name].map(i=>plan.parts[i]));

// Use the fitted slabs' horizontal right and forward directions. Their
// gradients include the actual pitch and crossfall after packing the boxes.
function grades(parts){
  let maxGrade=0,maxBank=0;
  for(const p of parts){
    const [rx,,rz,nx,ny,nz]=p.slice(7),scale=ny*Math.hypot(rx,rz);
    maxGrade=Math.max(maxGrade,Math.abs((nx*rz-nz*rx)/scale));
    maxBank=Math.max(maxBank,Math.abs((nx*rx+nz*rz)/scale));
  }
  return {maxGrade,maxBank};
}

function pitShape(plan){
  const {pitLayout:m,pitPoints:pit}=plan.meta;
  const a=pit[m.straightStartIndex].pos,b=pit[m.straightEndIndex].pos;
  const straightLengthStuds=Math.hypot(b[0]-a[0],b[2]-a[2]);
  const mergeBeforeTurnOneStuds=plan.centerline[960][5]-plan.centerline[m.exitMainIndex][5];
  const trace=read('../flat/source/sepang-pit-entry.json');
  assert.equal(trace.sourceSha256,plan.meta.sourceSha256);
  // The traced T15 branch feeds into two custom tangent connections. Only
  // the interior of the trace belongs to the requested curved approach.
  const entry=pit.slice(0,m.straightStartIndex);
  const traceErrorStuds=Math.max(...trace.samples.slice(10,206).map(([x,z])=>
    Math.min(...entry.map(({pos})=>Math.hypot(x-pos[0],z-pos[2])))));
  const shape={...auditPitShape(plan),straightLengthStuds,mergeBeforeTurnOneStuds,traceErrorStuds};
  assert(pit.every(p=>p.wl===9&&p.wr===9),'Pit lane must be 18 studs wide');
  assert(m.entryMainIndex>plan.centerline.length*.9&&traceErrorStuds<3,'Pit entry misses the T15 approach');
  assert(mergeBeforeTurnOneStuds>=120,'Pit merge too close to T1');
  assert(Math.abs(straightLengthStuds-1300)<.001&&shape.straightDeviation<1e-6,'Pit straight is misaligned');
  assert(shape.entryRadius>100&&shape.exitRadius>300&&shape.entryDegrees<.2&&shape.exitDegrees<.2,
    'Abrupt pit transition '+JSON.stringify(shape));
  return shape;
}

// Probe 40 studs beyond the main edges and 20 beyond the pit. At each
// gravel or painted runoff, continue across its full fitted footprint
// plus eight studs. Stop at the first solid wall, since the road beyond
// that wall may belong to a different turn at a different elevation.
export function auditShoulders(plan,walls){
  const road=roadFrames(plan),widths={'-1':new Float64Array(road.length).fill(40),1:new Float64Array(road.length).fill(40)};
  for(const {index,side,start,end} of plan.meta.runoffSpans){
    const polygon=topFootprint(plan.parts[index]);
    for(let i=start;i<=end;i++){
      const {pos:[x,,z],right:[rx,,rz],wr,wl}=road[i],edge=side>0?wr:wl;
      for(const [u,v] of polygon)widths[side][i]=Math.max(widths[side][i],side*((u-x)*rx+(v-z)*rz)-edge+8);
    }
  }
  const ground=collisionSampler(partsFor(plan,'asphalt','pitLane','curbs','terrain'));
  const wall=collisionSampler(partsFor(walls,'walls'));
  function sweep(line,isPit){
    const stats={samples:0,missing:0,sampleSpacingStuds:1,maxStepStuds:0,maxDropStuds:0};
    for(let i=0;i<line.length-1;i++)for(const side of [-1,1]){
      const {pos,right,bank,wr,wl}=line[i],edge=side>0?wr:wl;
      const length=Math.hypot(right[0],right[2]),limit=isPit?20:widths[side][i];
      let previous;
      for(let d=0;d<=limit;d+=stats.sampleSpacingStuds){
        const offset=side*(edge+d),x=pos[0]+right[0]*offset/length,z=pos[2]+right[2]*offset/length;
        if(Number.isFinite(wall(x,z)))break;
        const h=ground(x,z);stats.samples++;
        if(!Number.isFinite(h)){stats.missing++;continue;}
        const step=Math.abs(h-(previous??h)),drop=pos[1]+bank*offset-h;
        if(step>stats.maxStepStuds){stats.maxStepStuds=step;stats.worst={index:i,side,d,x,z};}
        if(drop>stats.maxDropStuds){stats.maxDropStuds=drop;stats.worstDrop={index:i,side,d,x,z};}
        previous=h;
      }
    }
    return stats;
  }
  return {shoulderAudit:sweep(road,false),pitShoulderAudit:sweep(plan.meta.pitPoints,true)};
}

export function auditDriving({plan},walls){
  const {meta:m,parts}=plan;
  const shoulders=auditShoulders(plan,walls);
  for(const stats of Object.values(shoulders))assert(stats.samples&&!stats.missing&&
    stats.maxStepStuds<.4&&stats.maxDropStuds<.4,'Recovery surface '+JSON.stringify(stats));
  // Gantries and roofs are checked against the vehicle envelope separately.
  // Keep the original indices for error reports from the surface sampler.
  const floor=new Set(['asphalt','pitLane','curbs','terrain'].flatMap(k=>m.groups[k]));
  assert(!m.nonCollidingPartIndices.some(i=>floor.has(i)),'Noncolliding driving surface');
  const drivingAudit=auditSlabs({parts,centerline:plan.centerline,meta:{...m,
    nonCollidingPartIndices:parts.map((_,i)=>i).filter(i=>!floor.has(i))}});
  assert(!drivingAudit.uncovered&&!drivingAudit.maxLayerRiseStuds&&drivingAudit.maxRoadOverlapStuds<.013,
    'Gap or lip in the driving surface '+JSON.stringify(drivingAudit));
  const terrainClearance=clearanceAudit({parts:partsFor(plan,'asphalt','pitLane')},partsFor(plan,'terrain'),.01,false,true);
  assert(terrainClearance.maxProtrusionStuds<=0,'Terrain projects above asphalt '+JSON.stringify(terrainClearance));
  const gradeAudit={road:grades(partsFor(plan,'asphalt')),pit:grades(partsFor(plan,'pitLane'))};
  assert(gradeAudit.road.maxGrade<.08&&gradeAudit.road.maxBank<.05&&gradeAudit.pit.maxGrade<.025&&gradeAudit.pit.maxBank<.025,
    'Excessive grade or banking '+JSON.stringify(gradeAudit));
  const widthAudit=auditRacingWidth(plan),kerbCoverage=auditKerbCoverage(plan);
  assert(widthAudit.minClearStuds>46&&widthAudit.maxAsphaltStuds<61,'Unexpected fitted road width '+JSON.stringify(widthAudit));
  assert(kerbCoverage.samples&&!kerbCoverage.uncovered&&!kerbCoverage.buriedBodySamples,'Broken kerb '+JSON.stringify(kerbCoverage));
  const shape=pitShape(plan),pitConnections=auditPitConnections(plan);
  for(const joint of Object.values(pitConnections))assert(joint.samples&&!joint.uncovered&&joint.maxSurfaceStepStuds<.001,
    'Pit connection '+JSON.stringify(joint));
  const lowClearanceAudit=auditLowClearance(plan,{stride:1,spacing:.5});
  const wideClearanceAudit=auditLowClearance(plan,{stride:1,spacing:.5,kinds:['main'],offsets:[-12,-9,9,12]});
  for(const car of [lowClearanceAudit,wideClearanceAudit])assert(!car.missing&&car.maxCrestRiseStuds<.08&&car.maxOverhangRiseStuds<.08,
    'Low clearance '+JSON.stringify(car));
  return {drivingAudit,widthAudit,gradeAudit,pitConnections,pitShape:shape,kerbCoverage,terrainClearance,
    lowClearanceAudit,wideClearanceAudit,...shoulders};
}
