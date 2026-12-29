import {siteFrame,roadFrames,lateral,distance,mix,project} from '../frames.mjs';

// Work in plan space after intersecting the real faces. Remove loops caused
// by converging cross-sections at tight inside turns, before smoothing them.
function coherent(path,closed) {
  const kept=[];
  for (const p of path) {
    if (kept.length && distance(p.q,kept.at(-1).q)<.35) continue;
    let hit=-1;
    for (let k=Math.max(0,kept.length-125); k<kept.length-3; k++) {
      const a=kept[k].q,b=kept[k+1].q,c=kept.at(-1).q,d=p.q;
      const u=b[0]-a[0],v=b[1]-a[1],x=d[0]-c[0],z=d[1]-c[1],det=u*z-v*x;
      if (Math.abs(det)<1e-6) continue;
      const t=((c[0]-a[0])*z-(c[1]-a[1])*x)/det, w=((c[0]-a[0])*v-(c[1]-a[1])*u)/det;
      if (t>=0 && t<=1 && w>=0 && w<=1) { hit=k; break; }
    }
    if (hit>=0) kept.length=hit+1;
    kept.push(p);
  }
  const dense=[];
  for (let i=0; i<kept.length; i++) {
    const p=kept[i], next=kept[(i+1)%kept.length];
    if (i===kept.length-1 && !closed) { dense.push(p); break; }
    const n=Math.ceil(distance(p.q,next.q)/2);
    for (let j=0; j<n; j++) dense.push({...p,q:mix(p.q,next.q,j/n)});
  }
  const n=dense.length;
  const smoothed=dense.map((p,i)=>{
    if (!closed && (i===0 || i===n-1)) return p;
    let sx=0, sz=0, w=0;
    const votes={};
    for (let j=i-24; j<=i+24; j++) {
      if (!closed && (j<0 || j>=n)) continue;
      const r=dense[(j+n)%n], weight=Math.exp(-.5*((j-i)/9)**2);
      votes[r.role]=(votes[r.role]??0)+weight;
      sx+=weight*r.q[0]; sz+=weight*r.q[1]; w+=weight;
    }
    const role=Object.keys(votes).sort((a,b)=>votes[b]-votes[a])[0];
    return {...p,q:[sx/w,sz/w],role};
  });
  if (closed) smoothed.push(smoothed[0]);
  return smoothed;
}

export function contours(base,sections) {
  const {world}=siteFrame(base.meta), road=roadFrames(base), n=road.length-1;
  const trace=(side,a,b) => {
    const path=[];
    for (let i=a*8; i<=b*8; i++) {
      const j=(i+n)%n, {radius,role}=sections[side][j];
      path.push({q:lateral(road[j],side*radius),role,side,index:j});
    }
    return path;
  };
  const local=(role,points)=>points.map(([u,v])=>({q:world(u,v),role}));
  // The exterior at Bus Stop crosses several normals. On the pit side there
  // are two distinct branches, one enclosing the paddock and one separating
  // the fast lane. Keep both mouths open for the pit branch.
  // At Les Combes multiple rays hit the same outer rail in reverse order.
  // Follow the mesh in world Z through that fold (material 21).
  const lesCombes=[[1753,1616],[1761,1670],[1766,1740],[1766,1780],
    [1759,1840],[1751,1900],[1745,1960]].map(q=>({q,role:'rail'}));
  const outer=[...trace(1,0,484),...lesCombes,...trace(1,520,1337),...local('wall',[[-239,396],[-163,356],[-114,327]]),
    ...local('wall',[[-82,306],[-20,259],[57,201],[60,178],[53,154]]),...trace(1,-20,-.125)];
  const inner=[...trace(-1,112,1341),...local('rail',[[-317,174],[-295,147],[-285,111],[-270,76]]),
    ...local('wall',[[-249,48],[-222,31],[-191,25],[-145,24],[-24,17],[105,-24],[190,-89],[331,-136],
      [603,-149],[821,-154],[861,-161],[897,-176],[929,-188]])];
  // The grid has gained about nine studs on either side. Keep the fast
  // lane fixed and carry the divider around the inside of La Source.
  const divider=[...local('impact',[[-222,85],[-225,81],[-214,75],[-190,70],[-130,66],[-10,60],[72,57],[120,58],[178,60]]),
    ...local('wall',[[216,60],[1239,11.46],[1266,10],[1277,6],[1280,2],[1279,-3],[1274,-10],
      [1255,-23],[1234,-36],[1217,-48],[1206,-53]])];
  const chicane=local('impact',[[-161,155],[-136,154],[-66,152],[22,149],[51,150]]);
  const exit=local('wall',[[1057,-30],[1093,-29],[1117,-32],[1138,-40],[1150,-57],[1153,-75],
    [1146,-92],[1130,-107],[1107,-123],[1075,-144],[1038,-167]]);
  return [['outer',outer,true],['inner',inner,true],['pitDivider',divider,false],
    ['busStop',chicane,false],['pitExit',exit,false]].map(([name,path,closed])=>({
    name,closed,path:coherent(path,closed)
  }));
}

// Keep a single connected polyline. Approximate the measured horizontal
// curve and the actual ground height simultaneously. Impact blocks receive
// shorter panels, long Armco runs can be much straighter.
export function fitPath({name,path,closed},ground) {
  const line=path.map(p=>({...p,h:ground(...p.q)})), spans=[];
  for (let a=0; a<line.length-1;) {
    const A=line[a], limit=A.role==='impact'?34:156;
    let b=a+1;
    for (let j=a+2; j<line.length; j++) {
      const B=line[j], length=distance(A.q,B.q);
      if (length>limit || (length>13 && line[j-1].role!==A.role)) break;
      let ok=true;
      for (let k=a+1; k<j; k++) {
        const {t,distance:d}=project(line[k].q,A.q,B.q);
        if (d>1.35 || Math.abs(line[k].h-(A.h+t*(B.h-A.h)))>.36) { ok=false; break; }
      }
      if (!ok) break;
      b=j;
    }
    spans.push({a:A,b:line[b],role:A.role}); a=b;
  }
  return {name,closed,spans};
}
