import test from 'node:test';
import assert from 'node:assert/strict';
import {auditDeliveryPaths} from '../scripts/podium-delivery-audit.mjs';
test('delivery audit catches old paths, references and incomplete reads without confusing current paths',()=>{
 const roots=['platforms/podium/runtime/flow/package.json','platforms/podium/runtime/altair/package.json'];
 const contents=new Map(roots.map(p=>[p,'{}']));
 assert.equal(auditDeliveryPaths(roots,p=>contents.get(p)).ok,true);
 const files=[...roots,'martin/flow/package.json','scripts/build.mjs','docs/guide.md','broken.json'];
 contents.set('martin/flow/package.json','{}');contents.set('scripts/build.mjs','const path="platforms/altair/apps/api";');contents.set('docs/guide.md','Use platforms/podium/runtime/altair.');
 const r=auditDeliveryPaths(files,p=>{if(!contents.has(p))throw Error();return contents.get(p);});
 assert.deepEqual(r.oldPaths,['martin/flow/package.json']);
 assert.deepEqual(r.references,[{file:'scripts/build.mjs',line:1,retired:'platforms/altair'}]);
 assert.deepEqual(r.unreadable,['broken.json']);assert.equal(r.ok,false);
});
