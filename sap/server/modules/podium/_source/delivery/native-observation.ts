import {runtimeDomain} from '@saplings/types/delivery';
import type {RuntimeScope,RuntimeDomain,RuntimeOperation} from '@saplings/types/delivery';
import type {RuntimeRepository} from './runtime-repository.js';
import type {RuntimeDriver} from './runtime-worker.js';
import type {DeliveryObservationReader} from './provider-observation.js';
import {readPostgresHealth,type PostgresHealthReader} from '../altair/postgres-health-view.js';
import {runtimeProviderKey} from './runtime-provider-key.js';

type Profile={scope:RuntimeScope;domain:RuntimeDomain;operationId:string;provider:string;driver:Pick<RuntimeDriver,'authorize'|'observe'>;postgresHealth?:PostgresHealthReader};
const id=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const label=/^[a-zA-Z0-9][a-zA-Z0-9_.:@-]{0,199}$/;
const scopeKey=(s:RuntimeScope,d:RuntimeDomain)=>JSON.stringify([s.projectId,s.tenantId,s.environment,d]);
const supported=new Set(['container:eks','container:ecs','mobile:native','mobile:ota','database:postgres','database:mongodb','database:valkey','database:kafka','scheduled-job']);
/** Native read-only inventory for explicitly onboarded operation IDs. It reuses
 * qualified existing drivers; it never discovers arbitrary targets or invokes execute.
 * Negative readiness is unknown, not proof of missing/degraded health. */
export function createNativeDeliveryObservation(repository:Pick<RuntimeRepository,'get'>,profiles:readonly Profile[]):DeliveryObservationReader{
 if(!Array.isArray(profiles)||!profiles.length||profiles.length>100)throw Error('Invalid native observation profile count.');
 const scoped=new Map<string,Profile[]>(),seen=new Set<string>();
 for(const p of profiles){
  const s=p.scope;
  if(!s||typeof s.projectId!=='string'||typeof s.tenantId!=='string'||!label.test(s.projectId)||!label.test(s.tenantId)||!['development','test','staging','production'].includes(s.environment)||(p.domain!=='flow'&&p.domain!=='altair')||!id.test(p.operationId)||!supported.has(p.provider)||typeof p.driver?.authorize!=='function'||typeof p.driver?.observe!=='function'||(p.postgresHealth!==undefined&&(p.provider!=='database:postgres'||typeof p.postgresHealth!=='function')))throw Error('Invalid native observation profile.');
  const k=scopeKey(s,p.domain),unique=JSON.stringify([k,p.operationId]);
  if(seen.has(unique))throw Error('Duplicate native observation profile.');
  seen.add(unique);
  const row={...p,scope:{projectId:s.projectId,tenantId:s.tenantId,environment:s.environment},driver:{authorize:p.driver.authorize.bind(p.driver),observe:p.driver.observe.bind(p.driver)}};
  scoped.set(k,[...(scoped.get(k)??[]),row]);
 }
 return async(scope,domain,signal)=>{
  const rows=scoped.get(scopeKey(scope,domain));
  if(!rows||signal.aborted)throw Error('Native observation scope unavailable.');
  const resources=[];
  for(const p of rows){
   if(signal.aborted)throw Error('Native observation cancelled.');
   const op=await repository.get(scope,domain,p.operationId);
   if(op.id!==p.operationId||runtimeDomain(op.plan.kind)!==domain||runtimeProviderKey(op)!==p.provider||op.status!=='succeeded'||!await p.driver.authorize(scope,op)||signal.aborted)throw Error('Native observation association denied.');
   let state:'ready'|'degraded'|'missing'|'unknown'='unknown';
   if(p.postgresHealth){
    const health=await readPostgresHealth(p.postgresHealth,scope,op);
    if(health.state==='ready'||health.state==='degraded'||health.state==='missing')state=health.state;
   }else if(await p.driver.observe({scope,operation:op,signal})==='verified')state='ready';
   if(signal.aborted||!await p.driver.authorize(scope,op))throw Error('Native observation authorization changed.');
   const current=await repository.get(scope,domain,p.operationId);
   if(signal.aborted||current.revision!==op.revision||current.status!=='succeeded')throw Error('Native observation revision changed.');
   resources.push({operationId:op.id,kind:op.plan.kind,state,cpuPercent:null,memoryMiB:null,storageGiB:null});
  }
  return {scope,domain,mode:'live',observedAt:Date.now(),resources};
 };
}
