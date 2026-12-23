import fs from 'node:fs';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import vm from 'node:vm';
const here=new URL(process.env.SUZUKA_LOW_SPAWN==='1'?'./low-spawn/':'./',import.meta.url),read=name=>fs.readFileSync(new URL(name,here)),sha=b=>crypto.createHash('sha256').update(b).digest('hex'),plan=JSON.parse(read('suzuka-plan.json')),manifest=JSON.parse(read('release-manifest.json'));
for(const entry of manifest.files){const body=read(entry.path);assert.equal(body.length,entry.bytes);assert.equal(sha(body),entry.sha256);}
const runtime=JSON.parse(read(`releases/${manifest.version}/runtime-plan.json`));assert.equal(sha(Buffer.from(JSON.stringify(runtime.parts))),sha(Buffer.from(JSON.stringify(plan.parts))),'Release geometry differs from the generated plan');assert.equal(sha(Buffer.from(JSON.stringify(runtime.meta))),sha(Buffer.from(JSON.stringify(plan.meta))),'Release metadata differs from the generated plan');
const html=read('suzuka-3d-viewer.html').toString();assert.ok(!html.includes('/* GENERATED_DATA */'));assert.ok(!html.includes('/* SOURCE_ELEVATION */'));
const events=new Map(),elements=new Map(),draws=[],buffers=[];
const gl=new Proxy({createShader:()=>({}),getShaderParameter:()=>true,createProgram:()=>({}),getProgramParameter:()=>true,createBuffer:()=>({}),getUniformLocation:()=>({}),bufferData:(_,data)=>buffers.push(data.length),drawArraysInstanced:(_,a,b,count)=>draws.push(count)}, {get:(t,k)=>k in t?t[k]:()=>{}});
const element=id=>{if(!elements.has(id))elements.set(id,{checked:false,setAttribute(name,value){this[name]=value;},addEventListener:(name,callback)=>events.set(`${id}:${name}`,callback),getContext:()=>gl});return elements.get(id);};
const buttons=Array.from(html.matchAll(/<button id="([^"]+)"/g),match=>element(match[1]));
const context={document:{getElementById:element,querySelectorAll:()=>buttons,querySelector:element},innerWidth:1600,innerHeight:1100,devicePixelRatio:1,window:{}};vm.createContext(context);vm.runInContext(html.match(/<script>([\s\S]*)<\/script>/)[1],context);
const previewCount=plan.parts.length+1+Number(Boolean(plan.meta.spawnApproach));
assert.equal(draws.at(-1),previewCount);
element('reference').checked=true;
element('reference').onchange();
assert.equal(draws.at(-1),previewCount+Math.ceil((plan.centerline.length-1)/8));
element('reference').checked=false;
const cameras=['overview','detail','startpoint','pitentry','pitbase','crossover','firstcorner','snake','degner','200r','130r','hairpin','spoon','chicane'];
if(plan.meta.spawnApproach){
  assert.equal(element('access').hidden,false);
  assert.ok(element('height').textContent.includes(plan.meta.spawnAudit.pitHeightStuds.toFixed(1)));
  cameras.push('access','suite','house','service','infield');
}
if(plan.meta.circuitDetails){
  assert.equal(element('landmarks').hidden,false);
  assert.ok(element('stats').textContent.includes((plan.parts.length+1).toLocaleString()));
  cameras.push('grid','wheel','boards');
  if(plan.meta.terrain.support)cameras.push('backstretch');
}
if(plan.meta.structures){
  assert.equal(element('buildings').hidden,false);
  cameras.push('garages','control','stand');
}
for(const id of cameras){
  const before=draws.length;
  element(id).onclick();
  assert.equal(draws.length,before+1,`No render at ${id}`);
  if(plan.meta.spawnApproach)assert.deepEqual(buttons.filter(button=>button['aria-pressed']==='true'),[element(id)]);
  assert.equal(draws.at(-1),previewCount);
  assert.ok(vm.runInContext('[...target,yaw,pitch,distance].every(Number.isFinite)',context),id);
}
if(process.argv.includes('--reference-page'))fs.writeFileSync(new URL('browser-reference-check.html',here),html.replace('window.onresize=draw;draw();',"window.onresize=draw;draw();document.getElementById('reference').checked=true;document.getElementById('snake').onclick();"));
if(process.argv.includes('--reference-page'))fs.writeFileSync(new URL('browser-pit-base-check.html',here),html.replace('window.onresize=draw;draw();',"window.onresize=draw;draw();document.getElementById('pitbase').onclick();"));
console.log(JSON.stringify({release:manifest.version,parts:plan.parts.length,releaseHashes:'passed',runtimeMatchesPlan:true,previewAndReferenceToggle:'passed'}));
