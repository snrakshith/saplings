import {randomUUID} from 'node:crypto';
import type {Collection,Db} from 'mongodb';
import type {JsonObject} from '../../../shared/contracts.ts';
import {HttpError} from '../../app/errors.ts';
import {jsonObject} from '../../../shared/validation.ts';
import {transactionOptions} from '../../db/transaction.ts';
export type ProductInput={name:string;description:string;priceMinor:number;currency:string;metadata:JsonObject};
type Product=ProductInput&{id:string;active:boolean;createdAt:string;revision?:number;updatedAt?:string};
type Stored=Product&{tenantId:string};
// Port of the original product contract, with a currency format and bounded minor-unit amount.
export function productInput(raw:unknown):ProductInput|null{
 if(!jsonObject(raw)||typeof raw.name!=='string'||!raw.name.trim()||raw.name.length>200||(raw.description!==undefined&&(typeof raw.description!=='string'||raw.description.length>3000))||typeof raw.priceMinor!=='number'||!Number.isSafeInteger(raw.priceMinor)||raw.priceMinor<0||raw.priceMinor>2147483647||typeof raw.currency!=='string'||!/^[a-zA-Z]{3}$/.test(raw.currency)||(raw.metadata!==undefined&&!jsonObject(raw.metadata)))return null;
 return {name:raw.name.trim(),description:typeof raw.description==='string'?raw.description:'',priceMinor:raw.priceMinor,currency:raw.currency.toUpperCase(),metadata:jsonObject(raw.metadata)?raw.metadata:{}};
}
const view=({id,name,description,priceMinor,currency,metadata,active,createdAt,revision,updatedAt}:Stored):Product=>({id,name,description,priceMinor,currency,metadata,active,createdAt,revision:revision??1,updatedAt:updatedAt??createdAt});
export class KuberaProducts{
 readonly rows:Collection<Stored>;readonly revisions:Collection<Stored&{recordedAt:string}>;
 constructor(db:Db){this.rows=db.collection<Stored>('sap_kubera_products');this.revisions=db.collection('sap_kubera_product_revisions');}
 async initialize(){await Promise.all([this.rows.createIndex({tenantId:1,id:1},{unique:true}),this.rows.createIndex({tenantId:1,createdAt:-1,id:1}),this.revisions.createIndex({tenantId:1,id:1,revision:1},{unique:true})]);}
 async list(tenantId:string){return (await this.rows.find({tenantId},transactionOptions()).sort({createdAt:-1,id:1}).limit(100).toArray()).map(view);}
 async create(tenantId:string,input:ProductInput){const row:Stored={tenantId,...input,id:randomUUID(),active:true,createdAt:new Date().toISOString(),revision:1};await this.rows.insertOne(row,transactionOptions());if(transactionOptions().session)await this.remember(row);return view(row);}
 async remember(row:Stored){const {_id,...value}=row as Stored&{_id?:unknown};const revision=value.revision??1;await this.revisions.updateOne({tenantId:value.tenantId,id:value.id,revision},{$setOnInsert:{...value,revision,recordedAt:new Date().toISOString()}},{...transactionOptions(),upsert:true});}
 async history(tenantId:string,id:string){const rows=await this.revisions.find({tenantId,id:{$eq:id}},transactionOptions()).sort({revision:-1}).limit(100).toArray();return rows.map(view);}
 async update(tenantId:string,id:string,input:ProductInput,active:boolean,expected:number){
 if(!transactionOptions().session)throw Error('Product mutations require transaction');
 const filter={tenantId,id:{$eq:id}},old=await this.rows.findOne(filter,transactionOptions());if(!old)throw new HttpError(404,'product_not_found');if((old.revision??1)!==expected)throw new HttpError(409,'product_revision_conflict');
 await this.remember(old);const row:Stored={tenantId,id,...input,active,createdAt:old.createdAt,revision:expected+1,updatedAt:new Date().toISOString()};const match=old.revision===undefined?{revision:{$exists:false}}:{revision:expected};if(!(await this.rows.replaceOne({...filter,...match},row,transactionOptions())).modifiedCount)throw new HttpError(409,'product_revision_conflict');await this.remember(row);return view(row);
 }
}
