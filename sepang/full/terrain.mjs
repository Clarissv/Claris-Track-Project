import {KDTree,sub} from '../../red-bull-ring/track-geometry.mjs';
import {collisionSampler} from '../../red-bull-ring/surface-audit.mjs';
import {solidToDatum,createSurfaceConstraint} from '../../red-bull-ring/bulk-terrain.mjs';
import {station,fittedBox,onPlane} from '../../spa/strips.mjs';
import {world,axis} from './profile.mjs';

const bottom=-72;
const solid=p=>solidToDatum(p,bottom);
const clamp=(x,w)=>Math.max(-w,Math.min(w,x));
function span(line,a,angle,length,stop){
  let b=a+1;
  while(b<line.length-1&&line[b].surfacePlane.id===line[a].surfacePlane.id&&line[b+1].s-line[a].s<length){
    const u=line[a].right,v=line[b+1].right;
    if(Math.abs(u[0]*v[2]-u[2]*v[0])>angle||stop?.(b,b+1))break;
    b++;
  }
  return b;
}
function strip(line,a,b,range,color,drop){
  const samples=[];
  for(let i=a;i<=b;i++)for(const d of range(i))samples.push(station(line[i],d));
  return fittedBox(samples,line[a].surfacePlane,sub(line[b].pos,line[a].pos),color,.38,drop,.14);
}

function aprons({plan,road,pit,push},sides){
  const {meta,parts}=plan,{groups}=meta,n=road.length-1;
  const roads=[...groups.asphalt,...groups.pitLane].map(i=>parts[i]);
  const protect=createSurfaceConstraint({parts:roads},.011,false,true);
  const counts={},ground=[],runoffSpans=[],layers=[];
  const add=(part,kind,a,b,side)=>{
    const p=protect([part]).parts[0],index=push('terrain',p);
    counts[kind]=(counts[kind]??0)+1;
    if(side)runoffSpans.push({index,kind,start:a,end:b,side});
    layers.push(p);
  };
  function pad(u0,u1,v0,v1,color,drop){
    if(u1-u0>300){const mid=(u0+u1)/2;pad(u0,mid,v0,v1,color,drop);pad(mid,u1,v0,v1,color,drop);return;}
    const points=[];
    for(const u of [u0,u1])for(const v of [v0,v1]){const [x,z]=world(u,v);points.push([x,0,z]);}
    add(fittedBox(points,road[0].surfacePlane,axis,color,.35,drop,.055),'paddock');
  }
  pad(-375,927,-18,109,11,.03);
  pad(-378,934,108,145,12,.061);
  pad(-360,932,-35,-17,12,.059);
  pad(-717,-290,-189,-122,12,.19);
  pad(-290,729,-235,-122,12,.19);
  for(let a=0;a<pit.length-1;){
    const b=span(pit,a,.13,166);
    add(strip(pit,a,b,()=>[-12,12],12,.038),'pitEdge');
    ground.push(strip(pit,a,b,()=>[-47,47],5,.16));a=b;
  }
  // The split at T15 has a diagonal escape strip on the grass island.
  // Keep the narrow coloured fan on the main-straight side of the strip.
  for(let a=0;a<n;){
    const b=span(road,a,.135,155);
    const width=(i,s)=>{
      const q=sides[s][i];
      let limit=Math.max(73,q.radius+15,q.paved+12);
      if(s<0){
        // Adjacent sections use separate banks where the real circuit has
        // retaining walls. Keep the higher one off the lower recovery strip.
        if(i>=3060&&i<=3310&&q.outer)limit=Math.min(limit,q.outer+13);
        if(i>=3700&&i<=4130)limit=84;
        if(i>=4770&&i<=5045)limit=72;
        if(i>=6150&&i<=6430)limit=Math.min(limit,202);
        // Keep the back straight clear of the lower T9 escape area.
        if(i>=7490&&i<=8120)limit=i<=7690?60:72;
        if(i>=5030&&i<=5070)limit=Math.max(68,q.paved+12);
        if(i>=4110&&i<=4180)limit=62;
        if(i>=8385&&i<=8570)limit=Math.max(76,q.paved+13);
      }else if(i>=1190&&i<=1320){
        // T1 and T2 face each other across the same narrow strip of grass.
        limit=Math.max(51,q.paved+11);
      }
      return limit;
    };
    ground.push(strip(road,a,b,i=>[-width(i,-1),width(i,1)],5,.165));a=b;
  }
  for(const side of [-1,1]){
    const row=sides[side];
    function ribbon(kind,range,angle,tol,maxLength){
      for(let a=0;a<n;){
        const band=range(row[a]);
        if(!band){a++;continue;}
        const mismatch=i=>{
          const r=range(row[i]);
          return !r||r.color!==band.color||Math.abs(r.a-band.a)>tol||Math.abs(r.b-band.b)>tol;
        };
        const b=span(road,a,angle,maxLength,(i,j)=>mismatch(i)||mismatch(j));
        const at=i=>{
          const v=range(row[i])??range(row[i-1])??band;
          return [side*v.a,side*v.b];
        };
        const p=strip(road,a,b,at,band.color,band.drop);
        add(p,kind,a,b,side);a=b;
      }
    }
    ribbon('gravel',q=>q.outer?{a:q.inner,b:q.outer,color:8,drop:.051}:null,.098,9,106);
    ribbon('escape',q=>q.paved?{a:q.edge-1,b:q.paved,color:12,drop:.087}:null,.095,8,95);
    for(let j=0;j<4;j++)ribbon('flag',q=>q.bands[j]?{...q.bands[j],drop:.025+j*.008}:null,.085,6,60);
  }
  const vergeFit=createSurfaceConstraint({parts:roads.concat(layers)},.012,false,true);
  const verges=vergeFit(ground.map(solid)).parts;
  counts.verge=verges.length;
  for(const p of verges)push('terrain',p);
  meta.terrain={counts,foundationTop:bottom};meta.runoffSpans=runoffSpans;
}

// Interpolate the sparse GLB cells into the surrounding hills. Pin the field
// to the road and pit, and suppress remote spikes at unmodelled boundaries.
function fieldFor({road,pit,plan},survey){
  const {x0,z0,nx,nz,cell,heights}=survey,lift=plan.meta.groundLift;
  const tree=new KDTree([...road,...pit].filter((_,i)=>!(i%5)).map(p=>[p.pos[0],p.pos[2],p]));
  const pitch=32,cols=151,rows=131,h=[],strength=[],target=[];
  for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
    const x=(i-75)*pitch,z=(j-65)*pitch,{point,distance}=tree.nearest([x,z]),p=point[2],r=Math.sqrt(distance);
    const trend=onPlane(p.surfacePlane,x,z),base=p.pos[1]+clamp(trend-p.pos[1],8);
    const u=(x-x0)/cell-.5,v=(z-z0)/cell-.5;
    let sum=0,w=0;
    for(let a=Math.round(u)-2;a<=Math.round(u)+2;a++)for(let b=Math.round(v)-2;b<=Math.round(v)+2;b++){
      if(a<0||b<0||a>=nx||b>=nz||heights[a+b*nx]===null)continue;
      const weight=1/(.4+(a-u)**2+(b-v)**2);sum+=weight*(heights[a+b*nx]+lift);w+=weight;
    }
    const height=base+clamp(w?sum/w-base:0,Math.max(0,r-70)*.18);
    h.push(height);target.push(height);strength.push(r<65?4:r<90?1:Math.min(.3,.065*w));
  }
  for(let k=0;k<140;k++)for(let j=1;j<rows-1;j++)for(let i=1;i<cols-1;i++){
    const q=i+j*cols,w=strength[q],sum=h[q-1]+h[q+1]+h[q-cols]+h[q+cols];
    h[q]+=1.55*((sum+target[q]*w)/(4+w)-h[q]);
  }
  return (x,z)=>{
    const a=x/pitch+75,b=z/pitch+65,i=Math.floor(a),j=Math.floor(b),q=i+j*cols;
    const pair=k=>h[k]*(i+1-a)+h[k+1]*(a-i);
    return pair(q)*(j+1-b)+pair(q+cols)*(b-j);
  };
}

export function addLandscape(project,sides,site){
  const {road,plan,push}=project,{meta,parts}=plan;
  aprons(project,sides);
  const field=fieldFor(project,site.ground),hills=[];
  function tile(x,z,size){
    const samples=[],corners=[];
    for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++){
      const px=x+a*size/2,pz=z+b*size/2,h=field(px,pz);
      samples.push({a,b,h});if(a&&b)corners.push([px,h,pz]);
    }
    const mean=fn=>samples.reduce((s,p)=>s+fn(p),0)/9;
    const gx=clamp(mean(p=>p.a*p.h)*3/size,.21),gz=clamp(mean(p=>p.b*p.h)*3/size,.21);
    const height=.7*mean(p=>p.h)+.3*field(x,z);
    const deviation=Math.max(...samples.map(p=>Math.abs(height+(p.a*gx+p.b*gz)*size/2-p.h)));
    if(size===256&&deviation>7){
      for(const a of [-64,64])for(const b of [-64,64])tile(x+a,z+b,128);
    }else hills.push(solid(fittedBox(corners,{x,z,height:height-1,gx,gz},[0,0,1],5,.5,0,3)));
  }
  for(let i=-8;i<8;i++)for(let j=-7;j<7;j++)tile((i+.5)*256,(j+.5)*256,256);
  const slopes=[];
  for(const side of [-1,1])for(let a=0;a<road.length-1;){
    let b=a+1;
    while(b<road.length-1&&road[b+1].s-road[a].s<150&&Math.hypot(...sub(road[b+1].right,road[a].right))<.42)b++;
    const m=(a+b)>>1,p=road[m],d=i=>Math.max(66,sides[side][i].radius+4);
    const [x,y,z]=station(p,side*d(m)),[fx,,fz]=station(p,side*(d(m)+143));
    const change=clamp(side*(field(fx,fz)-y)/143-p.bank,.2),[rx,,rz]=p.right,r=Math.hypot(rx,rz);
    const plane={x,z,height:y-.78,gx:p.surfacePlane.gx+rx/r*change,gz:p.surfacePlane.gz+rz/r*change};
    const samples=[a,m,b].flatMap(i=>[-13,150].map(t=>station(road[i],side*(d(i)+t))));
    slopes.push(solid(fittedBox(samples,plane,sub(road[b].pos,road[a].pos),5,.6,0,1)));
    a=b;
  }
  const active=['asphalt','pitLane','terrain'].flatMap(k=>meta.groups[k].map(i=>parts[i]));
  const fitted=createSurfaceConstraint({parts:active},.03,false,true)([...hills,...slopes]);
  for(const p of fitted.parts)push('terrain',p);
  Object.assign(meta.terrain.counts,{hills:hills.length,slopes:slopes.length});
  const floor=[];
  for(let i=-2;i<2;i++)for(let j=-1;j<1;j++)floor.push(push('terrain',[(i+.5)*1024,bottom-1,(j+.5)*1792,1024.04,2,1792.04,5,1,0,0,0,1,0]));
  meta.terrain.foundationIndices=floor;
  project.ground=collisionSampler(meta.groups.terrain.map(i=>parts[i]));
}
