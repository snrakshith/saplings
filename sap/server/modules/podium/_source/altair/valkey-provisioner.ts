import type {RuntimeDriver} from '../delivery/runtime-worker.js';
import type {RuntimeScope,RuntimeOperation} from '../../shared/runtime-operations.js';
import {provisionerBindings,provisionerNamespace,provisionerOperationIdentity,type ProvisionerBinding} from './provisioner-identity.js';
type Work=Parameters<RuntimeDriver['execute']>[0];
type Target={scope:RuntimeScope;namespace:string;namespaceUid:string;context:string;name:string;identity:string;storageGiB:number;replicas:number;operator:string};
export type ValkeyOperatorPort={
 /** Explicit operator/version compatibility and native TLS qualification; no assumed CRD. */
 operator:string;
 inspect(target:Target,signal:AbortSignal):Promise<'absent'|'owned-ready'|'owned-pending'|'foreign'|'unknown'>;
 create(target:Target,signal:AbortSignal):Promise<void>;
 nativePing(target:Target,signal:AbortSignal):Promise<boolean>;
};
export function createValkeyProvisioner(config:{bindings:readonly ProvisionerBinding[];operators:readonly ValkeyOperatorPort[];selectedOperator:string;authorize(scope:RuntimeScope,op:RuntimeOperation):Promise<boolean>;verifyNamespace(target:Target):Promise<boolean>;dispatch(input:Work,write:()=>Promise<void>):Promise<'submitted'|'rejected-before-write'|'unknown'>}):RuntimeDriver{
 const bindings=provisionerBindings(config.bindings);
 const selected=config.operators.filter(p=>p.operator===config.selectedOperator);
 if(selected.length!==1||!/^valkey:[a-z0-9.-]+@[0-9]+\.[0-9]+\.[0-9]+$/.test(config.selectedOperator))throw Error('Select one pinned Valkey operator.');
 const port=selected[0]!;
 function target(scope:RuntimeScope,op:RuntimeOperation):Target|null{
  const b=bindings.get(scope),s=op.plan.spec;
  if(!b||op.plan.kind!=='database'||s.engine!=='valkey'||!['dev','standard','critical'].includes(String(s.plan))||!/^[a-z][a-z0-9-]{0,39}$/.test(op.plan.name)||typeof s.storageGiB!=='number'||!Number.isSafeInteger(s.storageGiB)||s.storageGiB<1||s.storageGiB>200)return null;
  return {scope:{...scope},namespace:provisionerNamespace(scope),namespaceUid:b.namespaceUid,context:b.context,name:op.plan.name,identity:provisionerOperationIdentity(scope,op.id),storageGiB:s.storageGiB,replicas:s.plan==='critical'?3:s.plan==='standard'?2:1,operator:port.operator};
 }
 const allowed=async(t:Target,op:RuntimeOperation,signal:AbortSignal)=>!signal.aborted&&await config.authorize(t.scope,op)&&await config.verifyNamespace(t)&&!signal.aborted;
 return {
  async authorize(scope,op){return !!target(scope,op)&&await config.authorize(scope,op);},
  async execute(input){const t=target(input.scope,input.operation);if(!t||!await allowed(t,input.operation,input.signal))return 'rejected-before-write';const before=await port.inspect(t,input.signal);
   if(before==='owned-ready'||before==='owned-pending')return 'submitted';
   if(before!=='absent')return before==='foreign'?'rejected-before-write':'unknown';
   return config.dispatch(input,async()=>{if(!await allowed(t,input.operation,input.signal)||await port.inspect(t,input.signal)!=='absent')throw Error('Valkey target changed.');await port.create(t,input.signal);});
  },
  async observe({scope,operation,signal}){const t=target(scope,operation);return t&&await allowed(t,operation,signal)&&await port.inspect(t,signal)==='owned-ready'&&await port.nativePing(t,signal)&&!signal.aborted?'verified':'unknown';}
 };
}
