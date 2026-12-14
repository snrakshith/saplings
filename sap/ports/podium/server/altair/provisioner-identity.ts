import {createHash} from 'node:crypto';
import type {KubernetesRunner} from '@saplings/infra';
import type {RuntimeScope} from '../../shared/runtime-operations.js';
export type ProvisionerBinding={scope:RuntimeScope;context:string;namespaceUid:string};
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const project=/^[a-z0-9][a-z0-9-]{0,39}$/;
const tenant=/^[a-zA-Z0-9_.:-]{1,128}$/;
export function provisionerScopeKey(scope:RuntimeScope){
 if(!scope||!project.test(scope.projectId)||!tenant.test(scope.tenantId)||!['development','staging','production','test'].includes(scope.environment))throw Error('Invalid provisioner scope.');
 return JSON.stringify([scope.projectId,scope.tenantId,scope.environment]);
}
export function provisionerNamespace(scope:RuntimeScope){return 'pd-'+createHash('sha256').update(provisionerScopeKey(scope)).digest('hex').slice(0,32);}
export function provisionerOperationIdentity(scope:RuntimeScope,id:string){
 if(typeof id!=='string'||!/^[a-zA-Z0-9_-]{1,128}$/.test(id))throw Error('Invalid provisioner operation identity.');
 return createHash('sha256').update(JSON.stringify([provisionerScopeKey(scope),id])).digest('hex').slice(0,32);
}
/** Immutable operator-owned scope/context/namespace UID registry shared by all provisioners.
 * A physical namespace cannot be assigned to two scopes in the same context. */
export function provisionerBindings(input:readonly ProvisionerBinding[]){
 if(!Array.isArray(input)||!input.length||input.length>100)throw Error('Invalid provisioner binding count.');
 const entries=new Map<string,ProvisionerBinding>(),physical=new Set<string>();
 for(const b of input){
  const k=provisionerScopeKey(b.scope),p=JSON.stringify([b.context,b.namespaceUid]);
  if(typeof b.context!=='string'||!/^[a-zA-Z0-9][a-zA-Z0-9_.:@/-]{0,255}$/.test(b.context)||typeof b.namespaceUid!=='string'||!uuid.test(b.namespaceUid)||entries.has(k)||physical.has(p))throw Error('Invalid or duplicate provisioner binding.');
  entries.set(k,structuredClone(b));physical.add(p);
 }
 return {get(scope:RuntimeScope){const value=entries.get(provisionerScopeKey(scope));return value?structuredClone(value):undefined;}};
}
/** Exact live identity check; no browser-supplied Kubernetes context. */
export async function verifyProvisionerNamespace(runner:KubernetesRunner,binding:ProvisionerBinding,namespace:string){
 const expected=provisionerNamespace(binding.scope);
 if(namespace!==expected)return false;
 const result=await runner(['--context',binding.context,'--namespace',namespace,'get','namespace',namespace,'-o','jsonpath={.metadata.uid}']);
 return result.stdout.trim()===binding.namespaceUid;
}
