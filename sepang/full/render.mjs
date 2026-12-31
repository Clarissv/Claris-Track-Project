import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {renderer} from '../../spa/preview-renderer.mjs';
import {topFootprint} from '../../red-bull-ring/surface-audit.mjs';
import {cameras,loadPlans,previewRoot,previewScene} from './preview-scene.mjs';

// Keep the panel footprints zoomable even when their width falls below one
// pixel in a full-circuit PNG. This is the actual plan, including both forks.
function barrierMap(base,walls) {
  const path=(plan,ids,fill)=>{
    const data=ids.map(i=>'M'+topFootprint(plan.parts[i]).map(q=>q.map(a=>a.toFixed(2)).join(',')).join('L')+'Z').join('');
    return '<path d="'+data+'" fill="'+fill+'"/>';
  };
  return [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-1900 -1600 3800 3200">',
    '<title>Sepang International Circuit road, pit lane and barriers</title>',
    '<rect x="-1900" y="-1600" width="3800" height="3200" fill="#253b29"/>',
    path(base,base.meta.groups.asphalt,'#e9e7da'),path(base,base.meta.groups.pitLane,'#8ac7da'),
    ...walls.meta.runs.map(r=>path(walls,r.indices,r.closed?'#e8b94d':'#ff7459')),
    '</svg>',
  ].join('\n');
}

export function renderPreviews(base,walls,output=previewRoot) {
  const dir=new URL('Previews/',output);
  fs.mkdirSync(dir,{recursive:true});
  const render=renderer(previewScene(base,walls));
  const names={'Overview':'3d','Top view':'topdown','Pit spawn':'spawn'};
  for(const [name,view] of Object.entries(cameras(base))) {
    const slug=names[name]??name.toLowerCase().replace(/[^a-z0-9]+/g,'-');
    const file=new URL('build-'+slug+'.png',dir);
    fs.writeFileSync(file,render(...view.frame,view));
    console.log(fileURLToPath(file));
  }
  fs.writeFileSync(new URL('barrier-overview.svg',dir),barrierMap(base,walls));
}

if (process.argv[1]===fileURLToPath(import.meta.url)) renderPreviews(...loadPlans());
