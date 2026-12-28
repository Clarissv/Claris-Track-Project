import {sub} from '../red-bull-ring/track-geometry.mjs';
import {overlapVertices} from '../red-bull-ring/surface-audit.mjs';
import {trimKerbAtPit} from '../red-bull-ring/track-tidy.mjs';
import {station,fittedBox,stripSpans,onPlane} from './strips.mjs';

// Stripe cadence follows the kerb arc independently of the road's ramp ends.
// Feather the first and last few studs into the verge. Keep the inner edge
// flush even where the road rectangles extend under the raised outer edge.
export function addContinuousKerbs(points,ranges,pitParts,settings,push) {
  const spans=[],runs=[],w=settings.curbWidth, h=settings.curbHeight;
  for (const range of ranges) {
    const {side}=range, start=range.start*2, end=range.end*2;
    const line=points.slice(start,end+1), edge=p=>side*(side>0?p.wr:p.wl);
    const mid=line.map(p=>station(p,edge(p)+side*w/2)), arc=[0];
    for (let i=1; i<line.length; i++) arc.push(arc.at(-1)+Math.hypot(...sub(mid[i],mid[i-1])));
    const length=arc.at(-1), stripe=length/Math.max(2,Math.round(length/13));
    const stripes=[];
    for (let a=0; a<line.length-1;) {
      let b=a+1;
      // Limit the feather to the first and last few studs. Extending the
      // rise over a long rectangle would bury the body of the first stripe.
      const stop=arc[a]<4.5 ? 5 : arc[a]<length-5.5 ? length-5 : length;
      while (b<line.length-1 && line[b].roadPlane.id===line[a].roadPlane.id && arc[b]<stop-.8) b++;
      stripes.push(...stripSpans(mid,a,b,{length:16,horizontal:.16,vertical:.09}));
      a=b;
    }
    let last=0, shade=9;
    for (const [u,v] of stripes) {
      const plane=line[u].roadPlane;
      const center=mid[(u+v)>>1], [ax,,az]=sub(mid[v],mid[u]), [bx,,bz]=sub(line[v].pos,line[u].pos);
      // Inside a tight hairpin the offset curve briefly reverses. Its own
      // tangent would reverse the camber and put the outer edge underground.
      const folded=ax*bx+az*bz < .86*Math.hypot(ax,az)*Math.hypot(bx,bz);
      const [dx,dz]=folded?[bx,bz]:[ax,az],l=Math.hypot(dx,dz);
      const rise=t=>h*Math.min(1,t/4,(length-t)/4);
      const along=(rise(arc[v])-rise(arc[u]))/(2*l), across=(rise(arc[u])+rise(arc[v]))*side/(2*w);
      const slope={x:center[0],z:center[2],height:onPlane(plane,center[0],center[2])+(rise(arc[u])+rise(arc[v]))/4,
        gx:plane.gx+(along*dx+across*dz)/l,gz:plane.gz+(along*dz-across*dx)/l};
      const samples=[];
      for (let i=u; i<=v; i++) {
        const p=line[i];
        samples.push(station(p,edge(p)),station(p,edge(p)+side*w));
        for (const j of [i-1,i]) if (j>=u && j<v) {
          const [a,,b]=sub(line[j+1].pos,line[j].pos), dir=Math.hypot(a,b);
          for (const d of [edge(p),edge(p)+side*w]) samples.push([p.pos[0]+b*d/dir,0,p.pos[2]-a*d/dir]);
        }
      }
      if (arc[u]-last>=stripe*.61 || (arc[u]>last && arc[v]-last>stripe*1.56)) {
        shade=19-shade; last=arc[u];
      }
      const color=shade;
      const part=fittedBox(samples,slope,[dx,0,dz],color,.13,0,.1);
      // Endpoint tangents from adjacent CSV rows differ at the tight apex.
      part[5] += .16;
      const pieces=pitParts.some(p=>overlapVertices(part,p).length)?trimKerbAtPit(part,pitParts,.06,true):[part];
      for (const p of pieces) spans.push({index:push('curbs',p),side,start:start+u,end:start+v});
      // Normals cross inside La Source. Keep the underlying kerb below both
      // traffic lanes. A thin, non-colliding cap carries the stripe across
      // the overlap without adding a raised obstacle to the exit.
      if (side===-1 && start+v>=640 && start+u<=653) {
        const cap=fittedBox(samples,plane,[dx,0,dz],color,.025,-.024,.12);
        spans.push({index:push('curbs',cap,true),side,start:start+u,end:start+v,paint:true});
      }
    }
    runs.push({side,start,end,arc});
  }
  return {spans,runs};
}
