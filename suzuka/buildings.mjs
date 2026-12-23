import fs from 'node:fs';
import assert from 'node:assert/strict';
import {round} from './lib/geometry.mjs';
import {add,cross,mul,unit} from './lib/track-geometry.mjs';
import {collisionSampler} from './lib/surface-audit.mjs';
import {label} from './circuit-details.mjs';

const reference=JSON.parse(fs.readFileSync(new URL('source/circuit/buildings.json',import.meta.url)));
const east=[1,0,0];
const finishes={
  porcelain:[237,241,238],silver:[177,190,196],steel:[102,123,136],graphite:[48,61,71],
  glass:[38,77,101],sky:[85,138,163],navy:[20,50,86],
  cobalt:[34,94,160],blue:[50,132,191],scarlet:[206,42,50],vermilion:[233,66,45],
  shadow:[27,39,50],zinc:[140,156,171],pearl:[211,219,219],clay:[165,66,48],brick:[190,76,55],
  champagne:[198,178,135],bronze:[144,124,92],teal:[59,133,115],amber:[224,171,61]
};

function structure(plan,colors,name,group,origin,right=east,grade=0){
  const {meta,parts}=plan,up=unit([grade*right[2],1,-grade*right[0]]),back=cross(right,up);
  const point=(depth,height,along)=>add(origin,add(mul(right,depth),add(mul(up,height),mul(back,along))));
  const site={name,group,first:parts.length,count:0,origin,right,grade};
  meta.structures.push(site);
  function box(depth,height,along,width,rise,length,finish,axis=right,normal=up){
    assert.ok(colors[finish]&&Math.min(width,rise,length)>=.001&&normal[1]>0,`Invalid block on ${name}: ${finish}`);
    const index=parts.length;
    (meta.groups[group]??=[]).push(index);
    parts.push([...point(depth,height,along).map(round),round(width),round(rise),round(length),colors[finish],...axis,...normal]);
    site.count++;
    return index;
  }
  function slab(left,end,bottom,top,start,stop,finish){
    return box((left+end)/2,(bottom+top)/2,(start+stop)/2,end-left,top-bottom,stop-start,finish);
  }
  function slope(from,to,start,stop,thickness,finish){
    const run=to[0]-from[0],rise=to[1]-from[1],length=Math.hypot(run,rise),angle=Math.atan(rise/run);
    const cosine=Math.cos(angle),sine=Math.sin(angle);
    return box((from[0]+to[0])/2,(from[1]+to[1])/2,(start+stop)/2,length+.045,thickness,stop-start,finish,
      add(mul(right,cosine),mul(up,sine)),add(mul(up,cosine),mul(right,-sine)));
  }
  function longitudinal(from,to,left,end,thickness,finish){
    const run=to[0]-from[0],rise=to[1]-from[1],length=Math.hypot(run,rise);
    if(Math.abs(run)<.001)return box((left+end)/2,(from[1]+to[1])/2,from[0],end-left,length,thickness,finish);
    const angle=Math.atan(rise/run);
    return box((left+end)/2,(from[1]+to[1])/2,(from[0]+to[0])/2,end-left,thickness,length+.08,finish,
      right,add(mul(up,Math.cos(angle)),mul(back,-Math.sin(angle))));
  }
  function facade(from,to,bottom,top,thickness,finish){
    const across=to[0]-from[0],along=to[1]-from[1],length=Math.hypot(across,along);
    return box((from[0]+to[0])/2,(bottom+top)/2,(from[1]+to[1])/2,length+.08,top-bottom,thickness,finish,
      add(mul(right,across/length),mul(back,along/length)));
  }
  return {box,slab,slope,longitudinal,facade,site};
}

function intervals(count,start,end,draw){
  for(let index=0;index<count;index++)draw(start+(end-start)*(index+.5)/count,index);
}

function pitComplex(plan,colors){
  const {meta,parts}=plan,{pit}=reference;
  const apron=collisionSampler(meta.pitBase.spans.map(span=>parts[span.index]));
  const start=pit.spans[0][0],end=pit.spans.at(-1)[1],raceEnd=pit.spans[3][0];
  const back=meta.pitBase.outerX+1.5,front=meta.pitBase.edgeX-21.5;
  const sourceToDepth=value=>back-front+(value-pit.min[0])*.79;
  const grade=(apron(front,end)-apron(front,start))/(end-start);
  const stationScale=Math.hypot(1,grade);
  const station=north=>[front,apron(front,start)+grade*(north-start)-.1,north];
  const garage=structure(plan,colors,'Pit garages','pitBuildings',station((raceEnd+end)/2),east,grade);
  const {site,slab,box,slope,longitudinal}=garage;
  const along=value=>(value-site.origin[2])*stationScale;
  const first=along(start),last=along(end),frontEdge=sourceToDepth(pit.max[0]),rear=back-front;
  const pairs=pit.spans.slice(3).map(([left,right])=>[along(left),along(Math.min(left+52,right))]);
  const bayCenters=pairs.flatMap(([left,right])=>[(3*left+right)/4,(left+3*right)/4]);
  Object.assign(site,{base:'apron',length:end-raceEnd,bays:bayCenters.length,bayCenters,pairs,
    roofCores:[],endRibs:[],endWindows:[],canopy:[],terraces:[]});
  const floor=12.7,terrace=17.2,deck=28.8;
  slab(-47,-45,-1,floor,along(raceEnd),last,'shadow');
  slab(rear,frontEdge,floor,floor+1.1,first,last,'pearl');
  slab(rear,-3,floor+1.1,deck-.8,first,last,'silver');
  slab(-3,-2.4,terrace+2.4,deck-3.5,along(pit.lower[0].start)-3,last,'glass');
  slab(-3,-2.3,deck-3.5,deck-2.2,along(pit.lower[0].start)-3,last,'sky');
  slab(-3,frontEdge,floor+1.1,terrace,first,along(raceEnd),'steel');
  slab(-3,frontEdge,floor+1.1,terrace,along(raceEnd),last,'graphite');
  slab(rear,-1.65,deck-.8,deck+.25,first,last,'porcelain');
  slab(rear-.25,rear+.3,17,23.7,first,last,'glass');
  slab(rear-.35,rear+.3,23.7,24.6,first,last,'sky');
  slab(rear-.4,rear+.3,24.6,25.15,first,last,'pearl');
  const separator=(left,right)=>{
    slab(-45,0,-1,floor,left,right,'zinc');
    slab(-.05,.62,-1,floor,left,left+Math.min(right-left,1.24),'porcelain');
    if(right-left>4){
      slab(-.05,.62,-1,floor,right-1.24,right,'porcelain');
      slab(0,.36,2.5,9.6,left+1.24,right-1.24,'glass');
      slab(0,.65,9.6,10.35,left+1.24,right-1.24,'pearl');
    }
  };
  let previous=along(raceEnd);
  for(const [left,right] of pairs){
    const half=(left+right)/2;
    separator(previous,left+1);
    separator(half-1,half+1);
    for(const center of [(left+half)/2,(half+right)/2]){
      box(.08,floor-.15,center,1.15,.6,(right-left)/2-2,'graphite');
    }
    previous=right-1;
    box(-2.22,23.8,half,.6,8.4,.72,'porcelain');
    box(rear-.5,20.75,half,.44,7.55,.86,'zinc');
    box(rear+2.2,5.85,half,1.25,13.75,1.25,'silver');
  }
  separator(previous,last);
  for(const [index,[left,right]] of pit.spans.entries()){
    const edge=along(left),limit=along(right);
    slab(frontEdge-.03,frontEdge+.4,floor+.05,terrace-.2,edge+.15,limit-.15,index===0?'navy':'scarlet');
  }
  for(const [left,right] of pit.cores){
    const low=along(left),high=along(right);
    slab(rear+1.6,-47,-.9,floor,low,high,'silver');
    slab(rear+1.35,rear+1.63,2.75,9.55,low+1.8,high-1.8,'glass');
    slab(frontEdge,frontEdge+.46,floor+.05,terrace-.2,low+.15,high-.15,'navy');
    site.roofCores.push(slab(rear+8,-12.1,deck,46.3,low,high,'pearl'));
    slab(rear+7.7,-11.8,46.25,47,low-.3,high+.3,'porcelain');
    slab(-12.12,-11.72,36.8,39.7,low+2,high-2,'graphite');
    slab(rear+7.5,rear+8.1,33.4,40.5,low+1.2,high-1.2,'steel');
  }
  for(const [rows,base,finish] of [[pit.lower,terrace,'porcelain'],[pit.upper,deck,'cobalt']]){
    const indices=[],width=(rows.at(-1).depth-rows[0].depth)*.79/(rows.length-1);
    for(const row of rows){
      const height=base+row.level-rows.at(-1).level+1.12;
      const across=sourceToDepth(row.depth);
      indices.push(slab(across-width/2,across+width/2,base-.03,height,along(row.start),along(row.end),finish));
      slab(across-width/2,across-width*.24,height,height+.62,along(row.start),along(row.end),finish==='cobalt'?'blue':'pearl');
    }
    const outer=sourceToDepth(rows.at(-1).depth)+width/2,inner=sourceToDepth(rows[0].depth)-width/2;
    intervals(rows===pit.upper?30:28,along(rows[0].start),along(rows[0].end),center=>{
      slope([inner,base+4.93],[outer,base+1.75],center-.82,center+.82,.88,finish==='cobalt'?'pearl':'zinc');
    });
    site.terraces.push(indices);
  }
  const roofStart=along(pit.canopy.min[2]),roofEnd=along(pit.canopy.max[2]);
  const arch=pit.canopy.profile.map(([depth,height])=>[sourceToDepth(depth),44+height]);
  for(let index=1;index<arch.length;index++)site.canopy.push(slope(arch[index-1],arch[index],roofStart,roofEnd,1.25,'porcelain'));
  slab(frontEdge-.75,frontEdge+.2,42.5,44.65,roofStart,roofEnd,'pearl');
  slab(frontEdge-.5,frontEdge+.18,42.23,42.51,roofStart,roofEnd,'navy');
  slab(rear+13.55,rear+14.2,deck,39.3,roofStart,roofEnd,'glass');
  intervals(29,roofStart,roofEnd,center=>{
    if(pit.cores.some(([left,right])=>center>along(left)-.5&&center<along(right)+.5))return;
    box(-11.9,35.45,center,.96,13.4,.96,'porcelain');
    box(rear+13.83,34.1,center,1.4,10.55,.8,'pearl');
  });
  for(const side of [-1,1]){
    const shoulder=side===1?last:first;
    const points=pit.curve.map(([reach,ratio])=>[shoulder+side*reach,12.9+ratio*16.1]);
    points.unshift([shoulder,12.9]);
    points.push([shoulder,29]);
    const ribs=[];
    for(let index=1;index<points.length;index++){
      const from=points[index-1],to=points[index];
      ribs.push(longitudinal(from,to,rear+1,.35,1.12,'zinc'));
      longitudinal(from,to,.29,1.23,1.28,'porcelain');
    }
    const window=points.reduce((best,item)=>Math.abs(item[0]-shoulder)>Math.abs(best[0]-shoulder)?item:best);
    const plinth=shoulder+side*5.3;
    box(-25,6.02,plinth,43,13.72,10.65,'zinc');
    box(-25,6.06,plinth+side*5.4,32,5.2,.48,'glass');
    box(rear/2,window[1],window[0]+side*.32,36,2.25,.75,'glass');
    const endWindows=[box(-.66,20.17,shoulder+side*9.47,1.22,7.97,19.02,'glass')];
    const crown=points.slice(points.indexOf(window)).reverse();
    for(let index=1;index<crown.length;index++){
      const from=crown[index-1],to=crown[index],run=to[0]-from[0],rise=to[1]-from[1];
      const factor=side*2.68/Math.hypot(run,rise);
      const inset=point=>[point[0]+rise*factor,point[1]-run*factor];
      endWindows.push(longitudinal(inset(from),inset(to),-1.22,.09,5.52,'glass'));
    }
    box(rear/2,20.9,shoulder,Math.abs(rear)-.06,15.6,1.32,'glass');
    site.endWindows.push(endWindows);
    site.endRibs.push(ribs);
  }

  const control=structure(plan,colors,'Race control and podium','pitBuildings',station((start+raceEnd)/2),east,grade);
  Object.assign(control.site,{base:'apron',length:raceEnd-start});
  const local=north=>(north-control.site.origin[2])*stationScale;
  const near=local(start),far=local(raceEnd),corner=local(pit.spans[0][1]),nose=sourceToDepth(pit.control.max[0]);
  control.slab(-47,0,-1,floor,near,far,'zinc');
  control.slab(-.1,.47,1.6,10.2,near+2,corner-1,'glass');
  intervals(7,near,corner,center=>control.box(.54,6.23,center,.57,12.96,.82,'porcelain'));
  intervals(4,local(pit.spans[1][0]),far,center=>{
    control.box(.26,5.7,center,.66,11.9,24,'graphite');
    control.box(.6,5.3,center,.48,11.1,22.4,'steel');
    control.box(.87,7.93,center,.2,2.1,21.9,'glass');
  });
  control.slab(-3,1.1,terrace,deck,near,far,'glass');
  control.slab(1,1.32,24.6,26.5,near,far,'sky');
  control.slab(-3,1.64,26.46,28.97,near,far,'porcelain');
  control.slab(-3,1.75,28.97,29.54,near,far,'navy');
  intervals(15,near,far,center=>control.box(1.32,21.9,center,.58,9.45,.69,'steel'));
  const windowLine=[[1.25,near],[nose,near+5],[nose,corner-5],[1.25,corner]];
  for(let index=1;index<windowLine.length;index++){
    const from=windowLine[index-1],to=windowLine[index];
    control.facade(from,to,terrace,25.3,.68,'glass');
    control.facade(from,to,25.3,26.6,.8,'sky');
    control.facade(from,to,26.6,29.45,1.12,'porcelain');
    control.facade(from,to,29.45,30.11,1.22,'navy');
  }
  control.slab(.85,nose,28.56,29.5,near+5,corner-5,'pearl');
  intervals(5,near+5,corner-5,center=>control.box(nose+.36,21.92,center,.4,9.52,.64,'steel'));
  const podium=local(743);
  control.box(4.4,17.8,podium,8.6,1.15,54,'porcelain');
  control.box(8.45,19.2,podium,.65,2.25,54,'scarlet');
  control.box(4.4,26.4,podium,8.6,.92,55,'zinc');
  for(const sign of [-1,1])control.box(8.1,22.2,podium+sign*26,.63,8.3,.78,'porcelain');
  const badge=local((pit.cores[0][0]+pit.cores[0][1])/2);
  control.box(-11.47,34.68,badge,1.3,9.2,42,'navy');
  label({beam:([left,bottom],[right,top],depth,gauge,thickness,finish)=>
    control.longitudinal([badge-left,bottom],[badge-right,top],depth,depth+thickness,gauge,finish)},
    'SUZUKA',0,34.68,-10.83,.99,'porcelain');
}

function paddock(plan,colors,ground){
  const {centreHouse,link,timing}=reference;
  const level=plan.meta.groundLift,base=centreHouse.min[1]+level;
  const center=(centreHouse.min[2]+centreHouse.max[2])/2;
  const house=structure(plan,colors,'Paddock centre house','pitBuildings',[centreHouse.max[0],base,center]);
  const {box,slab,facade,site}=house;
  const radius=(centreHouse.max[2]-centreHouse.min[2])/2;
  const width=centreHouse.max[0]-centreHouse.min[0],flat=radius-width;
  Object.assign(site,{base:'infield',length:radius*2,link:[],arc:[]});
  const bottom=Math.min(...[0,1,2,3,4,5,6].flatMap(index=>[-radius,0,radius].map(offset=>
    ground(centreHouse.max[0]-index*width/6,center+offset)-base)))-2;
  const storey=link.min[1]+level-base+11.6,ceiling=link.max[1]+level-base;
  slab(flat,0,bottom,storey,-radius,radius,'zinc');
  slab(flat,0,storey,ceiling,-radius,radius,'glass');
  slab(flat,1.5,ceiling,ceiling+1.9,-radius-1.5,radius+1.5,'porcelain');
  slab(flat,.7,storey-1,storey+.2,-radius-.8,radius+.8,'pearl');
  const facets=9;
  for(let index=0;index<facets;index++){
    const edge=position=>[flat-radius*Math.sin(Math.PI*position/facets),radius*Math.cos(Math.PI*position/facets)];
    const from=edge(index),to=edge(index+1);
    facade(from,to,storey-1.1,storey,1.2,'pearl');
    site.arc.push(facade(from,to,storey,ceiling,1,'glass'));
    const angle=Math.PI*(index+.5)/facets;
    const inset=point=>[point[0]+3.4*Math.sin(angle),point[1]-3.4*Math.cos(angle)];
    facade(inset(from),inset(to),ceiling,ceiling+1.9,9,'porcelain');
    box(from[0],(ceiling+bottom)/2,from[1],1.06,ceiling-bottom,1.06,'silver');
    if(to[1]>9)slab(to[0],from[0]+.05,ceiling,ceiling+1.85,-to[1],to[1],'porcelain');
  }
  for(const side of [-1,1]){
    box(-36,9.8,side*(radius+3),32,1,6,'pearl');
    box(-36,6.5,side*radius,30,6,.68,'shadow');
    intervals(7,flat,0,across=>box(across,16.9,side*radius,.74,10.4,1.1,'silver'));
  }
  slab(flat-.5,flat,bottom,storey,-radius,radius,'steel');
  box(-32,26.5,8,48,5.35,24,'steel');
  box(-23,30.1,10,22,12.7,19,'pearl');
  box(-23,36.4,10,23,.84,20,'porcelain');
  const bridgeStart=link.min[0]-site.origin[0],bridgeEnd=link.max[0]-site.origin[0];
  const south=link.min[2]-center,north=link.max[2]-center;
  site.link.push(slab(bridgeStart,bridgeEnd,storey-1.1,storey,south,north,'steel'));
  site.link.push(slab(bridgeStart,bridgeEnd,storey,ceiling-.65,south,north,'glass'));
  site.link.push(slab(bridgeStart,bridgeEnd,ceiling-.65,ceiling+.45,south-.35,north+.35,'porcelain'));
  intervals(9,bridgeStart,bridgeEnd,across=>box(across,(storey+ceiling)/2,(south+north)/2,.62,ceiling-storey,north-south+.3,'pearl'));
  for(const across of [7,bridgeEnd-6]){
    for(const along of [south+1,north-1]){
      const foot=ground(site.origin[0]+across,center+along)-base-1;
      box(across,(foot+storey)/2,along,1.25,storey-foot,1.25,'silver');
      const direction=across<bridgeEnd/2?1:-1;
      house.slope([across,foot+1],[across+direction*5.2,storey-.6],along-.36,along+.36,.73,'pearl');
    }
  }

  const northing=(timing.min[2]+timing.max[2])/2;
  const tower=structure(plan,colors,'Timing pylon','pitBuildings',[1315,ground(1315,northing),northing]);
  const height=timing.max[1]-timing.min[1];
  Object.assign(tower.site,{base:'median',height});
  tower.slab(-2.45,2.45,-1,21,-2.1,2.1,'steel');
  tower.slab(-3.93,3.93,20,height,-2.68,2.68,'porcelain');
  tower.slab(-3.49,3.49,21,height-8,-2.82,2.82,'shadow');
  tower.slab(-4,4,height-8,height-1,-3,3,'scarlet');
  for(let row=0;row<8;row++){
    const altitude=23.3+row*4.11;
    tower.box(-1.91,altitude,0,1.59,2.12,5.82,'amber');
    tower.box(1.17,altitude,0,2.94,1.04,5.82,'pearl');
  }
}

function serviceBuildings(plan,colors,ground){
  const sites=[reference.serviceHall,...reference.infield];
  const names=['Arched service hall','Infield west wing','Infield east wing','Infield balcony building'];
  for(const [number,{center,right,width,length,height}] of sites.entries()){
    const half=length/2,side=width/2,levels=[];
    for(let across=-side;across<side+1;across+=width/8){
      for(let station=-half;station<half+1;station+=length/16){
        levels.push(ground(center[0]+across*right[0]-station*right[2],center[2]+across*right[2]+station*right[0]));
      }
    }
    const base=Math.max(...levels),bottom=Math.min(...levels)-base-1;
    const {box,slab,slope,longitudinal,site}=structure(plan,colors,names[number],'pitBuildings',[center[0],base,center[2]],right);
    Object.assign(site,{base:'service',width,length,height,roof:[]});
    if(number===0){
      const inner=side-3.7;
      slab(-inner,inner,bottom,9,-half+3,half-3,'steel');
      for(const sign of [-1,1]){
        box(sign*inner,4.1,0,.7,7.7,length-6,'glass');
        intervals(5,-half,half,station=>box(sign*(inner+.3),4.2,station,.81,9.7,.84,'pearl'));
      }
      const arch=Array.from({length:7},(_,step)=>{
        const ratio=(step-3)/3;
        return [side*ratio,height-.52-9*ratio*ratio];
      });
      for(let index=1;index<arch.length;index++){
        const from=arch[index-1],to=arch[index];
        site.roof.push(slope(from,to,-half,half,1.06,'porcelain'));
        const top=Math.min(from[1],to[1]);
        if(top>9)slab(from[0],to[0],8.92,top,-half+3,half-3,'silver');
      }
      for(const sign of [-1,1])box(-13.5,4.02,sign*(half-3),8.3,8.63,.63,'pearl');
      continue;
    }
    const large=number===3,front=large?10:-side+4,rear=large?-13.5:side-2.5;
    const left=Math.min(front,rear),end=Math.max(front,rear),near=-half+.9,far=half-(large?5.6:.9);
    const lower=large?10:1.2,balcony=large?20.8:9.16,top=height-2.35;
    slab(left,end,bottom,lower,near,far,'zinc');
    slab(left,end,lower,balcony-.88,near,far,'glass');
    slab(left,end,balcony-.88,top,near,far,'silver');
    box(front,(balcony+top)/2,(near+far)/2,.61,top-balcony,far-near,'glass');
    slab(large?left:-side,large?side-.5:end,balcony-.96,balcony+.22,near,far,'porcelain');
    box(large?side-.84:-side+.42,balcony+1.26,(near+far)/2,.8,2.26,far-near,'steel');
    const start=-half,stop=large?far+.81:half,span=(stop-start)/4;
    const edge=large?left-1:-side;
    for(let section=0;section<4;section++){
      const station=start+section*span;
      site.roof.push(longitudinal([station,top+.27],[station+span/2,height-.45],edge,end+1.45,.98,'pearl'));
      site.roof.push(longitudinal([station+span/2,height-.45],[station+span,top+.27],edge,end+1.45,.98,'pearl'));
    }
    if(large){
      slab(-5,side,bottom,11,far-.4,half,'zinc');
      longitudinal([half-2,10.8],[half-26,balcony+.4],side-4,side,1.74,'pearl');
      longitudinal([half-2,12.35],[half-26,balcony+1.95],side-.62,side,2.22,'steel');
    }
  }
}

function mainGrandstand(plan,colors){
  const source=reference.mainStand,base=plan.meta.groundLift;
  const middle=(source.min[2]+source.max[2])/2;
  const stand=structure(plan,colors,'Main grandstand','grandstands',[source.min[0],base,middle]);
  const {box,slab,slope,site}=stand;
  const along=north=>north-middle;
  const start=along(source.min[2]),end=along(source.max[2]);
  const mainStart=along(source.canopy.min[2]),mainEnd=along(source.canopy.max[2]);
  const clubStart=along(source.suite.min[2]),clubEnd=along(source.suite.max[2]);
  const depth=plan.meta.placementAnchor.position[0]-201-source.min[0];
  Object.assign(site,{length:end-start,depth,roof:true,rows:source.lower.length+source.upper.length,
    seats:{},masts:[],suiteMasts:[],canopy:[],suiteGlass:[],tunnels:[]});
  const lowerTop=source.lower.at(-1).level+1.55,concourse=lowerTop+.75;
  slab(0,depth-2,-74,-57.5,start,end,'zinc');
  slab(0,depth-2,-57.5,-56.7,start,end,'pearl');
  slab(27,depth-2,-56.7,concourse-.94,start,end,'silver');
  slab(26.5,depth-1,concourse-.94,concourse,start,end,'porcelain');
  slab(26.15,27,concourse-.82,concourse+.34,start,end,'navy');
  function terrace(name,rows,front,width,floor,finish,seat){
    const run=width/rows.length;
    const steps=rows.map((row,index)=>{
      const left=front+run*index,top=row.level+1.36,near=along(row.start),far=along(row.end);
      const tread=slab(left,left+run,floor,top,near,far,finish);
      slab(left+run*.62,left+run,top-.03,top+.76,near,far,seat);
      return {left,top,near,far,tread};
    });
    site.seats[name]=steps.map(step=>step.tread);
    const first=Math.min(...steps.map(step=>step.near)),last=Math.max(...steps.map(step=>step.far));
    for(let distance=first+8;distance<last-2;distance+=34.87){
      const occupied=steps.filter(step=>distance>=step.near&&distance<=step.far);
      if(occupied.length<2)continue;
      const low=occupied[0],high=occupied.at(-1);
      const rise=(high.top-low.top)/(high.left-low.left);
      slope([low.left,low.top+.6],[high.left+run,high.top+.6+rise*run],distance-1.5,distance+1.5,1.17,'porcelain');
    }
  }
  terrace('entry',source.entry,19,8,-56.7,'steel','silver');
  terrace('lower',source.lower,3,24,-56.7,'steel','pearl');
  slab(27,depth-2,concourse,-29,mainStart-2,mainEnd+2,'graphite');
  slab(27,depth-2,concourse,-32.22,clubStart-1.8,clubEnd+2,'graphite');
  slab(30,depth-3,concourse,-32.22,clubEnd+2,end-33,'zinc');
  terrace('upper',source.upper,31,48,-29,'clay','brick');
  terrace('club',source.club,33,28,-32.22,'clay','brick');
  terrace('extension',source.extension,33,6.2,-32.22,'clay','brick');
  slab(depth-2,79.08,-69,-29,mainStart-2,mainEnd+2,'zinc');
  slab(79,80.2,-29,3.5,mainStart-2,mainEnd+2,'bronze');
  slab(80.2,101,2.5,3.5,mainStart-2,mainEnd+2,'bronze');
  slab(78.84,102,-29.5,-28.1,mainStart-2,mainEnd+2,'champagne');
  slab(79.9,80.6,-19.5,-10.25,mainStart,mainEnd,'glass');
  slab(79.9,80.7,-10.25,-8.6,mainStart,mainEnd,'sky');
  slab(100.72,101.38,-28.12,-26.28,mainStart,mainEnd,'silver');
  slab(78.9,102,3.5,4.65,mainStart-2,mainEnd+2,'champagne');
  slab(80,101,-28.1,3.12,mainEnd+1,mainEnd+2,'bronze');
  slab(82,99,-15.5,-8.3,mainEnd+2,mainEnd+2.5,'glass');
  slab(78.8,99,6.85,15.75,along(760),mainEnd+1,'glass');
  slab(78.6,99.2,15.75,17.85,along(760),mainEnd+1.2,'sky');
  slab(78.4,100,17.85,19.23,along(760),mainEnd+1.2,'pearl');
  slab(79.4,99,4.6,6.85,along(760),mainEnd+1,'steel');
  intervals(13,along(760),mainEnd,station=>box(78.7,12.21,station,.68,11.1,.84,'silver'));
  const roofFront=source.canopy.max[1],roofBack=source.canopy.min[1]+.78;
  site.canopy.push(slope([29,roofFront],[89,roofBack],mainStart,mainEnd,1.18,'champagne'));
  slab(28.45,29.63,roofFront-1.72,roofFront+.62,mainStart,mainEnd,'porcelain');
  slab(28.49,29.67,roofFront-2.13,roofFront-1.71,mainStart,mainEnd,'bronze');
  slab(88.5,89.55,roofBack-1.34,roofBack+.65,mainStart,mainEnd,'pearl');
  for(const mast of source.masts){
    const station=along(mast);
    site.masts.push(box(82.5,(4.6+source.max[1])/2,station,1.36,source.max[1]-4.6,1.43,'porcelain'));
    slope([82.5,source.max[1]-1.4],[44.5,roofFront-.8],station-.26,station+.26,.49,'silver');
    slope([82.5,source.max[1]-1.4],[90,roofBack-.27],station-.28,station+.28,.54,'silver');
    slope([29,roofFront-1.24],[90,roofBack-1.12],station-.65,station+.65,1.26,'bronze');
    box(101,-32.7,station,1.38,73,2.1,'champagne');
    slope([101,-6],[89,2.9],station-.55,station+.55,1.15,'bronze');
  }
  for(const [count,left,right,across,level] of [[8,mainStart,mainEnd,31,-27.93],[3,clubStart,clubEnd,33,-31.36]]){
    intervals(count,left,right,station=>{
      site.tunnels.push(box(across+.4,level+2,station,2.6,6,8,'shadow'));
      box(across+2.8,level+5.5,station,8.5,1.12,9.5,'pearl');
      for(const side of [-1,1])box(across+.4,level+2,station+side*4.6,2.6,6.4,.94,'silver');
    });
  }

  const suiteFront=51,suiteRear=depth-1.8,glassFloor=source.suite.min[1],glassTop=source.suite.max[1];
  slab(61,depth-2,-32.22,-5.7,clubStart-2,clubEnd+2,'bronze');
  slab(60.2,depth-1,-5.7,-4.38,clubStart-2,clubEnd+2,'pearl');
  intervals(10,clubStart,clubEnd,station=>box(65.6,-.13,station,2.2,10,2.5,'steel'));
  slab(suiteFront-.65,suiteRear,glassFloor-.98,glassFloor+.28,clubStart,clubEnd,'porcelain');
  site.suiteGlass.push(slab(suiteFront,suiteRear,glassFloor+.25,glassTop,clubStart,clubEnd,'glass'));
  slab(suiteFront-.19,suiteFront+.03,glassTop-4.49,glassTop-.38,clubStart+.1,clubEnd-.1,'sky');
  slab(suiteFront-.23,suiteFront+.04,(glassFloor+glassTop)/2-.42,(glassFloor+glassTop)/2+.42,clubStart+.1,clubEnd-.1,'silver');
  intervals(14,clubStart,clubEnd,station=>box(suiteFront-.19,(glassFloor+glassTop)/2,station,.64,glassTop-glassFloor,.69,'zinc'));
  for(const side of [-1,1]){
    const station=side>0?clubEnd:clubStart;
    const rib=[[suiteFront,glassFloor],[suiteFront+9,glassFloor+1.65],[suiteFront+14,glassFloor+5],
      [suiteFront+17,glassFloor+10],[suiteFront+16,glassTop-7],[suiteFront+12,glassTop-3],[suiteFront,glassTop]];
    for(let index=1;index<rib.length;index++)slope(rib[index-1],rib[index],station-.91,station+.91,1.21,'porcelain');
  }
  site.canopy.push(slope([43,glassTop+1.41],[depth-.32,glassTop-.28],clubStart-.84,clubEnd+.84,1.17,'porcelain'));
  slab(42.62,43.69,glassTop+.14,glassTop+1.98,clubStart-.88,clubEnd+.88,'silver');
  for(const station of source.suiteMasts.map(along)){
    site.suiteMasts.push(box(62,31.82,station,1,10.61,1,'porcelain'));
    slope([62,36.32],[46,glassTop+1.73],station-.16,station+.16,.37,'silver');
    slope([62,36.32],[depth-1,glassTop+.19],station-.16,station+.16,.37,'silver');
  }
  const entranceStart=clubStart-3;
  slab(depth-2.05,depth-1.6,-54.08,-46,entranceStart,end-2,'glass');
  slab(depth-2.05,depth-1.49,-46,-44.7,entranceStart,end-2,'sky');
  slab(depth-2.32,depth-.32,-44.7,-43.52,entranceStart,end-1.8,'porcelain');
  intervals(14,entranceStart,end-2,station=>box(depth-1.43,-56,station,.75,26,1.05,'silver'));
  for(const station of [clubStart+51,clubEnd-51]){
    box(depth-3,1.27,station,5.47,62.46,10,'silver');
    box(depth-2.97,33.1,station,5.79,1.41,10.53,'porcelain');
  }
}

function secondaryGrandstands(plan,colors,ground){
  const spoon={name:'Spoon',start:[-876,0,-2776],end:[-708,0,-2617],depth:44,offset:0,trim:1};
  for(const {name,start,end,depth,offset,trim} of [...reference.terraces,spoon]){
    const across=end[0]-start[0],along=end[2]-start[2],span=Math.hypot(across,along);
    const right=[along/span,0,-across/span],forward=[across/span,0,along/span];
    const center=add([(start[0]+end[0])/2,0,(start[2]+end[2])/2],mul(right,offset));
    const half=span/2-trim;
    const height=(distance,station)=>ground(center[0]+right[0]*distance+forward[0]*station,
      center[2]+right[2]*distance+forward[2]*station);
    const grade=Math.max(-.055,Math.min(.055,(height(0,half)-height(0,-half))/(2*half)));
    const levels=[];
    const samples=Math.ceil(half/3);
    for(let index=0;index<=samples;index++){
      const station=half*(2*index/samples-1);
      for(let distance=0;distance<=depth;distance+=2)levels.push(height(distance,station)-grade*station);
    }
    const level=Math.max(...levels)+.84;
    center[1]=level;
    const {site,box,slope,slab}=structure(plan,colors,name,'grandstands',center,right,grade);
    const length=half*2*Math.hypot(1,grade),startEdge=-length/2,stopEdge=length/2;
    const bottom=Math.min(...levels)-level-1.5;
    const chicane=name.startsWith('Chicane '),twoTiers=depth>=39;
    const finish=name==='Chicane exit'?'amber':chicane?'navy':name==='Main straight extension'?'silver':'teal';
    const rows=Math.round((depth-(twoTiers?7:3))/2.5),run=(depth-(twoTiers?7:3))/rows;
    const rise=chicane?1.27:1.06;
    const aisles=Math.max(2,Math.round(length/(chicane?20:32)));
    Object.assign(site,{base:'terrain',rows,length,depth,tiers:twoTiers?2:1});
    site.foundation=slab(0,depth,bottom,0,startEdge,stopEdge,'zinc');
    slab(0,1.25,0,1.36,startEdge,stopEdge,'pearl');
    let base=0,front=1.25;
    function tier(count){
      for(let index=0;index<count;index++){
        const edge=front+index*run;
        slab(edge,edge+run,0,base+(index+1)*rise,startEdge,stopEdge,finish);
      }
      const rear=front+count*run,top=base+count*rise;
      intervals(aisles,startEdge,stopEdge,station=>{
        slope([front,base+rise*.69],[rear,top+rise*.69],station-1.1,station+1.1,.98,'pearl');
      });
      for(const sign of [-1,1]){
        const edge=sign*(length/2-.51);
        slope([front,base+rise],[rear,top+rise],edge-.53,edge+.53,1.04,'silver');
      }
      front=rear;
      base=top;
    }
    if(twoTiers){
      const lower=Math.floor(rows*.44);
      tier(lower);
      slab(front,front+4,0,base+.72,startEdge,stopEdge,'pearl');
      slab(front,front+.5,base+.65,base+1.41,startEdge,stopEdge,'steel');
      front+=4;
      base+=.72;
      tier(rows-lower);
    }else tier(rows);
    slab(front,depth,0,base+2,startEdge,stopEdge,'silver');
    box((front+depth)/2,base+2.3,0,depth-front,.6,length,chicane?'navy':'porcelain');
  }
}

export function addBuildings(plan){
  const {meta,parts}=plan;
  assert.equal(reference.sourceSha256,meta.sourceSha256,'Buildings and road must use the same circuit model');
  const colors=Object.fromEntries(Object.entries(finishes).map(([name,rgb])=>[name,meta.palette.push({name,rgb,material:'Concrete'})]));
  meta.structures=[];
  const ground=collisionSampler(meta.groups.terrain.map(index=>parts[index]));
  pitComplex(plan,colors);
  paddock(plan,colors,ground);
  serviceBuildings(plan,colors,ground);
  mainGrandstand(plan,colors);
  secondaryGrandstands(plan,colors,ground);
  meta.partCount=parts.length;
  meta.groupCounts=Object.fromEntries(Object.entries(meta.groups).map(([name,ids])=>[name,ids.length]));
  return plan;
}
