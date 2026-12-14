import {createHash,randomUUID} from 'node:crypto';
import type {Collection,Db} from 'mongodb';
import type {RuntimeScope} from '../../../../shared/podium/delivery/index.ts';
import type {Principal} from '../../../../shared/identity.ts';
import {transactionOptions} from '../../../db/transaction.ts';
import {HttpError} from '../../../app/errors.ts';
type Observation=RuntimeScope&{id:string;kind:'inventory'|'cost';digest:string;value:unknown;createdAt:number;actorId:string};
const hash=(x:unknown)=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
export class DeliveryObservations{
 readonly rows:Collection<Observation>;
 constructor(db:Db){this.rows=db.collection('sap_podium_delivery_observations');}
 async initialize(){await this.rows.createIndex({tenantId:1,projectId:1,environment:1,id:1},{unique:true});}
 async save(scope:RuntimeScope,actor:Principal,kind:Observation['kind'],value:unknown){if(!transactionOptions().session)throw new HttpError(409,'observation_transaction_required');if(JSON.stringify(value).length>524288)throw new HttpError(400,'observation_size_limit');if(await this.rows.countDocuments(scope,transactionOptions())>=100)throw new HttpError(409,'observation_limit');const row:Observation={...scope,id:randomUUID(),kind,digest:hash(value),value,createdAt:Date.now(),actorId:actor.userId};await this.rows.insertOne(row,transactionOptions());return {id:row.id,kind,digest:row.digest,createdAt:row.createdAt,mode:'fixture',providerVerified:false};}
 async list(scope:RuntimeScope){return this.rows.find(scope,{projection:{_id:0,tenantId:0,value:0}}).sort({createdAt:-1,id:1}).limit(100).toArray();}
 async read(scope:RuntimeScope,id:string){const row=await this.rows.findOne({...scope,id:{$eq:id}},transactionOptions());if(!row)throw new HttpError(404,'observation_not_found');if(hash(row.value)!==row.digest)throw new HttpError(409,'observation_integrity_conflict');return {id:row.id,kind:row.kind,value:row.value,digest:row.digest,createdAt:row.createdAt,mode:'fixture',providerVerified:false};}
}
