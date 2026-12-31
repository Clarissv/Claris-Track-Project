import {add,sub,mul,unit,cross} from '../../red-bull-ring/track-geometry.mjs';
import {packed,onPlane} from '../../spa/strips.mjs';
import {world} from './profile.mjs';

// Measurements below are in the pit frame. u increases towards T1, v is
// positive on the garage side. Roof, seats and garage footprints
// were measured on GLB materials 31, 7 and 27 respectively.
function finishes(meta) {
  const colors={
    pearl:[237,235,220],stone:[187,189,182],zinc:[136,148,151],slate:[87,98,104],
    iron:[54,62,66],carbon:[28,34,38],glass:[47,84,98],sky:[106,159,172],
    ocean:[8,98,100],cobalt:[39,77,127],redLamp:[255,39,21],
    amber:[252,183,44],sail:[248,185,103],sun:[255,205,134],rib:[117,74,44],
    seat:[24,123,82],bronze:[118,97,77],mist:[181,191,175],
  };
  return {jade:15,...Object.fromEntries(Object.entries(colors).map(([name,rgb])=>[name,
    meta.palette.push({name,rgb,material:['stone','slate'].includes(name)?'Concrete':'SmoothPlastic'})]))};
}

// A part can pitch along both axes of a frame. Keep rotations orthogonal
// even where the longitudinal folds meet the slope of a grandstand roof.
function frame({push,colors},group,point) {
  function box(u,v,y,w,d,h,color,du=0,dv=0,visual=false) {
    const center=point(u,v,y);
    const a=sub(point(u+1,v,y+du),center),b=sub(point(u,v+1,y+dv),center);
    const normal=unit(cross(b,a));
    return push(group,packed(center,w*Math.hypot(...a),h,d*Math.hypot(...b),colors[color],
      unit(a),normal[1]<0?mul(normal,-1):normal),visual);
  }
  function beam(start,end,size,color) {
    const a=point(...start),b=point(...end),delta=sub(b,a),right=unit(cross([0,1,0],delta));
    return push(group,packed(mul(add(a,b),.5),size,size,Math.hypot(...delta)+size/2,
      colors[color],right,unit(cross(delta,right))));
  }
  return {box,beam};
}

function garages(proj) {
  const {point}=proj,{box:b}=frame(proj,'pitBuildings',point);
  const front=32, length=936,station=330,left=station-length/2,pitch=26;
  const bays=[];
  // Open from the fast lane to the back of every bay. The same slab runs
  // through the service area and workshop floor, without thresholds.
  b(station,94,6.5,length,2,14.5,'iron');
  b(station,92.5,5.6,length,.9,9.8,'slate');
  b(station,91.9,7.9,length,.5,.69,'jade');
  b(station,61,13.55,length+2,69,1.6,'stone');
  b(station,26.5,13.5,length+2,.8,1.8,'pearl');
  b(station,26,13.7,length+2,.4,.8,'ocean');
  b(station,32,12.2,length,3.5,1.65,'iron');
  for(let i=0;i<=36;i++) {
    const u=left+i*pitch;
    b(u,63,6.5,1.8,62,13.8,'stone');
    b(u,31.8,5.9,2.2,.65,12.3,'slate');
    b(u,31.3,1.8,2.2,.45,3.9,'jade');
    if(i===36)continue;
    const c=u+pitch/2;
    b(c,30.15,12.04,pitch-.8,.65,1.18,['jade','amber','cobalt'][Math.floor(i/2)%3]);
    b(c,56,12.65,1.25,38,.36,'pearl');
    bays.push({front:point(c,front,0),center:point(c,60,0),width:pitch-2.2,depth:59.5,height:11.35});
  }
  // Glazed suites and projecting stair towers separate the six long roofs.
  b(station,67,20.3,length,54,12.4,'stone');
  b(station,36.5,20.4,length,8,12.4,'glass');
  b(station,32.3,17,length,.6,1,'sky');
  b(station,32.3,24,length,.6,.66,'zinc');
  b(station,27,15.5,length,.49,2.6,'sky');
  b(station,27,16.92,length,.64,.38,'ocean');
  for(let j=0;j<=36;j++) b(left+j*pitch,32,20.2,.88,1.2,12.5,'pearl');
  for(let i=0;i<6;i++) {
    const u=left+78+i*156;
    b(u,60,27.05,145,73,1.8,'zinc');
    b(u,23.3,27.31,145,.85,1.84,'pearl');
    b(u,22.76,26.87,145,.48,.66,'ocean');
    b(u,67,28.3,119,56,1.6,'stone');
    b(u,88,30.2,21,10,3.5,'slate');
    b(u,88,32.1,22,11,.55,'zinc');
    for(const offset of [-47,-26,26,47]) b(u+offset,60,28.14,2.55,73,.76,'pearl');
    if(i===5)continue;
    b(u+78,62.4,21.5,12,67,15.2,'pearl');
    b(u+78,28.5,20.85,8.5,1.3,11,'sky');
    b(u+78,62,29.3,13,70,1.2,'zinc');
  }
  for(const sign of [-1,1]) {
    const u=station+sign*493;
    b(u,63,14.1,54,62,29.6,'stone');
    b(u,31.9,18,50,2.8,9.5,'glass');
    b(u,31.3,25.7,50,2,2.2,'ocean');
    b(u,61,29.1,56,67,1.65,'pearl');
    b(u,62,30.4,52,63,1.18,'zinc');
    for(let j=-2;j<=2;j++) b(u+9*j,30.3,18,.9,1,9.6,'stone');
  }
  // Race control and the projecting timing booth at the T15 end.
  b(-154,60,36.6,44,56,14,'pearl');
  b(-154,32.5,36.8,39,4,10.8,'sky');
  b(-154,57,44,47,66,1.6,'zinc');
  b(-154,41,49,30,35,9,'glass');
  b(-154,41,53.9,34,38,1.6,'pearl');
  b(-154,41,55.2,31,35,1.12,'ocean');
  for(let i=-2;i<=2;i++) b(-154+i*6.7,23.3,49,.75,.82,9,'stone');
  for(const [u,h] of [[-143,13],[-151,20],[-159,29]]) b(u,49,55+h/2,.55,.55,h,'iron');
  const plane=proj.road[0].surfacePlane;
  return {station,front,mainLength:1040,center:point(station,63,14),bays,
    axis:unit(sub(point(1,0,0),point(0,0,0))),normal:unit([-plane.gx,1,-plane.gz]),sourceMaterial:27};
}

function pitBoxes(proj,pit) {
  const {box}=frame(proj,'pitPaint',proj.point),pairs=[];
  const mark=(u,v,w,d,color)=>box(u,v,.016,w,d,.03,color,0,0,true);
  mark(pit.station,10.7,940,.54,'amber');
  for(let i=0;i<18;i++) {
    const u=pit.station+52*(i-8.5);
    for(const side of [-1,1]) {
      mark(u,20+side*6.1,29,.51,'pearl');
      mark(u+14.22,20+side*4.15,.6,4.34,'amber');
    }
    mark(u+6,20,.58,4,'amber');
    pairs.push({station:u,bays:[2*i+1,2*i+2]});
  }
  return pairs;
}

// The two rows of seats diverge with the straights. Each has an exposed
// lower bank, a glazed hospitality band and a cantilevered upper tier.
function wing(proj,face,base) {
  const angle=Math.atan(face===1?-.014:-.084),c=Math.cos(angle),s=Math.sin(angle);
  const v0=face===1?-118:-284;
  const pt=(u,v,y)=>proj.level(c*u-s*v,v0+s*u+c*v,base+y);
  const {box:b,beam}=frame(proj,'mainStand',pt);
  const start=face===1?-890:-866,end=706,length=end-start,middle=(start+end)/2;
  const run=(v,y,d,h,color)=>b(middle,face*v,y,length,d,h,color);
  run(-18,-5,40,20,'stone');
  run(-33,13,10,25,'slate');
  run(2,4,1,2.1,'ocean');
  run(-26,18,19,9,'glass');
  run(-20,22.9,36,2.7,'pearl');
  run(-2.1,23.3,1.4,.85,'jade');
  for(const [startV,startY,rows] of [[0,5,8],[-6,24,6]]) {
    for(let i=0;i<rows;i++) {
      const v=startV-i*2.8,y=startY+i*1.42;
      run(v,(startY+y)/2-.2,2.91,y-startY+.71,'stone');
      run(v,y+.54,1.96,.94,i%4===3?'ocean':'seat');
      for(let k=0;k<7;k++){
        const u=start+61+205*k+i*4.4;
        b(u,face*v,y+1.028,55,1.96,.072,'pearl');
      }
    }
  }
  const bays=52,width=length/bays,fold=2.3,tilt=.198;
  for(let i=0;i<=bays;i++) {
    const u=start+i*width;
    // A common valley rib ties each pair of sharply folded yellow panels.
    b(u,face*-9,49.2,1.28,63,2.15,'rib',0,face*tilt);
    if(i<bays) for(const direction of [-1,1]) {
      const x=u+width*(.5+direction*.25);
      b(x,face*-9,50.35,width/2+2.05,62.4,1.05,direction===1?'sail':'sun',
        -direction*fold*2/width,face*tilt);
    }
    if(i%4===0) {
      b(u,-33*face,29.5,2.55,2.6,61,'iron');
      beam([u,-33*face,33],[u,6*face,51.2],1.48,'zinc');
      beam([u,-33*face,59.5],[u,13*face,53.6],.76,'iron');
      const aisle=u+(i===0?6:i===bays?-6:0);
      b(aisle,-16*face,18.6,9.2,4,6.7,'carbon');
      b(aisle,-10.5*face,11.3,4,23,1.1,'pearl',0,-.507*face);
    }
  }
  return {frontAtOrigin:v0,length,angle,bays,rows:14,center:pt(middle,-18*face,19)};
}

// A single lower bowl joins the two straight stands around the T15 tower.
// Match the splayed ends of the wings to the semicircle at each row.
function returnSeats(proj,pt){
  const group='mainStand',n=16;
  const angular=angle=>{
    const c=Math.cos(angle),s=Math.sin(angle);
    return frame(proj,group,(u,v,y)=>pt(u*c-v*s,u*s+v*c,y));
  };
  const rows=8,outer=51,step=Math.PI/n;
  for(let k=0;k<n;k++){
    const angle=Math.PI/2+(k+.5)*step,{box}=angular(angle);
    box(outer/2,0,-3,outer+2,2*(outer+1)*Math.tan(step/2)+.8,16,'stone');
    for(let i=0;i<rows;i++){
      const r=outer-2.8*i,y=5+i*1.42,len=2*(r+1.5)*Math.tan(step/2)+.24;
      box(r,0,(y+4)/2,3,len,y-4+.15,'stone');
      const color=(k===3||k===4||k===11||k===12)?'pearl':i%4===3?'ocean':'seat';
      box(r,0,y+.54,2.04,len-.12,.94,color);
    }
    if(k%4===0)box(41,0,10.84,23,2.15,1.36,'mist',-.507);
  }
  for(const face of [1,-1]){
    const reach=face>0?53:84;
    const {box}=frame(proj,group,(u,v,y)=>pt(u,face*(v+(face>0?1.5:1.6)*u/reach),y));
    box(reach/2,33,-3,reach+1.4,40,16,'stone');
    for(let i=0;i<rows;i++){
      const r=outer-2.8*i,y=5+i*1.42;
      box(reach/2,r,(y+4)/2,reach+1,3,y-4+.15,'stone');
      box(reach/2,r,y+.54,reach+1,2,.94,i%4===3?'ocean':'seat');
      box(15+2.6*i,r,y+1.04,13,2,.09,'pearl');
    }
  }
  return {rows,sectors:n,radius:outer};
}

// The umbrella is supported above the continuous seating by a central
// drum, viewing gallery, and a pair of ribbed, upswept roof rings.
function umbrella(proj,base) {
  const center=[-937,-158],radius=84,spokes=24;
  const pt=(u,v,y)=>proj.level(center[0]+u,center[1]+v,base+y);
  const {box:b,beam}=frame(proj,'mainStand',pt);
  const step=2*Math.PI/spokes;
  for(let i=0;i<spokes;i++) {
    const a=i*step,c=Math.cos(a),s=Math.sin(a);
    const {box}=frame(proj,'mainStand',(u,v,y)=>pt(u*c-s*v,u*s+v*c,y));
    for(const [inner,outer] of [[0,35],[34,radius]]) {
      const r=(inner+outer)/2;
      box(r,0,57+.286*r,outer-inner+.68,2*outer*Math.tan(step/2)+.4,1.4,i%2?'sun':'sail',.286);
    }
    const x=Math.cos(a+step/2),z=Math.sin(a+step/2);
    beam([0,0,57.8],[x*radius,z*radius,81.75],1.28,'rib');
    beam([c*6,s*6,54.2],[c*83,s*83,80.2],1.43,'bronze');
    if(i%2===0)box(23,0,21,1.36,1.36,16,'iron');
  }
  const bowl=returnSeats(proj,pt);
  for(const [y,r,h,color] of [[4,32,23,'stone'],[34,10,50,'bronze'],[28,32,2.5,'ocean'],
    [29.5,30,1,'pearl'],[31,25,2,'seat'],[33,20,2,'seat'],[42,21,1.2,'mist'],
    [43.1,15,1.3,'iron'],[59,10,4,'iron'],[66,6,12,'slate'],[74,4,6,'slate']])
    octagon(proj,'mainStand',pt,r,y,h,color);
  b(0,0,92,1.25,1.25,37,'iron');
  for(let j=-2;j<=2;j++)for(let k=0;k<8;k++){
    const a=k*Math.PI/4,c=Math.cos(a),s=Math.sin(a),r=5.3-.62*j*j;
    const {box}=frame(proj,'mainStand',(u,v,y)=>pt(u*c-v*s,u*s+v*c,y));
    box(r,0,88+2*j,.27,r*.88,.23,'zinc');
    if(k%2===0)box(r/2,0,88+2*j,r+.24,.32,.29,'iron');
  }
  for(const k of [-1,1])for(const side of [-1,1])beam([0,0,88],[k*2.15,side*2.15,84],.36,'iron');
  return {sourceMaterial:31,center:pt(0,0,57),radius,spokes,bowl};
}

function octagon(proj,group,point,radius,y,h,color) {
  for(let i=0;i<4;i++) {
    const c=Math.cos(i*Math.PI/4),s=Math.sin(i*Math.PI/4);
    const {box}=frame(proj,group,(u,v,z)=>point(u*c-v*s,u*s+v*c,z));
    // Tiny differences in height keep the shared central area free of flicker.
    box(0,0,y+i*.004,2*radius*Math.cos(Math.PI/8),2*radius*Math.sin(Math.PI/8),h,color);
  }
}

// Letter strokes face cars arriving from the final corner. Positive v is
// the driver's right on the grid, so the lettering reads from low to high v.
function gantry(proj) {
  const u=-96,v=-54,{point}=proj;
  const {box:b,beam}=frame(proj,'gantry',point);
  for(const side of [-103,-21.05]) {
    b(u,side,1,4,2.23,8,'stone');
    for(const x of [-1.52,1.52]) b(u+x,side,13,1.32,1.95,24,'zinc');
    b(u,side,11.8,3.3,1.2,19,'iron');
  }
  b(u,-62.3,22,4.2,84.4,8.9,'ocean');
  b(u,-62.3,26.5,4.8,85.4,.84,'pearl');
  b(u,-62.3,17.6,4.8,85.4,.72,'jade');
  for(const sign of [-1,1]){
    const x=sign<0?-89.7:-28;
    for(const [i,color] of ['jade','pearl','amber'].entries()) b(u-2.19,x,24.4-i*2.45,.42,12,1.86,color);
  }
  const glyphs=[
    [[4,6],[0,6],[0,3],[4,3],[4,0],[0,0]],
    [[4,6],[0,6],[0,0],[4,0],null,[0,3],[3.4,3]],
    [[0,0],[0,6],[4,6],[4,3],[0,3]],
    [[0,0],[2,6],[4,0],null,[.84,2.4],[3.16,2.4]],
    [[0,0],[0,6],[4,0],[4,6]],
    [[4,6],[0,6],[0,0],[4,0],[4,3],[2.7,3]],
  ];
  for(const [i,path] of glyphs.entries()) {
    const at=([x,y])=>[u-2.29,v-17.5+i*6.2+x,19+y];
    for(let j=1;j<path.length;j++) {
      const a=path[j-1],c=path[j];
      if(!a||!c) continue;
      if(a[0]===c[0]) b(...at([a[0],(a[1]+c[1])/2]),.72,.77,Math.abs(a[1]-c[1])+.34,'pearl');
      else if(a[1]===c[1])b(...at([(a[0]+c[0])/2,a[1]]),.76,Math.abs(a[0]-c[0])+.37,.78,'pearl');
      else beam(at(a),at(c),.78,'pearl');
    }
  }
  b(u,v,16,2.95,14.4,4.2,'carbon');
  for(let i=-2;i<=2;i++)for(const h of [15.15,16.87]) b(u-1.61,v+i*2.72,h,.52,1.35,1.24,'redLamp');
  return {station:u,center:point(u,v,0),spanStuds:81.95,lights:10,sourceMaterial:84};
}

// The outside seats (material 7) occur only at the two ends of the site.
// Keep the segmented front around T1 and the long counter-straight terrace.
// On the far hill, material 35 follows a separate curved, covered bank.
function spectatorAreas(proj) {
  const stands=[];
  function section(a,b,hill=false) {
    const [x,z]=a,dx=b[0]-x,dz=b[1]-z,length=Math.hypot(dx,dz);
    const c=dx/length,s=dz/length,depth=hill?38:53;
    const local=(u,v)=>[x+dx/2+c*u-s*v,z+dz/2+s*u+c*v];
    const heights=[];
    for(let i=0;i<=8;i++)for(let j=0;j<=3;j++)
      heights.push(proj.ground(...world(...local((i/8-.5)*length,depth*j/3))));
    const high=Math.max(...heights),low=Math.min(...heights);
    const top=high+(hill?1:5),base=low-4;
    const pt=(u,v,y)=>proj.level(...local(u,v),top+y);
    const {box,beam}=frame(proj,'outerStands',pt);
    box(0,depth/2,(base-top)/2,length,depth,top-base,'stone');
    if(hill) {
      box(0,depth/2,3.4,length,depth,7,'slate',0,.16);
      box(0,depth/2,22,length+3,depth+7,1.85,'zinc',0,-.055);
      box(0,-3.5,22.8,length+3,1.3,1.54,'pearl');
      for(const k of [-1,1]) {
        const u=k*.33*length;
        box(u,depth-7,14,1.72,1.72,28.4,'iron');
        beam([u,depth-7,27],[u,1,22.6],.79,'iron');
      }
    } else {
      box(0,depth-3,12,length,6,25,'slate');
      box(0,.1,0,length,1.4,2.1,'jade');
      for(let i=0;i<11;i++) {
        const v=i*4.6+2.3,y=i*2.22+1.1;
        box(0,v,y/2-.12,length,4.75,y+.31,'stone');
        box(0,v,y+.42,length-.3,3.52,1.12,i===5?'pearl':i<5?'seat':'ocean');
      }
      for(const k of [-1,0,1]) {
        const u=k*.32*length;
        box(u,25,13.32,3.5,51,1.25,'pearl',0,.483);
        box(u,depth-3,35,1.86,1.8,24,'iron');
        beam([u,depth-3,33],[u,9,43.2],1.35,'zinc');
      }
      box(0,25,42,length+1,62,1.72,'stone',0,-.092);
      box(0,-6,44.9,length+1,1.4,2.6,'jade');
    }
    stands.push({front:[a,b],center:pt(0,depth/2,hill?12:20),length,rows:hill?0:11,
      sourceMaterial:hill?35:7});
  }
  section([-1603,-65],[-1430,217]);
  section([1792,59],[1794,-101]);
  section([1731,168],[1791,62]);
  section([1596,334],[1729,171]);
  const rim=[[-585,-670],[-601,-821],[-604,-976],[-584,-1116],[-535,-1257],
    [-453,-1371],[-352,-1456],[-233,-1512],[-103,-1531]];
  for(let i=rim.length-1;i>0;i--)section(rim[i],rim[i-1],true);
  return stands;
}

export function addArchitecture(project) {
  const {plan:{meta},road}=project,plane=road[0].surfacePlane;
  const level=(u,v,y)=>{const [x,z]=world(u,v);return [x,y,z];};
  const point=(u,v,y)=>level(u,v,onPlane(plane,...world(u,v))-.03+y);
  const proj={...project,point,level,colors:finishes(meta)};
  const pit=garages(proj),boxes=pitBoxes(proj,pit);
  const base=point(0,-155,0)[1];
  const wings=[1,-1].map(side=>wing(proj,side,base));
  const main={center:level(-92,-190,base+18),wings,sourceMaterials:[7,31,33]};
  meta.buildings={pit,main,canopy:umbrella(proj,base)};
  meta.outerStands=spectatorAreas(proj);
  meta.circuitDetails={...meta.circuitDetails,pitBoxes:boxes,gantry:gantry(proj)};
}
