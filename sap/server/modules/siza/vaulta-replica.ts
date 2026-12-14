import type {Db,Collection} from 'mongodb';
import {transactionOptions} from '../../db/transaction.ts';
import {HttpError} from '../../app/errors.ts';
import type {Principal} from '../../../shared/identity.ts';
import type {VaultaObject,VaultaObjectStore} from './vaulta-objects.ts';
import {createHash} from 'node:crypto';
import {fixtureProviderReceipt} from '../../app/provider-receipt.ts';
type Job={tenantId:string;id:string;operation:'put'|'delete';generation:number;state:'pending'|'done'|'dead';attempts:number;availableAt:Date;updatedAt:Date};
type Remote=VaultaObject & {key:string;generation:number;bindingSha256?:string};
export class VaultaReplica{
 readonly jobs:Collection<Job>;readonly remote:Collection<Remote>;
 constructor(db:Db){this.jobs=db.collection('sap_vaulta_replica_jobs');this.remote=db.collection('sap_vaulta_mock_s3');}
 async initialize(){await Promise.all([this.jobs.createIndex({tenantId:1,id:1},{unique:true}),this.jobs.createIndex({tenantId:1,state:1,availableAt:1}),this.remote.createIndex({tenantId:1,id:1},{unique:true})]);}
 async stage(tenantId:string,id:string,operation:Job['operation']){if(!transactionOptions().session)throw new HttpError(409,'replica_transaction_required');const now=new Date();await this.jobs.updateOne({tenantId,id},{$set:{operation,state:'pending',attempts:0,availableAt:now,updatedAt:now},$inc:{generation:1},$setOnInsert:{tenantId,id}},{...transactionOptions(),upsert:true});}
 private admin(actor:Principal){if(!['owner','admin'].includes(actor.role))throw new HttpError(403,'forbidden');}
 async status(actor:Principal){this.admin(actor);const items=await this.jobs.find({tenantId:actor.tenantId},{projection:{tenantId:0,_id:0}}).sort({updatedAt:-1,id:1}).limit(100).toArray();return {provider:'mock-s3',pending:await this.jobs.countDocuments({tenantId:actor.tenantId,state:'pending'}),dead:await this.jobs.countDocuments({tenantId:actor.tenantId,state:'dead'}),items};}
 async process(actor:Principal,objects:VaultaObjectStore,fail=false,now=new Date()){
  this.admin(actor);if(!transactionOptions().session)throw new HttpError(409,'replica_transaction_required');const job=await this.jobs.findOne({tenantId:actor.tenantId,state:'pending',availableAt:{$lte:now}},{...transactionOptions(),sort:{availableAt:1,id:1}});
  if(!job)return {processed:false,provider:'mock-s3'};
  const attempts=job.attempts+1,state=fail?(attempts>=8?'dead':'pending'):'done';
  if(!fail){const filter={tenantId:actor.tenantId,id:job.id};if(job.operation==='delete')await this.remote.deleteOne(filter,transactionOptions());else{const object=await objects.read(actor.tenantId,job.id);const bytes=Buffer.from(object.base64,'base64');if(createHash('sha256').update(bytes).digest('hex')!==object.sha256)throw new HttpError(409,'replica_digest_conflict');await this.remote.replaceOne(filter,{...object,key:'tenants/'+encodeURIComponent(actor.tenantId)+'/objects/'+job.id,generation:job.generation,bindingSha256:fixtureProviderReceipt({tenantId:actor.tenantId,scope:'vaulta',operationId:job.id,providerId:'mock-s3',providerRevision:job.generation,payloadSha256:object.sha256}).bindingSha256},{...transactionOptions(),upsert:true});}}
  const result=await this.jobs.updateOne({tenantId:actor.tenantId,id:job.id,generation:job.generation,state:'pending'},{$set:{state,attempts,availableAt:new Date(now.getTime()+Math.min(3600000,1000*2**attempts)),updatedAt:now}},transactionOptions());if(!result.modifiedCount)throw new HttpError(409,'replica_generation_conflict');
  return {processed:true,id:job.id,state,operation:job.operation,attempts,provider:'mock-s3'};
 }
 async retry(actor:Principal,id:string){this.admin(actor);if(!transactionOptions().session)throw new HttpError(409,'replica_transaction_required');if(!(await this.jobs.updateOne({tenantId:actor.tenantId,id,state:'dead'},{$set:{state:'pending',attempts:0,availableAt:new Date()}},transactionOptions())).modifiedCount)throw new HttpError(404,'dead_replica_not_found');return {queued:true};}
 async verify(actor:Principal,objects:VaultaObjectStore,id:string){this.admin(actor);const primary=await objects.read(actor.tenantId,id),remote=await this.remote.findOne({tenantId:actor.tenantId,id:{$eq:id}});const bindingVerified=!!remote&&remote.bindingSha256===fixtureProviderReceipt({tenantId:actor.tenantId,scope:'vaulta',operationId:id,providerId:'mock-s3',providerRevision:remote.generation,payloadSha256:primary.sha256}).bindingSha256;return {provider:'mock-s3',id,bindingVerified,providerVerified:false,replicated:!!remote&&primary.sha256===remote.sha256&&primary.size===remote.size&&createHash('sha256').update(Buffer.from(remote.base64,'base64')).digest('hex')===primary.sha256};}
}
