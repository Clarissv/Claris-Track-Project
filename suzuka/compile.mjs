import './compile-tidy.mjs';
import fs from 'node:fs';
import {smoothRunoff} from './smooth-runoff.mjs';
import {boxCorners} from './lib/geometry.mjs';
import {weldRunoff} from './weld-runoff.mjs';
import {verifyRunoff} from './audit-runoff.mjs';
import {addPitBase} from './pit-base.mjs';
import {addSpawnAccess} from './spawn-access.mjs';
import {lowerDatum} from './lower-datum.mjs';
import {addBuildings} from './buildings.mjs';
import {supportBarriers} from './barrier-support.mjs';
import {alignWithSpawn,verifySpawn} from './spawn-height.mjs';
import {verifyBuildings} from './audit-buildings.mjs';
import {addCircuitDetails} from './circuit-details.mjs';
import {checkBudget} from './budget.mjs';
const here=new URL(process.env.SUZUKA_LOW_SPAWN==='1'?'./low-spawn/':'./',import.meta.url);
const surface=smoothRunoff(JSON.parse(fs.readFileSync(new URL('suzuka-plan.json',here))));
const plan=surface.meta.heightProfile?addPitBase(weldRunoff(surface)):weldRunoff(addPitBase(surface));
if(plan.meta.heightProfile)addSpawnAccess(lowerDatum(plan));
else {
  supportBarriers(plan);
  alignWithSpawn(plan);
  addBuildings(plan);
  plan.meta.buildingAudit=verifyBuildings(plan);
  addCircuitDetails(plan);
  plan.meta.spawnAudit=verifySpawn(plan);
}
checkBudget(plan);
const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
for(const part of plan.parts)for(const corner of boxCorners(part))for(let axis=0;axis<3;axis++){
  min[axis]=Math.min(min[axis],corner[axis]);
  max[axis]=Math.max(max[axis],corner[axis]);
}
plan.meta.planBounds={min,max};
plan.meta.width=max[0]-min[0];plan.meta.depth=max[2]-min[2];
plan.meta.terrain.addedParts=plan.meta.groups.terrain.length;plan.meta.terrain.totalWithExistingGrass=plan.parts.length+1;
plan.meta.runoffRecovery.after=verifyRunoff(plan);
fs.writeFileSync(new URL('suzuka-plan.json',here),JSON.stringify(plan));fs.writeFileSync(new URL('generation-report.json',here),JSON.stringify(plan.meta,null,2));const r=plan.meta.runoffRecovery.after;console.log(JSON.stringify({parts:plan.parts.length,roadEdgeDrop:r.maxRoadEdgeDropStuds,boundaryLip:r.maxBoundaryLipStuds,boundaryLips:r.boundaryLips.length,welds:plan.meta.terrain.boundaryWelds.length}));
