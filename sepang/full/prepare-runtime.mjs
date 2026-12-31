import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {sha} from '../../red-bull-ring/reference.mjs';
import {runtimePlan} from '../../spa/make-package.mjs';

export const here=new URL('./',import.meta.url);
export const text=file=>fs.readFileSync(new URL(file,here),'utf8').replaceAll('\r\n','\n');
export const read=file=>JSON.parse(text(file));

// Keep a single copy of the Jakarta placement and save logic. Only the
// circuit identity, catalog, checkpoint names and plan groups change here.
export function template(file) {
  return text('../../spa/'+file)
    .replaceAll('SPA-FRANCORCHAMPS','SEPANG INTERNATIONAL CIRCUIT')
    .replaceAll('Spa-Francorchamps','Sepang International Circuit')
    .replaceAll('Circuit circuit loader','Circuit loader')
    .replaceAll('SpaFullBuild','SepangFullBuild')
    .replace(/\bSpa(?=[A-Z]|\b)/g,'SepangFull')
    .replaceAll('spa-elevated-v1','sepang-full-v1')
    .replaceAll('spa-clear-start-compact-jakarta-checkpoint','sepang-full-jakarta-checkpoint')
    .replaceAll('spa-barriers-jakarta-checkpoint','sepang-full-barriers-jakarta-checkpoint')
    .replaceAll('spa-checkpoint-v','sepang-full-checkpoint-v')
    .replaceAll('/spa/','/sepang/full/')
    .replace(/\bspa(?=%?-)/g,'sepang')
    .replaceAll('SepangFullBarriers/sepang-plan.json','SepangFullBarriers/barrier-plan.json')
    .replaceAll('matching compact','matching Sepang Full')
    .replaceAll('completed compact','completed Sepang Full')
    .replaceAll('matching clear-start','matching Sepang Full')
    .replaceAll(' or _G.SepangFullLegacyBuilder','')
    .replaceAll('_G.SepangFullLegacyBuilder','_G.SpaBuilder')
    .replaceAll('_G.SepangFullLegacyClearStartBuilder','_G.SpaBarriersBuilder')
    .replaceAll('Pause the standard Sepang International Circuit builder before building this version','Pause the Spa builder first')
    .replaceAll('Pause the original clear-start builder before building compact terrain','Pause the Spa scenery builder first')
    .replaceAll('Pause the Sepang builder before building Sepang International Circuit','Pause the earlier Sepang builder first')
    .replace('    _G.SepangFullBuild.Show()',
      '    assert(_G.SepangFullBuild.Slot==slot,"Keep the save slot chosen for the existing build")\n    _G.SepangFullBuild.Show()')
    .replaceAll('native woodland','native vegetation')
    .replaceAll('woodland','vegetation');
}

// Each range is a run in placement order, even if groups are interleaved.
function ranges({meta,parts},scenery) {
  const names=Array(parts.length).fill(null);
  for (const [key,indices] of Object.entries(meta.groups)) {
    assert(/^[\w -]+$/.test(key),'Invalid group '+key);
    for (const i of indices) {
      assert(Number.isInteger(i) && names[i]===null,'Duplicate or invalid index '+i);
      names[i]=key;
    }
  }
  assert(!names.includes(null),'Part missing from placement groups');
  if (scenery) {
    const walls=meta.catalogRoles[0].partIndices.length;
    names.fill('walls and fencing',0,walls).fill('vegetation',walls);
  }
  const groups=[];
  for (let i=0;i<names.length;i++) {
    if (names[i]!==names[i-1]) groups.push([names[i],i+1,i+1]);
    else groups.at(-1)[2]=i+1;
  }
  return '{'+groups.map(([name,a,b])=>'{"'+name+'",'+a+','+b+'}').join(',')+'}';
}

export function prepare(plan,scenery=false) {
  const {meta,parts}=plan;
  assert.equal(meta.format,'sepang-full-v1');
  assert.equal(meta.variant,scenery?'pit-apron-barriers':'pit-apron');
  assert.equal(meta.gameTarget.placeId,14005966837);
  assert.equal(meta.partCount,parts.length);
  assert.equal(meta.partsSha256,sha(JSON.stringify(parts)),'Unverified geometry');
  assert.equal(meta.placementAnchor.name,'pit-apron');
  assert.equal(meta.placementAnchor.position[1],0);
  const [primary,...props]=meta.catalogRoles;
  assert.equal(primary.name,scenery?'Others68':'Others75');
  assert.equal(primary.appearance,'color');
  const native=props.map(r=>r.name);
  assert(!native.length || scenery && props.every(r=>r.appearance==='template' && /^[a-zA-Z]\w*$/.test(r.name)));
  assert.equal(new Set(native).size,native.length,'Duplicate vegetation names');
  if (scenery) {
    const wallCount=primary.partIndices.length;
    assert(primary.partIndices.every(i=>i>=0 && i<wallCount),'Place all walls before vegetation');
    const all=meta.catalogRoles.flatMap(r=>r.partIndices);
    assert.equal(new Set(all).size,parts.length);
    assert.equal(all.length,parts.length);
    assert(all.every(i=>Number.isInteger(i) && i>=0 && i<parts.length),'Invalid scenery index');
    const visual=new Set(meta.nonCollidingPartIndices);
    assert(props.every(r=>r.partIndices.every(i=>visual.has(i))),'Vegetation must be noncolliding');
  }
  const path=scenery?'barriers/':'';
  const catalog=template('barriers/vegetation-catalog.luau')
    .replace('__VEGETATION_NAMES__','{'+native.map(n=>n+'=true').join(',')+'}');
  const expand=body=>body.replace('-- VEGETATION_CATALOG',()=>catalog);
  const builder=template(path+'builder-template.luau')
    .replace(/MaxObjects = \d+/,'MaxObjects = '+(scenery?parts.length:9498))
    .replace(/local AUTO_GROUPS = [^\n]+/,'local AUTO_GROUPS = '+ranges(plan,scenery))
    .replace('-- GENERATED_DATA',()=>expand(template(path+'plan-loader.luau')));
  const files={'sepang-builder.lua':builder,'runtime-plan.json':JSON.stringify(runtimePlan(plan))};
  const helpers=['save','checkpoint','diagnose','continue'];
  if (!scenery) helpers.push('recovery');
  for (const helper of helpers) files['sepang-'+helper+'.lua']=template(path+'spa-'+helper+'.lua');
  if (scenery) files['build-all-template.luau']=expand(template(path+'build-all-template.luau'));
  return {files,loader:template(path+'github-loader-template.luau')};
}

export function verifyPair(road,walls) {
  const total=1+road.parts.length+walls.parts.length;
  assert(total<9500,'Full build exceeds 9,499 objects including grass');
  assert.equal(walls.meta.audit.combinedObjects,total);
  assert.deepEqual(road.meta.placementAnchor,walls.meta.placementAnchor);
  for (const key of ['centerlineSha256','sourceSha256']) {
    if (walls.meta[key]) assert.equal(road.meta[key],walls.meta[key],'Mismatched '+key);
  }
  return total;
}

if (process.argv[1]===fileURLToPath(import.meta.url)) {
  const road=read('sepang-plan.json'),walls=read('barriers/barrier-plan.json');
  prepare(road);
  prepare(walls,true);
  console.log('Checked Sepang Full stages with',verifyPair(road,walls),'objects including grass');
}
