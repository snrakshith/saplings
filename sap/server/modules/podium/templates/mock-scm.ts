// Adapted from Podium's original SQLite mock SCM; all writes participate in the SAP Mongo transaction.
import {createHash} from 'node:crypto';
import type {Collection,Db} from 'mongodb';
import {transactionOptions} from '../../../db/transaction.ts';
import {HttpError} from '../../../app/errors.ts';
import {createSourceArchive} from './source-archive.ts';
import {parseGenerationFiles} from './generation-files.ts';
type Receipt={id:string;url:string;branch:'main'};
type Source={path:string;bytes:number;sha256:string};
type BlobRow={tenantId:string;repositoryId:string;commit:string;path:string;content:string;sha256:string;bytes:number};
type Row={tenantId:string;id:string;operation:string;destination:string;manifest:Source[]|null;commit:string|null;governed:boolean};
const hash=(value:string)=>createHash('sha256').update(value).digest('hex');
function manifest(files:unknown){return parseGenerationFiles({files}).sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0).map(f=>({path:f.path,bytes:Buffer.byteLength(f.content),sha256:hash(f.content)}));}
const receipt=(row:Row):Receipt=>({id:row.id,url:'https://mock.invalid/'+row.destination,branch:'main'});
export class MongoMockScm{
 readonly rows:Collection<Row>;readonly blobs:Collection<BlobRow>;
 constructor(db:Db){this.blobs=db.collection<BlobRow>('sap_podium_mock_scm_blobs');this.rows=db.collection<Row>('sap_podium_mock_scm');}
 async initialize(){await Promise.all([this.blobs.createIndex({tenantId:1,repositoryId:1,commit:1,path:1},{unique:true}),this.rows.createIndex({tenantId:1,operation:1},{unique:true}),this.rows.createIndex({tenantId:1,destination:1},{unique:true}),this.rows.createIndex({tenantId:1,id:1},{unique:true})]);}
 private async find(tenantId:string,destination:string,r:Receipt){const row=await this.rows.findOne({tenantId,destination,id:r.id},transactionOptions());if(!row||r.url!==receipt(row).url||r.branch!=='main')throw new HttpError(409,'mock_repository_conflict');return row;}
 async create(tenantId:string,operation:string,destination:string){
 if(!transactionOptions().session)throw Error('Mock SCM requires transaction');
 if(!/^[a-z0-9][a-z0-9-]{0,63}\/[a-z][a-z0-9-]{0,63}$/.test(destination))throw new HttpError(400,'invalid_mock_destination');
 const old=await this.rows.findOne({tenantId,operation:{$eq:operation}},transactionOptions());if(old){if(old.destination!==destination)throw new HttpError(409,'mock_repository_conflict');return receipt(old);}
 if(await this.rows.findOne({tenantId,destination},transactionOptions()))throw new HttpError(409,'mock_repository_conflict');
 const row:Row={tenantId,id:'mock-'+hash(JSON.stringify([tenantId,operation])).slice(0,32),operation,destination,manifest:null,commit:null,governed:false};
 await this.rows.insertOne(row,transactionOptions());return receipt(row);
 }
 async publish(tenantId:string,destination:string,r:Receipt,files:unknown){const row=await this.find(tenantId,destination,r),data=manifest(files),commit=hash(JSON.stringify([r.id,data])).slice(0,40);
 if(row.commit&&(row.commit!==commit||JSON.stringify(row.manifest)!==JSON.stringify(data)))throw new HttpError(409,'mock_source_conflict');
 const contents=parseGenerationFiles({files});
 if(!await this.blobs.countDocuments({tenantId,repositoryId:r.id,commit},transactionOptions()))await this.blobs.insertMany(contents.map(f=>({tenantId,repositoryId:r.id,commit,path:f.path,content:f.content,sha256:hash(f.content),bytes:Buffer.byteLength(f.content)})),transactionOptions());
 const saved=await this.rows.updateOne({tenantId,id:r.id,commit:row.commit},{$set:{manifest:data,commit}},transactionOptions());if(!saved.matchedCount)throw new HttpError(409,'mock_source_conflict');return commit;}
 async verify(tenantId:string,destination:string,r:Receipt,commit:string,files:unknown){const row=await this.find(tenantId,destination,r);if(row.commit!==commit||JSON.stringify(row.manifest)!==JSON.stringify(manifest(files))||JSON.stringify(await this.verifiedManifest(tenantId,r.id,commit))!==JSON.stringify(row.manifest))throw new HttpError(409,'mock_source_conflict');}
 async verifiedManifest(tenantId:string,repositoryId:string,commit:string){const rows=await this.blobs.find({tenantId,repositoryId:{$eq:repositoryId},commit:{$eq:commit}},transactionOptions()).sort({path:1}).limit(1001).toArray();if(rows.some(x=>x.sha256!==hash(x.content)||x.bytes!==Buffer.byteLength(x.content)))throw new HttpError(409,'mock_source_conflict');return rows.map(({path,bytes,sha256})=>({path,bytes,sha256}));}
 async inspect(tenantId:string,operation:string){const row=await this.rows.findOne({tenantId,operation:{$eq:operation}},transactionOptions());if(!row?.commit||!row.governed)throw new HttpError(404,'mock_repository_unavailable');const files=await this.verifiedManifest(tenantId,row.id,row.commit);if(JSON.stringify(files)!==JSON.stringify(row.manifest))throw new HttpError(409,'mock_source_conflict');return {repository:receipt(row),commit:row.commit,files,mode:'mock',verified:true};}
 async archive(tenantId:string,operation:string){const info=await this.inspect(tenantId,operation);const blobs=await this.blobs.find({tenantId,repositoryId:info.repository.id,commit:info.commit},transactionOptions()).sort({path:1}).limit(1001).toArray();if(blobs.length!==info.files.length||blobs.length>1000)throw new HttpError(409,'mock_source_conflict');const {archive,sha256}=createSourceArchive({files:blobs.map(x=>({path:x.path,content:x.content}))});return {repository:info.repository,commit:info.commit,sha256,archiveBase64:archive.toString('base64'),files:info.files.length,mode:'mock'};}
 async source(tenantId:string,operation:string,path:unknown){if(typeof path!=='string'||path.length>240)throw new HttpError(400,'invalid_source_path');const info=await this.inspect(tenantId,operation);if(!info.files.some(x=>x.path===path))throw new HttpError(404,'source_file_not_found');const row=await this.blobs.findOne({tenantId,repositoryId:info.repository.id,commit:info.commit,path:{$eq:path}},transactionOptions());if(!row||hash(row.content)!==row.sha256)throw new HttpError(409,'mock_source_conflict');return {path:row.path,content:row.content,sha256:row.sha256,mode:'mock'};}
 async govern(tenantId:string,destination:string,r:Receipt){const row=await this.find(tenantId,destination,r);if(!row.commit)throw new HttpError(409,'mock_source_missing');await this.rows.updateOne({tenantId,id:r.id},{$set:{governed:true}},transactionOptions());}
 async evidence(tenantId:string,destination:string,r:Receipt,commit:string){const row=await this.find(tenantId,destination,r);if(row.commit!==commit||!row.governed)throw new HttpError(409,'mock_policy_unverified');return {mode:'mock',status:'simulated',commit,governed:true,fileCount:row.manifest?.length??0};}
}
