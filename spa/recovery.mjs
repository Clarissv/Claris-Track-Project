import {createSurfaceConstraint} from '../red-bull-ring/bulk-terrain.mjs';
import {siteFrame} from './frames.mjs';
import {sub} from '../red-bull-ring/track-geometry.mjs';
import {station,fittedBox} from './strips.mjs';

export function addRecovery({plan,road,pit,push},sections) {
  const {meta,parts} = plan, {groups} = meta;
  const roads = [...groups.asphalt,...groups.pitLane].map(i => parts[i]);
  const fit = createSurfaceConstraint({parts:roads},.011,false,true);
  const spans=[], aprons=[], counts={};
  function emit(p,kind,start,end,side=0) {
    const fixed = fit([p]);
    const index = push('terrain',fixed.parts[0]);
    spans.push({index,kind,start,end,side});
    counts[kind]=(counts[kind]??0)+1;
    return index;
  }
  const n=road.length-1;
  // Extend the exact driving planes beneath BOTH sides. Cover the complete
  // paved and gravel footprint and enough grass to support the wall foot.
  const widths={};
  for (const side of [-1,1]) {
    const w=sections[side].map(s => Math.max(74,s.radius+15,s.outer+18,s.paved+18));
    for (let pass=0; pass<2; pass++) {
      for (let i=1; i<=n; i++) w[i]=Math.max(w[i],w[i-1]-1.3);
      for (let i=n-1; i>=0; i--) w[i]=Math.max(w[i],w[i+1]-1.3);
      w[n]=w[0]=Math.max(w[n],w[0]);
    }
    widths[side]=w;
  }
  function endOfSpan(a,line,maxTurn,length,until) {
    let b=a+1;
    while (b<line.length-1 && line[b].surfacePlane?.id===line[a].surfacePlane?.id && line[b+1].s-line[a].s<=length) {
      const u=line[a].right, v=line[b+1].right;
      if (Math.abs(u[0]*v[2]-v[0]*u[2])>maxTurn || until?.(b,b+1)) break;
      b++;
    }
    return b;
  }
  for (let a=0; a<n;) {
    const b=endOfSpan(a,road,.135,175), samples=[];
    for (let i=a; i<=b; i++) samples.push(station(road[i],-widths[-1][i]),station(road[i],widths[1][i]));
    // Beyond a crest two neighbouring verge rectangles overlap the fitted
    // pavement at different grades. Leave headroom under the wider apron.
    const paved=sections[-1][a].paved || sections[1][a].paved || sections[-1][a].outer || sections[1][a].outer;
    const p=fittedBox(samples,road[a].surfacePlane,sub(road[b].pos,road[a].pos),5,.45,paved?.18:.113,.18);
    emit(p,'verge',a,b); a=b;
  }
  for (let a=0; a<pit.length-1;) {
    const b=endOfSpan(a,pit,.15,160), samples=[];
    for (let i=a; i<=b; i++) samples.push(station(pit[i],-43),station(pit[i],43));
    emit(fittedBox(samples,road[0].surfacePlane,sub(pit[b].pos,pit[a].pos),5,.4,.17,.16),'pitVerge',a,b);
    a=b;
  }
  for (const side of [-1,1]) for (const kind of ['paved','gravel']) {
    const row=sections[side], paved=kind==='paved';
    const radius=q=>paved?q.paved:q.outer;
    const inner=(q,i)=>paved?(side===1?road[i].wr:road[i].wl)-1.2:q.inner;
    const style=q=>paved?q.paint:8;
    const cross=(i,q) => [station(road[i],side*inner(q,i)),station(road[i],side*radius(q))];
    for (let a=0; a<n;) {
      const s=row[a];
      if (!radius(s)) { a++; continue; }
      const b=endOfSpan(a,road,.09,112,(i,j) => !radius(row[i]) || style(row[i])!==style(s) ||
        Math.abs(radius(row[j])-radius(s))>7 || Math.abs(inner(row[j],j)-inner(s,a))>4);
      const samples=[];
      for (let i=a; i<=b; i++) samples.push(...cross(i,radius(row[i])?row[i]:row[i-1]));
      const plane=road[a].surfacePlane, axis=sub(road[b].pos,road[a].pos);
      const p=fittedBox(samples,plane,axis,style(s),.29,paved?.032:.054,.13);
      const index=emit(p,kind,a,b,side);
      // Independently audit narrow intervals of the *requested* footprint,
      // including eight studs outside, even where rectangles were merged.
      for (let i=a; i<b; i+=6) {
        const j=Math.min(b,i+6), points=samples.slice(2*(i-a),2*(j-a+1));
        aprons.push({side,start:i,end:j,sourceIndex:index,part:fittedBox(points,plane,sub(road[j].pos,road[i].pos),style(s),.29,.04)});
      }
      a=b;
    }
  }
  // Pit box, fast lane shoulder and the garage apron share the pit plane.
  for (let a=0; a<pit.length-1;) {
    const b=endOfSpan(a,pit,.12,145), samples=[];
    for (let i=a; i<=b; i++) {
      const u=pit[i].s, fade=Math.max(0,Math.min(1,(u-350)/145,(1415-u)/95));
      samples.push(station(pit[i],-16-43*fade),station(pit[i],16+16*fade));
    }
    emit(fittedBox(samples,road[0].surfacePlane,sub(pit[b].pos,pit[a].pos),11,.3,.028,.14),'pitApron',a,b);
    a=b;
  }
  // Complete the escape roads where radial sweeps fold over themselves.
  // Model 84 continues past the blue carpet at Les Combes, with a strip
  // of grass between the access route and the main racing surface.
  const {world}=siteFrame(meta);
  function apron(a,b,width,color,start,end,local=false) {
    if (Math.hypot(b[0]-a[0],b[1]-a[1])>315) {
      const middle=[(a[0]+b[0])/2,(a[1]+b[1])/2];
      apron(a,middle,width,color,start,end,local);
      apron(middle,b,width,color,start,end,local);
      return;
    }
    const [x,z]=local?world(...a):a, [u,v]=local?world(...b):b;
    const dx=u-x,dz=v-z,factor=width/(2*Math.hypot(dx,dz)),points=[];
    for (const [px,pz] of [[x,z],[u,v]]) for (const k of [-1,1]) points.push([px+k*dz*factor,0,pz-k*dx*factor]);
    const p=fittedBox(points,road[start*8].surfacePlane,[dx,0,dz],color,.3,color===8?.018:.045,.11);
    emit(p,color===8?'gravel':'paved',start*8,end*8,1);
  }
  apron([1720,1669],[1736,1809],26,12,490,511);
  apron([1736,1806],[1711,2010],25,12,490,521);
  apron([1681,1710],[1667,1831],77,12,490,506);
  apron([1656,1811],[1587,1914],69,12,497,513);
  apron([1323,93],[1385,27],51,11,73,79,true);
  apron([1361,73],[1388,14],38,11,74,79,true);
  apron([-176,169],[-42,169],52,11,1358,1367,true);
  apron([-121,196],[-92,275],56,11,1354,1364,true);
  // The GLB Bus Stop gravel bed stretches from the short return wall to
  // the diagonal outside boundary. Narrow bands preserve its tapered ends.
  for (let i=0; i<56; i++) {
    const u=-110+2.5*i, top=153-.042*u, bottom=Math.min(242+(u+54)*1.74,208-(u+11)*.695);
    if (bottom>top) apron([u,top],[u,bottom],2.55,8,1366,1382,true);
  }
  apron([-91,282],[42,184],40,11,1350,1380,true);
  apron([-110,245],[-6,175],69,11,1350,1380,true);
  apron([-112,281],[-59,231],53,11,1350,1380,true);
  apron([-170,40],[90,24],22,11,1365,1388,true);
  apron([60,25],[221,-38],49,11,1386,1396,true);
  apron([153,-37],[278,-78],48,11,1390,1400,true);
  apron([220,-91],[319,-104],36,11,1395,1400,true);
  apron([154,79],[1115,33],36,11,1396,60,true);
  apron([72,123],[932,83],24,11,1396,44,true);
  apron([-138,64],[178,52],29,11,1367,1392,true);
  apron([1130,-82],[1218,-34],47,11,77,97,true);
  apron([1089,-107],[1160,-84],36,11,96,100,true);
  meta.apronReferences=aprons;
  meta.terrain={basePartCount:groups.terrain[0],edgeSpans:spans,counts,shoulderWidthStuds:40,pitShoulderWidthStuds:20};
  return widths;
}
