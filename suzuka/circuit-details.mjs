import {boxBasis,round} from './lib/geometry.mjs';
import {add,cross,dot,mul,sub,unit} from './lib/track-geometry.mjs';
import {collisionSampler,topHeight} from './lib/surface-audit.mjs';
import {intersectsDomain} from './lib/domain.mjs';

const vertical=[0,1,0],east=[1,0,0];
const inks={pine:[30,78,60],cedar:[41,96,64],leaf:[66,121,69],lime:[104,142,72],bark:[96,77,59],
  ivory:[247,246,224],jade:[26,129,91],cherry:[215,45,53],ink:[25,37,52],sun:[250,183,55]};

function drawing(plan){
  const {meta,parts}=plan;
  for(const [name,rgb] of Object.entries(inks))meta.palette.push({name,rgb,material:'Concrete'});
  const palette=Object.fromEntries(meta.palette.map((entry,index)=>[entry.name,index+1]));
  function frame(group,origin,right=east,up=vertical){
    const back=cross(right,up);
    const point=(across,height,along)=>add(origin,add(mul(right,across),add(mul(up,height),mul(back,along))));
    function box(across,height,along,width,rise,length,finish,angle=0){
      const cosine=Math.cos(angle),sine=Math.sin(angle);
      const axis=add(mul(right,cosine),mul(up,sine)),normal=add(mul(up,cosine),mul(right,-sine));
      const index=parts.length;
      parts.push([...point(across,height,along).map(round),width,rise,length,palette[finish],...axis,...normal]);
      (meta.groups[group]??=[]).push(index);
      if(group==='gridPaint'||group==='pitPaint')meta.nonCollidingPartIndices.push(index);
      return index;
    }
    function beam(from,to,depth,gauge,thickness,finish){
      const horizontal=to[0]-from[0],rise=to[1]-from[1],length=Math.hypot(horizontal,rise);
      const across=(to[0]+from[0])/2,height=(to[1]+from[1])/2;
      if(Math.abs(horizontal)>Math.abs(rise))return box(across,height,depth,length,gauge,thickness,finish,Math.atan(rise/horizontal));
      return box(across,height,depth,gauge,length,thickness,finish,-Math.atan(horizontal/rise));
    }
    return {box,beam,point};
  }
  return {frame,palette};
}

const strokes={
  S:[[2,3,-2,3],[-2,3,-2,0],[-2,0,2,0],[2,0,2,-3],[2,-3,-2,-3]],
  U:[[-2,3,-2,-3],[-2,-3,2,-3],[2,-3,2,3]],Z:[[-2,3,2,3],[2,3,-2,-3],[-2,-3,2,-3]],
  K:[[-2,3,-2,-3],[-2,0,2,3],[-2,0,2,-3]],A:[[-2,-3,0,3],[0,3,2,-3],[-1.35,-1,1.35,-1]],
  1:[[0,3,0,-3],[-1.6,1.7,0,3]],0:[[-2,3,2,3],[2,3,2,-3],[2,-3,-2,-3],[-2,-3,-2,3]]
};
export function label({beam},text,across,height,depth,size,finish){
  for(const [index,glyph] of [...text].entries()){
    const middle=across+(index-(text.length-1)/2)*6.5*size;
    for(const [left,bottom,right,top] of strokes[glyph==='5'?'S':glyph]){
      beam([middle+left*size,height+bottom*size],[middle+right*size,height+top*size],depth,1.12*size,.23,finish);
    }
  }
}

function paint(plan,frame){
  const {parts,meta}=plan,straight=parts[meta.roadSegments[0].index];
  const {right,up}=boxBasis(straight);
  const start=[straight[0],topHeight(straight,straight[0],1250),1250];
  const grid=frame('gridPaint',start,right,up);
  for(let column=0;column<24;column++)grid.box((column-11.5)*1.76,.044,column%2?-.88:.88,1.76,.04,1.76,'ivory');
  for(let slot=0;slot<24;slot++){
    const offset=slot%2?10:-10,along=-21-slot*22;
    grid.box(offset,.044,along,10,.04,.52,'ivory');
    for(const side of [-1,1])grid.box(offset+side*4.74,.044,along-4.26,.52,.04,8,'ivory');
  }
  const garage=meta.structures.find(site=>site.name==='Pit garages');
  const pitFrame=north=>{
    const slab=meta.pitBase.spans.map(span=>parts[span.index]).find(part=>Math.abs(part[2]-north)<part[5]*part[11]/2);
    const across=meta.pitBase.edgeX-11;
    return frame('pitPaint',[across,topHeight(slab,across,north),north],east,boxBasis(slab).up);
  };
  for(const [start,end] of garage.pairs){
    const north=garage.origin[2]+(start+end)/2/Math.hypot(1,garage.grade);
    const stall=pitFrame(north);
    for(const side of [-1,1])stall.box(side*5.5,.044,0,.48,.04,18,'ivory');
    stall.box(0,.044,9.35,11.48,.04,.7,'sun');
    stall.box(-7.8,.044,4,3.6,.04,.6,'sun');
  }
  for(const span of meta.pitBase.spans){
    const slab=parts[span.index];
    pitFrame(slab[2]+slab[12]*slab[4]/2).box(9.5,.044,0,.5,.04,slab[5]-.02,'sun');
  }
  return start;
}

function gantry(plan,frame,start){
  const {meta,parts}=plan,sign=frame('gantry',start,[-1,0,0]);
  const posts=[];
  for(const side of [-1,1]){
    const wall=parts[meta.barrierSpans.find(span=>span.start===0&&span.side===side).index];
    const offset=start[0]-wall[0],floor=topHeight(wall,wall[0],start[2])-start[1];
    posts.push(offset);
    sign.box(offset,(floor+21)/2,0,2.7,21-floor+.2,4.5,'steel');
    sign.box(offset,floor+.6,0,3.6,1.4,5.2,'ink');
    sign.beam([offset,14],[offset+side*7,21],0,1.2,2.2,'silver');
  }
  const length=posts[0]-posts[1]+4,middle=(posts[0]+posts[1])/2;
  sign.box(middle,25.5,0,length,9,5,'navy');
  sign.box(middle,30.5,0,length+.8,1,5.6,'cherry');
  sign.box(middle,20.6,0,length+.8,.8,5.6,'ivory');
  label(sign,'SUZUKA',0,25.5,2.6,1.06,'ivory');
  for(const side of [-1,1]){
    for(let stripe=0;stripe<3;stripe++)sign.box(side*(24+stripe*3),25.5,2.61,1.65,7.6,.24,['cherry','ivory','jade'][stripe],-.3);
  }
}

function brakeBoards(plan,frame){
  const {meta,centerline,parts}=plan,boards=[];
  const scale=meta.lapLengthStuds/meta.lapLengthMetres;
  for(const [corner,row,side] of [['First corner',133,1],['Degner',455,1],['Hairpin',576,-1],['Spoon',757,-1],['130R',989,-1],['Chicane',1089,-1]]){
    const turn=row*8;
    for(const meters of [150,100,50]){
      const station=centerline[turn][5]-scale*meters;
      const index=centerline.findIndex(point=>point[5]>=station);
      const before=centerline[index-1],after=centerline[index+1];
      const right=unit([before[2]-after[2],0,after[0]-before[0]]);
      const forward=[right[2],0,-right[0]];
      const target=add(centerline[index].slice(0,3),mul(forward,station-centerline[index][5]));
      let match;
      for(const span of meta.barrierSpans){
        const gap=Math.max(0,span.start-index,index-span.end);
        if(span.side!==side||gap>32)continue;
        const wall=parts[span.index],{back,up}=boxBasis(wall),alignment=dot(back,forward);
        if(Math.abs(alignment)<.01)continue;
        const top=add(wall.slice(0,3),mul(up,wall[4]/2));
        const distance=dot(sub(target,top),forward)/alignment;
        if(Math.abs(distance)>wall[5]/2-.3)continue;
        const base=add(top,mul(back,distance)),score=gap+Math.hypot(...sub(base,target));
        if(!match||score<match.score)match={base,span,score};
      }
      if(!match)throw Error(`${corner}: ${meters} board misses the wall`);
      const {base,span}=match;
      const sign=frame('brakeBoards',base,right);
      const width=meters===50?8:11.5;
      const post=sign.box(0,1.4,0,.6,3.2,.6,'steel');
      sign.box(0,5.65,0,width,5.4,.55,'ivory');
      sign.box(0,8.65,0,width,.6,.55,meters===50?'cherry':'navy');
      label(sign,String(meters),0,5.65,.38,.54,'ink');
      boards.push({corner,turn,meters,index,post,wall:span.index});
    }
  }
  return boards;
}

function observationWheel(frame,ground){
  const base=[1599,ground(1599,383)+5,383],right=unit([-.48,0,.88]);
  const {box,beam,point}=frame('wheel',base,right);
  const radius=68,height=85,sections=32;
  const radial=(angle,distance)=>[Math.cos(angle)*distance,height+Math.sin(angle)*distance];
  box(0,-4,0,130,8,48,'steel');
  box(0,.6,0,131,1.2,49,'porcelain');
  box(0,4.8,0,50,7.2,18,'glass');
  box(0,9,0,54,1.2,21,'navy');
  for(const side of [-1,1]){
    for(const leg of [-1,1]){
      box(leg*42,3.5,side*13,10,5,9,'silver');
      beam([leg*42,5],[0,height],side*13,4.5,4.5,'ivory');
    }
    box(0,33,side*13,58,2.2,2.2,'ivory');
    box(0,height,side*15.5,10,10,2,'cherry',Math.PI/4);
  }
  box(0,height,0,12,12,30,'navy');
  const colors=['cherry','vermilion','sun','jade','blue','cobalt'];
  for(let index=0;index<sections;index++){
    const angle=index*2*Math.PI/sections,next=(index+1)*2*Math.PI/sections;
    const edge=radial(angle,radius),inner=radial(angle,radius-7);
    beam(edge,radial(next,radius),0,2.6,4.2,'cherry');
    beam(inner,radial(next,radius-7),0,1.25,2.5,'ivory');
    if(index%2===0){
      const color=colors[Math.floor(index*colors.length/sections)];
      beam(radial(angle,5),edge,0,1.1,1.5,'ivory');
      box(edge[0],edge[1]-1.6,0,8.6,4.4,9.5,'glass');
      box(edge[0],edge[1]-5,0,9.2,2.4,10,color);
      box(edge[0],edge[1]+1.25,0,9.6,1.3,10.5,color);
    }else beam(inner,edge,0,1.3,2.5,'cherry');
  }
  return {base,center:point(0,height,0),radius,cabins:sections/2};
}

export function blocksView(stands,eastward,north,reach){
  return stands.some(({origin,right,length})=>{
    const across=eastward-origin[0],along=north-origin[2];
    const depth=across*right[0]+along*right[2];
    const station=along*right[0]-across*right[2];
    return depth<reach&&depth>-120-reach&&Math.abs(station)<length/2+reach;
  });
}

function landscape(plan,frame,ground){
  const {meta,parts,centerline}=plan,trees=[];
  const protectedGroups=['asphalt','pitLane','curbs','gravel','runoff','barriers','grandstands','pitBuildings','wheel','brakeBoards'];
  const exclusions=protectedGroups.flatMap(group=>meta.groups[group]).map(index=>{
    const part=parts[index];
    return {part,radius:Math.hypot(...part.slice(3,6))/2};
  });
  const anchor=meta.placementAnchor.position;
  const stands=meta.structures.filter(site=>site.group==='grandstands');
  let state=2001;
  const random=()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296;};
  const sites=[
    [153,1,16],[185,-1,13],[229,1,16],[287,-1,13],[338,1,13],[397,-1,17],
    [448,1,15],[505,1,16],[535,-1,11],[616,-1,13],[663,-1,15],[728,-1,13],
    [788,-1,22],[819,-1,16],[862,-1,18],[920,-1,16],[1034,-1,13],[1088,1,10]
  ];
  for(const [row,side,count] of sites){
    let planted=0;
    for(let attempt=0;attempt<count*5&&planted<count;attempt++){
      const index=row*8+Math.round((random()-.5)*195);
      const before=centerline[index-1],after=centerline[index+1];
      const right=unit([after[2]-before[2],0,before[0]-after[0]]);
      const offset=meta.barrierOffsets[side][index]+36+random()*94;
      const [eastward,roadHeight,north]=add(centerline[index].slice(0,3),mul(right,side*offset));
      const height=ground(eastward,north),width=14+random()*12,reach=width*.72;
      if(!Number.isFinite(height)||Math.abs(height-roadHeight)>26)continue;
      if(Math.max(Math.abs(anchor[0]-eastward),Math.abs(anchor[2]-north))<202+reach)continue;
      if(blocksView(stands,eastward,north,reach))continue;
      if(trees.some(tree=>Math.hypot(tree.eastward-eastward,tree.north-north)<(tree.width+width)*.64))continue;
      const domain={center:[eastward,north],halfSize:reach+6};
      if(exclusions.some(({part,radius})=>Math.abs(part[0]-eastward)<radius+domain.halfSize&&
        Math.abs(part[2]-north)<radius+domain.halfSize&&intersectsDomain(part,domain)))continue;
      const angle=random()*Math.PI,stem=7+random()*7,canopy=width*(.72+random()*.92);
      const {box}=frame('groves',[eastward,height,north],[Math.cos(angle),0,Math.sin(angle)]);
      box(0,stem/2-1,0,2.7,stem+2.5,2.7,'bark');
      const color=['pine','cedar','leaf','lime'][Math.floor(random()*3.35)];
      box(0,stem+canopy/2,0,width,canopy,width*.83,color);
      trees.push({eastward,north,width});
      planted++;
    }
  }
  return trees.length;
}

function finishes({meta,parts,centerline},palette){
  meta.palette[4].rgb=[82,127,65];
  meta.palette[7].rgb=[196,176,137];
  for(const span of meta.barrierSpans){
    const index=Math.round((span.start+span.end)/2),station=centerline[index][5];
    const atTurn=meta.barrierOffsets[span.side][index]>50;
    const paint=atTurn?['cherry','ivory','jade','ivory'][Math.floor(station/49)%4]:'silver';
    parts[span.index][6]=palette[paint];
  }
  for(const index of meta.groups.bridgeDeck)parts[index][6]=palette.navy;
}

export function addCircuitDetails(plan){
  const {frame,palette}=drawing(plan),{meta,parts}=plan;
  finishes(plan,palette);
  const start=paint(plan,frame);
  gantry(plan,frame,start);
  const boards=brakeBoards(plan,frame);
  const ground=collisionSampler(meta.groups.terrain.map(index=>parts[index]));
  const wheel=observationWheel(frame,ground);
  const trees=landscape(plan,frame,ground);
  meta.circuitDetails={start,boards,wheel,trees};
  meta.variant='suzuka-circuit';
  meta.partCount=parts.length;
  meta.groupCounts=Object.fromEntries(Object.entries(meta.groups).map(([name,ids])=>[name,ids.length]));
  return plan;
}
