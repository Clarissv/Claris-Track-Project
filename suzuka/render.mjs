import fs from 'node:fs';
import {render} from './lib/render.mjs';
const here=new URL('./',import.meta.url),plan=JSON.parse(fs.readFileSync(new URL('suzuka-plan.json',here)));
const {meta}=plan,anchor=meta.placementAnchor.position;
const place=(east,height,north)=>[east,meta.groundLift+height,north];
const plate=[anchor[0],-meta.settings.groundClearance-.5,anchor[2],400,1,400,6,1,0,0,0,1,0];
plan.parts.push(plate);
const frontage=['grandstands','gantry','wheel','groves'];
const stands=['pitBuildings','gantry','groves'];
fs.writeFileSync(new URL('build-3d.png',here),render(plan,1500,1100));fs.writeFileSync(new URL('build-topdown.png',here),render(plan,1500,1300,{top:true}));
const c=plan.meta.bridge.pairs[Math.floor(plan.meta.bridge.pairs.length/2)],lower=plan.parts[c.lower],upper=plan.parts[c.upper],target=lower.slice(0,3);fs.writeFileSync(new URL('build-crossover.png',here),render(plan,1300,900,{target,span:500}));
fs.writeFileSync(new URL('build-pit.png',here),render(plan,1400,900,{target:plan.meta.pitPoints[Math.floor(plan.meta.pitPoints.length/2)].pos,top:true,span:1500}));
const base=plan.meta.pitBase,middle=plan.meta.pitPoints[Math.floor((base.startIndex+base.endIndex)/2)].pos;
fs.writeFileSync(new URL('build-pit-base.png',here),render(plan,1650,700,{target:[base.edgeX-35,middle[1],middle[2]],span:1500,right:[0,0,1],up:[.5,.8660254,0],forward:[-.8660254,.5,0]}));
fs.writeFileSync(new URL('build-pit-base-join.png',here),render(plan,1400,850,{target:[base.edgeX,middle[1],middle[2]],span:180,right:[0,0,-1],up:[-.6,.8,0],forward:[.8,.6,0]}));
for(const [name,target,span,yaw,pitch,foreground] of [
  ['pit-buildings',place(1238,-33,1065),1030,1.79,.21,frontage],
  ['race-control',place(1240,-22,682),312,2.09,.19,frontage],
  ['garage-bays',place(1244,-40,1427),286,1.07,.17,frontage],
  ['centre-house',place(1115,-41,1154),284,-2.04,.43,'groves'],
  ['service-hall',place(1165,-28,378),186,1.94,.34,frontage],
  ['grandstand',place(1430,-19,1026),964,-1.26,.23,stands],
  ['grandstand-suite',place(1452,-10,1254),315,-1.08,.21,stands],
  ['spawn',[1530,28,1518],545,1.24,.47],
  ['chicane-seats',place(986,10,-160),450,-.32,.4],
  ['200r-bank',place(-1040,-8.35,-1710),425,1.85,.20],
  ['backstretch',place(-1054,-10.35,-1735),510,-1.23,.105,'groves'],
  ['paddock',place(1330,-31,1122),1065,2.66,.55],
  ['starting-grid',plan.meta.circuitDetails.start,238,3.04,.33],
  ['wheel',plan.meta.circuitDetails.wheel.center,520,-2.38,.27],
  ['braking-zone',place(1362,-76.35,2140),172,-2.92,.15],
  ['spoon-bend',plan.centerline[790*8].slice(0,3),830,-.45,.43]
]){
  const hidden=new Set([foreground].flat().flatMap(group=>meta.groups[group]??[]));
  const scene={...plan,parts:plan.parts.filter((part,index)=>!hidden.has(index))};
  const cosine=Math.cos(yaw),sine=Math.sin(yaw),rise=Math.sin(pitch),run=Math.cos(pitch);
  const view={target,span,antialias:true,right:[cosine,0,-sine],up:[-sine*rise,run,-cosine*rise],forward:[sine*run,rise,cosine*run]};
  const height=['spawn','paddock','wheel','spoon-bend','starting-grid','grandstand-suite'].includes(name)?920:
    ['centre-house','garage-bays','race-control'].includes(name)?764:600;
  fs.writeFileSync(new URL(`build-${name}.png`,here),render(scene,1800,height,view));
}
const p=plan.parts[plan.meta.surfaceSmoothing.roadJoins.worst[0]];fs.writeFileSync(new URL('build-road-joint.png',here),render(plan,1200,800,{target:p.slice(0,3),span:100}));
const chicane=plan.centerline[1110*8].slice(0,3);fs.writeFileSync(new URL('build-chicane.png',here),render(plan,1300,1000,{target:chicane,top:true,span:700}));
fs.writeFileSync(new URL('build-pit-entry.png',here),render(plan,1400,1000,{target:plan.meta.pitPoints[0].pos,top:true,span:900}));
const approachTarget=plan.meta.pitPoints[Math.floor(plan.meta.pitLayout.straightStartIndex*.45)].pos;
fs.writeFileSync(new URL('build-pit-approach.png',here),render(plan,1500,900,{target:approachTarget,span:800,right:[0,0,1],up:[1,0,0],forward:[0,1,0]}));
const straight=plan.centerline[60*8].slice(0,3);fs.writeFileSync(new URL('build-main-straight.png',here),render(plan,1300,950,{target:straight,top:true,span:850}));
const firstKerb=plan.parts[plan.meta.groups.curbs[Math.floor(plan.meta.groups.curbs.length*.7)]];fs.writeFileSync(new URL('build-kerb-detail.png',here),render(plan,1300,900,{target:firstKerb.slice(0,3),top:true,span:160}));
for(const [name,row,span] of [['first-corner',165,1100],['snake',280,1700],['degner',488,1200],['200r',712,700],['130r',1017,1400],['hairpin',579,1000],['spoon',790,1250]])fs.writeFileSync(new URL(`build-${name}.png`,here),render(plan,1400,1000,{target:plan.centerline[row*8].slice(0,3),top:true,span}));
