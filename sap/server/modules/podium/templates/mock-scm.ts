// Adapted from Podium's original SQLite mock SCM; all writes participate in the SAP Mongo transaction.
import {createHash} from 'node:crypto';
import type {Collection,Db} from 'mongodb';
import {transactionOptions} from '../../../db/transaction.ts';
import {HttpError} from '../../../app/errors.ts';
import {parseGenerationFiles} from './generation-files.ts';
type Receipt={id:string;url:string;branch:'main'};
type Source={path:string;bytes:number;sha256:string};
type Row={tenantId:string;id:string;operation:string;destination:string;manifest:Source[]|null;commit:string|null;governed:boolean};
const hash=(value:string)=>createHash('sha256').update(value).digest('hex');
function manifest(files:unknown){return parseGenerationFiles({files}).sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0).map(f=>({path:f.path,bytes:Buffer.byteLength(f.content),sha256:hash(f.content)}));}
const receipt=(row:Row):Receipt=>({id:row.id,url:'https://mock.invalid/'+row.destination,branch:'main'});
export class MongoMockScm{
 readonly rows:Collection<Row>;
 constructor(db:Db){this.rows=db.collection<Row>('sap_podium_mock_scm');}
 async initialize(){await Promise.all([this.rows.createIndex({tenantId:1,operation:1},{unique:true}),this.rows.createIndex({tenantId:1,destination:1},{unique:true}),this.rows.createIndex({tenantId:1,id:1},{unique:true})]);}
 private async find(tenantId:string,destination:string,r:Receipt){const row=await this.rows.findOne({tenantId,destination,id:r.id},transactionOptions());if(!row||r.url!==receipt(row).url||r.branch!=='main')throw new HttpError(409,'mock_repository_conflict');return row;}
 async create(tenantId:string,operation:string,destination:string){
 if(!transactionOptions().session)throw Error('Mock SCM requires transaction');
 if(!/^[a-z0-9][a-z0-9-]{0,63}\/[a-z][a-z0-9-]{0,63}$/.test(destination))throw new HttpError(400,'invalid_mock_destination');
 const old=await this.rows.findOne({tenantId,operation},transactionOptions());if(old){if(old.destination!==destination)throw new HttpError(409,'mock_repository_conflict');return receipt(old);}
 if(await this.rows.findOne({tenantId,destination},transactionOptions()))throw new HttpError(409,'mock_repository_conflict');
 const row:Row={tenantId,id:'mock-'+hash(JSON.stringify([tenantId,operation])).slice(0,32),operation,destination,manifest:null,commit:null,governed:false};
 await this.rows.insertOne(row,transactionOptions());return receipt(row);
 }
 async publish(tenantId:string,destination:string,r:Receipt,files:unknown){const row=await this.find(tenantId,destination,r),data=manifest(files),commit=hash(JSON.stringify([r.id,data])).slice(0,40);
 if(row.commit&&(row.commit!==commit||JSON.stringify(row.manifest)!==JSON.stringify(data)))throw new HttpError(409,'mock_source_conflict');
 const saved=await this.rows.updateOne({tenantId,id:r.id,commit:row.commit},{$set:{manifest:data,commit}},transactionOptions());if(!saved.matchedCount)throw new HttpError(409,'mock_source_conflict');return commit;}
 async verify(tenantId:string,destination:string,r:Receipt,commit:string,files:unknown){const row=await this.find(tenantId,destination,r);if(row.commit!==commit||JSON.stringify(row.manifest)!==JSON.stringify(manifest(files)))throw new HttpError(409,'mock_source_conflict');}
 async govern(tenantId:string,destination:string,r:Receipt){const row=await this.find(tenantId,destination,r);if(!row.commit)throw new HttpError(409,'mock_source_missing');await this.rows.updateOne({tenantId,id:r.id},{$set:{governed:true}},transactionOptions());}
 async evidence(tenantId:string,destination:string,r:Receipt,commit:string){const row=await this.find(tenantId,destination,r);if(row.commit!==commit||!row.governed)throw new HttpError(409,'mock_policy_unverified');return {mode:'mock',status:'simulated',commit,governed:true,fileCount:row.manifest?.length??0};}
}
