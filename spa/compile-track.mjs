import {roadProfile} from './road-profile.mjs';
import {edgeInset,stripeWidth,stripeTolerance} from './road-width.mjs';
import {laSourceEdge} from './la-source.mjs';
import {spaPitRoute} from './pit-layout.mjs';
import {userPit} from './user-pit.mjs';
import {read} from './model.mjs';
import {siteFrame} from './frames.mjs';
import {addContinuousKerbs} from './kerbs.mjs';
import {fitKerbsToLane} from '../red-bull-ring/track-tidy.mjs';
import {adaptiveSegments} from '../red-bull-ring/geometry.mjs';
import {refineRoad} from '../red-bull-ring/road-geometry.mjs';
import {auditJoins,collisionSampler} from '../red-bull-ring/surface-audit.mjs';
import {profileMetrics} from '../red-bull-ring/smooth-surface.mjs';
import {station,stripSpans,chordBox,fittedBox} from './strips.mjs';

// A symmetric bounding slab expands the narrower side at La Source.
// Bound the left and right racing edges independently,
// including the normals of both incident chords at every sample.
function fitEdges(road,{start,end},thickness,inside) {
  const samples=[];
  for (let i=start; i<=end; i++) {
    const p=road[i];
    if (inside.line[i]) samples.push(inside.line[i].pos);
    for (const d of [-p.wl,p.wr]) {
      samples.push(station(p,d));
      for (const j of [i-1,i]) if (j>=start && j<end) {
        const a=road[j].pos,b=road[j+1].pos,dx=b[0]-a[0],dz=b[2]-a[2],t=d/Math.hypot(dx,dz);
        samples.push([p.pos[0]+dz*t,0,p.pos[2]-dx*t]);
      }
    }
  }
  const a=road[start].pos,b=road[end].pos;
  return fittedBox(samples,road[start].surfacePlane,[b[0]-a[0],0,b[2]-a[2]],1,thickness,0,.014);
}

export const palette = [
  ['asphalt',[65,66,66],'Concrete'], ['dark',[31,33,34]], ['concrete',[154,157,156],'Concrete'],
  ['white',[237,237,229]], ['grass',[83,121,57],'Grass'], ['grass-light',[96,135,69],'Grass'],
  ['bank',[75,110,52],'Grass'], ['sand',[193,172,134],'Sand'], ['red',[201,45,43]],
  ['yellow',[248,195,39]], ['runoff-grey',[122,127,128],'Concrete'], ['runoff-white',[174,177,170],'Concrete'],
].map(([name,rgb,material='SmoothPlastic']) => ({name,rgb,material}));

export function compileTrack(reference,features,survey) {
  if (reference.sourceSha256!==features.sourceSha256 || survey.sourceSha256!==reference.sourceSha256 ||
      survey.centerlineSha256!==reference.centerlineSha256 || features.centerlineSha256!==reference.centerlineSha256)
    throw Error('Mismatched Spa references');
  const {road,gradedSurface,roadWidth} = roadProfile(reference);
  const settings = {layoutScale:1, pitWidth:18, roadThickness:.5, jointMaxStep:.013, curbWidth:3.2,
    curbHeight:.105, groundClearance:.25, roadMaxLength:260, roadTolerance:.105, roadMaxTurnDegrees:2.85};
  const {points,route}=userPit(reference,read('source/user-pit-route.json'));
  if (survey.landmarks[17].angle!==route.garageAngle) throw Error('Garage orientation changed');
  const {points:pit,meta:pitLayout} = spaPitRoute(points,road,settings.pitWidth,route);
  const parts=[], groups={}, visual=[], push=(group,p,paint=false) => {
    const index=parts.length; parts.push(p); (groups[group]??=[]).push(index);
    if (paint) visual.push(index);
    return index;
  };
  const initial=adaptiveSegments(road,settings.roadMaxLength,settings.roadTolerance,
    settings.roadMaxTurnDegrees*Math.PI/180,.006,.08*Math.PI/180,1.3);
  const lanes=refineRoad(road,initial,{thickness:settings.roadThickness,maxStep:settings.jointMaxStep});
  const inside=laSourceEdge(road);
  lanes.parts=lanes.spans.map(s=>fitEdges(road,s,settings.roadThickness,inside));
  const pitSpans=adaptiveSegments(pit,160,.13,4*Math.PI/180,.014,.13*Math.PI/180);
  const pits=refineRoad(pit,pitSpans,{closed:false,thickness:.5,maxStep:settings.jointMaxStep});
  const place=(fit,key) => fit.spans.map((s,i) => ({...s,index:push(key,fit.parts[i])}));
  const roadSegments=place(lanes,'asphalt'), pitSegments=place(pits,'pitLane');
  const paintEdges=(line,key,other) => {
    const result=[], height=collisionSampler(other);
    for (const side of [-1,1]) {
      const edge=line.map((p,i) => side<0 && line===road && inside.line[i]
        ? station(inside.line[i],edgeInset) : station(p,side*((side>0?p.wr:p.wl)-edgeInset)));
      const clear=edge.map(([x,,z])=>!Number.isFinite(height(x,z)));
      for (let i=0; i<edge.length-1;) {
        if (!clear[i]) { i++; continue; }
        const start=i;
        while (i<edge.length-1 && clear[i+1]) i++;
        for (const [a,b] of stripSpans(edge,start,i,{horizontal:stripeTolerance,vertical:.034,length:240})) {
          const p=chordBox(edge,a,b,line[(a+b)>>1].normal,stripeWidth,.04,4,.053,.095);
          result.push({index:push(key,p,true),side,start:a,end:b});
        }
        i++;
      }
    }
    return result;
  };
  const edgeMarkingSegments=paintEdges(road,'edgeMarkings',pits.parts);
  const pitMarkingSegments=paintEdges(pit,'pitMarkings',lanes.parts);
  // Pick up the narrow outside strip at La Source that the coarse texture
  // raster misses. Its long tail follows the gravel bed past the pit exit.
  const runs=[...features.tidy.kerbRuns,{side:1,start:4*80,end:4*113}];
  const kerbs=addContinuousKerbs(road,runs,pits.parts,settings,push,inside);
  const physical=kerbs.spans.filter(s=>!s.paint).map(s=>s.index);
  const fitted=fitKerbsToLane([...lanes.parts,...pits.parts],physical.map(i=>parts[i]),road);
  physical.forEach((i,k)=>{parts[i]=fitted.parts[k];});
  // The CSV origin is in the grid. The transverse timing stripe in GLB
  // material 9 is behind the grid, just after the exit from Bus Stop.
  const {local}=siteFrame({pitLayout});
  const timing=road.findLastIndex(p=>local(p.pos)[0]<-73.5),mark=road[timing];
  const cross=[station(mark,-mark.wl),station(mark,mark.wr)];
  push('startFinish',chordBox(cross,0,1,mark.normal,1.05,.04,4,.046,0),true);
  const meta={format:'spa-elevated-v1',variant:'clear-start-compact',name:'Spa-Francorchamps',
    gameTarget:{name:'Jakarta',placeId:14005966837,saveObjectLimit:null},
    scope:'Elevated Spa GP circuit, custom pit route, gravel, paved runoff and fitted trackside structures',
    palette:structuredClone(palette),sourceSha256:reference.sourceSha256,centerlineSha256:reference.centerlineSha256,
    layoutScale:1,lapLengthMetres:reference.lapLengthMetres,lapLengthStuds:road.at(-1).s,studsPerMetre:reference.studsPerMetre,
    pitRoute:route,groundLift:0,retainedHeightRange:[Math.min(...road.map(p=>p.pos[1])),Math.max(...road.map(p=>p.pos[1]))],
    settings,groups,timingIndex:timing,roadSegments,edgeMarkingSegments,kerbSpans:kerbs.spans,kerbRuns:kerbs.runs,runoffSpans:[],
    pitSegments,pitMarkingSegments,pitPoints:pit,pitLayout,pitLane:{widthStuds:settings.pitWidth,lengthStuds:pit.at(-1).s},
    catalogRoles:[],nonCollidingPartIndices:visual,gradedSurface,roadWidth,
    limitations:['Vehicles, live object capacity and slot saves require testing in the game.',
      'Broad banks, buildings and barriers are approximated with rectangular parts. Trees are left for manual placement.']};
  const plan={meta,parts,centerline:road.map(p=>[...p.pos,p.wr,p.wl,p.s,...p.normal])};
  meta.surfaceSmoothing={before:profileMetrics(reference.points),after:profileMetrics(road),
    roadJoins:auditJoins(plan,roadSegments,true),pitJoins:auditJoins(plan,pitSegments,false),roadCount:roadSegments.length};
  return {plan,road,pit,push,inside};
}
