import {createHmac,randomBytes,randomUUID} from 'node:crypto';
import type {Db,Collection} from 'mongodb';
import type {Principal} from '../../../../shared/identity.ts';
import type {SizaRecord} from '../../../../shared/siza.ts';
import {transactionOptions} from '../../../db/transaction.ts';
import {HttpError} from '../../../app/errors.ts';
type Event='content.published'|'content.unpublished'|'content.archived';
type Hook={tenantId:string;id:string;name:string;events:Event[];secret:string;enabled:boolean;failFirst:number};
type Payload={id:string;feature:string;revision:number;state:string};
type Delivery={tenantId:string;id:string;hookId:string;event:Event;payload:Payload;state:'pending'|'delivered'|'dead';attempts:number;availableAt:Date;createdAt:Date;finishedAt?:Date};
type Receipt={tenantId:string;id:string;hookId:string;event:Event;payload:Payload;signature:string;receivedAt:Date};
const events:Event[]=['content.published','content.unpublished','content.archived'];
const admin=(a:Principal)=>{if(!['owner','admin'].includes(a.role))throw new HttpError(403,'forbidden');};
const tx=()=>{if(!transactionOptions().session)throw new HttpError(409,'delivery_transaction_required');};
export class ContentDelivery{
 readonly hooks:Collection<Hook>;readonly deliveries:Collection<Delivery>;readonly receipts:Collection<Receipt>;
 constructor(db:Db){this.hooks=db.collection('sap_cms_hooks');this.deliveries=db.collection('sap_cms_deliveries');this.receipts=db.collection('sap_cms_mock_receipts');}
 async initialize(){await Promise.all([this.hooks.createIndex({tenantId:1,id:1},{unique:true}),this.deliveries.createIndex({tenantId:1,id:1},{unique:true}),this.deliveries.createIndex({tenantId:1,state:1,availableAt:1,id:1}),this.receipts.createIndex({tenantId:1,id:1},{unique:true})]);}
 async register(actor:Principal,name:string,selected:unknown,failFirst:number){
  admin(actor);tx();if(!Array.isArray(selected)||!selected.length||selected.length>3||new Set(selected).size!==selected.length||!selected.every(v=>events.includes(v)))throw new HttpError(400,'invalid_events');
  if(!Number.isInteger(failFirst)||failFirst<0||failFirst>8)throw new HttpError(400,'invalid_mock_failure_count');
  if(await this.hooks.countDocuments({tenantId:actor.tenantId},transactionOptions())>=20)throw new HttpError(409,'hook_limit');
  const hook:Hook={tenantId:actor.tenantId,id:randomUUID(),name,events:selected,secret:randomBytes(32).toString('hex'),enabled:true,failFirst};
  await this.hooks.insertOne(hook,transactionOptions());return {id:hook.id,name,events:hook.events,enabled:true,provider:'mock',secret:hook.secret};
 }
 async list(actor:Principal){admin(actor);return this.hooks.find({tenantId:actor.tenantId},{projection:{_id:0,tenantId:0,secret:0}}).sort({name:1,id:1}).limit(20).toArray();}
 async disable(actor:Principal,id:string){admin(actor);tx();if(!(await this.hooks.updateOne({tenantId:actor.tenantId,id},{$set:{enabled:false}},transactionOptions())).matchedCount)throw new HttpError(404,'hook_not_found');return {disabled:true};}
 async enqueue(actor:Principal,row:SizaRecord,prior:string){if(!['cms','content-studio'].includes(row.feature))return;tx();
  const event:Event|undefined=row.state==='published'?'content.published':row.state==='archived'?'content.archived':prior==='published'?'content.unpublished':undefined;
  if(!event)return;const hooks=await this.hooks.find({tenantId:actor.tenantId,enabled:true,events:event},transactionOptions()).limit(20).toArray();if(!hooks.length)return;
  if(await this.deliveries.countDocuments({tenantId:actor.tenantId},transactionOptions())+hooks.length>10000)throw new HttpError(409,'delivery_retention_limit');
  const now=new Date(),payload={id:row.id,feature:row.feature,revision:row.revision,state:row.state};
  await this.deliveries.insertMany(hooks.map(h=>({tenantId:actor.tenantId,id:randomUUID(),hookId:h.id,event,payload,state:'pending',attempts:0,availableAt:now,createdAt:now})),transactionOptions());
 }
 async history(actor:Principal){admin(actor);return this.deliveries.find({tenantId:actor.tenantId},{projection:{_id:0,tenantId:0}}).sort({createdAt:-1,id:1}).limit(100).toArray();}
 async tick(actor:Principal,now=new Date()){admin(actor);tx();const row=await this.deliveries.findOne({tenantId:actor.tenantId,state:'pending',availableAt:{$lte:now}},{...transactionOptions(),sort:{availableAt:1,id:1}});if(!row)return {processed:false};
  const hook=await this.hooks.findOne({tenantId:actor.tenantId,id:row.hookId,enabled:true},transactionOptions()),attempts=row.attempts+1;
  const ok=!!hook&&attempts>hook.failFirst,state=ok?'delivered':!hook||attempts>=8?'dead':'pending';
  const changed=await this.deliveries.updateOne({tenantId:actor.tenantId,id:row.id,state:'pending',attempts:row.attempts},{$set:{attempts,state,availableAt:new Date(now.getTime()+Math.min(3600000,1000*2**attempts)),...(state==='pending'?{}:{finishedAt:now})}},transactionOptions());
  if(!changed.modifiedCount)throw new HttpError(409,'delivery_conflict');
  if(ok&&hook){const signature=createHmac('sha256',hook.secret).update(JSON.stringify({id:row.id,event:row.event,payload:row.payload})).digest('hex');await this.receipts.updateOne({tenantId:actor.tenantId,id:row.id},{$setOnInsert:{tenantId:actor.tenantId,id:row.id,hookId:hook.id,event:row.event,payload:row.payload,signature,receivedAt:now}},{...transactionOptions(),upsert:true});}
  return {processed:true,id:row.id,state,attempts,provider:'mock'};
 }
 async replay(actor:Principal,id:string){admin(actor);tx();if(!(await this.deliveries.updateOne({tenantId:actor.tenantId,id,state:'dead'},{$set:{state:'pending',attempts:0,availableAt:new Date()},$unset:{finishedAt:''}},transactionOptions())).modifiedCount)throw new HttpError(404,'dead_delivery_not_found');return {queued:true};}
 async prune(actor:Principal){admin(actor);tx();const rows=await this.deliveries.find({tenantId:actor.tenantId,state:'delivered',finishedAt:{$lt:new Date(Date.now()-30*86400000)}},transactionOptions()).limit(500).toArray();const ids=rows.map(x=>x.id);await this.receipts.deleteMany({tenantId:actor.tenantId,id:{$in:ids}},transactionOptions());const result=await this.deliveries.deleteMany({tenantId:actor.tenantId,id:{$in:ids}},transactionOptions());return {removed:result.deletedCount};}
}
