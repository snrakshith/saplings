import {randomUUID} from 'node:crypto';
import type {Db,Collection} from 'mongodb';
import type {Environment} from '../../../shared/contracts.ts';
import type {Principal} from '../../../shared/identity.ts';
import {digestToken,issueToken} from '../../identity/credentials.ts';
import {transactionOptions} from '../../db/transaction.ts';
import {HttpError} from '../../app/errors.ts';
interface Key {id:string;tenantId:string;name:string;environment:Environment;projectId?:string;digest:string;expiresAt:Date;createdAt:Date}
const view=({id,name,environment,projectId,expiresAt,createdAt}:Key)=>({id,name,environment,...(projectId&&projectId!=='default'?{projectId}:{}),expiresAt,createdAt});
export class SdkKeys {
 readonly keys:Collection<Key>;
 constructor(db:Db){this.keys=db.collection<Key>('sap_siza_sdk_keys');}
 async initialize(){await Promise.all([this.keys.createIndex({digest:1},{unique:true}),this.keys.createIndex({tenantId:1,id:1},{unique:true}),this.keys.createIndex({expiresAt:1},{expireAfterSeconds:0})]);}
 async issue(actor:Principal,name:string,environment:Environment,days:number,projectId='default'){
  if(!['owner','admin'].includes(actor.role))throw new HttpError(403,'forbidden');
  if(await this.keys.countDocuments({tenantId:actor.tenantId,expiresAt:{$gt:new Date()}},transactionOptions())>=20)throw new HttpError(409,'key_limit');
  const token=issueToken();const key:Key={tenantId:actor.tenantId,id:randomUUID(),name,environment,projectId,digest:await digestToken(token),createdAt:new Date(),expiresAt:new Date(Date.now()+days*86400000)};
  await this.keys.insertOne(key,transactionOptions());return {...view(key),token};
 }
 async list(actor:Principal){return (await this.keys.find({tenantId:actor.tenantId,expiresAt:{$gt:new Date()}},transactionOptions()).limit(20).toArray()).map(view);}
 async revoke(actor:Principal,id:string){const result=await this.keys.deleteOne({tenantId:actor.tenantId,id:{$eq:id}},transactionOptions());if(!result.deletedCount)throw new HttpError(404,'key_not_found');return {revoked:true};}
 async resolve(token:string){const row=await this.keys.findOne({digest:await digestToken(token),expiresAt:{$gt:new Date()}},transactionOptions());return row?{tenantId:row.tenantId,environment:row.environment,...(row.projectId&&row.projectId!=='default'?{projectId:row.projectId}:{})}:null;}
}
