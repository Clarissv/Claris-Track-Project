import fs from 'node:fs';
import assert from 'node:assert/strict';
import {inFootprint,topHeight,overlapVertices,auditJoins} from './lib/surface-audit.mjs';
import {boxCorners,boxBasis} from './lib/geometry.mjs';
import {dot,cross} from './lib/track-geometry.mjs';
import {intersectsDomain} from './lib/domain.mjs';
import {verifyRunoff} from './audit-runoff.mjs';
import {verifyPitBase} from './pit-base.mjs';
import {verifyBuildings} from './audit-buildings.mjs';
import {verifySpawn} from './spawn-height.mjs';
import {verifyBarrierSupport} from './barrier-support.mjs';
import {verifyDetails} from './audit-details.mjs';
import {checkBudget} from './budget.mjs';
const here=new URL(process.env.SUZUKA_LOW_SPAWN==='1'?'./low-spawn/':'./',import.meta.url),plan=JSON.parse(fs.readFileSync(new URL('suzuka-plan.json',here))),{parts,meta,centerline}=plan;
const cells=new Map(),cell=64;for(const index of [...meta.groups.asphalt,...meta.groups.pitLane,...meta.groups.curbs,...meta.groups.terrain,...meta.groups.runoff,...meta.groups.gravel,...(meta.groups.barriers??[]),...(meta.groups.bridgeDeck??[])]){const p=parts[index],corners=boxCorners(p),xs=corners.map(p=>p[0]),zs=corners.map(p=>p[2]);for(let x=Math.floor(Math.min(...xs)/cell);x<=Math.floor(Math.max(...xs)/cell);x++)for(let z=Math.floor(Math.min(...zs)/cell);z<=Math.floor(Math.max(...zs)/cell);z++){const k=`${x}:${z}`;if(!cells.has(k))cells.set(k,[]);cells.get(k).push(index);}}
const road=new Set([...meta.groups.asphalt,...meta.groups.pitLane]),hits=(x,z,y)=>{const result=[];for(const i of cells.get(`${Math.floor(x/cell)}:${Math.floor(z/cell)}`)??[]){const p=parts[i];if(inFootprint(p,[x,z])){const h=topHeight(p,x,z);if(Math.abs(h-y)<10)result.push({index:i,height:h});}}return result;};
let missing=0,maxRoadError=0,maxObstacleRise=0,samples=0,worst=null;
for(let i=0;i<centerline.length-1;i++)for(const d of [-centerline[i][4]+2,0,centerline[i][3]-2]){const p=centerline[i],a=centerline[(i+centerline.length-2)%(centerline.length-1)],b=centerline[(i+1)%(centerline.length-1)],dx=b[0]-a[0],dz=b[2]-a[2],l=Math.hypot(dx,dz),x=p[0]+dz/l*d,z=p[2]-dx/l*d,y=p[1]-(p[6]*(x-p[0])+p[8]*(z-p[2]))/p[7],found=hits(x,z,y),roads=found.filter(h=>road.has(h.index));samples++;if(!roads.length){missing++;if(!worst)worst={i,d,x,z,y};continue;}const nearest=roads.reduce((a,b)=>Math.abs(a.height-y)<Math.abs(b.height-y)?a:b),error=Math.abs(nearest.height-y);maxRoadError=Math.max(maxRoadError,error);const rise=Math.max(...found.map(h=>h.height))-nearest.height;if(rise>maxObstacleRise){maxObstacleRise=rise;worst={i,d,x,z,y,near:nearest,rise};}}
const report={samples,missing,maxRoadErrorStuds:maxRoadError,maxObstacleRiseStuds:maxObstacleRise,worst,bridgeClearanceStuds:meta.bridge.minimumClearanceStuds,roadJoins:auditJoins(plan,meta.roadSegments,true),pitJoins:auditJoins(plan,meta.pitSegments,false)};
const sourceHeights=JSON.parse(fs.readFileSync(new URL(meta.heightProfile?'source/elevation-reference.json':'source/circuit/elevation-reference.json',here))),errors=sourceHeights.records.map(r=>centerline[r.index][1]-meta.groundLift-r.height);
const landmarks=[['afterSnake',400],['degnerApproach',440],['degner',490],['hairpin',579],['200R',712],['spoon',790],['130R',1017],['chicane',1103],['pitEntry',1117]];
report.elevation={source:sourceHeights.method,samples:errors.length,maxAbsoluteErrorStuds:Math.max(...errors.map(Math.abs)),rmsErrorStuds:Math.sqrt(errors.reduce((sum,v)=>sum+v*v,0)/errors.length),landmarks:landmarks.map(([name,row])=>({name,row,sourceHeightStuds:sourceHeights.records[row*8].height,builtHeightStuds:centerline[row*8][1]-meta.groundLift,errorStuds:errors[row*8]}))};
assert.ok(report.elevation.maxAbsoluteErrorStuds<6.5,'Road elevations drift from the GLB');assert.ok(report.elevation.rmsErrorStuds<1.5,'The GLB elevation profile is distorted');
const snakeLevel=report.elevation.landmarks.find(r=>r.name==='afterSnake'),chicaneLevel=report.elevation.landmarks.find(r=>r.name==='chicane'),degnerLevel=report.elevation.landmarks.find(r=>r.name==='degner');
assert.ok(Math.abs((snakeLevel.builtHeightStuds-chicaneLevel.builtHeightStuds)-(snakeLevel.sourceHeightStuds-chicaneLevel.sourceHeightStuds))<3,'After-Snake and chicane relative levels disagree with the GLB');
assert.ok(snakeLevel.builtHeightStuds-degnerLevel.builtHeightStuds>(meta.heightProfile?1:20),'The downhill approach to Degner is lost');
assert.ok(report.roadJoins.maxOverlapStep<.008,'Main ramp overlap has a lip');assert.ok(report.pitJoins.maxOverlapStep<.0062,'Pit ramp overlap has a lip');
let pitMissing=0,pitError=0,pitSamples=0,pitObstacleRise=0,pitWorst;for(let i=0;i<meta.pitPoints.length;i++)for(const d of [-meta.pitPoints[i].wl+1,0,meta.pitPoints[i].wr-1]){const p=meta.pitPoints[i],r=p.right,h=Math.hypot(r[0],r[2]),x=p.pos[0]+r[0]/h*d,z=p.pos[2]+r[2]/h*d,y=p.pos[1]-(p.normal[0]*(x-p.pos[0])+p.normal[2]*(z-p.pos[2]))/p.normal[1],all=hits(x,z,y),found=all.filter(h=>road.has(h.index));pitSamples++;if(!found.length)pitMissing++;else{const error=Math.min(...found.map(h=>Math.abs(h.height-y)));pitError=Math.max(pitError,error);const rise=Math.max(...all.map(h=>h.height))-y;if(rise>pitObstacleRise){pitObstacleRise=rise;pitWorst={i,d,rise,all};}}}report.pit={samples:pitSamples,missing:pitMissing,maxSurfaceErrorStuds:pitError,maxObstacleRiseStuds:pitObstacleRise,worst:pitWorst};
console.log(JSON.stringify(report));fs.writeFileSync(new URL('driving-audit.json',here),JSON.stringify(report,null,2));
assert.equal(missing,0,'Main racing lane has missing road coverage');assert.ok(maxRoadError<.015,'Main surface differs from the intended plane');assert.ok(maxObstacleRise<.02,'A colliding accessory protrudes into the racing lane');assert.ok(meta.bridge.minimumClearanceStuds>14,'Underpass is too low');
assert.equal(pitMissing,0,'Pit lane lacks road coverage');assert.ok(pitError<.015,'Pit surface has a lip');assert.ok(pitObstacleRise<.04,'Pit lane is blocked by a kerb, barrier or terrain');
const continuity={};
for(const [name,runs] of [['kerbs',meta.kerbRuns],['barriers',meta.barrierRuns]]){let checked=0,uncovered=0,brokenJoins=0,firstMissing;
  const pitParts=meta.groups.pitLane.map(i=>parts[i]),opening=(x,z)=>pitParts.some(p=>inFootprint(p,[x,z]));
  for(const run of runs){const selected=run.indices.map(i=>parts[i]),parent=selected.map((_,i)=>i),find=i=>parent[i]===i?i:parent[i]=find(parent[i]);
    for(let j=0;j<selected.length;j++)for(let k=j+1;k<selected.length;k++){const a=selected[j],b=selected[k];if(Math.abs(a[0]-b[0])>a[3]+a[5]+b[3]+b[5]||Math.abs(a[2]-b[2])>a[3]+a[5]+b[3]+b[5])continue;if(overlapVertices(a,b).length)parent[find(j)]=find(k);}
    let openings=0,wasOpening=false;for(let i=run.start;i<=run.end;i++){const p=centerline[i],a=centerline[Math.max(0,i-1)],b=centerline[Math.min(centerline.length-1,i+1)],dx=b[0]-a[0],dz=b[2]-a[2],l=Math.hypot(dx,dz)||1,d=run.side*(name==='kerbs'?23.6:meta.barrierOffsets[run.side][i]),isOpening=opening(p[0]+dz/l*d,p[2]-dx/l*d);if(isOpening&&!wasOpening)openings++;wasOpening=isOpening;}
    const components=new Set(parent.map((_,i)=>find(i))).size;brokenJoins+=Math.max(0,components-1-(name==='kerbs'?openings:0));
    const ids=new Set(run.indices),samples=run.path??centerline.slice(run.start+1,run.end).map((p,k)=>{const i=run.start+1+k,a=centerline[Math.max(0,i-1)],b=centerline[Math.min(centerline.length-1,i+1)],dx=b[0]-a[0],dz=b[2]-a[2],l=Math.hypot(dx,dz),d=run.side*23.6;return [p[0]+dz/l*d,p[1],p[2]-dx/l*d];});
    for(let i=0;i<samples.length;i++){const [x,,z]=samples[i];if(name==='kerbs'&&opening(x,z))continue;checked++;const found=(cells.get(`${Math.floor(x/cell)}:${Math.floor(z/cell)}`)??[]).some(index=>ids.has(index)&&inFootprint(parts[index],[x,z]));if(!found){uncovered++;firstMissing??={i,x,z,run:run.start};}}
  }continuity[name]={checked,uncovered,brokenJoins,firstMissing};}
report.continuity=continuity;fs.writeFileSync(new URL('driving-audit.json',here),JSON.stringify(report,null,2));console.log(JSON.stringify({continuity}));
const kerbReference=JSON.parse(fs.readFileSync(new URL(meta.heightProfile?'source/kerb-reference.json':'source/circuit/kerb-reference.json',import.meta.url))),kerbTrace=new Map(kerbReference.records.map(r=>[`${r.side}:${r.index}`,r.kerb]));let kerbChecked=0,unsupportedKerbs=0;
for(const run of meta.kerbRuns)for(let i=run.start;i<=run.end;i++){kerbChecked++;let supported=false;for(let j=i-8;j<=i+8;j++)if(kerbTrace.get(`${run.side}:${j}`)&&Math.abs(centerline[i][5]-centerline[Math.max(0,Math.min(centerline.length-1,j))][5])<=15){supported=true;break;}if(!supported)unsupportedKerbs++;}
let requiredKerbChecks=0,missingReferenceKerbs=0;const kerbIds=new Set(meta.groups.curbs),pitFootprints=meta.groups.pitLane.map(i=>parts[i]);
for(const r of kerbReference.records.filter(r=>r.kerb)){const i=r.index,p=centerline[i],a=centerline[Math.max(0,i-1)],b=centerline[Math.min(centerline.length-1,i+1)],dx=b[0]-a[0],dz=b[2]-a[2],length=Math.hypot(dx,dz),x=p[0]+r.side*23.6*dz/length,z=p[2]-r.side*23.6*dx/length;if(pitFootprints.some(part=>inFootprint(part,[x,z])))continue;requiredKerbChecks++;if(!(cells.get(`${Math.floor(x/cell)}:${Math.floor(z/cell)}`)??[]).some(index=>kerbIds.has(index)&&inFootprint(parts[index],[x,z])))missingReferenceKerbs++;}
report.kerbPlacement={source:kerbReference.method,checked:kerbChecked,unsupported:unsupportedKerbs,requiredChecks:requiredKerbChecks,missing:missingReferenceKerbs};assert.equal(unsupportedKerbs,0,'A kerb extends beyond its GLB corner trace');assert.equal(missingReferenceKerbs,0,'A referenced kerb is missing');
assert.equal(continuity.kerbs.uncovered,0,'Kerb run skips a tile');assert.equal(continuity.kerbs.brokenJoins,0,'Kerb stripe joins are disconnected');assert.equal(continuity.barriers.uncovered,0,'Barrier run skips a tile');assert.equal(continuity.barriers.brokenJoins,0,'Barrier joins are disconnected');
for(const [start,end] of meta.layoutTidy.mainStraightRanges){const xs=centerline.slice(start,end+1).map(p=>p[0]);assert.ok(Math.max(...xs)-Math.min(...xs)<.001,'Main straight bends');}
const gravelChecks={};
for(const [name,start,end,side] of [['snakeFirst',238,267,1],['snakeSecond',304,333,1],['degner',461,508,1],['hairpinOuter',580,592,-1],['200R',623,730,1],['130R',994,1041,-1]]){
  const runs=meta.apronRuns.filter(r=>r.color===8&&r.side===side&&r.start<=end*8&&r.end>=start*8);let checked=0,missing=0,hidden=0,worst;
  for(const run of runs){const ids=new Set(run.indices);for(const q of run.profile){if(q.index<(start+3)*8||q.index>(end-3)*8)continue;const p=centerline[q.index],a=centerline[q.index-1],b=centerline[q.index+1],dx=b[0]-a[0],dz=b[2]-a[2],l=Math.hypot(dx,dz);for(const t of [.25,.5,.75]){const d=side*(q.inner+(q.outer-q.inner)*t),x=p[0]+dz/l*d,z=p[2]-dx/l*d,candidates=(cells.get(`${Math.floor(x/cell)}:${Math.floor(z/cell)}`)??[]).filter(i=>inFootprint(parts[i],[x,z])),sand=candidates.filter(i=>ids.has(i));checked++;if(!sand.length){missing++;worst??={index:q.index,x,z};continue;}const top=Math.max(...sand.map(i=>topHeight(parts[i],x,z))),cover=candidates.some(i=>(meta.groups.terrain.includes(i)||meta.groups.runoff.includes(i))&&topHeight(parts[i],x,z)>top+.01);if(cover){hidden++;worst??={index:q.index,x,z};}}}}
  gravelChecks[name]={runs:runs.length,checked,missing,hidden,worst};assert.ok(runs.length&&checked>20,`${name} gravel patch is missing`);assert.equal(missing,0,`${name} gravel has gaps`);assert.equal(hidden,0,`${name} gravel is hidden by green tiles`);
}
const angle=(a,b)=>Math.acos(Math.max(-1,Math.min(1,(a[0]*b[0]+a[1]*b[1])/(Math.hypot(...a)*Math.hypot(...b)))))*180/Math.PI;
const entry=meta.pitLayout.entryMainIndex,exit=meta.pitLayout.exitMainIndex,pit=meta.pitPoints,vector=(a,b)=>[b[0]-a[0],b[2]-a[2]],entryTangentError=angle(vector(centerline[entry],centerline[entry+1]),vector(pit[0].pos,pit[1].pos)),exitTangentError=angle(vector(centerline[exit-1],centerline[exit]),vector(pit.at(-2).pos,pit.at(-1).pos));
let maxPitTurn=0;for(let i=1;i<pit.length-1;i++)maxPitTurn=Math.max(maxPitTurn,angle(vector(pit[i-1].pos,pit[i].pos),vector(pit[i].pos,pit[i+1].pos)));
report.gravel=gravelChecks;report.pit.entryTangentErrorDegrees=entryTangentError;report.pit.exitTangentErrorDegrees=exitTangentError;report.pit.maxHeadingChangeDegrees=maxPitTurn;
assert.ok(entry>=1115*8,'Pit branches before the last curve');assert.ok(entryTangentError<.05&&exitTangentError<.05,'Pit branch has a sharp entry or merge');assert.ok(maxPitTurn<1,'Pit lane has a heading kink');
assert.ok(meta.pitLayout.entryBranchMainIndex<1130*8,'Pit split is too close to the main straight');assert.equal(meta.pitLayout.entryBlendEndMainIndex,meta.pitLayout.entryMainIndex+meta.pitLayout.straightStartIndex,'Pit approach does not connect to its straight');
const pitStraightX=meta.pitPoints[meta.pitLayout.straightStartIndex].pos[0],approach=pit.slice(0,meta.pitLayout.entryBlendEndMainIndex-entry+1);let reverseBends=0;
for(let i=1;i<approach.length;i++)if(approach[i].pos[0]<approach[i-1].pos[0]-.0001||approach[i].pos[0]>pitStraightX+.0001)reverseBends++;
assert.equal(reverseBends,0,'Pit approach doubles back before the straight');report.pit.reverseBends=reverseBends;
let previousHeading,extraTurn=0;for(let i=1;i<meta.pitLayout.straightStartIndex;i++){const v=vector(pit[i-1].pos,pit[i+1].pos),heading=Math.atan2(v[0],v[1]);if(previousHeading!==undefined)extraTurn=Math.max(extraTurn,heading-previousHeading);previousHeading=heading;}
report.pit.maxEntryHeadingReversalDegrees=extraTurn*180/Math.PI;assert.equal(meta.pitLayout.entryNativeControls.length,1,'Pit entry has more than one approach curve');assert.ok(extraTurn<.00001,'Pit entry has an extra turn');
assert.equal(pit[0].wr+pit[0].wl,21,'Pit entry width is incorrect');assert.equal(pit.at(-1).wr+pit.at(-1).wl,21,'Pit exit width is incorrect');
for(let i=meta.pitLayout.straightStartIndex;i<=meta.pitLayout.exitStartIndex;i++)assert.equal(pit[i].wr+pit[i].wl,16,'Pit straight width is incorrect');
assert.ok(pit.every(p=>p.wr+p.wl>=16&&p.wr+p.wl<=21),'Pit width taper exceeds the requested widths');
report.pit.widths={entryStuds:21,laneStuds:16,exitStuds:21};
fs.writeFileSync(new URL('driving-audit.json',here),JSON.stringify(report,null,2));console.log(JSON.stringify({gravel:gravelChecks,pitTangents:{entryTangentError,exitTangentError,maxPitTurn},elevation:report.elevation}));
for(const p of parts){assert.equal(p.length,13);assert.ok(p.every(Number.isFinite));assert.ok(p.slice(3,6).every(n=>n>=.001&&n<=2048));const b=boxBasis(p);assert.ok(Math.abs(dot(b.right,b.up))<.002);}
const anchor=meta.placementAnchor.position;assert.ok(!parts.some(p=>intersectsDomain(p,{center:[anchor[0],anchor[2]],halfSize:200,guard:0})),'Starting square is obstructed');
report.runoff=verifyRunoff(plan);report.pitBase=verifyPitBase(plan);fs.writeFileSync(new URL('driving-audit.json',here),JSON.stringify(report,null,2));
checkBudget(plan);
assert.equal(meta.partCount,parts.length);
assert.equal(meta.terrain.totalWithExistingGrass,parts.length+1);
if(!meta.heightProfile){
  report.barrierSupport=verifyBarrierSupport(plan);
  report.buildings=verifyBuildings(plan);
  report.spawn=verifySpawn(plan);
  assert.deepEqual(report.spawn,meta.spawnAudit);
  report.circuitDetails=verifyDetails(plan);
  assert.deepEqual(report.buildings,meta.buildingAudit);
  assert.ok(report.roadJoins.maxPitchChangeDegrees<.58&&report.pitJoins.maxPitchChangeDegrees<.58,'Excessive grade change');
  fs.writeFileSync(new URL('driving-audit.json',here),JSON.stringify(report,null,2));
}
assert.ok(meta.terrain.clearanceAudit.maxProtrusionStuds<=0);console.log('Suzuka geometry, runoff transitions and road coverage checks passed.');
