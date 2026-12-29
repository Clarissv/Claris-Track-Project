import {boxBasis,boxCorners} from '../red-bull-ring/geometry.mjs';
import {cross,sub,unit} from '../red-bull-ring/track-geometry.mjs';
import {collisionSampler} from '../red-bull-ring/surface-audit.mjs';
import {packed} from './strips.mjs';

// Instance geometry for offline inspection. Catalog meshes stay in the game.
// All local shapes share the same unit bounds and the scene uses plan studs.
function shapes() {
  const cube=boxCorners([0,0,0,1,1,1,1,1,0,0,0,1,0]);
  function face(a,b,c) {
    const n=unit(cross(sub(b,a),sub(c,a)));
    return [a,b,c].flatMap(v=>[...v,...n]);
  }
  const block=[[1,3,7,5],[0,4,6,2],[2,6,7,3],[0,1,5,4],[4,5,7,6],[0,2,3,1]]
    .flatMap(([a,b,c,d])=>[...face(cube[a],cube[b],cube[c]),...face(cube[a],cube[c],cube[d])]);
  // Rings with offset vertices give crowns a broken silhouette at low angles.
  function crown(n,rings) {
    const layers=rings.map(([y,radius],j)=>Array.from({length:n},(_,i)=>{
      const theta=(i+.21*j)*Math.PI*2/n, r=radius*(.93+.07*Math.sin(i*9+j*5));
      return [Math.cos(theta)*r,y+Math.sin(7*i+j)*r*.081,Math.sin(theta)*r];
    }));
    const triangles=[];
    for (let k=1;k<layers.length;k++) for (let i=0;i<n;i++) {
      const j=(i+1)%n,[a,b]=[layers[k-1],layers[k]];
      if (rings[k-1][1]) triangles.push(...face(a[i],b[i],a[j]));
      if (rings[k][1]) triangles.push(...face(a[j],b[i],b[j]));
    }
    return triangles;
  }
  return [block,crown(8,[[-.5,0],[-.37,.32],[-.07,.5],[.26,.42],[.46,.2],[.5,0]]),
    crown(7,[[-.5,0],[-.39,.5],[-.08,.32],[-.14,.39],[.18,.21],[.12,.26],[.5,0]])];
}

export function previewScene(base,walls) {
  const {meta}=base, anchor=meta.placementAnchor, [x,,z]=anchor.position;
  const colors=[...meta.palette,...walls.meta.palette].map(p=>p.rgb);
  const groups={};
  for (const [name,ids] of Object.entries(meta.groups)) groups[name]=ids.map(i=>base.parts[i]);
  groups.grassPlate=[[x,-meta.settings.groundClearance-.5,z,400,1,400,6,1,0,0,0,1,0]];
  groups.barriers=walls.meta.catalogRoles[0].partIndices.map(i=>walls.parts[i].map((v,k)=>k===6?v+meta.palette.length:v));
  const foliage=groups.woodland=[], ground=collisionSampler(groups.terrain);
  const bark=colors.push([82,64,47]), pine=colors.length+1;
  colors.push([36,70,46],[36,82,47],[44,83,49],[40,72,50],[46,91,53],[46,76,44]);
  const leaf=colors.length+1;
  colors.push([62,100,47],[65,105,51],[55,94,49],[68,107,51],[72,111,54],[48,90,54]);
  let seed=1932;
  const rnd=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  const plant=(x,z,h,w,d,kind)=>{
    const y=ground(x,z),theta=rnd()*Math.PI*2;
    const axis=[Math.cos(theta),0,Math.sin(theta)], up=[0,1,0];
    const shrub=kind==='Others107', evergreen=kind==='Others102', tall=kind==='Tree1';
    const stem=shrub?0:evergreen?.21:tall?.12:.23, trunk=Math.max(.75,h*.048);
    if (!shrub) foliage.push(packed([x,y+h*.21-.45,z],trunk,.46*h+1.5,trunk,bark,axis,up));
    const color=(evergreen||tall?pine:leaf)+Math.floor(rnd()*6);
    const shape=evergreen?2:1;
    foliage.push([...packed([x,y+h*(1+stem)/2-.15,z],w,(1-stem)*h,d,color,axis,up),shape]);
  };
  for (const i of walls.meta.groups.vegetation) {
    const p=walls.parts[i], name=walls.meta.palette[p[6]-1].name, {right,back,up}=boxBasis(p);
    const [w,h,d]=p.slice(3,6),q=k=>p[k]-up[k]*h/2;
    if (name==='Others97') {
      // A patch of mixed woodland represents ONE grove in the actual plan.
      for (let a=-3;a<=3;a++) for (let b=-1;b<=1;b++) {
        const u=(a+(rnd()-.5)*.6)*w*.135,v=(b+(rnd()-.5)*.8)*d*.29;
        const kind=rnd()<.27?'Others102':'Others108',size=h*(kind==='Others102'?.42:.66)*(.81+rnd()*.31);
        plant(q(0)+u*right[0]+v*back[0],q(2)+u*right[2]+v*back[2],h*(.64+.36*rnd()),size,size,kind);
      }
    } else if (name==='Others107') {
      for (let j=-2;j<=2;j++) plant(q(0)+j*right[0]*w*.17,q(2)+j*right[2]*w*.17,h*(.77+.23*rnd()),w*.35,d*.84,name);
    } else plant(q(0),q(2),h,w,d,name);
  }
  groups.marker=[[x,anchor.roadHeight+2,z,6,4,6,colors.push([255,88,30]),1,0,0,0,1,0]];
  return {groups,colors,shapes:shapes(),objects:walls.meta.audit.combinedObjects,props:walls.meta.groups.vegetation.length,
    routeMetres:meta.lapLengthMetres,studsPerMetre:meta.studsPerMetre};
}
