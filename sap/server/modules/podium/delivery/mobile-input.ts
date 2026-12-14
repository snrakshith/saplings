import type {RuntimeScope,RuntimeOperation} from '../../../../shared/podium/delivery/index.ts';
import type {Collection,Db} from 'mongodb';
import type {OtaAsset} from './ota-manifest.ts';
import {createHash} from 'node:crypto';
import {jsonObject} from '../../../../shared/validation.ts';
import {HttpError} from '../../../app/errors.ts';
import {transactionOptions} from '../../../db/transaction.ts';

type Asset={key:string;contentType:string;fileExtension?:string;base64:string;sha256:string};
type Export=RuntimeScope&{operationId:string;commit:string;platform:string;runtimeVersion:string;launch:Asset;assets:Asset[];digest:string};
const hash=(value:Buffer|string)=>createHash('sha256').update(value).digest('hex');
function parseAsset(raw:unknown,launch:boolean):Asset{
 if(!jsonObject(raw)||typeof raw.key!=='string'||! /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(raw.key)||typeof raw.contentType!=='string'||! /^[a-z0-9][a-z0-9.+-]{0,63}\/[a-z0-9][a-z0-9.+-]{0,63}$/.test(raw.contentType)||typeof raw.base64!=='string'||!raw.base64.length||raw.base64.length>174768||typeof raw.sha256!=='string'||! /^[a-f0-9]{64}$/.test(raw.sha256)||raw.fileExtension!==undefined&&(typeof raw.fileExtension!=='string'||! /^\.[A-Za-z0-9]{1,12}$/.test(raw.fileExtension)))throw new HttpError(400,'invalid_mobile_export');
 if(launch&&!['application/javascript','application/octet-stream'].includes(raw.contentType))throw new HttpError(400,'invalid_mobile_launch_asset');
 const bytes=Buffer.from(raw.base64,'base64');if(!bytes.length||bytes.length>131072||bytes.toString('base64')!==raw.base64||hash(bytes)!==raw.sha256)throw new HttpError(409,'mobile_asset_digest_conflict');
 return {key:raw.key,contentType:raw.contentType,base64:raw.base64,sha256:raw.sha256,...(typeof raw.fileExtension==='string'?{fileExtension:raw.fileExtension}:{})};
}
const digestOf=(launch:Asset,assets:Asset[])=>hash(JSON.stringify([launch,...assets].map(({base64:_b,...a})=>a)));
export class MobileInputs{
 readonly rows:Collection<Export>;
 constructor(db:Db){this.rows=db.collection<Export>('sap_podium_mobile_exports');}
 async initialize(){await this.rows.createIndex({tenantId:1,projectId:1,environment:1,operationId:1},{unique:true});}
 async stage(scope:RuntimeScope,operation:RuntimeOperation,raw:unknown){
 if(!transactionOptions().session||operation.status!=='proposed'||operation.plan.kind!=='mobile'||operation.plan.spec.releaseKind!=='ota')throw new HttpError(409,'mobile_export_staging_denied');
 if(!jsonObject(raw)||!Array.isArray(raw.assets)||raw.assets.length>20)throw new HttpError(400,'invalid_mobile_export');
 const launch=parseAsset(raw.launch,true),assets=raw.assets.map(x=>parseAsset(x,false));if(new Set([launch,...assets].map(x=>x.key)).size!==assets.length+1||[launch,...assets].reduce((n,x)=>n+Buffer.byteLength(x.base64,'base64'),0)>1048576)throw new HttpError(400,'invalid_mobile_export');
 const digest=digestOf(launch,assets),filter={...scope,operationId:operation.id},old=await this.rows.findOne(filter,transactionOptions());if(old){if(old.digest!==digest)throw new HttpError(409,'mobile_export_immutable');return {digest,assetCount:assets.length+1,replayed:true};}
 const s=operation.plan.spec;await this.rows.insertOne({...filter,commit:String(s.commit),platform:String(s.platform),runtimeVersion:String(s.runtimeVersion),launch,assets,digest},transactionOptions());return {digest,assetCount:assets.length+1,replayed:false};
 }
 async receipt(scope:RuntimeScope,operation:RuntimeOperation){
 const row=await this.rows.findOne({...scope,operationId:operation.id},transactionOptions());if(!row)return null;const s=operation.plan.spec;
 if(row.commit!==s.commit||row.platform!==s.platform||row.runtimeVersion!==s.runtimeVersion||row.digest!==digestOf(row.launch,row.assets))throw new HttpError(409,'mobile_export_integrity_conflict');
 const toAsset=(a:Asset):OtaAsset=>{const data=Buffer.from(a.base64,'base64');if(hash(data)!==a.sha256)throw new HttpError(409,'mobile_asset_digest_conflict');return {key:a.key,contentType:a.contentType,data,...(a.fileExtension?{fileExtension:a.fileExtension}:{})};};
 return {commit:row.commit,platform:row.platform as 'android'|'ios',runtimeVersion:row.runtimeVersion,launchAsset:toAsset(row.launch),assets:row.assets.map(toAsset)};
 }
}
