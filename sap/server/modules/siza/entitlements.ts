import {dispatchVerifiedWebhook, verifySignedWebhook, SignedWebhookError} from '../../app/generated/middleware/dist/reliability/signed-webhook-core.js';
import {verifySignedEvent} from '../../app/signed-event.ts';
import type {Collection,Db} from 'mongodb';
import type {Principal} from '../../../shared/identity.ts';
import {entitlementCapabilities} from '../../../shared/business.ts';
import {jsonObject,validName} from '../../../shared/validation.ts';
import {transactionOptions} from '../../db/transaction.ts';
import {HttpError} from '../../app/errors.ts';
type State='trial'|'active'|'grace'|'suspended'|'canceled';
type Plan={tenantId:string;key:string;version:number;capabilities:string[];createdAt:number};
type Event={eventId:string;tenantId:string;revision:number;planKey:string;planVersion:number;state:State};
type Current=Event&{capabilities:string[];digest:string;updatedAt:number};
type Receipt=Event&{digest:string;createdAt:number};
const admin=(a:Principal)=>{if(!['owner','admin'].includes(a.role))throw new HttpError(403,'forbidden');};
export class BusinessEntitlements{
 readonly plans:Collection<Plan>;readonly current:Collection<Current>;readonly receipts:Collection<Receipt>;
 constructor(db:Db){this.plans=db.collection('sap_siza_entitlement_plans');this.current=db.collection('sap_siza_entitlement_current');this.receipts=db.collection('sap_siza_entitlement_receipts');}
 async initialize(){await Promise.all([this.plans.createIndex({tenantId:1,key:1,version:1},{unique:true}),this.current.createIndex({tenantId:1},{unique:true}),this.receipts.createIndex({eventId:1},{unique:true}),this.receipts.createIndex({tenantId:1,revision:1},{unique:true})]);}
 async enabled(tenantId:string,capability:string){const current=await this.current.findOne({tenantId},transactionOptions());return !current||current.capabilities.includes(capability);}
 async require(tenantId:string,capability:string){if(!await this.enabled(tenantId,capability))throw new HttpError(403,'subscription_entitlement_required');}
 async register(actor:Principal,raw:unknown){admin(actor);if(!transactionOptions().session||!jsonObject(raw)||!validName(raw.key)||typeof raw.version!=='number'||!Number.isSafeInteger(raw.version)||raw.version<1||!Array.isArray(raw.capabilities)||raw.capabilities.length>entitlementCapabilities.length||new Set(raw.capabilities).size!==raw.capabilities.length||!raw.capabilities.every(x=>typeof x==='string'&&entitlementCapabilities.includes(x)))throw new HttpError(400,'invalid_entitlement_plan');const filter={tenantId:actor.tenantId,key:raw.key,version:raw.version},capabilities=[...raw.capabilities].sort() as string[],prior=await this.plans.findOne(filter,transactionOptions());if(prior){if(JSON.stringify(prior.capabilities)!==JSON.stringify(capabilities))throw new HttpError(409,'plan_version_immutable');return {key:prior.key,version:prior.version,capabilities:prior.capabilities};}if(await this.plans.countDocuments({tenantId:actor.tenantId},transactionOptions())>=100)throw new HttpError(409,'plan_limit');await this.plans.insertOne({...filter,capabilities,createdAt:Date.now()},transactionOptions());return {key:raw.key,version:raw.version,capabilities};}
 async status(actor:Principal){admin(actor);const current=await this.current.findOne({tenantId:actor.tenantId},{projection:{_id:0,tenantId:0,digest:0}}),plans=await this.plans.find({tenantId:actor.tenantId},{projection:{_id:0,tenantId:0}}).sort({key:1,version:-1}).limit(100).toArray();return {current,plans,mode:'signed-local',unrestrictedUntilFirstEvent:true};}
 async sync(actor:Principal,raw:unknown,key:string,now=Date.now()){
  admin(actor);if(!transactionOptions().session)throw new HttpError(409,'entitlement_transaction_required');if(!jsonObject(raw)||typeof raw.body!=='string'||typeof raw.timestamp!=='number'||typeof raw.signature!=='string')throw new HttpError(401,'invalid_entitlement_signature');
  const {body,timestamp,signature}=raw;
  if(body.length>16000)throw new HttpError(401,'invalid_entitlement_signature');
  let verified;try{verified=await verifySignedWebhook({bytes:Buffer.from(body,'utf8'),timestampMs:timestamp,now,maxAgeMs:300000,maxFutureMs:300000,maxBytes:64000,verify:()=>verifySignedEvent(body,timestamp,signature,key,now)});}catch(error){if(error instanceof SignedWebhookError)throw new HttpError(401,'invalid_entitlement_signature');throw error;}
  let value:unknown;try{value=JSON.parse(body);}catch{throw new HttpError(400,'invalid_entitlement_event');}
  if(!jsonObject(value)||Object.keys(value).some(x=>!['eventId','tenantId','revision','planKey','planVersion','state'].includes(x))||!validName(value.eventId)||value.tenantId!==actor.tenantId||!validName(value.planKey)||typeof value.revision!=='number'||!Number.isSafeInteger(value.revision)||value.revision<1||typeof value.planVersion!=='number'||!Number.isSafeInteger(value.planVersion)||value.planVersion<1||!['trial','active','grace','suspended','canceled'].includes(String(value.state)))throw new HttpError(400,'invalid_entitlement_event');
  const event=value as Event,digest=verified.fingerprint;
  // The surrounding Mongo transaction owns receipt and entitlement state together.
  return dispatchVerifiedWebhook<{replayed:boolean;revision:number;capabilities?:string[]}>(verified,actor.tenantId,event.eventId,async (receipt,work)=>{
  const prior=await this.receipts.findOne({eventId:receipt.eventId},transactionOptions());
  if(prior){if(prior.tenantId!==actor.tenantId||prior.digest!==digest)throw new HttpError(409,'entitlement_event_conflict');return {replayed:true,revision:prior.revision};}
  return work();
  },async()=>{
  const current=await this.current.findOne({tenantId:actor.tenantId},transactionOptions());if(current&&event.revision<=current.revision)throw new HttpError(409,'stale_entitlement_revision');
  const plan=await this.plans.findOne({tenantId:actor.tenantId,key:event.planKey,version:event.planVersion},transactionOptions());if(!plan)throw new HttpError(404,'entitlement_plan_not_found');
  const capabilities=['trial','active','grace'].includes(event.state)?plan.capabilities:[];
  await this.receipts.insertOne({...event,digest,createdAt:now},transactionOptions());await this.current.replaceOne({tenantId:actor.tenantId},{...event,digest,capabilities,updatedAt:now},{...transactionOptions(),upsert:true});return {replayed:false,revision:event.revision,capabilities};
  });
 }
}
