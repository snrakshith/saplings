import type {KubernetesRunner} from '@saplings/infra';
import type {RuntimeScope,RuntimeOperation} from '../../shared/runtime-operations.js';
import type {RuntimeDriver} from './runtime-worker.js';
import {runtimePlan,scheduledJobPreview} from './runtime-plans.js';
import {provisionerBindings,provisionerOperationIdentity,verifyProvisionerNamespace,type ProvisionerBinding} from '../altair/provisioner-identity.js';
import {containerContains} from '../flow/container-target.js';
type Input=Parameters<RuntimeDriver['execute']>[0];
type Read=Parameters<RuntimeDriver['observe']>[0];
/** Opt-in, create-only suspended CronJob adapter. Activation and manual runs need a
 * separate approved lifecycle operation; an accepted schedule is not evidence of a run. */
export function createScheduledJobDriver(host:{
 bindings:readonly ProvisionerBinding[];runner:KubernetesRunner;
 authorize(scope:RuntimeScope,operation:RuntimeOperation):Promise<boolean>;
 qualify(scope:RuntimeScope,operation:RuntimeOperation,signal:AbortSignal):Promise<boolean>;
 dispatch(input:Input,write:()=>Promise<void>):Promise<'submitted'|'rejected-before-write'|'unknown'>;
}):RuntimeDriver{
 const bindings=provisionerBindings(host.bindings);
 function target(scope:RuntimeScope,operation:RuntimeOperation){
  if(operation.plan.kind!=='scheduled-job'||scope.environment==='test'||!operation.approvedBy||operation.approvedBy===operation.requestedBy)return null;
  const b=bindings.get(scope);if(!b)return null;
  const plan=runtimePlan(operation.plan,scope),preview=scheduledJobPreview(scope,plan);
  const manifest={...preview,metadata:{...preview.metadata,labels:{'app.kubernetes.io/managed-by':'podium','saplings.io/operation':provisionerOperationIdentity(scope,operation.id)}}};
  return {b,manifest,args:['--context',b.context,'--namespace',manifest.metadata.namespace]};
 }
 type Target=NonNullable<ReturnType<typeof target>>;
 const allowed=async(i:Read)=>!i.signal.aborted&&await host.authorize(i.scope,i.operation)&&await host.qualify(i.scope,i.operation,i.signal)&&!i.signal.aborted;
 const identity=(t:Target)=>verifyProvisionerNamespace(host.runner,t.b,t.manifest.metadata.namespace);
 async function read(t:Target){
  const r=await host.runner([...t.args,'get','cronjob',t.manifest.metadata.name,'--ignore-not-found','-o','json']);
  return r.stdout.trim()?JSON.parse(r.stdout):null;
 }
 const matches=(actual:unknown,t:Target)=>containerContains(actual,t.manifest);
 return {
  async authorize(scope,operation){return !!target(scope,operation)&&await host.authorize(scope,operation);},
  async execute(input){
   const t=target(input.scope,input.operation);
   if(!t||input.operation.status!=='running'||!await allowed(input)||!await identity(t)||input.signal.aborted)return 'rejected-before-write';
   const before=await read(t);if(before)return matches(before,t)?'submitted':'unknown';
   const body=JSON.stringify(t.manifest);
   await host.runner([...t.args,'create','--dry-run=server','-f','-'],body);
   if(!await allowed(input)||!await identity(t)||input.signal.aborted)return 'rejected-before-write';
   return host.dispatch(input,async()=>{
    if(!await allowed(input)||!await identity(t)||await read(t)||input.signal.aborted)throw Error('Scheduled job target changed.');
    await host.runner([...t.args,'create','-f','-'],body);
   });
  },
  async observe(input){
   try{
    const t=target(input.scope,input.operation);if(!t||!await allowed(input)||!await identity(t))return 'unknown';
    const first=await read(t);if(!matches(first,t)||typeof first?.metadata?.uid!=='string'||!first.metadata.uid||typeof first.metadata.resourceVersion!=='string'||!first.metadata.resourceVersion)return 'unknown';
    if(!await allowed(input)||!await identity(t)||input.signal.aborted)return 'unknown';
    const current=await read(t);
    return matches(current,t)&&current.metadata.uid===first.metadata.uid&&current.metadata.resourceVersion===first.metadata.resourceVersion&&!input.signal.aborted?'verified':'unknown';
   }catch{return 'unknown';}
  }
 };
}
