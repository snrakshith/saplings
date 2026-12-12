import {createServer,type IncomingMessage,type ServerResponse} from 'node:http';
import {createHash} from 'node:crypto';
import type {StorageAdapter} from '@saplings/sdk';
import type {RuntimeScope,RuntimeOperation} from '../../shared/runtime-operations.js';
import {artifactNamespace} from './artifact-storage.js';
import {verifyOtaManifest} from './ota-manifest.js';

export type OtaOriginBinding={host:string;scope:RuntimeScope;profileId:string;repository:string;platform:'android'|'ios';channel:string;runtimeVersion:string;keyId:string;publicKey:string};
export type OtaOriginRecord={operation:RuntimeOperation;body:string;signature:string;keyId:string;algorithm:string;manifestSha256:string;attemptId:string;operationId:string;sourceCommit:string;assetCount:number};
export type OtaOriginSource={selected(binding:Readonly<OtaOriginBinding>,signal:AbortSignal,device?:string):Promise<OtaOriginRecord|null>;asset?(binding:Readonly<OtaOriginBinding>,path:string,signal:AbortSignal):Promise<OtaOriginRecord|null>};
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const slug=/^[a-z][a-z0-9-]{0,39}$/;
const assetKey=/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/;
const hex=/^[a-f0-9]{64}$/;
const hash=(value:string|Uint8Array)=>createHash('sha256').update(value).digest('hex');
const maxBytes=10*1024*1024;
type Asset={path:string;digest:string;contentType:string};
export function verifiedOtaAssets(binding:OtaOriginBinding,record:OtaOriginRecord){
 const op=record.operation,s=op.plan.spec;
 if(op.status!=='succeeded'||op.plan.kind!=='mobile'||s.releaseKind!=='ota'||s.framework!=='expo'||!op.approvedBy||op.approvedBy===op.requestedBy||
 s.profileId!==binding.profileId||s.repository!==binding.repository||s.platform!==binding.platform||s.channel!==binding.channel||s.runtimeVersion!==binding.runtimeVersion||
 op.id!==record.operationId||s.commit!==record.sourceCommit||!uuid.test(op.id)||!uuid.test(record.attemptId)||record.keyId!==binding.keyId||record.algorithm!=='rsa-v1_5-sha256'||
 typeof record.body!=='string'||Buffer.byteLength(record.body)>512*1024||hash(record.body)!==record.manifestSha256||!verifyOtaManifest(record.body,record.signature,binding.publicKey))throw Error('Unverified OTA selection.');
 const m=JSON.parse(record.body);
 if(m.id!==record.attemptId||m.runtimeVersion!==binding.runtimeVersion||m.metadata?.channel!==binding.channel||m.metadata?.platform!==binding.platform||!Array.isArray(m.assets)||m.assets.length>500||record.assetCount!==m.assets.length+1)throw Error('Invalid OTA manifest.');
 const prefix='flow-ota/'+hash(artifactNamespace(binding.scope))+'/'+record.attemptId+'/';
 const assets=new Map<string,Asset>(),keys=new Set<string>();
 for(const a of [m.launchAsset,...m.assets]){
  if(!a||typeof a.hash!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(a.hash)||typeof a.key!=='string'||!assetKey.test(a.key)||keys.has(a.key)||typeof a.contentType!=='string'||!/^[a-z0-9][a-z0-9.+-]{0,63}\/[a-z0-9][a-z0-9.+-]{0,63}$/.test(a.contentType))throw Error('Invalid OTA asset.');
  const digest=Buffer.from(a.hash,'base64url').toString('hex'),path=prefix+digest+'/'+a.key;
  if(!hex.test(digest)||a.url!=='https://'+binding.host+'/'+path)throw Error('Unbound OTA asset.');
  keys.add(a.key);assets.set('/'+path,{path,digest,contentType:a.contentType});
 }
 return assets;
}
/** Separate read-only origin. The trusted host supplies selected records, never
 * accepts tenant IDs, provider URLs, signing keys or storage keys from clients.
 * Bind one hostname to one immutable application/runtime/channel selection.
 * A trusted source may provide historically distributed assets; every returned
 * manifest and asset path is independently checked against this exact binding. */
export function createOtaOrigin(source:OtaOriginSource,storage:Pick<StorageAdapter,'get'>,bindings:readonly OtaOriginBinding[]){
 if(!bindings.length||bindings.length>100)throw Error('Invalid OTA bindings.');
 const hosts=new Map<string,OtaOriginBinding>();
 for(const b of bindings){
  artifactNamespace(b.scope);
  if(!/^([a-z0-9-]+\.)+[a-z]{2,63}$/.test(b.host)||hosts.has(b.host)||!slug.test(b.profileId)||!slug.test(b.channel)||!['android','ios'].includes(b.platform)||! /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/.test(b.runtimeVersion)||!assetKey.test(b.keyId)||! /^[a-z0-9][a-z0-9-]{0,38}\/[a-z0-9_][a-z0-9_.-]{0,99}$/.test(b.repository))throw Error('Invalid OTA binding.');
  hosts.set(b.host,structuredClone(b));
 }
 let active=0;
 async function handle(req:IncomingMessage,res:ServerResponse){
  res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Content-Security-Policy',"default-src 'none'; sandbox");
  const fail=(status:number)=>{res.statusCode=status;res.end();};
  if(req.method!=='GET'&&req.method!=='HEAD'){res.setHeader('Allow','GET, HEAD');return fail(405);}
  const binding=hosts.get(req.headers.host??'');if(!binding)return fail(404);
  const path=req.url??'';
  if(path.length>512||path.includes('%')||path.includes('\\')||path.includes('?')||path.includes('#')||path.startsWith('//'))return fail(400);
  if(path!=='/manifest'&&!/^\/flow-ota\/[a-f0-9]{64}\/[a-f0-9-]{36}\/[a-f0-9]{64}\/[a-zA-Z0-9_-]{1,128}$/.test(path))return fail(404);
  if(path==='/manifest'&&(req.headers['expo-platform']!==binding.platform||req.headers['expo-runtime-version']!==binding.runtimeVersion))return fail(404);
  if(active>=16)return fail(503);
  active++;const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),5000);
  try{
   const device=req.headers['x-saplings-fixture-device'];
   const record=path!=='/manifest'&&source.asset?await source.asset(structuredClone(binding),path,controller.signal):await source.selected(structuredClone(binding),controller.signal,typeof device==='string'?device:undefined);
   if(controller.signal.aborted)return fail(503);
   if(!record)return fail(404);
   const assets=verifiedOtaAssets(binding,record);
   if(path==='/manifest'){
    res.setHeader('Content-Type','application/json; charset=utf-8');res.setHeader('Expo-Protocol-Version','1');
    res.setHeader('Expo-Signature','sig=:'+record.signature+':, keyid="'+binding.keyId+'", alg="rsa-v1_5-sha256"');
    res.setHeader('Content-Length',Buffer.byteLength(record.body));return res.end(req.method==='HEAD'?undefined:record.body);
   }
   const asset=assets.get(path);if(!asset)return fail(404);
   const value=await storage.get(artifactNamespace(binding.scope),asset.path);
   if(controller.signal.aborted||!value||value.data.byteLength>maxBytes||hash(value.data)!==asset.digest)return fail(503);
   res.setHeader('Content-Type',asset.contentType);res.setHeader('Content-Length',value.data.byteLength);res.setHeader('ETag','"'+asset.digest+'"');
   return res.end(req.method==='HEAD'?undefined:Buffer.from(value.data));
  }catch{if(!res.headersSent)fail(503);else res.destroy();}finally{clearTimeout(timer);active--;}
 }
 const server=createServer((req,res)=>{void handle(req,res);});
 server.headersTimeout=10000;server.requestTimeout=15000;server.setTimeout(20000,s=>s.destroy());
 return server;
}
