import {station} from './strips.mjs';
import {add,sub,dot,mul,unit} from '../red-bull-ring/track-geometry.mjs';

// The CSV tightens to a 14-stud radius inside La Source. At a 30-stud
// offset the normals cross and draw a loop. Use a tangent quadratic on
// the shared pit plane for this one inside kerb, leaving the route fixed.
export function laSourceEdge(road) {
  const start=74*8,end=84*8,a=78*8,b=83.5*8;
  const boundary=i=>station(road[i],-road[i].wl);
  const A=boundary(a),B=boundary(b);
  const u=sub(A,boundary(a-2)),v=sub(boundary(b+2),B);
  const det=(p,q)=>p[0]*q[2]-p[2]*q[0];
  const control=add(A,mul(u,det(sub(B,A),v)/det(u,v)));
  const point=i=>{
    if (i<=a || i>=b) return boundary(i);
    const t=(i-a)/(b-a);
    return add(add(mul(A,(1-t)**2),mul(control,2*t*(1-t))),mul(B,t*t));
  };
  const line=[];
  for (let i=start;i<=end;i++) {
    const p=road[i],[dx,,dz]=sub(point(i+1),point(i-1));
    const right=unit([dz,0,-dx]),bank=-dot(p.normal,right)/p.normal[1];
    line[i]={...p,pos:point(i),right,bank,wl:0};
  }
  return {start,end,line};
}
