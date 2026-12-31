import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {boxCorners} from '../../red-bull-ring/geometry.mjs';
import {sha} from '../../red-bull-ring/reference.mjs';
import {validateParts,auditFootprints} from '../../spa/audit.mjs';
import {read,write} from './profile.mjs';
import {compileTrack} from './track.mjs';
import {sections} from './sections.mjs';
import {addLandscape} from './terrain.mjs';
import {addArchitecture} from './architecture.mjs';
import {makeBarriers} from './barriers.mjs';
import {addVegetation,auditVegetation} from './vegetation.mjs';
import {auditDriving} from './audit-driving.mjs';
import {auditBarriers,auditPaint,auditSpawn,auditStructures} from './audit-site.mjs';

function finalize(plan){
  const {parts,meta:m}=plan;
  m.partCount=parts.length;
  m.groupCounts=Object.fromEntries(Object.entries(m.groups).map(([name,ids])=>[name,ids.length]));
  validateParts(plan);
  const min=[Infinity,Infinity,Infinity],max=min.map(n=>-n);
  for(const p of parts)for(const q of boxCorners(p))for(let k=0;k<3;k++){
    min[k]=Math.min(min[k],q[k]);max[k]=Math.max(max[k],q[k]);
  }
  m.planBounds={min,max};m.width=max[0]-min[0];m.depth=max[2]-min[2];
  m.partsSha256=sha(JSON.stringify(parts));
}

export function compileSepang(){
  const site=read('source/site.json'),project=compileTrack(),{plan}=project,{meta:m,parts}=plan;
  assert.equal(site.format,'sepang-site-v1');
  for(const key of ['sourceSha256','centerlineSha256'])assert.equal(site[key],m[key],'Wrong survey '+key);
  assert.equal(site.sections.length*2,project.road.length-1);
  const sides=sections(project,site);
  addLandscape(project,sides,site);
  addArchitecture(project);
  const {asphalt,pitLane,terrain}=m.groups;
  const paved=terrain.filter(i=>[11,12].includes(parts[i][6]));
  m.catalogRoles=[{name:'Others75',appearance:'color',partIndices:[...asphalt,...pitLane,...paved]}];
  m.terrain.nativePavedParts=paved.length;
  m.terrain.totalWithExistingGrass=parts.length+1;
  finalize(plan);
  const walls=makeBarriers(project,sides);
  addVegetation(plan,walls,280);
  finalize(walls);
  m.barrierAudit=walls.meta.audit={...auditBarriers(plan,walls),vegetation:auditVegetation(plan,walls)};
  m.spawnAudit=auditSpawn(plan,walls);
  m.structureAudit=auditStructures(plan,walls);
  m.paintAudit=auditPaint(plan);
  m.coverAudit=auditFootprints(plan,sides);
  assert(!m.coverAudit.missing&&!m.coverAudit.grassIntrusions,'Broken runoff '+JSON.stringify(m.coverAudit));
  Object.assign(m,auditDriving(project,walls));
  return {plan,walls};
}

if(process.argv[1]===fileURLToPath(import.meta.url)){
  // Run both sets of checks before replacing either working plan.
  const {plan,walls}=compileSepang(),m=plan.meta;
  write('sepang-plan.json',JSON.stringify(plan));
  write('barriers/barrier-plan.json',JSON.stringify(walls));
  write('generation-report.json',JSON.stringify(m,null,2)+'\n');
  console.log(JSON.stringify({road:m.groupCounts,scenery:walls.meta.groupCounts,objects:m.barrierAudit.combinedObjects,
    width:m.roadWidth,elevation:m.retainedHeightRange,pit:m.pitShape,spawn:m.spawnAudit,
    samples:m.drivingAudit.samples,maxStep:m.shoulderAudit.maxStepStuds},null,2));
}
