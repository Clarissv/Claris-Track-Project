import {finishPoints} from '../red-bull-ring/reference.mjs';
import {unit} from '../red-bull-ring/track-geometry.mjs';

export function spaPitRoute(source,main,width,route) {
  const points=structuredClone(source),plane=main[0].surfacePlane;
  const entry=route.entryMainIndex*2,exit=route.exitMainIndex*2;
  if (!plane || [entry,exit].some(i=>main[i].surfacePlane.id!==plane.id)) throw Error('Pit and racing road must share a plane');
  if (route.widthStuds!==width) throw Error('Inconsistent Spa pit widths');
  points[0].pos=[...main[entry].pos];
  for (const p of points) {
    const [x,,z]=p.pos;
    p.pos[1]=plane.height+plane.gx*(x-plane.x)+plane.gz*(z-plane.z);
    const [rx,,rz]=p.right;
    p.bank=plane.gx*rx+plane.gz*rz;
  }
  finishPoints(points,false);
  for (const p of points) p.normal=unit([-plane.gx,1,-plane.gz]);
  return {points,meta:{...route,entryMainIndex:entry,exitMainIndex:exit,exitStartIndex:route.straightEndIndex}};
}
