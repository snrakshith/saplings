import type {KubernetesRunner} from '@saplings/infra';
import type {RuntimeDriver} from '../delivery/runtime-worker.js';
import type {RuntimeScope,RuntimeOperation} from '../../shared/runtime-operations.js';
import {provisionerBindings,provisionerNamespace,provisionerOperationIdentity,verifyProvisionerNamespace,type ProvisionerBinding} from './provisioner-identity.js';
import {verifyMongoNative,type MongoClientFactory} from './mongo-readiness.js';
import {object} from '../input.js';
type Input=Parameters<RuntimeDriver['execute']>[0];
type CredentialBinding={version:string;passwordSecret:string;certificateSecret:string;caConfigMap:string;storageClass:string};
type Host={
 bindings:readonly ProvisionerBinding[];runner:KubernetesRunner;
 authorize(scope:RuntimeScope,operation:RuntimeOperation):Promise<boolean>;
 /** Exact operation-owned references, pre-created in the pinned namespace by the host. */
 credentials(scope:RuntimeScope,operation:RuntimeOperation):Promise<CredentialBinding|null>;
 /** Trusted cluster policy/compatibility gate verifies namespace isolation, operator,
  * storage class, certificate SANs and external access restrictions before writes. */
 qualify(scope:RuntimeScope,operation:RuntimeOperation,signal:AbortSignal):Promise<boolean>;
 nativeClient:MongoClientFactory;
 dispatch(input:Input,write:()=>Promise<void>):Promise<'submitted'|'rejected-before-write'|'unknown'>;
};
const resource='mongodbcommunity.mongodbcommunity.mongodb.com';
const dns=/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const supported=(op:RuntimeOperation)=>op.plan.kind==='database'&&op.plan.spec.engine==='mongodb';
function contains(actual:unknown,expected:unknown):boolean{
 if(Array.isArray(expected))return Array.isArray(actual)&&actual.length===expected.length&&expected.every((v,i)=>contains(actual[i],v));
 if(expected!==null&&typeof expected==='object')return !!actual&&typeof actual==='object'&&!Array.isArray(actual)&&Object.entries(expected).every(([k,v])=>contains((actual as Record<string,unknown>)[k],v));
 return Object.is(actual,expected);
}
/** Create-only MongoDBCommunity operator adapter. Never patch unmanaged resources or
 * read Secret contents; host is responsible for real certificates and durable fencing. */
export function createMongoProvisioner(host:Host):RuntimeDriver{
 const registry=provisionerBindings(host.bindings);
 async function target(scope:RuntimeScope,op:RuntimeOperation){
  const b=registry.get(scope),p=op.plan,s=p.spec;
  if(!b||!supported(op)||!dns.test(p.name)||!['dev','standard','critical'].includes(String(s.plan))||typeof s.storageGiB!=='number'||!Number.isSafeInteger(s.storageGiB)||s.storageGiB<1||s.storageGiB>200)return null;
  const c=await host.credentials(scope,op);
  if(!c||!/^\d+\.\d+\.\d+$/.test(c.version)||![c.passwordSecret,c.certificateSecret,c.caConfigMap,c.storageClass].every(v=>typeof v==='string'&&dns.test(v))||c.passwordSecret===c.certificateSecret)return null;
  const ns=provisionerNamespace(scope),name=p.name,members=s.plan==='critical'?3:1;
  const labels={'app.kubernetes.io/managed-by':'podium','saplings.io/operation':provisionerOperationIdentity(scope,op.id)};
  const claim=(name:string,size:string)=>({metadata:{name},spec:{accessModes:['ReadWriteOnce'],storageClassName:c.storageClass,resources:{requests:{storage:size}}}});
  const manifest={apiVersion:'mongodbcommunity.mongodb.com/v1',kind:'MongoDBCommunity',metadata:{name,namespace:ns,labels},spec:{
   members,type:'ReplicaSet',version:c.version,security:{tls:{enabled:true,optional:false,certificateKeySecretRef:{name:c.certificateSecret},caConfigMapRef:{name:c.caConfigMap}},authentication:{modes:['SCRAM']}},
   users:[{name:'app',db:'app',passwordSecretRef:{name:c.passwordSecret},scramCredentialsSecretName:name+'-app-scram',roles:[{name:'readWrite',db:'app'}]}],
   statefulSet:{spec:{volumeClaimTemplates:[claim('data-volume',s.storageGiB+'Gi'),claim('logs-volume','1Gi')]}}
  }};
  return {b,ns,name,members,manifest,args:['--context',b.context,'--namespace',ns]};
 }
 type Target=NonNullable<Awaited<ReturnType<typeof target>>>;
 const identity=(t:Target)=>verifyProvisionerNamespace(host.runner,t.b,t.ns);
 async function get(t:Target){const r=await host.runner([...t.args,'get',resource,t.name,'--ignore-not-found','-o','json']);return r.stdout.trim()?object(JSON.parse(r.stdout)):null;}
 const matches=(t:Target,value:Record<string,unknown>)=>contains(value,t.manifest);
 async function authorized(scope:RuntimeScope,op:RuntimeOperation,signal:AbortSignal){return !signal.aborted&&await host.authorize(scope,op)&&await host.qualify(scope,op,signal)&&!signal.aborted;}
 async function same(t:Target,scope:RuntimeScope,op:RuntimeOperation){const next=await target(scope,op);return !!next&&JSON.stringify(next.manifest)===JSON.stringify(t.manifest)&&await identity(t);}
 return {
  async authorize(scope,op){return supported(op)&&!!registry.get(scope)&&await host.authorize(scope,op);},
  async execute(input){
   const {scope,operation:op,signal}=input;
   if(!supported(op)||!await authorized(scope,op,signal))return 'rejected-before-write';
   const t=await target(scope,op);if(!t||!await identity(t)||signal.aborted)return 'rejected-before-write';
   const existing=await get(t);if(existing)return matches(t,existing)?'submitted':'rejected-before-write';
   await host.runner([...t.args,'create','--dry-run=server','-f','-'],JSON.stringify(t.manifest));
   if(!await authorized(scope,op,signal)||!await same(t,scope,op)||signal.aborted)return 'rejected-before-write';
   return host.dispatch(input,async()=>{
    if(!await authorized(scope,op,signal)||!await same(t,scope,op)||await get(t)||signal.aborted)throw Error('MongoDB dispatch binding changed.');
    await host.runner([...t.args,'create','-f','-'],JSON.stringify(t.manifest));
   });
  },
  async observe({scope,operation:op,signal}){
   try{
    if(!supported(op)||!await authorized(scope,op,signal))return 'unknown';
    const t=await target(scope,op);if(!t||!await identity(t))return 'unknown';
    const observed=await get(t);
    if(!observed||!matches(t,observed))return 'unknown';
    const status=object(observed.status??{});
    if(status.phase!=='Running'||status.currentMongoDBMembers!==t.members||status.currentStatefulSetReplicas!==t.members)return 'unknown';
    if(!await verifyMongoNative(host.nativeClient,{scope,operation:op,members:t.members,signal}))return 'unknown';
    return await authorized(scope,op,signal)&&await same(t,scope,op)&&!signal.aborted?'verified':'unknown';
   }catch{return 'unknown';}
  }
 };
}
