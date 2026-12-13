import test from 'node:test';
import assert from 'node:assert/strict';
import {attributeDeliveryPeriod} from '../dist/server/delivery/cost-attribution.js';
import {createScheduledJobDriver} from '../dist/server/delivery/scheduled-job-driver.js';
import {runtimePlan} from '../dist/server/delivery/runtime-plans.js';
import {runtimeScheduler} from '../dist/server/delivery/runtime-scheduler.js';
const scope={projectId:'alpha',tenantId:'one',environment:'staging'},signal=new AbortController().signal;
test('cost report binds period and reviewed rate card and rejects cross-period usage',()=>{
 const card={id:'2026-12',source:'reviewed fixture rate card',currency:'USD',effectiveFrom:0,effectiveUntil:100,rates:[{meter:'cpu-second',unitQuantity:2,microUnits:5,currency:'USD'}]};
 const usage={scope,operationId:'op1',recordId:'r1',meter:'cpu-second',quantity:3,start:10,end:20};
 const result=attributeDeliveryPeriod(scope,[usage],card,{start:10,end:20});
 assert.equal(result.totalMicroUnits,'8');assert.equal(result.rateCard.id,card.id);assert.equal(result.usageRecords,1);
 assert.throws(()=>attributeDeliveryPeriod(scope,[usage],card,{start:11,end:20}));
 assert.throws(()=>attributeDeliveryPeriod(scope,[usage],{...card,effectiveUntil:19},{start:10,end:20}));
 assert.throws(()=>attributeDeliveryPeriod(scope,[{...usage,scope:{...scope,tenantId:'two'}}],card,{start:10,end:20}));
});
test('scheduled job driver creates suspended pinned schedule, observes exact identity and denies foreign changes',async()=>{
 const namespaceUid='00000000-0000-0000-0000-000000000001';
 const plan=runtimePlan({kind:'scheduled-job',name:'job',spec:{image:'registry.example.org/app@sha256:'+'a'.repeat(64),schedule:'0 2 * * *'}},scope);
 const operation={id:'job1',status:'running',requestedBy:'editor',approvedBy:'operator',plan};
 let current=null,writes=0,identity=namespaceUid;
 const driver=createScheduledJobDriver({bindings:[{scope,context:'fixture',namespaceUid}],authorize:async()=>true,qualify:async()=>true,dispatch:async(_i,write)=>{await write();return 'submitted';},runner:async(args,body)=>{
  if(args.includes('jsonpath={.metadata.uid}'))return {stdout:identity};
  if(args.includes('get'))return {stdout:current?JSON.stringify(current):''};
  if(args.includes('--dry-run=server'))return {stdout:''};
  assert.ok(args.includes('create'));writes++;current=JSON.parse(body);current.metadata.uid='fixture-job';current.metadata.resourceVersion='1';return {stdout:''};
 }});
 const input={scope,operation,signal,fence:'fixture'};
 assert.equal(await driver.execute(input),'submitted');assert.equal(writes,1);assert.equal(current.spec.suspend,true);assert.equal(current.spec.jobTemplate.spec.backoffLimit,0);
 assert.equal(await driver.observe(input),'verified');
 assert.equal(await driver.execute(input),'submitted');assert.equal(writes,1);
 current.spec.suspend=false;assert.equal(await driver.observe(input),'unknown');assert.equal(await driver.execute(input),'unknown');assert.equal(writes,1);
 identity='foreign';assert.equal(await driver.execute(input),'rejected-before-write');
 assert.equal(await driver.execute({...input,scope:{...scope,tenantId:'two'}}),'rejected-before-write');
});
test('scheduler isolates claim errors, rotates scopes and stops on cancellation',async()=>{
 const seen=[],controller=new AbortController();
 const bindings=['one','two','three'].map(tenantId=>({scope:{...scope,tenantId},domain:'altair',driver:{}}));
 const store={async claim(s){seen.push(s.tenantId);if(s.tenantId==='one')throw Error('fixture');return null;}};
 const scheduler=runtimeScheduler(store,bindings,'fixture-worker');
 assert.deepEqual(await scheduler.tick(2),{processed:0,errors:1});
 assert.deepEqual(await scheduler.tick(2),{processed:0,errors:1});
 assert.deepEqual(seen,['one','two','three','one']);
 controller.abort();assert.deepEqual(await scheduler.tick(3,controller.signal),{processed:0,errors:0});
 assert.equal(seen.length,4);
});
