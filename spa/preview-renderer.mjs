import {boxBasis} from '../red-bull-ring/geometry.mjs';
import {dot,unit,cross} from '../red-bull-ring/track-geometry.mjs';
import {encodePng} from '../red-bull-ring/mesh-geometry.mjs';

const sun=unit([-.54,1,.43]),side=unit(cross([0,1,0],sun));
const light={right:side,up:cross(sun,side),forward:sun};

// Offline orthographic rasterizer. Both it and the interactive viewer use
// the exact same instances, including the sloping ground and native proxies.
export function renderer(scene) {
  const triangles=[];
  for (const [name,parts] of Object.entries(scene.groups)) for (const p of parts) {
    const {right,up,back}=boxBasis(p), mesh=scene.shapes[p[13]??0], color=scene.colors[p[6]-1];
    const rotate=(x,y,z)=>[0,1,2].map(k=>x*right[k]+y*up[k]+z*back[k]);
    for (let i=0;i<mesh.length;i+=18) {
      const normal=unit(rotate(mesh[i+3]/p[3],mesh[i+4]/p[4],mesh[i+5]/p[5]));
      const bright=.54+.24*normal[1]+.26*Math.max(0,dot(normal,sun));
      for (const j of [i,i+6,i+12]) {
        const v=rotate(mesh[j]*p[3],mesh[j+1]*p[4],mesh[j+2]*p[5]);
        triangles.push(p[0]+v[0],p[1]+v[1],p[2]+v[2]);
      }
      triangles.push(...normal,...color.map(v=>v*bright),name==='marker'?1:0);
    }
  }
  const data=Float32Array.from(triangles);triangles.length=0;
  function pass(target,view,w,h,scale,pixels,marker) {
    const {right:r,up:u,forward:f}=view;
    const buffer=new Float32Array(w*h).fill(-Infinity);
    const ox=w*.5-dot(target,r)*scale,oy=h*.5+dot(target,u)*scale,oz=dot(target,f);
    const x=j=>ox+scale*(data[j]*r[0]+data[j+1]*r[1]+data[j+2]*r[2]);
    const y=j=>oy-scale*(data[j]*u[0]+data[j+1]*u[1]+data[j+2]*u[2]);
    const z=j=>data[j]*f[0]+data[j+1]*f[1]+data[j+2]*f[2]-oz;
    for (let i=0;i<data.length;i+=16) {
      if (!marker && data[i+15]) continue;
      if (data[i+9]*f[0]+data[i+10]*f[1]+data[i+11]*f[2]<=0) continue;
      const ax=x(i),bx=x(i+3),cx=x(i+6);
      const x0=Math.max(0,Math.floor(Math.min(ax,bx,cx))),x1=Math.min(w-1,Math.ceil(Math.max(ax,bx,cx)));
      if (x0>x1) continue;
      const ay=y(i),by=y(i+3),cy=y(i+6);
      const y0=Math.max(0,Math.floor(Math.min(ay,by,cy))),y1=Math.min(h-1,Math.ceil(Math.max(ay,by,cy)));
      if (y0>y1) continue;
      const den=(by-cy)*(ax-cx)+(cx-bx)*(ay-cy);
      if (Math.abs(den)<1e-8) continue;
      const a=(by-cy)/den,b=(cx-bx)/den,c=(cy-ay)/den,d=(ax-cx)/den;
      const az=z(i),bz=z(i+3),cz=z(i+6);
      for (let row=y0;row<=y1;row++) {
        let A=a*(x0+.5-cx)+b*(row+.5-cy),B=c*(x0+.5-cx)+d*(row+.5-cy);
        for (let col=x0;col<=x1;col++,A+=a,B+=c) {
          if (A<-1e-7||B<-1e-7||A+B>1.0000001) continue;
          const at=row*w+col,depth=cz+A*(az-cz)+B*(bz-cz);
          if (buffer[at]>=depth) continue;
          buffer[at]=depth;
          if (pixels) {
            pixels[at*3]=data[i+12];pixels[at*3+1]=data[i+13];pixels[at*3+2]=data[i+14];
          }
        }
      }
    }
    return buffer;
  }
  return (width,height,view)=>{
    const w=width*2,h=height*2,scale=w/view.span,target=view.target;
    const res=3072, s=res/(view.span*1.48+144);
    const shade=pass(target,light,res,res,s,null,false);
    const pixels=new Uint8ClampedArray(3*w*h),depth=pass(target,view,w,h,scale,pixels,view.marker);
    const output=Buffer.alloc(width*height*4);
    const axis=v=>[dot(view.right,v)/scale,dot(view.up,v)/scale,dot(view.forward,v)];
    const dx=axis(light.right),dy=axis(light.up),dz=axis(light.forward);
    const bias=.085+.55/s;
    for (let row=0;row<h;row+=2) for (let col=0;col<w;col+=2) {
      let red=0,green=0,blue=0;
      for (let a=0;a<2;a++) for (let b=0;b<2;b++) {
        const i=(row+b)*w+col+a, z=depth[i];
        if (z===-Infinity) {red+=21;green+=35;blue+=40;continue;}
        const x=col+a+.5-w/2,y=h/2-row-b-.5;
        const u=Math.floor((dx[0]*x+dx[1]*y+dx[2]*z)*s+res/2);
        const v=Math.floor(res/2-(dy[0]*x+dy[1]*y+dy[2]*z)*s);
        const inShadow=u>=0 && v>=0 && u<res && v<res && shade[v*res+u]>dz[0]*x+dz[1]*y+dz[2]*z+bias;
        red+=pixels[3*i]*(inShadow?.63:1);green+=pixels[3*i+1]*(inShadow?.69:1);blue+=pixels[3*i+2]*(inShadow?.76:1);
      }
      const at=row*w+col*2;
      output[at]=Math.round(red/4);output[at+1]=Math.round(green/4);output[at+2]=Math.round(blue/4);output[at+3]=255;
    }
    return encodePng(width,height,output);
  };
}

export function orbit(target,span,yaw,pitch,marker=false) {
  const c=Math.cos(yaw),s=Math.sin(yaw),t=Math.cos(pitch),r=Math.sin(pitch);
  return {target,span,yaw,pitch,marker,right:[c,0,-s],up:[-s*r,t,-c*r],forward:[s*t,r,c*t]};
}
