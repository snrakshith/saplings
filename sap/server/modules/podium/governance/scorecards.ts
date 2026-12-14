import {projectReleaseChecklist} from './scorecard-release-gates.ts';
import {requiredReleaseGates} from '../../../../shared/podium/release-gates.ts';
import {createHash,createPublicKey,verify} from 'node:crypto';
import type {Collection,Db} from 'mongodb';
import type {Principal} from '../../../../shared/identity.ts';
import type {RuntimeScope} from '../../../../shared/podium/delivery/index.ts';
import {transactionOptions} from '../../../db/transaction.ts';
import {HttpError} from '../../../app/errors.ts';
import {jsonObject,validName} from '../../../../shared/validation.ts';
import {metrics,rules,scorecardStatement,type Rule,type Statement,type Metric} from './scorecard-contract.ts';
import {projectScorecardMeasurements} from './scorecard-measurements.ts';
import {assessScorecardEvidence,selectScorecardObservation,scorecardStatus,scorecardControls} from '../scorecard-assessment.ts';
type Key=RuntimeScope&{id:string;source:string;publicKey:string;fingerprint:string;validFrom:number;validUntil:number;revokedAt?:number};
type Policy=RuntimeScope&{revision:number;rules:Rule[];author:string;state:'draft'|'active'|'superseded';reviewer?:string;digest:string};
type Observation=RuntimeScope&Statement&{id:string;metric:Metric;value:number;unit:string;unavailable?:boolean;details?:Record<string,unknown>;fingerprint:string};
const sha=(x:string|Buffer)=>createHash('sha256').update(x).digest('hex');
const safe=<T>(fn:()=>T):T=>{try{return fn();}catch{throw new HttpError(400,'invalid_scorecard_input');}};
const admin=(a:Principal)=>{if(!['owner','admin'].includes(a.role))throw new HttpError(403,'forbidden');};
export class Scorecards{
 readonly keys:Collection<Key>;readonly policies:Collection<Policy>;readonly observations:Collection<Observation>;
 constructor(db:Db){this.keys=db.collection<Key>('sap_podium_scorecard_keys');this.policies=db.collection<Policy>('sap_podium_scorecard_policies');this.observations=db.collection<Observation>('sap_podium_scorecard_observations');}
 async initialize(){await Promise.all([this.keys.createIndex({tenantId:1,projectId:1,environment:1,id:1},{unique:true}),this.policies.createIndex({tenantId:1,projectId:1,environment:1,revision:1},{unique:true}),this.policies.createIndex({tenantId:1,projectId:1,environment:1,state:1},{unique:true,partialFilterExpression:{state:'active'}}),this.observations.createIndex({tenantId:1,projectId:1,environment:1,id:1,metric:1},{unique:true}),this.observations.createIndex({tenantId:1,projectId:1,environment:1,commit:1,metric:1,observedAt:-1})]);}
 async register(scope:RuntimeScope,actor:Principal,raw:unknown){
 admin(actor);if(!jsonObject(raw)||!validName(raw.id)||!validName(raw.source)||typeof raw.publicKey!=='string'||raw.publicKey.length>4096||typeof raw.validUntil!=='number'||!Number.isSafeInteger(raw.validUntil)||raw.validUntil<=Date.now()||raw.validUntil>Date.now()+90*86400000)throw new HttpError(400,'invalid_scorecard_key');
 const key=safe(()=>createPublicKey(raw.publicKey as string));if(key.asymmetricKeyType!=='ed25519')throw new HttpError(400,'scorecard_ed25519_required');
 const fingerprint=sha(key.export({type:'spki',format:'der'}));const row:Key={...scope,id:raw.id,source:raw.source,publicKey:key.export({type:'spki',format:'pem'}).toString(),fingerprint,validFrom:Date.now(),validUntil:raw.validUntil};
 if(await this.keys.countDocuments(scope,transactionOptions())>=50)throw new HttpError(409,'scorecard_key_limit');
 if(await this.keys.findOne({...scope,id:row.id},transactionOptions()))throw new HttpError(409,'scorecard_key_exists');
 await this.keys.insertOne(row,transactionOptions());return {id:row.id,fingerprint,validUntil:row.validUntil};
 }
 async revoke(scope:RuntimeScope,actor:Principal,id:string){admin(actor);const r=await this.keys.updateOne({...scope,id:{$eq:id},revokedAt:{$exists:false}},{$set:{revokedAt:Date.now()}},transactionOptions());if(!r.modifiedCount)throw new HttpError(409,'scorecard_key_unavailable');return {id,revoked:true};}
 async draft(scope:RuntimeScope,actor:Principal,raw:unknown){
 admin(actor);if(!jsonObject(raw)||typeof raw.expectedRevision!=='number'||!Number.isSafeInteger(raw.expectedRevision)||raw.expectedRevision<0)throw new HttpError(400,'invalid_scorecard_policy');
 const parsed=safe(()=>rules(raw.rules)),old=await this.policies.findOne(scope,{...transactionOptions(),sort:{revision:-1}});
 if((old?.revision??0)!==raw.expectedRevision||old?.state==='draft')throw new HttpError(409,'scorecard_revision_conflict');
 const row:Policy={...scope,revision:raw.expectedRevision+1,rules:parsed,author:actor.userId,state:'draft',digest:sha(JSON.stringify(parsed))};
 await this.policies.insertOne(row,transactionOptions());return row;
 }
 async approve(scope:RuntimeScope,actor:Principal,raw:unknown){
 admin(actor);if(!jsonObject(raw)||typeof raw.revision!=='number'||!Number.isSafeInteger(raw.revision)||typeof raw.digest!=='string')throw new HttpError(400,'invalid_scorecard_policy');
 const filter={...scope,revision:raw.revision,state:'draft' as const},row=await this.policies.findOne(filter,transactionOptions());if(!row||row.author===actor.userId||row.digest!==raw.digest)throw new HttpError(409,'scorecard_independent_review_required');
 await this.policies.updateMany({...scope,state:'active'},{$set:{state:'superseded'}},transactionOptions());const r=await this.policies.updateOne(filter,{$set:{state:'active',reviewer:actor.userId}},transactionOptions());if(!r.modifiedCount)throw new HttpError(409,'scorecard_revision_conflict');return {revision:row.revision,state:'active'};
 }
 async ingest(scope:RuntimeScope,actor:Principal,raw:unknown){
 admin(actor);if(!jsonObject(raw)||typeof raw.artifact!=='string'||Buffer.byteLength(raw.artifact)>131072||typeof raw.signature!=='string'||!/^[A-Za-z0-9+/]{86}==$/.test(raw.signature))throw new HttpError(400,'invalid_scorecard_evidence');
 const s=safe(()=>scorecardStatement(raw.statement)),now=Date.now();
 if(s.project!==scope.projectId||s.environment!==scope.environment||s.observedAt>now||s.expiresAt<=now||sha(raw.artifact)!==s.artifactDigest)throw new HttpError(409,'scorecard_evidence_scope');
 const key=await this.keys.findOne({...scope,id:s.keyId,source:s.source,revokedAt:{$exists:false}},transactionOptions());
 if(!key||key.validFrom>s.observedAt||key.validUntil<=now||s.expiresAt>key.validUntil||!safe(()=>verify(null,Buffer.from(JSON.stringify([scope.tenantId,s])),key.publicKey,Buffer.from(raw.signature as string,'base64'))))throw new HttpError(409,'scorecard_evidence_untrusted');
 const doc=safe(()=>JSON.parse(raw.artifact as string));if(!jsonObject(doc)||doc.schema!=='saplings-scorecard-measurements-v1')throw new HttpError(400,'invalid_scorecard_artifact');
 const projected=safe(()=>projectScorecardMeasurements(doc.kind,doc.data));if(!projected?.length)throw new HttpError(400,'invalid_scorecard_artifact');
 if(projected.some(p=>p.metric==='release.gates'&&p.details?.commit!==s.commit))throw new HttpError(409,'scorecard_evidence_scope');
 const id=sha(JSON.stringify([scope.tenantId,s]));const prior=await this.observations.find({...scope,id},transactionOptions()).toArray();if(prior.length)return {id,replayed:true,metrics:prior.length};
 if(await this.observations.countDocuments(scope,transactionOptions())+projected.length>2000)throw new HttpError(409,'scorecard_evidence_limit');
 const rows:Observation[]=projected.map(p=>({...scope,...s,...p,id,fingerprint:key.fingerprint}));await this.observations.insertMany(rows,transactionOptions());return {id,replayed:false,metrics:rows.length};
 }
 async list(scope:RuntimeScope){const policies=await this.policies.find(scope,{projection:{_id:0,tenantId:0},...transactionOptions()}).sort({revision:-1}).limit(20).toArray();const keys=await this.keys.find(scope,{projection:{_id:0,tenantId:0,publicKey:0},...transactionOptions()}).limit(50).toArray();return {policies,keys};}
 async checklist(scope:RuntimeScope,raw:unknown){
 if(!jsonObject(raw)||typeof raw.commit!=='string'||! /^[a-f0-9]{40}$/.test(raw.commit)||typeof raw.release!=='string'||!validName(raw.release)||typeof raw.revision!=='number'||!Number.isSafeInteger(raw.revision)||raw.revision<1||typeof raw.digest!=='string'||! /^[a-f0-9]{64}$/.test(raw.digest)||typeof raw.repositoryId!=='string'||!validName(raw.repositoryId)||typeof raw.ref!=='string'||! /^refs\/heads\/[a-zA-Z0-9._/-]{1,100}$/.test(raw.ref))throw new HttpError(400,'invalid_release_head');
 const head={commit:raw.commit,release:raw.release,revision:raw.revision,digest:raw.digest,repositoryId:raw.repositoryId,ref:raw.ref},now=Date.now();
 const policy=await this.policies.findOne({...scope,state:'active'},transactionOptions()),rules=policy?.rules.filter(r=>r.metric==='release.gates')??[];
 const rows: {rule:{metric:string;maxAgeMs:number};evidence:Observation|null}[]=[];
 for(const rule of rules){const observations=await this.observations.find({...scope,commit:head.commit,metric:'release.gates',source:rule.source,context:rule.context},transactionOptions()).sort({observedAt:-1,id:1}).limit(200).toArray();for(const evidence of observations){const key=await this.keys.findOne({...scope,id:evidence.keyId,source:evidence.source,fingerprint:evidence.fingerprint,revokedAt:{$exists:false},validUntil:{$gt:now},validFrom:{$lte:evidence.observedAt}},transactionOptions());if(key)rows.push({rule,evidence});}}
 return {...projectReleaseChecklist(requiredReleaseGates,rows,head,now,()=>true),head,advisory:true,releaseAuthorized:false};
 }
 async report(scope:RuntimeScope,commit:string,now=Date.now()){
 if(!/^[a-f0-9]{40}$/.test(commit))throw new HttpError(400,'invalid_commit');
 const policy=await this.policies.findOne({...scope,state:'active'},transactionOptions());if(!policy)return {status:'unknown',rows:[],controls:[],policyRevision:null,advisory:true};
 const rows=await Promise.all(policy.rules.map(async rule=>{
 const observations=await this.observations.find({...scope,commit,metric:rule.metric,source:rule.source,context:rule.context},transactionOptions()).sort({observedAt:-1,id:1}).limit(2).toArray();
 const selected=selectScorecardObservation(observations),e=selected.evidence;
 const key=e?await this.keys.findOne({...scope,id:e.keyId,source:e.source,fingerprint:e.fingerprint,revokedAt:{$exists:false}},transactionOptions()):null;
 const status=assessScorecardEvidence({rule,evidence:e,ambiguous:selected.ambiguous,now,from:0,trusted:!!key&&key.validUntil>now&&key.validFrom<=e!.observedAt,direction:metrics[rule.metric].direction});
 return {rule,status,evidence:e?{id:e.id,value:e.value,unit:e.unit,observedAt:e.observedAt,artifactDigest:e.artifactDigest}:null};
 }));
 return {status:scorecardStatus(rows),rows,controls:scorecardControls(rows),policyRevision:policy.revision,advisory:true};
 }
}
