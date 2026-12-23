import assert from 'node:assert/strict';
import {boxCorners,round} from './lib/geometry.mjs';
import {intersectsDomain,footprint} from './lib/domain.mjs';
import {collisionSampler,clipPolygon,topFootprint} from './lib/surface-audit.mjs';

export function alignWithSpawn(plan){
  const {meta,parts,centerline}=plan;
  assert.ok(!meta.spawnApproach,'Spawn position already applied');
  const drop=80,clearance=.25;
  for(const part of parts)part[1]=round(part[1])===part[1]?round(part[1]-drop):part[1]-drop;
  for(const point of centerline)point[1]-=drop;
  for(const point of meta.pitPoints)point.pos[1]-=drop;
  meta.groundLift-=drop;
  meta.planBounds.min[1]-=drop;
  meta.planBounds.max[1]-=drop;
  meta.settings.groundClearance=clearance;
  const [east,,north]=meta.placementAnchor.position;
  const start=east-200-.02,run=93,width=64,station=north+88;
  const grade=.004,scale=Math.hypot(1,grade),thickness=2.1;
  const top=-clearance+.01,offset=thickness/(2*scale);
  const index=parts.length;
  parts.push([round(start-run/2-grade*offset),round(top+run*grade/2-offset),round(station),
    round(run*scale),thickness,width,5,1/scale,-grade/scale,0,grade/scale,1/scale,0]);
  meta.groups.terrain.push(index);
  const edges=[];
  function skirt(left,right,near,far,bottom){
    const height=-clearance-.015;
    const id=parts.length;
    parts.push([round((left+right)/2),round((height+bottom)/2),round((near+far)/2),round(right-left),
      round(height-bottom),round(far-near),5,1,0,0,0,1,0]);
    edges.push(id);
    meta.groups.terrain.push(id);
  }
  const west=east-200,outer=east+200,near=north-200,far=north+200;
  skirt(west-.91,west-.02,near-.04,station-width/2+.01,-6);
  skirt(west-.91,west-.02,station+width/2-.01,far+.04,-6);
  skirt(west-.91,east+114,near-1,near-.02,-5);
  skirt(west-.91,east+114,far+.02,far+3.25,-14);
  skirt(east+113.9,outer+.02,near-44,near-.02,-78);
  skirt(east+113.9,outer+.02,far+.02,far+44,-78);
  skirt(outer+.02,outer+8,near-44,far+44,-78);
  meta.groupCounts.terrain=meta.groups.terrain.length;
  meta.partCount=parts.length;
  meta.spawnApproach={dropStuds:drop,index,edges,run,width,station:round(station),direction:[-1,0]};
  return plan;
}

export function verifySpawn({meta,parts,centerline}){
  const {dropStuds,index,width,run,station}=meta.spawnApproach;
  const {groups,placementAnchor,settings}=meta;
  const [east,,north]=placementAnchor.position,edge=east-200;
  const clearance=settings.groundClearance;
  const domain={center:[east,north],halfSize:200};
  assert.ok(!parts.some(part=>intersectsDomain(part,domain)),'Starting square is obstructed');
  const access=parts[index],polygons=[index,...meta.spawnApproach.edges].map(id=>footprint(parts[id]));
  assert.ok(groups.terrain.includes(index)&&access[6]===5);
  for(const group of ['asphalt','pitLane','barriers','grandstands','pitBuildings','groves']){
    for(const id of groups[group]){
      const poly=footprint(parts[id]);
      assert.ok(!polygons.some(edge=>clipPolygon(edge,poly).length),`Spawn approach obstructed by ${group} ${id}`);
    }
  }
  const surface=collisionSampler(groups.terrain.map(id=>parts[id]));
  let perimeterSamples=0;
  for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]])for(let offset=-200;offset<=200;offset+=.25){
    const height=surface(east+dx*200.05+dz*offset,north+dz*200.05+dx*offset);
    assert.ok(height>=-clearance-.02,`Open edge beside spawn at ${dx}, ${dz}, ${offset}`);
    perimeterSamples++;
  }
  const destination=collisionSampler(groups.terrain.filter(id=>id!==index).map(id=>parts[id]));
  const seam=edge-Math.max(...topFootprint(access).map(point=>point[0]));
  assert.ok(seam>=0&&seam<.03,'Excessive horizontal gap at starting grass');
  let samples=0,maxStep=0,maxStart=0,maxEnd=0,maxSlope=0;
  for(let offset=-width/2;offset<=width/2;offset+=.5){
    const across=station+offset;
    let last=-clearance;
    for(let distance=0;distance<=run;distance+=.25){
      const position=edge-seam-distance;
      const height=surface(position,across);
      assert.ok(Number.isFinite(height),'Spawn approach has a missing surface');
      const step=Math.abs(height-last);
      if(distance===0)maxStart=Math.max(maxStart,step);
      else maxSlope=Math.max(maxSlope,step/.25);
      if(distance===run)maxEnd=Math.max(maxEnd,Math.abs(height-destination(position,across)));
      maxStep=Math.max(maxStep,step);
      last=height;
      samples++;
    }
  }
  assert.ok(maxStart<.02&&maxEnd<.005&&maxStep<.02&&maxSlope<.04,'Spawn approach has a step or abrupt slope');
  const nearest=line=>line.reduce((best,point)=>Math.hypot(point[0]-east,point[2]-north)<Math.hypot(best[0]-east,best[2]-north)?point:best);
  const road=nearest(centerline),pit=nearest(meta.pitPoints.map(point=>point.pos));
  const heightAt=(group,point)=>collisionSampler(group.map(id=>parts[id]))(point[0],point[2])+clearance;
  const roadHeight=heightAt(groups.asphalt,road),pitHeight=heightAt(groups.pitLane,pit);
  assert.ok(roadHeight>0&&roadHeight<6&&pitHeight>0&&pitHeight<8,'Circuit beside spawn is at the wrong height');
  return {dropStuds,roadHeightStuds:roadHeight,pitHeightStuds:pitHeight,
    lowestPavementStuds:Math.min(...groups.asphalt.flatMap(id=>boxCorners(parts[id]).filter((_,corner)=>corner&2).map(point=>point[1])))+clearance,
    widthStuds:width,runStuds:run,perimeterSamples,samples,edgeGapStuds:seam,maxStartStepStuds:maxStart,maxEndStepStuds:maxEnd,maxStepStuds:maxStep,maxSlope};
}
