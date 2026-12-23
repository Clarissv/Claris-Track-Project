import assert from 'node:assert/strict';
import {round} from './lib/geometry.mjs';

export const buildingMeshes=/^(?:arc_suzuka_(?:(?:bridge|building)_centerhouse_|building_(?:infield_[ac]|shed_a)_|grandstand_|embedded_grandstand_)|prop_suzuka_tower_a_)/;

function bounds(points){
  assert.ok(points.length,'Missing architectural feature in the source model');
  const min=[],max=[];
  for(const axis of [0,1,2]){
    const coordinates=points.map(point=>point[axis]);
    min.push(round(Math.min(...coordinates)));
    max.push(round(Math.max(...coordinates)));
  }
  return {min,max};
}

function clusters(points,value,tolerance){
  const groups=[];
  for(const point of points.toSorted((left,right)=>value(left)-value(right))){
    if(!groups.length||value(point)-value(groups.at(-1)[0])>tolerance)groups.push([]);
    groups.at(-1).push(point);
  }
  return groups;
}

function panels(mesh){
  const faces=[];
  assert.equal(mesh.indices.length%6,0,'Expected paired triangles for a facade or seat panel');
  for(let index=0;index<mesh.indices.length;index+=6){
    faces.push(bounds(Array.from(mesh.indices.subarray(index,index+6),vertex=>mesh.points[vertex])));
  }
  return faces.sort((left,right)=>left.min[2]-right.min[2]);
}

function seatRows(panels){
  return clusters(panels,face=>face.min[0],.75).map(row=>{
    const {min,max}=bounds(row.flatMap(face=>[face.min,face.max]));
    return {depth:round((min[0]+max[0])/2),level:min[1],start:min[2],end:max[2]};
  });
}

function mastStations(mesh){
  const peak=bounds(mesh.points).max[1];
  return clusters(mesh.points.filter(point=>point[1]>peak-.1),point=>point[2],3).map(group=>{
    const {min,max}=bounds(group);
    return round((min[2]+max[2])/2);
  });
}

function serviceFootprint(meshes){
  const points=meshes.flatMap(mesh=>mesh.points);
  const directions=new Set([0]);
  for(const {points:vertices,indices} of meshes){
    for(let index=0;index<indices.length;index+=3){
      for(let corner=0;corner<3;corner++){
        const from=vertices[indices[index+corner]],to=vertices[indices[index+(corner+1)%3]];
        const dx=to[0]-from[0],dz=to[2]-from[2];
        if(Math.hypot(dx,dz)>5&&Math.abs(dz)>.001)directions.add(round(Math.atan(-dx/dz)));
      }
    }
  }
  let best;
  for(const angle of directions){
    const east=Math.cos(angle),north=Math.sin(angle);
    const {min,max}=bounds(points.map(([across,height,along])=>[across*east+along*north,height,along*east-across*north]));
    const width=round(max[0]-min[0]),length=round(max[2]-min[2]);
    if(width>length||(best&&width*length>=best.width*best.length))continue;
    const middle=(min[0]+max[0])/2,station=(min[2]+max[2])/2;
    best={center:[round(middle*east-station*north),min[1],round(middle*north+station*east)],right:[east,0,north],
      width,height:round(max[1]-min[1]),length};
  }
  assert.ok(best,'No longitudinal building axis found');
  return best;
}

function terraces(meshes){
  const sections=[
    ['Main straight extension','grandstand_a_00',1408,1616,1408,1910,40,0,1],
    ['Last turn','grandstand_b_00_mm2',1401,264,1405,424,46,5,1],
    ['First corner A','grandstand_curve_b_00_arc',1201,2750,1092,2811,41,8,1],
    ['First corner B','grandstand_curve_b_00_arc',1088,2817,950,2819,48,0,3],
    ['First corner C','grandstand_curve_b_00_arc',932,2809,835,2747,47,0,1],
    ['S curves A','grandstand_curve_b_00_arc',808,2728,774,2610,52,0,3],
    ['S curves B','grandstand_curve_b_00_arc',769,2598,732,2310,52,0,6],
    ['S curves C','grandstand_curve_b_00_arc',728,2299,710,1894,49,0,6],
    ['Dunlop','embedded_grandstand_02',710,1505,734,1374,41,0,2],
    ['Dunlop crest','embedded_grandstand_01',739,1353,709,1243,51,0,10],
    ['Snake A','embedded_grandstand_01',702,1230,610,1149,44,12,22],
    ['Snake B','embedded_grandstand_04',610,1149,524,1051,35,16,8],
    ['Snake C','embedded_grandstand_03',517,1040,502,912,29,0,7],
    ['Snake D','embedded_grandstand_03',508,896,566,763,29,0,7],
    ['Snake E','embedded_grandstand_03',572,751,630,692,24,0,2],
    ['Degner','embedded_grandstand_00',-138,-736,-264,-480,27,0,1],
    ['130R','embedded_grandstand_00',-212,-358,54,-254,27,0,1],
    ['Hairpin','grandstand_curve_c_00_mat',-61,-1191,81,-1242,32,0,1],
    ['Chicane A','grandstand_curve_a_00_mm2',855,-228,955,-203,43,0,1],
    ['Chicane B','grandstand_curve_a_00_mm2',963,-196,1058,-155,44,0,1],
    ['Chicane C','grandstand_curve_a_00_mm2',1065,-147,1154,-95,44,0,1],
    ['Chicane exit','grandstand_curve_d_00',1174,-50,1236,-3,24,0,1]
  ];
  return sections.map(([name,prefix,east,north,endEast,endNorth,depth,offset,trim])=>{
    const source=meshes.find(item=>item.name.startsWith('arc_suzuka_'+prefix));
    const closest=(targetEast,targetNorth)=>{
      const distance=point=>Math.hypot(point[0]-targetEast,point[2]-targetNorth);
      return source.points.reduce((best,point)=>distance(point)<distance(best)?point:best).map(round);
    };
    return {name,start:closest(east,north),end:closest(endEast,endNorth),depth,offset,trim};
  });
}

export function measureBuildings(primitives,sourceSha256){
  const meshes=primitives.filter(mesh=>['architecture','mainStand','garage'].includes(mesh.role)).map(mesh=>{
    const points=[];
    for(let index=0;index<mesh.positions.length;index+=3)points.push(Array.from(mesh.positions.subarray(index,index+3)));
    return {name:mesh.name,indices:mesh.indices,points};
  });
  const select=pattern=>{
    const found=meshes.filter(mesh=>pattern.test(mesh.name));
    assert.ok(found.length,`No GLB building matches ${pattern}`);
    return found;
  };
  const mesh=pattern=>select(pattern)[0];
  const envelope=pattern=>bounds(select(pattern).flatMap(item=>item.points));
  const roof=mesh(/main_pit_building_001_mm13_/);
  const shell=mesh(/main_pit_building_001_mm6_/);
  const fascia=panels(mesh(/main_pit_building_billboards_large_00_mat_/));
  const spans=[];
  for(let index=0;index<fascia.length;index+=3)spans.push([fascia[index].min[2],fascia[index+2].max[2]]);
  const vents=panels(mesh(/main_pit_building_001_mm23_/)),cores=[];
  for(let index=0;index<vents.length;index+=2)cores.push([vents[index].min[2],vents[index+1].max[2]]);
  const section=roof.points.filter(point=>Math.abs(point[2]-cores[2][1])<.2);
  const crown=clusters(section,point=>point[0],1).map(group=>bounds(group).max);
  const profile=[0,4,8,12,crown.length-1].map(index=>[crown[index][0],round(crown[index][1]-crown.at(-1)[1])]);
  const rim=shell.points.filter(point=>point[2]<spans[0][0]&&Math.abs(point[0]-1259.6)<.2);
  const path=clusters(rim,point=>point[1],.05).map(group=>group[0]);
  const curve=path.filter((point,index)=>index%3===0||index===path.length-1).map(point=>[
    round(spans[0][0]-point[2]),round((point[1]-path[0][1])/(path.at(-1)[1]-path[0][1]))
  ]);
  const pit={
    ...envelope(/^arc_suzuka_main_pit_building_/),spans,cores,curve,canopy:{...bounds(roof.points),profile},
    control:bounds(mesh(/main_pit_building_001_mm16_/).points.filter(point=>point[0]>1273)),
    upper:seatRows(panels(mesh(/building_seats_00_mm12_/))),lower:seatRows(panels(mesh(/building_seats_00_mm18_/)))
  };
  const upper=panels(mesh(/grandstand_main_building_suzuka_00_mm10_/));
  const lower=panels(mesh(/grandstand_main_building_suzuka_00_mm12_/));
  const roofFrame=mesh(/grandstand_main_building_suzuka_00_mm3_/);
  const suiteFrame=mesh(/grandstand_main_building_suzuka_00_mm6_/);
  const suite=envelope(/grandstand_main_building_suzuka_00_mm17_/);
  const canopy=bounds(mesh(/grandstand_main_building_suzuka_00_mm13_/).points.filter(point=>point[2]<suite.min[2]-1));
  const mainStand={
    ...envelope(/^arc_grandstand_main_building_/),canopy,suite,
    masts:mastStations(roofFrame),suiteMasts:mastStations(suiteFrame),
    upper:seatRows(upper.filter(face=>face.min[2]<canopy.max[2])),
    club:seatRows(upper.filter(face=>face.min[2]>canopy.max[2]&&face.min[2]<suite.max[2])),
    extension:seatRows(upper.filter(face=>face.min[2]>suite.max[2])),
    entry:seatRows(lower.filter(face=>face.min[2]<733)),lower:seatRows(lower.filter(face=>face.min[2]>=733))
  };
  assert.deepEqual([spans.length,cores.length,pit.lower.length,pit.upper.length],[15,7,4,4]);
  assert.deepEqual([mainStand.masts.length,mainStand.suiteMasts.length,mainStand.lower.length,mainStand.upper.length,mainStand.club.length],[17,10,15,20,18]);
  return {sourceSha256,pit,mainStand,centreHouse:envelope(/^arc_suzuka_building_centerhouse_/),
    link:envelope(/^arc_suzuka_bridge_centerhouse_/),timing:envelope(/^prop_suzuka_tower_a_/),
    terraces:terraces(meshes),serviceHall:serviceFootprint(select(/^arc_suzuka_building_shed_a_/)),
    infield:[/infield_a_00_/,/infield_a_001_/,/infield_c_00_/].map(pattern=>serviceFootprint(select(pattern)))};
}
