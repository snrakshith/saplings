import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
const root=new URL('../../',import.meta.url);
const products=['siza','podium','harbor','kingsman','pigeon','pulse','kubera'];
const all=new Set();
const allowed=(product,row)=>{
 const p=row.destination;
 if(row.state==='native-exact')return /^sap\/(ui|server|shared)\//.test(p)&&!p.includes('/_source/');
 return [`sap/ui/modules/${product}/_source/`,`sap/server/modules/${product}/_source/`,`sap/shared/${product}/_source/`,`sap/docs/source/${product}/`,`sap/tests/source/${product}/`,`sap/scripts/source/${product}/`,...(product==='podium'?['sap/templates/']:[])].some(prefix=>p.startsWith(prefix));
};
for(const product of products)test('relocated '+product+' source provenance and byte integrity',()=>{
 const manifest=JSON.parse(readFileSync(new URL('sap/docs/'+product+'-source-import.json',root),'utf8'));
 const seen=new Set();
 for(const row of manifest.files){
  assert.ok(row.source.startsWith((product==='siza'?'apps/siza':manifest.sourceRoot)+'/'));
  assert.ok(allowed(product,row),row.destination);assert.ok(!seen.has(row.source));seen.add(row.source);
  assert.ok(!all.has(row.destination)||row.state==='native-exact',row.destination);all.add(row.destination);
  assert.ok(!existsSync(new URL(row.previousDestination,root)),'Duplicate previous path: '+row.previousDestination);
  const bytes=readFileSync(new URL(row.destination,root));assert.equal(bytes.length,row.size);
  assert.equal(createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex'),row.sha,row.destination);
 }
 assert.equal(seen.size,Object.values(manifest.counts).reduce((a,b)=>a+b,0));
});
test('no ports staging tree remains',()=>assert.equal(existsSync(new URL('sap/ports/',root)),false));
