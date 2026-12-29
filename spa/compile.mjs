import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {boxCorners} from '../red-bull-ring/geometry.mjs';
import {sha} from '../red-bull-ring/reference.mjs';
import {here,read} from './model.mjs';
import {compileTrack} from './compile-track.mjs';
import {crossSections} from './cross-sections.mjs';
import {addRecovery} from './recovery.mjs';
import {addPaddock,addBanks,setDatum} from './terrain.mjs';
import {addArchitecture} from './architecture.mjs';
import {addCircuitDetails} from './circuit-details.mjs';
import {fitBarriers,auditBarriers} from './barriers/generate-reference.mjs';
import {auditCircuit} from './audit.mjs';

function finalize({plan}) {
  const {meta,parts,centerline}=plan;
  meta.groupCounts=Object.fromEntries(Object.entries(meta.groups).map(([key,ids])=>[key,ids.length]));
  meta.partCount=parts.length;
  meta.terrain.totalWithExistingGrass=parts.length+1;
  const roadTiles=[...meta.groups.asphalt,...meta.groups.pitLane,
    ...meta.groups.terrain.filter(i=>[11,12].includes(parts[i][6]))];
  meta.catalogRoles=[{name:'Others75',appearance:'color',partIndices:roadTiles}];
  meta.terrain.nativePavedParts=roadTiles.length-meta.groups.asphalt.length-meta.groups.pitLane.length;
  const widths=centerline.slice(0,-1).map(q=>q[3]+q[4]);
  meta.roadWidth={...meta.roadWidth,minimum:Math.min(...widths),maximum:Math.max(...widths),
    minimumRow:widths.indexOf(Math.min(...widths))/8,maximumRow:widths.indexOf(Math.max(...widths))/8};
  const min=[Infinity,Infinity,Infinity],max=min.map(n=>-n);
  for (const p of parts) for (const q of boxCorners(p)) for (let i=0;i<3;i++) {
    min[i]=Math.min(min[i],q[i]); max[i]=Math.max(max[i],q[i]);
  }
  meta.planBounds={min,max};meta.width=max[0]-min[0];meta.depth=max[2]-min[2];
  meta.partsSha256=sha(JSON.stringify(parts));
}

export function compileSpa() {
  const ref=read('source/spa-reference.json'),survey=read('source/trackside.json');
  const ground=read('source/ground-reference.json'),features=read('source/spa-features.json');
  if (ground.sourceSha256!==ref.sourceSha256 || survey.sections.length!==ref.points.length-1)
    throw Error('Inconsistent GLB extraction');
  const project=compileTrack(ref,features,survey),{plan}=project;
  const sections=crossSections(survey,plan.centerline),widths=addRecovery(project,sections);
  addPaddock(project);
  addBanks(project,ground,widths);
  addArchitecture(project,survey.landmarks);
  addCircuitDetails(project,survey,sections);
  setDatum(project);
  finalize(project);
  const walls=fitBarriers(plan);
  plan.meta.barrierAudit=auditBarriers(plan,walls);
  auditCircuit(plan,walls,sections);
  return plan;
}

if (process.argv[1]===fileURLToPath(import.meta.url)) {
  const plan=compileSpa(),m=plan.meta;
  // Only replace the working build once the complete road and wall pair passes.
  fs.writeFileSync(new URL('spa-plan.json',here),JSON.stringify(plan));
  fs.writeFileSync(new URL('generation-report.json',here),JSON.stringify(m,null,2)+'\n');
  console.log(JSON.stringify({parts:m.partCount,groups:m.groupCounts,width:m.roadWidth,fitted:m.widthAudit,
    total:m.barrierAudit.combinedObjects,pit:m.pitShape,cover:m.coverAudit,spawn:m.spawnAudit,
    driving:m.drivingAudit,car:m.lowClearanceAudit,step:m.shoulderAudit.maxStepStuds},null,2));
}
