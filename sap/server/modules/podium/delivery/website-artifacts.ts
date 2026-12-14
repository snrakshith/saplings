import {createHash} from 'node:crypto';
import type {Collection,Db} from 'mongodb';
import type {RuntimeScope,ArtifactManifest} from '../../../../shared/podium/delivery/index.ts';
import {jsonObject} from '../../../../shared/validation.ts';
import {HttpError} from '../../../app/errors.ts';
import {transactionOptions} from '../../../db/transaction.ts';
import {relativePath,artifactManifest} from './website-plan.ts';
type Stored=RuntimeScope&{operationId:string;path:string;data:string;bytes:number;sha256:string};
const sha=(x:Buffer)=>createHash('sha256').update(x).digest('hex');
export class WebsiteArtifacts{
 readonly rows:Collection<Stored>;
 constructor(db:Db){this.rows=db.collection<Stored>('sap_podium_website_artifacts');}
 async initialize(){await this.rows.createIndex({tenantId:1,projectId:1,environment:1,operationId:1,path:1},{unique:true});}
 async stage(scope:RuntimeScope,operationId:string,manifest:ArtifactManifest,raw:unknown){
 if(!transactionOptions().session)throw Error('Website staging requires transaction');
 if(!Array.isArray(raw)||raw.length!==manifest.files.length||raw.length>50)throw new HttpError(400,'invalid_website_artifacts');
 const entries:Stored[]=[];let total=0;
 for(const file of raw){if(!jsonObject(file)||typeof file.path!=='string'||typeof file.base64!=='string'||file.base64.length>174768)throw new HttpError(400,'invalid_website_artifact');let path;try{path=relativePath(file.path);}catch{throw new HttpError(400,'invalid_website_artifact');}const bytes=Buffer.from(file.base64,'base64');if(bytes.toString('base64')!==file.base64||bytes.length>131072||(total+=bytes.length)>1048576)throw new HttpError(400,'invalid_website_artifact');entries.push({...scope,operationId,path,data:file.base64,bytes:bytes.length,sha256:sha(bytes)});}
 let actual;try{actual=artifactManifest(entries.map(({path,bytes,sha256})=>({path,bytes,sha256})));}catch{throw new HttpError(400,'invalid_website_artifacts');}if(actual.digest!==manifest.digest)throw new HttpError(409,'website_manifest_mismatch');
 const filter={...scope,operationId};const old=await this.rows.countDocuments(filter,transactionOptions());if(old){if(!await this.verify(scope,operationId,manifest))throw new HttpError(409,'website_artifact_conflict');return {digest:actual.digest,fileCount:entries.length,replayed:true};}
 await this.rows.insertMany(entries,transactionOptions());if(!await this.verify(scope,operationId,manifest))throw new HttpError(409,'website_artifact_conflict');return {digest:actual.digest,fileCount:entries.length,replayed:false};
 }
 async verify(scope:RuntimeScope,operationId:string,manifest:ArtifactManifest){
 const rows=await this.rows.find({...scope,operationId},transactionOptions()).limit(51).toArray();if(rows.length!==manifest.files.length)return false;
 try{const files=rows.map(x=>{const bytes=Buffer.from(x.data,'base64');if(bytes.length!==x.bytes||sha(bytes)!==x.sha256)throw Error();return {path:x.path,bytes:x.bytes,sha256:x.sha256};});return artifactManifest(files).digest===manifest.digest;}catch{return false;}
 }
 async download(scope:RuntimeScope,operationId:string,raw:unknown){let path;try{path=relativePath(raw);}catch{throw new HttpError(400,'invalid_website_artifact');}const row=await this.rows.findOne({...scope,operationId,path:{$eq:path}},transactionOptions());if(!row||sha(Buffer.from(row.data,'base64'))!==row.sha256)throw new HttpError(404,'website_artifact_unavailable');return {path:row.path,base64:row.data,sha256:row.sha256,bytes:row.bytes,mode:'local-artifact'};}
 async evidence(scope:RuntimeScope,operationId:string,manifest:ArtifactManifest){const verified=await this.verify(scope,operationId,manifest);return {operationId,digest:manifest.digest,fileCount:manifest.files.length,verified,mode:'local-artifact',externalDeployment:false};}
}
