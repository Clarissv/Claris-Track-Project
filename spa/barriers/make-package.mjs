import fs from 'node:fs';
import {here,read} from '../model.mjs';
import {packageStage,immutable,expandCatalog} from '../make-package.mjs';
import {checksum} from './generate-reference.mjs';
const dir=new URL('./',import.meta.url),road=read('release-manifest.json'),plan=read('barriers/barrier-plan.json');
const base=read('spa-plan.json'),required=plan.meta.requiredBase;
if (road.version!==required.version || road.partsSha256!==base.meta.partsSha256 || checksum(base.parts)!==required.checksum)
  throw Error('Road release differs from barrier requirements');
const packaged=packageStage(dir,plan,'spa/barriers',['spa-save.lua','spa-checkpoint.lua','spa-diagnose.lua','spa-continue.lua','build-all-template.luau']);
const template=expandCatalog(fs.readFileSync(new URL('build-all-template.luau',dir),'utf8').replaceAll('\r\n','\n'),plan);
const all=Buffer.from(template.replace('__ROAD_BASE__','https://raw.githubusercontent.com/Clarissv/Claris-Track-Project/main/spa/releases/'+road.version+'/')
  .replace('__BARRIER_BASE__',packaged.base).replace('__TOTAL_OBJECTS__',String(plan.meta.audit.combinedObjects)));
const asset=immutable(packaged.release,'build-all.lua',all);
fs.writeFileSync(new URL('build-all.lua',here),all);
packaged.manifest.files.push({path:'releases/'+packaged.manifest.version+'/build-all.lua',...asset});
fs.writeFileSync(new URL('release-manifest.json',dir),JSON.stringify(packaged.manifest,null,2)+'\n');
console.log('Spa barriers',packaged.manifest.version,plan.parts.length,'parts. Combined with original grass',plan.meta.audit.combinedObjects);
