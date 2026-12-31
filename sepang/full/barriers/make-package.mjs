import fs from 'node:fs';
import assert from 'node:assert/strict';
import {here,read} from '../prepare-runtime.mjs';
import {stage,writeStage,bundle} from '../make-package.mjs';

const road=stage(read('sepang-plan.json'));
assert.equal(read('release-manifest.json').version,road.version,'Package the current road first');
const scenery=stage(read('barriers/barrier-plan.json'),road);
const local=bundle(road,scenery);
writeStage(scenery);
const out=new URL('../../../Sepang Newest/',here);
fs.mkdirSync(out,{recursive:true});
fs.writeFileSync(new URL('build-local.lua',out),local);
console.log('Wrote Sepang Newest/build-local.lua for',scenery.total,'objects including grass');
