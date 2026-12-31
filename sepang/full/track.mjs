import assert from 'node:assert/strict';
import {adaptiveSegments} from '../../red-bull-ring/geometry.mjs';
import {sub,add,mul} from '../../red-bull-ring/track-geometry.mjs';
import {refineRoad} from '../../red-bull-ring/road-geometry.mjs';
import {auditJoins,collisionSampler} from '../../red-bull-ring/surface-audit.mjs';
import {fitKerbsToLane} from '../../red-bull-ring/track-tidy.mjs';
import {addContinuousKerbs} from '../../spa/kerbs.mjs';
import {station,stripSpans,fittedBox,chordBox} from '../../spa/strips.mjs';
import {edgeInset,stripeWidth,stripeTolerance} from '../../spa/road-width.mjs';
import {drivingProfile,local,spawn,read} from './profile.mjs';
import {pitRoute} from './pit.mjs';

const palette=[
  ['asphalt',[66,67,69],'Concrete'],['dark',[35,38,43]],['concrete',[157,161,157],'Concrete'],
  ['white',[245,244,233]],['grass',[90,131,65],'Grass'],['grass-light',[100,141,73],'Grass'],
  ['bank',[78,117,57],'Grass'],['gravel',[210,183,137],'Sand'],['red',[208,41,44]],
  ['kerb-white',[242,240,226]],['apron',[125,129,130],'Concrete'],['paddock',[98,102,105],'Concrete'],
  ['blue',[38,55,145]],['yellow',[249,205,44]],['jade',[0,159,142]],['navy',[20,42,91]],
].map(([name,rgb,material='SmoothPlastic'])=>({name,rgb,material}));

// Enclose both edge curves and the incident chord normals. A symmetric
// width would wash over the inside kerb on the asymmetric hairpins.
function collisionBox(line,{start,end}){
  const samples=[];
  for(let i=start;i<=end;i++){
    const p=line[i];
    for(const d of [-p.wl,p.wr]){
      samples.push(station(p,d));
      for(const j of [i-1,i])if(j>=start&&j<end){
        const [x,,z]=sub(line[j+1].pos,line[j].pos),t=d/Math.hypot(x,z);
        samples.push([p.pos[0]+z*t,0,p.pos[2]-x*t]);
      }
    }
  }
  return fittedBox(samples,line[start].surfacePlane,sub(line[end].pos,line[start].pos),1,.5,0,.017);
}

export function compileTrack(){
  const {road,source,groundLift,scale,gradedSurface}=drivingProfile();
  const {points:pit,layout:pitLayout}=pitRoute(road,source);
  const parts=[],groups={},visual=[];
  const push=(group,part,paint=false)=>{
    const id=parts.push(part)-1;
    (groups[group]??=[]).push(id);
    if(paint)visual.push(id);
    return id;
  };
  const settings={groundClearance:0,curbWidth:3.4,curbHeight:.105,roadThickness:.5,
    layoutScale:1,pitWidth:18,jointMaxStep:.013,roadTolerance:.105,roadMaxTurnDegrees:2.85};
  const pave=(line,name,angle,tolerance)=>{
    const spans=adaptiveSegments(line,245,tolerance,angle*Math.PI/180,.006,.0014,1.3);
    const fit=refineRoad(line,spans,{closed:line===road,thickness:.5,maxStep:settings.jointMaxStep});
    return fit.spans.map(s=>({...s,index:push(name,collisionBox(line,s))}));
  };
  const roadSegments=pave(road,'asphalt',settings.roadMaxTurnDegrees,settings.roadTolerance);
  const pitSegments=pave(pit,'pitLane',3.7,.095);
  const lanes=groups.asphalt.map(i=>parts[i]),pits=groups.pitLane.map(i=>parts[i]);
  function stripes(line,key,other){
    const list=[],height=collisionSampler(other);
    for(const side of [-1,1]){
      const edge=line.map(p=>station(p,side*((side>0?p.wr:p.wl)-edgeInset)));
      const clear=edge.map(([x,,z])=>!Number.isFinite(height(x,z)));
      for(let i=0;i<edge.length-1;){
        if(!clear[i]){i++;continue;}
        const start=i;
        while(i<edge.length-1&&clear[i+1])i++;
        for(const [a,b] of stripSpans(edge,start,i,{horizontal:stripeTolerance,vertical:.034,length:240})){
          const p=chordBox(edge,a,b,line[(a+b)>>1].normal,stripeWidth,.04,4,.053,.095);
          list.push({index:push(key,p,true),side,start:a,end:b});
        }
        i++;
      }
    }
    return list;
  }
  const edgeMarkingSegments=stripes(road,'edgeMarkings',pits);
  const pitMarkingSegments=stripes(pit,'pitMarkings',lanes);
  // Close the four stripe tips only as far as the shared edge. The mouths
  // stay open, with no longitudinal white line across the driver's route.
  const left=edgeMarkingSegments.filter(s=>s.side<0),pitStripeJoins=[];
  const cut=(p,s)=>station(p,s*((s<0?p.wl:p.wr)-edgeInset));
  const det=(a,b)=>a[0]*b[2]-a[2]*b[0];
  for(let j=1;j<left.length;j++){
    const start=left[j-1].end,end=left[j].start;
    if(start===end)continue;
    const entry=start>road.length/2;
    for(const dir of [-1,1]){
      const side=entry?-dir:dir,row=dir===1?start:end;
      const spans=pitMarkingSegments.filter(s=>s.side===side);
      const index=entry?spans[0].start:spans.at(-1).end;
      const a=cut(road[row],-1),b=cut(pit[index],side);
      const u=sub(cut(road[row+dir],-1),a),v=sub(cut(pit[index+(entry?-1:1)],side),b);
      const t=det(sub(b,a),v)/det(u,v),meet=add(a,mul(u,t));
      assert(t>0&&t<5&&Math.hypot(...sub(b,meet))<8);
      const extend=p=>push('stripeTips',chordBox([p,meet],0,1,road[row].normal,stripeWidth,.04,4,.053,.1),true);
      pitStripeJoins.push({row,index,side,main:extend(a),pit:extend(b)});
    }
  }
  assert.equal(pitStripeJoins.length,4);
  const kerbs=read('../flat/source/sepang-kerbs.json');
  assert.equal(kerbs.sourceSha256,source.sourceSha256);
  const ranges=kerbs.zones.map(({side,start,end})=>({side,start:Math.round(start/4),end:Math.round(end/4)}));
  const {runs:kerbRuns,spans:kerbSpans}=addContinuousKerbs(road,ranges,pits,settings,push,{});
  const curbParts=fitKerbsToLane([...lanes,...pits],groups.curbs.map(i=>parts[i]),road);
  groups.curbs.forEach((i,k)=>{parts[i]=curbParts.parts[k];});
  const timingIndex=road.findIndex(p=>local(p.pos)[0]>=-96),mark=road[timingIndex];
  push('startFinish',chordBox([station(mark,-mark.wl),station(mark,mark.wr)],0,1,mark.normal,1.15,.04,4,.045,.02),true);
  for(let i=0;i<24;i++){
    const p=road[(timingIndex-14-13*i+road.length-1)%(road.length-1)],offset=(i%2?1:-1)*12;
    const [x,,z]=p.right,h=Math.hypot(x,z),corners=[];
    for(const d of [-6,6]){
      const a=station(p,offset+d),b=[a[0]+7*z/h,a[1]+7*(z*p.surfacePlane.gx-x*p.surfacePlane.gz)/h,a[2]-7*x/h];
      corners.push(a);push('gridPaint',chordBox([a,b],0,1,p.normal,.4,.035,4,.052,.06),true);
    }
    push('gridPaint',chordBox(corners,0,1,p.normal,.5,.035,4,.054,.4),true);
  }
  const widths=road.map(p=>p.wl+p.wr),heights=road.map(p=>p.pos[1]);
  const meta={format:'sepang-full-v1',variant:'pit-apron',name:'Sepang International Circuit',
    gameTarget:{name:'Jakarta',placeId:14005966837,saveObjectLimit:null},
    scope:'Elevated 15-turn circuit with outside pit entry, garages, grandstands, runoff and landscaped grounds',
    sourceSha256:source.sourceSha256,centerlineSha256:source.centerlineSha256,layoutScale:1,
    lapLengthMetres:source.lapLengthMetres,lapLengthStuds:road.at(-1).s,studsPerMetre:scale,
    roadWidth:{minimum:Math.min(...widths),maximum:Math.max(...widths),units:'studs'},
    retainedHeightRange:[Math.min(...heights),Math.max(...heights)],groundLift,gradedSurface,
    placementAnchor:{name:'pit-apron',position:[spawn[0],0,spawn[1]],roadHeight:0,spawnSizeStuds:[80,80],clearanceStuds:4},
    settings,palette:structuredClone(palette),groups,timingIndex,roadSegments,edgeMarkingSegments,kerbRuns,kerbSpans,
    circuitDetails:{pitStripeJoins},
    pitSegments,pitMarkingSegments,pitPoints:pit,pitLayout,pitLane:{widthStuds:18,lengthStuds:pit.at(-1).s},
    nonCollidingPartIndices:visual,catalogRoles:[]};
  const plan={parts,meta,centerline:road.map(p=>[...p.pos,p.wr,p.wl,p.s,...p.normal])};
  meta.surfaceSmoothing={roadJoins:auditJoins(plan,roadSegments,true),pitJoins:auditJoins(plan,pitSegments)};
  return {plan,road,pit,push,kerbs};
}
