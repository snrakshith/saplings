import {provisionerBindings,provisionerOperationIdentity,verifyProvisionerNamespace,type ProvisionerBinding} from './provisioner-identity.js';
import type {KubernetesRunner} from '@saplings/infra';
import type {RuntimeDriver} from '../delivery/runtime-worker.js';
import type {RuntimeRepository} from '../delivery/runtime-repository.js';
import type {RuntimeScope,RuntimeOperation} from '../../shared/runtime-operations.js';
import {scopedNamespace} from '../delivery/runtime-plans.js';
import {object} from '../input.js';
import {verifyPostgresDataClaims} from './postgres-storage-evidence.js';
type Binding=ProvisionerBinding;
type Dispatch=Parameters<RuntimeDriver['execute']>[0];
/** Resize existing managed CloudNativePG clusters only, never shrink or replace PVCs.
 * Host dispatch owns a durable exclusive fence; native verification checks all PVCs and client connectivity. */
export function createPostgresResizeDriver(config:{
 repository:RuntimeRepository;runner:KubernetesRunner;bindings:readonly Binding[];
 authorize(scope:RuntimeScope,operation:RuntimeOperation):Promise<boolean>;
 dispatch(input:Dispatch,write:()=>Promise<void>):Promise<'submitted'|'rejected-before-write'|'unknown'>;
 verifyExpandedStorage(scope:RuntimeScope,resource:RuntimeOperation,storageGiB:number,signal:AbortSignal):Promise<boolean>;
}):RuntimeDriver{
 const bindings=provisionerBindings(config.bindings);
 async function target(s:RuntimeScope,op:RuntimeOperation){
  const b=bindings.get(s);if(!b||op.plan.kind!=='resize')return null;
  const resource=await config.repository.get(s,'altair',String(op.plan.spec.resourceId));
  const desired=Number(op.plan.spec.storageGiB);
  if(resource.status!=='succeeded'||resource.plan.kind!=='database'||resource.plan.spec.engine!=='postgres'||!Number.isSafeInteger(desired)||desired<Number(resource.plan.spec.storageGiB)||desired>200)return null;
  const namespace=scopedNamespace(s),name=resource.plan.name;
  const identity=provisionerOperationIdentity(s,resource.id);
  return {b,resource,desired,namespace,name,identity,args:['--context',b.context,'--namespace',namespace]};
 }
 async function readTarget(t:NonNullable<Awaited<ReturnType<typeof target>>>){
  if(!await verifyProvisionerNamespace(config.runner,t.b,t.namespace))throw Error('Namespace identity changed.');
  const result=await config.runner([...t.args,'get','clusters.postgresql.cnpg.io',t.name,'-o','json']);
  const v=object(JSON.parse(result.stdout)),m=object(v.metadata),spec=object(v.spec),storage=object(spec.storage),labels=object(m.labels??{});
  if(spec.walStorage!=null||(Array.isArray(spec.tablespaces)&&spec.tablespaces.length>0)||spec.instances!==(t.resource.plan.spec.plan==='critical'?3:t.resource.plan.spec.plan==='standard'?2:1)||v.kind!=='Cluster'||m.name!==t.name||m.namespace!==t.namespace||labels['saplings.io/operation']!==t.identity||labels['app.kubernetes.io/managed-by']!=='podium'||typeof m.uid!=='string'||typeof m.resourceVersion!=='string'||typeof storage.size!=='string'||!/^\d+Gi$/.test(storage.size))throw Error('Managed cluster identity unavailable.');
  return {uid:m.uid,version:m.resourceVersion,size:Number(storage.size.slice(0,-2)),status:object(v.status??{}),instances:spec.instances};
 }
 return {
  async authorize(s,op){return !!await target(s,op)&&await config.authorize(s,op);},
  async execute(input){
   const {scope,operation,signal}=input,t=await target(scope,operation);
   if(!t||signal.aborted||!await config.authorize(scope,operation))return 'rejected-before-write';
   const before=await readTarget(t);
   if(before.size>t.desired)return 'rejected-before-write';
   if(before.size===t.desired)return 'submitted';
   const patch=JSON.stringify([{op:'test',path:'/metadata/uid',value:before.uid},{op:'test',path:'/metadata/resourceVersion',value:before.version},{op:'test',path:'/spec/storage/size',value:before.size+'Gi'},{op:'replace',path:'/spec/storage/size',value:t.desired+'Gi'}]);
   const args=[...t.args,'patch','clusters.postgresql.cnpg.io',t.name,'--type=json','-p',patch];
   await config.runner([...args,'--dry-run=server']);
   if(signal.aborted||!await config.authorize(scope,operation))return 'rejected-before-write';
   return config.dispatch(input,async()=>{
    if(signal.aborted||!await config.authorize(scope,operation))throw Error('Resize authorization changed.');
    const current=await readTarget(t);
    if(current.uid!==before.uid||current.version!==before.version||current.size!==before.size)throw Error('Cluster changed before resize.');
    await config.runner(args);
   });
  },
  async observe({scope,operation,signal}){
   const t=await target(scope,operation);
   if(!t||signal.aborted||!await config.authorize(scope,operation))return 'unknown';
   const current=await readTarget(t),conditions=Array.isArray(current.status.conditions)?current.status.conditions.map(object):[];
   if(current.size!==t.desired||current.status.readyInstances!==current.instances||!conditions.some(c=>c.type==='Ready'&&c.status==='True')||signal.aborted)return 'unknown';
   const claims=await config.runner([...t.args,'get','pvc','-l','cnpg.io/cluster='+t.name,'-o','json']);
   if(!verifyPostgresDataClaims(JSON.parse(claims.stdout),{namespace:t.namespace,name:t.name,clusterUid:current.uid,instances:Number(current.instances),storageGiB:t.desired})||
    !await config.verifyExpandedStorage(scope,t.resource,t.desired,signal)||signal.aborted||!await config.authorize(scope,operation))return 'unknown';
   const confirmed=await readTarget(t);
   return confirmed.uid===current.uid&&confirmed.size===t.desired&&confirmed.status.readyInstances===confirmed.instances&&!signal.aborted?'verified':'unknown';
  }
 };
}
