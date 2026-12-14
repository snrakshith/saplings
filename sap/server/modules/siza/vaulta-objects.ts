import {createHash} from 'node:crypto';
import type {Collection,Db} from 'mongodb';
import {transactionOptions} from '../../db/transaction.ts';
import {HttpError} from '../../app/errors.ts';

export type VaultaObject={tenantId:string;id:string;size:number;sha256:string;base64:string};
export interface VaultaObjectStore{
 initialize():Promise<void>;
 put(tenantId:string,id:string,base64:string):Promise<{size:number;sha256:string}>;
 read(tenantId:string,id:string):Promise<VaultaObject>;
 remove(tenantId:string,ids:string[]):Promise<void>;
}
/** Transactional local provider. External S3 implementations must use a staged outbox protocol instead of assuming Mongo atomicity. */
export class MongoVaultaObjects implements VaultaObjectStore{
 readonly rows:Collection<VaultaObject>;
 constructor(db:Db){this.rows=db.collection<VaultaObject>('sap_vaulta_objects');}
 async initialize(){await this.rows.createIndex({tenantId:1,id:1},{unique:true});}
 async put(tenantId:string,id:string,base64:string){
  if(!transactionOptions().session)throw new HttpError(409,'object_transaction_required');
  const bytes=Buffer.from(base64,'base64');if(bytes.length>8*1024*1024||bytes.toString('base64')!==base64)throw new HttpError(400,'invalid_object_bytes');
  const size=bytes.length,sha256=createHash('sha256').update(bytes).digest('hex');
  await this.rows.insertOne({tenantId,id,size,sha256,base64},transactionOptions());return {size,sha256};
 }
 async read(tenantId:string,id:string){
  const row=await this.rows.findOne({tenantId:{$eq:tenantId},id:{$eq:id}},transactionOptions());if(!row)throw new HttpError(409,'file_content_missing');
  const bytes=Buffer.from(row.base64,'base64');
  if(bytes.length!==row.size||bytes.toString('base64')!==row.base64||createHash('sha256').update(bytes).digest('hex')!==row.sha256)throw new HttpError(409,'file_integrity_conflict');
  return row;
 }
 async remove(tenantId:string,ids:string[]){
  if(!transactionOptions().session)throw new HttpError(409,'object_transaction_required');
  await this.rows.deleteMany({tenantId:{$eq:tenantId},id:{$in:ids}},transactionOptions());
 }
}
