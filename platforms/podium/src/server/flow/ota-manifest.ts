import {constants,createHash,createPrivateKey,createPublicKey,sign,verify} from 'node:crypto';
import type {StorageAdapter} from '@saplings/sdk';
import type {RuntimeOperation,RuntimeScope} from '../../shared/runtime-operations.js';
import type {createDeliverySecretBindings} from '../delivery/secret-bindings.js';
import {artifactNamespace} from './artifact-storage.js';

export type OtaAsset={key:string;contentType:string;fileExtension?:string;data:Uint8Array};
type OtaReceipt={commit:string;platform:'android'|'ios';runtimeVersion:string;launchAsset:OtaAsset;assets:readonly OtaAsset[]};
type Input={scope:RuntimeScope;operation:RuntimeOperation;attemptId:string;fence:string;createdAt:number;receipt:OtaReceipt;signal:AbortSignal};
type Host={
 storage:Pick<StorageAdapter,'get'|'put'>;
 secrets:Pick<ReturnType<typeof createDeliverySecretBindings>,'use'>;
 // All three values are operator-owned. Never accept them from a build output or request body.
 binding(scope:RuntimeScope,operation:RuntimeOperation):Promise<{assetOrigin:string;keyId:string;publicKey:string}|null>;
 alive(input:Pick<Input,'scope'|'operation'|'fence'|'signal'>):Promise<boolean>;
};
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const assetKey=/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/;
const mime=/^[a-z0-9][a-z0-9.+-]{0,63}\/[a-z0-9][a-z0-9.+-]{0,63}$/;
const version=/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/;
const digest=(bytes:Uint8Array)=>createHash('sha256').update(bytes).digest();
const maxAssetBytes=10*1024*1024,maxTotalBytes=128*1024*1024;
function origin(value:string){
 const url=new URL(value);
 if(url.protocol!=='https:'||url.username||url.password||url.port||url.pathname!=='/'||url.search||url.hash||!/^([a-z0-9-]+\.)+[a-z]{2,63}$/.test(url.hostname))throw Error('Invalid OTA asset origin.');
 return url.origin;
}
function rsaPublicKey(pem:string){
 const key=createPublicKey(pem),bits=key.asymmetricKeyDetails?.modulusLength??0;
 if(key.asymmetricKeyType!=='rsa'||bits<2048||bits>4096)throw Error('Invalid OTA verification key.');
 return key;
}
export function verifyOtaManifest(body:string,signature:string,publicKey:string){
 try{
  if(typeof body!=='string'||Buffer.byteLength(body)>512*1024||!/^[A-Za-z0-9+/]+={0,2}$/.test(signature)||signature.length>684)return false;
  const key=rsaPublicKey(publicKey),bytes=Buffer.from(signature,'base64');
  return bytes.toString('base64')===signature&&verify('sha256',Buffer.from(body),{key,padding:constants.RSA_PKCS1_PADDING},bytes);
 }catch{return false;}
}
/** Expo v1 signed manifest staging. No update selection, public serving or activation.
 * The trusted host supplies an already isolated and commit-pinned export receipt and
 * a durable lease/authorization gate. Nothing from the receipt can select an origin,
 * signing key, tenant or storage namespace. Attempt IDs must never be reused for new exports. */
export async function stageSignedOtaRelease(host:Host,input:Input){
 const {scope,operation,attemptId,createdAt,receipt,signal}=input;
 const p=operation.plan,s=p.spec,reference=s.signingRef;
 if(operation.status!=='running'||p.kind!=='mobile'||s.releaseKind!=='ota'||s.framework!=='expo'||
 !uuid.test(operation.id)||!uuid.test(attemptId)||!uuid.test(input.fence)||
 !['android','ios'].includes(String(s.platform))||receipt.platform!==s.platform||receipt.commit!==s.commit||
 typeof s.commit!=='string'||!/^[a-f0-9]{40}$/.test(s.commit)||
 typeof s.runtimeVersion!=='string'||!version.test(s.runtimeVersion)||receipt.runtimeVersion!==s.runtimeVersion||
 typeof s.channel!=='string'||!/^[a-z][a-z0-9-]{0,39}$/.test(s.channel)||
 typeof reference!=='string'||!Number.isSafeInteger(createdAt)||createdAt<0||createdAt>253402300799999||
 !Array.isArray(receipt.assets)||receipt.assets.length>500)throw Error('Invalid OTA export receipt.');
 const namespace=artifactNamespace(scope);
 const guard=async()=>{if(signal.aborted||!await host.alive({scope,operation,fence:input.fence,signal})||signal.aborted)throw Error('OTA lease or authorization lost.');};
 await guard();
 const bound=await host.binding(scope,operation);
 if(!bound||!assetKey.test(bound.keyId))throw Error('OTA host binding unavailable.');
 const assetOrigin=origin(bound.assetOrigin),publicKey=bound.publicKey,keyId=bound.keyId;
 rsaPublicKey(publicKey);
 const keys=new Set<string>();let total=0;
 const prefix='flow-ota/'+digest(Buffer.from(namespace)).toString('hex')+'/'+attemptId+'/';
 function prepare(asset:OtaAsset,launch:boolean){
  if(!asset||typeof asset.key!=='string'||!assetKey.test(asset.key)||keys.has(asset.key)||
   typeof asset.contentType!=='string'||!mime.test(asset.contentType)||
   !(asset.data instanceof Uint8Array)||!asset.data.byteLength||asset.data.byteLength>maxAssetBytes||
   asset.fileExtension!==undefined&&(typeof asset.fileExtension!=='string'||!/^\.[a-zA-Z0-9]{1,12}$/.test(asset.fileExtension)))throw Error('Invalid OTA asset.');
  if(launch&&!['application/javascript','application/octet-stream'].includes(asset.contentType))throw Error('Invalid OTA launch asset.');
  keys.add(asset.key);total+=asset.data.byteLength;if(total>maxTotalBytes)throw Error('OTA export exceeds size limit.');
  // Snapshot before any asynchronous storage operation.
  const data=Buffer.from(asset.data),hash=digest(data),hex=hash.toString('hex');
  const key=prefix+hex+'/'+asset.key;
  return {data,hex,key,manifest:{hash:hash.toString('base64url'),key:asset.key,contentType:asset.contentType,
   ...(launch||asset.fileExtension===undefined?{}:{fileExtension:asset.fileExtension}),url:assetOrigin+'/'+key}};
 }
 const launch=prepare(receipt.launchAsset,true),assets=receipt.assets.map(a=>prepare(a,false));
 const manifest={id:attemptId,createdAt:new Date(createdAt).toISOString(),runtimeVersion:s.runtimeVersion,launchAsset:launch.manifest,
  assets:assets.map(a=>a.manifest),metadata:{channel:s.channel,platform:receipt.platform},extra:{}};
 const body=JSON.stringify(manifest);
 if(Buffer.byteLength(body)>512*1024)throw Error('OTA manifest exceeds size limit.');
 // Verify every persisted byte before signing or returning any manifest.
 for(const asset of [launch,...assets]){
  await guard();
  const existing=await host.storage.get(namespace,asset.key);
  if(existing){
   if(existing.data.byteLength!==asset.data.byteLength||digest(existing.data).toString('hex')!==asset.hex)throw Error('OTA immutable asset mismatch.');
  }else{
   await guard();
   const saved=await host.storage.put(namespace,asset.key,asset.data,{sha256:asset.hex});
   if(saved.key!==asset.key||saved.size!==asset.data.byteLength)throw Error('Invalid OTA storage receipt.');
   const read=await host.storage.get(namespace,asset.key,saved.version);
   if(!read||read.data.byteLength!==asset.data.byteLength||digest(read.data).toString('hex')!==asset.hex)throw Error('OTA asset read-back mismatch.');
  }
 }
 await guard();
 const signature=await host.secrets.use(scope,'mobile-signing',reference,signal,async bytes=>{
  await guard();
  const key=createPrivateKey(Buffer.from(bytes.buffer,bytes.byteOffset,bytes.byteLength)),bits=key.asymmetricKeyDetails?.modulusLength??0;
  if(key.asymmetricKeyType!=='rsa'||bits<2048||bits>4096)throw Error('Invalid OTA signing key.');
  return sign('sha256',Buffer.from(body),{key,padding:constants.RSA_PKCS1_PADDING}).toString('base64');
 });
 if(!verifyOtaManifest(body,signature,publicKey))throw Error('OTA signing key does not match trusted verification key.');
 await guard();
 const current=await host.binding(scope,operation);
 if(!current||current.assetOrigin!==bound.assetOrigin||current.keyId!==keyId||current.publicKey!==publicKey)throw Error('OTA host binding changed.');
 await guard();
 return {body,signature,keyId,algorithm:'rsa-v1_5-sha256' as const,manifestSha256:digest(Buffer.from(body)).toString('hex'),assetCount:assets.length+1};
}
