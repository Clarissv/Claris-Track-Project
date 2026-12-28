import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {pitFrame} from './frames.mjs';
import {read as load} from './model.mjs';
import {parseTrackCsv} from '../red-bull-ring/track-geometry.mjs';
import {auditPitShape,auditStructures,auditPaint,auditFootprints,auditSpawn,validateParts,select} from './audit.mjs';
import {crossSections} from './cross-sections.mjs';
import {auditBarriers,checksum} from './barriers/generate-reference.mjs';
import {auditKerbCoverage} from '../red-bull-ring/audit-driving.mjs';
import {runtimePlan} from './make-package.mjs';
import {sha} from '../red-bull-ring/reference.mjs';
import {intersectsDomain} from '../red-bull-ring/clear-start/domain.mjs';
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

test('grass and runoff have complete recoverable edges and an empty starting square',()=>{
  const m=plan.meta;
  for(const a of [m.shoulderAudit,m.runoffTransitionAudit,m.pitShoulderAudit]){assert.equal(a.missing,0);assert(a.maxStepStuds<.4);assert(a.maxDropStuds<.4);}
  assert.equal(m.startDomain.halfSize,200);
  for(const p of [...plan.parts,...barriers.parts])assert(!intersectsDomain(p,{...m.startDomain,guard:0}));
});

test('real barrier paths produce concrete parts clear of all driving solids',()=>{
  assert.equal(barriers.meta.sourceSha256,plan.meta.sourceSha256);
  assert(barriers.parts.length>100);assert(barriers.meta.chains.length>20);
  assert(barriers.meta.catalogRoles.every(r=>r.name==='Others68'));
  const roads=select(plan,['asphalt','pitLane','curbs']);
  assert.equal(volumeAudit({parts:roads},barriers.parts).intersections.length,0);
  assert(barriers.meta.audit.maxGroundGap<0);assert(barriers.meta.audit.minVisible>=2.5);
  assert.equal(barriers.meta.audit.combinedObjects,plan.parts.length+barriers.parts.length+1);
  assert(barriers.meta.audit.combinedObjects<9500);
});


test('both asphalt widths match all original CSV rows in the aligned coordinate frame',()=>{
  const csv=parseTrackCsv(fs.readFileSync(new URL('source/Spa.csv',import.meta.url),'utf8'));
  assert.equal(plan.centerline.length,8*csv.length+1);
  for (const [i,row] of csv.entries()) {
    const p=plan.centerline[i*8],s=source.studsPerMetre;
    const widths=source.alignment.reflection===1 ? row.slice(2) : row.slice(2).reverse();
    assert(Math.abs(widths[0]*s-p[3])<1e-7 && Math.abs(widths[1]*s-p[4])<1e-7,'Width at row '+i);
  }
  assert.deepEqual(plan.centerline[0].slice(0,5),plan.centerline.at(-1).slice(0,5));
  assert(plan.meta.roadWidth.minimum>21 && plan.meta.roadWidth.minimum<22);
  assert(plan.meta.roadWidth.maximum>44 && plan.meta.roadWidth.maximum<45);
});

test('native Others75 covers the whole road, pit, paddock and all paved recovery slabs',()=>{
  const {meta:m,parts}=plan;
  const ids=[...m.groups.asphalt,...m.groups.pitLane,...m.groups.terrain.filter(i=>[11,12].includes(parts[i][6]))];
  assert.deepEqual(m.catalogRoles,[{name:'Others75',appearance:'color',partIndices:ids}]);
  const mapped=new Set(ids);
  assert(m.terrain.nativePavedParts>1000);
  for(const s of m.terrain.edgeSpans) if(['paved','pitApron'].includes(s.kind)) assert(mapped.has(s.index));
  assert.deepEqual(barriers.meta.catalogRoles[0].partIndices,barriers.parts.map((_,i)=>i));
  assert(!Object.keys(m.groups).some(name=>/tree|grove/i.test(name)));
  const cover=auditFootprints(plan,crossSections(load('source/trackside.json')));
  assert.deepEqual(cover,m.coverAudit);assert.equal(cover.grassIntrusions,0);assert.equal(cover.missing,0);
  assert(cover.pavedSamples>600000 && cover.gravelSamples>350000);
  assert(m.terrainClearance.maxProtrusionStuds<0);
});

test('complete kerb bodies, visible markings and no colliding paint across either lane',()=>{
  const m=plan.meta,coverage=auditKerbCoverage(plan),visual=new Set(m.nonCollidingPartIndices);
  assert.equal(coverage.uncovered,0);assert.equal(coverage.buriedBodySamples,0);assert(coverage.minBodyRiseStuds>.01);
  for(const key of ['edgeMarkings','pitMarkings','startFinish','gridPaint','pitPaint','carpet']) {
    assert(m.groups[key].length>0 && m.groups[key].every(i=>visual.has(i)));
  }
  for(const i of [...m.groups.asphalt,...m.groups.pitLane,...m.groups.terrain]) assert(!visual.has(i));
  assert.deepEqual(auditPaint(plan),m.paintAudit);
});

test('the five wall paths stay grounded, connected and clear of the car and architecture',()=>{
  const audit=auditBarriers(plan,barriers);
  assert.deepEqual(audit,plan.meta.barrierAudit);assert.deepEqual(audit,barriers.meta.audit);
  assert.equal(barriers.meta.runs.filter(r=>r.closed).length,2);
  assert.deepEqual(barriers.meta.runs.map(r=>r.name),['outer','inner','pitDivider','busStop','pitExit']);
  assert(audit.joins>700 && audit.attachedFenceParts>150 && audit.minPitClearanceStuds>=6);
  assert.equal(audit.drivingSolidIntersections,0);
  assert.equal(barriers.meta.nonCollidingPartIndices.length,audit.attachedFenceParts);
  assert.deepEqual(auditStructures(plan,barriers),plan.meta.structureAudit);
  const m=plan.meta;
  assert.equal(m.buildings.pit.bays.length,32);assert.equal(m.circuitDetails.pitBoxes.length,16);
  assert.equal(m.circuitDetails.gridPositions,32);assert.equal(m.circuitDetails.gantry.lights,10);
  assert.equal(m.circuitDetails.brakingBoards.length,15);
  assert(m.structureAudit.maximumFloorError<.08);
  assert.equal(m.structureAudit.headroomStuds,12);
});

test('starting plate has an unobstructed level perimeter and a continuous grass approach',()=>{
  const audit=auditSpawn(plan);assert.deepEqual(audit,plan.meta.spawnAudit);
  assert(audit.maxRim<.05 && audit.maxStep<.12 && audit.missing===0);
  assert.equal(plan.meta.spawnApproach.width,64);
});

test('all runtime indices, transforms, release hashes and checkpoint references agree',()=>{
  const m=plan.meta,req=barriers.meta.requiredBase,base=read('release-manifest.json'),wall=read('barriers/release-manifest.json');
  assert.equal(req.checksum,checksum(plan.parts));assert.equal(req.count,plan.parts.length);
  assert.equal(req.version,base.version);assert.equal(wall.requiredBase,base.version);
  assert.equal(wall.combinedObjects,plan.parts.length+barriers.parts.length+1);
  for(const {index,part} of req.references)assert.deepEqual(part,plan.parts[index-1]);
  const both=fs.readFileSync(new URL('build-all.lua',import.meta.url),'utf8');
  for(const [prefix,manifest,data] of [['',base,plan],['barriers/',wall,barriers]]) {
    validateParts(data,m.startDomain);
    assert.equal(manifest.partsSha256,sha(JSON.stringify(data.parts)));
    const route=prefix+'releases/'+manifest.version+'/';
    assert(both.includes('/spa/'+route));
    assert.deepEqual(read(route+'runtime-plan.json'),runtimePlan(data));
    assert.equal(manifest.partCount,data.parts.length);
  }
});
