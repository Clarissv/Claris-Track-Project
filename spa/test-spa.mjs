import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {pitFrame,roadFrames} from './frames.mjs';
import {station} from './strips.mjs';
import {read as load} from './model.mjs';
import {parseTrackCsv} from '../red-bull-ring/track-geometry.mjs';
import {auditPitShape,auditStructures,auditPaint,auditFootprints,auditSpawn,validateParts,select,auditKerbCoverage} from './audit.mjs';
import {auditRacingWidth} from './audit-width.mjs';
import {applyWidths,edgeCandidates,measureWidths,wideningSections,wideningTransitionStuds} from './road-width.mjs';
import {roadProfile} from './road-profile.mjs';
import {collisionSampler,overlapVertices,topFootprint} from '../red-bull-ring/surface-audit.mjs';
import {crossSections} from './cross-sections.mjs';
import {auditBarriers,checksum} from './barriers/generate-reference.mjs';
import {runtimePlan} from './make-package.mjs';
import {sha} from '../red-bull-ring/reference.mjs';
import {auditWoodland} from './woodland.mjs';
import {auditLowClearance} from '../red-bull-ring/clear-start/compact/audit-low-clearance.mjs';
import {volumeAudit} from '../red-bull-ring/bulk-terrain.mjs';
const read=n=>JSON.parse(fs.readFileSync(new URL(n,import.meta.url))),plan=read('spa-plan.json'),barriers=read('barriers/barrier-plan.json'),source=read('source/spa-reference.json');

test('Spa uses the aligned 7 km route without the RBR layout enlargement',()=>{
  assert.equal(plan.meta.layoutScale,1);assert.equal(plan.meta.studsPerMetre,source.studsPerMetre);
  assert(source.alignment.p95<10);assert(source.lapLengthMetres>6990&&source.lapLengthMetres<7020);
  assert.equal(plan.centerline.length,(source.points.length-1)*2+1);
  for(let i=0;i<source.points.length;i+=13)for(const k of [0,2])assert(Math.abs(plan.centerline[i*2][k]-source.points[i].pos[k])<.0001);
  assert(plan.meta.retainedHeightRange[1]-plan.meta.retainedHeightRange[0]>270,'Keep Spa elevation');
  assert.equal(plan.meta.pitLane.widthStuds,18);
});

test('Bruxelles and the run into No Name stay downhill with limited crossfall on the asphalt',()=>{
  const road=roadFrames(plan),asphalt=collisionSampler(select(plan,['asphalt']));
  for (let index=550*8;index<723*8;index++) {
    const point=road[index], next=road[index+1], row=index/8;
    const edgeHeight=offset=>{
      const [east,,north]=station(point,offset);
      return asphalt(east,north);
    };
    const crossfall=Math.abs(edgeHeight(point.wr)-edgeHeight(-point.wl))/(point.wr+point.wl);
    const limit=row>=612 && row<=625 ? .035 : .07;
    assert(crossfall<limit,'Excessive crossfall at row '+row);
    const run=Math.hypot(next.pos[0]-point.pos[0],next.pos[2]-point.pos[2]);
    const descent=(point.pos[1]-next.pos[1])/run;
    assert(descent>0 && descent<(row>=598 && row<635 ? .085 : .105),'Unexpected descent at row '+row);
  }
});

test('pit bends are tangent to Bus Stop and the inside of La Source, with a straight garage section',()=>{
  const {meta:m,centerline}=plan, layout=m.pitLayout, {local}=pitFrame(m),points=m.pitPoints;
  const shape=auditPitShape(plan);
  assert.deepEqual(shape,m.pitShape);
  assert.equal(layout.entryMainIndex,1357.5*8);
  assert.equal(layout.exitMainIndex,100*8);
  assert.equal(points[0].pos[0],centerline[layout.entryMainIndex][0]);
  const exit=points.at(-1).pos,road=centerline[layout.exitMainIndex],next=centerline[layout.exitMainIndex+1];
  const delta=[exit[0]-road[0],exit[2]-road[2]], tangent=[next[0]-road[0],next[2]-road[2]];
  assert(Math.abs(Math.hypot(...delta)-10.5)<1e-6 && delta[0]*tangent[1]-delta[1]*tangent[0]<0);
  assert(shape.entryDegrees<.2 && shape.exitDegrees<.2 && shape.maxTurnDegrees<1);
  assert(shape.entryRadius>60 && shape.exitRadius>60);
  assert(shape.straightDeviation<1e-6 && layout.straightLengthStuds>1200);
  assert(layout.straightStartIndex<layout.buildingStartIndex && layout.buildingEndIndex<layout.straightEndIndex);
  for (const bay of m.buildings.pit.bays) assert(Math.abs(local(bay.front)[1]-m.buildings.pit.front)<1e-6);
  for (const p of points) assert.equal(p.wl+p.wr,18);
  for (const [a,b] of [[0,layout.straightStartIndex],[layout.straightEndIndex,points.length-1]]) {
    let sign;
    for (let i=a+1;i<b;i++) {
      const A=points[i-1].pos,B=points[i].pos,C=points[i+1].pos;
      const turn=(B[0]-A[0])*(C[2]-B[2])-(B[2]-A[2])*(C[0]-B[0]);
      if (Math.abs(turn)<1e-8) continue;
      sign??=Math.sign(turn);assert.equal(Math.sign(turn),sign,'No reverse steering within a pit bend');
    }
    assert(sign);
  }
});

test('the GLB paved aprons include grey Eau Rouge and pale uphill runoff',()=>{
  assert(plan.meta.apronReferences.length>1000);
  const grey=plan.meta.apronReferences.filter(s=>s.part[6]===11),pale=plan.meta.apronReferences.filter(s=>s.part[6]===12);
  assert(grey.some(s=>s.start<200*8&&s.end>145*8));assert(pale.some(s=>s.start>200*8));
  for(const color of [8,11,12])assert(plan.meta.groups.terrain.some(i=>plan.parts[i][6]===color),'Integrated skin retains each apron appearance');
});

test('the racing surface and pit are complete and safe for a low chassis',()=>{
  const m=plan.meta;assert.equal(m.drivingAudit.uncovered,0);assert.equal(m.drivingAudit.maxLayerRiseStuds,0);
  assert(m.drivingAudit.maxRoadOverlapStuds<.025);
  for(const a of Object.values(m.pitConnections)){assert.equal(a.uncovered,0);assert(a.maxSurfaceStepStuds<.001);}
  const car=auditLowClearance(plan,{stride:8});assert.equal(car.missing,0);assert(car.maxCrestRiseStuds<.08);assert(car.maxOverhangRiseStuds<.08);
});

test('grass and runoff have complete recoverable edges and continuous banks',()=>{
  const m=plan.meta;
  for(const a of [m.shoulderAudit,m.runoffTransitionAudit,m.pitShoulderAudit]){assert.equal(a.missing,0);assert(a.maxStepStuds<.4);assert(a.maxDropStuds<.4);}
  assert.equal(m.startDomain,undefined);
  assert.equal(m.spawnApproach,undefined);
  assert.equal(m.terrain.foundationIndices.length,16);
});

test('real barrier paths produce concrete parts clear of all driving solids',()=>{
  assert.equal(barriers.meta.sourceSha256,plan.meta.sourceSha256);
  assert(barriers.parts.length>100);assert(barriers.meta.chains.length>20);
  const {groups,catalogRoles,railPairs,fenceFrames}=barriers.meta;
  assert.equal(catalogRoles[0].name,'Others68');
  assert.deepEqual(catalogRoles[0].partIndices,[...groups.walls,...groups.railEdges,...groups.fencing].sort((a,b)=>a-b));
  for (const [parent,edge] of railPairs) assert.equal(edge,parent+1,'Build rail lips in the same pass');
  for (const {parent,rail,posts} of fenceFrames) {
    assert(rail-parent<=2 && rail>parent);
    assert(posts.every((id,j)=>id===rail+j+1));
  }
  const roads=select(plan,['asphalt','pitLane','curbs']);
  assert.equal(volumeAudit({parts:roads},barriers.parts).intersections.length,0);
  // Also check the rectangular overhangs beyond nominal lane widths.
  const padded=select(plan,['asphalt','pitLane']).map(p=>p.map((v,k)=>k===3||k===5 ? v+12 : v));
  assert.equal(volumeAudit({parts:padded},barriers.parts).intersections.length,0);
  assert(barriers.meta.audit.maxGroundGap<0);assert(barriers.meta.audit.minVisible>=2.5);
  assert.equal(barriers.meta.audit.combinedObjects,plan.parts.length+barriers.parts.length+1);
  assert(barriers.meta.audit.combinedObjects<9500);
});


test('the GLB survey pairs racing stripes, ignoring service lanes and transverse paint',()=>{
  const left=edgeCandidates([
    {role:'paint',lo:4.429,hi:4.5},{role:'paint',lo:4.5,hi:4.695},
    {role:'paint',lo:9.886,hi:10.136},{role:'paint',lo:1,hi:3},
    {role:'asphalt',lo:0,hi:4.695},{role:'kerb',lo:4.695,hi:5.9},
  ]);
  const right=edgeCandidates([{role:'paint',lo:5.065,hi:5.331},{role:'asphalt',lo:0,hi:5.331}]);
  const pair=measureWidths([[left,right]],{...source,points:[source.points[150*4]]});
  assert.deepEqual(pair.edges,[[4.695,5.331]]);
  const survey=read('source/road-edges.json');
  assert.deepEqual(survey.edges[150*4],pair.edges[0]);
  assert.equal(survey.edges[77*4],null,'Discard the oblique cut across La Source');
  assert.equal(survey.edges[300*4],null,'Bridge the service crossing above Raidillon');
  assert.equal(survey.measured,survey.edges.filter(Boolean).length);
  assert(survey.measured>.95*survey.edges.length);
  assert.throws(()=>applyWidths(plan.centerline,source,{...survey,sourceSha256:'wrong'}),/survey/);
  assert.throws(()=>applyWidths(plan.centerline,source,{...survey,edges:survey.edges.map(()=>null)}),/Incomplete/);
});

test('GLB spans widen the road without moving the original route or breaking lap closure',()=>{
  const csv=parseTrackCsv(fs.readFileSync(new URL('source/Spa.csv',import.meta.url),'utf8'));
  const {road,roadWidth}=roadProfile(source);
  assert.equal(plan.centerline.length,8*csv.length+1);
  assert.equal(roadWidth.metresPerWidthStud,.28);
  assert.equal(plan.meta.roadWidth.source,'source/road-edges.json');
  assert.equal(plan.meta.roadWidth.measured,roadWidth.measured);
  for (const [i,row] of csv.entries()) {
    const p=plan.centerline[i*8];
    assert(p[3]+p[4]>(row[2]+row[3])*source.studsPerMetre,'Wider at row '+i);
  }
  for (const [i,p] of road.entries()) {
    const q=plan.centerline[i];
    assert.deepEqual(q,[p.pos[0],p.pos[1]+plan.meta.groundLift,p.pos[2],p.wr,p.wl,p.s,...p.normal]);
    if (i) for (const k of [3,4]) assert(Math.abs(q[k]-plan.centerline[i-1][k])<.2,'Abrupt width change at '+i);
  }
  assert.deepEqual(plan.meta.roadWidth.widening,{transitionStuds:wideningTransitionStuds,sections:wideningSections});
  assert(plan.meta.roadWidth.minimum>=40 && plan.meta.roadWidth.maximum<65);
  for (const [row,width] of [[0,53.8],[84,64],[150,41.8],[200,41.9],[250,44.5],[400,45.6],[904,44.1],[1350,43.9]]) {
    const p=plan.centerline[row*8];
    assert(Math.abs(p[3]+p[4]-width)<.35,'Unexpected asphalt width at row '+row);
  }
  assert.deepEqual(plan.centerline[0].slice(0,5),plan.centerline.at(-1).slice(0,5));
});

test('the fitted road keeps 32 clear studs between stripes, with openings only at the pit',()=>{
  const audit=auditRacingWidth(plan);
  assert.deepEqual(audit,plan.meta.widthAudit);
  assert(audit.samples>40000 && audit.openings>0 && audit.openings<200);
  assert(audit.minClearStuds>=32 && audit.maxAsphaltStuds<=19/.28);
  assert(audit.clearAtRow[150]>=34 && audit.clearAtRow[0]>=52);
  assert(audit.clearAtRow[84]>60 && audit.clearAtRow[400]>38);
  const m=plan.meta,car=m.wideClearanceAudit;
  assert.equal(car.missing,0);assert(car.maxCrestRiseStuds<.08 && car.maxOverhangRiseStuds<.08);
  assert.equal(m.circuitDetails.pitStripeJoins.length,4);
  for (const {main,pit} of m.circuitDetails.pitStripeJoins)
    assert(overlapVertices(plan.parts[main],plan.parts[pit]).length>0);
  const missing=m.edgeMarkingSegments.find(s=>s.side===1 && s.start<150*8 && s.end>=150*8);
  const broken={...plan,meta:{...m,edgeMarkingSegments:m.edgeMarkingSegments.filter(s=>s!==missing)}};
  assert.throws(()=>auditRacingWidth(broken),/Missing right stripe/);
});

test('three 8 by 19 stud reference cars with 1.5-stud gaps fit on the Eau Rouge descent',()=>{
  const road=roadFrames(plan),asphalt=collisionSampler(select(plan,['asphalt']));
  const stripes=select(plan,['edgeMarkings']);
  for (let i=145*8;i<=200*8;i+=4) {
    const p=road[i],middle=(p.wr-p.wl)/2;
    for (const offset of [-9.5,0,9.5]) {
      const [x,y,z]=station(p,middle+offset);
      const car=[x,y,z,8,.1,19,1,...p.right,0,1,0];
      for (const [u,v] of topFootprint(car)) assert(Number.isFinite(asphalt(u,v)),'Off road at '+i/8);
      for (const stripe of stripes) {
        if (Math.hypot(stripe[0]-x,stripe[2]-z)>12+stripe[5]/2) continue;
        assert.equal(overlapVertices(car,stripe).length,0,'Over the line at '+i/8);
      }
    }
  }
});

test('native Others75 covers the whole road, pit, paddock and all paved recovery slabs',()=>{
  const {meta:m,parts}=plan;
  const ids=[...m.groups.asphalt,...m.groups.pitLane,...m.groups.terrain.filter(i=>[11,12].includes(parts[i][6]))];
  assert.deepEqual(m.catalogRoles,[{name:'Others75',appearance:'color',partIndices:ids}]);
  const mapped=new Set(ids);
  assert(m.terrain.nativePavedParts>1000);
  for(const s of m.terrain.edgeSpans) if(['paved','pitApron'].includes(s.kind)) assert(mapped.has(s.index));
  const cover=auditFootprints(plan,crossSections(load('source/trackside.json'),plan.centerline));
  assert.deepEqual(cover,m.coverAudit);assert.equal(cover.grassIntrusions,0);assert.equal(cover.missing,0);
  assert(cover.pavedSamples>600000 && cover.gravelSamples>350000);
  assert(m.terrainClearance.maxProtrusionStuds<0);
});

test('complete kerb bodies, visible markings and no colliding paint across either lane',()=>{
  const m=plan.meta,coverage=auditKerbCoverage(plan),visual=new Set(m.nonCollidingPartIndices);
  assert.deepEqual(coverage,m.kerbCoverage);
  assert.equal(m.kerbRuns.filter(r=>r.edge==='laSource').length,1);
  assert.equal(coverage.uncovered,0);assert.equal(coverage.buriedBodySamples,0);assert(coverage.minBodyRiseStuds>.01);
  for(const key of ['edgeMarkings','pitMarkings','startFinish','gridPaint','pitPaint','carpet']) {
    assert(m.groups[key].length>0 && m.groups[key].every(i=>visual.has(i)));
  }
  for(const i of [...m.groups.asphalt,...m.groups.pitLane,...m.groups.terrain]) assert(!visual.has(i));
  const pavement=collisionSampler(select(plan,['asphalt','pitLane']));
  for (const part of select(plan,['carpet'])) for (const [x,z] of topFootprint(part))
    assert(!Number.isFinite(pavement(x,z)),'Green carpet overlaps a lane');
  assert.deepEqual(auditPaint(plan),m.paintAudit);
});

test('the five wall paths stay grounded, connected and clear of the car and architecture',()=>{
  const audit=auditBarriers(plan,barriers);
  assert.deepEqual(audit,plan.meta.barrierAudit);assert.deepEqual(audit,barriers.meta.audit);
  assert.equal(barriers.meta.runs.filter(r=>r.closed).length,2);
  assert.deepEqual(barriers.meta.runs.map(r=>r.name),['outer','inner','pitDivider','busStop','pitExit']);
  assert(audit.joins>700 && audit.attachedFenceParts>150 && audit.minPitClearanceStuds>=6 && audit.minRoadClearanceStuds>=6);
  assert.equal(audit.drivingSolidIntersections,0);
  assert.deepEqual(barriers.meta.nonCollidingPartIndices,[...barriers.meta.groups.fencing,...barriers.meta.groups.vegetation]);
  assert.deepEqual(auditStructures(plan,barriers),plan.meta.structureAudit);
  const m=plan.meta;
  assert.equal(m.buildings.pit.bays.length,32);assert.equal(m.circuitDetails.pitBoxes.length,16);
  assert.equal(m.circuitDetails.gridPositions,32);assert.equal(m.circuitDetails.gantry.lights,10);
  assert(m.circuitDetails.gantry.spanStuds>m.circuitDetails.gridWidthStuds+30);
  assert(m.circuitDetails.checks>=28 && m.circuitDetails.checks%2===0);
  assert.equal(m.circuitDetails.brakingBoards.length,15);
  assert(m.structureAudit.maximumFloorError<.08);
  assert.equal(m.structureAudit.headroomStuds,12);
});

test('the full random spawn area stays clear beside the garages and starts level with the baseplate',()=>{
  const audit=auditSpawn(plan,barriers);assert.deepEqual(audit,plan.meta.spawnAudit);
  assert.equal(plan.meta.placementAnchor.name,'pit-apron');
  assert.deepEqual(plan.meta.placementAnchor,barriers.meta.placementAnchor);
  assert(audit.samples>6500 && audit.maxStep<.08);
  assert.deepEqual(audit.sizeStuds,[80,80]);
  assert.equal(audit.heightAbovePlate,0);
  assert.equal(plan.meta.placementAnchor.roadHeight,0);
  assert(audit.fromEntry<-60 && audit.fromEntry>-70);
  const blocked={...plan,meta:{...plan.meta,placementAnchor:{...plan.meta.placementAnchor,position:plan.meta.buildings.pit.center}}};
  assert.throws(()=>auditSpawn(blocked,barriers),/spawn/);
  const raised={...plan,meta:{...plan.meta,placementAnchor:{...plan.meta.placementAnchor,roadHeight:7.8}}};
  assert.throws(()=>auditSpawn(raised,barriers),/level with the baseplate/);
  const occupied={...barriers,parts:[...barriers.parts]};
  const [spawnX,,spawnZ]=plan.meta.placementAnchor.position;
  occupied.parts.push([spawnX+38,4,spawnZ+38,2,8,2,1,1,0,0,0,1,0]);
  assert.throws(()=>auditSpawn(plan,occupied),/Obstructed pit spawn/);
});

test('surveyed native groves, shrubs and trees are grounded beyond the wall paths',()=>{
  const {meta,parts}=barriers,ids=meta.groups.vegetation;
  const survey=read('source/woodland.json');
  assert.equal(survey.sourceSha256,plan.meta.sourceSha256);
  assert.equal(survey.centerlineSha256,plan.meta.centerlineSha256);
  assert.equal(survey.cells.length,meta.woodland.cells);
  assert.deepEqual(meta.catalogRoles.slice(1).map(r=>r.name).sort(),['Others102','Others103','Others106','Others107','Others108','Others97','Tree1']);
  assert(meta.woodland.inner>90 && meta.woodland.outer>90 && meta.woodland.counts.Others97>=200);
  assert.equal(ids.length,280);
  assert.deepEqual(auditWoodland(plan,barriers),meta.audit.woodland);
  assert.deepEqual(meta.catalogRoles.flatMap(r=>r.partIndices).sort((a,b)=>a-b),parts.map((_,i)=>i));
  const floating={meta,parts:[...parts]},i=ids[0];
  floating.parts[i]=[...parts[i]];floating.parts[i][1]+=100;
  assert.throws(()=>auditWoodland(plan,floating),/Floating/);
  const crossing={meta,parts:[...parts]};
  crossing.parts[i]=[...plan.centerline[0].slice(0,3),...parts[i].slice(3)];
  assert.throws(()=>auditWoodland(plan,crossing),/enters the circuit/);
});

test('all runtime indices, transforms, release hashes and checkpoint references agree',()=>{
  const m=plan.meta,req=barriers.meta.requiredBase,base=read('release-manifest.json'),wall=read('barriers/release-manifest.json');
  assert.equal(req.checksum,checksum(plan.parts));assert.equal(req.count,plan.parts.length);
  assert.equal(req.version,base.version);assert.equal(wall.requiredBase,base.version);
  assert.equal(wall.combinedObjects,plan.parts.length+barriers.parts.length+1);
  for(const {index,part} of req.references)assert.deepEqual(part,plan.parts[index-1]);
  const both=fs.readFileSync(new URL('build-all.lua',import.meta.url),'utf8');
  for(const [prefix,manifest,data] of [['',base,plan],['barriers/',wall,barriers]]) {
    validateParts(data);
    assert.equal(manifest.partsSha256,sha(JSON.stringify(data.parts)));
    const route=prefix+'releases/'+manifest.version+'/';
    assert(both.includes('/spa/'+route));
    assert.deepEqual(read(route+'runtime-plan.json'),runtimePlan(data));
    for (const file of manifest.files) {
      const body=fs.readFileSync(new URL(prefix+file.path,import.meta.url));
      assert.equal(body.length,file.bytes);
      assert.equal(sha(body),file.sha256);
    }
    for (const name of ['spa-builder.lua','loader.lua']) {
      const code=fs.readFileSync(new URL(prefix+name,import.meta.url),'utf8').replaceAll('\r\n','\n');
      assert.equal(code,fs.readFileSync(new URL(route+name,import.meta.url),'utf8'));
      assert(!code.includes('-- GENERATED_DATA') && !code.includes('__VEGETATION_NAMES__'));
    }
    assert.equal(manifest.partCount,data.parts.length);
  }
  assert.equal(both,fs.readFileSync(new URL('barriers/releases/'+wall.version+'/build-all.lua',import.meta.url),'utf8'));
  assert(both.includes('local TOTAL_OBJECTS = '+wall.combinedObjects));
  for (const r of barriers.meta.catalogRoles.slice(1)) assert(both.includes(r.name+'=true'));
});
