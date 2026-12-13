import type {StorageAdapter} from '@saplings/sdk';
import type {WebsiteScope} from '../../shared/website-delivery.js';
import {relativePath,sha256} from './website-plan.js';
type Reader=Pick<StorageAdapter,'get'>;
type Writer=Pick<StorageAdapter,'get'|'put'>;
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const hex=/^[a-f0-9]{64}$/;
export function artifactNamespace(scope:WebsiteScope){
 if(!/^[a-z0-9][a-z0-9-]{0,39}$/.test(scope.projectId)||! /^[a-zA-Z0-9_.:-]{1,128}$/.test(scope.tenantId)||!['development','staging','production','test'].includes(scope.environment))throw Error('Invalid artifact scope.');
 return JSON.stringify([scope.projectId,scope.tenantId,scope.environment]);
}
function validateKey(key:string){
 const [kind,release,attempt,digest,...path]=key.split('/');
 if(kind!=='flow'||!uuid.test(release??'')||!uuid.test(attempt??'')||!hex.test(digest??'')||!path.length)throw Error('Invalid artifact key.');
 relativePath(path.join('/'));
}
function allowed(scopes:readonly WebsiteScope[]){
 const keys=new Set(scopes.map(artifactNamespace));
 if(!keys.size||keys.size!==scopes.length||keys.size>100)throw Error('Invalid artifact bindings.');
 return (namespace:string,key:string)=>{if(!keys.has(namespace))throw Error('Artifact scope denied.');validateKey(key);};
}
/** Scope-bound read port: no listing, deletion or writes exposed to the public origin. */
export function bindArtifactReader(storage:Reader,scopes:readonly WebsiteScope[]):Reader{
 const guard=allowed(scopes);
 return {async get(namespace,key,version){guard(namespace,key);const value=await storage.get(namespace,key,version);if(value&&value.data.byteLength>10*1024*1024)throw Error('Artifact size exceeded.');return value;}};
}
/** Bind one worker scope to its trusted adapter. The SDK storage provider retains bucket/IAM ownership. */
export function bindArtifactWriter(storage:Writer,scope:WebsiteScope):Writer{
 const guard=allowed([scope]),reader=bindArtifactReader(storage,[scope]);
 return {...reader,async put(namespace,key,data,metadata){
  guard(namespace,key);
  if(!(data instanceof Uint8Array)||data.byteLength>10*1024*1024||metadata?.sha256!==sha256(data)||Object.keys(metadata).length!==1)throw Error('Invalid artifact bytes or metadata.');
  return storage.put(namespace,key,data,{sha256:metadata.sha256});
 }};
}
