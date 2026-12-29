import fs from 'node:fs';
import {here,read} from './model.mjs';
import {previewScene} from './preview-scene.mjs';
import {renderer,orbit} from './preview-renderer.mjs';
import {topFootprint} from '../red-bull-ring/surface-audit.mjs';
import {siteFrame} from './frames.mjs';

const base=read('spa-plan.json'),walls=read('barriers/barrier-plan.json'),{meta,centerline}=base;
if (walls.meta.requiredBase.version!==read('release-manifest.json').version ||
    walls.meta.audit.combinedObjects!==base.parts.length+walls.parts.length+1)
  throw Error('Regenerate the paired Spa road and barriers before rendering');
const [x,,z]=meta.placementAnchor.position;
const scene=previewScene(base,walls), render=renderer(scene);
const write=(path,body)=>fs.writeFileSync(new URL(path,here),body);
const draw=(file,w,h,view)=>write('build-'+file+'.png',render(w,h,view));
const {forward,across,world}=siteFrame(meta);
function pitView(name,u,v,span,w,h) {
  const [x,z]=world(u,v);
  draw(name,w,h,{target:[x,0,z],span,right:forward,up:across,forward:[0,1,0]});
}
draw('topdown',1320,1940,orbit([0,0,0],4410,0,Math.PI/2));
draw('3d',1700,1120,orbit([0,-30,0],7190,.56,.59));
draw('spawn',1400,820,orbit([x-19,11,z-20],245,-1.22,.64,true));
pitView('pit-exit',1190,-40,480,1400,1000);
pitView('pit-entry',-91,183,490,1300,1000);
draw('eau-rouge',1620,840,orbit(centerline[237*8].slice(0,3),1080,-1.93,.54));
draw('woodland',1580,860,orbit(centerline[377*8].slice(0,3),790,-1.03,.48));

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
