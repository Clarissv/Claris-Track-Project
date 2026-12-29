import assert from 'node:assert/strict';
import {boxBasis,boxCorners} from '../red-bull-ring/geometry.mjs';
import {dot} from '../red-bull-ring/track-geometry.mjs';
import {boxesOverlap,volumeAudit,clearanceAudit} from '../red-bull-ring/bulk-terrain.mjs';
import {collisionSampler,topHeight,overlapVertices} from '../red-bull-ring/surface-audit.mjs';
import {auditDriving,auditKerbCoverage as auditRuns,auditPitConnections} from '../red-bull-ring/audit-driving.mjs';
import {auditLowClearance} from '../red-bull-ring/clear-start/compact/audit-low-clearance.mjs';
import {auditShoulders,auditPitShoulders} from '../red-bull-ring/clear-start/compact/audit-shoulders.mjs';
import {auditIntegratedAprons} from './integrated-aprons.mjs';
import {pitFrame,roadFrames} from './frames.mjs';
import {station} from './strips.mjs';
import {edgeInset,metresPerWidthStud} from './road-width.mjs';
import {auditRacingWidth} from './audit-width.mjs';
import {laSourceEdge} from './la-source.mjs';

export const structureGroups=['pitBuildings','mainStand','raidillonStand','gantry','distanceBoards'];
export const drivingGroups=['asphalt','pitLane','curbs'];
export const select=(plan,groups)=>groups.flatMap(k=>plan.meta.groups[k].map(i=>plan.parts[i]));

export function validateParts({parts,meta}) {
  const indices=Object.values(meta.groups).flat().sort((a,b)=>a-b);
  assert.equal(indices.length,parts.length,'Ungrouped parts');
  assert(indices.every((v,i)=>v===i),'Each part must belong to exactly one group');
  assert.equal(meta.partCount,parts.length);
  const checkIndices=ids=>{
    assert.equal(new Set(ids).size,ids.length,'Duplicate part assignment');
    assert(ids.every(i=>Number.isInteger(i)&&i>=0&&i<parts.length));
  };
  checkIndices(meta.nonCollidingPartIndices);
  checkIndices(meta.catalogRoles.flatMap(r=>r.partIndices));
  for (const [i,p] of parts.entries()) {
    const {right,up}=boxBasis(p);
    assert(p.length===13 && p.every(Number.isFinite),'Non-finite part '+i);
    assert(p.slice(3,6).every(x=>x>=.001 && x<=2048),'Dimensions outside build limits '+i);
    assert(Number.isInteger(p[6]) && meta.palette[p[6]-1],'Invalid palette '+i);
    assert(Math.abs(Math.hypot(...right)-1)<.00002 && Math.abs(Math.hypot(...up)-1)<.00002 &&
      Math.abs(dot(right,up))<.00002 && up[1]>0,'Invalid rotation '+i);
  }
}

// Use the actual rectangular tops, at the final vertical datum, to check
// that overlapping grass never covers pavement or gravel on the bends.
export function auditFootprints(plan,sections) {
  const {meta,parts}=plan,line=roadFrames(plan),terrain=meta.groups.terrain;
  const sampler=colors=>collisionSampler(terrain.filter(i=>colors.includes(parts[i][6])).map(i=>parts[i]));
  const grass=sampler([5,6,7]), asphalt=collisionSampler(select(plan,['asphalt','pitLane']));
  const paved=sampler([11,12]),sand=sampler([8]);
  const counts={pavedSamples:0,gravelSamples:0,missing:0,grassIntrusions:0,minimumCover:Infinity};
  for (const side of [-1,1]) for (let i=0; i<line.length-1; i++) {
    const p=line[i],s=sections[side][i],edge=side<0?p.wl:p.wr;
    const trace=(start,end,gravel)=>{
      for (let d=start; d<end; d+=.5) {
        const [x,,z]=station(p,side*d);
        const h=Math.max(asphalt(x,z),paved(x,z),gravel?sand(x,z):-Infinity);
        const separation=h-grass(x,z);
        if (!Number.isFinite(h)) counts.missing++;
        if (separation<=.001) counts.grassIntrusions++;
        counts.minimumCover=Math.min(counts.minimumCover,separation);
        if (gravel) counts.gravelSamples++; else counts.pavedSamples++;
      }
    };
    trace(edge+.35,s.paved-.35,false);
    trace(s.inner+.35,s.outer-.35,true);
  }
  return counts;
}

export function auditSpawn(plan,walls) {
  const {meta}=plan, {position:[x,,z],roadHeight}=meta.placementAnchor;
  const {local,world,forward}=pitFrame(meta), [u,v]=local([x,0,z]);
  const building=meta.buildings.pit, fromEntry=u-(building.station-building.mainLength/2);
  const laneGap=-v-meta.pitLane.widthStuds/2, facadeGap=v-building.front;
  assert(fromEntry>0 && fromEntry<12 && laneGap>12 && facadeGap>12,'Spawn must be beside the entry end of the garages');
  // Check every storey, including the overhanging race control roof. The
  // standing area must be open to the sky and outside both driving lanes.
  const landing=[x,roadHeight,z,20,1,16,1,...forward,0,1,0];
  const obstacles=[...select(plan,[...structureGroups,...drivingGroups,'pitPaint']),...walls.parts];
  assert(!obstacles.some(p=>overlapVertices(p,landing).length),'Obstructed pit spawn');
  const terrain=select(plan,['terrain']), lanes=select(plan,['asphalt','pitLane']);
  const pavement=terrain.filter(p=>[11,12].includes(p[6]));
  const top=collisionSampler([...terrain,...lanes]), paved=collisionSampler([...pavement,...lanes]);
  assert(Math.abs(paved(x,z)-roadHeight)<.001,'Standing height disagrees with apron');
  let maxStep=0,samples=0;
  for (let a=-10;a<=10;a+=.5) {
    let prior;
    for (let b=v-8;b<=0;b+=.25) {
      const q=world(u+a,b), h=paved(...q);
      assert(Number.isFinite(h) && Math.abs(h-top(...q))<.001,'Spawn needs continuous open pavement to the pit');
      if (prior!=null) maxStep=Math.max(maxStep,Math.abs(h-prior));
      prior=h;samples++;
    }
  }
  const grass=-meta.settings.groundClearance, plate=[x,grass-.5,z,400,1,400,5,1,0,0,0,1,0];
  let minPavementCover=Infinity,minTerrainCover=Infinity;
  for (const part of [...lanes,...pavement]) for (const [a,b] of overlapVertices(plate,part))
    minPavementCover=Math.min(minPavementCover,topHeight(part,a,b)-grass);
  for (let i=-200;i<=200;i++) for (let j=-200;j<=200;j++)
    minTerrainCover=Math.min(minTerrainCover,top(x+i,z+j)-grass);
  assert(minPavementCover>.25 && minTerrainCover>.1,'Grass plate protrudes through the circuit');
  assert(maxStep<.12,'Step between spawn and pit');
  return {fromEntry,laneGap,facadeGap,heightAbovePlate:roadHeight-grass,minPavementCover,minTerrainCover,samples,maxStep};
}

export function auditKerbCoverage(plan) {
  // Probe the actual tangent curve for the inside kerb only. The outer
  // kerb at the same stations still follows the original CSV normals.
  const {start,end,line}=laSourceEdge(roadFrames(plan));
  const offset=plan.centerline.length-start;
  const centerline=plan.centerline.concat(line.slice(start,end+1).map(p=>[...p.pos,0,0,p.s,...p.normal]));
  const kerbRuns=plan.meta.kerbRuns.map(r=>r.edge==='laSource' ? {...r,start:start+offset,end:end+offset} : r);
  const result=auditRuns({...plan,centerline,meta:{...plan.meta,kerbRuns}});
  for (const key of ['worst','worstBody']) if (result[key]?.index>=plan.centerline.length) result[key].index-=offset;
  return result;
}

export function auditPaint(plan) {
  const {meta:m,parts}=plan,road=roadFrames(plan);
  const inside=laSourceEdge(road);
  const surface=collisionSampler(select(plan,['asphalt','pitLane','terrain']));
  const lines=collisionSampler(select(plan,['edgeMarkings','pitMarkings']));
  let samples=0,minimum=Infinity,maximum=-Infinity;
  function record(value) {
    assert(Number.isFinite(value),'Gap in painted stripe');
    minimum=Math.min(minimum,value);maximum=Math.max(maximum,value);samples++;
  }
  for (const [spans,line] of [[m.edgeMarkingSegments,road],[m.pitMarkingSegments,m.pitPoints]]) {
    for (const {start,end,side} of spans) for (let i=start;i<=end;i++) {
      const p=side<0 && line===road ? inside.line[i] ?? line[i] : line[i];
      const [x,,z]=station(p,side*((side>0?p.wr:p.wl)-edgeInset));
      record(lines(x,z)-surface(x,z));
    }
  }
  for (const p of select(plan,['gridPaint','pitPaint','carpet','startFinish'])) {
    record(topHeight(p,p[0],p[2])-surface(p[0],p[2]));
  }
  return {samples,minimum,maximum};
}

export function auditPitShape({meta,centerline}) {
  const {pitPoints:pts,pitLayout:m}=meta,{local}=pitFrame(meta);
  let deviation=0,entryRadius=Infinity,exitRadius=Infinity,maxTurn=0;
  const vector=(a,b)=>[b[0]-a[0],b[2]-a[2]];
  const turn=(u,v)=>Math.abs(Math.atan2(u[0]*v[1]-u[1]*v[0],dot(u,v)));
  for (let i=1;i<pts.length-1;i++) {
    const a=pts[i-1].pos,b=pts[i].pos,c=pts[i+1].pos;
    const u=vector(a,b),v=vector(b,c),angle=turn(u,v);
    maxTurn=Math.max(maxTurn,angle);
    const r=(Math.hypot(...u)+Math.hypot(...v))/(2*Math.max(angle,1e-12));
    if (i<=m.straightStartIndex) entryRadius=Math.min(entryRadius,r);
    if (i>=m.straightEndIndex) exitRadius=Math.min(exitRadius,r);
    if (i>=m.straightStartIndex&&i<=m.straightEndIndex) deviation=Math.max(deviation,Math.abs(local(b)[1]));
  }
  const mismatch=(i,u)=>turn(vector(centerline[i-1],centerline[i+1]),u)*180/Math.PI;
  return {entryRadius,exitRadius,maxTurnDegrees:maxTurn*180/Math.PI,straightDeviation:deviation,
    entryDegrees:mismatch(m.entryMainIndex,vector(pts[0].pos,pts[1].pos)),
    exitDegrees:mismatch(m.exitMainIndex,vector(pts.at(-2).pos,pts.at(-1).pos))};
}

// Occupied overhead structures are distinct from the ground. Probe the
// entire swept car volume against them and verify the bases independently.
export function auditStructures(plan,walls) {
  const {meta,parts}=plan,ground=collisionSampler(select(plan,['terrain'])),structures=select(plan,structureGroups);
  const envelopes=select(plan,['asphalt','pitLane']).map(p=>{
    const v=[...p];
    for (let i=0;i<3;i++) v[i]+=6*p[i+10];
    v[3]+=10;v[4]+=12;
    return v;
  });
  const hits=volumeAudit({parts:structures},envelopes).intersections;
  assert.equal(hits.length,0,'Obstruction of road or pit headroom '+JSON.stringify(hits[0]));
  assert.equal(volumeAudit({parts:structures},walls.parts).intersections.length,0,'A barrier enters a structure');
  const clusters={};
  for (const name of structureGroups) {
    const todo=new Set(meta.groups[name]); let count=0;
    for (const id of todo) {
      const group=[id];todo.delete(id);
      for (const i of group) for (const j of todo) if (boxesOverlap(parts[i],parts[j],-.002)) { group.push(j);todo.delete(j); }
      const grounded=group.some(i=>boxCorners(parts[i]).some(([x,y,z])=>y<=ground(x,z)+.001));
      assert(grounded,'Floating '+name+' component at part '+id);
      count++;
    }
    assert.equal(count,name==='distanceBoards'?meta.circuitDetails.brakingBoards.length:1,'Detached detail in '+name);
    clusters[name]=count;
  }
  const garage=meta.buildings.pit,{local,world}=pitFrame(meta),floor=collisionSampler(meta.groups.terrain.filter(i=>parts[i][6]===11).map(i=>parts[i]));
  let samples=0,maximumFloorError=0;
  for (const bay of garage.bays) {
    const [u,v]=local(bay.front),[x,z]=world(u,v-21);
    const space=[x,bay.front[1]+5.38,z,20,10.6,46,1,...garage.axis,...garage.normal];
    for (const i of meta.groups.pitBuildings) assert(!boxesOverlap(parts[i],space),'Garage obstructed by part '+i);
    for (let across=-10;across<=10;across+=2) for (let depth=-29;depth<=45;depth++) {
      const [a,b]=world(u+across,v-depth);
      const y=bay.front[1]-(garage.normal[0]*(a-bay.front[0])+garage.normal[2]*(b-bay.front[2]))/garage.normal[1];
      maximumFloorError=Math.max(maximumFloorError,Math.abs(y-floor(a,b)));samples++;
    }
  }
  assert(maximumFloorError<.08,'Garage floor needs a paved foundation '+maximumFloorError);
  return {clusters,headroomStuds:12,lateralMarginStuds:5,intersections:hits.length,garageSamples:samples,
    maximumFloorError,garageClearanceStuds:[20,10.6,46]};
}

export function auditCircuit(plan,walls,sections) {
  const {meta:m}=plan;
  validateParts(plan);
  validateParts(walls);
  m.structureAudit=auditStructures(plan,walls);
  m.terrainClearance=clearanceAudit({parts:select(plan,['asphalt','pitLane'])},select(plan,['terrain']),.01,false,true);
  assert(m.terrainClearance.maxProtrusionStuds<=0,'Terrain projects above the road');
  // The top of a roof is not a recovery step. Slice at the end of the
  // continuous floor layer after the independent 3D clearance checks above.
  const ground={...plan,parts:plan.parts.slice(0,m.groups.terrain.at(-1)+1)};
  m.drivingAudit=auditDriving(ground);
  m.widthAudit=auditRacingWidth(plan);
  assert(m.widthAudit.minClearStuds>=32 && m.widthAudit.maxAsphaltStuds<=19/metresPerWidthStud,
    'Fitted Spa road width out of range '+JSON.stringify(m.widthAudit));
  m.kerbCoverage=auditKerbCoverage(plan);
  m.pitConnections=auditPitConnections(plan);
  m.pitShape=auditPitShape(plan);
  m.lowClearanceAudit=auditLowClearance(plan,{stride:1,spacing:.5});
  m.wideClearanceAudit=auditLowClearance(plan,{stride:1,spacing:.5,kinds:['main'],offsets:[-12,-9,9,12]});
  m.shoulderAudit=auditShoulders(ground);
  m.pitShoulderAudit=auditPitShoulders(ground);
  m.runoffTransitionAudit=auditIntegratedAprons(ground);
  m.coverAudit=auditFootprints(plan,sections);
  m.spawnAudit=auditSpawn(plan,walls);
  m.paintAudit=auditPaint(plan);
  assert(m.paintAudit.minimum>.001 && m.paintAudit.maximum<.15,JSON.stringify(m.paintAudit));
  assert(!m.drivingAudit.uncovered && !m.drivingAudit.maxLayerRiseStuds && m.drivingAudit.maxRoadOverlapStuds<.013);
  assert(!m.kerbCoverage.uncovered && !m.kerbCoverage.buriedBodySamples);
  assert(m.pitShape.entryRadius>60 && m.pitShape.exitRadius>60 && m.pitShape.straightDeviation<1e-6);
  assert(m.pitShape.entryDegrees<.2 && m.pitShape.exitDegrees<.2);
  for (const a of Object.values(m.pitConnections)) assert(!a.uncovered && a.maxSurfaceStepStuds<.001);
  for (const car of [m.lowClearanceAudit,m.wideClearanceAudit])
    assert(!car.missing && car.maxCrestRiseStuds<.08 && car.maxOverhangRiseStuds<.08,JSON.stringify(car));
  for (const a of [m.shoulderAudit,m.runoffTransitionAudit,m.pitShoulderAudit]) {
    assert(!a.missing && a.maxStepStuds<.4 && a.maxDropStuds<.4,JSON.stringify(a));
  }
  assert(!m.coverAudit.missing && !m.coverAudit.grassIntrusions,JSON.stringify(m.coverAudit));
}
