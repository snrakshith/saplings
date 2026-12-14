import type {RuntimeScope,RuntimeOperation} from '../../shared/runtime-operations.js';
import {provisionerNamespace} from './provisioner-identity.js';
export type MongoNativeClient={
 /** The host constructs this client with a scope-bound CA and hostname validation,
  * TLS mandatory, no insecure options, SCRAM application credentials, bounded timeouts. */
 command(database:string,command:Readonly<Record<string,unknown>>,signal:AbortSignal):Promise<Record<string,unknown>>;
 close():Promise<void>;
};
export type MongoClientFactory=(input:{scope:RuntimeScope;operation:RuntimeOperation;hosts:readonly string[];replicaSet:string;signal:AbortSignal})=>Promise<MongoNativeClient>;
export function mongoHosts(scope:RuntimeScope,name:string,members:number){
 if(!/^[a-z][a-z0-9-]{0,39}$/.test(name)||![1,3].includes(members))throw Error('Invalid MongoDB target.');
 const ns=provisionerNamespace(scope);
 return Array.from({length:members},(_,i)=>name+'-'+i+'.'+name+'-svc.'+ns+'.svc.cluster.local:27017');
}
/** Use actual authenticated driver commands, not a boolean supplied by the request. */
export async function verifyMongoNative(factory:MongoClientFactory,input:{scope:RuntimeScope;operation:RuntimeOperation;members:number;signal:AbortSignal}){
 const {scope,operation,members,signal}=input;
 if(signal.aborted||operation.plan.kind!=='database'||operation.plan.spec.engine!=='mongodb')return false;
 const name=operation.plan.name,hosts=mongoHosts(scope,name,members);
 let client:MongoNativeClient|undefined;
 try{
  client=await factory({scope,operation,hosts,replicaSet:name,signal});
  if(signal.aborted)return false;
  const hello=await client.command('admin',{hello:1},signal);
  if(signal.aborted||hello.ok!==1||hello.setName!==name||hello.isWritablePrimary!==true||!Array.isArray(hello.hosts)||hello.hosts.length!==hosts.length||
   new Set(hello.hosts).size!==hosts.length||!hosts.every(host=>(hello.hosts as unknown[]).includes(host))||!hosts.includes(String(hello.primary)))return false;
  const status=await client.command('app',{connectionStatus:1,showPrivileges:false},signal);
  const info=status.authInfo as {authenticatedUsers?:unknown;authenticatedUserRoles?:unknown}|undefined;
  const users=info?.authenticatedUsers,roles=info?.authenticatedUserRoles;
  if(signal.aborted||status.ok!==1||!Array.isArray(users)||users.length!==1||users[0]?.user!=='app'||users[0]?.db!=='app'||
   !Array.isArray(roles)||roles.length!==1||roles[0]?.role!=='readWrite'||roles[0]?.db!=='app')return false;
  const ping=await client.command('app',{ping:1},signal);
  return !signal.aborted&&ping.ok===1;
 }catch{return false;}finally{if(client)await client.close().catch(()=>{});}
}
