import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const root=new URL('../../',import.meta.url);
const manifest=JSON.parse(readFileSync(new URL('sap/docs/siza-source-import.json',root),'utf8'));
test('staged Siza source files preserve original blob contents',()=>{
 const seen=new Set();
 for(const row of manifest.files){assert.ok(row.source.startsWith('apps/siza/'));assert.ok(row.destination.startsWith('sap/ports/siza/'));assert.ok(!seen.has(row.destination));seen.add(row.destination);const bytes=readFileSync(new URL(row.destination,root));assert.equal(bytes.length,row.size);const hash=createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');assert.equal(hash,row.sha,row.destination);}
 assert.equal(seen.size,Object.values(manifest.counts).reduce((a,b)=>a+b,0));
});
