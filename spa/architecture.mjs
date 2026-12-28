import {add,sub,mul,unit,cross} from '../red-bull-ring/track-geometry.mjs';
import {pitFrame} from './frames.mjs';
import {packed,onPlane} from './strips.mjs';

export function finishes(meta) {
  if (meta.finishes) return meta.finishes;
  const colors={
    limestone:[205,201,189], fascia:[235,234,226], zinc:[145,154,158], roof:[83,90,92],
    shadow:[41,47,51], column:[177,181,178], teal:[29,94,90], glazing:[57,94,111],
    lightGlass:[110,153,169], window:[39,66,82], iron:[72,78,81], seat:[178,42,46],
    ochre:[245,188,44], amber:[209,105,31], lamp:[255,42,25], whiteLine:[240,239,229],
    slate:[109,119,122], rubber:[44,45,44], grassTrim:[37,142,87],
  };
  const result={};
  for (const [name,rgb] of Object.entries(colors)) {
    const material=['lamp','ochre','seat','whiteLine','grassTrim','rubber'].includes(name)?'SmoothPlastic':'Concrete';
    result[name]=meta.palette.push({name,rgb,material});
  }
  return meta.finishes=result;
}

// A building frame follows the actual grade of its foundation. The two axes
// are along the facade and towards the back of the building respectively.
function frame(proj,group,center,forward,back,gradeU,gradeV) {
  const colors=finishes(proj.plan.meta);
  const pos=(u,v,y)=>[center[0]+u*forward[0]+v*back[0],center[1]+gradeU*u+gradeV*v+y,
    center[2]+u*forward[2]+v*back[2]];
  const axis=unit([forward[0],gradeU,forward[2]]);
  const normal=unit([-forward[0]*gradeU-back[0]*gradeV,1,-forward[2]*gradeU-back[2]*gradeV]);
  function block(u,v,y,w,d,h,color,visual=false,tilt=0) {
    const up=tilt ? unit(sub(normal,mul(unit(cross(axis,normal)),tilt*Math.sign(cross(axis,normal)[0]*back[0]+cross(axis,normal)[2]*back[2])))) : normal;
    return proj.push(group,packed(pos(u,v,y),w,h,d,colors[color]??color,axis,up),visual);
  }
  function strut(a,b,width,color) {
    const A=pos(...a),B=pos(...b),dir=unit(sub(B,A));
    const right=unit(cross([0,1,0],dir));
    return proj.push(group,packed(mul(add(A,B),.5),width,width,Math.hypot(...sub(B,A)),colors[color],right,unit(cross(dir,right))));
  }
  return {pos,block,strut,axis,normal};
}

function paddockFrame(proj,group,u,v,slope,depth) {
  const {world,forward,across}=pitFrame(proj.plan.meta),plane=proj.road[0].surfacePlane;
  const [x,z]=world(u,v), along=unit(add(forward,mul(across,slope)));
  const back=mul(unit(sub(across,mul(forward,slope))),depth);
  const grade=q=>plane.gx*q[0]+plane.gz*q[2];
  return frame(proj,group,[x,onPlane(plane,x,z),z],along,back,grade(along),grade(back));
}

function pitBuilding(proj,reference) {
  const {local}=pitFrame(proj.plan.meta), [cx,cz]=reference.center, [u,v]=local([cx,0,cz]);
  // Move the front far enough back for the wider custom lane and pit boxes.
  const front=v-11, f=paddockFrame(proj,'pitBuildings',u,front,0,-1);
  const {block:b,pos,strut}=f, bays=32, pitch=24.25, half=bays*pitch/2, depth=50;
  // A continuous, open lower floor. The apron itself is the driving surface.
  b(0,depth,6.8,2*half+2,2,14.3,'shadow');
  b(0,depth-1.32,5.3,2*half,.7,9.4,'slate');
  b(0,depth-1.8,7.8,2*half,.4,.54,'ochre');
  b(0,24,13.55,2*half+3,56,1.55,'fascia');
  b(0,-4.18,13.55,2*half+3,.47,1.56,'iron');
  b(0,-4.36,13.84,2*half+3,.32,.43,'teal');
  const stalls=[];
  for (let i=0; i<=bays; i++) {
    const x=i*pitch-half;
    b(x,25,6.51,1.78,50,13.6,'column');
    b(x,-.25,6.47,1.85,.71,13.36,'iron');
    b(x,-.64,1.25,1.88,.24,2.74,'ochre');
    if (i===bays) continue;
    const c=x+pitch/2, sector=Math.floor(i/4), accent=sector%2?'seat':'ochre';
    b(c,.42,12.01,pitch-1.65,2.4,1.5,'iron');
    b(c,-.95,12.1,pitch-1.84,.44,.75,accent);
    b(c,-.98,11.58,pitch-1.84,.52,.31,'shadow');
    b(c,25,12.7,1.4,36,.22,'fascia');
    stalls.push({center:pos(c,23,0),front:pos(c,0,0),width:pitch-1.78,height:11.2,depth:48});
  }
  // Hospitality ribbons with projecting sunshades and recessed terrace gaps.
  b(0,35,20.12,2*half+1,34,12,'limestone');
  b(0,30,18.53,2*half,41,7.4,'glazing');
  b(0,8.52,14.77,2*half+2,3.3,1.3,'fascia');
  b(0,7.55,21.75,2*half+2,4.7,.86,'teal');
  b(0,22,22.87,2*half+5,60,1.38,'fascia');
  b(0,-7.87,22.24,2*half+6,1.1,.57,'zinc');
  b(0,-2.4,15.96,2*half+2,.35,2.8,'lightGlass');
  b(0,-2.45,17.45,2*half+2,.45,.32,'teal');
  for (let j=0; j<=64; j++) {
    const x=-half+j*pitch/2;
    b(x,9.38,18.31,.57,.77,7.2,'zinc');
    if (j%2===0) b(x,-2.4,16.04,.48,.56,2.82,'iron');
  }
  for (let j=0; j<5; j++) {
    const x=half-56-j*123, length=j===4?114:119;
    b(x,29,27.25,length,44,8.25,'shadow');
    b(x,6.75,27.37,length,.72,6.48,j%2?'window':'glazing');
    b(x,50.95,27.35,length,1,6.45,'glazing');
    b(x,26,31.91,length+2,55.6,1.7,'roof');
    b(x,-1.92,31.67,length+2,.65,1.49,'zinc');
    b(x,25,32.83,length+1,54,.3,'slate');
    b(x,42,34.3,26,12,3.6,'column');
    b(x,42,36.2,27,13,.53,'zinc');
    for (let k=-5; k<=5; k++) b(x+length*k/11,6.18,27.56,.6,.71,7.24,'iron');
  }
  for (const x of [-373,-254,-134,-14,106,226,346]) {
    b(x,-1.92,19.1,2.4,6.4,10.1,'column');
    b(x,51.8,16.8,5,5.7,34.5,'limestone');
    b(x,51.8,34.2,6.5,7.3,1,'zinc');
    strut([x,-4,14],[x,-9,22.5],.63,'iron');
  }
  // Stepped, glazed race control with overhanging timing booth and rooftop radios.
  b(-340,24,27.83,114,54,9.65,'limestone');
  b(-340,-3.42,27.98,114,3.3,6.65,'lightGlass');
  b(-340,-5.33,24.57,116,.67,1.44,'teal');
  b(-340,18,33.36,119,66,1.72,'fascia');
  b(-340,17,34.55,118,65,.64,'zinc');
  for (let j=-6; j<=6; j++) b(-340+j*8.6,-5.23,28.28,.74,.79,7.4,'fascia');
  b(-315,3,37.3,39,34,5.3,'window');
  b(-315,3,40.29,43,38,1.1,'roof');
  for (let j=-3; j<=3; j++) b(-315+j*6.24,-14,37.47,.5,.45,4.9,'zinc');
  for (const [x,height] of [[-360,12],[-351,7],[-304,11]]) b(x,14,34.6+height/2,.36,.36,height,'iron');
  for (const sign of [-1,1]) {
    const x=sign*(half+14.4);
    b(x,24,12.5,27,51,26.4,'limestone');
    b(x,-2.02,18.9,26,1.23,7.9,'glazing');
    b(x,24,26.14,29,54,1.4,'roof');
    b(x,24,27.1,28,53,.56,'zinc');
    for (let i=-1; i<=1; i++) b(x+i*8,-2.42,18.9,.7,1,8,'column');
    for (let i=0; i<6; i++) b(x+sign*13.6,5+i*7,12.9,.82,1.26,26,'fascia');
  }
  return {sourceMaterial:17,center:pos(0,25,15),front,station:u,angle:0,bays:stalls,
    mainLength:half*2+56,axis:f.axis,normal:f.normal,garageDepth:depth};
}

function mainStand(proj,reference) {
  const [x,z]=reference.center, {local}=pitFrame(proj.plan.meta), [u,v]=local([x,0,z]);
  const slope=Math.tan(proj.plan.meta.pitLayout.garageAngle-reference.angle);
  const {block:b,pos,strut}=paddockFrame(proj,'mainStand',u,v,slope,1);
  const length=reference.size[0], half=length/2, rows=16, section=length/4;
  b(0,0,2.2,length,59,7.9,'column');
  b(0,27,21.8,length,3,34,'zinc');
  b(0,-30.4,5.9,length,2.2,1.6,'teal');
  b(0,-31.6,2.44,length,.52,5.61,'limestone');
  for (let i=0; i<rows; i++) {
    const y=7.13+i*1.84, z=-26.8+i*3.42;
    b(0,z,(y+5)/2,length,3.6,y-5,'limestone');
    // Four portals interrupt the centre belt of the grandstand.
    for (let j=0; j<4; j++) {
      const x=-half+(j+.5)*section;
      if (i>=6 && i<10) {
        for (const sign of [-1,1]) b(x+sign*(section+12)/4,z,y+.4,(section-12)/2-.45,2.25,.91,'seat');
      } else b(x,z,y+.4,section-.65,2.25,.91,'seat');
    }
  }
  for (let j=0; j<4; j++) {
    const x=-half+(j+.5)*section;
    for (const i of [0,1,2,3,4,5,10,11,12,13,14,15]) b(x,-26.8+i*3.42,7.68+i*1.84,3.5,3.4,1.12,'column');
    b(x,-3.49,21.4,11.4,1.38,7.9,'shadow');
    b(x,-4.1,25.5,13,4.5,1.2,'teal');
    for (const sign of [-1,1]) b(x+sign*6,-6,21.5,1.3,8.75,7.72,'column');
  }
  for (let i=0; i<=8; i++) {
    const x=-half+1.6+i*(length-3.2)/8;
    b(x,29,22.25,1.7,1.7,46.8,'iron');
    strut([x,29,34],[x,-11,45.3],1.05,'zinc');
    b(x,0,46.45,1.2,68,1.4,'fascia',false,.042);
  }
  b(0,0,45.47,length+5,68,1.3,'zinc',false,.042);
  b(0,-34.2,44.19,length+6,1.2,1.86,'fascia');
  b(0,-34.9,43.4,length+6,.53,.38,'teal');
  b(0,34.1,47,length+6,1.2,1.86,'fascia');
  return {sourceMaterial:57,center:pos(0,0,20),rows,portals:4,length};
}

function raidillon(proj,reference) {
  const angle=reference.angle, c=Math.cos(angle),s=Math.sin(angle), [x,z]=reference.center;
  const f=frame(proj,'raidillonStand',[x+11*s,reference.range[0]+22,z-11*c],[c,0,s],[s,0,-c],0,0);
  const {block:b,pos,strut}=f, length=reference.size[0]-6, left=-length/2;
  // Tall exposed columns at the foot of the hill give way to enclosed suites
  // where the rising bank reaches the rear terrace.
  b(22,1,-18,279,45,36,'limestone');
  b(20,-22,-8,280,3.2,13.6,'glazing');
  b(80,-22,-22,159,2.4,10,'window');
  for (let j=0; j<=21; j++) b(-120+j*13.35,-23.7,-8.15,1.12,1.35,13.7,'fascia');
  for (let j=0; j<=12; j++) b(1+j*13.25,-23.6,-22.65,1.26,1.35,11.6,'column');
  b(16,0,-15.36,293,62,1.83,'zinc');
  b(0,0,-.75,length,61,2.1,'column');
  b(0,-30.4,.25,length,1.72,1.72,'fascia');
  for (let i=0; i<=12; i++) {
    const u=left+i*length/12;
    b(u,29.5,3,1.84,2,82,'iron');
    b(u,0,44.95,1.33,81,2.13,'fascia',false,.046);
    strut([u,29,32],[u,-5,42.86],1.04,'column');
    if (i<3) b(u,-24,-22,1.65,1.65,45,'column');
  }
  const rows=14;
  for (let i=0; i<rows; i++) {
    const v=-25.5+i*3.56+(i>=7?4:0), y=2.33+i*1.96;
    b(0,v,y/2,length,3.7,y,'column');
    b(0,v,y+.37,length,2.52,.94,i%2?'slate':'zinc');
  }
  b(0,-.4,6.94,length,4.7,14.1,'limestone');
  b(0,30.2,13,length,1.65,27,'iron');
  for (let i=0; i<5; i++) {
    const u=left+length*(i+.5)/5;
    for (const [v,y] of [[-18,6],[11,21.3]]) {
      b(u,v,y,10.5,1,8,'shadow');
      b(u,v-.4,y+4.23,13.5,5.3,1.12,'fascia');
      for (const k of [-1,1]) b(u+k*6,v-2,y+.1,1.36,9,8.3,'limestone');
    }
    for (const j of [4,5,6,11,12,13]) b(u,-25.5+j*3.56+(j>=7?4:0),2.9+j*1.96,3.2,3.58,1.08,'limestone');
  }
  b(0,0,43.36,length,80,1.68,'zinc',false,.046);
  b(0,-40.15,41.5,length+1,.73,1.55,'fascia');
  b(0,40,45.15,length,.93,1.9,'fascia');
  return {sourceMaterial:5,center:pos(0,0,15),rows,portals:10,ribs:13,length};
}

export function addArchitecture(proj,landmarks) {
  proj.plan.meta.buildings={pit:pitBuilding(proj,landmarks[17]),main:mainStand(proj,landmarks[57]),
    raidillon:raidillon(proj,landmarks[5])};
  const {meta}=proj.plan,{pitLayout,pitPoints}=meta;
  const {local}=pitFrame(meta), {station,mainLength}=meta.buildings.pit;
  const index=u=>pitPoints.findIndex((p,i)=>i>=pitLayout.straightStartIndex && local(p.pos)[0]>=u);
  pitLayout.buildingStartIndex=index(station-mainLength/2);
  pitLayout.buildingEndIndex=index(station+mainLength/2);
}
export {paddockFrame};
