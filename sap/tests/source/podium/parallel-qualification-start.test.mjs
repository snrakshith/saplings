import test from 'node:test';
import assert from 'node:assert/strict';
import {attributeDeliveryCost} from '../dist/server/delivery/cost-attribution.js';
import {assessQualification,qualificationCases} from '../dist/server/delivery/qualification-evidence.js';
import {probeDeliveryCapacity} from '../dist/server/delivery/capacity-probe.js';
const scope={projectId:'alpha',tenantId:'one',environment:'test'};
test('cost attribution deduplicates scope and preserves unpriced meters',()=>{
 const row={scope,operationId:'op1',meter:'cpu-second',quantity:3,recordId:'r1',start:1,end:2};
 const rates=[{meter:'cpu-second',unitQuantity:2,microUnits:5,currency:'USD'}];
 const result=attributeDeliveryCost(scope,[row,{...row,recordId:'r2',meter:'unknown'}],rates,'USD');
 assert.equal(result.totalMicroUnits,'8');assert.equal(result.complete,false);assert.deepEqual(result.unpricedMeters,['unknown']);
 assert.throws(()=>attributeDeliveryCost(scope,[row,row],rates,'USD'));
 assert.throws(()=>attributeDeliveryCost(scope,[{...row,scope:{...scope,tenantId:'other'}}],rates,'USD'));
});
test('qualification gates reject missing evidence and never certify fixtures',()=>{
 for(const suite of Object.keys(qualificationCases)){
  const rows=qualificationCases[suite].map(caseId=>({caseId,outcome:'pass',evidenceDigest:'a'.repeat(64)}));
  assert.equal(assessQualification(suite,rows,'fixture').eligibleForIndependentReview,false);
  assert.equal(assessQualification(suite,rows,'isolated-live').productionQualified,false);
  assert.equal(assessQualification(suite,rows.slice(1),'isolated-live').passed,false);
  assert.throws(()=>assessQualification(suite,[...rows,rows[0]],'fixture'));
 }
});
test('bounded probe measures local workload and errors',async()=>{
 let active=0,max=0;
 const opts={samples:12,concurrency:3,timeoutMs:1000,p95BudgetMs:1000,maxErrors:1};
 const result=await probeDeliveryCapacity(async i=>{active++;max=Math.max(max,active);await new Promise(r=>setTimeout(r,1));active--;if(i===2)throw Error('fixture');},opts,new AbortController().signal);
 assert.equal(max,3);assert.equal(result.completed,12);assert.equal(result.errors,1);assert.equal(result.passed,true);
 await assert.rejects(probeDeliveryCapacity(async()=>{}, {...opts,concurrency:17},new AbortController().signal));
});
