import {createHash,randomUUID} from 'node:crypto';
import type {Collection,Db} from 'mongodb';
import type {RuntimeScope,RuntimePlan,RuntimeOperation} from '../../../../shared/podium/delivery/index.ts';
import {transactionOptions} from '../../../db/transaction.ts';
import {HttpError} from '../../../app/errors.ts';
import {jsonObject} from '../../../../shared/validation.ts';
import {databasePreview,scheduledJobPreview,ecsPreview,eksResources,scopedNamespace} from './runtime-plans.ts';
import {declaredResourceDiff} from '../infrastructure/deployment-diff.ts';
type Resource=RuntimeScope&{id:string;name:string;kind:'container'|'database'|'scheduled-job';state:'ready'|'deleted';revision:number;plan:RuntimePlan;desired:Record<string,unknown>;observed:Record<string,unknown>;credentialRevision:number;updatedAt:number;retainUntil?:number};
type Backup=RuntimeScope&{id:string;resourceId:string;plan:RuntimePlan;digest:string;createdAt:number;expiresAt:number};
type Event=RuntimeScope&{id:string;resourceId:string;kind:string;at:number;revision:number;digest:string};
const hash=(v:unknown)=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const clean=<T extends RuntimeScope>(row:T)=>{const {tenantId:_t,...rest}=row;return rest;};
const uuid=(x:unknown):x is string=>typeof x==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(x);
function desired(scope:RuntimeScope,p:RuntimePlan):Record<string,unknown>{
 if(p.kind==='database')return databasePreview(scope,p);
 if(p.kind==='scheduled-job')return scheduledJobPreview(scope,p);
 return {kind:'Deployment',metadata:{name:p.name,namespace:scopedNamespace(scope)},spec:p.spec.target==='ecs'?ecsPreview(scope,p):{replicas:p.spec.replicas,image:p.spec.image,port:p.spec.port,resources:eksResources(p),healthPath:p.spec.healthPath}};
}
export class LocalRuntime{
 readonly resources:Collection<Resource>;readonly backups:Collection<Backup>;readonly events:Collection<Event>;
 constructor(db:Db){this.resources=db.collection<Resource>('sap_podium_local_resources');this.backups=db.collection<Backup>('sap_podium_local_backups');this.events=db.collection<Event>('sap_podium_local_runtime_events');}
 async initialize(){await Promise.all([this.resources.createIndex({tenantId:1,projectId:1,environment:1,id:1},{unique:true}),this.resources.createIndex({tenantId:1,projectId:1,environment:1,kind:1,name:1},{unique:true}),this.backups.createIndex({tenantId:1,projectId:1,environment:1,id:1},{unique:true}),this.events.createIndex({tenantId:1,projectId:1,environment:1,id:1},{unique:true})]);}
 async list(scope:RuntimeScope){return {mode:'local-simulator',providerVerified:false,resources:(await this.resources.find(scope,transactionOptions()).sort({name:1,id:1}).limit(200).toArray()).map(clean),backups:(await this.backups.find(scope,transactionOptions()).sort({createdAt:-1}).limit(200).toArray()).map(clean),events:(await this.events.find(scope,transactionOptions()).sort({at:-1,id:1}).limit(200).toArray()).map(clean)};}
 async target(scope:RuntimeScope,id:unknown){if(!uuid(id))throw new HttpError(400,'invalid_local_resource');const row=await this.resources.findOne({...scope,id:{$eq:id},state:'ready'},transactionOptions());if(!row)throw new HttpError(404,'local_resource_not_found');return row;}
 async check(scope:RuntimeScope,p:RuntimePlan){
 if(['backup','restore','resize','rotate','delete'].includes(p.kind)){const target=await this.target(scope,p.spec.resourceId);if(target.kind!=='database')throw new HttpError(409,'database_resource_required');
 if(p.kind==='resize'&&(target.plan.spec.engine==='kafka'||Number(p.spec.storageGiB)<=Number(target.plan.spec.storageGiB)))throw new HttpError(409,'storage_growth_required');
 if(p.kind==='restore'){const backup=await this.backups.findOne({...scope,id:{$eq:String(p.spec.backupId)},resourceId:target.id,expiresAt:{$gt:Date.now()}},transactionOptions());if(!backup||backup.digest!==hash(backup.plan)||p.spec.pointInTime!==undefined)throw new HttpError(409,'local_backup_unavailable');if(await this.resources.findOne({...scope,kind:'database',name:{$eq:String(p.spec.targetName)}},transactionOptions()))throw new HttpError(409,'local_resource_exists');}
 }else if(['container','database','scheduled-job'].includes(p.kind)&&await this.resources.findOne({...scope,kind:p.kind as Resource['kind'],name:{$eq:p.name}},transactionOptions()))throw new HttpError(409,'local_resource_exists');
 }
 async apply(scope:RuntimeScope,operation:RuntimeOperation){
 if(!transactionOptions().session||operation.status!=='running')throw Error('Local runtime execution requires running transaction');
 const p=operation.plan,now=Date.now();await this.check(scope,p);let resource:Resource;let kind:string=p.kind;
 if(['container','database','scheduled-job'].includes(p.kind)){
 const model=desired(scope,p);resource={...scope,id:operation.id,name:p.name,kind:p.kind as Resource['kind'],state:'ready',revision:1,plan:p,desired:model,observed:structuredClone(model),credentialRevision:1,updatedAt:now};await this.resources.insertOne(resource,transactionOptions());
 }else{
 const old=await this.target(scope,p.spec.resourceId);resource=old;
 if(p.kind==='backup'){const row:Backup={...scope,id:operation.id,resourceId:old.id,plan:old.plan,digest:hash(old.plan),createdAt:now,expiresAt:now+Number(p.spec.retentionDays)*86400000};await this.backups.insertOne(row,transactionOptions());}
 else if(p.kind==='restore'){const b=await this.backups.findOne({...scope,id:{$eq:String(p.spec.backupId)},resourceId:old.id},transactionOptions());if(!b)throw new HttpError(409,'local_backup_unavailable');const plan={...b.plan,name:String(p.spec.targetName)},model=desired(scope,plan);resource={...scope,id:operation.id,name:plan.name,kind:'database',state:'ready',revision:1,plan,desired:model,observed:structuredClone(model),credentialRevision:1,updatedAt:now};await this.resources.insertOne(resource,transactionOptions());}
 else{const plan=p.kind==='resize'?{...old.plan,spec:{...old.plan.spec,storageGiB:p.spec.storageGiB}}:old.plan,model=desired(scope,plan);resource={...old,plan,desired:model,observed:structuredClone(model),revision:old.revision+1,updatedAt:now,credentialRevision:old.credentialRevision+(p.kind==='rotate'?1:0),...(p.kind==='delete'?{state:'deleted' as const,retainUntil:now+Number(p.spec.retainDays)*86400000}:{})};const result=await this.resources.replaceOne({...scope,id:old.id,revision:old.revision},resource,transactionOptions());if(!result.modifiedCount)throw new HttpError(409,'local_resource_conflict');}
 }
 await this.events.insertOne({...scope,id:operation.id,resourceId:resource.id,kind,at:now,revision:resource.revision,digest:hash(resource.plan)},transactionOptions());return {resourceId:resource.id,revision:resource.revision,mode:'local-simulator',providerVerified:false};
 }
 async drift(scope:RuntimeScope,id:unknown){const row=await this.target(scope,id),d=row.desired,meta=d.metadata;let diff:unknown=null;if(typeof d.kind==='string'&&jsonObject(meta)&&typeof meta.name==='string'&&typeof meta.namespace==='string'){try{diff=declaredResourceDiff({kind:d.kind,metadata:{name:meta.name,namespace:meta.namespace,labels:meta.labels,annotations:meta.annotations},spec:d.spec},row.observed);}catch{diff={action:'identity-mismatch',fields:[]};}}return {id:row.id,revision:row.revision,desiredDigest:hash(row.desired),observedDigest:hash(row.observed),drifted:hash(row.desired)!==hash(row.observed),diff,mode:'local-simulator',providerVerified:false};}
 async healthReport(scope:RuntimeScope){
 const rows=await this.resources.find({...scope,state:'ready'},transactionOptions()).sort({name:1,id:1}).limit(201).toArray();
 if(rows.length>200)throw new HttpError(409,'local_report_limit');
 const items=rows.map(row=>({id:row.id,name:row.name,kind:row.kind,revision:row.revision,observedAt:row.updatedAt,state:hash(row.desired)===hash(row.observed)?'ready':'degraded',cpuPercent:null,memoryMiB:null,storageGiB:null}));
 return {mode:'local-simulator',providerVerified:false,items,alerts:items.filter(x=>x.state==='degraded').map(x=>({id:x.id,code:'drift'}))};
 }
 async driftReport(scope:RuntimeScope){
 const rows=await this.resources.find({...scope,state:'ready'},{...transactionOptions(),projection:{id:1,name:1,kind:1,revision:1,desired:1,observed:1}}).sort({name:1,id:1}).limit(201).toArray();
 if(rows.length>200)throw new HttpError(409,'local_report_limit');
 const items=rows.map(row=>({id:row.id,name:row.name,kind:row.kind,revision:row.revision,drifted:hash(row.desired)!==hash(row.observed)}));
 return {items,total:items.length,drifted:items.filter(x=>x.drifted).length,mode:'local-simulator',providerVerified:false};
 }
 async observe(scope:RuntimeScope,raw:unknown){if(!transactionOptions().session)throw new HttpError(409,'local_observation_transaction_required');if(!jsonObject(raw)||!uuid(raw.id)||!Number.isSafeInteger(raw.revision)||!jsonObject(raw.observed)||JSON.stringify(raw.observed).length>65536)throw new HttpError(400,'invalid_local_observation');const row=await this.target(scope,raw.id);if(row.revision!==raw.revision)throw new HttpError(409,'local_resource_conflict');const result=await this.resources.updateOne({...scope,id:row.id,revision:row.revision},{$set:{observed:raw.observed,updatedAt:Date.now()},$inc:{revision:1}},transactionOptions());if(!result.modifiedCount)throw new HttpError(409,'local_resource_conflict');await this.events.insertOne({...scope,id:randomUUID(),resourceId:row.id,kind:'observe',at:Date.now(),revision:row.revision+1,digest:hash(raw.observed)},transactionOptions());return this.drift(scope,row.id);}
 async reconcile(scope:RuntimeScope,raw:unknown){if(!transactionOptions().session)throw new HttpError(409,'local_reconciliation_transaction_required');if(!jsonObject(raw)||!uuid(raw.id)||!Number.isSafeInteger(raw.revision)||raw.confirm!==raw.id)throw new HttpError(400,'invalid_local_reconciliation');const row=await this.target(scope,raw.id);if(row.revision!==raw.revision)throw new HttpError(409,'local_resource_conflict');const result=await this.resources.updateOne({...scope,id:row.id,revision:row.revision},{$set:{observed:row.desired,updatedAt:Date.now()},$inc:{revision:1}},transactionOptions());if(!result.modifiedCount)throw new HttpError(409,'local_resource_conflict');await this.events.insertOne({...scope,id:randomUUID(),resourceId:row.id,kind:'reconcile',at:Date.now(),revision:row.revision+1,digest:hash(row.desired)},transactionOptions());return this.drift(scope,row.id);}
}
