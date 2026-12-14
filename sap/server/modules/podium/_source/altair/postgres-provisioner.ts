import {provisionerBindings,provisionerNamespace,provisionerOperationIdentity,verifyProvisionerNamespace,type ProvisionerBinding} from './provisioner-identity.js';
import type {KubernetesRunner} from '@saplings/infra';
import type {RuntimeDriver} from '../delivery/runtime-worker.js';
import type {RuntimeScope,RuntimeOperation} from '../../shared/runtime-operations.js';
import {object} from '../input.js';

type Binding=ProvisionerBinding;
type Input={scope:RuntimeScope;operation:RuntimeOperation;signal:AbortSignal;fence:string};
/** Host must enforce current authorization and an exclusive durable fence, and supply a
 * Kubernetes identity restricted to the bound namespace. Only create is implemented. */
export function createPostgresProvisioner(config:{
 bindings:readonly Binding[];runner:KubernetesRunner;
 authorize(scope:RuntimeScope,operation:RuntimeOperation):Promise<boolean>;
 /** Host performs scoped native client connection, verified TLS and credential/endpoint checks. */
 verifyConnectivity(scope:RuntimeScope,operation:RuntimeOperation,signal:AbortSignal):Promise<boolean>;
 dispatch(input:Input,write:()=>Promise<void>):Promise<'submitted'|'rejected-before-write'|'unknown'>;
}):RuntimeDriver {
 const bindings=provisionerBindings(config.bindings);
 const supported=(op:RuntimeOperation)=>op.plan.kind==='database'&&op.plan.spec.engine==='postgres';
 function target(s:RuntimeScope,op:RuntimeOperation){
  const b=bindings.get(s),spec=op.plan.spec;if(!b||!supported(op)||!['dev','standard','critical'].includes(String(spec.plan))||!/^[a-z][a-z0-9-]{0,39}$/.test(op.plan.name)||typeof spec.storageGiB!=='number'||!Number.isSafeInteger(spec.storageGiB)||spec.storageGiB<1||spec.storageGiB>200)return null;
  const ns=provisionerNamespace(s),name=op.plan.name;
  const identity=provisionerOperationIdentity(s,op.id);
  const instances=op.plan.spec.plan==='critical'?3:op.plan.spec.plan==='standard'?2:1;
  const size=String(op.plan.spec.storageGiB)+'Gi';
  return {b,ns,name,identity,instances,size,args:['--context',b.context,'--namespace',ns],
   manifest:{apiVersion:'postgresql.cnpg.io/v1',kind:'Cluster',metadata:{namespace:ns,name,labels:{'app.kubernetes.io/managed-by':'podium','saplings.io/operation':identity}},spec:{instances,storage:{size},bootstrap:{initdb:{database:'app',owner:'app'}}}}};
 }
 async function identity(t:NonNullable<ReturnType<typeof target>>){
  return verifyProvisionerNamespace(config.runner,t.b,t.ns);
 }
 async function get(t:NonNullable<ReturnType<typeof target>>){
  const result=await config.runner([...t.args,'get','clusters.postgresql.cnpg.io',t.name,'--ignore-not-found','-o','json']);
  return result.stdout.trim()?object(JSON.parse(result.stdout)):null;
 }
 function matches(t:NonNullable<ReturnType<typeof target>>,v:Record<string,unknown>){
  const m=object(v.metadata),spec=object(v.spec),labels=object(m.labels??{});
  return v.apiVersion==='postgresql.cnpg.io/v1'&&v.kind==='Cluster'&&m.name===t.name&&m.namespace===t.ns&&labels['saplings.io/operation']===t.identity&&labels['app.kubernetes.io/managed-by']==='podium'&&spec.instances===t.instances&&object(spec.storage).size===t.size;
 }
 return {
  async authorize(s,op){return !!target(s,op)&&await config.authorize(s,op);},
  async execute(input){
   const {scope,operation,signal}=input,t=target(scope,operation);
   if(!t||signal.aborted||!await config.authorize(scope,operation)||!await identity(t))return 'rejected-before-write';
   const before=await get(t);
   if(before)return matches(t,before)?'submitted':'rejected-before-write';
   await config.runner([...t.args,'create','--dry-run=server','-f','-'],JSON.stringify(t.manifest));
   if(signal.aborted||!await config.authorize(scope,operation)||!await identity(t))return 'rejected-before-write';
   return config.dispatch(input,async()=>{
    if(signal.aborted||!await config.authorize(scope,operation)||!await identity(t)||await get(t)||signal.aborted)throw Error('Provisioning identity changed.');
    await config.runner([...t.args,'create','-f','-'],JSON.stringify(t.manifest));
   });
  },
  async observe({scope,operation,signal}){
   const t=target(scope,operation);
   if(!t||signal.aborted||!await config.authorize(scope,operation)||!await identity(t))return 'unknown';
   const v=await get(t);if(!v||!matches(t,v))return 'unknown';
   const status=object(v.status??{});
   // Operator readiness is not native client connectivity; host must separately qualify TLS, network and credentials.
   const conditions=Array.isArray(status.conditions)?status.conditions.map(object):[];
   if(status.readyInstances!==t.instances||!conditions.some(c=>c.type==='Ready'&&c.status==='True')||signal.aborted||!await config.verifyConnectivity(scope,operation,signal)||signal.aborted||!await config.authorize(scope,operation)||!await identity(t)||signal.aborted)return 'unknown';
   const after=await get(t);if(!after||!matches(t,after)||object(after.metadata).uid!==object(v.metadata).uid||typeof object(v.metadata).uid!=='string'||!object(v.metadata).uid)return 'unknown';
   const finalStatus=object(after.status??{}),finalConditions=Array.isArray(finalStatus.conditions)?finalStatus.conditions.map(object):[];
   return finalStatus.readyInstances===t.instances&&finalConditions.some(c=>c.type==='Ready'&&c.status==='True')&&!signal.aborted?'verified':'unknown';
  }
 };
}
