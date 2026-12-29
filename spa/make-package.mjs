import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import crypto from 'node:crypto';
import {here,read} from './model.mjs';
import {sha} from '../red-bull-ring/reference.mjs';

const text=(dir,name)=>fs.readFileSync(new URL(name,dir),'utf8').replaceAll('\r\n','\n');
export function expandCatalog(source,plan) {
  if (!source.includes('-- VEGETATION_CATALOG')) return source;
  const names=plan.meta.catalogRoles.filter(role=>role.appearance==='template').map(role=>role.name);
  if (!names.length || names.some(n=>!/^\w+$/.test(n))) throw Error('Missing native vegetation names');
  const catalog=text(here,'barriers/vegetation-catalog.luau')
    .replace('__VEGETATION_NAMES__','{'+names.map(n=>n+'=true').join(',')+'}');
  return source.replace('-- VEGETATION_CATALOG',()=>catalog);
}
export function immutable(dir,name,body) {
  const file=new URL(name,dir);
  if (fs.existsSync(file)) {
    if (sha(fs.readFileSync(file))!==sha(body)) throw Error('Immutable release changed '+file);
  } else fs.writeFileSync(file,body);
  return {bytes:body.length,sha256:sha(body)};
}

// Project the development plan onto the exact fields used by both the
// builder and the recovery/checkpoint helpers. No GLB or audit data needed.
export function runtimePlan({meta,parts}) {
  const fields=['format','variant','name','gameTarget','palette','partCount','placementAnchor','planBounds',
    'requiredBase','catalogRoles','nonCollidingPartIndices','partsSha256'];
  return {meta:Object.fromEntries(fields.filter(k=>k in meta).map(k=>[k,meta[k]])),parts};
}

export function packageStage(dir,plan,route,extras) {
  if (plan.meta.partsSha256!==sha(JSON.stringify(plan.parts))) throw Error('Unverified plan geometry');
  const builder=expandCatalog(text(dir,'builder-template.luau').replace('-- GENERATED_DATA',()=>text(dir,'plan-loader.luau')),plan);
  const loaderTemplate=text(dir,'github-loader-template.luau');
  const assets={'spa-builder.lua':Buffer.from(builder),'runtime-plan.json':Buffer.from(JSON.stringify(runtimePlan(plan)))};
  for (const name of extras) assets[name]=Buffer.from(expandCatalog(text(dir,name),plan));
  const hash=crypto.createHash('sha256').update(loaderTemplate);
  for (const [name,body] of Object.entries(assets)) hash.update(name).update('\0').update(body);
  const version=hash.digest('hex').slice(0,20),release=new URL('releases/'+version+'/',dir);
  fs.mkdirSync(release,{recursive:true});
  const base='https://raw.githubusercontent.com/Clarissv/Claris-Track-Project/main/'+route+'/releases/'+version+'/';
  assets['loader.lua']=Buffer.from(loaderTemplate.replace('__RELEASE_BASE__',base));
  const files=Object.entries(assets).map(([name,body])=>({path:'releases/'+version+'/'+name,...immutable(release,name,body)}));
  for (const name of ['spa-builder.lua','loader.lua']) fs.writeFileSync(new URL(name,dir),assets[name]);
  const manifest={format:'spa-github-release-v1',version,partsSha256:plan.meta.partsSha256,partCount:plan.parts.length,
    totalWithExistingGrass:plan.parts.length+1,...(plan.meta.requiredBase?{combinedObjects:plan.meta.audit.combinedObjects,
      requiredBase:plan.meta.requiredBase.version}:{}),files};
  fs.writeFileSync(new URL('release-manifest.json',dir),JSON.stringify(manifest,null,2)+'\n');
  return {base,manifest,release};
}

if (process.argv[1]===fileURLToPath(import.meta.url)) {
  const road=read('spa-plan.json');
  const packaged=packageStage(here,road,'spa',['spa-save.lua','spa-checkpoint.lua','spa-diagnose.lua','spa-continue.lua','spa-recovery.lua']);
  console.log('Spa road',packaged.manifest.version,road.parts.length,'parts');
}
