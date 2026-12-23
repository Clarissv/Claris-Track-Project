import assert from 'node:assert/strict';
import {boxBasis} from './lib/geometry.mjs';
import {footprint} from './lib/domain.mjs';
import {clipPolygon,collisionSampler} from './lib/surface-audit.mjs';
import {runoffSampler} from './audit-runoff.mjs';

const at200R=index=>index>=616*8&&index<=755*8;
const atBackstretch=index=>index>=820*8&&index<=950*8;
export const oppositeGrades=(first,second)=>at200R(first)&&atBackstretch(second)||atBackstretch(first)&&at200R(second);

function foundation({parts,meta}){
  const surfaceIds=new Set([...meta.terrain.recoveryPartIndices,...meta.terrain.boundaryWelds.map(span=>span.index)]);
  const ground=collisionSampler(meta.groups.terrain.filter(index=>!surfaceIds.has(index)).map(index=>parts[index]));
  const banks=meta.terrain.recoverySpans.filter(span=>span.kind==='main'&&span.side===1&&
    (at200R((span.start+span.end)/2)||atBackstretch((span.start+span.end)/2)));
  return {ground,banks};
}

function bottomGap(part,ground,bank=false){
  const {right,up,back}=boxBasis(part);
  const across=bank?Math.ceil(part[3]/2):2,along=Math.ceil(part[5]/(bank?1:.5));
  let gap=-Infinity;
  for(let row=0;row<=along;row++)for(let column=0;column<=across;column++){
    const length=(row/along-.5)*part[5],width=(column/across-.5)*part[3];
    const point=axis=>part[axis]+back[axis]*length+right[axis]*width-up[axis]*part[4]/2;
    const height=point(1),floor=ground(point(0),point(2),height);
    assert.ok(Number.isFinite(floor),'Missing ground beneath a barrier or bank');
    gap=Math.max(gap,height-floor);
  }
  return {gap,samples:(across+1)*(along+1)};
}

function seat(part,ground,bank=false){
  for(let pass=0;pass<6;pass++){
    const {gap}=bottomGap(part,ground,bank);
    if(gap<=0)return pass>0;
    const extra=(gap+(bank ? .5 : .04))/part[11];
    for(let axis=0;axis<3;axis++)part[axis]-=part[10+axis]*extra/2;
    part[4]+=extra;
  }
  throw Error('Unable to seat an inclined block on local terrain');
}

function wallGround(plan){
  const sample=runoffSampler(plan);
  return (east,north,height)=>sample(east,north,height)?.height;
}

export function supportBarriers(plan){
  const {ground,banks}=foundation(plan);
  const deepened=banks.filter(span=>seat(plan.parts[span.index],ground,true));
  const sample=wallGround(plan);
  const seated=plan.meta.barrierSpans.filter(span=>seat(plan.parts[span.index],sample));
  plan.meta.terrain.support={deepenedBanks:deepened.length,seatedWalls:seated.length};
  return plan;
}

export function verifyBarrierSupport(plan){
  const {meta,parts}=plan,{ground,banks}=foundation(plan),surface=wallGround(plan);
  const result={walls:0,wallSamples:0,bankSamples:0,maxWallGapStuds:0,maxBankGapStuds:0};
  for(const {index} of meta.barrierSpans){
    const {gap,samples}=bottomGap(parts[index],surface);
    result.walls++;
    result.wallSamples+=samples;
    result.maxWallGapStuds=Math.max(result.maxWallGapStuds,gap);
  }
  for(const {index} of banks){
    const {gap,samples}=bottomGap(parts[index],ground,true);
    result.bankSamples+=samples;
    result.maxBankGapStuds=Math.max(result.maxBankGapStuds,gap);
  }
  const upper=[...banks,...meta.barrierSpans].filter(span=>span.side===1&&at200R((span.start+span.end)/2));
  const lower=[...meta.roadSegments,...meta.barrierSpans].filter(span=>atBackstretch((span.start+span.end)/2));
  const lowerHulls=lower.map(span=>footprint(parts[span.index]));
  assert.ok(upper.length&&lower.length&&banks.length&&result.walls===meta.groups.barriers.length);
  for(const {index} of upper){
    const hull=footprint(parts[index]);
    assert.ok(!lowerHulls.some(other=>clipPolygon(hull,other).length),`200R block ${index} overlaps the backstretch`);
  }
  assert.equal(result.maxWallGapStuds,0,'Unsupported barrier');
  assert.equal(result.maxBankGapStuds,0,'Floating bank beside 200R or backstretch');
  return result;
}
