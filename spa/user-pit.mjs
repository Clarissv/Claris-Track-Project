import {finishPoints} from '../red-bull-ring/reference.mjs';
import {pitFrame,siteFrame} from './frames.mjs';

// Integrate a turn with a cosine ramp in curvature at either end. Linear
// segments in the middle of the heading function are circular arcs. Solve
// the scale from the transverse distance to the fast lane, so neither join
// needs a final steering correction. The exit is integrated in reverse.
function bend([u,v],heading,goal,{lead,easeIn:a,easeOut:b}) {
  const delta=Math.atan2(Math.sin(goal-heading),Math.cos(goal-heading));
  const area=1-(a+b)/2;
  const ramp=(t,w)=>(t-w*Math.sin(Math.PI*t/w)/Math.PI)/2;
  const turn=t=>t<a?ramp(t,a):t>1-b?area-ramp(1-t,b):t-a/2;
  const angle=t=>heading+delta*turn(t)/area;
  const from=[u+lead*Math.cos(heading),v+lead*Math.sin(heading)];
  const chords=[],count=288;
  let x=0,y=0;
  for (let j=0; j<count; j++) {
    const h=angle((j+.5)/count);
    x+=Math.cos(h); y+=Math.sin(h);
    chords.push([x,y]);
  }
  const scale=-from[1]/y, length=scale*count;
  if (!(scale>0) || a+b>1) throw Error('Pit turn cannot reach the garage line');
  const path=[];
  for (let j=0; j<lead; j++) path.push([u+j*Math.cos(heading),v+j*Math.sin(heading)]);
  path.push(from);
  for (const [x,y] of chords) path.push([from[0]+x*scale,from[1]+y*scale]);
  path.at(-1)[1]=0;
  return {path,radius:length*area/Math.abs(delta)};
}

export function userPit(reference,route) {
  const {garageAngle,intercept,site,widthStuds}=route;
  const straightDirection=[-Math.cos(garageAngle),-Math.sin(garageAngle)];
  const straightOrigin=siteFrame({pitLayout:{site}}).world(0,intercept);
  const layout={site,straightDirection,straightOrigin};
  const {local,world}=pitFrame({pitLayout:layout});
  const curve=(config,sign)=>{
    const i=4*config.csvRow, p=reference.points[i];
    const [u,v]=local(p.pos), [x,y]=local(reference.points[i+sign].pos), [px,py]=local(reference.points[i-sign].pos);
    const angle=Math.atan2(y-py,x-px), shift=(config.offsetStuds??0)*sign;
    return bend([u-shift*Math.sin(angle),v+shift*Math.cos(angle)],angle,sign===1?0:Math.PI,config);
  };
  const entry=curve(route.entry,1), exit=curve(route.exit,-1);
  const start=entry.path.at(-1)[0],end=exit.path.at(-1)[0], steps=Math.ceil(end-start);
  const middle=Array.from({length:steps-1},(_,i)=>[start+(i+1)*(end-start)/steps,0]);
  const coords=entry.path.concat(middle,exit.path.reverse());
  const points=coords.map(([u,v])=>{
    const [x,z]=world(u,v);
    return {pos:[x,0,z],wr:widthStuds/2,wl:widthStuds/2,bank:0};
  });
  finishPoints(points,false);
  const straightStartIndex=entry.path.length-1;
  return {points,route:{...layout,method:route.method,entryMainIndex:route.entry.csvRow*4,exitMainIndex:route.exit.csvRow*4,
    straightStartIndex,straightEndIndex:straightStartIndex+steps,straightLengthStuds:end-start,
    exitOffsetStuds:route.exit.offsetStuds,
    entryCurveRadiusStuds:entry.radius,exitCurveRadiusStuds:exit.radius,garageAngle,widthStuds}};
}
