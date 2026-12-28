import {unit, cross, dot, sub, mul, add} from '../red-bull-ring/track-geometry.mjs';
import {round} from '../red-bull-ring/geometry.mjs';

export const station = (p,d) => {
  const [rx,,rz] = p.right, t = d/Math.hypot(rx,rz);
  return [p.pos[0]+rx*t, p.pos[1]+p.bank*d, p.pos[2]+rz*t];
};
export function packed(center,w,h,l,color,right,up) {
  return [...center,w,h,l,color,...right,...up].map((n,i) => i<7 ? round(n) : Math.round(n*1e8)/1e8);
}
export const onPlane = (plane,x,z) => plane.height+plane.gx*(x-plane.x)+plane.gz*(z-plane.z);

// A tight rectangle along a chosen axis on an inclined plane. The centre of
// its footprint need not coincide with the middle of the source crossfall.
export function fittedBox(samples,plane,axis,color,thickness,drop,margin=.05) {
  const up = unit([-plane.gx,1,-plane.gz]);
  const back = unit([axis[0],plane.gx*axis[0]+plane.gz*axis[2],axis[2]]);
  const right = unit(cross(up,back));
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const [x,,z] of samples) {
    const v = [x,onPlane(plane,x,z)-drop,z], a = dot(right,v), b = dot(back,v);
    x0 = Math.min(x0,a); x1 = Math.max(x1,a);
    z0 = Math.min(z0,b); z1 = Math.max(z1,b);
  }
  const c = add(mul(right,(x0+x1)/2),mul(back,(z0+z1)/2));
  const h = onPlane(plane,0,0)-drop;
  const center = add(c,mul(up,h*up[1]-thickness/2));
  return packed(center,x1-x0+margin,thickness,z1-z0+margin,color,right,up);
}

export const pointPlane = p => ({x:p.pos[0],z:p.pos[2],height:p.pos[1],gx:-p.normal[0]/p.normal[1],gz:-p.normal[2]/p.normal[1]});
export const chord = (line,a,b) => sub(line[b],line[a]);

// Split by the actual lateral and vertical errors of a chord. This keeps
// straight edge paint narrow even when there are many small road hinges.
export function stripSpans(line,lo,hi,{length=180,horizontal=.2,vertical=.04}={}) {
  const spans=[];
  for (let a=lo; a<hi;) {
    let b=a+1;
    for (let j=a+2; j<=hi; j++) {
      const [dx,dy,dz] = chord(line,a,j), range=Math.hypot(dx,dz);
      if (range>length || range<.001) break;
      let valid=true;
      for (let k=a+1; k<j; k++) {
        const x=line[k][0]-line[a][0], y=line[k][1]-line[a][1], z=line[k][2]-line[a][2];
        const t=(x*dx+z*dz)/(range*range);
        if (t<0 || t>1 || Math.abs(x*dz-z*dx)>horizontal*range || Math.abs(y-dy*t)>vertical) { valid=false; break; }
      }
      if (!valid) break;
      b=j;
    }
    spans.push([a,b]); a=b;
  }
  return spans;
}

export function chordBox(line,a,b,normal,width,thickness,color,lift,overlap) {
  const delta = chord(line,a,b), back = unit(delta), right = unit(cross(normal,back)), up = unit(cross(back,right));
  return packed(add(mul(add(line[a],line[b]),.5),mul(up,lift-thickness/2)),width,thickness,
    Math.hypot(...delta)+overlap,color,right,up);
}
