import {createHash} from 'node:crypto';
import type {DatabaseSync} from 'node:sqlite';
import type {RuntimeScope,RuntimeOperation} from '../../shared/runtime-operations.js';
import {provisionerScopeKey,provisionerNamespace,provisionerOperationIdentity} from '../altair/provisioner-identity.js';
import {runtimePlan,scheduledJobPreview} from './runtime-plans.js';
import {containerContains} from '../flow/container-target.js';
type Action='activate'|'trigger'|'cancel';
type Request={scope:RuntimeScope;operationId:string;revision:number;actionId:string;action:Action;requestedBy:string;approvedBy:string;scheduleUid:string;runActionId?:string};
type Run=(args:string[],body:string|undefined,signal:AbortSignal)=>Promise<{stdout:string}>;
type Result='submitted'|'unknown'|'rejected-before-write';
const id=/^[a-zA-Z0-9_-]{1,128}$/;
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const hash=(v:unknown)=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const keys=(s:RuntimeScope)=>[s.projectId,s.tenantId,s.environment] as const;
function runName(scope:RuntimeScope,operationId:string,actionId:string){return 'pd-run-'+hash([provisionerScopeKey(scope),operationId,actionId]).slice(0,40);}
export function scheduledRetryDisposition(evidence:'not-dispatched'|'provider-rejected-before-write'|'job-failed'|'timeout'|'unknown'|'succeeded'){
 // Never infer that an absent resource proves no write. Failed jobs may have external side effects.
 return evidence==='not-dispatched'||evidence==='provider-rejected-before-write'?'new-approved-attempt':evidence==='unknown'||evidence==='timeout'?'reconcile':'no-automatic-retry';
}
/** Opt-in durable action journal. A claimed action surviving a crash is unknown;
 * never retry a write based on an absent provider object. A new attempt needs review. */
export class SqliteScheduledActionJournal{
 constructor(private readonly db:DatabaseSync){
  db.exec(`CREATE TABLE IF NOT EXISTS podium_scheduled_actions(
   project_id TEXT NOT NULL,tenant_id TEXT NOT NULL,environment TEXT NOT NULL,action_id TEXT NOT NULL,
   operation_id TEXT NOT NULL,fingerprint TEXT NOT NULL,state TEXT NOT NULL CHECK(state IN ('claimed','submitted','unknown')),
   PRIMARY KEY(project_id,tenant_id,environment,action_id),
   FOREIGN KEY(project_id,tenant_id,environment,operation_id) REFERENCES podium_runtime_operations(project_id,tenant_id,environment,id)
  ) STRICT;`);
 }
 lookup(r:Request,fingerprint:string):'submitted'|'unknown'|null{
  const row=this.db.prepare('SELECT operation_id,fingerprint,state FROM podium_scheduled_actions WHERE project_id=? AND tenant_id=? AND environment=? AND action_id=?').get(...keys(r.scope),r.actionId);
  if(row&&(row.operation_id!==r.operationId||row.fingerprint!==fingerprint))throw Error('Scheduled action identity conflict.');
  return !row?null:row.state==='submitted'?'submitted':'unknown';
 }
 claim(r:Request,fingerprint:string):'new'|'submitted'|'unknown'{
  const args=[...keys(r.scope),r.actionId] as const;
  this.db.exec('BEGIN IMMEDIATE');
  try{
   const row=this.db.prepare('SELECT operation_id,fingerprint,state FROM podium_scheduled_actions WHERE project_id=? AND tenant_id=? AND environment=? AND action_id=?').get(...args);
   if(row&&(row.operation_id!==r.operationId||row.fingerprint!==fingerprint))throw Error('Scheduled action identity conflict.');
   if(!row)this.db.prepare("INSERT INTO podium_scheduled_actions(project_id,tenant_id,environment,action_id,operation_id,fingerprint,state) VALUES(?,?,?,?,?,?,'claimed')").run(...args,r.operationId,fingerprint);
   this.db.exec('COMMIT');
   return !row?'new':row.state==='submitted'?'submitted':'unknown';
  }catch(e){this.db.exec('ROLLBACK');throw e;}
 }
 settle(r:Request,state:'submitted'|'unknown'){
  if(this.db.prepare("UPDATE podium_scheduled_actions SET state=? WHERE project_id=? AND tenant_id=? AND environment=? AND action_id=? AND state='claimed'").run(state,...keys(r.scope),r.actionId).changes!==1)throw Error('Scheduled action settlement uncertain.');
 }
}
/** Trusted host-only control path. Host supplies the reviewed action, current canonical
 * operation, namespace binding, admission/overlap policy and an abortable native runner.
 * No raw command output, credentials, or browser-provided Kubernetes arguments are returned. */
export function createScheduledJobControl(host:{
 journal:SqliteScheduledActionJournal;runner:Run;
 binding(scope:RuntimeScope):{context:string;namespaceUid:string}|undefined;
 operation(scope:RuntimeScope,id:string):Promise<RuntimeOperation>;
 authorize(request:Request,signal:AbortSignal):Promise<boolean>;
 qualify(request:Request,signal:AbortSignal):Promise<boolean>;
}){
 async function context(r:Request,signal:AbortSignal){
  const namespace=provisionerNamespace(r.scope),binding=host.binding(r.scope);
  if(!binding||!uuid.test(binding.namespaceUid)||!binding.context||r.scope.environment==='test'||!id.test(r.operationId)||!id.test(r.actionId)||
   !uuid.test(r.scheduleUid)||!['activate','trigger','cancel'].includes(r.action)||!Number.isSafeInteger(r.revision)||r.revision<1||
   !id.test(r.requestedBy)||!id.test(r.approvedBy)||r.approvedBy===r.requestedBy||
   (r.action==='cancel'?typeof r.runActionId!=='string'||!id.test(r.runActionId):r.runActionId!==undefined))throw Error('Scheduled action denied.');
  const args=['--context',binding.context,'--namespace',namespace];
  const call=(tail:string[],body?:string)=>host.runner([...args,...tail],body,signal);
  const allowed=async()=>!signal.aborted&&await host.authorize(r,signal)&&await host.qualify(r,signal)&&!signal.aborted;
  const check=async()=>{
   if(!await allowed())throw Error('Scheduled action denied.');
   const op=await host.operation(r.scope,r.operationId);
   if(op.id!==r.operationId||op.revision!==r.revision||op.status!=='succeeded'||op.plan.kind!=='scheduled-job'||!op.approvedBy||op.approvedBy===op.requestedBy)throw Error('Schedule operation changed.');
   if((await call(['get','namespace',namespace,'-o','jsonpath={.metadata.uid}'])).stdout.trim()!==binding.namespaceUid||signal.aborted)throw Error('Namespace identity changed.');
   return op;
  };
  const read=async(kind:string,name:string)=>{
   const response=await call(['get',kind,name,'--ignore-not-found','-o','json']);
   if(response.stdout.length>2*1024*1024)throw Error('Provider response too large.');
   return response.stdout.trim()?JSON.parse(response.stdout):null;
  };
  const op=await check(),preview=scheduledJobPreview(r.scope,runtimePlan(op.plan,r.scope)),operationLabel=provisionerOperationIdentity(r.scope,op.id);
  const labels={'app.kubernetes.io/managed-by':'podium','saplings.io/operation':operationLabel};
  const schedule=async()=>{
   const current=await read('cronjob',op.plan.name);
   const {suspend:_,...spec}=preview.spec;
   if(!current||current.metadata?.uid!==r.scheduleUid||typeof current.metadata.resourceVersion!=='string'||
    !containerContains(current,{apiVersion:'batch/v1',kind:'CronJob',metadata:{...preview.metadata,labels},spec})||typeof current.spec.suspend!=='boolean')throw Error('Schedule ownership or configuration changed.');
   return current;
  };
  return {namespace,call,check,read,op,preview,labels,schedule};
 }
 return {async execute(request:Request,stop:AbortSignal):Promise<Result>{
  const r=structuredClone(request),signal=AbortSignal.any([stop,AbortSignal.timeout(30000)]);
  let claimed=false;
  try{
   const c=await context(r,signal),fingerprint=hash([r,c.op.plan]);
   const prior=host.journal.lookup(r,fingerprint);if(prior)return prior;
   const schedule=await c.schedule();
   const manual=r.action==='trigger'?r.actionId:r.runActionId;
   const name=manual?runName(r.scope,r.operationId,manual):'';
   const labels={...c.labels,'saplings.io/run':manual?hash(manual).slice(0,32):''};
   const expectedJob={apiVersion:'batch/v1',kind:'Job',metadata:{name,namespace:c.namespace,labels,ownerReferences:[{apiVersion:'batch/v1',kind:'CronJob',name:c.op.plan.name,uid:r.scheduleUid,controller:false}]},spec:{...c.preview.spec.jobTemplate.spec,suspend:false}};
   let write:()=>Promise<unknown>;
   if(r.action==='activate'){
    if(schedule.spec.suspend!==true)return 'rejected-before-write';
    write=async()=>{await c.check();const fresh=await c.schedule();if(fresh.metadata.resourceVersion!==schedule.metadata.resourceVersion||fresh.spec.suspend!==true||signal.aborted)throw Error('Schedule changed.');
     return c.call(['patch','cronjob',c.op.plan.name,'--type=json','-p',JSON.stringify([{op:'test',path:'/metadata/uid',value:r.scheduleUid},{op:'test',path:'/metadata/resourceVersion',value:fresh.metadata.resourceVersion},{op:'test',path:'/spec/suspend',value:true},{op:'add',path:'/spec/startingDeadlineSeconds',value:60},{op:'replace',path:'/spec/suspend',value:false}])]);};
   }else if(r.action==='trigger'){
    // Manual execution is only enabled while the recurring schedule is suspended.
    // The host admission policy must independently enforce exclusive run/quota ownership.
    if(schedule.spec.suspend!==true||await c.read('job',name))return 'rejected-before-write';
    const body=JSON.stringify(expectedJob);
    await c.call(['create','--dry-run=server','-f','-'],body);
    write=async()=>{await c.check();const fresh=await c.schedule();if(fresh.metadata.resourceVersion!==schedule.metadata.resourceVersion||fresh.spec.suspend!==true||await c.read('job',name)||signal.aborted)throw Error('Manual run target changed.');
     return c.call(['create','-f','-'],body);};
   }else{
    const current=await c.read('job',name);
    if(!containerContains(current,expectedJob)||!uuid.test(current?.metadata?.uid??'')||typeof current.metadata.resourceVersion!=='string'||current.status?.conditions?.some((x:{type:string;status:string})=>['Complete','Failed'].includes(x.type)&&x.status==='True'))return 'rejected-before-write';
    write=async()=>{await c.check();await c.schedule();const fresh=await c.read('job',name);if(!containerContains(fresh,expectedJob)||fresh.metadata.uid!==current.metadata.uid||fresh.metadata.resourceVersion!==current.metadata.resourceVersion||signal.aborted)throw Error('Manual run changed.');
     return c.call(['patch','job',name,'--type=json','-p',JSON.stringify([{op:'test',path:'/metadata/uid',value:current.metadata.uid},{op:'test',path:'/metadata/resourceVersion',value:current.metadata.resourceVersion},{op:'replace',path:'/spec/suspend',value:true}])]);};
   }
   if(signal.aborted)return 'rejected-before-write';
   const state=host.journal.claim(r,fingerprint);
   if(state!=='new')return state;
   claimed=true;await write();
   // Acceptance of a patch is not proof that the Job has stopped or completed.
   host.journal.settle(r,'submitted');return 'submitted';
  }catch{
   if(claimed){try{host.journal.settle(r,'unknown');}catch{/* durable state requires reconciliation */}return 'unknown';}
   return 'rejected-before-write';
  }
 }};
}
