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
 for(const row of doc.sizaOriginal){assert.ok(existsSync(new URL(row.original,root)),row.original);assert.ok(existsSync(new URL(row.regression,root)),row.regression);assert.ok(row.acceptance?.length>20);for(const path of row.nativeEvidence??[])assert.ok(existsSync(new URL(path,root)),path);}
});
test('shared worker claim eligibility is explicit and lease expiry bounded',()=>{
 const now=123456;assert.deepEqual(notificationEligibility(now).$or[1],{status:'running',leaseUntil:{$lte:now}});assert.deepEqual(deliveryEligibility(now).$or[1],{state:'running',leaseUntil:{$lte:now}});assert.deepEqual(provisioningEligibility(new Date(now)).$or[1],{state:'running',leaseUntil:{$lte:new Date(now)}});assert.equal(claimExpiry(now,30000),now+30000);assert.throws(()=>claimExpiry(now,0));
});

test('all fourteen embedded Siza test sources have explicit native evidence paths without claiming equivalence',()=>{
 assert.equal(doc.sizaEmbedded.length,14);
 for(const row of doc.sizaEmbedded){assert.ok(existsSync(new URL(row.original,root)),row.original);assert.ok(row.regressions.length);for(const path of row.regressions)assert.ok(existsSync(new URL(path,root)),path);assert.ok(['native-contract','native-equivalent-contract','native-architecture-replacement'].includes(row.mode)&&typeof row.acceptance==='string'&&row.acceptance.length>20);}
});
test('durable worker and identity recovery inventory is executable',()=>{assert.deepEqual(doc.recovery.map(x=>x.system).sort(),['identity','pigeon','podium-delivery','podium-provisioning']);for(const row of doc.recovery){assert.ok(existsSync(new URL(row.test,root)),row.test);assert.ok(row.scenarios.length>=2);}});
