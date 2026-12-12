import {createHash} from 'node:crypto';
import type {KubernetesRunner} from '@saplings/infra';
import type {RuntimeDriver} from '../delivery/runtime-worker.js';
import type {RuntimeRepository} from '../delivery/runtime-repository.js';
import type {RuntimeScope,RuntimeOperation} from '../../shared/runtime-operations.js';
import {scopedNamespace} from '../delivery/runtime-plans.js';
import {object} from '../input.js';
type Binding={scope:RuntimeScope;context:string;namespaceUid:string};
type Dispatch=Parameters<RuntimeDriver['execute']>[0];
/** Resize existing managed CloudNativePG clusters only, never shrink or replace PVCs.
 * Host dispatch owns a durable exclusive fence; native verification checks all PVCs and client connectivity. */
export function createPostgresResizeDriver(config:{
 repository:RuntimeRepository;runner:KubernetesRunner;bindings:readonly Binding[];
 authorize(scope:RuntimeScope,operation:RuntimeOperation):Promise<boolean>;
 dispatch(input:Dispatch,write:()=>Promise<void>):Promise<'submitted'|'rejected-before-write'|'unknown'>;
 verifyExpandedStorage(scope:RuntimeScope,resource:RuntimeOperation,storageGiB:number,signal:AbortSignal):Promise<boolean>;
}):RuntimeDriver{
 const key=(s:RuntimeScope)=>JSON.stringify([s.projectId,s.tenantId,s.environment]);
 const bindings=new Map<string,Binding>();
 for(const b of config.bindings){
  if(!/^[a-zA-Z0-9][a-zA-Z0-9_.:@/-]{0,255}$/.test(b.context)||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(b.namespaceUid)||bindings.has(key(b.scope)))throw Error('Invalid resize binding.');
  bindings.set(key(b.scope),structuredClone(b));
 }
 if(!bindings.size||bindings.size>100)throw Error('Invalid resize binding count.');
 async function target(s:RuntimeScope,op:RuntimeOperation){
  const b=bindings.get(key(s));if(!b||op.plan.kind!=='resize')return null;
  const resource=await config.repository.get(s,'altair',String(op.plan.spec.resourceId));
  const desired=Number(op.plan.spec.storageGiB);
  if(resource.status!=='succeeded'||resource.plan.kind!=='database'||resource.plan.spec.engine!=='postgres'||!Number.isSafeInteger(desired)||desired<Number(resource.plan.spec.storageGiB)||desired>200)return null;
  const namespace=scopedNamespace(s),name=resource.plan.name;
  const identity=createHash('sha256').update(JSON.stringify([key(s),resource.id])).digest('hex').slice(0,32);
  return {b,resource,desired,namespace,name,identity,args:['--context',b.context,'--namespace',namespace]};
 }
 async function readTarget(t:NonNullable<Awaited<ReturnType<typeof target>>>){
  const ns=await config.runner([...t.args,'get','namespace',t.namespace,'-o','jsonpath={.metadata.uid}']);
  if(ns.stdout.trim()!==t.b.namespaceUid)throw Error('Namespace identity changed.');
  const result=await config.runner([...t.args,'get','clusters.postgresql.cnpg.io',t.name,'-o','json']);
  const v=object(JSON.parse(result.stdout)),m=object(v.metadata),spec=object(v.spec),storage=object(spec.storage),labels=object(m.labels??{});
  if(v.kind!=='Cluster'||m.name!==t.name||m.namespace!==t.namespace||labels['saplings.io/operation']!==t.identity||labels['app.kubernetes.io/managed-by']!=='podium'||typeof m.uid!=='string'||typeof m.resourceVersion!=='string'||typeof storage.size!=='string'||!/^\d+Gi$/.test(storage.size))throw Error('Managed cluster identity unavailable.');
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
   return current.size===t.desired&&current.status.readyInstances===current.instances&&conditions.some(c=>c.type==='Ready'&&c.status==='True')&&await config.verifyExpandedStorage(scope,t.resource,t.desired,signal)&&!signal.aborted?'verified':'unknown';
  }
 };
}
