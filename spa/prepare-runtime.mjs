import fs from 'node:fs';
import {here,read} from './model.mjs';

// Spa's templates are maintained here. Refresh only data-derived values so
// regenerating a release preserves the native catalog and pit spawn logic.
for (const [path,planName] of [['','spa-plan.json'],['barriers/','barrier-plan.json']]) {
  const file=new URL(path+'builder-template.luau',here);
  if (!fs.existsSync(new URL(path+planName,here))) continue;
  const {meta,parts}=read(path+planName);
  const vegetation=meta.groups.vegetation;
  // Rails and posts are interleaved with their supporting wall. Report their
  // actual combined range rather than three overlapping groups at autosave.
  const groups=vegetation ? [['walls and fencing',1,vegetation[0]],['woodland',vegetation[0]+1,parts.length]] :
    Object.entries(meta.groups).map(([key,ids])=>[key,ids[0]+1,ids.at(-1)+1]);
  for (const [i,[name,first,last]] of groups.entries()) {
    if (first!==(groups[i-1]?.[2]??0)+1 || first>last || last>parts.length) throw Error('Invalid stage range '+name);
  }
  if (groups.at(-1)[2]!==parts.length) throw Error('Missing stage range');
  const ranges=groups.map(([name,a,b])=>'{"'+name+'",'+a+','+b+'}').join(',');
  const input=fs.readFileSync(file,'utf8').replaceAll('\r\n','\n');
  const output=input.replace(/MaxObjects = \d+/,'MaxObjects = '+(path?parts.length:9498))
    .replace(/local AUTO_GROUPS = [^\n]+/,'local AUTO_GROUPS = {'+ranges+'}');
  if (input!==output) fs.writeFileSync(file,output);
  console.log('Prepared Spa',path||'base',parts.length,'objects');
}
