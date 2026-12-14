import {hostJson} from '../host-json.js';
import type {RuntimeScope,RuntimeDomain,RuntimeOperation} from '@saplings/types/delivery';
import {runtimeDomain} from '@saplings/types/delivery';
import type {DeliveryObservationReader} from './provider-observation.js';
import type {DeliveryDiagnosticsReader} from './provider-diagnostics.js';

const identifier=/^[a-zA-Z0-9][a-zA-Z0-9_.:@-]{0,199}$/;
const environments=new Set(['development','test','staging','production']);
const record=(v:unknown):Record<string,unknown>=>{
 if(!v||typeof v!=='object'||Array.isArray(v))throw Error('Invalid delivery telemetry configuration.');
 return v as Record<string,unknown>;
};
const key=(s:RuntimeScope,d:RuntimeDomain)=>JSON.stringify([s.projectId,s.tenantId,s.environment,d]);
/** Operator-provisioned read-only telemetry gateway. Request contains only exact scope
 * and operation identity; never a plan, secret reference, caller URL or provider credential.
 * The upstream gateway must independently authorize each read against its native targets. */
export function createDeliveryTelemetryHost(raw:unknown,token:string,send=fetch){
 const config=record(raw);
 if(Object.keys(config).sort().join(',')!=='bindings,endpoint'||typeof config.endpoint!=='string'||!Array.isArray(config.bindings)||!config.bindings.length||config.bindings.length>100)throw Error('Invalid delivery telemetry bindings.');
 const bindings=new Set<string>();
 for(const item of config.bindings){
  const b=record(item);
  if(Object.keys(b).sort().join(',')!=='domain,environment,projectId,tenantId'||typeof b.projectId!=='string'||!identifier.test(b.projectId)||typeof b.tenantId!=='string'||!identifier.test(b.tenantId)||typeof b.environment!=='string'||!environments.has(b.environment)||(b.domain!=='flow'&&b.domain!=='altair'))throw Error('Invalid delivery telemetry binding.');
  const binding=key({projectId:b.projectId,tenantId:b.tenantId,environment:b.environment},b.domain);
  if(bindings.has(binding))throw Error('Duplicate delivery telemetry binding.');
  bindings.add(binding);
 }
 const request=hostJson(config.endpoint,token,send);
 async function read(scope:RuntimeScope,domain:RuntimeDomain,payload:Record<string,unknown>,signal:AbortSignal){
  if(signal.aborted||!bindings.has(key(scope,domain)))throw Error('Delivery telemetry scope unavailable.');
  const exact={projectId:scope.projectId,tenantId:scope.tenantId,environment:scope.environment};
  const result=record(await request({scope:exact,domain,...payload},signal));
  if(signal.aborted||result.mode!=='live')throw Error('Live telemetry evidence required.');
  return result; // Existing readDeliveryObservation/readDeliveryDiagnostics validate scope, freshness and schema.
 }
 const observation:DeliveryObservationReader=(scope,domain,signal)=>read(scope,domain,{action:'observations'},signal);
 const diagnostics:DeliveryDiagnosticsReader=(scope,operation:RuntimeOperation,signal)=>read(scope,runtimeDomain(operation.plan.kind),{action:'diagnostics',operationId:operation.id,revision:operation.revision},signal);
 return {observation,diagnostics};
}
