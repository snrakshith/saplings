import {randomUUID} from 'node:crypto';
import type {Collection,Db} from 'mongodb';
import type {JsonObject} from '../../../shared/contracts.ts';
import {jsonObject} from '../../../shared/validation.ts';
import {transactionOptions} from '../../db/transaction.ts';
export type ProductInput={name:string;description:string;priceMinor:number;currency:string;metadata:JsonObject};
type Product=ProductInput&{id:string;active:boolean;createdAt:string};
type Stored=Product&{tenantId:string};
// Port of the original product contract, with a currency format and bounded minor-unit amount.
export function productInput(raw:unknown):ProductInput|null{
 if(!jsonObject(raw)||typeof raw.name!=='string'||!raw.name.trim()||raw.name.length>200||(raw.description!==undefined&&(typeof raw.description!=='string'||raw.description.length>3000))||typeof raw.priceMinor!=='number'||!Number.isSafeInteger(raw.priceMinor)||raw.priceMinor<0||raw.priceMinor>2147483647||typeof raw.currency!=='string'||!/^[a-zA-Z]{3}$/.test(raw.currency)||(raw.metadata!==undefined&&!jsonObject(raw.metadata)))return null;
 return {name:raw.name.trim(),description:typeof raw.description==='string'?raw.description:'',priceMinor:raw.priceMinor,currency:raw.currency.toUpperCase(),metadata:jsonObject(raw.metadata)?raw.metadata:{}};
}
const view=({id,name,description,priceMinor,currency,metadata,active,createdAt}:Stored):Product=>({id,name,description,priceMinor,currency,metadata,active,createdAt});
export class KuberaProducts{
 readonly rows:Collection<Stored>;
 constructor(db:Db){this.rows=db.collection<Stored>('sap_kubera_products');}
 async initialize(){await Promise.all([this.rows.createIndex({tenantId:1,id:1},{unique:true}),this.rows.createIndex({tenantId:1,createdAt:-1,id:1})]);}
 async list(tenantId:string){return (await this.rows.find({tenantId},transactionOptions()).sort({createdAt:-1,id:1}).limit(100).toArray()).map(view);}
 async create(tenantId:string,input:ProductInput){const row:Stored={tenantId,...input,id:randomUUID(),active:true,createdAt:new Date().toISOString()};await this.rows.insertOne(row,transactionOptions());return view(row);}
}
