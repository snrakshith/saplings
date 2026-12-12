import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyJobFixture,applyJobFixture,retryLabel,fixtureCost} from '../src/web/services/delivery/scheduled-workload-fixture.ts';
test('fixture controls enforce overlap, independent action confirmation model and retry boundaries',()=>{
 const empty=emptyJobFixture(),running=applyJobFixture(empty,'trigger',1000);
 assert.equal(empty.runs.length,0);assert.equal(running.runs[0].state,'running');
 assert.throws(()=>applyJobFixture(running,'trigger',1001));assert.throws(()=>applyJobFixture(running,'activate',1001));
 const timed=applyJobFixture(running,'timeout',2000,'fixture-run-1');assert.equal(retryLabel(timed.runs[0].state),'Reconcile before retry');
 assert.throws(()=>applyJobFixture(timed,'retry',2001,'fixture-run-1'));
 assert.throws(()=>applyJobFixture(timed,'trigger',2001));
 const rejected=applyJobFixture(running,'reject',2000,'fixture-run-1');
 const retry=applyJobFixture(rejected,'retry',3000,'fixture-run-1');assert.equal(retry.runs[0].id,'fixture-run-2');
 assert.throws(()=>applyJobFixture(retry,'cancel',2999,'fixture-run-2'));
 const cancelled=applyJobFixture(retry,'cancel',4000,'fixture-run-2');assert.equal(cancelled.runs[0].state,'cancelled');
 const active=applyJobFixture(cancelled,'activate',5000);assert.equal(active.active,true);assert.throws(()=>applyJobFixture(active,'trigger',6000));
});
test('fixture cost is period-bounded, integer-based and excludes uncertain outcomes',()=>{
 let s=applyJobFixture(emptyJobFixture(),'trigger',1000);s=applyJobFixture(s,'complete',4000,'fixture-run-1');s=applyJobFixture(s,'trigger',5000);s=applyJobFixture(s,'unknown',7000,'fixture-run-2');
 const c=fixtureCost(s.runs,0,8000);assert.equal(c.totalMicroUnits,75);assert.equal(c.unpriced,1);assert.equal(c.coverage,'fixture-only');
 assert.equal(fixtureCost(s.runs,4500,8000).rows.length,0);assert.equal(fixtureCost([],0,100).totalMicroUnits,0);
});
