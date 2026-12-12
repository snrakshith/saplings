import {provisionerBindings,provisionerOperationIdentity,verifyProvisionerNamespace,type ProvisionerBinding} from './provisioner-identity.js';
import type {KubernetesRunner} from '@saplings/infra';
import {object} from '../input.js';
import type {RuntimeScope,RuntimeOperation} from '../../shared/runtime-operations.js';
import {scopedNamespace} from '../delivery/runtime-plans.js';
export type PgHealth={state:'ready'|'degraded'|'missing'|'unknown';instances:number;readyInstances:number;primary:string|null;nativeObserved:boolean;storageGiB?:number;replicas:number;streamingReplicas:number;maxReplayLagBytes:number|null;tls:boolean;writable:boolean};
type Binding=ProvisionerBinding;
type NativeResult={database:string;user:string;tls:boolean;writable:boolean;replicas:number;streamingReplicas:number;maxReplayLagBytes:number|null};
const empty=(state:PgHealth['state']):PgHealth=>({state,instances:0,readyInstances:0,primary:null,nativeObserved:false,replicas:0,streamingReplicas:0,maxReplayLagBytes:null,tls:false,writable:false});
/** Read-only, exact CNPG identity and native SQL check; no failover mutation. */
export function createPostgresHealthReader(config:{
 bindings:readonly Binding[];runner:KubernetesRunner;
 authorize(scope:RuntimeScope,operation:RuntimeOperation):Promise<boolean>;
 nativeProbe(input:{scope:RuntimeScope;operation:RuntimeOperation;hostname:string;signal:AbortSignal}):Promise<NativeResult>;
}){
 const bindings=provisionerBindings(config.bindings);
 return async function health(scope:RuntimeScope,operation:RuntimeOperation,signal:AbortSignal):Promise<PgHealth>{
  const b=bindings.get(scope);
  if(!b||operation.plan.kind!=='database'||operation.plan.spec.engine!=='postgres'||signal.aborted||!await config.authorize(scope,operation))throw Error('Database observation denied.');
  const ns=scopedNamespace(scope),name=operation.plan.name,args=['--context',b.context,'--namespace',ns];
  const identity=provisionerOperationIdentity(scope,operation.id);
  try{
   if(!await verifyProvisionerNamespace(config.runner,b,ns))return empty('unknown');
   const result=await config.runner([...args,'get','clusters.postgresql.cnpg.io',name,'--ignore-not-found','-o','json']);
   if(signal.aborted||!await config.authorize(scope,operation)||signal.aborted)return empty('unknown');
   if(!result.stdout.trim())return empty('missing');
   const c=object(JSON.parse(result.stdout)),m=object(c.metadata),labels=object(m.labels??{}),spec=object(c.spec),status=object(c.status??{});
   if(c.kind!=='Cluster'||m.name!==name||m.namespace!==ns||labels['saplings.io/operation']!==identity||labels['app.kubernetes.io/managed-by']!=='podium')return empty('unknown');
   const expected=operation.plan.spec.plan==='critical'?3:operation.plan.spec.plan==='standard'?2:1;
   const count=Number(status.readyInstances??0),primary=status.currentPrimary;
   if(spec.instances!==expected||!Number.isSafeInteger(count)||count<0||count>expected)return empty('unknown');
   const ready=Array.isArray(status.conditions)&&status.conditions.map(object).some(c=>c.type==='Ready'&&c.status==='True');
   const primaryName=typeof primary==='string'&&primary.startsWith(name+'-')&&/^[-a-z0-9]+$/.test(primary)?primary:null;
   const storage=spec.storage&&typeof spec.storage==='object'?object(spec.storage).size:undefined;
   const storageGiB=typeof storage==='string'&&/^[1-9][0-9]{0,2}Gi$/.test(storage)?Number(storage.slice(0,-2)):undefined;
   const resultBase={...empty('degraded'),instances:expected,readyInstances:count,primary:primaryName,...(storageGiB===undefined?{}:{storageGiB})};
   if(signal.aborted)return empty('unknown');
   if(!ready||count!==expected||!primaryName)return resultBase;
   const service=object(JSON.parse((await config.runner([...args,'get','service',name+'-rw','-o','json'])).stdout));
   const sm=object(service.metadata),ss=object(service.spec);
   if(sm.name!==name+'-rw'||sm.namespace!==ns||ss.type!=='ClusterIP'||ss.clusterIP==='None')return resultBase;
   if(signal.aborted||!await config.authorize(scope,operation)||signal.aborted)return empty('unknown');
   const native=await config.nativeProbe({scope,operation,hostname:name+'-rw.'+ns+'.svc',signal});
   if(signal.aborted||!await config.authorize(scope,operation)||signal.aborted||native.database!=='app'||native.user!=='app'||!Number.isSafeInteger(native.replicas)||native.replicas<0||!Number.isSafeInteger(native.streamingReplicas)||native.streamingReplicas<0||native.streamingReplicas>native.replicas||native.maxReplayLagBytes!==null&&(!Number.isSafeInteger(native.maxReplayLagBytes)||native.maxReplayLagBytes<0))return empty('unknown');
   if(!await verifyProvisionerNamespace(config.runner,b,ns)||signal.aborted||!await config.authorize(scope,operation)||signal.aborted)return empty('unknown');
   const healthy=native.tls&&native.writable&&native.streamingReplicas>=expected-1;
   return {...resultBase,state:healthy?'ready':'degraded',nativeObserved:true,replicas:native.replicas,streamingReplicas:native.streamingReplicas,maxReplayLagBytes:native.maxReplayLagBytes,tls:native.tls,writable:native.writable};
  }catch{return empty('unknown');}
 };
}
/** Native read-only query, no credentials, identifiers or query text taken from a browser. */
export const postgresHealthSql=`SELECT current_database() AS database, current_user AS username,
 NOT pg_is_in_recovery() AND current_setting('transaction_read_only') = 'off' AS writable,
 COALESCE((SELECT ssl FROM pg_stat_ssl WHERE pid=pg_backend_pid()),false) AS tls`;
export const postgresReplicationSql=`SELECT count(*)::int AS replicas, count(*) FILTER (WHERE state='streaming')::int AS streaming,
 max(pg_wal_lsn_diff(pg_current_wal_lsn(),replay_lsn))::text AS lag FROM pg_stat_replication`;
