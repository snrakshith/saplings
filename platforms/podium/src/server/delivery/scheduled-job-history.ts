import type {RuntimeScope,RuntimeOperation} from '../../shared/runtime-operations.js';
import {provisionerNamespace,provisionerOperationIdentity} from '../altair/provisioner-identity.js';
import {runtimePlan,scheduledJobPreview} from './runtime-plans.js';
import {containerContains} from '../flow/container-target.js';
type EventCode='job-started'|'job-completed'|'job-failed'|'timeout'|'cancelled';
type JobState='pending'|'running'|'suspended'|'succeeded'|'failed';
const uid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const safeName=/^[a-z0-9][a-z0-9.-]{0,62}$/;
type Run=(args:string[],body:string|undefined,signal:AbortSignal)=>Promise<{stdout:string}>;
/** Independent read-only native Job observation. Never reads arbitrary pod logs; emits
 * fixed lifecycle codes and exact owned Job identities for integration with diagnostics. */
export function createScheduledJobHistory(host:{
 runner:Run;binding(scope:RuntimeScope):{context:string;namespaceUid:string}|undefined;
 authorize(scope:RuntimeScope,operation:RuntimeOperation,signal:AbortSignal):Promise<boolean>;
}){
 return async(scope:RuntimeScope,operation:RuntimeOperation,scheduleUid:string,stop:AbortSignal)=>{
  const signal=AbortSignal.any([stop,AbortSignal.timeout(5000)]),namespace=provisionerNamespace(scope),b=host.binding(scope);
  if(!b||!uid.test(b.namespaceUid)||!uid.test(scheduleUid)||scope.environment==='test'||operation.plan.kind!=='scheduled-job'||operation.status!=='succeeded'||signal.aborted||!await host.authorize(scope,operation,signal))throw Error('Job history denied.');
  const preview=scheduledJobPreview(scope,runtimePlan(operation.plan,scope)),operationLabel=provisionerOperationIdentity(scope,operation.id);
  const args=['--context',b.context,'--namespace',namespace];
  const call=(tail:string[])=>host.runner([...args,...tail],undefined,signal);
  const identity=async()=>!signal.aborted&&(await call(['get','namespace',namespace,'-o','jsonpath={.metadata.uid}'])).stdout.trim()===b.namespaceUid;
  const parse=(stdout:string)=>{if(stdout.length>2*1024*1024)throw Error('Job history exceeds bound.');return JSON.parse(stdout);};
  const schedule=async()=>{const c=parse((await call(['get','cronjob',operation.plan.name,'-o','json'])).stdout),{suspend:_,...spec}=preview.spec;
   if(c.metadata?.uid!==scheduleUid||!containerContains(c,{apiVersion:'batch/v1',kind:'CronJob',metadata:{...preview.metadata,labels:{'app.kubernetes.io/managed-by':'podium','saplings.io/operation':operationLabel}},spec}))throw Error('Schedule identity changed.');
   return c.metadata.resourceVersion;};
  if(!await identity())throw Error('Namespace identity changed.');
  const revision=await schedule();
  const raw=parse((await call(['get','jobs','--chunk-size=100','-o','json'])).stdout);
  if(raw.metadata?.continue||!Array.isArray(raw.items)||raw.items.length>100)throw Error('Incomplete job history.');
  const rows:{name:string;uid:string;state:JobState;events:{at:number;code:EventCode}[]}[]=[],seen=new Set<string>(),now=Date.now();
  const timestamp=(v:unknown)=>{const at=typeof v==='string'?Date.parse(v):NaN;if(!Number.isSafeInteger(at)||at<operation.createdAt||at>now)throw Error('Invalid job timestamp.');return at;};
  for(const j of raw.items){
   const m=j.metadata,owners=m?.ownerReferences;
   if(!Array.isArray(owners)||!owners.some((o:{kind:string;uid:string;name:string;apiVersion:string})=>o.kind==='CronJob'&&o.apiVersion==='batch/v1'&&o.uid===scheduleUid&&o.name===operation.plan.name))continue;
   if(j.kind!=='Job'||j.apiVersion!=='batch/v1'||m.namespace!==namespace||!safeName.test(m.name)||!uid.test(m.uid)||seen.has(m.uid)||!containerContains(j.spec,preview.spec.jobTemplate.spec))throw Error('Job identity or template mismatch.');
   seen.add(m.uid);
   const s=j.status??{},conditions=s.conditions??[];
   if(!Array.isArray(conditions)||conditions.length>20)throw Error('Invalid job conditions.');
   const completed=conditions.find((c:{type:string;status:string})=>c.type==='Complete'&&c.status==='True'),failed=conditions.find((c:{type:string;status:string})=>c.type==='Failed'&&c.status==='True'),suspended=conditions.find((c:{type:string;status:string})=>c.type==='Suspended'&&c.status==='True');
   if(completed&&failed)throw Error('Conflicting job terminal state.');
   const events:{at:number;code:EventCode}[]=[];
   if(s.startTime)events.push({at:timestamp(s.startTime),code:'job-started'});
   if(completed)events.push({at:timestamp(completed.lastTransitionTime),code:'job-completed'});
   if(failed)events.push({at:timestamp(failed.lastTransitionTime),code:failed.reason==='DeadlineExceeded'?'timeout':'job-failed'});
   // Suspended is an observation, not proof of all Pods stopped; never emit cancelled solely from a patch.
   const state:JobState=completed?'succeeded':failed?'failed':j.spec.suspend===true&&suspended?'suspended':Number(s.active??0)>0?'running':'pending';
   rows.push({name:m.name,uid:m.uid,state,events:events.sort((a,b)=>a.at-b.at)});
  }
  if(signal.aborted||!await host.authorize(scope,operation,signal)||!await identity()||await schedule()!==revision||signal.aborted)throw Error('Job history fence changed.');
  return {basis:'native-job-observation' as const,operationId:operation.id,scheduleUid,observedAt:now,rows:rows.sort((a,b)=>a.name.localeCompare(b.name))};
 };
}
