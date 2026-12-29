import {add,mul,sub,unit,cross} from '../red-bull-ring/track-geometry.mjs';
import {collisionSampler} from '../red-bull-ring/surface-audit.mjs';
import {packed,station,stripSpans,chordBox,onPlane} from './strips.mjs';
import {pitFrame,siteFrame} from './frames.mjs';
import {finishes,paddockFrame} from './architecture.mjs';
import {edgeInset,stripeWidth} from './road-width.mjs';

// The grid runs across CSV zero. Measure both stripes in the same frame as
// the garage straight so the stagger, chequered line and gantry share a centre.
function gridSection(proj,u) {
  const {local}=pitFrame(proj.plan.meta), {road}=proj;
  const straight=road.slice(1370*8,-1).concat(road.slice(0,70*8));
  const i=straight.findIndex(p=>local(p.pos)[0]>=u);
  if (i<1) throw Error('Grid station outside the main straight');
  const bounds=p=>[local(p.pos)[0],local(station(p,-p.wl))[1],local(station(p,p.wr))[1]];
  const [a,l,r]=bounds(straight[i-1]),[b,x,y]=bounds(straight[i]), t=(u-a)/(b-a);
  const left=l+(x-l)*t,right=r+(y-r)*t;
  return {center:(left+right)/2,width:right-left};
}

// Paint both sides all the way to the four junctions. The last point off
// the other lane can be several studs away from the true stripe crossing.
function joinPitStripes(proj) {
  const {plan:{meta},road,pit,push}=proj;
  const main=meta.edgeMarkingSegments.filter(s=>s.side<0),joins=[];
  const cut=(p,side)=>station(p,side*((side<0 ? p.wl : p.wr)-edgeInset));
  const det=(a,b)=>a[0]*b[2]-a[2]*b[0];
  for (let i=1;i<main.length;i++) {
    const start=main[i-1].end,end=main[i].start;
    if (start===end) continue;
    const entry=Math.abs(start-meta.pitLayout.entryMainIndex)<Math.abs(start-meta.pitLayout.exitMainIndex);
    for (const dir of [1,-1]) {
      const side=entry ? -dir : dir, row=dir===1 ? start : end;
      const spans=meta.pitMarkingSegments.filter(s=>s.side===side);
      const index=entry ? spans[0].start : spans.at(-1).end;
      const a=cut(road[row],-1),b=cut(pit[index],side);
      const u=sub(cut(road[row+dir],-1),a),v=sub(cut(pit[index+(entry ? -1 : 1)],side),b);
      const t=det(sub(b,a),v)/det(u,v),meet=add(a,mul(u,t));
      if (!(t>0 && t<3 && Math.hypot(...sub(b,meet))<6)) throw Error('Unexpected pit stripe at '+row);
      const extend=p=>push('pitPaint',chordBox([p,meet],0,1,road[row].normal,stripeWidth,.04,4,.053,.10),true);
      joins.push({row,index,side,main:extend(a),pit:extend(b)});
    }
  }
  if (joins.length!==4) throw Error('Expected two pit openings');
  return joins;
}

// The long line in the model is separate from the timing line at CSV zero.
// Material 9 gives 43 studs between marks in one column, staggered by half.
function paint(proj) {
  const {meta}=proj.plan,f=pitFrame(meta);
  const grid=paddockFrame(proj,'gridPaint',0,0,0,1);
  const stripe=(u,v,w,d,color='whiteLine')=>grid.block(u,v,.022,w,d,.035,color,true);
  for (let i=0; i<32; i++) {
    const u=600-i*21.48, {center,width}=gridSection(proj,u), v=center+(i%2 ? 1 : -1)*width*.24;
    stripe(u,v,.48,8.95);
    for (const j of [-1,1]) stripe(u-3.93,v+4.27*j,8.05,.42);
  }
  const start=gridSection(proj,605),clear=start.width-2*edgeInset-stripeWidth;
  const checks=2*Math.round(clear/(2*1.73)),tile=clear/checks;
  for (let i=0;i<checks;i++) stripe(605+(i%2)*tile,start.center+(i-(checks-1)/2)*tile,tile,tile);
  const garage=meta.buildings.pit,pairs=[],box=paddockFrame(proj,'pitPaint',0,0,0,1);
  const line=(u,v,w,d,color='whiteLine')=>box.block(u,v,.006,w,d,.04,color,true);
  const bayU=bay=>f.local(bay.front)[0];
  for (let i=0; i<garage.bays.length; i+=2) {
    const station=(bayU(garage.bays[i])+bayU(garage.bays[i+1]))/2;
    pairs.push({station,bays:[i+1,i+2]});
    for (const k of [-1,1]) {
      line(station,-23.3+k*6.25,26,.46);
      line(station+12.76,-23.3+k*4.4,.56,4.35,'ochre');
    }
    line(station+4.8,-23.3,.56,3.4,'ochre');
    line(station-23.9,-33.8,.44,9);
  }
  line(garage.station,-13.6,garage.mainLength,.56,'ochre');
  for (const u of [195,1060]) line(u,0,.76,17.9);
  // The paint carries on down the inside edge after the physical pit
  // surface merges with the racing surface. Blend towards the shoulder.
  const {road,pit,push}=proj;
  const merge=meta.pitLayout.exitMainIndex;
  const continuation=pit.slice(meta.pitMarkingSegments.filter(s=>s.side===1).at(-1).end)
    .map(p=>station(p,p.wr-edgeInset));
  const length=14*8, startOffset=meta.pitLayout.exitOffsetStuds+pit.at(-1).wr-edgeInset;
  for (let i=1;i<=length;i++) {
    const t=i/length, blend=t*t*(3-2*t),p=road[merge+i];
    continuation.push(station(p,startOffset+(-p.wl+5-startOffset)*blend));
  }
  for (const [a,b] of stripSpans(continuation,0,continuation.length-1,{horizontal:.13,vertical:.025})) {
    const middle=road[merge+Math.max(0,((a+b)>>1)-(continuation.length-length-1))];
    push('pitPaint',chordBox(continuation,a,b,middle.normal,.5,.04,4,.048,.08),true);
  }
  return {gridPositions:32,checks,gridWidthStuds:start.width,pitBoxes:pairs,fastLaneWidth:18,
    pitStripeJoins:joinPitStripes(proj)};
}

// Fill small painted traffic islands in the same plane as the split. Keep
// these thin accent pieces non-colliding, like the white edge paint.
function islands(proj) {
  const {plan,road,push}=proj,{meta}=plan,{world}=siteFrame(meta),plane=road[0].surfacePlane;
  const green=meta.palette.push({name:'green-carpet',rgb:[71,174,120],material:'SmoothPlastic'});
  const point=([u,v])=>{
    const [x,z]=world(u,v);return [x,onPlane(plane,x,z),z];
  };
  const line=(a,b,width,color=green,lift=.012)=>push('carpet',chordBox([point(a),point(b)],0,1,road[0].normal,width,.03,color,lift,.09),true);
  function patch(boundary,spacing) {
    const low=Math.min(...boundary.map(p=>p[1])),high=Math.max(...boundary.map(p=>p[1]));
    const n=Math.ceil((high-low)/spacing),step=(high-low)/n;
    for (let j=0;j<n;j++) {
      const v=low+(j+.5)*step,edges=[];
      for(let i=0;i<boundary.length;i++) {
        const [a,b]=boundary[i],[c,d]=boundary[(i+1)%boundary.length];
        if ((b<v)!==(d<v)) edges.push(a+(c-a)*(v-b)/(d-b));
      }
      edges.sort((a,b)=>a-b);
      for(let k=0;k<edges.length;k+=2) line([edges[k],v],[edges[k+1],v],step+.05,green,.012+.002*(j%2));
    }
  }
  patch([[-240,149],[-246.8,134],[-249,121],[-248,110],[-245,98],[-240,88],[-234,81],
    [-225,76],[-223,84],[-212,102],[-224,114],[-234,129]],1.1);
  patch([[1173,-45],[1206,-53],[1212,-61],[1180,-84],[1180,-70],[1178,-57]],.85);
  for (let j=0;j<10;j++) line([1173+3.3*j,-45-.8*j],[1176.3+3.3*j,-45.8-.8*j],1.74,j%2?4:9,.025);
  const runs=[[-1,74,84,3], [1,73,86,9], [1,197,216,4],[-1,216,246,5],
    [1,228,263,5],[-1,267,283,4], [1,491,525,5],[-1,508,536,3.7],
    [1,1349,1367,4.6],[-1,1366,1384,4.2],[-1,1348,1355,4.2]];
  for (const [side,start,end,width] of runs) {
    const edge=road.slice(start*8,end*8+1).map((p,j)=>{
      const q=side<0 ? proj.inside.line[start*8+j] ?? p : p;
      return station(q,side*((side<0?q.wl:q.wr)+meta.settings.curbWidth+width/2));
    });
    for (const [a,b] of stripSpans(edge,0,edge.length-1,{length:78,horizontal:.34,vertical:.025})) {
      const normal=road[start*8+((a+b)>>1)].normal;
      push('carpet',chordBox(edge,a,b,normal,width,.045,green,.042,.5),true);
    }
  }
}

const strokes={
  S:[[2,3,-2,3],[-2,3,-2,0],[-2,0,2,0],[2,0,2,-3],[2,-3,-2,-3]],
  P:[[-2,-3,-2,3],[-2,3,2,3],[2,3,2,0],[2,0,-2,0]],
  A:[[-2.4,-3,0,3],[0,3,2.4,-3],[-1.4,-.85,1.4,-.85]],
  1:[[0,3,0,-3],[-1.55,1.75,0,3]],
  0:[[-2,3,2,3],[2,3,2,-3],[2,-3,-2,-3],[-2,-3,-2,3]],
};
function sign(proj,group,origin,forward) {
  const up=[0,1,0], lateral=unit(cross(forward,up)),c=finishes(proj.plan.meta);
  const pos=(x,y,t)=>add(origin,add(mul(lateral,x),add(mul(up,y),mul(forward,t))));
  const box=(x,y,t,w,h,d,color,angle=0)=>{
    const r=add(mul(lateral,Math.cos(angle)),mul(up,Math.sin(angle)));
    return proj.push(group,packed(pos(x,y,t),w,h,d,c[color],r,unit(cross(r,forward))));
  };
  function text(str,cx,y,t,scale,color) {
    for (const [i,glyph] of [...str].entries()) {
      const center=cx+(i-(str.length-1)/2)*6.6*scale;
      for (const [x1,y1,x2,y2] of strokes[glyph==='5'?'S':glyph]) {
        const dx=x2-x1,dy=y2-y1,vertical=Math.abs(dy)>Math.abs(dx);
        const angle=vertical?-Math.atan(dx/dy):Math.atan(dy/dx),size=(Math.hypot(dx,dy)+.88)*scale;
        box(center+(x1+x2)*scale/2,y+(y1+y2)*scale/2,t,vertical?scale*1.03:size,vertical?size:scale*1.03,.24,color,angle);
      }
    }
  }
  return {box,text,pos};
}

function gantry(proj,landmark) {
  const {road,plan}=proj,{meta}=plan,{forward,local,world}=pitFrame(meta),plane=road[0].surfacePlane;
  const u=local([landmark.center[0],0,landmark.center[1]])[0], grid=gridSection(proj,u);
  const [x,z]=world(u,grid.center), leg=grid.width/2+18.5;
  const center=[x,onPlane(plane,x,z),z],{box:b,text}=sign(proj,'gantry',center,forward);
  for (const k of [-1,1]) {
    b(k*leg,1.8,0,4,4.8,5,'column');
    for (const j of [-1,1]) b(k*leg,13,j*1.45,1.6,24,1.32,'zinc');
    b(k*leg,14.6,0,.86,22,2.6,'iron');
    b(k*leg,25.1,0,3.3,1.2,5,'fascia');
  }
  b(0,21.7,0,2*leg+1,6.8,3.6,'shadow');
  b(0,25.27,0,2*leg+2,.68,4.3,'zinc');
  b(0,18.07,0,2*leg+2,.58,4.3,'iron');
  for (const k of [-1,1]) {
    for (const [i,color] of ['rubber','ochre','seat'].entries()) b((leg-9)*k,23.5-i*1.85,-1.92,13,1.88,.43,color);
    b(0,21.7,1.86*k,32,6.67,.14,'window');
  }
  text('SPA',0,21.8,-2.05,.714,'whiteLine');
  b(0,16.28,0,12.5,4.1,2.42,'rubber');
  for (let i=-2;i<=2;i++) {
    b(i*2.31,16.26,-1.28,1.99,3.72,.83,'shadow');
    for (const y of [15.4,17.05]) b(i*2.31,y,-1.72,1.21,1.17,.28,'lamp');
  }
  return {sourceMaterial:35,station:u,center,spanStuds:2*leg,lights:10};
}

function brakingBoards(proj,sections) {
  const {plan,road}=proj,{meta,parts}=plan,ground=collisionSampler(meta.groups.terrain.map(i=>parts[i]));
  const boards=[];
  for (const [turn,row,side,distances] of [
    ['La Source',74,1,[150,100,50]],['Les Combes',480,-1,[150,100,50]],
    ['Bruxelles',601,1,[100,50]],['Pouhon',755,-1,[100,50]],
    ['Fagnes',892,1,[100,50]],['Bus Stop',1348,1,[150,100,50]],
  ]) for (const metres of distances) {
    const target=road[row*8].s-metres*meta.studsPerMetre;
    const i=road.findIndex(p=>p.s>=target),p=road[i];
    const radius=sections[side][i].radius;
    const [x,,z]=station(p,side*(radius+10.8));
    const y=ground(x,z),forward=unit([-p.right[2],0,p.right[0]]);
    const {box:b,text}=sign(proj,'distanceBoards',[x,y,z],forward);
    const label=String(metres),width=label.length*4.3+1.2;
    for (const k of [-1,1]) b(k*width*.31,3.8,0,.48,10.2,.5,'iron');
    b(0,8,0,width,5.7,.78,'fascia');
    b(0,5.3,-.41,width,.43,.23,'seat');
    text(label,0,8.17,-.5,.626,'shadow');
    boards.push({turn,metres,station:i,side,center:[x,y,z],target:row*8});
  }
  return boards;
}

export function addCircuitDetails(proj,survey,sections) {
  const info=paint(proj);
  islands(proj);
  info.gantry=gantry(proj,survey.landmarks[35]);
  info.brakingBoards=brakingBoards(proj,sections);
  proj.plan.meta.circuitDetails=info;
}
