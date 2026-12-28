import {KDTree,sub} from '../red-bull-ring/track-geometry.mjs';
import {carveTerrain,intersectsDomain} from '../red-bull-ring/clear-start/domain.mjs';
import {constrainSurfaces,solidToDatum} from '../red-bull-ring/bulk-terrain.mjs';
import {round} from '../red-bull-ring/geometry.mjs';
import {fittedBox,station,onPlane} from './strips.mjs';
import {siteFrame} from './frames.mjs';

const floor = -116;
const solid = p => solidToDatum(p,floor);
const level = (x,z,y,w,d,color=5) => [x,(y+floor)/2,z,w,y-floor,d,color,1,0,0,0,1,0];
function slope(x,z,h,gx,gz,w,d,color) {
  const plane={x,z,height:h,gx,gz}, corners=[];
  for (const k of [-1,1]) for (const j of [-1,1]) corners.push([x+k*w/2,0,z+j*d/2]);
  return solid(fittedBox(corners,plane,[0,0,1],color,.6,0,.3));
}

// In addition to the driveable pit shoulders, provide continuous foundations
// for the paddock, spectator bank and garage bays on the same inclined plane.
export function addPaddock({plan,road,push}) {
  const {meta,parts}=plan, {world,forward}=siteFrame(meta), plane=road[0].surfacePlane;
  const center=world(747,555), [x,z]=center;
  const domain={center,halfSize:200,guard:.02,yawRadians:0,sizeStuds:[400,400],emptyThroughAllHeights:true};
  meta.startDomain=domain;
  meta.placementAnchor={name:'clear-area',position:[x,0,z],roadHeight:0};
  const out=meta.terrain.paddockIndices=[];
  function pad(u0,u1,v0,v1,color,drop) {
    if (color!==5 && u1-u0>315) {
      const middle=(u0+u1)/2;
      pad(u0,middle,v0,v1,color,drop);
      pad(middle,u1,v0,v1,color,drop);
      return;
    }
    const samples=[];
    for (const u of [u0,u1]) for (const v of [v0,v1]) {
      const [x,z]=world(u,v); samples.push([x,0,z]);
    }
    const slab=fittedBox(samples,plane,forward,color,color===5?2:.3,drop,.04);
    const p=color===5?solid(slab):slab;
    for (const q of carveTerrain(p,domain)) out.push(push('terrain',q));
  }
  pad(-305,624,-161,197,5,.149);
  pad(-318,118,170,392,5,.15);
  pad(615,854,-175,230,5,.15);
  pad(850,970,-145,230,5,.15);
  // Fall away behind race control to meet the steeper descent to Eau Rouge.
  const [bx,bz]=world(854,-161);
  const bank={x:bx,z:bz,height:onPlane(plane,bx,bz)-.15,
    gx:plane.gx-.086*forward[0],gz:plane.gz-.086*forward[2]};
  const tail=[];
  for (const u of [854,958]) for (const v of [-193,-143]) {
    const [x,z]=world(u,v); tail.push([x,0,z]);
  }
  out.push(push('terrain',solid(fittedBox(tail,bank,forward,5,.6,0,.055))));
  pad(960,1190,-110,180,5,.151);
  pad(123,620,161,246,5,.152);
  pad(220,1087,-101,40,11,.047);
  pad(300,940,-130,-99,11,.052);
  pad(-205,253,19,66,11,.046);
  pad(112,263,-46,30,11,.048);
  pad(993,1154,-115,-7,11,.048);
  pad(1056,1278,-76,31,11,.051);
  pad(1150,1321,-33,15,11,.047);
  pad(106,935,98,115,11,.058);
  pad(-189,170,50,142,11,.054);
  pad(-181,54,136,198,11,.055);
  pad(-161,-53,192,257,11,.056);
  pad(-239,-128,43,138,11,.046);
  pad(1057,1102,-139,-108,11,.055);
  // The spawn opening is aligned to the existing 400 x 400 plate. A flat
  // landing falls gently into the bank. At the far end the ramp is buried.
  const entry=x+200.025, station=z-142, width=64, length=182, pitch=-.042;
  const datum=onPlane(plane,entry,station)+2.42;
  const grass=[];
  const border=(cx,cz,w,d) => grass.push(push('terrain',level(cx,cz,datum-.021,w,d)));
  border(x-229,z,57.95,515.95);
  border(x+229,z+74,57.95,367.95);
  border(x+229,z-216,57.95,83.95);
  border(x,z-229,400.04,57.95);
  border(x,z+229,400.04,57.95);
  const landing=[entry,station]; // Right edge of the original plate.
  const exit={x:entry,z:station,height:datum,gx:pitch,gz:0};
  const path=[];
  for (const u of [.22,length]) for (const v of [-32.1,32.1]) path.push([entry+u,0,station+v]);
  const horizon=fittedBox(path,exit,[1,0,0],5,2.1,0,.12);
  grass.push(push('terrain',horizon));
  border(entry+.31,station,.62,64.1);
  grass.push(push('terrain',level(entry+30,station,datum-3.1,59.8,64.1)));
  // Cut a sloping link into the spectator side, leaving the track wall intact.
  const corner=[entry+length,station];
  const infill=fittedBox([[entry+29,0,station-width/2],[entry+29,0,station+width/2],
    [corner[0]+80,0,station-width/2],[corner[0]+80,0,station+width/2]],plane,[1,0,0],5,.6,.15);
  grass.push(push('terrain',solid(infill)));
  meta.spawnApproach={landing,width,length,grade:pitch,datum,indices:grass};
  // Small underpasses in the surface shell would expose the foundation at
  // grazing camera angles. Extend its lower face without moving the top.
  for (const s of meta.terrain.edgeSpans) if (s.kind==='verge' || s.kind==='pitVerge') parts[s.index]=solid(parts[s.index]);
  for (const i of meta.groups.terrain) if (intersectsDomain(parts[i],{...domain,guard:0})) throw Error('Starting square obstructed at '+i);
}

// Coarse GLB ground cells are sparse beyond the paddock. Extend the measured
// slopes across empty cells with a screened Laplace solve. The road and
// existing spawn plate are fixed references, with softer weights for hills.
function heightField(road,ground,meta) {
  const {heights,nx,nz,cell,x0,z0}=ground;
  const tree=new KDTree(road.filter((_,i)=>i%8===0).map(p=>[p.pos[0],p.pos[2],p]));
  const pitch=32, cols=149, rows=213, count=cols*rows;
  const [ax,az]=meta.startDomain.center, {datum}=meta.spawnApproach;
  const measured=new Float64Array(count), confidence=new Float64Array(count), h=new Float64Array(count);
  for (let j=0; j<rows; j++) for (let i=0; i<cols; i++) {
    const index=j*cols+i,x=(i-(cols-1)/2)*pitch,z=(j-(rows-1)/2)*pitch;
    const nearest=tree.nearest([x,z]),dist=Math.sqrt(nearest.distance),p=nearest.point[2];
    const gx=(x-x0)/cell-.5,gz=(z-z0)/cell-.5;
    let weight=0,sum=0;
    for (let u=Math.round(gx)-2; u<=Math.round(gx)+2; u++) for (let v=Math.round(gz)-2; v<=Math.round(gz)+2; v++) {
      if (u<0 || u>=nx || v<0 || v>=nz || heights[v*nx+u]===null) continue;
      const w=1/(.5+(gx-u)**2+(gz-v)**2);
      sum+=w*heights[v*nx+u]; weight+=w;
    }
    const trend=onPlane(p.surfacePlane,x,z),nearPlate=Math.max(Math.abs(x-ax),Math.abs(z-az));
    const base=p.pos[1]+Math.max(-12,Math.min(12,trend-p.pos[1]));
    const limit=Math.max(0,dist-75)*.17;
    const estimate=weight ? Math.min(base+limit,Math.max(base-limit,sum/weight)) : base;
    let target=estimate,w=Math.min(.11,weight*.035);
    if (dist<92) { target=trend; w=dist<55?4:1; }
    if (nearPlate<295) {
      target=datum-Math.max(0,nearPlate-196)*.043;
      w=nearPlate<247?5:.7;
    } else if (nearPlate<570) {
      target=Math.min(target,datum+(nearPlate-300)*.07);
    }
    h[index]=measured[index]=target;
    confidence[index]=w;
  }
  for (let pass=0; pass<225; pass++) {
    for (let j=0; j<rows; j++) for (let i=0; i<cols; i++) {
      const k=j*cols+i,w=confidence[k];
      const total=h[i?k-1:k]+h[i<cols-1?k+1:k]+h[j?k-cols:k]+h[j<rows-1?k+cols:k];
      h[k]+=1.57*((total+w*measured[k])/(4+w)-h[k]);
    }
  }
  return (x,z)=>{
    const u=x/pitch+(cols-1)/2,v=z/pitch+(rows-1)/2,i=Math.floor(u),j=Math.floor(v),k=i+j*cols;
    const pair=k=>h[k]*(i+1-u)+h[k+1]*(u-i);
    return {h:pair(k)*(j+1-v)+pair(k+cols)*(v-j)};
  };
}

// Broad tilting grass tiles follow the surveyed hills. Intermediate banks are
// narrower alongside the track. Constrain both layers below the fitted verge
// so the far corner of a slope can never poke through a recovery area.
export function addBanks({plan,road,push},ground,widths) {
  const {meta,parts}=plan, field=heightField(road,ground,meta), domain=meta.startDomain;
  const terrain=meta.terrain, active=[...meta.groups.asphalt,...meta.groups.pitLane,...meta.groups.terrain].map(i=>parts[i]);
  const insert = p => carveTerrain(p,domain).filter(q=>q[3]>.02 && q[5]>.02).map(q=>push('terrain',q));
  const hills=[], banks=[];
  // A locally fitted tile may span a whole gentle hillside. Subdivide only
  // where that single gradient would leave a visible step at its perimeter.
  function tile(x,z,step) {
    const samples=[],near=field(x,z);
    for (let a=-1; a<=1; a++) for (let b=-1; b<=1; b++) samples.push({a,b,...field(x+a*step*.5,z+b*step*.5)});
    const mean=fn=>samples.reduce((s,q)=>s+fn(q),0)/9;
    const gradient=k=>Math.max(-.24,Math.min(.24,3*mean(q=>q[k]*q.h)/step));
    const gx=gradient('a'),gz=gradient('b'),height=.35*near.h+.65*mean(q=>q.h);
    const residual=Math.max(...samples.map(q=>Math.abs(q.h-height-(q.a*gx+q.b*gz)*step/2)));
    if (step===256 && residual>8.5) {
      for (const a of [-1,1]) for (const b of [-1,1]) tile(x+a*64,z+b*64,128);
    } else hills.push(slope(x,z,height-1.25,gx,gz,step+5,step+5,5));
  }
  for (let i=-8; i<8; i++) for (let j=-12; j<12; j++) tile((i+.5)*256,(j+.5)*256,256);
  for (const side of [-1,1]) for (let a=0; a<road.length-1;) {
    let b=a+1;
    while (b<road.length-1 && road[b+1].s-road[a].s<143 &&
      Math.hypot(...sub(road[a].right,road[b+1].right))<.4) b++;
    const i=(a+b)>>1, p=road[i], start=widths[side][i]-13, end=start+168;
    const near=station(p,side*start), far=station(p,side*end), target=field(far[0],far[2]).h;
    const [rx,,rz]=p.right, h=Math.hypot(rx,rz);
    const change=Math.max(-.24,Math.min(.24,side*(target-near[1])/(end-start)-p.bank));
    const plane={x:near[0],z:near[2],height:near[1]-1.2,gx:p.surfacePlane.gx+rx/h*change,gz:p.surfacePlane.gz+rz/h*change};
    const vertices=[];
    for (const j of [a,i,b]) for (const d of [-16,163]) vertices.push(station(road[j],side*(widths[side][j]+d)));
    banks.push(solid(fittedBox(vertices,plane,sub(road[b].pos,road[a].pos),5,.7,0,1.3)));
    a=b;
  }
  const shell = [...banks,...hills].flatMap(q=>carveTerrain(q,domain)).filter(p=>p[3]>.03&&p[5]>.03);
  const constrained = constrainSurfaces({parts:active},shell,.04,false,true);
  terrain.banks={hills:hills.length,slopes:banks.length,indices:constrained.parts.map(p=>push('terrain',p)),adjusted:constrained.modified};
  const foundation=[];
  for (let i=-2; i<2; i++) for (let j=-2; j<2; j++) {
    foundation.push(...insert([(i+.5)*1080,floor-1,(j+.5)*1600,1080.04,2,1600.04,5,1,0,0,0,1,0]));
  }
  terrain.foundationIndices=foundation;
  terrain.foundationTop=floor;
  terrain.addedParts=meta.groups.terrain.length;
}

export function setDatum({plan}) {
  const {meta,centerline,parts}=plan, lift=round(-meta.spawnApproach.datum-meta.settings.groundClearance);
  for (const p of parts) p[1]=round(p[1]+lift);
  for (const p of centerline) p[1]+=lift;
  for (const p of meta.pitPoints) p.pos[1]+=lift;
  for (const p of meta.apronReferences) p.part[1]=round(p.part[1]+lift);
  for (const building of Object.values(meta.buildings)) {
    building.center[1]+=lift;
    for (const bay of building.bays??[]) {
      bay.center[1]+=lift;
      bay.front[1]+=lift;
    }
  }
  const details=meta.circuitDetails;
  if (details) for (const site of [details.gantry,...details.brakingBoards]) site.center[1]+=lift;
  meta.groundLift=lift;
  meta.retainedHeightRange=meta.retainedHeightRange.map(y=>y+lift);
  meta.terrain.foundationTop+=lift;
  meta.spawnApproach.datum+=lift;
}
