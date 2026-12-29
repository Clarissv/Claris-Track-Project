import {read} from '../model.mjs';
import {sha} from '../../red-bull-ring/reference.mjs';
import {contours,fitPath} from './contours.mjs';
import {crossSections} from '../cross-sections.mjs';
import {distance,siteFrame} from '../frames.mjs';
import {packed} from '../strips.mjs';
import {boxCorners,boxBasis} from '../../red-bull-ring/geometry.mjs';
import {collisionSampler,topHeight} from '../../red-bull-ring/surface-audit.mjs';
import {volumeAudit,boxesOverlap} from '../../red-bull-ring/bulk-terrain.mjs';
import {intersectsDomain} from '../../red-bull-ring/clear-start/domain.mjs';
import {KDTree} from '../../red-bull-ring/track-geometry.mjs';

export const readBase=()=>read('spa-plan.json');
export function checksum(parts) {
  let n=0;
  for (const p of parts) for (const v of p) n=(n*65599+Math.floor(v*10000+.5))%2147483647;
  return n.toFixed(0);
}
const palette=[
  ['rail-face',[134,145,151]],['retaining-wall',[191,190,181]],['impact-red',[198,41,41]],
  ['impact-yellow',[245,193,36]],['rail-lip',[207,212,211]],['pit-divider',[214,213,200]],
  ['fence-steel',[74,84,87]],
].map(([name,rgb])=>({name,rgb,material:'Concrete'}));

function panel({a,b},width,rise,color,extra=1.5) {
  const [x,z]=a.q, [u,v]=b.q, dx=u-x, dz=v-z, dy=b.h-a.h;
  const run=Math.hypot(dx,dz), length=Math.hypot(run,dy);
  if (run<.01 || Math.abs(dy/run)>.28) throw Error('Invalid wall gradient '+JSON.stringify({a,b}));
  const right=[dz/run,0,-dx/run], up=[-dx*dy/(run*length),run/length,-dz*dy/(run*length)];
  const depth=1.8, height=(rise+depth)*up[1];
  const center=[(x+u)/2,(a.h+b.h)/2+rise,(z+v)/2].map((q,k)=>q-up[k]*height/2);
  return packed(center,width,height,length+extra,color,right,up);
}

const surfaceOf=base=>collisionSampler(base.meta.groups.terrain.map(i=>base.parts[i]));

// Open steel fencing keeps the two grandstands visible. Each rail is
// supported by uprights on the actual sloping wall below it. The rail and
// posts are extra detail, with the continuous solid wall carrying impacts.
function addFencing(base,parts,groups,runs) {
  const {local}=siteFrame(base.meta), ids=groups.fencing=[], frames=[];
  const insert=p=>{ ids.push(parts.length); return parts.push(p)-1; };
  for (const run of runs) for (const index of run.indices) {
    const p=parts[index], [u,v]=local(p);
    const inFront=run.name==='outer' && u>240&&u<840&&v>60&&v<160;
    const uphill=run.name==='outer' && p[0]>412&&p[0]<725&&p[2]>-1440&&p[2]<-1080;
    const pit=run.name==='pitDivider' && u<1050;
    if (!inFront && !uphill && !pit) continue;
    const {right,up,back}=boxBasis(p),center=p.slice(0,3).map((x,i)=>x+up[i]*p[4]/2);
    const height=pit?3.35:5.4, postCount=Math.ceil(p[5]/24);
    const rail=insert(packed(center.map((v,k)=>v+up[k]*height),.26,.29,p[5],7,right,up));
    const posts=[];
    for (let i=0;i<=postCount;i++) {
      const offset=(p[5]-2.6)*(i/postCount-.5);
      const pos=center.map((x,k)=>x+back[k]*offset+up[k]*(height/2-.11));
      posts.push(insert(packed(pos,.34,height+.55,.36,7,right,up)));
    }
    frames.push({parent:index,rail,posts});
  }
  return frames;
}

export function fitBarriers(base) {
  const survey=read('source/trackside.json');
  if (survey.sourceSha256!==base.meta.sourceSha256 || survey.centerlineSha256!==base.meta.centerlineSha256)
    throw Error('Barriers and road use different sources');
  const ground=surfaceOf(base), sections=crossSections(survey,base.centerline);
  const paths=contours(base,sections).map(c=>fitPath(c,ground));
  const parts=[],chains=[],runs=[],ribs=[];
  for (const {name,spans,closed} of paths) {
    const indices=[];
    let chain, stripe=0;
    for (const span of spans) {
      const {a,b,role}=span, index=parts.length;
      if (!chain || chain.role!==role) {
        chain={name,role,indices:[],path:[a.q]}; chains.push(chain);
      }
      chain.path.push(b.q); chain.indices.push(index); indices.push(index);
      if (role==='impact') parts.push(panel(span,3.5,4.45,3+stripe++%2,1.04));
      else if (role==='rail') {
        // The second, narrower backed strip leaves a bright rolled edge above
        // the darker rail face. Both extend into solid ground along the run.
        parts.push(panel(span,1.55,3.32,1));
        ribs.push({parent:index,part:panel(span,1.29,3.76,5)});
      } else parts.push(panel(span,1.95,3.95,name==='pitDivider'?6:2));
    }
    runs.push({name,indices,closed,lengthStuds:spans.reduce((s,p)=>s+distance(p.a.q,p.b.q),0)});
  }
  const groups={walls:parts.map((_,i)=>i),railEdges:[]};
  const railPairs=ribs.map(({parent,part})=>{
    const edge=parts.length; parts.push(part); groups.railEdges.push(edge); return [parent,edge];
  });
  const fenceFrames=addFencing(base,parts,groups,runs);
  const corners=parts.flatMap(boxCorners);
  return {meta:{format:base.meta.format,variant:'clear-start-compact-barriers',name:'Spa-Francorchamps perimeter and pit wall',
    gameTarget:base.meta.gameTarget,partCount:parts.length,palette,
    planBounds:{min:[0,1,2].map(k=>Math.min(...corners.map(q=>q[k]))),max:[0,1,2].map(k=>Math.max(...corners.map(q=>q[k])))},
    catalogRoles:[{name:'Others68',appearance:'color',partIndices:parts.map((_,i)=>i)}],
    nonCollidingPartIndices:groups.fencing,groups,chains,runs,railPairs,fenceFrames,
    reference:{name:survey.name,materials:{rail:survey.materials.rail,impact:survey.materials.impact,wall:survey.materials.wall},
      method:'Intersect vertical GLB faces at CSV cross-sections, follow the connected outlines and adapt the pit branches.',
      implementation:'Recoloured Others68 impact panels, pit wall and two-tone rail sections.'},
    sourceSha256:survey.sourceSha256,centerlineSha256:survey.centerlineSha256,placementAnchor:base.meta.placementAnchor},parts};
}

export function auditBarriers(base,walls) {
  const ground=surfaceOf(base),{parts,meta}=walls, {groups}=base.meta;
  const driving=[...groups.asphalt,...groups.pitLane,...groups.curbs].map(i=>base.parts[i]);
  const hits=volumeAudit({parts:driving},parts).intersections;
  if (hits.length) throw Error('Barrier intersects a driving solid '+JSON.stringify(hits[0]));
  const main=new KDTree(base.centerline.map(([x,,z,wr,wl])=>[x,z,Math.max(wr,wl)]));
  const pit=new KDTree(base.meta.pitPoints.map(({pos,wr,wl})=>[pos[0],pos[2],Math.max(wr,wl)]));
  const clearance=(tree,q)=>{const {point,distance}=tree.nearest(q);return Math.sqrt(distance)-point[2];};
  let maxGroundGap=-Infinity,minVisible=Infinity,maxBuried=0,probes=0,joins=0,mainGap=Infinity,pitGap=Infinity;
  const extrema={};
  const attached=new Set(meta.groups.fencing);
  for (const [id,p] of parts.entries()) {
    if (intersectsDomain(p,base.meta.startDomain)) throw Error('Barrier enters start area');
    if (attached.has(id)) continue;
    const {back,right,up}=boxBasis(p), steps=Math.ceil(p[5]);
    for (let j=0; j<=steps; j++) for (const offset of [-.5,0,.5]) {
      const s=(j/steps-.5)*p[5], dx=back[0]*s+right[0]*p[3]*offset, dz=back[2]*s+right[2]*p[3]*offset;
      for (const face of [-1,1]) {
        const x=p[0]+dx+face*up[0]*p[4]/2, z=p[2]+dz+face*up[2]*p[4]/2;
        const h=ground(x,z), y=topHeight(p,x,z)-(face<0?p[4]/up[1]:0);
        if (!Number.isFinite(h)) throw Error('No ground at wall '+id);
        if (face<0) {
          if (y-h>maxGroundGap) { maxGroundGap=y-h; extrema.gap=id; }
          maxBuried=Math.max(maxBuried,h-y);
        } else if (y-h<minVisible) { minVisible=y-h; extrema.visible=id; }
        if (!offset && face>0) {
          mainGap=Math.min(mainGap,clearance(main,[x,z])-p[3]/2);
          pitGap=Math.min(pitGap,clearance(pit,[x,z])-p[3]/2);
        }
        probes++;
      }
    }
  }
  for (const {indices,closed} of meta.runs) for (let i=0; i<indices.length-(closed?0:1); i++) {
    const a=indices[i],b=indices[(i+1)%indices.length];
    // The generic SAT epsilon is in projected coordinates. A cross product
    // of near-parallel rails can be arbitrarily short. Apply a larger real
    // world margin directly to the three dimensions of each box instead.
    const inset=p=>p.map((value,k)=>k>=3&&k<=5 ? value-.05 : value);
    if (!boxesOverlap(inset(parts[a]),inset(parts[b]),0)) throw Error('Open wall joint '+a+' to '+b);
    joins++;
  }
  for (const [parent,edge] of meta.railPairs) if (!boxesOverlap(parts[parent],parts[edge])) throw Error('Detached rail '+edge);
  const supported=new Set();
  for (const {parent,rail,posts} of meta.fenceFrames) {
    if (posts.length<2 || attached.has(parent)) throw Error('Missing fence support');
    for (const post of posts) {
      if (!boxesOverlap(parts[parent],parts[post]) || !boxesOverlap(parts[rail],parts[post])) throw Error('Detached fence '+post);
      supported.add(post);
    }
    supported.add(rail);
  }
  if (supported.size!==attached.size || [...supported].some(i=>!attached.has(i))) throw Error('Unverified fence');
  const combinedObjects=base.parts.length+parts.length+1;
  const audit={combinedObjects,probes,joins,attachedFenceParts:supported.size,drivingSolidIntersections:hits.length,maxGroundGap,maxBuried,minVisible,
    minRoadClearanceStuds:mainGap,minPitClearanceStuds:pitGap,extrema};
  if (maxGroundGap>=0 || minVisible<2.5 || mainGap<6 || pitGap<6) throw Error('Wall clearance '+JSON.stringify(audit));
  if (combinedObjects>=9500) throw Error('Spa exceeds 9,499 objects including grass: '+combinedObjects);
  return audit;
}

export function generate(base=readBase()) {
  const walls=fitBarriers(base), manifest=read('release-manifest.json');
  if (manifest.partCount!==base.parts.length || manifest.partsSha256!==sha(JSON.stringify(base.parts)))
    throw Error('Package the current road before the wall stage');
  const refs=[...new Set([1,Math.ceil(base.meta.groups.asphalt.length/2),base.meta.groups.asphalt.at(-1)+1,
    base.meta.groups.pitLane[0]+1,base.meta.groups.pitLane.at(-1)+1,base.parts.length])];
  walls.meta.requiredBase={version:manifest.version,count:base.parts.length,checksum:checksum(base.parts),
    references:refs.map(index=>({index,part:base.parts[index-1]}))};
  walls.meta.audit=auditBarriers(base,walls);
  walls.meta.partsSha256=sha(JSON.stringify(walls.parts));
  if (JSON.stringify(walls.meta.audit)!==JSON.stringify(base.meta.barrierAudit)) throw Error('Recompile the circuit for the updated wall layout');
  return walls;
}
