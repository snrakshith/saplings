import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {SqliteScheduledActionJournal,scheduledRetryDisposition} from '../dist/server/delivery/scheduled-job-control.js';
import {SqliteDeliveryUsageLedger} from '../dist/server/delivery/delivery-usage-ledger.js';
import {probeDeliveryCapacity} from '../dist/server/delivery/capacity-probe.js';
const scope={projectId:'alpha',tenantId:'one',environment:'staging'},signal=new AbortController().signal;
function database(){const db=new DatabaseSync(':memory:');db.exec("PRAGMA foreign_keys=ON; CREATE TABLE podium_runtime_operations(project_id TEXT,tenant_id TEXT,environment TEXT,id TEXT,PRIMARY KEY(project_id,tenant_id,environment,id)); INSERT INTO podium_runtime_operations VALUES('alpha','one','staging','job1'),('alpha','two','staging','job1');");return db;}
test('action journal survives restart, denies conflict and never replays uncertainty',()=>{
 const db=database();try{
 const r={scope,operationId:'job1',actionId:'a1'};
 const j=new SqliteScheduledActionJournal(db);assert.equal(j.claim(r,'first'),'new');
 assert.equal(new SqliteScheduledActionJournal(db).lookup(r,'first'),'unknown');
 assert.equal(new SqliteScheduledActionJournal(db).claim(r,'first'),'unknown');
 assert.throws(()=>j.claim(r,'changed'));j.settle(r,'submitted');
 assert.equal(j.claim(r,'first'),'submitted');
 assert.equal(j.claim({...r,scope:{...scope,tenantId:'two'}},'first'),'new');
 assert.equal(scheduledRetryDisposition('timeout'),'reconcile');assert.equal(scheduledRetryDisposition('job-failed'),'no-automatic-retry');
 assert.equal(scheduledRetryDisposition('provider-rejected-before-write'),'new-approved-attempt');
 }finally{db.close();}
});
test('usage ledger verifies receipts, rejects changed replays and isolates tenants',async()=>{
 const db=database();try{
 let verified=true;
 const open=()=>new SqliteDeliveryUsageLedger(db,async()=>verified,async()=>true);
 const receipt={source:'fixture',evidenceDigest:'a'.repeat(64),usage:{scope,operationId:'job1',recordId:'r1',meter:'cpu-second',quantity:3,start:10,end:20}};
 assert.equal(await open().record(receipt,signal),'recorded');assert.equal(await open().record(receipt,signal),'replayed');
 await assert.rejects(open().record({...receipt,usage:{...receipt.usage,quantity:4}},signal));
 verified=false;await assert.rejects(open().record({...receipt,usage:{...receipt.usage,recordId:'r2'}},signal));verified=true;
 const card={id:'reviewed',source:'fixture rate',currency:'USD',effectiveFrom:0,effectiveUntil:100,rates:[{meter:'cpu-second',unitQuantity:2,microUnits:5,currency:'USD'}]};
 assert.equal((await open().report(scope,card,{start:10,end:20})).totalMicroUnits,'8');
 assert.equal((await open().report({...scope,tenantId:'two'},card,{start:10,end:20})).usageRecords,0);
 await assert.rejects(open().report(scope,card,{start:11,end:20}));
 }finally{db.close();}
});
test('bounded fault injection preserves journal fences across independent action IDs',async()=>{
 const db=database();try{
 const journal=new SqliteScheduledActionJournal(db),opts={samples:60,concurrency:4,timeoutMs:1000,p95BudgetMs:1000,maxErrors:6};
 const result=await probeDeliveryCapacity(async i=>{
 const r={scope,operationId:'job1',actionId:'chaos-'+i};assert.equal(journal.claim(r,'fixture'),'new');
 if(i%10===0)throw Error('simulated lost worker');
 journal.settle(r,'submitted');
 },opts,signal);
 assert.equal(result.completed,60);assert.equal(result.errors,6);assert.equal(result.passed,true);
 for(let i=0;i<60;i++)assert.equal(journal.claim({scope,operationId:'job1',actionId:'chaos-'+i},'fixture'),i%10===0?'unknown':'submitted');
 }finally{db.close();}
});

test('native job history returns only owned structured lifecycle evidence',async()=>{
 const {createScheduledJobHistory}=await import('../dist/server/delivery/scheduled-job-history.js');
 const {runtimePlan,scheduledJobPreview}=await import('../dist/server/delivery/runtime-plans.js');
 const {provisionerOperationIdentity}=await import('../dist/server/altair/provisioner-identity.js');
 const plan=runtimePlan({kind:'scheduled-job',name:'job',spec:{image:'registry.example.org/app@sha256:'+'a'.repeat(64),schedule:'0 2 * * *'}},scope);
 const operation={id:'job1',plan,status:'succeeded',createdAt:1,revision:4},preview=scheduledJobPreview(scope,plan);
 const scheduleUid='00000000-0000-0000-0000-000000000001',namespaceUid='00000000-0000-0000-0000-000000000002';
 const schedule={...preview,metadata:{...preview.metadata,uid:scheduleUid,resourceVersion:'1',labels:{'app.kubernetes.io/managed-by':'podium','saplings.io/operation':provisionerOperationIdentity(scope,operation.id)}}};
 const owned={apiVersion:'batch/v1',kind:'Job',metadata:{name:'job-1',uid:'00000000-0000-0000-0000-000000000003',namespace:preview.metadata.namespace,ownerReferences:[{apiVersion:'batch/v1',kind:'CronJob',uid:scheduleUid,name:'job'}]},spec:preview.spec.jobTemplate.spec,status:{startTime:'2020-01-01T00:00:00Z',conditions:[{type:'Failed',status:'True',reason:'DeadlineExceeded',message:'arbitrary provider text',lastTransitionTime:'2020-01-01T00:00:01Z'}]}};
 let items=[owned,{metadata:{ownerReferences:[]}}],continuation='';
 const history=createScheduledJobHistory({binding:()=>({context:'fixture',namespaceUid}),authorize:async()=>true,runner:async args=>{
 if(args.includes('namespace')&&args.includes('jsonpath={.metadata.uid}'))return {stdout:namespaceUid};
 if(args.includes('cronjob'))return {stdout:JSON.stringify(schedule)};
 return {stdout:JSON.stringify({metadata:{continue:continuation},items})};
 }});
 const result=await history(scope,operation,scheduleUid,signal);assert.equal(result.rows.length,1);assert.equal(result.rows[0].state,'failed');assert.deepEqual(result.rows[0].events.map(e=>e.code),['job-started','timeout']);assert.ok(!JSON.stringify(result).includes('arbitrary provider text'));
 continuation='next';await assert.rejects(history(scope,operation,scheduleUid,signal));continuation='';
 items=[{...owned,spec:{}}];await assert.rejects(history(scope,operation,scheduleUid,signal));
});

test('manual run, cancellation and activation use approved scoped fences and replay journal',async()=>{
 const {createScheduledJobControl}=await import('../dist/server/delivery/scheduled-job-control.js');
 const {runtimePlan,scheduledJobPreview}=await import('../dist/server/delivery/runtime-plans.js');
 const {provisionerOperationIdentity}=await import('../dist/server/altair/provisioner-identity.js');
 const db=database();
 try{
 const plan=runtimePlan({kind:'scheduled-job',name:'job',spec:{image:'registry.example.org/app@sha256:'+'a'.repeat(64),schedule:'0 2 * * *'}},scope);
 const operation={id:'job1',plan,status:'succeeded',revision:4,requestedBy:'editor',approvedBy:'operator'},preview=scheduledJobPreview(scope,plan);
 const scheduleUid='00000000-0000-0000-0000-000000000001',namespaceUid='00000000-0000-0000-0000-000000000002';
 const schedule={...preview,metadata:{...preview.metadata,uid:scheduleUid,resourceVersion:'1',labels:{'app.kubernetes.io/managed-by':'podium','saplings.io/operation':provisionerOperationIdentity(scope,operation.id)}}};
 let job=null,writes=0,allowed=true,lose=false;
 const host={journal:new SqliteScheduledActionJournal(db),binding:s=>s.tenantId==='one'?{context:'fixture',namespaceUid}:undefined,operation:async()=>operation,authorize:async()=>allowed,qualify:async()=>true,runner:async(args,body)=>{
 if(args.includes('jsonpath={.metadata.uid}'))return {stdout:namespaceUid};
 if(args.includes('get'))return {stdout:args.includes('cronjob')?JSON.stringify(schedule):job?JSON.stringify(job):''};
 if(args.includes('--dry-run=server'))return {stdout:''};
 if(args.includes('create')){job=JSON.parse(body);job.metadata.uid='00000000-0000-0000-0000-000000000003';job.metadata.resourceVersion='1';writes++;if(lose)throw Error('response lost');return {stdout:''};}
 if(args.includes('patch')){const target=args.includes('cronjob')?schedule:job,patch=JSON.parse(args[args.indexOf('-p')+1]);assert.equal(patch[0].value,target.metadata.uid);assert.equal(patch[1].value,target.metadata.resourceVersion);target.spec.suspend=patch.at(-1).value;target.metadata.resourceVersion='2';writes++;return {stdout:''};}
 throw Error('Unexpected runner command');
 }};
 const request={scope,operationId:operation.id,revision:4,actionId:'manual1',action:'trigger',requestedBy:'editor',approvedBy:'operator',scheduleUid};
 const control=createScheduledJobControl(host);
 assert.equal(await control.execute({...request,approvedBy:'editor'},signal),'rejected-before-write');
 assert.equal(await control.execute({...request,scope:{...scope,tenantId:'two'}},signal),'rejected-before-write');
 assert.equal(await control.execute(request,signal),'submitted');assert.equal(writes,1);assert.equal(job.spec.backoffLimit,0);
 assert.equal(await createScheduledJobControl({...host,journal:new SqliteScheduledActionJournal(db)}).execute(request,signal),'submitted');assert.equal(writes,1);
 const cancel={...request,action:'cancel',actionId:'cancel1',runActionId:'manual1'};
 assert.equal(await control.execute(cancel,signal),'submitted');assert.equal(job.spec.suspend,true);assert.equal(writes,2);
 assert.equal(await control.execute(cancel,signal),'submitted');assert.equal(writes,2);
 job=null;lose=true;const uncertain={...request,actionId:'manual2'};
 assert.equal(await control.execute(uncertain,signal),'unknown');assert.equal(await control.execute(uncertain,signal),'unknown');assert.equal(writes,3);
 lose=false;allowed=false;const activate={...request,action:'activate',actionId:'activate1'};
 assert.equal(await control.execute(activate,signal),'rejected-before-write');allowed=true;
 assert.equal(await control.execute(activate,signal),'submitted');assert.equal(schedule.spec.suspend,false);assert.equal(writes,4);
 assert.equal(await control.execute(activate,signal),'submitted');assert.equal(writes,4);
 }finally{db.close();}
});
