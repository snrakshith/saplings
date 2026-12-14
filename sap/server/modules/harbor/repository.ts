import {randomUUID,randomBytes,createHash,createPublicKey} from 'node:crypto';
import type {Collection,Db} from 'mongodb';
import {transactionOptions} from '../../db/transaction.ts';
import {HttpError} from '../../app/errors.ts';
import {validName,jsonObject} from '../../../shared/validation.ts';
import {routeInput,consumerInput,ruleInput,integer} from '../../../shared/harbor.ts';
import type {RouteInput,ConsumerInput,RuleInput} from '../../../shared/harbor.ts';
import {validateRule} from './policies.ts';
export type Scope={tenantId:string;projectId:string};
type Metadata=Scope&{id:string;revision:number;createdAt:number;updatedAt:number};
export type Route=RouteInput&Metadata;
export type Consumer=ConsumerInput&Metadata;
export type Rule=RuleInput&Metadata;
type Key=Metadata&{consumerId:string;name:string;digest:string;prefix:string;routes:string[];expiresAt:number;revokedAt:number|null;lastUsedAt:number|null;rateLimit:{maxRequests:number;windowMs:number}|null};
type Fence=Scope&{revision:number};
type Counter=Scope&{routeId:string;subject:string;window:number;count:number;expiresAt:Date};
export type GatewayLog=Scope&{id:string;routeId:string|null;method:string;status:number;code:string;binding:string|null;durationMs:number;at:Date;expiresAt:Date};
type Health=Scope&{routeId:string;binding:string;healthy:boolean;checkedAt:number};
const digest=(s:string)=>createHash('sha256').update(s).digest('hex');
const view=<T extends Metadata>(r:T)=>{const {tenantId:_t,...rest}=r;return rest;};
const keyView=(r:Key)=>{const {digest:_d,...safe}=view(r);return safe;};
const consumerView=(r:Consumer)=>{const {jwtPublicKey,...safe}=view(r);return {...safe,jwtConfigured:!!jwtPublicKey};};
const revision=(v:unknown)=>integer(v,0,Number.MAX_SAFE_INTEGER-1);
const duplicate=(e:unknown)=>typeof e==='object'&&e!==null&&'code'in e&&e.code===11000;
export class HarborRepository{
 readonly routes:Collection<Route>;readonly consumers:Collection<Consumer>;readonly keys:Collection<Key>;readonly rules:Collection<Rule>;readonly fences:Collection<Fence>;readonly counters:Collection<Counter>;readonly logs:Collection<GatewayLog>;readonly health:Collection<Health>;
 constructor(db:Db){this.routes=db.collection<Route>('sap_harbor_routes');this.consumers=db.collection<Consumer>('sap_harbor_consumers');this.keys=db.collection<Key>('sap_harbor_keys');this.rules=db.collection<Rule>('sap_harbor_rules');this.fences=db.collection<Fence>('sap_harbor_fences');this.counters=db.collection<Counter>('sap_harbor_rate');this.logs=db.collection<GatewayLog>('sap_harbor_logs');this.health=db.collection<Health>('sap_harbor_health');}
 async initialize(){
 await Promise.all([
 ...[this.routes,this.consumers,this.keys,this.rules].map(c=>c.createIndex({tenantId:1,projectId:1,id:1},{unique:true})),
 this.routes.createIndex({tenantId:1,projectId:1,name:1},{unique:true}),this.routes.createIndex({tenantId:1,projectId:1,path:1,active:1}),
 this.consumers.createIndex({tenantId:1,projectId:1,email:1},{unique:true}),this.keys.createIndex({tenantId:1,projectId:1,digest:1},{unique:true}),this.rules.createIndex({tenantId:1,projectId:1,routeId:1,active:1}),
 this.fences.createIndex({tenantId:1,projectId:1},{unique:true}),this.counters.createIndex({tenantId:1,projectId:1,routeId:1,subject:1,window:1},{unique:true}),this.counters.createIndex({expiresAt:1},{expireAfterSeconds:0}),
 this.logs.createIndex({tenantId:1,projectId:1,at:-1,id:1}),this.logs.createIndex({expiresAt:1},{expireAfterSeconds:0}),this.health.createIndex({tenantId:1,projectId:1,routeId:1,binding:1},{unique:true})
 ]);
 }
 async fence(scope:Scope){if(!transactionOptions().session)throw Error('Harbor administration requires transaction');await this.fences.updateOne(scope,{$inc:{revision:1},$setOnInsert:scope},{...transactionOptions(),upsert:true});}
 private meta(scope:Scope,id?:string,old?:Metadata){return {...scope,id:id??randomUUID(),revision:(old?.revision??0)+1,createdAt:old?.createdAt??Date.now(),updatedAt:Date.now()};}
 private async existing<T extends Metadata>(c:Collection<T>,scope:Scope,raw:Record<string,unknown>){
 if(raw.id===undefined){if(raw.expectedRevision!==0)throw new HttpError(409,'gateway_revision_conflict');if(await c.countDocuments(scope as never,transactionOptions())>=200)throw new HttpError(409,'gateway_record_limit');return undefined;}
 if(!validName(raw.id)||!revision(raw.expectedRevision)||raw.expectedRevision===0)throw new HttpError(400,'invalid_gateway_revision');
 const old=await c.findOne({...scope,id:{$eq:raw.id}} as never,transactionOptions());if(!old||old.revision!==raw.expectedRevision)throw new HttpError(409,'gateway_revision_conflict');return old;
 }
 private async store<T extends Metadata>(c:Collection<T>,row:T,old?:Metadata){try{if(old){const result=await c.replaceOne({...rowScope(row),id:row.id,revision:old.revision} as never,row as never,transactionOptions());if(!result.modifiedCount)throw new HttpError(409,'gateway_revision_conflict');}else await c.insertOne(row as never,transactionOptions());}catch(e){if(duplicate(e))throw new HttpError(409,'gateway_record_conflict');throw e;}return row;}
 async route(scope:Scope,raw:unknown,bindings:ReadonlySet<string>){
 const input=routeInput(raw);if(!input||!jsonObject(raw)||input.targets.some(x=>!bindings.has(x.binding)))throw new HttpError(400,'invalid_gateway_route');
 await this.fence(scope);const old=await this.existing(this.routes,scope,raw);
 if(input.active&&await this.routes.findOne({...scope,id:{$ne:old?.id??''},path:input.path,active:true,methods:{$in:input.methods}},transactionOptions()))throw new HttpError(409,'gateway_route_overlap');
 const row=await this.store(this.routes,{...input,...this.meta(scope,old?.id,old)},old);
 await this.health.deleteMany({...scope,routeId:row.id},transactionOptions());return view(row);
 }
 private async verifyRoutes(scope:Scope,ids:string[]){if(ids.length&&await this.routes.countDocuments({...scope,id:{$in:ids}},transactionOptions())!==ids.length)throw new HttpError(400,'invalid_gateway_route_reference');}
 async consumer(scope:Scope,raw:unknown,memberExists:(id:string)=>Promise<boolean>){
 const input=consumerInput(raw);if(!input||!jsonObject(raw))throw new HttpError(400,'invalid_gateway_consumer');
 await this.fence(scope);await this.verifyRoutes(scope,input.routes);if(input.sessionUserId&&!await memberExists(input.sessionUserId))throw new HttpError(400,'invalid_gateway_member');
 const old=await this.existing(this.consumers,scope,raw);
 if(input.jwtPublicKey){try{const k=createPublicKey(input.jwtPublicKey);if(k.asymmetricKeyType!=='ed25519')throw Error();input.jwtPublicKey=k.export({type:'spki',format:'pem'}).toString();}catch{throw new HttpError(400,'invalid_gateway_jwt_key');}}
 else if(old?.jwtPublicKey&&raw.clearJwt!==true)input.jwtPublicKey=old.jwtPublicKey;
 if(input.sessionUserId&&await this.consumers.findOne({...scope,id:{$ne:old?.id??''},sessionUserId:input.sessionUserId},transactionOptions()))throw new HttpError(409,'gateway_member_already_linked');
 return consumerView(await this.store(this.consumers,{...input,...this.meta(scope,old?.id,old)},old));
 }
 async rule(scope:Scope,raw:unknown){const input=ruleInput(raw);if(!input||!jsonObject(raw))throw new HttpError(400,'invalid_gateway_rule');validateRule(input);await this.fence(scope);if(input.routeId)await this.verifyRoutes(scope,[input.routeId]);const old=await this.existing(this.rules,scope,raw);return view(await this.store(this.rules,{...input,...this.meta(scope,old?.id,old)},old));}
 async remove(scope:Scope,kind:string,id:string,expected:number){
 await this.fence(scope);if(!validName(id)||!revision(expected)||expected===0)throw new HttpError(400,'invalid_gateway_revision');
 if(kind==='route'){
 if(await this.consumers.findOne({...scope,routes:id},transactionOptions())||await this.keys.findOne({...scope,routes:id},transactionOptions())||await this.rules.findOne({...scope,routeId:id},transactionOptions()))throw new HttpError(409,'gateway_route_in_use');
 const r=await this.routes.deleteOne({...scope,id:{$eq:id},revision:expected},transactionOptions());if(!r.deletedCount)throw new HttpError(409,'gateway_revision_conflict');await this.health.deleteMany({...scope,routeId:id},transactionOptions());
 }else if(kind==='consumer'){if(await this.keys.findOne({...scope,consumerId:id,revokedAt:null},transactionOptions()))throw new HttpError(409,'gateway_consumer_in_use');const r=await this.consumers.deleteOne({...scope,id:{$eq:id},revision:expected},transactionOptions());if(!r.deletedCount)throw new HttpError(409,'gateway_revision_conflict');}
 else if(kind==='rule'){const r=await this.rules.deleteOne({...scope,id:{$eq:id},revision:expected},transactionOptions());if(!r.deletedCount)throw new HttpError(409,'gateway_revision_conflict');}
 else throw new HttpError(400,'invalid_gateway_resource');return {id,deleted:true};
 }
 async issue(scope:Scope,raw:unknown){
 if(!jsonObject(raw)||!validName(raw.consumerId)||typeof raw.name!=='string'||!raw.name.trim()||raw.name.length>120||!integer(raw.ttlHours,1,2160)||!Array.isArray(raw.routes)||!raw.routes.length||raw.routes.length>100||!raw.routes.every(validName)||new Set(raw.routes).size!==raw.routes.length)throw new HttpError(400,'invalid_gateway_key');
 const rate=raw.rateLimit;if(rate!==null&&rate!==undefined&&(!jsonObject(rate)||!integer(rate.maxRequests,1,10000)||!integer(rate.windowMs,1000,3600000)))throw new HttpError(400,'invalid_gateway_key_rate');
 await this.fence(scope);const consumer=await this.consumers.findOne({...scope,id:raw.consumerId,active:true},transactionOptions());if(!consumer||raw.routes.some(x=>!consumer.routes.includes(String(x))))throw new HttpError(400,'invalid_gateway_consumer_scope');await this.verifyRoutes(scope,raw.routes as string[]);
 if(await this.keys.countDocuments(scope,transactionOptions())>=200)throw new HttpError(409,'gateway_key_limit');
 const token='hbr_'+randomBytes(32).toString('base64url'),row:Key={...this.meta(scope),consumerId:consumer.id,name:raw.name.trim(),digest:digest(token),prefix:token.slice(0,12),routes:raw.routes as string[],expiresAt:Date.now()+raw.ttlHours*3600000,revokedAt:null,lastUsedAt:null,rateLimit:rate?{maxRequests:Number((rate as Record<string,unknown>).maxRequests),windowMs:Number((rate as Record<string,unknown>).windowMs)}:null};
 await this.keys.insertOne(row,transactionOptions());return {key:keyView(row),token};
 }
 async rotate(scope:Scope,id:string,expected:number){await this.fence(scope);const token='hbr_'+randomBytes(32).toString('base64url');const row=await this.keys.findOneAndUpdate({...scope,id:{$eq:id},revision:expected,revokedAt:null,expiresAt:{$gt:Date.now()}},{$set:{digest:digest(token),prefix:token.slice(0,12),updatedAt:Date.now()},$inc:{revision:1}},{...transactionOptions(),returnDocument:'after'});if(!row)throw new HttpError(409,'gateway_key_unavailable');return {key:keyView(row),token};}
 async revoke(scope:Scope,id:string,expected:number){await this.fence(scope);const row=await this.keys.findOneAndUpdate({...scope,id:{$eq:id},revision:expected,revokedAt:null},{$set:{revokedAt:Date.now(),updatedAt:Date.now()},$inc:{revision:1}},{...transactionOptions(),returnDocument:'after'});if(!row)throw new HttpError(409,'gateway_key_unavailable');return keyView(row);}
 async key(scope:Scope,routeId:string,token:string){
 if(!/^hbr_[A-Za-z0-9_-]{43}$/.test(token))return null;const key=await this.keys.findOne({...scope,digest:digest(token),routes:routeId,revokedAt:null,expiresAt:{$gt:Date.now()}});if(!key)return null;
 const consumer=await this.consumers.findOne({...scope,id:key.consumerId,active:true,routes:routeId});if(!consumer)return null;
 await this.keys.updateOne({...scope,id:key.id,revision:key.revision,revokedAt:null},{$set:{lastUsedAt:Date.now()}});return {key,consumer};
 }
 async inventory(scope:Scope){const [routes,consumers,keys,rules,health]=await Promise.all([this.routes.find(scope).sort({name:1}).limit(200).toArray(),this.consumers.find(scope).sort({name:1}).limit(200).toArray(),this.keys.find(scope).sort({createdAt:-1}).limit(200).toArray(),this.rules.find(scope).sort({priority:-1,id:1}).limit(200).toArray(),this.health.find(scope,{projection:{_id:0,tenantId:0}}).limit(2000).toArray()]);return {routes:routes.map(view),consumers:consumers.map(consumerView),keys:keys.map(keyView),rules:rules.map(view),health};}
 async match(scope:Scope,path:string,method:string){const rows=await this.routes.find({...scope,active:true,methods:method as Route['methods'][number]}).limit(200).toArray();return rows.filter(r=>r.path==='/'||path===r.path||path.startsWith(r.path+'/')).sort((a,b)=>b.path.length-a.path.length||a.id.localeCompare(b.id))[0]??null;}
 async rate(scope:Scope,routeId:string,subject:string,max:number,windowMs:number,now=Date.now()){
 const window=Math.floor(now/windowMs)*windowMs,filter={...scope,routeId,subject:digest(subject),window};let row;
 try{row=await this.counters.findOneAndUpdate(filter,{$inc:{count:1},$setOnInsert:{...filter,expiresAt:new Date(window+windowMs+60000)}},{upsert:true,returnDocument:'after'});}catch(e){if(!duplicate(e))throw e;row=await this.counters.findOneAndUpdate(filter,{$inc:{count:1}},{returnDocument:'after'});}
 if(!row)throw new HttpError(503,'gateway_rate_unavailable');return {allowed:row.count<=max,remaining:Math.max(0,max-row.count),retryAfter:Math.ceil((window+windowMs-now)/1000)};
 }
 async log(row:Omit<GatewayLog,'at'|'expiresAt'>){const now=new Date();await this.logs.insertOne({...row,at:now,expiresAt:new Date(now.getTime()+7*86400000)});}
 async report(scope:Scope,after?:string){const cursor=after?new Date(after):null;if(cursor&&!Number.isFinite(cursor.getTime()))throw new HttpError(400,'invalid_log_cursor');const rows=await this.logs.find({...scope,...(cursor?{at:{$lt:cursor}}:{})},{projection:{_id:0,tenantId:0,expiresAt:0}}).sort({at:-1,id:1}).limit(101).toArray();const metrics=await this.logs.aggregate<{_id:number;count:number;avgDuration:number}>([{$match:{...scope,at:{$gte:new Date(Date.now()-86400000)}}},{$group:{_id:'$status',count:{$sum:1},avgDuration:{$avg:'$durationMs'}}}]).toArray();return {items:rows.slice(0,100),next:rows.length>100?rows[99].at.toISOString():null,metrics:metrics.map(x=>({status:x._id,count:x.count,avgDurationMs:Math.round(x.avgDuration)})),windowHours:24};}
 async setHealth(scope:Scope,routeId:string,binding:string,healthy:boolean){await this.health.updateOne({...scope,routeId,binding},{$set:{healthy,checkedAt:Date.now()},$setOnInsert:{...scope,routeId,binding}},{upsert:true});}
}
function rowScope(r:Scope){return {tenantId:r.tenantId,projectId:r.projectId};}
