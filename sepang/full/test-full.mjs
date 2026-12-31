import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {sha} from '../../red-bull-ring/reference.mjs';
import {validateParts,auditFootprints} from '../../spa/audit.mjs';
import {roadFrames} from '../../spa/frames.mjs';
import {sections} from './sections.mjs';
import {auditDriving} from './audit-driving.mjs';
import {auditBarriers,auditPaint,auditSpawn,auditStructures} from './audit-site.mjs';
import {auditVegetation} from './vegetation.mjs';
import {local} from './profile.mjs';
import {read,text,here,verifyPair} from './prepare-runtime.mjs';
import {stage,bundle,checksum} from './make-package.mjs';
import {loadPlans,previewScene,cameras} from './preview-scene.mjs';

const [plan,walls]=loadPlans(),m=plan.meta,survey=read('source/site.json');
const total=verifyPair(plan,walls);

test('Sepang follows the supplied 2025 survey at full scale and retains elevation',()=>{
  const source=read('../flat/source/sepang-reference.json');
  assert.equal(m.sourceSha256,'2977de6489c96b52a9e808417609a4203883a374b025637d2e9aefc461ecc6bb');
  assert.equal(survey.sourceSha256,m.sourceSha256);
  assert.equal(sha(JSON.stringify(source.centerline)),survey.samplesSha256);
  assert.equal(m.layoutScale,1);
  assert.equal(m.studsPerMetre,source.meta.outputScale*source.meta.alignment.scale);
  assert.equal(plan.centerline.length,survey.sections.length*2+1);
  for(const [i,p] of plan.centerline.entries())for(const k of [0,2])assert.equal(p[k],source.centerline[i*2][k]);
  assert(m.retainedHeightRange[1]-m.retainedHeightRange[0]>58);
  assert(m.gradedSurface.glbRmsStuds<1);
  assert(m.roadWidth.minimum>48&&m.roadWidth.maximum<60);
  assert.deepEqual(m,read('generation-report.json'));
});

test('Both pit mouths, kerbs, road, shoulders and low-car clearances pass on the exported parts',()=>{
  const result=auditDriving({plan},walls);
  for(const [name,report] of Object.entries(result))assert.deepEqual(report,m[name],name);
  assert.equal(m.pitLane.widthStuds,18);
  assert.equal(m.circuitDetails.pitStripeJoins.length,4);
  assert.equal(m.pitShape.straightLengthStuds,1300);
  assert(m.pitShape.mergeBeforeTurnOneStuds>=120);
  assert.deepEqual(auditPaint(plan),m.paintAudit);
  const cover=auditFootprints(plan,sections({road:roadFrames(plan)},survey));
  assert.deepEqual(cover,m.coverAudit);
  assert.equal(cover.missing+cover.grassIntrusions,0);
});

test('The apron is clear, all garages are accessible and both stands join around the tower',()=>{
  const [u,v]=local(m.placementAnchor.position);
  assert(Math.abs(u+284)<.001&&Math.abs(v-60)<.001);
  assert.deepEqual(auditSpawn(plan,walls),m.spawnAudit);
  assert.deepEqual(auditStructures(plan,walls),m.structureAudit);
  assert.equal(m.structureAudit.clusters.mainStand,1);
  assert.equal(m.buildings.main.wings.length,2);
  assert.equal(m.buildings.canopy.bowl.rows,8);
  assert.equal(m.buildings.pit.bays.length,36);
  assert.equal(m.circuitDetails.pitBoxes.length,18);
  for(const meta of [m,walls.meta])assert(!/helipad/i.test(JSON.stringify(meta)));
  assert(!m.palette.some(p=>p.name==='pad'));
});

test('Wall runs, fencing and vegetation stay clear of the circuit within the combined budget',()=>{
  for(const p of [plan,walls])validateParts(p);
  assert(total<=9499);
  const audit={...auditBarriers(plan,walls),vegetation:auditVegetation(plan,walls)};
  assert.deepEqual(audit,walls.meta.audit);
  assert.deepEqual(audit,m.barrierAudit);
  assert.equal(audit.vegetation.objects,280);
  assert.equal(audit.joins,walls.meta.groups.walls.length-2);
});

test('Jakarta stages pin the same build, and the standalone copy contains both verified plans',()=>{
  const base=stage(plan),scenery=stage(walls,base);
  for(const {files,path,version} of [base,scenery]){
    const manifest=read(path+'release-manifest.json');
    assert.equal(manifest.version,version);
    for(const [file,body] of Object.entries(files))assert(text(path+'releases/'+version+'/'+file)===body,'Stale '+file);
    assert(text(path+'loader.lua')===files['loader.lua']);
    assert(text(path+'sepang-builder.lua')===files['sepang-builder.lua']);
  }
  const required=JSON.parse(scenery.files['runtime-plan.json']).meta.requiredBase;
  assert.equal(required.checksum,checksum(plan.parts));
  assert.equal(required.version,base.version);
  assert.equal(m.gameTarget.placeId,14005966837);
  assert(text('build-all.lua')===scenery.files['build-all.lua']);
  const source=bundle(base,scenery);
  assert(!source.includes('HttpGet')&&source.includes('mode ~= "nosave"'));
  const standalone=new URL('../../../Sepang Newest/build-local.lua',here);
  if(fs.existsSync(standalone))assert(fs.readFileSync(standalone,'utf8')===source,'Stale local builder');
});

test('Fourteen preview views use released geometry and a separate spawn marker',()=>{
  const views=cameras(plan),scene=previewScene(plan,walls);
  assert.equal(Object.keys(views).length,14);
  assert(views['Pit spawn'].marker);
  assert.equal(scene.objects,total);
  assert.equal(scene.props,280);
  assert.equal(scene.groups.marker.length,1);
  assert(!m.groups.marker);
  for(const groups of [m.groups,walls.meta.groups])for(const [name,indices] of Object.entries(groups)){
    if(name!=='vegetation')assert.equal(scene.groups[name].length,indices.length);
  }
});
