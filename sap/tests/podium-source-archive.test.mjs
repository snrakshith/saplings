import test from 'node:test';
import assert from 'node:assert/strict';
import {createSourceArchive} from '../server/modules/podium/templates/source-archive.ts';
import {templatePreflight} from '../server/modules/podium/templates/source-preflight.ts';
test('original source archive deterministic, bounded and regular-file only',()=>{
 const plan={files:[{path:'src/main.ts',content:'export const one=1;'}]};
 const a=createSourceArchive(plan),b=createSourceArchive(plan);
 assert.equal(a.sha256,b.sha256);assert.deepEqual(a.archive,b.archive);assert.equal(a.manifest.files[0].path,'src/main.ts');
 for(const path of ['../escape','.git/config','CON','saplings-source-manifest.json'])assert.throws(()=>createSourceArchive({files:[{path,content:'x'}]}));
 assert.throws(()=>createSourceArchive({files:[{path:'a',content:'x'},{path:'A',content:'y'}]}));
 assert.throws(()=>createSourceArchive({files:[{path:'a',content:'x'},{path:'a/b',content:'y'}]}));
 assert.throws(()=>createSourceArchive({files:[{path:'a',content:'x'.repeat(1024*1024+1)}]}));
});
test('category preflight reports actual relocated source and does not claim generation',()=>{
 for(const id of ['api-as-a-service','internal-enterprise-tools','mobile-saas']){
 const result=templatePreflight(id);assert.equal(result.available+result.missing.length,result.required);assert.equal(result.generatorReady,false);assert.ok(result.files.every(x=>/^[a-f0-9]{64}$/.test(x.sha256)));assert.ok(result.blockers.length);
 }assert.throws(()=>templatePreflight('../bad'));
});
