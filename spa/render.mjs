import fs from 'node:fs';
import {here,read} from './model.mjs';
import {render} from '../suzuka/lib/render.mjs';
import {topFootprint} from '../red-bull-ring/surface-audit.mjs';
import {siteFrame} from './frames.mjs';

const base=read('spa-plan.json'),walls=read('barriers/barrier-plan.json'),{meta,centerline}=base;
if (walls.meta.requiredBase.version!==read('release-manifest.json').version ||
    walls.meta.audit.combinedObjects!==base.parts.length+walls.parts.length+1)
  throw Error('Regenerate the paired Spa road and barriers before rendering');
const [x,,z]=meta.placementAnchor.position;
const plate=[x,-meta.settings.groundClearance-.5,z,400,1,400,6,1,0,0,0,1,0];
const scene={meta:{palette:[...meta.palette,...walls.meta.palette]},parts:[...base.parts,plate,
  ...walls.parts.map(part=>part.map((v,k)=>k===6 ? v+meta.palette.length : v))]};
const write=(path,body)=>fs.writeFileSync(new URL(path,here),body);
const draw=(file,w,h,view)=>write('build-'+file+'.png',render(scene,w,h,{...view,antialias:true}));
const {forward,across,world}=siteFrame(meta);
function pitView(name,u,v,span,w,h) {
  const [x,z]=world(u,v);
  draw(name,w,h,{target:[x,0,z],span,right:forward,up:across,forward:[0,1,0]});
}
draw('topdown',1300,1840,{target:[0,0,0],top:true,span:4300});
const t=.48,c=Math.cos(t),s=Math.sin(t);
draw('3d',1700,1120,{span:7050,target:[0,-30,0],right:[c,0,-s],up:[-.58*s,Math.sqrt(1-.58**2),-.58*c],
  forward:[s*Math.sqrt(1-.58**2),.58,c*Math.sqrt(1-.58**2)]});
pitView('pit-exit',1190,-40,480,1400,1000);
pitView('pit-entry',-91,183,490,1300,1000);
const yaw=1.28,pitch=.54,cos=Math.cos(yaw),sin=Math.sin(yaw),rise=Math.sin(pitch),run=Math.cos(pitch);
draw('eau-rouge',1620,840,{target:centerline[237*8].slice(0,3),span:1080,
  right:[cos,0,sin],up:[sin*rise,run,-cos*rise],forward:[-sin*run,rise,cos*run]});

// A zoomable plan of the actual panel and road outlines, including the
// short branches separating the pit from the racing line.
const outline=(plan,ids)=>ids.map(i=>'M'+topFootprint(plan.parts[i]).map(q=>q.map(a=>a.toFixed(2)).join(',')).join('L')+'Z').join('');
const path=(data,fill)=>'<path d="'+data+'" fill="'+fill+'"/>';
write('barriers/barrier-overview.svg',[
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-2000 -3100 4000 6200">',
  '<title>Spa-Francorchamps road, pit and barriers</title>',
  '<rect x="-2000" y="-3100" width="4000" height="6200" fill="#253b29"/>',
  path(outline(base,meta.groups.asphalt),'#e9e7da'),path(outline(base,meta.groups.pitLane),'#8ac7da'),
  ...walls.meta.runs.map(r=>path(outline(walls,r.indices),r.closed?'#e8b94d':'#ff7459')),
  '</svg>',
].join('\n'));
