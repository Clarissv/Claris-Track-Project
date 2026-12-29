import {read} from '../model.mjs';

// Feed the two pinned JSON documents to the Lua 5.1 mocks without another
// JSON decoder. Use the release files, not the richer development plans.
function lua(value) {
  if (Array.isArray(value)) return '{'+value.map(lua).join(',')+'}';
  if (value===null) return 'nil';
  if (typeof value!=='object') return JSON.stringify(value);
  return '{'+Object.entries(value).map(([k,v])=>'['+JSON.stringify(k)+']='+lua(v)).join(',')+'}';
}
for (const [name,prefix] of [['basePlan',''],['sceneryPlan','barriers/']]) {
  const version=read(prefix+'release-manifest.json').version;
  console.log('local '+name+'=(function() return '+lua(read(prefix+'releases/'+version+'/runtime-plan.json'))+' end)()');
}
