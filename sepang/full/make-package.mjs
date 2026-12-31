import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {immutable} from '../../spa/make-package.mjs';
import {here,read,prepare,verifyPair} from './prepare-runtime.mjs';

const remote='https://raw.githubusercontent.com/Clarissv/Claris-Track-Project/main/sepang/full/';

// Lua's modulo operator uses a nonnegative remainder even for negative X/Z.
export function checksum(parts) {
  let n=0;
  for (const p of parts) for (const v of p) {
    n=(n*65599+Math.floor(v*10000+.5))%2147483647;
    if (n<0) n+=2147483647;
  }
  return String(n);
}

// Construct both packages in memory. The version of the completed road is
// part of the scenery package, so any change to that road pins a new pair.
export function stage(plan,base) {
  const path=base?'barriers/':'';
  let total;
  if (base) {
    const road=base.plan;
    total=verifyPair(road,plan);
    const {asphalt,pitLane}=road.meta.groups;
    const refs=new Set([asphalt[0],asphalt[asphalt.length>>1],asphalt.at(-1),pitLane[0],pitLane.at(-1),road.parts.length-1]);
    const requiredBase={version:base.version,count:road.parts.length,checksum:checksum(road.parts),
      references:[...refs].map(i=>({index:i+1,part:road.parts[i]}))};
    plan={...plan,meta:{...plan.meta,requiredBase}};
  }
  const {files,loader}=prepare(plan,!!base);
  const hash=crypto.createHash('sha256').update(remote+path).update(loader);
  for (const [name,body] of Object.entries(files)) hash.update(name).update('\0').update(body);
  const version=hash.digest('hex').slice(0,20);
  const url=remote+path+'releases/'+version+'/';
  files['loader.lua']=loader.replace('__RELEASE_BASE__',url);
  if (base) files['build-all.lua']=files['build-all-template.luau']
    .replace('__ROAD_BASE__',base.url).replace('__BARRIER_BASE__',url).replace('__TOTAL_OBJECTS__',String(total));
  return {path,url,version,files,plan,total};
}

export function writeStage({path,version,files,plan,total}) {
  const dir=new URL(path,here),release=new URL('releases/'+version+'/',dir);
  fs.mkdirSync(release,{recursive:true});
  const manifest={format:'sepang-full-github-release-v1',version,partsSha256:plan.meta.partsSha256,
    partCount:plan.parts.length,totalWithExistingGrass:plan.parts.length+1,
    ...(total?{combinedObjects:total,requiredBase:plan.meta.requiredBase.version}:{}),files:[]};
  for (const [name,source] of Object.entries(files)) {
    const body=Buffer.from(source);
    manifest.files.push({path:'releases/'+version+'/'+name,...immutable(release,name,body)});
  }
  for (const name of ['loader.lua','sepang-builder.lua']) fs.writeFileSync(new URL(name,dir),files[name]);
  if (total) fs.writeFileSync(new URL('build-all.lua',here),files['build-all.lua']);
  fs.writeFileSync(new URL('release-manifest.json',dir),JSON.stringify(manifest,null,2)+'\n');
  console.log('Sepang Full',path?'scenery':'road',version,plan.parts.length,'parts');
}

// The local entry point has the same save-mode and preflight checks as the
// pinned loader. Embed functions and data so it also works before publishing.
export function bundle(road,scenery) {
  assert.equal(scenery.plan.meta.requiredBase.version,road.version);
  const embedded=[];
  for (const [label,{files}] of [['road',road],['barrier',scenery]]) {
    const json=files['runtime-plan.json'];
    assert(!json.includes(']===]'));
    embedded.push('local function '+label+'Run(...)',files['sepang-builder.lua'],'end',
      'local '+label+'Plan=[===['+json+']===]');
  }
  const source=scenery.files['build-all.lua'].replace(/-- BEGIN PACKAGE INPUTS[\s\S]*?-- END PACKAGE INPUTS/,()=>embedded.join('\n'));
  assert(!source.includes('HttpGet') && source.includes('local function barrierRun('));
  return '-- Sepang Full. Pass "nosave" or an explicit save slot (1-4). A slot replaces its existing save.\n'+source;
}

if (process.argv[1]===fileURLToPath(import.meta.url)) writeStage(stage(read('sepang-plan.json')));
