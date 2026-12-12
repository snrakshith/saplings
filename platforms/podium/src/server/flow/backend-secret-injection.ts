import type {RuntimeScope,RuntimeOperation} from '../../shared/runtime-operations.js';
import {validSecretReference} from '../delivery/secret-bindings.js';
import {artifactNamespace} from './artifact-storage.js';
/** Server-only workload secret references; never inject secrets into static build or client bundles.
 * The trusted host maps logical references to namespace-local workload secret names. */
export type BackendSecretMount={name:string;reference:string;secretName:string;key:string};
export async function prepareBackendSecretMounts(scope:RuntimeScope,operation:RuntimeOperation,bindings:Readonly<Record<string,string>>,host:{
 authorize(scope:RuntimeScope,operation:RuntimeOperation):Promise<boolean>;
 resolve(scope:RuntimeScope,operation:RuntimeOperation,reference:string):Promise<{secretName:string;key:string}|null>;
},signal:AbortSignal):Promise<BackendSecretMount[]>{
 if(operation.plan.kind!=='container'||operation.status!=='running'||!operation.approvedBy||operation.approvedBy===operation.requestedBy||signal.aborted||!await host.authorize(scope,operation))throw Error('Backend secret mount denied.');
 artifactNamespace(scope);
 const names=Object.keys(bindings).sort();
 if(names.length>32)throw Error('Too many secret mounts.');
 const mounts:BackendSecretMount[]=[];
 for(const name of names){
  const reference=bindings[name];
  if(!/^[A-Z_][A-Z0-9_]{0,63}$/.test(name)||/^(?:VITE_|PUBLIC_|NEXT_PUBLIC_|REACT_APP_|EXPO_PUBLIC_|NUXT_PUBLIC_|GATSBY_|NODE_OPTIONS$|PATH$|LD_|DYLD_|BASH_ENV$|ENV$|PYTHONPATH$|PYTHONHOME$)/.test(name)||!validSecretReference(reference)||signal.aborted)throw Error('Invalid backend secret mount.');
  const resolved=await host.resolve(scope,operation,reference);
  if(signal.aborted)throw Error('Backend secret mount denied.');
  if(!resolved||!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(resolved.secretName)||!/^[a-zA-Z0-9_.-]{1,128}$/.test(resolved.key))throw Error('Backend secret unavailable.');
  mounts.push({name,reference,secretName:resolved.secretName,key:resolved.key});
 }
 if(signal.aborted||!await host.authorize(scope,operation)||signal.aborted)throw Error('Backend secret mount denied.');
 return mounts;
}

/** Reviewed host configuration maps a logical reference to one workload in one scope.
 * The identity verifier must independently check namespace UID and service-account/role ownership.
 * No secret bytes, arbitrary provider lookup or browser-configured binding enter this port. */
export function createBackendMountHost(config:{
 bindings:readonly {scope:RuntimeScope;workload:string;reference:string;secretName:string;key:string}[];
 authorize(scope:RuntimeScope,operation:RuntimeOperation):Promise<boolean>;
 verifyIdentity(scope:RuntimeScope,operation:RuntimeOperation):Promise<boolean>;
}){
 const map=new Map<string,{secretName:string;key:string}>();
 const id=(scope:RuntimeScope,workload:string,reference:string)=>JSON.stringify([artifactNamespace(scope),workload,reference]);
 if(!config.bindings.length||config.bindings.length>200)throw Error('Invalid backend mount bindings.');
 for(const b of config.bindings){
  const k=id(b.scope,b.workload,b.reference);
  if(!/^[a-z][a-z0-9-]{0,39}$/.test(b.workload)||!validSecretReference(b.reference)||!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(b.secretName)||!/^[a-zA-Z0-9_.-]{1,128}$/.test(b.key)||map.has(k))throw Error('Invalid backend mount binding.');
  map.set(k,{secretName:b.secretName,key:b.key});
 }
 const allowed=async(scope:RuntimeScope,operation:RuntimeOperation)=>operation.plan.kind==='container'&&operation.status==='running'&&!!operation.approvedBy&&operation.approvedBy!==operation.requestedBy&&await config.authorize(scope,operation)&&await config.verifyIdentity(scope,operation);
 return {authorize:allowed,async resolve(scope:RuntimeScope,operation:RuntimeOperation,reference:string){
  if(!await allowed(scope,operation))return null;
  const binding=map.get(id(scope,operation.plan.name,reference));
  return binding?{...binding}:null;
 }};
}
