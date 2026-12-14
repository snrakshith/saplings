import {createHash} from 'node:crypto';
import type {RuntimeScope,RuntimeOperation} from '../../shared/runtime-operations.js';
import type {RuntimeDriver} from '../delivery/runtime-worker.js';
import {artifactNamespace} from './artifact-storage.js';
import {stageSignedOtaRelease,verifyOtaManifest} from './ota-manifest.js';

type StageHost=Parameters<typeof stageSignedOtaRelease>[0];
type StageInput=Parameters<typeof stageSignedOtaRelease>[1];
type Signed=Awaited<ReturnType<typeof stageSignedOtaRelease>>;
type Work={scope:RuntimeScope;operation:RuntimeOperation;signal:AbortSignal};
type FencedWork=Work & {fence:string};
type Publication=Signed & {attemptId:string;operationId:string;sourceCommit:string};
/** The host owns isolated export, deployment authorization, durable selection and observation.
 * The host must atomically commit the exact signed record under the current fence, never
 * activate a different manifest, and return unknown for ambiguous writes. */
export interface ExpoOtaHost extends StageHost {
 authorize(scope:RuntimeScope,operation:RuntimeOperation):Promise<boolean>;
 exportBundle(input:FencedWork):Promise<StageInput['receipt']>;
 publish(input:FencedWork,publication:Publication):Promise<'submitted'|'rejected-before-write'|'unknown'>;
 /** Return the exact independently observed selected record, not just the requested intent. */
 readPublished(input:Work):Promise<Publication|null>;
}
const digest=(value:string)=>createHash('sha256').update(value).digest('hex');
const supported=(op:RuntimeOperation)=>op.plan.kind==='mobile'&&op.plan.spec.releaseKind==='ota'&&op.plan.spec.framework==='expo'&&
 !!op.approvedBy&&op.approvedBy!==op.requestedBy&&['android','ios'].includes(String(op.plan.spec.platform));
/** Explicit mobile:ota router binding. Never enabled in the default host. */
export function createExpoOtaDriver(host:ExpoOtaHost):RuntimeDriver{
 return {
  async authorize(scope,operation){return supported(operation)&&await host.authorize(scope,operation);},
  async execute(input){
   const {scope,operation,fence,signal}=input;
   if(!supported(operation)||operation.status!=='running'||signal.aborted||!await host.authorize(scope,operation)||!await host.alive(input)||signal.aborted)return 'rejected-before-write';
   const receipt=await host.exportBundle(input);
   // Each durable claim has a fresh UUID fence. Use it as the immutable manifest attempt ID.
   const signed=await stageSignedOtaRelease(host,{...input,attemptId:fence,createdAt:operation.updatedAt,receipt});
   if(signal.aborted||!await host.authorize(scope,operation)||!await host.alive(input)||signal.aborted)return 'rejected-before-write';
   return host.publish(input,{...signed,attemptId:fence,operationId:operation.id,sourceCommit:receipt.commit});
  },
  async observe(input){
   const {scope,operation,signal}=input;
   if(!supported(operation)||signal.aborted||!await host.authorize(scope,operation))return 'unknown';
   try{
    const record=await host.readPublished(input),binding=await host.binding(scope,operation);
    if(!record||!binding||record.operationId!==operation.id||record.sourceCommit!==operation.plan.spec.commit||
     !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(record.attemptId)||
     record.keyId!==binding.keyId||record.algorithm!=='rsa-v1_5-sha256'||digest(record.body)!==record.manifestSha256||
     !verifyOtaManifest(record.body,record.signature,binding.publicKey))return 'unknown';
    const manifest=JSON.parse(record.body),spec=operation.plan.spec;
    if(manifest.id!==record.attemptId||manifest.runtimeVersion!==spec.runtimeVersion||manifest.metadata?.channel!==spec.channel||
     manifest.metadata?.platform!==spec.platform||!Array.isArray(manifest.assets)||manifest.assets.length>500||record.assetCount!==manifest.assets.length+1)return 'unknown';
    const prefix=new URL(binding.assetOrigin).origin+'/flow-ota/'+digest(artifactNamespace(scope))+'/'+record.attemptId+'/';
    const assets=[manifest.launchAsset,...manifest.assets];
    if(assets.some(asset=>!asset||typeof asset.url!=='string'||!asset.url.startsWith(prefix)||typeof asset.hash!=='string'||
     !/^[A-Za-z0-9_-]{43}$/.test(asset.hash)||!asset.url.slice(prefix.length).startsWith(Buffer.from(asset.hash,'base64url').toString('hex')+'/')))return 'unknown';
    if(signal.aborted||!await host.authorize(scope,operation)||signal.aborted)return 'unknown';
    return 'verified';
   }catch{return 'unknown';}
  }
 };
}
