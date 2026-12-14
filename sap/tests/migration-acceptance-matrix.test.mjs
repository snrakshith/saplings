import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {claimExpiry,notificationEligibility,deliveryEligibility,provisioningEligibility} from '../server/app/job-lease.ts';
const root=new URL('../',import.meta.url);
const doc=JSON.parse(readFileSync(new URL('docs/MIGRATION-ACCEPTANCE-MATRIX.json',root),'utf8'));
test('every native product has API/Mongo and browser acceptance evidence paths',()=>{
 assert.deepEqual(doc.products.map(x=>x.id).sort(),['harbor','kingsman','kubera','pigeon','podium','pulse','siza']);
 for(const row of doc.products){assert.ok(row.mongo.length&&row.browser.length);for(const path of [...row.mongo,...row.browser])assert.ok(existsSync(new URL(path,root)),path);}
});
test('all eight preserved Siza root suites have executable regression mapping',()=>{
 assert.equal(doc.sizaOriginal.length,8);
 for(const row of doc.sizaOriginal){assert.ok(existsSync(new URL(row.original,root)),row.original);assert.ok(existsSync(new URL(row.regression,root)),row.regression);}
});
test('shared worker claim eligibility is explicit and lease expiry bounded',()=>{
 const now=123456;assert.deepEqual(notificationEligibility(now).$or[1],{status:'running',leaseUntil:{$lte:now}});assert.deepEqual(deliveryEligibility(now).$or[1],{state:'running',leaseUntil:{$lte:now}});assert.deepEqual(provisioningEligibility(new Date(now)).$or[1],{state:'running',leaseUntil:{$lte:new Date(now)}});assert.equal(claimExpiry(now,30000),now+30000);assert.throws(()=>claimExpiry(now,0));
});
