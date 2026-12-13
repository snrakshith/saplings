import {createPublicKey,verify} from 'node:crypto';
import type {RuntimeScope,RuntimeOperation} from '../../shared/runtime-operations.js';
import type {RuntimeDriver} from '../delivery/runtime-worker.js';
import {artifactEvidenceBytes,type ArtifactEvidence} from '../delivery/artifact-evidence.js';
export type ImageBuildRequest={scope:RuntimeScope;buildId:string;repository:string;commit:string;dockerfile:string};
export type ImageBuildInput=ImageBuildRequest&{signal:AbortSignal};
export type ImageArchive={path:string;commit:string;builderId:string;close():Promise<void>};
export type ImageReceipt={evidence:ArtifactEvidence;repository:string;image:string;signature:string};
export type ImagePublication={image:string;builderId:string};
export type ImageRegistry={digest(path:string,signal:AbortSignal):Promise<string>;publish(path:string,repository:string,tag:string,signal:AbortSignal):Promise<void>;observe(image:string,signal:AbortSignal):Promise<string>};
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const repositoryPattern=/^[a-z0-9][a-z0-9.-]+\.[a-z]{2,}(?::[0-9]{1,5})?\/[a-z0-9][a-z0-9._/-]{0,200}$/;
const sourcePattern=/^[a-zA-Z0-9][a-zA-Z0-9-]{0,38}\/[a-zA-Z0-9_][a-zA-Z0-9_.-]{0,99}$/;
const digestPattern=/^[a-f0-9]{64}$/;
const validPath=(path:string)=>typeof path==='string'&&path.length<=180&&path.split('/').every(p=>/^[a-zA-Z0-9_.-]+$/.test(p)&&p!=='.'&&p!=='..');
export const imageScopeKey=(scope:RuntimeScope)=>JSON.stringify([scope.projectId,scope.tenantId,scope.environment]);
export function validateImageBuild(input:ImageBuildRequest){
 if(!input||!uuid.test(input.buildId)||!sourcePattern.test(input.repository)||!/^[a-f0-9]{40}$/.test(input.commit)||!validPath(input.dockerfile)||
 !/^[a-z0-9][a-z0-9-]{0,39}$/.test(input.scope?.projectId)||!/^[a-zA-Z0-9_.:-]{1,128}$/.test(input.scope?.tenantId)||!['development','staging','production','test'].includes(input.scope?.environment))throw Error('Invalid image build request.');
 return {...input,scope:{...input.scope},repository:input.repository.toLowerCase()};
}
export function validImageRepository(value:string){return typeof value==='string'&&repositoryPattern.test(value)&&value.split('/').slice(1).every(p=>p!=='.'&&p!=='..'&&p!=='');}
/** Bind destination repository AND source repository to existing canonical scope/digest evidence. */
export function imageReceiptBytes(receipt:Omit<ImageReceipt,'signature'>){
 if(!sourcePattern.test(receipt.repository)||receipt.repository!==receipt.repository.toLowerCase()||typeof receipt.image!=='string')throw Error('Invalid image receipt.');
 const [repository,digest,...rest]=receipt.image.split('@sha256:');
 if(rest.length||!repository||!validImageRepository(repository)||digest!==receipt.evidence.artifactDigest)throw Error('Invalid image identity.');
 return Buffer.from(JSON.stringify(['saplings-container-image-v1',receipt.repository,receipt.image,artifactEvidenceBytes(receipt.evidence).toString('base64url')]));
}
export function verifyImageReceipt(receipt:ImageReceipt,expected:{scope:RuntimeScope;image:string;builderId:string;sourceRepository?:string;commit?:string;buildId?:string},key:string,now=Date.now()){
 try{
  const e=receipt.evidence;
  if(imageScopeKey(e.scope)!==imageScopeKey(expected.scope)||receipt.image!==expected.image||e.builderId!==expected.builderId||
   expected.sourceRepository!==undefined&&receipt.repository!==expected.sourceRepository||expected.commit!==undefined&&e.sourceCommit!==expected.commit||
   expected.buildId!==undefined&&e.operationId!==expected.buildId||!uuid.test(e.operationId)||!Number.isSafeInteger(now)||e.issuedAt>now+30000||now-e.issuedAt>86400000||!/^[A-Za-z0-9_-]{86}$/.test(receipt.signature))return false;
  const publicKey=createPublicKey(key),signature=Buffer.from(receipt.signature,'base64url');
  return publicKey.asymmetricKeyType==='ed25519'&&signature.toString('base64url')===receipt.signature&&verify(null,imageReceiptBytes(receipt),publicKey,signature);
 }catch{return false;}
}
type Binding={scope:RuntimeScope;sourceRepository:string;destinationRepository:string;builderId:string;publicKey:string};
export type ImageBuildHost={
 bindings:readonly Binding[];authorize(input:ImageBuildInput):Promise<boolean>;
 build(input:ImageBuildInput):Promise<ImageArchive>;registry:ImageRegistry;
 /** Durable one-attempt journal. Must fence this build ID and the immutable tag, and
  * refuse an existing conflicting tag. Ambiguous writes remain unknown. */
 dispatch(input:ImageBuildInput,write:()=>Promise<void>,publication:ImagePublication):Promise<'submitted'|'rejected-before-write'|'unknown'>;
 sign(input:ImageBuildInput,bytes:Uint8Array):Promise<string>;
 /** Atomic immutable receipt persistence; indexed by exact scope and image. */
 save(input:ImageBuildInput,receipt:ImageReceipt):Promise<void>;
};
export function createImageBuildPipeline(host:ImageBuildHost,now=Date.now){
 const bindings=new Map<string,Binding>(),destinations=new Set<string>();
 for(const b of host.bindings){
  const key=imageScopeKey(b.scope)+'|'+b.sourceRepository;
  if(!sourcePattern.test(b.sourceRepository)||b.sourceRepository!==b.sourceRepository.toLowerCase()||!validImageRepository(b.destinationRepository)||
   !/^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,127}$/.test(b.builderId)||createPublicKey(b.publicKey).asymmetricKeyType!=='ed25519'||bindings.has(key)||destinations.has(b.destinationRepository))throw Error('Invalid image build binding.');
  bindings.set(key,structuredClone(b));destinations.add(b.destinationRepository);
 }
 if(!bindings.size||bindings.size>100)throw Error('Invalid image build binding count.');
 return async function publish(raw:ImageBuildInput){
  const input={...validateImageBuild(raw),signal:raw.signal},b=bindings.get(imageScopeKey(input.scope)+'|'+input.repository);
  const allowed=async()=>!input.signal.aborted&&await host.authorize(input)&&!input.signal.aborted;
  if(!b||!await allowed())throw Error('Image build denied.');
  const archive=await host.build(input);
  try{
   if(archive.commit!==input.commit||archive.builderId!==b.builderId||!await allowed())throw Error('Build receipt mismatch.');
   const digest=await host.registry.digest(archive.path,input.signal);
   if(!digestPattern.test(digest)||!await allowed())throw Error('Image manifest unavailable.');
   const image=b.destinationRepository+'@sha256:'+digest,tag='build-'+input.buildId;
   const outcome=await host.dispatch(input,async()=>{
    if(!await allowed())throw Error('Image publication denied.');
    await host.registry.publish(archive.path,b.destinationRepository,tag,input.signal);
   },{image,builderId:b.builderId});
   if(outcome!=='submitted'||!await allowed())throw Error('Image publication not verified.');
   if(await host.registry.observe(image,input.signal)!==digest||!await allowed())throw Error('Registry digest mismatch.');
   const unsigned={evidence:{scope:input.scope,operationId:input.buildId,sourceCommit:input.commit,artifactDigest:digest,builderId:b.builderId,issuedAt:now()},repository:input.repository,image};
   const receipt={...unsigned,signature:await host.sign(input,imageReceiptBytes(unsigned))};
   if(!verifyImageReceipt(receipt,{scope:input.scope,image,builderId:b.builderId,sourceRepository:input.repository,commit:input.commit,buildId:input.buildId},b.publicKey,now())||!await allowed())throw Error('Image signature unavailable.');
   await host.save(input,receipt);
   return receipt;
  }finally{await archive.close();}
 };
}
/** Wrap an existing ECS/EKS driver. No unsigned, stale or cross-scope image may dispatch.
 * Host resolves the immutable receipt and reviewed builder key, never a request header. */
export function withSignedContainerImages(driver:RuntimeDriver,host:{
 resolve(scope:RuntimeScope,image:string):Promise<{receipt:ImageReceipt;publicKey:string;builderId:string}|null>;
 observe(image:string,signal:AbortSignal):Promise<string>;
},now=Date.now):RuntimeDriver{
 async function allowed(scope:RuntimeScope,op:RuntimeOperation,signal:AbortSignal){
  const image=op.plan.spec.image;
  if(signal.aborted||op.plan.kind!=='container'||typeof image!=='string')return false;
  try{
   const record=await host.resolve(scope,image);
   if(!record||!verifyImageReceipt(record.receipt,{scope,image,builderId:record.builderId},record.publicKey,now()))return false;
   return !signal.aborted&&await host.observe(image,signal)===record.receipt.evidence.artifactDigest&&!signal.aborted;
  }catch{return false;}
 }
 return {
  async authorize(scope,op){return await allowed(scope,op,AbortSignal.timeout(10000))&&await driver.authorize(scope,op);},
  async execute(input){return await allowed(input.scope,input.operation,input.signal)?driver.execute(input):'rejected-before-write';},
  async observe(input){return await allowed(input.scope,input.operation,input.signal)?driver.observe(input):'unknown';}
 };
}
