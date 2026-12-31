import {distance,mix,lateral,project} from '../../spa/frames.mjs';
import {world,local} from './profile.mjs';
import {packed} from '../../spa/strips.mjs';
import {boxBasis} from '../../red-bull-ring/geometry.mjs';
import {KDTree} from '../../red-bull-ring/track-geometry.mjs';

const palette=[['aluminium',[163,173,177]],['retaining wall',[206,208,200]],['ocean',[7,140,127]],
  ['white',[240,237,219]],['deep blue',[30,59,103]],['fence',[76,88,94]],['rail cap',[209,215,212]]]
  .map(([name,rgb])=>({name,rgb,material:'Concrete'}));

function outlines(road,sides){
  const trace=(side,a,b)=>{
    const path=[];
    for(let i=a;i<=b;i+=2){
      const p=road[i],{radius,role}=sides[side][i];
      path.push({q:lateral(p,side*radius),role});
    }
    return path;
  };
  const knot=(role,points)=>points.map(([u,v])=>({role,q:world(u,v)}));
  // In the tight neck between T5 and T15 keep the infield service strip
  // open. The pit surrounds this infield, with a second wall along the grid.
  const outer=[...trace(1,0,8858)];
  const inner=[...trace(-1,880,3096),...knot('impact',[[-213,241],[-301,212],[-397,196],[-502,203],[-580,239]]),
    ...trace(-1,3300,3790),...knot('rail',[[-1180,198],[-1251,95],[-1372,-59],[-1462,-190],[-1468,-219],[-1385,-363],[-1355,-394]]),
    ...knot('impact',[[-1310,-398],[-1150,-393],[-973,-386]]),
    ...knot('rail',[[-639,-397],[-174,-417],[-135,-416]]),
    ...knot('impact',[[-95,-411],[-67,-410],[-35,-415],[-9,-426]]),...trace(-1,5084,7490),
    ...knot('rail',[[29,-392],[-63,-387],[-208,-375],[-697,-350],[-978,-332]]),
    ...knot('impact',[[-1050,-343],[-1140,-344],[-1213,-321],[-1269,-278],[-1306,-213],[-1312,-154],[-1291,-91],[-1241,-21],[-1167,59],[-1106,104],[-1040,142],[-967,162],[-890,151]]),
    ...knot('rail',[[-830,133],[-755,108],[-676,86],[-590,60],[-505,36],[-429,24],[-392,24],[-385,50]])];
  const exit=[...knot('rail',[[942,55],[949,22],[974,19],[1040,14],[1118,5],[1200,-5],[1280,-12]]),...trace(-1,852,878)];
  const divider=[...knot('impact',[[-1060,-3],[-1057,16],[-1030,53],[-1002,73],[-947,83]]),
    ...knot('wall',[[-904,80],[-764,43],[-605,2],[-510,-14],[-385,-17.6],[939,-17.6],[987,-17.6]])];
  return [{name:'outer',path:outer,closed:true},{name:'inner',path:[...exit,...inner],closed:false},
    {name:'pitDivider',path:divider,closed:false}];
}

// Remove small self intersections from offset normals, then resample by
// distance before smoothing, so a hairpin cannot bias the wall backwards.
function smooth({path,closed,name}){
  const line=[];
  for(const p of path){
    const a=line.at(-1)?.q,b=p.q;
    if(a&&distance(a,b)<.35)continue;
    for(let j=Math.max(0,line.length-120);j<line.length-3;j++){
      const c=line[j].q,d=line[j+1].q,dx=b[0]-a[0],dz=b[1]-a[1],u=d[0]-c[0],v=d[1]-c[1];
      const det=dx*v-dz*u;if(Math.abs(det)<1e-6)continue;
      const t=((c[0]-a[0])*v-(c[1]-a[1])*u)/det,s=((c[0]-a[0])*dz-(c[1]-a[1])*dx)/det;
      if(t>=0&&t<=1&&s>=0&&s<=1){line.length=j+1;break;}
    }
    line.push(p);
  }
  if(closed)line.push(line[0]);
  const dense=[];
  for(let i=1;i<line.length;i++){
    const a=line[i-1],b=line[i],n=Math.ceil(distance(a.q,b.q)/2.3);
    for(let j=0;j<n;j++)dense.push({q:mix(a.q,b.q,j/n),role:a.role});
  }
  if(!closed)dense.push(line.at(-1));
  const sigma=name==='pitDivider'?5:10,n=dense.length;
  const out=dense.map((p,i)=>{
    let x=0,z=0,w=0,impact=0;
    const radius=closed?30:Math.min(30,i,n-1-i);
    for(let j=-radius;j<=radius;j++){
      const r=dense[(i+j+n)%n],a=Math.exp(-.5*(j/sigma)**2);
      x+=r.q[0]*a;z+=r.q[1]*a;w+=a;if(r.role==='impact')impact+=a;
    }
    return {q:[x/w,z/w],role:impact>.4*w?'impact':name==='pitDivider'?'wall':'rail'};
  });
  if(closed)out.push(out[0]);
  return out;
}

function fit(outline,ground,trees){
  const line=smooth(outline);
  for(const p of line){
    // Keep a safety margin on the inside of tight turns, where smoothing
    // the boundary can shorten its distance to an adjacent ribbon.
    for(const tree of trees){
      const {point,distance}=tree.nearest(p.q),r=Math.sqrt(distance),limit=point[2]+8.75;
      if(r<limit)p.q=mix(point,p.q,limit/r).slice(0,2);
    }
    p.h=ground(...p.q);
    for(const dx of [-2,0,2])for(const dz of [-2,0,2])
      p.h=Math.max(p.h,ground(p.q[0]+dx,p.q[1]+dz));
  }
  // Continue the wall cap above small changes in the hillside. Deepen the
  // buried foot independently, keeping sudden vertical steps out of the rail.
  for(let k=0;k<2;k++)for(const seq of [line,[...line].reverse()]){
    for(let j=1;j<seq.length;j++)seq[j].h=Math.max(seq[j].h,seq[j-1].h-.136*distance(seq[j].q,seq[j-1].q));
    if(outline.closed)seq[0].h=seq.at(-1).h=Math.max(seq[0].h,seq.at(-1).h);
  }
  const spans=[];
  for(let i=0;i<line.length-1;){
    const a=line[i],role=a.role;
    let end=i+1;
    for(let j=i+2;j<line.length;j++){
      const b=line[j],len=distance(a.q,b.q);
      if(len>(role==='impact'?29:146)||len>15&&line[j-1].role!==role)break;
      let ok=true;
      for(let k=i+1;k<j;k++){
        const {t,distance:d}=project(line[k].q,a.q,b.q);
        if(d>.92||Math.abs(line[k].h-a.h-t*(b.h-a.h))>.48){ok=false;break;}
      }
      if(!ok)break;
      end=j;
    }
    const b=line[end],d=distance(a.q,b.q),width=role==='impact'?2.35:1.6;
    let foot=2.6;
    for(let j=-1;j<d+1.5;j+=.65){
      const [x,z]=mix(a.q,b.q,j/d),h=a.h+(b.h-a.h)*j/d;
      for(const s of [-width,0,width])foot=Math.max(foot,h-ground(x+s*(b.q[1]-a.q[1])/d,z-s*(b.q[0]-a.q[0])/d)+1.4);
    }
    spans.push({a,b,role,foot});i=end;
  }
  return spans;
}

function panel({a,b,foot},width,height,color,extra=1.1){
  const [x,z]=a.q,[u,v]=b.q,dx=u-x,dz=v-z,run=Math.hypot(dx,dz);
  const dy=b.h-a.h,len=Math.hypot(run,dy);
  const right=[dz/run,0,-dx/run],up=[-dx*dy/run/len,run/len,-dz*dy/run/len];
  const depth=(height+foot)*up[1],center=[(x+u)/2,(a.h+b.h)/2+height,(z+v)/2].map((v,j)=>v-up[j]*depth/2);
  return packed(center,width,depth,len+extra,color,right,up);
}
function fence(p,h,add){
  const {right,up,back}=boxBasis(p),top=p.slice(0,3).map((x,j)=>x+up[j]*p[4]/2);
  const n=Math.ceil(p[5]/26);
  const rail=add('fencing',packed(top.map((v,j)=>v+h*up[j]),.27,.36,p[5],6,right,up)),posts=[];
  for(let k=0;k<=n;k++){
    const s=(p[5]-1.8)*(k/n-.5),q=top.map((v,j)=>v+up[j]*(h/2-.12)+back[j]*s);
    posts.push(add('fencing',packed(q,.35,h+.48,.39,6,right,up)));
  }
  return {rail,posts};
}
export function makeBarriers({plan,road,pit,ground},sides){
  const parts=[],groups={walls:[],railEdges:[],fencing:[]},runs=[],railPairs=[],fenceFrames=[];
  const add=(key,p)=>{groups[key].push(parts.length);return parts.push(p)-1;};
  const trees=[road,pit].map(line=>new KDTree(line.map(p=>[p.pos[0],p.pos[2],Math.max(p.wr,p.wl)])));
  for(const outline of outlines(road,sides)){
    const {name,closed}=outline,spans=fit(outline,ground,trees),indices=[];
    let stripe=0;
    for(const span of spans){
      const {role}=span,impact=role==='impact',rail=role==='rail';
      const color=impact?[3,4,3,5][stripe++%4]:rail?1:2;
      const p=panel(span,impact?3.3:1.65,impact?4.55:rail?3.38:3.96,color);
      const parent=add('walls',p);
      indices.push(parent);
      const [u,v]=local(p);
      const stands=name==='outer'&&u>-915&&u<742&&v< -78&&v> -365;
      if(rail)railPairs.push([parent,add('railEdges',panel(span,1.32,3.75,7))]);
      if(stands||name==='pitDivider'&&u>-404)fenceFrames.push({parent,...fence(p,stands?5.3:3.3,add)});
    }
    runs.push({name,closed,indices});
  }
  const m=plan.meta;
  return {parts,meta:{name:'Sepang barriers and vegetation',format:m.format,variant:'pit-apron-barriers',
    placementAnchor:m.placementAnchor,gameTarget:m.gameTarget,palette:structuredClone(palette),groups,runs,railPairs,fenceFrames,
    sourceSha256:m.sourceSha256,centerlineSha256:m.centerlineSha256,
    nonCollidingPartIndices:[...groups.fencing],catalogRoles:[{name:'Others68',appearance:'color',partIndices:parts.map((_,i)=>i)}]}};
}
