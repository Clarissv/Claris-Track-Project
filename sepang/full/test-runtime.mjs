import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {read,template,text} from './prepare-runtime.mjs';
import {stage,bundle} from './make-package.mjs';

// Feed the published JSON to the Lua mocks as tables. The mocked game does
// not include a JSON decoder, and the plans may contain negative coordinates.
function lua(value) {
  if (Array.isArray(value)) return '{'+value.map(lua).join(',')+'}';
  if (value===null) return 'nil';
  if (typeof value!=='object') return JSON.stringify(value);
  return '{'+Object.entries(value).map(([k,v])=>'['+JSON.stringify(k)+']='+lua(v)).join(',')+'}';
}
function inject(source,fields) {
  for (const [name,body] of Object.entries(fields)) {
    const marker='-- '+name;
    assert(source.includes(marker) && body,'Missing fixture '+name);
    source=source.replace(marker,()=>body);
  }
  return source;
}
function common(source,{files,path}) {
  const http=inject(template(path+'test-http-loader.lua'),{HTTP_LOADER_SOURCE:files['loader.lua']});
  return inject(source,{
    RED_BULL_RING_SCRIPT:files['sepang-builder.lua'],
    RED_BULL_RING_DIAGNOSTIC:files['sepang-diagnose.lua'],
    RED_BULL_RING_CHECKPOINT:files['sepang-checkpoint.lua'],
    SAVE_HELPER_SOURCE:files['sepang-save.lua'],
    HTTP_LOADER_TESTS:http,
  });
}
export function roadTests(road) {
  const tests=['test-save.lua','test-autosave.lua','test-recovery.lua'].map(template).join('\n');
  const base=inject(template('test-builder.lua'),{HTTP_LOADER_TESTS:tests+'\n-- HTTP_LOADER_TESTS',
    RECOVERY_HELPER_SOURCE:road.files['sepang-recovery.lua']});
  return common(base,road);
}
export function barrierTests(road,scenery) {
  const {files}=scenery;
  const native=JSON.parse(files['runtime-plan.json']).meta.catalogRoles.slice(1).map(r=>r.name);
  const mocks=template('test-builder.lua').split('local elevatedSentinel')[0]
    .replaceAll('SepangFull','SepangFullBarriers')
    .replaceAll('sepang-full-jakarta-checkpoint','sepang-full-barriers-jakarta-checkpoint')
    .replaceAll('SepangFullBarriers/sepang-plan.json','SepangFullBarriers/barrier-plan.json')
    .replace('return #builds:GetChildren() end','return 8294 + #builds:GetChildren() end')
    .replace('fixtureDocument.meta.catalogRoles = nil','fixtureDocument.meta.catalogRoles = defaultBarrierRoles');
  const stream=inject(template('barriers/test-streaming.lua'),{
    CONTINUE_SOURCE:files['sepang-continue.lua'],LEGACY_BARRIER_SOURCE:files['sepang-builder.lua']});
  const all=inject(template('barriers/test-all.lua'),{FULL_BUILD_SOURCE:files['build-all.lua']})
    .replace(/local nativeNames=\{.*\}/,'local nativeNames='+lua(native))
    .replace('resetFull();manifest.InvokeServer=function() local list=fullManifest()',
      'if #nativeNames>0 then\nresetFull();manifest.InvokeServer=function() local list=fullManifest()')
    .replace('nativeParts.Tree1.ClassName','nativeParts[nativeNames[1]].ClassName')
    .replace('for _,obj in pairs(nativeParts)','end\nfor _,obj in pairs(nativeParts)');
  const plans=[['basePlan',road],['sceneryPlan',scenery]].map(([key,stage])=>
    'local '+key+'=(function() return '+lua(JSON.parse(stage.files['runtime-plan.json']))+' end)()').join('\n');
  const paired=inject(text('test-pair.lua'),{'PINNED PLANS':plans,'ROAD SOURCE':road.files['sepang-builder.lua'],
    'LOCAL SOURCE':bundle(road,scenery)});
  const cases=inject(template('barriers/test-cases.lua'),{STREAMING_TESTS:stream,FULL_BUILD_TESTS:all,PAIRED_RELEASE_TESTS:paired});
  return common('local defaultBarrierRoles\n'+mocks+cases,scenery);
}

function verify(stage) {
  const {path,version,files}=stage;
  assert.equal(read(path+'release-manifest.json').version,version,'Outdated '+path+'release');
  for (const [file,source] of Object.entries(files)) {
    assert(text(path+'releases/'+version+'/'+file)===source,'Release mismatch '+file);
    if (['loader.lua','sepang-builder.lua'].includes(file)) assert(text(path+file)===source,'Stale '+file);
  }
}
if (process.argv[1]===fileURLToPath(import.meta.url)) {
  const road=stage(read('sepang-plan.json'));
  verify(road);
  if (process.argv[2]==='road') console.log(roadTests(road));
  else {
    const scenery=stage(read('barriers/barrier-plan.json'),road);
    verify(scenery);
    assert(text('build-all.lua')===scenery.files['build-all.lua'],'Stale coordinator');
    console.log(barrierTests(road,scenery));
  }
}
