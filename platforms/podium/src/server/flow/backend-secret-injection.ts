import type {RuntimeScope,RuntimeOperation} from '../../shared/runtime-operations.js';
import {validSecretReference} from '../delivery/secret-bindings.js';
/** Server-only workload secret references; never inject secrets into static build or client bundles.
 * The trusted host maps logical references to namespace-local workload secret names. */
export type BackendSecretMount={name:string;reference:string;secretName:string;key:string};
export async function prepareBackendSecretMounts(scope:RuntimeScope,operation:RuntimeOperation,bindings:Readonly<Record<string,string>>,host:{
 authorize(scope:RuntimeScope,operation:RuntimeOperation):Promise<boolean>;
 resolve(scope:RuntimeScope,operation:RuntimeOperation,reference:string):Promise<{secretName:string;key:string}|null>;
},signal:AbortSignal):Promise<BackendSecretMount[]>{
 if(operation.plan.kind!=='container'||operation.status!=='running'||!operation.approvedBy||operation.approvedBy===operation.requestedBy||signal.aborted||!await host.authorize(scope,operation))throw Error('Backend secret mount denied.');
 const names=Object.keys(bindings).sort();
 if(names.length>32)throw Error('Too many secret mounts.');
 const mounts:BackendSecretMount[]=[];
 for(const name of names){
  const reference=bindings[name];
  if(!/^[A-Z_][A-Z0-9_]{0,63}$/.test(name)||/^(?:VITE_|PUBLIC_|NEXT_PUBLIC_|REACT_APP_|EXPO_PUBLIC_|NODE_OPTIONS$|PATH$|LD_)/.test(name)||!validSecretReference(reference)||signal.aborted)throw Error('Invalid backend secret mount.');
  const resolved=await host.resolve(scope,operation,reference);
  if(!resolved||!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(resolved.secretName)||!/^[a-zA-Z0-9_.-]{1,128}$/.test(resolved.key))throw Error('Backend secret unavailable.');
  mounts.push({name,reference,secretName:resolved.secretName,key:resolved.key});
 }
 if(signal.aborted||!await host.authorize(scope,operation)||signal.aborted)throw Error('Backend secret mount denied.');
 return mounts;
}
