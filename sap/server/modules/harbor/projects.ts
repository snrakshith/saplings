import {randomUUID} from 'node:crypto';
import type {Collection,Db} from 'mongodb';
import {transactionOptions} from '../../db/transaction.ts';
import {HttpError} from '../../app/errors.ts';
import {jsonObject} from '../../../shared/validation.ts';
export type ProjectInput={name:string;description:string;status:'active'|'inactive'};
type Project=ProjectInput&{id:string;createdAt:string;updatedAt:string;revision:number};
type Stored=Project&{tenantId:string};
export function projectInput(raw:unknown):ProjectInput|null{
 if(!jsonObject(raw)||typeof raw.name!=='string'||!raw.name.trim()||raw.name.length>120||(raw.description!==undefined&&(typeof raw.description!=='string'||raw.description.length>2000))||(raw.status!==undefined&&raw.status!=='active'&&raw.status!=='inactive'))return null;
 return {name:raw.name.trim(),description:typeof raw.description==='string'?raw.description.trim():'',status:raw.status==='inactive'?'inactive':'active'};
}
const view=({id,name,description,status,createdAt,updatedAt,revision}:Stored):Project=>({id,name,description,status,createdAt,updatedAt,revision});
export class HarborProjects{
 readonly rows:Collection<Stored>;
 constructor(db:Db){this.rows=db.collection<Stored>('sap_harbor_projects');}
 async initialize(){await Promise.all([this.rows.createIndex({tenantId:1,id:1},{unique:true}),this.rows.createIndex({tenantId:1,name:1},{unique:true})]);}
 async require(tenantId:string,id:string){const row=await this.rows.findOne({tenantId,id:{$eq:id}},transactionOptions());if(!row)throw new HttpError(404,'gateway_project_not_found');return row;}
 async list(tenantId:string){return (await this.rows.find({tenantId},transactionOptions()).sort({name:1}).limit(100).toArray()).map(view);}
 async save(tenantId:string,input:ProjectInput,id?:string,revision?:number){
  const now=new Date().toISOString();
  try{if(!id){if(await this.rows.countDocuments({tenantId},transactionOptions())>=100)throw new HttpError(409,'gateway_project_limit');const row:Stored={tenantId,...input,id:randomUUID(),createdAt:now,updatedAt:now,revision:1};await this.rows.insertOne(row,transactionOptions());return view(row);}
   const changed=await this.rows.findOneAndUpdate({tenantId,id,revision},{$set:{...input,updatedAt:now},$inc:{revision:1}},{...transactionOptions(),returnDocument:'after'});
   if(!changed)throw new HttpError(409,'project_revision_conflict');return view(changed);
  }catch(e){if(typeof e==='object'&&e!==null&&'code' in e&&e.code===11000)throw new HttpError(409,'project_name_conflict');throw e;}
 }
}
