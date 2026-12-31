import assert from 'node:assert/strict';
import {finishPoints} from '../../red-bull-ring/reference.mjs';
import {unit,sub} from '../../red-bull-ring/track-geometry.mjs';
import {onPlane,station} from '../../spa/strips.mjs';
import {axis,world,read} from './profile.mjs';

const horizontal=([x,,z])=>[x,z];
const dir=p=>unit([-p.right[2],p.right[0]]);
const move=(q,v,s)=>q.map((x,j)=>x+s*v[j]);
const mix=(a,b,t)=>a.map((x,j)=>x+(b[j]-x)*t);

// Parameterize each cubic by a common t on both axes. Use explicit tangent
// handles at the road mouths, the traced turn and both ends of the straight.
function route(road,trace) {
  const entryMainIndex=8263,exitMainIndex=888;
  const a=road[entryMainIndex],b=road[exitMainIndex];
  const path=[horizontal(station(a,-13.5))];
  const forward=horizontal(axis),start=world(-342,0),end=world(958,0);
  function to(d,u,v,h,k){
    const p=path.at(-1),q=move(p,u,h),r=move(d,v,-k);
    const steps=Math.ceil((h+k+Math.hypot(...sub(r,q)))/1.4);
    for(let i=1;i<=steps;i++){
      const t=i/steps,s=1-t;
      path.push(p.map((x,j)=>s**3*x+3*s*s*t*q[j]+3*s*t*t*r[j]+t**3*d[j]));
    }
  }
  const p=trace.samples;
  const tangent=i=>unit(sub(p[i+5],p[i-5]));
  to(p[10],dir(a),tangent(10),46,50);
  for(const [i,j,h,k] of [[10,39,33,34],[39,78,40,46],[78,119,48,44],[119,205,90,90]])
    to(p[j],tangent(i),tangent(j),h,k);
  to(start,tangent(205),forward,78,82);
  const straightStart=path.length-1;
  for(let j=1;j<=825;j++)path.push(mix(start,end,j/825));
  const straightEnd=path.length-1;
  to(horizontal(station(b,-14)),forward,dir(b),145,136);
  return {path,entryMainIndex,exitMainIndex,straightStart,straightEnd};
}

export function pitRoute(road,source) {
  const trace=read('../flat/source/sepang-pit-entry.json');
  assert.equal(trace.sourceSha256,source.sourceSha256);
  const {path,entryMainIndex,exitMainIndex,straightStart,straightEnd}=route(road,trace);
  // Extend the main-road facets across the pit. A hinge intersects the
  // diagonal approach obliquely. Split that transition into small creases
  // parallel to the line where the two limiting planes agree exactly.
  const entry=road[entryMainIndex].surfacePlane,straight=road[0].surfacePlane;
  const exit=road[exitMainIndex].surfacePlane;
  const points=[];
  function append(q,surfacePlane){
    const [x,z]=q;
    const p={pos:[x,onPlane(surfacePlane,x,z),z],wr:9,wl:9,surfacePlane};
    if(points.length&&Math.hypot(...sub(points.at(-1).pos,p.pos))<.001)points.pop();
    points.push(p);
  }
  function transition(lo,hi,a,b,n,spread) {
    let j=lo,plane=a;
    const change=q=>onPlane(b,...q)-onPlane(a,...q);
    for(let k=0;k<n;k++){
      const cut=spread*((2*k+1)/n-1);
      while(j<=hi&&change(path[j])<cut)append(path[j++],plane);
      assert(j>lo&&j<=hi,'Pit transition outside branch');
      const before=path[j-1],after=path[j];
      const q=mix(before,after,(cut-change(before))/(change(after)-change(before)));
      const t=(k+1)/n;
      plane=k===n-1?b:{id:1000+points.length,x:q[0],z:q[1],height:onPlane(plane,...q),
        gx:a.gx*(1-t)+b.gx*t,gz:a.gz*(1-t)+b.gz*t};
      append(q,plane);
    }
    while(j<=hi)append(path[j++],plane);
  }
  transition(0,straightStart,entry,straight,10,1.15);
  const straightStartIndex=points.length-1;
  // Follow the exact main-straight gradient at each of the final short
  // hinges. This also keeps the entire garage apron on one plane.
  let plane=straight;
  const changes=road.slice(0,exitMainIndex+1).filter((p,i)=>i&&p.surfacePlane!==road[i-1].surfacePlane);
  let straightEndIndex;
  for(let j=straightStart+1;j<path.length;j++){
    const q=path[j];
    if(changes.length){
      const next=changes[0],d=dir(next),delta=p=>(p[0]-next.pos[0])*d[0]+(p[1]-next.pos[2])*d[1];
      if(delta(q)>=0){
        const last=path[j-1];plane=next.surfacePlane;changes.shift();
        append(mix(last,q,-delta(last)/(delta(q)-delta(last))),plane);
      }
    }
    append(q,plane);
    if(j===straightEnd)straightEndIndex=points.length-1;
  }
  assert.equal(plane,exit);
  finishPoints(points,false);
  for(const p of points){
    const {gx,gz}=p.surfacePlane,[x,,z]=p.right;
    p.bank=gx*x+gz*z;p.right=unit([x,p.bank,z]);p.normal=unit([-gx,1,-gz]);
  }
  return {points,layout:{entryMainIndex,exitMainIndex,straightStartIndex,straightEndIndex,
    straightOrigin:[0,-6],straightDirection:horizontal(axis),straightLengthStuds:1300,
    entryTrace:trace.material,mergeBeforeTurnOneStuds:road[960].s-road[exitMainIndex].s}};
}
