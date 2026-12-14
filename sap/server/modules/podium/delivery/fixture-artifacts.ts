import {createHash,generateKeyPairSync,randomUUID} from 'node:crypto';
import type {Collection,Db} from 'mongodb';
import type {RuntimeScope,RuntimeOperation} from '../../../../shared/podium/delivery/index.ts';
import {transactionOptions} from '../../../db/transaction.ts';
import {HttpError} from '../../../app/errors.ts';
import {MobileInputs} from './mobile-input.ts';
import {stageSignedOtaRelease,verifyOtaManifest} from './ota-manifest.ts';
export function artifactNamespace(scope:RuntimeScope){
 if(!/^[a-z0-9][a-z0-9-]{0,63}$/.test(scope.projectId)||! /^[a-zA-Z0-9_.:-]{1,128}$/.test(scope.tenantId)||!['development','staging','production','test'].includes(scope.environment))throw Error('Invalid artifact scope.');
 return JSON.stringify([scope.projectId,scope.tenantId,scope.environment]);
}
type Stored={namespace:string;key:string;data:string;size:number;sha256:string;version:string};
type Signed={namespace:string;operationId:string;body:string;signature:string;publicKey:string;keyId:string;manifestSha256:string;assetCount:number;mode:'fixture';assetKeys:string[]};
export type FixtureStorage={get(namespace:string,key:string,version?:string):Promise<{data:Uint8Array}|null>;put(namespace:string,key:string,data:Uint8Array,metadata:{sha256:string}):Promise<{key:string;size:number;version:string}>};
export type FixtureSecrets={use<T>(scope:RuntimeScope,purpose:string,reference:string,signal:AbortSignal,consume:(bytes:Uint8Array)=>Promise<T>):Promise<T>};
const sha=(data:Uint8Array|string)=>createHash('sha256').update(data).digest('hex');
export class FixtureArtifacts {
 readonly inputs:MobileInputs;readonly blobs:Collection<Stored>;readonly signed:Collection<Signed>;
 constructor(db:Db){this.inputs=new MobileInputs(db);this.blobs=db.collection<Stored>('sap_podium_fixture_artifacts');this.signed=db.collection<Signed>('sap_podium_fixture_ota');}
 async initialize(){await Promise.all([this.inputs.initialize(),this.blobs.createIndex({namespace:1,key:1},{unique:true}),this.signed.createIndex({namespace:1,operationId:1},{unique:true})]);}
 storage(scope:RuntimeScope,keys:string[]):FixtureStorage{
 const expected=artifactNamespace(scope);
 const guard=(ns:string,key:string)=>{if(ns!==expected||!/^flow-ota\/[a-f0-9]{64}\/[a-f0-9-]{36}\/[a-f0-9]{64}\/[A-Za-z0-9_-]{1,128}$/.test(key))throw Error('Artifact scope denied');};
 return {get:async(ns,key,version)=>{guard(ns,key);const row=await this.blobs.findOne({namespace:ns,key,...(version?{version}:{})},transactionOptions());if(!row)return null;const data=Buffer.from(row.data,'base64');if(data.length!==row.size||sha(data)!==row.sha256)throw Error('Artifact digest mismatch');if(!keys.includes(key))keys.push(key);return {data};},put:async(ns,key,data,metadata)=>{guard(ns,key);if(data.byteLength>131072||metadata.sha256!==sha(data))throw Error('Invalid fixture bytes');const row:Stored={namespace:ns,key,data:Buffer.from(data).toString('base64'),size:data.byteLength,sha256:metadata.sha256,version:metadata.sha256};await this.blobs.insertOne(row,transactionOptions());if(!keys.includes(key))keys.push(key);return {key,size:row.size,version:row.version};}};
 }
 async stage(scope:RuntimeScope,operation:RuntimeOperation,alive:()=>Promise<boolean>){
 if(!transactionOptions().session)throw Error('Fixture artifact staging requires transaction');
 const namespace=artifactNamespace(scope),old=await this.signed.findOne({namespace,operationId:operation.id},transactionOptions());if(old){if(!await this.verify(scope,operation))throw Error('Existing fixture evidence invalid');return this.view(old);}
 // Ephemeral test key, never used for production or stored. Only public verification material persists.
 const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:2048,publicKeyEncoding:{type:'spki',format:'pem'},privateKeyEncoding:{type:'pkcs8',format:'pem'}});
 const bytes=Buffer.from(privateKey),keys:string[]=[],controller=new AbortController(),attemptId=randomUUID(),fence=randomUUID(),keyId='fixture-'+attemptId;
 const spec=operation.plan.spec;
 try{
 const supplied=await this.inputs.receipt(scope,operation);
 const receipt=await stageSignedOtaRelease({storage:this.storage(scope,keys),binding:async()=>({assetOrigin:'https://fixture.invalid',keyId,publicKey}),alive:async()=>alive(),secrets:{async use<T>(s:RuntimeScope,purpose:string,reference:string,signal:AbortSignal,consume:(v:Uint8Array)=>Promise<T>){if(artifactNamespace(s)!==namespace||purpose!=='mobile-signing'||reference!==spec.signingRef||signal.aborted||!await alive())throw Error('Fixture signing denied');return consume(bytes);}}},{scope,operation,attemptId,fence,createdAt:Date.now(),signal:controller.signal,receipt:supplied??{commit:String(spec.commit),platform:spec.platform as 'android'|'ios',runtimeVersion:String(spec.runtimeVersion),launchAsset:{key:'fixture-bundle',contentType:'application/javascript',data:Buffer.from('/* fixture only; not a mobile build */\n'+JSON.stringify({commit:spec.commit,runtime:spec.runtimeVersion}))},assets:[]}});
 const row:Signed={namespace,operationId:operation.id,body:receipt.body,signature:receipt.signature,keyId,publicKey,manifestSha256:receipt.manifestSha256,assetCount:receipt.assetCount,mode:'fixture',assetKeys:keys};
 await this.signed.insertOne(row,transactionOptions());return this.view(row);
 }finally{bytes.fill(0);}
 }
 private view(row:Signed){const {namespace:_n,assetKeys:_k,...rest}=row;return rest;}
 async evidence(scope:RuntimeScope,operationId:string){const row=await this.signed.findOne({namespace:artifactNamespace(scope),operationId},transactionOptions());if(!row)throw new HttpError(404,'ota_evidence_not_found');return this.view(row);}
 async download(scope:RuntimeScope,operationId:string,key:unknown){const ns=artifactNamespace(scope),manifest=await this.signed.findOne({namespace:ns,operationId:{$eq:operationId}},transactionOptions());if(!manifest||typeof key!=='string'||!manifest.assetKeys.includes(key))throw new HttpError(404,'ota_asset_not_found');const row=await this.storage(scope,[]).get(ns,key);if(!row)throw new HttpError(404,'ota_asset_not_found');return {key,base64:Buffer.from(row.data).toString('base64'),sha256:sha(row.data),mode:'fixture',productionDistribution:false};}
 async verify(scope:RuntimeScope,operation:RuntimeOperation){
 const namespace=artifactNamespace(scope),row=await this.signed.findOne({namespace,operationId:operation.id},transactionOptions());if(!row||row.manifestSha256!==sha(row.body)||!verifyOtaManifest(row.body,row.signature,row.publicKey))return false;
 try{const body=JSON.parse(row.body),s=operation.plan.spec;if(body.runtimeVersion!==s.runtimeVersion||body.metadata.channel!==s.channel||body.metadata.platform!==s.platform||row.assetKeys.length!==row.assetCount)return false;const assets=[body.launchAsset,...body.assets];if(assets.length!==row.assetCount)return false;for(const asset of assets){const key=new URL(asset.url).pathname.slice(1);if(!row.assetKeys.includes(key))return false;const value=await this.storage(scope,[]).get(namespace,key);if(!value||createHash('sha256').update(value.data).digest('base64url')!==asset.hash)return false;}return true;}catch{return false;}
 }
}
