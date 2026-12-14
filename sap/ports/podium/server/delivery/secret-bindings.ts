import {artifactNamespace} from '../flow/artifact-storage.js';
import type {RuntimeScope} from '../../shared/runtime-operations.js';
export type DeliverySecretPurpose='github-app-key'|'mobile-signing'|'backup-encryption'|'database-connectivity';
type Binding={scope:RuntimeScope;purpose:DeliverySecretPurpose;reference:string;providerName:string};
type Provider={read(name:string,signal?:AbortSignal):Promise<Uint8Array|string>};
export function validSecretReference(value:unknown):value is string{
 return typeof value==='string'&&/^secret:[a-zA-Z0-9][a-zA-Z0-9/_.-]{0,200}$/.test(value)&&value.slice(7).split('/').every(p=>p!=='.'&&p!=='..'&&p!=='');
}
/** Trusted worker port wrapping an existing Secrets Manager or Vault logical-name adapter.
 * Never resolves a browser-selected provider ID. Secret bytes live only for the callback. */
export function createDeliverySecretBindings(config:{bindings:readonly Binding[];provider:Provider;authorize(scope:RuntimeScope,purpose:DeliverySecretPurpose,reference:string,signal:AbortSignal):Promise<boolean>}){
 const map=new Map<string,string>();
 const key=(scope:RuntimeScope,purpose:DeliverySecretPurpose,reference:string)=>JSON.stringify([artifactNamespace(scope),purpose,reference]);
 if(!config.bindings.length||config.bindings.length>200)throw Error('Invalid delivery secret bindings.');
 for(const b of config.bindings){
  const k=key(b.scope,b.purpose,b.reference);
  if(!['github-app-key','mobile-signing','backup-encryption','database-connectivity'].includes(b.purpose)||!validSecretReference(b.reference)||!/^[a-zA-Z0-9_.-]{1,128}$/.test(b.providerName)||map.has(k))throw Error('Invalid delivery secret binding.');
  map.set(k,b.providerName);
 }
 return {async use<T>(scope:RuntimeScope,purpose:DeliverySecretPurpose,reference:string,signal:AbortSignal,consume:(bytes:Uint8Array)=>Promise<T>):Promise<T>{
  const name=map.get(key(scope,purpose,reference));
  if(!name||signal.aborted||!await config.authorize(scope,purpose,reference,signal))throw Error('Delivery secret unavailable.');
  let bytes:Uint8Array|undefined;
  try{
   const raw=await config.provider.read(name,signal);
   bytes=typeof raw==='string'?new TextEncoder().encode(raw):new Uint8Array(raw);
   if(!bytes.byteLength||bytes.byteLength>65536||signal.aborted||!await config.authorize(scope,purpose,reference,signal))throw Error('Delivery secret unavailable.');
   return await consume(bytes);
  }catch{throw Error('Delivery secret operation failed.');}
  finally{bytes?.fill(0);}
 }};
}
