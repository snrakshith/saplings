import {createHash,randomUUID} from 'node:crypto';
import type {Collection,Db} from 'mongodb';
import type {RuntimeScope,RuntimeOperation} from '../../../../shared/podium/delivery/index.ts';
import type {Principal} from '../../../../shared/identity.ts';
import {jsonObject} from '../../../../shared/validation.ts';
import {HttpError} from '../../../app/errors.ts';
import {transactionOptions} from '../../../db/transaction.ts';
import {createStoreReconciler,type StoreDispatchReceipt,type StoreReleaseObservation} from './mobile-store-reconciliation.ts';
type Receipt=RuntimeScope&{operationId:string;receipt:StoreDispatchReceipt;fixtureBytes:string;createdAt:number};
type Observation=RuntimeScope&{operationId:string;observation:StoreReleaseObservation;revision:number;at:number;actorId:string};
const digest=(v:string)=>createHash('sha256').update(v).digest('hex');
const enabled=(s:RuntimeScope)=>['development','test'].includes(s.environment);
const admin=(s:RuntimeScope,a:Principal)=>a.tenantId===s.tenantId&&['owner','admin'].includes(a.role);
export class NativeStoreFixture{
 readonly receipts:Collection<Receipt>;readonly observations:Collection<Observation>;
 constructor(db:Db){this.receipts=db.collection('sap_podium_native_store_receipts');this.observations=db.collection('sap_podium_native_store_observations');}
 async initialize(){await Promise.all([this.receipts.createIndex({tenantId:1,projectId:1,environment:1,operationId:1},{unique:true}),this.observations.createIndex({tenantId:1,projectId:1,environment:1,operationId:1},{unique:true})]);}
 async dispatch(scope:RuntimeScope,op:RuntimeOperation,actor:Principal){
  if(!transactionOptions().session||!enabled(scope)||!admin(scope,actor)||op.status!=='running'||op.approvedBy!==actor.userId||op.requestedBy===actor.userId||op.plan.kind!=='mobile'||op.plan.spec.releaseKind!=='native')throw new HttpError(409,'native_fixture_dispatch_denied');
  const s=op.plan.spec,platform=s.platform,applicationId=platform==='android'?s.androidApplicationId:s.iosBundleId;
  if((platform!=='android'&&platform!=='ios')||typeof applicationId!=='string'||typeof s.commit!=='string'||!/^[a-f0-9]{40}$/.test(s.commit))throw new HttpError(400,'native_application_identity_required');
  const filter={...scope,operationId:op.id};
  if(await this.receipts.findOne(filter,transactionOptions()))throw new HttpError(409,'native_fixture_already_dispatched');
  // Deterministic simulation payload, not an APK, IPA or signed build.
  const fixtureBytes=JSON.stringify({mode:'native-store-fixture',scope,operationId:op.id,platform,applicationId,commit:s.commit});
  const receipt:StoreDispatchReceipt={scope,operationId:op.id,platform,applicationId,commit:s.commit,artifactSha256:digest(fixtureBytes),version:s.commit.slice(0,12),releaseId:randomUUID()};
  await this.receipts.insertOne({...filter,receipt,fixtureBytes,createdAt:Date.now()},transactionOptions());
  await this.observations.insertOne({...filter,observation:{platform,applicationId,version:receipt.version,releaseId:receipt.releaseId,state:'processing'},revision:1,at:Date.now(),actorId:actor.userId},transactionOptions());
 }
 async change(scope:RuntimeScope,op:RuntimeOperation,actor:Principal,raw:unknown){
  if(!transactionOptions().session||!enabled(scope)||!admin(scope,actor)||op.status!=='succeeded'||op.requestedBy===actor.userId||!jsonObject(raw)||typeof raw.revision!=='number'||!Number.isSafeInteger(raw.revision)||!['review','published','rejected'].includes(String(raw.state)))throw new HttpError(409,'native_fixture_transition_denied');
  const filter={...scope,operationId:op.id},row=await this.observations.findOne(filter,transactionOptions());
  if(!row||row.revision!==raw.revision||!(row.observation.state==='processing'&&['review','rejected'].includes(String(raw.state))||row.observation.state==='review'&&['published','rejected'].includes(String(raw.state))))throw new HttpError(409,'native_fixture_revision_conflict');
  const observation={...row.observation,state:raw.state as StoreReleaseObservation['state']};
  if(!(await this.observations.updateOne({...filter,revision:row.revision},{$set:{observation,at:Date.now(),actorId:actor.userId},$inc:{revision:1}},transactionOptions())).modifiedCount)throw new HttpError(409,'native_fixture_revision_conflict');
  return this.status(scope,op);
 }
 async status(scope:RuntimeScope,op:RuntimeOperation){
  const filter={...scope,operationId:op.id};
  const row=await this.observations.findOne(filter,transactionOptions());
  const reconcile=createStoreReconciler({
   authorize:async(s,o)=>enabled(s)&&o.id===op.id&&o.status==='succeeded',
   readReceipt:async(s,id)=>{const item=await this.receipts.findOne({...s,operationId:id},transactionOptions());return item&&digest(item.fixtureBytes)===item.receipt.artifactSha256?item.receipt:null;},
   observe:async(s,receipt,signal)=>{if(signal.aborted)return null;const item=await this.observations.findOne({...s,operationId:receipt.operationId},transactionOptions());return item?.observation??null;}
  });
  const state=await reconcile({scope,operation:op,signal:new AbortController().signal});
  return {operationId:op.id,revision:row?.revision??0,state:row?.observation.state??'unknown',fixtureVerified:state==='verified',providerVerified:false,mode:'fixture',nativeBuildVerified:false};
 }
}
