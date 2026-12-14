import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const root=new URL('../../',import.meta.url);
const products=['siza','podium','harbor','kingsman','pigeon','pulse','kubera'];
for(const product of products)test('staged '+product+' source files preserve original blob contents',()=>{
 const manifest=JSON.parse(readFileSync(new URL('sap/docs/'+product+'-source-import.json',root),'utf8'));
 const seen=new Set();
 for(const row of manifest.files){assert.ok(row.source.startsWith((product==='siza'?'apps/siza':manifest.sourceRoot)+'/'));assert.ok(row.destination.startsWith('sap/ports/'+product+'/'));assert.ok(!seen.has(row.destination));seen.add(row.destination);const bytes=readFileSync(new URL(row.destination,root));assert.equal(bytes.length,row.size);const hash=createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');assert.equal(hash,row.sha,row.destination);}
 assert.equal(seen.size,Object.values(manifest.counts).reduce((a,b)=>a+b,0));
});
