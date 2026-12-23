import {round} from './lib/geometry.mjs';
import {add,cross,mul,unit} from './lib/track-geometry.mjs';
import {collisionSampler} from './lib/surface-audit.mjs';

const finishes={
  porcelain:[232,235,228], silver:[177,190,196], steel:[102,123,136], graphite:[48,61,71],
  glass:[44,83,105], sky:[96,146,164], navy:[20,50,86],
  cobalt:[34,94,160], blue:[50,132,191], scarlet:[206,42,50], vermilion:[233,66,45],
  gold:[239,172,52], teal:[27,143,144]
};

function structure(plan,colors,name,group,origin,right,grade){
  const {meta,parts}=plan,up=unit([grade*right[2],1,-grade*right[0]]),back=cross(right,up);
  const point=(depth,height,along)=>add(origin,add(mul(right,depth),add(mul(up,height),mul(back,along))));
  const site={name,group,first:parts.length,count:0,origin,right,grade};
  meta.structures.push(site);
  function box(depth,height,along,width,rise,length,finish,pitch=0){
    const cosine=Math.cos(pitch),sine=Math.sin(pitch);
    const horizontal=add(mul(right,cosine),mul(up,sine)),vertical=add(mul(up,cosine),mul(right,-sine));
    (meta.groups[group]??=[]).push(parts.length);
    parts.push([...point(depth,height,along).map(round),width,rise,length,colors[finish],...horizontal,...vertical]);
    site.count++;
  }
  return {box,site};
}

const letters={
  S:[31,16,16,31,1,1,31],U:[17,17,17,17,17,17,31],Z:[31,1,2,4,8,16,31],
  K:[17,18,20,24,20,18,17],A:[14,17,17,31,17,17,17]
};
function suzukaSign(draw){
  for(const [index,letter] of [...'SUZUKA'].entries()){
    for(const [row,bits] of letters[letter].entries()){
      for(const run of bits.toString(2).padStart(5,'0').matchAll(/1+/g)){
        const units=run[0].length;
        draw(index*6+run.index+units/2-17.5,3-row,units);
      }
    }
  }
}

function pitComplex(plan,colors){
  const {meta,parts}=plan,base=meta.pitBase,apron=collisionSampler(base.spans.map(span=>parts[span.index]));
  function building(name,center,length){
    const front=base.edgeX-24,first=apron(front,center-length/2),last=apron(front,center+length/2);
    const grade=(last-first)/length;
    const result=structure(plan,colors,name,'pitBuildings',[front,(first+last)/2,center],[1,0,0],grade);
    result.site.length=length;
    return result;
  }
  const bays=24,pitch=23,length=bays*pitch;
  const {box,site}=building('Pit garages',1270,length);
  Object.assign(site,{bays,bayPitch:pitch});
  box(-40,6.3,0,2,15.4,length,'graphite');
  box(-20,14.3,0,45,1.6,length+2,'porcelain');
  box(-21,20.1,0,36,10,length,'glass');
  box(-21,16,0,37,1.8,length,'silver');
  box(-21,23.8,0,37,1.2,length,'sky');
  box(-21,25.6,0,41,1.5,length+4,'porcelain');
  box(-21,26.65,0,41.2,.6,length+4,'steel');
  box(2.7,15,0,.8,2.8,length+2,'navy');
  box(3.2,16.6,0,.5,.5,length+2,'porcelain');
  box(-.6,27.9,0,.4,2.2,length,'silver');
  box(-41.2,27.9,0,.4,2.2,length,'silver');
  const stripes=['scarlet','cobalt','teal','gold','navy','vermilion'];
  for(let index=0;index<=bays;index++){
    const boundary=index*pitch-length/2;
    box(-19.5,6.1,boundary,40,15,1.6,'silver');
    box(.7,6.25,boundary,.65,14.5,1.65,'porcelain');
    box(-21,20.5,boundary,37.5,8.4,1.1,'porcelain');
    if(index===bays)break;
    const middle=boundary+pitch/2;
    box(-21,20.5,middle,36.5,7.9,.42,'steel');
    box(-21,20.5,middle-pitch/4,36.5,7.9,.42,'steel');
    box(-21,20.5,middle+pitch/4,36.5,7.9,.42,'steel');
    box(3.25,15,middle,.5,2.2,pitch-.65,stripes[Math.floor(index/2)%stripes.length]);
    box(.6,12.85,middle,1.4,1.25,pitch-1.6,'graphite');
  }
  for(let index=0;index<6;index++){
    const center=(index-2.5)*pitch*4;
    box(-26,28.8,center,20,4,pitch*3.3,'silver');
    box(-26,31,center,22,.9,pitch*3.4,'porcelain');
    box(-15.8,28.8,center,.6,2.3,pitch*3,'graphite');
  }

  const control=building('Race control and podium',897,184).box;
  control(-20,10,0,44,22,184,'silver');
  control(-20,5,0,45,8,181,'graphite');
  for(const height of [14,22,30]){
    control(-20,height,0,46,7.7,184,'glass');
    control(-20,height+2.3,0,46.6,1.5,184.2,'sky');
    control(-20,height+4,0,49,1.5,187,'porcelain');
  }
  for(let offset=-90;offset<=90;offset+=12)control(-20,22,offset,47,24,.85,'silver');
  control(-20,35.25,0,50,.95,187,'scarlet');
  control(-21,39,-28,34,7,112,'silver');
  control(-21,43,-28,38,1.6,116,'porcelain');
  control(5,14,0,1,8,60,'navy');
  control(8,10,0,14,1,63,'porcelain');
  control(14.25,11.3,0,1,2.5,63,'scarlet');
  control(7,18.3,0,16,.8,64,'porcelain');
  for(const offset of [-30,30])control(13,14,offset,1,8,1,'silver');
  control(4.9,24,-38,1.4,11,51,'navy');
  suzukaSign((along,height,units)=>control(5.7,24+height*1.22,-38-along*1.22,.38,1.24,units*1.22,'porcelain'));
  control(-18.2,25,68,40,52,35,'porcelain');
  control(-17,46,68,41,12,36,'navy');
  control(-17,52,68,44,1.4,39,'scarlet');
  control(-17,56.8,68,42,8.2,37,'glass');
  control(-17,59.1,68,42.3,1.2,37.3,'sky');
  for(const offset of [50,59,68,77,86])control(-17,57,offset,43,8,.7,'silver');
  control(-17,61.5,68,47,1.6,43,'porcelain');
  control(-17,62.7,68,43,.9,39,'steel');
  for(const side of [-1,1])control(4.2,24,68+side*16,2,51,3,'scarlet');
  for(const offset of [-9,0,9])control(4,46,68+offset,1.2,8,5,'graphite');

  const service=building('Paddock service hall',673,204).box;
  service(-22,7,0,42,17,204,'silver');
  service(-22,12.5,0,43,4,204.4,'glass');
  service(-22,16,0,47,1.7,209,'porcelain');
  service(-22,17.2,0,47.2,.8,209,'cobalt');
  service(-22,19,-52,31,4,84,'steel');
  service(-22,21.4,-52,34,1.2,87,'porcelain');
  for(let index=-3;index<=3;index++){
    const along=index*28;
    service(-.7,4.6,along,1,10.2,24,'graphite');
    service(-.1,5,along,.8,8.5,22,'steel');
    service(.4,7.6,along,.4,1.5,21,'sky');
  }
}

function grandstand(plan,colors,ground,{name,front,right,length,main=false,roof=false}){
  const depth=main?76:44,along=[-right[2],0,right[0]];
  const sample=(across,distance)=>{
    const position=add(front,add(mul(along,distance),mul(right,across)));
    return ground(position[0],position[2]);
  };
  const grade=(sample(0,length/2)-sample(0,-length/2))/length;
  const heights=[],samples=Math.ceil(length/10);
  for(let index=0;index<=samples;index++){
    const distance=length*(index/samples-.5);
    for(let across=0;across<=depth;across+=4)heights.push(sample(across,distance)-distance*grade);
  }
  const top=Math.max(...heights)+2,bottom=Math.min(...heights)-2;
  if(!Number.isFinite(top-bottom))throw Error(`${name} has no terrain support`);
  const {box,site}=structure(plan,colors,name,'grandstands',[front[0],top,front[2]],right,grade);
  Object.assign(site,{length,depth,roof,rows:main?22:12});
  box(depth/2,(bottom-top)/2,0,depth,top-bottom,length,'steel');
  box(depth/2,.6,0,depth+1,1.3,length+.8,'porcelain');
  box(0,1.8,0,1,1.2,length,'scarlet');
  const sections=main?10:Math.ceil(length/72);
  function tier(start,base,rows,lettering=false){
    const run=2.9,rise=1.45;
    for(let row=0;row<rows;row++){
      const across=start+run*(row+.5),height=base+rise*(row+1);
      box(across,(height+base)/2,0,run,height-base,length,'silver');
      const stripe=lettering?length*.16:length*.22;
      const center=length-2*stripe;
      box(across,height+.36,0,run+.05,.84,center,lettering?'navy':'cobalt');
      box(across+1.02,height+1,0,.72,1.1,center,lettering?'cobalt':'blue');
      for(const side of [-1,1]){
        const offset=(length-stripe)/2;
        box(across,height+.4,side*offset,run+.18,1,stripe,'scarlet');
        box(across+1.02,height+1,side*offset,.8,1.25,stripe,'vermilion');
      }
    }
    if(lettering)suzukaSign((offset,height,units)=>{
      const row=height+5,across=start+run*(row+.5),level=base+rise*(row+1);
      box(across,level+.72,offset*14,run+.25,1.95,units*14,'porcelain');
    });
    for(let index=0;index<=sections;index++){
      const offset=(index/sections-.5)*(length-4);
      const pitch=Math.atan2(rise,run);
      box(start+rows*run/2,base+rows*rise/2+1.6,offset,rows*Math.hypot(run,rise),1.8,3.7,'porcelain',pitch);
      box(start+rows*run/2,base+rows*rise/2+2.65,offset,rows*Math.hypot(run,rise),.35,.5,'steel',pitch);
    }
  }
  tier(4,1.25,main?10:12);
  if(main){
    box(54,11,0,43,21,length,'graphite');
    box(53.8,18.4,0,43.6,5.2,length,'glass');
    box(53,21.4,0,48,1.3,length+1,'porcelain');
    box(29,22.5,0,.9,1.5,length,'navy');
    for(let index=0;index<=sections;index++)box(32,18.3,(index/sections-.5)*(length-3),1,5,2,'silver');
    tier(37,22,12,true);
    box(76,11,0,1,17,length,'graphite');
    box(76.3,21,0,1.5,2,length,'scarlet');
    box(76,32,0,1,11,length,'glass');
    box(76.5,36,0,.6,2,length,'sky');
    for(let index=0;index<=sections;index++){
      const offset=(index/sections-.5)*(length-4);
      box(76.5,21,offset,2,41,4,'porcelain');
      if(index===sections)break;
      const door=offset+(length-4)/sections/2;
      box(76.65,7,door,.9,12,21,'steel');
      box(77,13.6,door,4,1,25,'silver');
    }
  }
  const crest=main?41:20;
  box(depth-2,crest/2,0,4,crest,length,'silver');
  box(depth-2,crest+.65,0,4.3,1.5,length,'navy');
  if(!roof)return;
  const high=crest+14,reach=depth-6,angle=-.105;
  box(depth-reach/2,high,0,reach,1.6,length+5,'porcelain',angle);
  box(6,high+reach*.052,0,1.4,2.7,length+6,'scarlet');
  box(6,high+reach*.052-1.7,0,1.6,.8,length+6,'navy');
  box(depth-1,high-reach*.052,0,2,2.5,length+6,'steel');
  for(let index=0;index<=sections;index++){
    const offset=(index/sections-.5)*(length-3);
    box(depth-2,(high+6)/2,offset,2.6,high+6,2.8,'porcelain');
    box(depth-reach/2,high+1.1,offset,reach,.9,2,'steel',angle);
    box(depth-reach*.32,high+3.25,offset,reach*.6,.75,1.3,'silver',.105);
    box(depth-11,high-6.9,offset,20,1.4,1.6,'steel',-.42);
  }
}

export function addBuildings(plan){
  const {meta,parts,centerline}=plan;
  const colors=Object.fromEntries(Object.entries(finishes).map(([name,rgb])=>[name,meta.palette.push({name,rgb,material:'Concrete'})]));
  meta.structures=[];
  pitComplex(plan,colors);
  const ground=collisionSampler(meta.groups.terrain.map(index=>parts[index]));
  grandstand(plan,colors,ground,{name:'Main grandstand',front:[1397,0,1270],right:[1,0,0],length:850,main:true,roof:true});
  grandstand(plan,colors,ground,{name:'First corner approach',front:[1399,0,2026],right:[1,0,0],length:540});
  const stands=[
    ['First corner',150,1,165,220,true],['S curves',206,1,96,245],['Dunlop',256,1,149,200],
    ['Degner',490,1,157,215],['Hairpin',585,-1,123,240,true],['Spoon',769,-1,172,230],
    ['130R',1035,1,113,230],['Chicane',1112,1,129,210,true]
  ];
  for(const [name,row,side,distance,length,roof] of stands){
    const index=row*8,before=centerline[index-1],after=centerline[index+1];
    const right=mul(unit([after[2]-before[2],0,before[0]-after[0]]),side);
    const front=add(centerline[index].slice(0,3),mul(right,distance));
    grandstand(plan,colors,ground,{name,front,right,length,roof});
  }
  meta.variant='suzuka-grandstands';
  meta.partCount=parts.length;
  meta.groupCounts=Object.fromEntries(Object.entries(meta.groups).map(([name,ids])=>[name,ids.length]));
  return plan;
}
