import {createHash,randomUUID} from 'node:crypto';
import type {Collection,Db} from 'mongodb';
import type {RuntimeScope} from '../../../../shared/podium/delivery/index.ts';
import type {Principal} from '../../../../shared/identity.ts';
import {jsonObject,validName} from '../../../../shared/validation.ts';
import {transactionOptions} from '../../../db/transaction.ts';
import {HttpError} from '../../../app/errors.ts';
import {domainOf,contentTypes} from './storage-rules.ts';
type ObjectRow=RuntimeScope&{key:string;domain:string;version:string;sha256:string;bytes:number;contentType:string;data:string;owner:string;createdAt:number};
type Reservation=RuntimeScope&{id:string;key:string;domain:string;bytes:number;contentType:string;sha256:string;actor:string;expiresAt:Date};
type Deletion=RuntimeScope&{id:string;key:string;version:string;requester:string;state:'proposed'|'deleted'|'cancelled';reviewer?:string;createdAt:number};
type Fence=RuntimeScope&{revision:number};
const sha=(b:Buffer)=>createHash('sha256').update(b).digest('hex');
const objectView=({data:_data,tenantId:_tenant,...row}:ObjectRow)=>row;
export class GovernanceStorage{
 readonly objects:Collection<ObjectRow>;readonly reservations:Collection<Reservation>;readonly deletions:Collection<Deletion>;readonly fences:Collection<Fence>;
 constructor(db:Db){this.objects=db.collection<ObjectRow>('sap_podium_objects');this.reservations=db.collection<Reservation>('sap_podium_object_reservations');this.deletions=db.collection<Deletion>('sap_podium_object_deletions');this.fences=db.collection<Fence>('sap_podium_object_fences');}
 async initialize(){await Promise.all([this.objects.createIndex({tenantId:1,projectId:1,environment:1,key:1},{unique:true}),this.reservations.createIndex({tenantId:1,projectId:1,environment:1,id:1},{unique:true}),this.reservations.createIndex({expiresAt:1},{expireAfterSeconds:0}),this.deletions.createIndex({tenantId:1,projectId:1,environment:1,id:1},{unique:true}),this.fences.createIndex({tenantId:1,projectId:1,environment:1},{unique:true})]);}
 async fence(scope:RuntimeScope){if(!transactionOptions().session)throw Error('Storage mutation requires transaction');await this.fences.updateOne(scope,{$inc:{revision:1},$setOnInsert:scope},{...transactionOptions(),upsert:true});}
 async list(scope:RuntimeScope){const items=await this.objects.find(scope,{projection:{data:0,_id:0,tenantId:0},...transactionOptions()}).sort({key:1}).limit(200).toArray();const pending=await this.reservations.find({...scope,expiresAt:{$gt:new Date()}},{projection:{_id:0,tenantId:0},...transactionOptions()}).limit(200).toArray();return {items,pending,deletions:await this.deletions.find(scope,{projection:{_id:0,tenantId:0},...transactionOptions()}).sort({createdAt:-1}).limit(200).toArray(),usage:{bytes:items.reduce((n,x)=>n+x.bytes,0),reserved:pending.reduce((n,x)=>n+x.bytes,0),limitBytes:16*1024*1024,limitCount:200},mode:'mongo-local'};}
 async reserve(scope:RuntimeScope,actor:Principal,raw:unknown){
 if(!jsonObject(raw)||typeof raw.key!=='string'||typeof raw.bytes!=='number'||!Number.isSafeInteger(raw.bytes)||raw.bytes<1||raw.bytes>131072||typeof raw.contentType!=='string'||!contentTypes.has(raw.contentType)||typeof raw.sha256!=='string'||!/^[a-f0-9]{64}$/.test(raw.sha256))throw new HttpError(400,'invalid_storage_reservation');
 const domain=domainOf(raw.key);if(raw.key.startsWith('documents/legacy/'))throw new HttpError(400,'reserved_storage_key');
 await this.fence(scope);const state=await this.list(scope);if(state.items.length+state.pending.length>=200||state.usage.bytes+state.usage.reserved+raw.bytes>state.usage.limitBytes)throw new HttpError(409,'storage_quota_exceeded');
 if(state.items.some(x=>x.key===raw.key)||state.pending.some(x=>x.key===raw.key))throw new HttpError(409,'storage_key_exists');
 const row:Reservation={...scope,id:randomUUID(),key:raw.key,domain,bytes:raw.bytes,contentType:raw.contentType,sha256:raw.sha256,actor:actor.userId,expiresAt:new Date(Date.now()+15*60000)};await this.reservations.insertOne(row,transactionOptions());return {id:row.id,expiresAt:row.expiresAt};
 }
 async upload(scope:RuntimeScope,actor:Principal,raw:unknown){
 if(!jsonObject(raw)||!validName(raw.id)||typeof raw.data!=='string'||raw.data.length>174768)throw new HttpError(400,'invalid_storage_upload');
 const bytes=Buffer.from(raw.data,'base64');if(bytes.toString('base64')!==raw.data)throw new HttpError(400,'invalid_storage_upload');
 await this.fence(scope);const filter={...scope,id:{$eq:raw.id},actor:actor.userId,expiresAt:{$gt:new Date()}},r=await this.reservations.findOne(filter,transactionOptions());if(!r||bytes.length!==r.bytes||sha(bytes)!==r.sha256)throw new HttpError(409,'storage_reservation_mismatch');
 const row:ObjectRow={...scope,key:r.key,domain:r.domain,version:randomUUID(),sha256:r.sha256,bytes:r.bytes,contentType:r.contentType,data:raw.data,owner:actor.userId,createdAt:Date.now()};await this.objects.insertOne(row,transactionOptions());await this.reservations.deleteOne(filter,transactionOptions());return objectView(row);
 }
 async download(scope:RuntimeScope,key:string){domainOf(key);const row=await this.objects.findOne({...scope,key:{$eq:key}},transactionOptions());if(!row||sha(Buffer.from(row.data,'base64'))!==row.sha256)throw new HttpError(404,'storage_object_unavailable');return {key:row.key,version:row.version,contentType:row.contentType,sha256:row.sha256,data:row.data};}
 async proposeDelete(scope:RuntimeScope,actor:Principal,raw:unknown){
 if(!jsonObject(raw)||typeof raw.key!=='string'||!validName(raw.version))throw new HttpError(400,'invalid_storage_deletion');domainOf(raw.key);await this.fence(scope);
 const row=await this.objects.findOne({...scope,key:{$eq:raw.key},version:{$eq:raw.version}},transactionOptions());if(!row)throw new HttpError(409,'storage_version_conflict');
 if(await this.deletions.countDocuments(scope,transactionOptions())>=200)throw new HttpError(409,'storage_deletion_limit');
 const d:Deletion={...scope,id:randomUUID(),key:row.key,version:row.version,requester:actor.userId,state:'proposed',createdAt:Date.now()};await this.deletions.insertOne(d,transactionOptions());return {id:d.id,state:d.state};
 }
 async decideDelete(scope:RuntimeScope,actor:Principal,id:string,approve:boolean){
 await this.fence(scope);const filter={...scope,id:{$eq:id},state:'proposed' as const},d=await this.deletions.findOne(filter,transactionOptions());if(!d||approve&&d.requester===actor.userId)throw new HttpError(409,'storage_independent_review_required');
 if(approve){const r=await this.objects.deleteOne({...scope,key:d.key,version:d.version},transactionOptions());if(!r.deletedCount)throw new HttpError(409,'storage_version_conflict');}
 const state=approve?'deleted':'cancelled';await this.deletions.updateOne(filter,{$set:{state,reviewer:actor.userId}},transactionOptions());return {id,state};
 }
}
