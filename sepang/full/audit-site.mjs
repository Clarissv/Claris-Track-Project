import assert from 'node:assert/strict';
import {boxBasis,boxCorners} from '../../red-bull-ring/geometry.mjs';
import {boxesOverlap,volumeAudit} from '../../red-bull-ring/bulk-terrain.mjs';
import {collisionSampler,overlapVertices,topHeight} from '../../red-bull-ring/surface-audit.mjs';
import {KDTree} from '../../red-bull-ring/track-geometry.mjs';
import {select} from '../../spa/audit.mjs';
import {roadFrames} from '../../spa/frames.mjs';
import {station} from '../../spa/strips.mjs';
import {edgeInset} from '../../spa/road-width.mjs';
import {local,world,spawn} from './profile.mjs';

const structures=['pitBuildings','mainStand','outerStands','gantry'];
const driving=['asphalt','pitLane','curbs'];

export function auditSpawn(plan,walls){
  const {meta:m}=plan,{position,roadHeight,spawnSizeStuds,clearanceStuds}=m.placementAnchor;
  const [x,,z]=position;
  assert.deepEqual([x,z],spawn);
  assert.deepEqual(spawnSizeStuds,[80,80]);
  assert.equal(clearanceStuds,4);
  assert.equal(roadHeight,0);
  assert.equal(position[1],0);
  const landing=[x,0,z,88,1,88,1,1,0,0,0,1,0];
  const obstacles=select(plan,[...structures,...driving,'pitPaint']).concat(walls.parts);
  assert(!obstacles.some(p=>overlapVertices(p,landing).length),'Obstructed pit spawn');
  const apron=collisionSampler(select(plan,['terrain']).filter(p=>p[6]===11));
  const surface=collisionSampler(select(plan,['terrain',...driving]));
  const heightAbovePlate=surface(x,z);
  assert(Math.abs(heightAbovePlate)<.001,'Incorrect spawn datum');
  let samples=0,maxStep=0,minHeight=Infinity,maxHeight=-Infinity;
  for(let i=-40;i<=40;i++)for(let j=-40;j<=40;j++){
    const y=surface(x+i,z+j);
    assert(Number.isFinite(y)&&y===apron(x+i,z+j),'Spawn must lie on the open apron');
    if(i>-40)maxStep=Math.max(maxStep,Math.abs(y-surface(x+i-1,z+j)));
    if(j>-40)maxStep=Math.max(maxStep,Math.abs(y-surface(x+i,z+j-1)));
    minHeight=Math.min(minHeight,y);maxHeight=Math.max(maxHeight,y);samples++;
  }
  assert(maxStep<.01);
  return {samples,heightAbovePlate,minHeight,maxHeight,maxStep,spawnSizeStuds,clearanceStuds};
}

export function auditStructures(plan,walls){
  const {meta,parts}=plan,ground=collisionSampler(select(plan,['terrain']));
  const objects={parts:select(plan,structures)};
  const clearance=select(plan,['asphalt','pitLane']).map(p=>{
    const q=[...p];
    for(let i=0;i<3;i++)q[i]+=6*p[10+i];
    q[3]+=10;q[4]+=12;
    return q;
  });
  for(const list of [clearance,walls.parts]){
    const {intersections}=volumeAudit(objects,list);
    assert(!intersections.length,'Obstructed road or barrier '+JSON.stringify(intersections[0]));
  }
  // The two grandstands, connecting seats and umbrella must form one
  // supported structure. Allow separate terraces around the outer hills.
  const clusters={};
  for(const name of structures){
    const remaining=new Set(meta.groups[name]);let count=0;
    for(const first of remaining){
      const queue=[first];remaining.delete(first);count++;
      for(const i of queue)for(const j of remaining)if(boxesOverlap(parts[i],parts[j],-.002)){
        remaining.delete(j);queue.push(j);
      }
      assert(queue.some(i=>boxCorners(parts[i]).some(([x,y,z])=>y<=ground(x,z)+.001)),
        'Unsupported '+name+' at '+first);
    }
    if(name!=='outerStands')assert.equal(count,1,'Disconnected '+name);
    clusters[name]=count;
  }
  const pit=meta.buildings.pit,garages=select(plan,['pitBuildings']);
  assert.equal(pit.bays.length,36);
  const apron=collisionSampler(select(plan,['terrain']).filter(p=>p[6]===11));
  let garageSamples=0,maxFloorError=0;
  for(const bay of pit.bays){
    const [u]=local(bay.front),[x,z]=world(u,44),[nx,ny,nz]=pit.normal;
    const floor=(a,b)=>bay.front[1]-(nx*(a-bay.front[0])+nz*(b-bay.front[2]))/ny;
    const space=[x,floor(x,z)+5.4,z,20,10.6,87,1,...pit.axis,...pit.normal];
    assert(!garages.some(p=>boxesOverlap(p,space)),'Blocked garage approach at '+u);
    for(let d=-10;d<=10;d+=2)for(let v=0;v<=88;v++){
      const [a,b]=world(u+d,v);
      maxFloorError=Math.max(maxFloorError,Math.abs(apron(a,b)-floor(a,b)));garageSamples++;
    }
  }
  assert(maxFloorError<.08,'Missing or uneven garage floor '+maxFloorError);
  return {clusters,headroomStuds:12,lateralMarginStuds:5,garageSamples,maxFloorError,bays:pit.bays.length};
}

export function auditPaint(plan){
  const {meta:m}=plan,ground=collisionSampler(select(plan,['asphalt','pitLane','terrain']));
  const lines=collisionSampler(select(plan,['edgeMarkings','pitMarkings','stripeTips']));
  let samples=0,minimum=Infinity,maximum=-Infinity;
  function probe(x,z,y){
    const lift=y-ground(x,z);
    assert(Number.isFinite(lift),'Gap in stripe '+[x,z]);
    minimum=Math.min(minimum,lift);maximum=Math.max(maximum,lift);samples++;
  }
  for(const [spans,line] of [[m.edgeMarkingSegments,roadFrames(plan)],[m.pitMarkingSegments,m.pitPoints]]){
    for(const {start,end,side} of spans)for(let i=start;i<=end;i++){
      const p=line[i],[x,,z]=station(p,side*((side>0?p.wr:p.wl)-edgeInset));
      probe(x,z,lines(x,z));
    }
  }
  for(const p of select(plan,['gridPaint','pitPaint','startFinish','stripeTips']))probe(p[0],p[2],topHeight(p,p[0],p[2]));
  assert(minimum>.001&&maximum<.15,'Paint height '+[minimum,maximum]);
  return {samples,minimum,maximum};
}

export function auditBarriers(plan,walls){
  const {parts,meta:m}=walls,lanes=select(plan,driving);
  const ground=collisionSampler(select(plan,['terrain']).concat(lanes));
  const {intersections}=volumeAudit({parts:lanes},parts);
  assert(!intersections.length,'Wall enters driving surface '+JSON.stringify(intersections[0]));
  const trees=[roadFrames(plan),plan.meta.pitPoints].map(line=>new KDTree(line.map(p=>[p.pos[0],p.pos[2],Math.max(p.wr,p.wl)])));
  const clearance=[Infinity,Infinity];
  let maxGroundGap=-Infinity,minVisible=Infinity,probes=0,joins=0;
  const worst={};
  for(const i of [...m.groups.walls,...m.groups.railEdges]){
    const p=parts[i],{right,up,back}=boxBasis(p),steps=Math.ceil(p[5]);
    for(let j=0;j<=steps;j++)for(const offset of [-.5,0,.5])for(const face of [-.5,.5]){
      const axis=k=>p[k]+right[k]*p[3]*offset+back[k]*(j/steps-.5)*p[5]+up[k]*p[4]*face;
      const x=axis(0),z=axis(2),h=axis(1)-ground(x,z);
      assert(Number.isFinite(h),'Missing footing at '+i);probes++;
      if(face<0&&h>maxGroundGap){maxGroundGap=h;worst.foot=i;}
      if(face>0&&h<minVisible){minVisible=h;worst.cap=i;}
      if(!offset&&face>0)for(const [k,tree] of trees.entries()){
        const {point,distance}=tree.nearest([x,z]),gap=Math.sqrt(distance)-point[2]-p[3]/2;
        if(gap<clearance[k]){clearance[k]=gap;worst[k?'pit':'road']=i;}
      }
    }
  }
  const inset=p=>p.map((x,k)=>k>=3&&k<=5?x-.05:x);
  for(const {closed,indices} of m.runs)for(let j=0;j<indices.length-(closed?0:1);j++){
    const a=indices[j],b=indices[(j+1)%indices.length];
    assert(boxesOverlap(inset(parts[a]),inset(parts[b]),0),'Open wall joint '+[a,b]);joins++;
  }
  for(const [parent,edge] of m.railPairs)assert(boxesOverlap(parts[parent],parts[edge],0),'Detached rail '+edge);
  const attached=new Set();
  for(const {parent,rail,posts} of m.fenceFrames){
    assert(posts.length>=2);attached.add(rail);
    for(const post of posts){
      assert(boxesOverlap(parts[parent],parts[post],0)&&boxesOverlap(parts[rail],parts[post],0),'Detached post '+post);
      attached.add(post);
    }
  }
  assert.deepEqual(attached,new Set(m.groups.fencing));
  const [minRoadClearanceStuds,minPitClearanceStuds]=clearance;
  const report={combinedObjects:1+plan.parts.length+parts.length,probes,joins,attachedFenceParts:attached.size,
    maxGroundGap,minVisible,minRoadClearanceStuds,minPitClearanceStuds,worst};
  assert(report.combinedObjects<=9499,'Exceeded the object budget');
  assert(maxGroundGap<0&&minVisible>=2.5&&Math.min(...clearance)>=6,'Wall clearance '+JSON.stringify(report));
  return report;
}
